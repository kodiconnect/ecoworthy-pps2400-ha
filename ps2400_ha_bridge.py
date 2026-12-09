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
- Device keys are cached after a cloud login, so a Landbook cloud outage does
  not stop the bridge from starting.
- Auto-discovery fallback: if the unit's DHCP IP changes on the same /24 subnet,
  the bridge finds it automatically on port 6607 and verifies via encrypted login.
- Energy integration (kWh) for Solar, AC input, and AC output is persisted to
  disk so HA's Energy dashboard tracks totals cleanly across restarts.

Run exactly ONE copy per power station: two bridges fight over the MQTT client id
and the device's single local session.

Configuration is by environment variable; see README.md.
"""
import collections
import concurrent.futures
import datetime
import ipaddress
import json
import logging
import os
import queue
import signal
import socket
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
AUTO_DISCOVER = env("PS2400_AUTO_DISCOVER", "1") == "1"   # scan /24 on DHCP IP drift
CAPACITY_WH = float(env("PS2400_CAPACITY_WH", "2048"))    # rated battery capacity in Wh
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
ENERGY_FILE = env("PS2400_ENERGY_STATE", "/config/energy_state.json")
REGION = env("LANDBOOK_REGION", "us")
LOG_FILE = env("PS2400_LOG", "/logs/ps2400-bridge.log")
RESYNC_EVERY_S = 300                # full re-read + re-publish, catches missed pushes
AVAIL_EVERY_S = 30                  # re-assert availability
ENERGY_SAVE_EVERY_S = 60            # persist kWh accumulators at most once per minute
ENERGY_MAX_GAP_S = 120              # ignore offline gaps when integrating W -> kWh

UID = None                          # set in main(): "ps2400_<last 4 of deviceKey>"
DEVICE = {}

# id: (object, name, unit, device_class)
SENSORS = {
    1: ("battery", "Battery", "%", "battery"),
    4: ("charge_power", "Total input", "W", "power"),          # 48 + 50
    48: ("solar_input", "Solar input", "W", "power"),          # verified: 100 W into XT60
    50: ("ac_input", "AC input", "W", "power"),                # verified: ~1500 W Q-Charging
    5: ("total_out_power", "Total output", "W", "power"),      # verified: AC + DC 12V + USB (rises with DC/USB load while AC is off)
    45: ("ac_out_power", "AC out power", "W", "power"),        # verified: AC inverter only (stays 0 with DC/USB load)
    44: ("dc_out_power", "DC 12V out power", "W", "power"),    # verified: 15-33 W load with only the 12V port on
    49: ("usb_out_power", "USB out power", "W", "power"),      # verified: 13-26 W load with only USB on
    2: ("time_remaining", "Time remaining", "min", "duration"),
}
# Unidentified read-only ids, published as diagnostic "Raw <id>" sensors so HA
# records their history (one is likely a fault/protection code). See README.
UNKNOWN_IDS = (28, 47)
# id: (object, name)
SWITCHES = {
    56: ("ac_out", "AC out"),
    55: ("dc_out", "DC 12V out"),
    32: ("usb_out", "USB out"),
    29: ("ats", "ATS"),
    30: ("super_power", "Super power"),
    41: ("breathing_lamp", "Breathing lamp"),
}
# id: (object, name, {device value: label}, entity_category)  -- labels from the device TSL
SELECTS = {
    27: ("charge_mode", "Charge mode", {1: "N-Charging", 2: "Q-Charging", 3: "S-Charging"}, None),
    46: ("led", "LED light", {0: "Off", 1: "Low", 2: "Medium", 3: "High", 4: "SOS"}, None),
    31: ("screen_brightness", "Screen brightness", {0: "Normal", 1: "High"}, None),
    43: ("currency_unit", "Currency", {0: "USD", 1: "EUR", 2: "RMB"}, "config"),
}
# id: (object, name, min, max, step, unit, data_type)  -- verified TSL RW numeric properties
NUMBERS = {
    16: ("device_standby_time", "Unit standby", 5, 1440, 1, "min", "INT"),
    17: ("screen_off_time", "Screen timeout", 0, 1440, 1, "min", "INT"),
    19: ("dc_standby_time", "DC standby", 5, 1440, 1, "min", "INT"),
    42: ("fit_rate", "FIT electricity rate", 0.0, 99.9999, 0.0001, "", "FLOAT"),
}
SCREEN_ID = 31
ECO_ID, ECO_SW, ECO_PWR, ECO_TIME = 34, 1, 2, 3
ECO_POWER_RANGE = (5, 65535)
ECO_TIME_RANGE = (5, 1440)
# id 15 = charging (0/1); id 3 = minutes to full, only meaningful while charging
# (it keeps a stale value otherwise).
CHARGING_ID, TO_FULL_ID = 15, 3
READ_IDS = (list(SENSORS) + list(SWITCHES) + list(SELECTS) + list(NUMBERS)
            + [ECO_ID, CHARGING_ID, TO_FULL_ID])

log = logging.getLogger("ps2400")
values = {}                         # object -> last published payload
eco = {ECO_SW: None, ECO_PWR: None, ECO_TIME: None}
eco_lock = threading.Lock()
charge_state = {"charging": None, "to_full": None}
power_state = {"battery": None, "charge_power": 0.0, "solar_input": 0.0, "ac_input": 0.0, "ac_out_power": 0.0, "total_out_power": 0.0}
cmd_q: "queue.Queue[tuple[str, str]]" = queue.Queue(maxsize=50)
mqtt_up = threading.Event()         # set by on_connect, consumed by main loop
resync_now = threading.Event()      # set after a PS2400 (re)connect
lb_lock = threading.Lock()
mq: mqtt.Client
lb: LandbookLocalClient
current_ip = DEVICE_IP
_device_keys: dict = {}

# ---------------- energy integration (W -> kWh) ----------------
ENERGY_MAP = {
    "solar_input": "solar_energy",
    "ac_input": "ac_in_energy",
    "ac_out_power": "ac_out_energy",
}
energy_lock = threading.Lock()
energy_kwh = {"solar_energy": 0.0, "ac_in_energy": 0.0, "ac_out_energy": 0.0}
_energy_prev: dict[str, tuple[float, float]] = {}   # sensor_obj -> (monotonic_ts, watts)
_energy_dirty = False
_energy_last_save = 0.0


def load_energy_state():
    global energy_kwh
    try:
        if os.path.exists(ENERGY_FILE):
            data = json.load(open(ENERGY_FILE))
            for k in energy_kwh:
                if k in data and isinstance(data[k], (int, float)) and data[k] >= 0:
                    energy_kwh[k] = float(data[k])
            log.info("loaded energy counters: %s", {k: round(v, 3) for k, v in energy_kwh.items()})
    except Exception as e:
        log.warning("could not load energy state (%s); starting from 0", e)


def save_energy_state(force=False):
    global _energy_dirty, _energy_last_save
    with energy_lock:
        if not force and (not _energy_dirty or time.monotonic() - _energy_last_save < ENERGY_SAVE_EVERY_S):
            return
        snap = dict(energy_kwh)
        _energy_dirty = False
        _energy_last_save = time.monotonic()
    try:
        os.makedirs(os.path.dirname(ENERGY_FILE) or ".", exist_ok=True)
        tmp = f"{ENERGY_FILE}.tmp"
        with open(tmp, "w") as fh:
            json.dump(snap, fh)
        os.replace(tmp, ENERGY_FILE)
    except Exception as e:
        log.warning("could not save energy state: %s", e)


def integrate_power(sensor_obj, watts, force_publish=False):
    global _energy_dirty
    energy_obj = ENERGY_MAP.get(sensor_obj)
    if not energy_obj:
        return
    now = time.monotonic()
    w = max(0.0, float(watts))
    with energy_lock:
        prev = _energy_prev.get(sensor_obj)
        _energy_prev[sensor_obj] = (now, w)
        if prev is not None:
            dt = now - prev[0]
            if 0 < dt <= ENERGY_MAX_GAP_S:
                avg_w = 0.5 * (prev[1] + w)
                delta_kwh = (avg_w * dt) / 3_600_000.0
                if delta_kwh > 0:
                    energy_kwh[energy_obj] += delta_kwh
                    _energy_dirty = True
        total = round(energy_kwh[energy_obj], 3)
    set_value(energy_obj, f"{total:.3f}", force=force_publish)


def reset_energy_timestamps():
    with energy_lock:
        _energy_prev.clear()


# ---------------- MQTT helpers ----------------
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


def is_device_connected():
    with lb_lock:
        return lb is not None and lb.is_connected


def set_availability(force=False):
    # Re-asserted every AVAIL_EVERY_S: a stale "offline" (e.g. a killed old
    # bridge's last-will landing after our "online") must not stick.
    online = "online" if (mq.is_connected() and is_device_connected()) else "offline"
    now = time.monotonic()
    if force or online != _last_avail["v"] or now - _last_avail["t"] > AVAIL_EVERY_S:
        _last_avail.update(v=online, t=now)
        pub(STATUS_TOPIC, online)


# ---------------- discovery ----------------
def discovery(platform, obj, name, extra, with_availability=True):
    cfg = {
        "name": name,
        "unique_id": f"{UID}_{obj}",
        "default_entity_id": f"{platform}.{ROOT}_{obj}",
        "device": DEVICE,
        "state_topic": st_topic(obj),
        "qos": 1,
    }
    if with_availability:
        cfg["availability_topic"] = STATUS_TOPIC
    cfg.update(extra)
    pub(f"{DISCOVERY_PREFIX}/{platform}/{UID}/{obj}/config", json.dumps(cfg))


def publish_discovery():
    # Retired entities (ids since identified): empty retained config removes them from HA.
    for obj in ("raw_44", "raw_49"):
        pub(f"{DISCOVERY_PREFIX}/sensor/{UID}/{obj}/config", "")
    for _, (obj, name, unit, dclass) in SENSORS.items():
        discovery("sensor", obj, name, {"unit_of_measurement": unit, "device_class": dclass,
                                        "state_class": "measurement"})
    discovery("binary_sensor", "charging", "Charging", {"payload_on": "ON", "payload_off": "OFF",
              "device_class": "battery_charging"})
    discovery("sensor", "time_to_full", "Time to full", {"unit_of_measurement": "min",
              "device_class": "duration"})
    # Derived live sensors
    discovery("sensor", "net_power", "Net power", {"unit_of_measurement": "W", "device_class": "power",
              "state_class": "measurement", "icon": "mdi:lightning-bolt"})
    discovery("sensor", "energy_remaining", "Energy remaining", {"unit_of_measurement": "Wh",
              "device_class": "energy_storage", "state_class": "measurement", "icon": "mdi:battery-high"})
    discovery("sensor", "operating_state", "Operating state", {"icon": "mdi:state-machine"})
    # Energy counters (HA Energy dashboard compatible)
    discovery("sensor", "solar_energy", "Solar energy", {"unit_of_measurement": "kWh",
              "device_class": "energy", "state_class": "total_increasing", "icon": "mdi:solar-power"})
    discovery("sensor", "ac_in_energy", "Wall charge energy", {"unit_of_measurement": "kWh",
              "device_class": "energy", "state_class": "total_increasing", "icon": "mdi:transmission-tower-import"})
    discovery("sensor", "ac_out_energy", "AC output energy", {"unit_of_measurement": "kWh",
              "device_class": "energy", "state_class": "total_increasing", "icon": "mdi:power-socket-us"})
    # Diagnostic sensors kept readable even when the station is powered off
    discovery("sensor", "last_seen", "Last seen", {"device_class": "timestamp",
              "entity_category": "diagnostic"}, with_availability=False)
    discovery("sensor", "ip_address", "IP address", {"icon": "mdi:ip-network",
              "entity_category": "diagnostic"}, with_availability=False)
    for fid in UNKNOWN_IDS:
        discovery("sensor", f"raw_{fid}", f"Raw {fid}", {"state_class": "measurement",
                  "icon": "mdi:help-circle-outline", "entity_category": "diagnostic"})
    # Controls
    for _, (obj, name) in SWITCHES.items():
        discovery("switch", obj, name, {"command_topic": cmd_topic(obj)})
    for _, (obj, name, labels, cat) in SELECTS.items():
        extra = {"command_topic": cmd_topic(obj), "options": list(labels.values())}
        if cat:
            extra["entity_category"] = cat
        discovery("select", obj, name, extra)
    for _, (obj, name, mn, mx, step, unit, _) in NUMBERS.items():
        extra = {"command_topic": cmd_topic(obj), "min": mn, "max": mx, "step": step,
                 "mode": "box", "entity_category": "config"}
        if unit:
            extra["unit_of_measurement"] = unit
        discovery("number", obj, name, extra)
    discovery("binary_sensor", "screen_on", "Screen on", {"payload_on": "ON", "payload_off": "OFF",
              "entity_category": "diagnostic"})
    discovery("switch", "eco", "Eco mode", {"command_topic": cmd_topic("eco")})
    discovery("number", "eco_power", "Eco power", {"command_topic": cmd_topic("eco_power"),
              "min": ECO_POWER_RANGE[0], "max": ECO_POWER_RANGE[1], "step": 1,
              "unit_of_measurement": "W", "mode": "box"})
    discovery("number", "eco_time", "Eco time", {"command_topic": cmd_topic("eco_time"),
              "min": ECO_TIME_RANGE[0], "max": ECO_TIME_RANGE[1], "step": 1,
              "unit_of_measurement": "min", "mode": "box"})


# ---------------- derived metrics ----------------
def publish_derived(force=False):
    solar = power_state["solar_input"]
    ac_in = power_state["ac_input"]
    total_in = power_state["charge_power"]
    out = power_state["total_out_power"]
    net = round(total_in - out)
    set_value("net_power", net, force)

    if power_state["battery"] is not None:
        wh = round((power_state["battery"] / 100.0) * CAPACITY_WH)
        set_value("energy_remaining", wh, force)

    has_solar = solar > 0
    has_ac_in = ac_in > 0
    has_in = has_solar or has_ac_in or total_in > 0
    has_out = out > 0
    if has_in and has_out:
        op = "Pass-Through"
    elif has_solar and has_ac_in:
        op = "Dual Charging"
    elif has_solar:
        op = "Solar Charging"
    elif has_ac_in or has_in:
        op = "AC Charging"
    elif has_out:
        op = "Discharging"
    else:
        op = "Standby"
    set_value("operating_state", op, force)


_last_seen_sent = 0.0


def touch_last_seen(force=False):
    global _last_seen_sent
    now = time.monotonic()
    if force or now - _last_seen_sent >= 30:
        _last_seen_sent = now
        ts = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")
        set_value("last_seen", ts, force=force)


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
        obj = SENSORS[f.id][0]
        set_value(obj, f.value, force)
        if obj in power_state:
            power_state[obj] = float(f.value)
            if obj in ENERGY_MAP:
                integrate_power(obj, float(f.value), force_publish=force)
            publish_derived(force)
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
    elif f.id in UNKNOWN_IDS:
        set_value(f"raw_{f.id}", f.value, force)
    elif f.id in SWITCHES:
        set_value(SWITCHES[f.id][0], "ON" if f.value else "OFF", force)
    elif f.id in NUMBERS:
        obj, _, _, _, _, _, dtype = NUMBERS[f.id]
        val = round(float(f.value), 4) if dtype == "FLOAT" else int(f.value)
        set_value(obj, val, force)
    elif f.id in SELECTS:
        obj, _, labels, _ = SELECTS[f.id]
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


# ---------------- trip recorder ----------------
# When AC output falls from >TRIP_FROM_W straight to 0 while the AC out switch is
# still on (an overload / protection trip), append one JSON line to TRIP_LOG with
# every scalar field for the TRIP_PRE_S before and TRIP_POST_S after. Permanent
# record (not rotated), independent of HA's recorder retention.
TRIP_LOG = os.environ.get("PS2400_TRIP_LOG") or os.path.join(os.path.dirname(LOG_FILE) or ".", "trips.jsonl")
TRIP_FROM_W = 300
TRIP_PRE_S = 120
TRIP_POST_S = 30
_trip_lock = threading.Lock()
_trip_snap = {}
_trip_hist = collections.deque()
_trip = None


def _iso(ts):
    return datetime.datetime.fromtimestamp(ts).astimezone().isoformat(timespec="seconds")


def _trip_flush(reason):
    global _trip
    t, _trip = _trip, None
    t["closed_by"] = reason
    try:
        with open(TRIP_LOG, "a") as fh:
            fh.write(json.dumps(t, separators=(",", ":")) + "\n")
        log.warning("TRIP recorded at %s: load %s W, AC in %s W, battery %s%% -> %s",
                    t["trip_at"], t["load_before_w"], t["ac_input_w"], t["battery"], TRIP_LOG)
    except OSError as e:
        log.warning("could not write trip log: %s", e)


def trip_record(fields):
    global _trip
    now = time.time()
    with _trip_lock:
        prev_out = _trip_snap.get(45)
        for f in fields:
            if isinstance(f.value, (bool, int, float)):
                _trip_snap[f.id] = int(f.value) if isinstance(f.value, bool) else f.value
        row = {"t": _iso(now), **{str(k): v for k, v in sorted(_trip_snap.items())}}
        _trip_hist.append((now, row))
        while _trip_hist and now - _trip_hist[0][0] > TRIP_PRE_S:
            _trip_hist.popleft()
        if _trip is not None:
            _trip["after"].append(row)
            if now >= _trip["_until"]:
                _trip.pop("_until", None)
                _trip_flush("post-window")
            return
        out = _trip_snap.get(45)
        if (prev_out is not None and float(prev_out) > TRIP_FROM_W and out is not None
                and float(out) == 0 and _trip_snap.get(56)):
            _trip = {"trip_at": _iso(now), "load_before_w": prev_out,
                     "ac_input_w": _trip_snap.get(50), "battery": _trip_snap.get(1),
                     "before": [r for _, r in _trip_hist], "after": [], "_until": now + TRIP_POST_S}
            log.warning("TRIP detected: AC out %s W -> 0 with AC out switch on", prev_out)


def trip_on_disconnect():
    with _trip_lock:
        if _trip is not None:
            _trip["disconnected_at"] = _iso(time.time())
            _trip.pop("_until", None)
            _trip_flush("device-disconnect")


TRACE = os.environ.get("PS2400_TRACE") == "1"   # log every changed raw field (protocol mapping work)
_trace_last = {}


def on_update(fields):
    touch_last_seen()
    try:
        trip_record(fields)
    except Exception:
        log.exception("trip recorder failed")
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
    trip_on_disconnect()
    reset_energy_timestamps()
    save_energy_state(force=True)
    set_availability()


def full_resync():
    """Re-read everything from the unit and publish all of it, changed or not."""
    with lb_lock:
        client = lb
    if not client or not client.is_connected:
        return
    try:
        client.read_and_wait(READ_IDS, timeout=10)
    except Exception as e:
        log.warning("resync read failed: %s", e)
        return
    touch_last_seen(force=True)
    set_value("ip_address", current_ip, force=True)
    for pid, val in list(client.properties.items()):
        if pid in READ_IDS:
            apply_field(TTLVField(pid, None, val), force=True)
    with energy_lock:
        for energy_obj, total in energy_kwh.items():
            set_value(energy_obj, f"{round(total, 3):.3f}", force=True)
    publish_derived(force=True)


# ---------------- HA -> device ----------------
def write(fields):
    with lb_lock:
        client = lb
    if not client or not client.is_connected:
        return False
    try:
        if client.write_and_confirm(fields, timeout=5.0):
            return True
        return client.write_and_wait(fields, timeout=2.0)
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
    if not is_device_connected():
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
    for pid, (o, _, mn, mx, _, _, dtype) in NUMBERS.items():
        if o == obj:
            raw = float(payload)
            val = max(mn, min(mx, round(raw, 4) if dtype == "FLOAT" else int(raw)))
            write([field_for_property(pid, dtype, val)])
            return
    for pid, (o, _, labels, _) in SELECTS.items():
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


# ---------------- setup & auto-discovery ----------------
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


def make_client(ip):
    client = LandbookLocalClient(
        _device_keys["productKey"],
        _device_keys["deviceKey"],
        _device_keys["authKey"],
        ip,
        DEVICE_PORT,
    )
    client.on_update = on_update
    client.on_disconnect = on_device_disconnect
    return client


def scan_subnet_for_device(base_ip):
    """Scan the /24 subnet of base_ip for open DEVICE_PORT hosts."""
    try:
        net = ipaddress.ip_network(f"{base_ip}/24", strict=False)
    except ValueError:
        return []
    hosts = [str(h) for h in net.hosts() if str(h) != current_ip]

    def probe(ip):
        s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        s.settimeout(0.4)
        try:
            s.connect((ip, DEVICE_PORT))
            return ip
        except OSError:
            return None
        finally:
            s.close()

    with concurrent.futures.ThreadPoolExecutor(max_workers=64) as ex:
        return [ip for ip in ex.map(probe, hosts) if ip]


def device_loop():
    global lb, current_ip
    was_connected = False
    fail_streak = 0
    while True:
        try:
            if not is_device_connected():
                if was_connected:
                    set_availability()
                with lb_lock:
                    client = lb
                client.connect()
                log.info("PS2400 connected at %s:%d", current_ip, DEVICE_PORT)
                fail_streak = 0
                set_value("ip_address", current_ip, force=True)
                touch_last_seen(force=True)
                resync_now.set()
            was_connected = is_device_connected()
            time.sleep(1)
        except Exception as e:
            fail_streak += 1
            was_connected = False
            if fail_streak <= 3 or fail_streak % 5 == 0:
                log.warning("PS2400 connect failed (%s:%d, attempt %d): %s",
                            current_ip, DEVICE_PORT, fail_streak, e)
            if AUTO_DISCOVER and fail_streak in (3, 10) or (AUTO_DISCOVER and fail_streak > 10 and fail_streak % 10 == 0):
                log.info("Scanning %s/24 for PS2400 on port %d...", DEVICE_IP, DEVICE_PORT)
                for cand in scan_subnet_for_device(DEVICE_IP):
                    log.info("Testing candidate %s:%d...", cand, DEVICE_PORT)
                    trial = make_client(cand)
                    try:
                        trial.connect(timeout=5.0)
                        log.info("PS2400 discovered and authenticated at new IP %s!", cand)
                        with lb_lock:
                            old = lb
                            lb = trial
                            current_ip = cand
                        try:
                            old.disconnect()
                        except Exception:
                            pass
                        fail_streak = 0
                        was_connected = True
                        set_value("ip_address", current_ip, force=True)
                        touch_last_seen(force=True)
                        resync_now.set()
                        break
                    except Exception as te:
                        log.info("Candidate %s rejected: %s", cand, te)
                        try:
                            trial.disconnect()
                        except Exception:
                            pass
            if not is_device_connected():
                backoff = min(60, 10 * (2 ** min(fail_streak - 1, 3)))
                time.sleep(backoff)


def setup_logging():
    os.makedirs(os.path.dirname(LOG_FILE), exist_ok=True)
    fmt = logging.Formatter("%(asctime)s %(levelname)s %(message)s")
    fh = RotatingFileHandler(LOG_FILE, maxBytes=1_000_000, backupCount=3)
    fh.setFormatter(fmt)
    sh = logging.StreamHandler(sys.stdout)
    sh.setFormatter(fmt)
    log.handlers[:] = [fh, sh]
    log.setLevel(logging.INFO)


def _handle_signal(signum, frame):
    log.info("received signal %s; saving energy state and exiting", signum)
    save_energy_state(force=True)
    sys.exit(0)


def main():
    global mq, lb, UID, DEVICE, _device_keys
    setup_logging()
    signal.signal(signal.SIGTERM, _handle_signal)
    signal.signal(signal.SIGINT, _handle_signal)
    load_energy_state()

    _device_keys = device_keys()
    UID = f"ps2400_{_device_keys['deviceKey'][-4:].lower()}"
    DEVICE.update({
        "identifiers": [UID],
        "name": "PS2400",
        "manufacturer": "ECO-WORTHY / ALLWEI",
        "model": "PPS2400-3Plus",
    })
    with lb_lock:
        lb = make_client(current_ip)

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
            set_value("ip_address", current_ip, force=True)
            with energy_lock:
                for energy_obj, total in energy_kwh.items():
                    set_value(energy_obj, f"{round(total, 3):.3f}", force=True)
            for obj, payload in list(values.items()):
                set_value(obj, payload, force=True)
            set_availability(force=True)
        if resync_now.is_set() or time.monotonic() - last_resync > RESYNC_EVERY_S:
            resync_now.clear()
            last_resync = time.monotonic()
            if is_device_connected() and mq.is_connected():
                full_resync()
        save_energy_state()
        set_availability()


if __name__ == "__main__":
    main()
