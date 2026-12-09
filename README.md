# ECO-WORTHY / ALLWEI PPS2400 → Home Assistant

A local-LAN MQTT bridge and bespoke Home Assistant dashboard card for the **ECO-WORTHY / ALLWEI PPS2400** power station.

![PPS2400 Energy Console Dashboard](docs/dashboard-preview.png)

It's not affiliated with ECO-WORTHY, ALLWEI or Landbook. It's a community project that comes with no warranty.

- **Local control.** Talks directly to the power station over its local LAN protocol (TCP 6607). The vendor cloud is used only once to fetch the unit's local keys, which are cached afterwards.
- **DHCP drift resilient.** Automatically scans your `/24` subnet on port `6607` and authenticates with your cached keys if the unit's IP changes.
- **100% of TSL controls mapped.** Every writable setting exposed by the device TSL (15/15) is mapped into Home Assistant via standard MQTT discovery — no custom Python HA integration required.
- **HA Energy Dashboard ready.** Persistent trapezoidal `kWh` counters (`total_increasing`) for Solar input, Wall AC input, and AC output.
- **Custom modern Lovelace card.** Includes [`ps2400-card.js`](ps2400-card.js), a zero-dependency dark energy console with animated battery ring, live power-flow schematic, tactile output controls, segmented charge speed selector, interactive HA history chart, and collapsible settings drawer.
- **Tested on:** PPS2400-3Plus. Other PPS2400 / Landbook-app variants will likely work — please open an issue with your results.

## What you get in Home Assistant (34 entities)

### Live Telemetry & Energy
| Entity | Type | Notes |
|---|---|---|
| Battery | sensor (%) | |
| Energy remaining | sensor (Wh) | Derived from `battery % × PS2400_CAPACITY_WH` |
| Net power | sensor (W) | `total_input - ac_out_power` |
| Operating state | sensor | `Solar Charging`, `AC Charging`, `Dual Charging`, `Pass-Through`, `Discharging`, `Standby` |
| Total input / Solar input / AC input | sensor (W) | Total = solar (XT60) + AC wall |
| AC out power / DC 12V out power / USB out power / Total output | sensor (W) | Total = AC + DC + USB |
| Time remaining | sensor (min) | Jumps when load changes |
| Time to full | sensor (min) | Shown while charging; `unknown` when idle |
| Charging | binary_sensor | `device_class: battery_charging` |
| Solar / Wall charge / AC output energy | sensor (kWh) | Persistent `total_increasing` counters for HA's Energy Dashboard |
| Screen on | binary_sensor (diagnostic) | Display sleeps a few seconds after any change |
| Last seen / IP address | sensor (diagnostic) | Remain readable even when the station is offline |

### Controls (15/15 TSL RW properties)
| Entity | Type | Notes |
|---|---|---|
| AC out, DC 12V out, USB out | switch | Output port controls |
| ATS, Super power, Breathing lamp | switch | Feature toggles |
| Charge mode | select | `N-Charging` / `Q-Charging` / `S-Charging` |
| LED light | select | `Off` / `Low` / `Medium` / `High` / `SOS` |
| Screen brightness | select | `Normal` / `High` |
| Eco mode, Eco power (W), Eco time (min) | switch + numbers | AC inverter auto-shutoff below threshold |
| Unit standby, DC standby, Screen timeout | number (min, config) | Hardware auto-standby timers |
| FIT electricity rate | number (config) | `0.0000`–`99.9999` float rate setting |
| Currency | select (config) | `USD` / `EUR` / `RMB` |

## Setup

