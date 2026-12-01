# ECO-WORTHY / ALLWEI PPS2400 → Home Assistant

A small bridge that connects an **ECO-WORTHY / ALLWEI PPS2400** power station to **Home Assistant**. It talks to the unit over your local network and shows it in HA through MQTT discovery.

It's not affiliated with ECO-WORTHY, ALLWEI or Landbook. It's a community project that comes with no warranty.

- **Local control.** The bridge talks to the power station directly over its LAN protocol (TCP 6607). The vendor cloud is used only once, to fetch the unit's local keys, and those keys are cached afterwards. If the cloud goes down, the bridge keeps running.
- **No custom HA integration to install.** Everything shows up through HA's standard MQTT integration as one device, **PS2400**.
- **Tested on:** PPS2400-3Plus. Other PPS2400 variants that use the same Landbook app will probably work. Please open an issue with your results.

## What you get in Home Assistant

| Entity | Type | Notes |
|---|---|---|
| Battery | sensor (%) | |
| Time remaining | sensor (min) | Jumps when the load changes |
| Time to full | sensor (min) | Only shown while charging; "unknown" otherwise |
| Charging | binary_sensor | |
| Total input / Solar input / AC input | sensor (W) | Total = solar + AC |
| AC out power | sensor (W) | |
| AC out, DC 12V out, USB out | switch | |
| ATS, Super power, Breathing lamp | switch | |
| Charge mode | select | N-Charging / Q-Charging / S-Charging |
| LED light | select | Off / Low / Medium / High / SOS |
| Screen brightness | select | Normal / High |
| Screen on | binary_sensor (diagnostic) | The display sleeps a few seconds after any change |
| Eco mode, Eco power (W), Eco time (min) | switch + numbers | The unit's auto-off: outputs turn off after *Eco time* below *Eco power* |

There's a ready-made dashboard in [`ps2400_dashboard.yaml`](ps2400_dashboard.yaml).

## Requirements

- The power station on Wi-Fi, set up in the **Landbook** app. Give it a DHCP reservation so its IP doesn't change.
- An MQTT broker that Home Assistant already uses, such as the Mosquitto add-on, with HA's MQTT integration set up.
- Docker on a machine on the same LAN, or Python 3.11+ if you'd rather run it directly.
- The machine running the bridge must be able to reach the power station on TCP 6607. If it's on an IoT VLAN, allow that through your firewall.

## Setup

```bash
git clone https://github.com/kodiconnect/ecoworthy-pps2400-ha.git
cd ecoworthy-pps2400-ha
mkdir -p config logs
cp creds.example.json config/creds.json     # your Landbook app login
chmod 600 config/creds.json
cp docker-compose.example.yml docker-compose.yml   # set PS2400_HOST and MQTT_HOST
docker compose up -d --build
docker compose logs -f
```

Within a few seconds, a **PS2400** device appears under *Settings → Devices & services → MQTT*.

**Running without Docker:**

```bash
pip install landbook-api==0.10.1 paho-mqtt==2.2.0 cryptography pycryptodome
PS2400_HOST=192.168.1.100 MQTT_HOST=192.168.1.2 \
PS2400_CREDS=./config/creds.json PS2400_KEY_CACHE=./config/device_cache.json PS2400_LOG=./logs/bridge.log \
python3 ps2400_ha_bridge.py
```

> **macOS note:** macOS's *Local Network* privacy setting silently blocks background or launchd-started Python from reaching hosts on the same subnet (you get EHOSTUNREACH). Run the bridge in Docker or on a Linux box instead.

### Configuration (environment variables)

| Variable | Default | |
|---|---|---|
| `PS2400_HOST` | *(required)* | Power station LAN IP |
| `PS2400_PORT` | `6607` | |
| `MQTT_HOST` | *(required)* | |
| `MQTT_PORT` | `1883` | |
| `MQTT_USERNAME` / `MQTT_PASSWORD` | none | |
| `LANDBOOK_EMAIL` / `LANDBOOK_PASSWORD` | none | Alternative to `creds.json` |
| `LANDBOOK_REGION` | `us` | |
| `PS2400_DEVICE_KEY` | first device | Picks a unit when your account has several |
| `MQTT_TOPIC_ROOT` | `ps2400` | Change it if you run one bridge per unit |
| `HA_DISCOVERY_PREFIX` | `homeassistant` | |
| `PS2400_TRACE` | off | Set to `1` to log every raw property change |
| `PS2400_CREDS` / `PS2400_KEY_CACHE` / `PS2400_LOG` | `/config/...`, `/logs/...` | |

**Run only one copy per power station.** Two bridges fight over the unit's single local session and the MQTT client id.

### MQTT topics

- State: `<root>/state/<object>` (retained)
- Commands: `<root>/set/<object>`
  - switches take `ON` / `OFF`
  - selects take the option label
  - numbers take an integer
- Availability: `<root>/status`. It reads `online` only while both the broker and the power station are connected. The MQTT last-will sets it to `offline`.

## Protocol notes (property ids)

The local protocol and cloud key fetch come from [`landbook-api`](https://github.com/zackwag/landbook-api) (MIT). The id-to-meaning map below was worked out on a PPS2400-3Plus by toggling things in the app with `PS2400_TRACE=1`.

| id | Meaning |
|---|---|
| 1 | Battery % |
| 2 | Minutes remaining |
| 3 | Minutes to full. Stale when not charging; *not* USB power |
| 4 | Total input W (= 48 + 50) |
| 5 | AC output W (45 mirrors it) |
| 15 | Charging flag |
| 27 | Charge mode enum: 1 = N, 2 = Q, 3 = S. It sometimes reports 0, which is ignored |
| 29 / 30 / 41 | ATS / Super power / Breathing lamp |
| 31 | Screen brightness: 0 = Normal, 1 = High while awake; a large negative sentinel while the display is asleep |
| 32 / 55 / 56 | USB / DC 12V / AC output switches |
| 34 | Eco struct: {1: on/off, 2: power threshold W, 3: time min} |
| 46 | LED: 0 = Off … 4 = SOS |
| 48 | Solar (XT60) input W |
| 50 | AC input W |

If your unit reports something different, run with `PS2400_TRACE=1`, toggle the setting in the app, and open an issue with the log lines.

## Design notes

These rules each come from a real bug found while building the bridge:

- **Nothing blocks paho's network thread.** Device writes can take seconds, so commands are queued and run by a worker thread.
- **Discovery, state and availability are all retained,** so HA has values immediately after any restart.
- **Everything is re-published** after any reconnect, and every 5 minutes as a resync.
- **State values are published as plain values** that HA can read directly. An early version published JSON without a `value_template`, so selects showed "unknown".

## License

MIT
