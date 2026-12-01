#!/usr/bin/env python3
"""PPS2400 power station -> Home Assistant MQTT bridge (local LAN control).

Keeps a local connection to the PS2400 (LandbookLocalClient) and mirrors it into
Home Assistant through MQTT discovery. HA commands go back to the unit.

Design rules (each one fixes a real failure seen while building this):
- Nothing blocks paho's network thread. on_connect only subscribes and sets an
  event; MQTT commands are queued and executed by a worker thread, because a
  device write can block for several seconds.
- Discovery configs, states and the availability topic are all retained, so HA
  has values immediately after any restart of HA, the broker or this bridge.
- Every value is re-published after an MQTT reconnect and after a PS2400
  reconnect, not only when it changes.
- Availability is "online" only while BOTH the broker and the PS2400 are
  connected; the MQTT last-will marks it "offline" if the bridge dies.
- Select/number payloads carry a value_template (the first version sent JSON
  without one, so HA showed "unknown").
- Device keys are cached after a cloud login, so a Landbook cloud outage does
  not stop the bridge from starting.

Run exactly ONE copy per power station: two bridges fight over the MQTT client id
and the device's single local session.

Configuration is by environment variable; see README.md.
"""
import json
import logging
import os
import queue
import sys
import threading
import time
from logging.handlers import RotatingFileHandler

import paho.mqtt.client as mqtt
from paho.mqtt.enums import CallbackAPIVersion

from landbook_api import get_device_list, login
from landbook_api.local_client import LandbookLocalClient
from landbook_api.local_protocol import (TYPE_BOOL_FALSE, TYPE_BOOL_TRUE, TYPE_NUMBER, TYPE_STRUCT,
                                         TTLVField, field_for_property)

# ---------------- config ----------------
def env(name, default=None, required=False):
    v = os.environ.get(name, default)
    if required and not v:
        sys.exit(f"missing required environment variable {name} (see README.md)")
    return v


DEVICE_IP = env("PS2400_HOST", required=True)            # LAN IP of the power station
DEVICE_PORT = int(env("PS2400_PORT", "6607"))
DEVICE_KEY = env("PS2400_DEVICE_KEY")                     # pick one unit if the account has several
MQTT_HOST = env("MQTT_HOST", required=True)
MQTT_PORT = int(env("MQTT_PORT", "1883"))
MQTT_USERNAME = env("MQTT_USERNAME")
MQTT_PASSWORD = env("MQTT_PASSWORD")
MQTT_KEEPALIVE = 60
ROOT = env("MQTT_TOPIC_ROOT", "ps2400")                   # MQTT topic root
DISCOVERY_PREFIX = env("HA_DISCOVERY_PREFIX", "homeassistant")
STATUS_TOPIC = f"{ROOT}/status"
CREDS = env("PS2400_CREDS", "/config/creds.json")
KEY_CACHE = env("PS2400_KEY_CACHE", "/config/device_cache.json")
REGION = env("LANDBOOK_REGION", "us")
LOG_FILE = env("PS2400_LOG", "/logs/ps2400-bridge.log")
RESYNC_EVERY_S = 300                # full re-read + re-publish, catches missed pushes
AVAIL_EVERY_S = 30                  # re-assert availability

UID = None                          # set in main(): "ps2400_<last 4 of deviceKey>"
DEVICE = {}