### 1. Run the MQTT bridge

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
PS2400_CREDS=./config/creds.json PS2400_KEY_CACHE=./config/device_cache.json \
PS2400_ENERGY_STATE=./config/energy_state.json PS2400_LOG=./logs/bridge.log \
python3 ps2400_ha_bridge.py
```

> **macOS note:** macOS's *Local Network* privacy setting silently blocks background or launchd-started Python from reaching hosts on the same subnet (`EHOSTUNREACH`). Run the bridge in Docker or on a Linux host instead.

### 2. Install the Custom Energy Console Card

1. Copy [`ps2400-card.js`](ps2400-card.js) to your Home Assistant `www` folder:
   ```text
   /config/www/ps2400-card/ps2400-card.js
   ```
2. In Home Assistant, go to **Settings → Dashboards → ⋮ → Resources → Add Resource**:
   - **URL:** `/local/ps2400-card/ps2400-card.js`
   - **Resource type:** `JavaScript Module`
3. Create a dashboard (or add a panel view) using [`ps2400_dashboard.yaml`](ps2400_dashboard.yaml):
   ```yaml
   type: custom:ps2400-card
   title: PPS2400 Power Station
   capacity_wh: 2048
   prefix: ps2400   # optional: match MQTT_TOPIC_ROOT for multi-unit setups
   ```

### 3. Low-battery alerts (optional)

[`examples/low-battery-alert.yaml`](examples/low-battery-alert.yaml) is a ready-made automation that pushes to your phone when the battery drops below 50%, 20% and 10% while nothing is charging it. The 20% and 10% pushes are iOS critical alerts. Change `notify.mobile_app_your_phone` to your own notify action.

To test it without draining the battery, publish a fake reading; the bridge overwrites it with the real value at its next poll:

```bash
mosquitto_pub -h <broker> -t ps2400/state/battery -m 45 -r
```

## Configuration (environment variables)

| Variable | Default | Notes |
|---|---|---|
| `PS2400_HOST` | *(required)* | Power station LAN IP |
| `PS2400_PORT` | `6607` | |
| `PS2400_AUTO_DISCOVER` | `1` | Set to `0` to disable `/24` subnet scan fallback on IP drift |
| `PS2400_CAPACITY_WH` | `2048` | Rated capacity in Wh (for Energy Remaining) |
| `MQTT_HOST` | *(required)* | |
| `MQTT_PORT` | `1883` | |
| `MQTT_USERNAME` / `MQTT_PASSWORD` | none | |
| `LANDBOOK_EMAIL` / `LANDBOOK_PASSWORD` | none | Alternative to `creds.json` |
| `LANDBOOK_REGION` | `us` | |
| `PS2400_DEVICE_KEY` | first device | Picks a unit when your account has several |
| `MQTT_TOPIC_ROOT` | `ps2400` | Change per unit if running multiple bridges |
| `HA_DISCOVERY_PREFIX` | `homeassistant` | |
| `PS2400_TRACE` | off | Set to `1` to log every raw property change |
| `PS2400_CREDS` / `PS2400_KEY_CACHE` / `PS2400_ENERGY_STATE` / `PS2400_LOG` | `/config/...`, `/logs/...` | Persistence paths |

**Run only one copy per power station.** Two bridges fight over the unit's single local session and MQTT client id.

## Trip log

If AC output drops from over 300 W straight to 0 while the AC out switch is still on (an overload or protection trip), the bridge appends one JSON line to `trips.jsonl` next to its log file (override with `PS2400_TRIP_LOG`). Each line holds every numeric field for the 2 minutes before and 30 seconds after the trip, including the unidentified ids, so trips can be compared later. The file is never rotated.

## Protocol notes (property ids)

The local protocol and cloud key fetch come from [`landbook-api`](https://github.com/zackwag/landbook-api) (MIT).

| id | Meaning | Status |
|---|---|---|
| 1 | Battery % | Verified |
| 2 | Minutes remaining | Verified |
| 3 | Minutes to full (stale when idle) | Verified |
| 4 | Total input W (`= 48 + 50`) | Verified |
| 5 | Total output W (AC + DC 12V + USB) | Verified |
| 45 | AC output W (inverter only) | Verified |
| 44 | DC 12V output W | Verified |
| 49 | USB output W | Verified |
| 15 | Charging flag (`0`/`1`) | Verified |
| 16 / 17 / 19 | Unit standby / Screen timeout / DC standby (min) | TSL RW |
| 27 | Charge mode enum (`1`=N, `2`=Q, `3`=S; `0` ignored) | Verified |
| 29 / 30 / 41 | ATS / Super power / Breathing lamp | Verified |
| 31 | Screen brightness (`0`=Normal, `1`=High; negative sentinel when asleep) | Verified |
| 32 / 55 / 56 | USB / DC 12V / AC output switches | Verified |
| 34 | Eco struct (`1`=on/off, `2`=power W, `3`=time min) | Verified |
| 42 / 43 | FIT electricity rate (float) / Currency (`0`=USD, `1`=EUR, `2`=RMB) | TSL RW |
| 46 | LED (`0`=Off … `4`=SOS) | Verified |
| 48 | Solar (XT60) input W | Verified |
| 50 | AC input W | Verified |
| 28, 47 | Unidentified read-only telemetry (`47` reads `2` in standby; likely a status or protection code). Published as diagnostic `sensor.ps2400_raw_<id>` so HA records their history | Help wanted |

If you can trigger `28` or `47` (for example, by noting their values when the unit trips or shows a fault, or from `trips.jsonl`), please open an issue or PR!

## License

MIT