# id: (object, name, unit, device_class)
SENSORS = {
    1: ("battery", "Battery", "%", "battery"),
    4: ("charge_power", "Total input", "W", "power"),          # 48 + 50
    48: ("solar_input", "Solar input", "W", "power"),          # verified: 100 W into XT60
    50: ("ac_input", "AC input", "W", "power"),                # verified: ~1500 W Q-Charging
    5: ("ac_out_power", "AC out power", "W", "power"),         # verified with a ~440 W load (45 mirrors it)
    2: ("time_remaining", "Time remaining", "min", "duration"),
    # id 3 is NOT USB output power (it stays constant while USB toggles); unpublished.
}
# id: (object, name)
SWITCHES = {
    56: ("ac_out", "AC out"),
    55: ("dc_out", "DC 12V out"),
    32: ("usb_out", "USB out"),
    29: ("ats", "ATS"),
    30: ("super_power", "Super power"),
    41: ("breathing_lamp", "Breathing lamp"),
}
# id: (object, name, {device value: label})  -- labels from the device TSL
SELECTS = {
    27: ("charge_mode", "Charge mode", {1: "N-Charging", 2: "Q-Charging", 3: "S-Charging"}),
    46: ("led", "LED light", {0: "Off", 1: "Low", 2: "Medium", 3: "High", 4: "SOS"}),
    31: ("screen_brightness", "Screen brightness", {0: "Normal", 1: "High"}),
}
SCREEN_ID = 31
ECO_ID, ECO_SW, ECO_PWR, ECO_TIME = 34, 1, 2, 3
ECO_POWER_RANGE = (5, 65535)
ECO_TIME_RANGE = (5, 1440)
# id 15 = charging (0/1); id 3 = minutes to full, only meaningful while charging
# (it keeps a stale value otherwise).
CHARGING_ID, TO_FULL_ID = 15, 3
READ_IDS = list(SENSORS) + list(SWITCHES) + list(SELECTS) + [ECO_ID, CHARGING_ID, TO_FULL_ID]
charge_state = {"charging": None, "to_full": None}

log = logging.getLogger("ps2400")
values = {}                         # object -> last published payload
eco = {ECO_SW: None, ECO_PWR: None, ECO_TIME: None}
eco_lock = threading.Lock()
cmd_q: "queue.Queue[tuple[str, str]]" = queue.Queue(maxsize=50)
mqtt_up = threading.Event()         # set by on_connect, consumed by main loop
resync_now = threading.Event()      # set after a PS2400 (re)connect
mq: mqtt.Client
lb: LandbookLocalClient


def st_topic(obj): return f"{ROOT}/state/{obj}"
def cmd_topic(obj): return f"{ROOT}/set/{obj}"


def pub(topic, payload, retain=True):
    # Non-blocking: paho queues it; never wait here.
    mq.publish(topic, payload, qos=1, retain=retain)


def set_value(obj, payload, force=False):
    payload = str(payload)
    if force or values.get(obj) != payload:
        values[obj] = payload
        pub(st_topic(obj), payload)


_last_avail = {"v": None, "t": 0.0}


def set_availability(force=False):
    # Re-asserted every AVAIL_EVERY_S: a stale "offline" (e.g. a killed old
    # bridge's last-will landing after our "online") must not stick.
    online = "online" if (mq.is_connected() and lb.is_connected) else "offline"
    now = time.monotonic()
    if force or online != _last_avail["v"] or now - _last_avail["t"] > AVAIL_EVERY_S:
        _last_avail.update(v=online, t=now)
        pub(STATUS_TOPIC, online)


# ---------------- discovery ----------------
def discovery(platform, obj, name, extra):
    cfg = {
        "name": name,
        "unique_id": f"{UID}_{obj}",
        "default_entity_id": f"{platform}.ps2400_{obj}",
        "device": DEVICE,
        "state_topic": st_topic(obj),
        "availability_topic": STATUS_TOPIC,
        "qos": 1,
    }
    cfg.update(extra)
    pub(f"{DISCOVERY_PREFIX}/{platform}/{UID}/{obj}/config", json.dumps(cfg))


def publish_discovery():
    for _, (obj, name, unit, dclass) in SENSORS.items():
        discovery("sensor", obj, name, {"unit_of_measurement": unit, "device_class": dclass,
                                        "state_class": "measurement"})
    discovery("binary_sensor", "charging", "Charging", {"payload_on": "ON", "payload_off": "OFF",
              "device_class": "battery_charging"})
    discovery("sensor", "time_to_full", "Time to full", {"unit_of_measurement": "min",
              "device_class": "duration"})
    for _, (obj, name) in SWITCHES.items():
        discovery("switch", obj, name, {"command_topic": cmd_topic(obj)})
    for _, (obj, name, labels) in SELECTS.items():
        discovery("select", obj, name, {"command_topic": cmd_topic(obj), "options": list(labels.values())})
    discovery("binary_sensor", "screen_on", "Screen on", {"payload_on": "ON", "payload_off": "OFF",
              "entity_category": "diagnostic"})
    discovery("switch", "eco", "Eco mode", {"command_topic": cmd_topic("eco")})
    discovery("number", "eco_power", "Eco power", {"command_topic": cmd_topic("eco_power"),
              "min": ECO_POWER_RANGE[0], "max": ECO_POWER_RANGE[1], "step": 1,
              "unit_of_measurement": "W", "mode": "box"})
    discovery("number", "eco_time", "Eco time", {"command_topic": cmd_topic("eco_time"),
              "min": ECO_TIME_RANGE[0], "max": ECO_TIME_RANGE[1], "step": 1,
              "unit_of_measurement": "min", "mode": "box"})


# ---------------- device -> HA ----------------
_unmapped_logged = set()          # log each unmapped (object, value) once

def apply_field(f, force=False):
    if f.id == ECO_ID:
        if isinstance(f.value, list):
            with eco_lock:
                for sf in f.value:
                    eco[sf.id] = sf.value
                snap = dict(eco)
            if snap[ECO_SW] is not None:
                set_value("eco", "ON" if snap[ECO_SW] else "OFF", force)
            if snap[ECO_PWR] is not None:
                set_value("eco_power", int(snap[ECO_PWR]), force)
            if snap[ECO_TIME] is not None:
                set_value("eco_time", int(snap[ECO_TIME]), force)
        return
    if f.id in SENSORS:
        set_value(SENSORS[f.id][0], f.value, force)
    elif f.id in (CHARGING_ID, TO_FULL_ID):
        if f.id == CHARGING_ID:
            charge_state["charging"] = bool(int(f.value))
        else:
            charge_state["to_full"] = int(f.value)
        if charge_state["charging"] is not None:
            set_value("charging", "ON" if charge_state["charging"] else "OFF", force)
            # "None" makes the HA MQTT sensor show unknown instead of a stale number
            to_full = charge_state["to_full"] if charge_state["charging"] else None
            set_value("time_to_full", "None" if to_full is None else to_full, force)
    elif f.id in SWITCHES:
        set_value(SWITCHES[f.id][0], "ON" if f.value else "OFF", force)
    elif f.id in SELECTS:
        obj, _, labels = SELECTS[f.id]
        if f.id == SCREEN_ID:
            # Verified by toggling in the app: 0/1 = Normal/High while the
            # display is awake; a large negative sentinel while it is asleep (it
            # sleeps a few seconds after any change). Keep the last real setting.
            awake = int(f.value) in labels
            set_value("screen_on", "ON" if awake else "OFF", force)
            if not awake:
                return
        label = labels.get(int(f.value))
        if label is None:
            if (obj, f.value) not in _unmapped_logged:
                _unmapped_logged.add((obj, f.value))
                log.info("%s reported unmapped value %r; not published", obj, f.value)
            return
        set_value(obj, label, force)


TRACE = os.environ.get("PS2400_TRACE") == "1"   # log every changed raw field (protocol mapping work)
_trace_last = {}


def on_update(fields):
    if TRACE:
        for f in fields:
            key = repr(f.value)
            if _trace_last.get(f.id) != key:
                _trace_last[f.id] = key
                log.info("TRACE id=%s type=%s value=%s", f.id, f.type, key[:120])
    for f in fields:
        try:
            apply_field(f)
        except Exception:
            log.exception("bad field %s", getattr(f, "id", "?"))


def on_device_disconnect():
    log.warning("PS2400 connection lost")
    set_availability()


def full_resync():
    """Re-read everything from the unit and publish all of it, changed or not."""
    try:
        lb.read_and_wait(READ_IDS, timeout=10)
    except Exception as e:
        log.warning("resync read failed: %s", e)
        return
    for pid, val in list(lb.properties.items()):
        if pid in READ_IDS:
            apply_field(TTLVField(pid, None, val), force=True)


# ---------------- HA -> device ----------------
def write(fields):
    try:
        if lb.write_and_confirm(fields, timeout=5.0):
            return True
        return lb.write_and_wait(fields, timeout=2.0)
    except Exception as e:
        log.warning("write failed: %s", e)
        return False


def write_eco():
    with eco_lock:
        if None in eco.values():
            log.warning("eco state not read yet; ignoring eco command")
            return
        fields = [TTLVField(ECO_ID, TYPE_STRUCT, [
            TTLVField(ECO_SW, TYPE_BOOL_TRUE if eco[ECO_SW] else TYPE_BOOL_FALSE, None),
            TTLVField(ECO_PWR, TYPE_NUMBER, int(eco[ECO_PWR])),
            TTLVField(ECO_TIME, TYPE_NUMBER, int(eco[ECO_TIME])),
        ])]
    write(fields)


def handle_command(obj, payload):
    if not lb.is_connected:
        log.warning("command %s=%s dropped: PS2400 offline", obj, payload)
        return
    log.info("command %s=%s", obj, payload)
    if obj in ("eco", "eco_power", "eco_time"):
        with eco_lock:
            if obj == "eco":
                eco[ECO_SW] = payload.upper() == "ON"
            elif obj == "eco_power":
                eco[ECO_PWR] = max(ECO_POWER_RANGE[0], min(ECO_POWER_RANGE[1], int(float(payload))))
            else:
                eco[ECO_TIME] = max(ECO_TIME_RANGE[0], min(ECO_TIME_RANGE[1], int(float(payload))))
        write_eco()
        return
    for pid, (o, _) in SWITCHES.items():
        if o == obj:
            write([field_for_property(pid, "BOOL", payload.upper() == "ON")])
            return
    for pid, (o, _, labels) in SELECTS.items():
        if o == obj:
            inv = {v: k for k, v in labels.items()}
            if payload not in inv:
                log.warning("unknown option %r for %s", payload, obj)
                return
            write([field_for_property(pid, "ENUM", inv[payload])])
            return
    log.warning("unknown command topic object %s", obj)


def command_worker():
    while True:
        obj, payload = cmd_q.get()
        try:
            handle_command(obj, payload)
        except Exception:
            log.exception("command %s failed", obj)
        finally:
            resync_now.set()        # confirm the real state back to HA


# ---------------- MQTT callbacks (network thread: never block) ----------------
def on_connect(client, userdata, flags, reason_code, properties):
    if reason_code.is_failure:
        log.error("MQTT connect refused: %s", reason_code)
        return
    client.subscribe(f"{ROOT}/set/+", qos=1)
    mqtt_up.set()


def on_disconnect(client, userdata, flags, reason_code, properties):
    log.warning("MQTT disconnected: %s", reason_code)


def on_message(client, userdata, msg):
    obj = msg.topic.rsplit("/", 1)[-1]
    try:
        cmd_q.put_nowait((obj, msg.payload.decode().strip()))
    except queue.Full:
        log.warning("command queue full; dropped %s", obj)


# ---------------- setup ----------------
def device_keys():
    """Cloud login for the local keys; fall back to the cached copy if the cloud is down."""
    try:
        if os.environ.get("LANDBOOK_EMAIL") and os.environ.get("LANDBOOK_PASSWORD"):
            creds = {"email": os.environ["LANDBOOK_EMAIL"], "password": os.environ["LANDBOOK_PASSWORD"]}
        else:
            creds = json.load(open(CREDS))
        tok, _, _ = login(creds["email"], creds["password"], region=REGION)
        devices = get_device_list(tok, region=REGION)
        if DEVICE_KEY:
            devices = [d for d in devices if d.get("deviceKey", "").upper() == DEVICE_KEY.upper()]
        if not devices:
            raise RuntimeError("no matching device on this Landbook account")
        if len(devices) > 1:
            log.warning("account has %d devices; using the first. Set PS2400_DEVICE_KEY to choose.",
                        len(devices))
        dev = devices[0]
        keys = {k: dev[k] for k in ("productKey", "deviceKey", "authKey")}
        os.makedirs(os.path.dirname(KEY_CACHE) or ".", exist_ok=True)
        fd = os.open(KEY_CACHE, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w") as fh:
            json.dump(keys, fh)
        return keys
    except Exception as e:
        if not os.path.exists(KEY_CACHE):
            sys.exit(f"cloud login failed ({e}) and no cached device keys at {KEY_CACHE}. "
                     "Check creds.json / LANDBOOK_EMAIL + LANDBOOK_PASSWORD.")
        log.warning("cloud login failed (%s); using cached device keys", e)
        return json.load(open(KEY_CACHE))


def device_loop():
    was_connected = False
    while True:
        try:
            if not lb.is_connected:
                if was_connected:
                    set_availability()
                lb.connect()
                log.info("PS2400 connected")
                resync_now.set()
            was_connected = lb.is_connected
            time.sleep(1)
        except Exception as e:
            log.warning("PS2400 connect failed: %s", e)
            was_connected = False
            time.sleep(10)


def setup_logging():
    os.makedirs(os.path.dirname(LOG_FILE), exist_ok=True)
    fmt = logging.Formatter("%(asctime)s %(levelname)s %(message)s")
    fh = RotatingFileHandler(LOG_FILE, maxBytes=1_000_000, backupCount=3)
    fh.setFormatter(fmt)
    sh = logging.StreamHandler(sys.stdout)
    sh.setFormatter(fmt)
    log.handlers[:] = [fh, sh]
    log.setLevel(logging.INFO)


def main():
    global mq, lb, UID, DEVICE
    setup_logging()
    keys = device_keys()
    UID = f"ps2400_{keys['deviceKey'][-4:].lower()}"
    DEVICE.update({
        "identifiers": [UID],
        "name": "PS2400",
        "manufacturer": "ECO-WORTHY / ALLWEI",
        "model": "PPS2400",
    })
    lb = LandbookLocalClient(keys["productKey"], keys["deviceKey"], keys["authKey"], DEVICE_IP, DEVICE_PORT)
    lb.on_update = on_update
    lb.on_disconnect = on_device_disconnect

    mq = mqtt.Client(CallbackAPIVersion.VERSION2, client_id=f"{UID}-bridge", protocol=mqtt.MQTTv311)
    if MQTT_USERNAME:
        mq.username_pw_set(MQTT_USERNAME, MQTT_PASSWORD)
    mq.will_set(STATUS_TOPIC, "offline", qos=1, retain=True)
    mq.on_connect = on_connect
    mq.on_disconnect = on_disconnect
    mq.on_message = on_message
    mq.reconnect_delay_set(min_delay=2, max_delay=60)
    mq.connect_async(MQTT_HOST, MQTT_PORT, keepalive=MQTT_KEEPALIVE)
    mq.loop_start()

    threading.Thread(target=device_loop, daemon=True, name="device").start()
    threading.Thread(target=command_worker, daemon=True, name="commands").start()

    last_resync = 0.0
    while True:
        if mqtt_up.wait(timeout=1):
            mqtt_up.clear()
            log.info("MQTT connected; publishing discovery")
            publish_discovery()
            for obj, payload in list(values.items()):
                set_value(obj, payload, force=True)
            set_availability(force=True)
        if resync_now.is_set() or time.monotonic() - last_resync > RESYNC_EVERY_S:
            resync_now.clear()
            last_resync = time.monotonic()
            if lb.is_connected and mq.is_connected():
                full_resync()
        set_availability()


if __name__ == "__main__":
    main()
