/**
 * PPS2400 Energy Console — Custom Home Assistant Lovelace Card
 * Zero-dependency Web Component with Shadow DOM, animated SVG battery ring,
 * live power flow schematic, tactile control dock, segmented charge mode
 * selector, interactive HA recorder history chart, and collapsible settings.
 *
 * Resource URL: /local/ps2400-card/ps2400-card.js
 * Card type:    custom:ps2400-card
 */

const CARD_VERSION = "1.1.0";

function buildEntities(prefix = "ps2400") {
  const p = prefix.replace(/[^a-zA-Z0-9_]/g, "");
  return {
    battery: `sensor.${p}_battery`,
    solarIn: `sensor.${p}_solar_input`,
    acIn: `sensor.${p}_ac_input`,
    totalIn: `sensor.${p}_charge_power`,
    acOutPower: `sensor.${p}_ac_out_power`,
    netPower: `sensor.${p}_net_power`,
    energyRem: `sensor.${p}_energy_remaining`,
    timeRem: `sensor.${p}_time_remaining`,
    timeToFull: `sensor.${p}_time_to_full`,
    opState: `sensor.${p}_operating_state`,
    solarEnergy: `sensor.${p}_solar_energy`,
    acInEnergy: `sensor.${p}_ac_in_energy`,
    acOutEnergy: `sensor.${p}_ac_out_energy`,
    lastSeen: `sensor.${p}_last_seen`,
    ipAddress: `sensor.${p}_ip_address`,
    charging: `binary_sensor.${p}_charging`,
    screenOn: `binary_sensor.${p}_screen_on`,
    swAcOut: `switch.${p}_ac_out`,
    swDcOut: `switch.${p}_dc_out`,
    swUsbOut: `switch.${p}_usb_out`,
    swAts: `switch.${p}_ats`,
    swSuper: `switch.${p}_super_power`,
    swLamp: `switch.${p}_breathing_lamp`,
    swEco: `switch.${p}_eco`,
    selChargeMode: `select.${p}_charge_mode`,
    selLed: `select.${p}_led`,
    selBrightness: `select.${p}_screen_brightness`,
    numEcoPower: `number.${p}_eco_power`,
    numEcoTime: `number.${p}_eco_time`,
    numUnitStandby: `number.${p}_device_standby_time`,
    numScreenOff: `number.${p}_screen_off_time`,
    numDcStandby: `number.${p}_dc_standby_time`,
  };
}

const ICONS = {
  bolt: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`,
  solar: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`,
  plug: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22v-5"/><path d="M9 8V2"/><path d="M15 8V2"/><path d="M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z"/></svg>`,
  outlet: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M9 9v3M15 9v3M12 16h.01"/></svg>`,
  carBattery: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="13" rx="2"/><path d="M6 7V5h3v2M15 7V5h3v2M7 13h4M15 11v4M13 13h4"/></svg>`,
  usb: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="7" r="1.5"/><circle cx="18" cy="11" r="1.5"/><path d="M12 22v-9l6-2"/><path d="M12 15l-2-3V8.5"/><path d="M12 2v11"/><path d="M9.5 4.5 12 2l2.5 2.5"/></svg>`,
  ats: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M16 3l4 4-4 4"/><path d="M20 7H4"/><path d="M8 21l-4-4 4-4"/><path d="M4 17h16"/></svg>`,
  lamp: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6"/><path d="M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z"/></svg>`,
  batteryCore: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="4" width="14" height="18" rx="2.5"/><path d="M9 2h6"/><path d="M12.5 9l-2.5 4h4l-2.5 4"/></svg>`,
  sliders: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="2" y1="14" x2="6" y2="14"/><line x1="10" y1="8" x2="14" y2="8"/><line x1="18" y1="16" x2="22" y2="16"/></svg>`,
  chevron: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>`,
  info: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/></svg>`,
  clock: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/></svg>`,
};

function formatDuration(minutes) {
  if (minutes === null || minutes === undefined || Number.isNaN(minutes)) return "—";
  const m = Math.round(minutes);
  if (m <= 0) return "0m";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const remM = m % 60;
  if (h < 24) return remM ? `${h}h ${remM}m` : `${h}h`;
  const d = Math.floor(h / 24);
  const remH = h % 24;
  return remH ? `${d}d ${remH}h` : `${d}d`;
}

function formatRelativeTime(iso) {
  if (!iso || iso === "unknown" || iso === "unavailable") return null;
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return null;
  const diffS = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (diffS < 60) return "just now";
  if (diffS < 3600) return `${Math.floor(diffS / 60)}m ago`;
  if (diffS < 86400) return `${Math.floor(diffS / 3600)}h ago`;
  return `${Math.floor(diffS / 86400)}d ago`;
}

function formatWatts(w) {
  if (w === null || w === undefined || Number.isNaN(w)) return "—";
  const r = Math.round(w);
  return `${r.toLocaleString()} W`;
}

function formatKwh(v) {
  if (v === null || v === undefined || Number.isNaN(v)) return "0.00 kWh";
  return `${Number(v).toFixed(2)} kWh`;
}

class Ps2400Card extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._config = {};
    this._E = buildEntities("ps2400");
    this._allIds = Object.values(this._E);
    this._hass = null;
    this._lastSig = "";
    this._settingsOpen = false;
    this._pending = new Set();
    this._chartRange = 24; // hours: 6, 24, 168
    this._chartData = null;
    this._chartLoading = false;
    this._chartLastFetch = 0;
    this._chartSeries = { battery: true, solar: true, wall: true, acOut: true };
    this._hoverIdx = null;
    this._built = false;
  }

  setConfig(config) {
    this._config = {
      title: "PPS2400 Power Station",
      capacity_wh: 2048,
      prefix: "ps2400",
      ...config,
    };
    this._E = buildEntities(this._config.prefix || "ps2400");
    this._allIds = Object.values(this._E);
  }

  getCardSize() {
    return 10;
  }

  set hass(hass) {
    this._hass = hass;
    const sig = this._computeSig(hass);
    if (!this._built) {
      this._buildShell();
      this._built = true;
    }
    if (sig !== this._lastSig) {
      this._lastSig = sig;
      this._updateView();
    }
    const now = Date.now();
    if (!this._chartLoading && (now - this._chartLastFetch > 60_000 || !this._chartData)) {
      this._fetchHistory();
    }
  }

  _computeSig(hass) {
    return this._allIds.map((id) => {
      const s = hass.states[id];
      return s ? `${s.state}|${s.last_updated}` : "x";
    }).join(";");
  }

  _state(id) {
    return this._hass?.states?.[id]?.state ?? "unavailable";
  }

  _num(id) {
    const v = this._state(id);
    if (v === "unavailable" || v === "unknown" || v === "None" || v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }

  _isAvailable(id) {
    const v = this._state(id);
    return v !== "unavailable" && v !== "unknown";
  }

  _openMoreInfo(entityId) {
    this.dispatchEvent(
      new CustomEvent("hass-more-info", {
        bubbles: true,
        composed: true,
        detail: { entityId },
      })
    );
  }

  async _toggleSwitch(entityId) {
    if (!this._hass || !this._isAvailable(entityId)) return;
    this._pending.add(entityId);
    this._updateView();
    try {
      await this._hass.callService("switch", "toggle", { entity_id: entityId });
    } catch (e) {
      console.error("ps2400 toggle error", e);
    } finally {
      setTimeout(() => {
        this._pending.delete(entityId);
        this._updateView();
      }, 900);
    }
  }

  async _selectOption(entityId, option) {
    if (!this._hass || !this._isAvailable(entityId)) return;
    this._pending.add(entityId);
    this._updateView();
    try {
      await this._hass.callService("select", "select_option", {
        entity_id: entityId,
        option,
      });
    } catch (e) {
      console.error("ps2400 select error", e);
    } finally {
      setTimeout(() => {
        this._pending.delete(entityId);
        this._updateView();
      }, 900);
    }
  }

  async _setNumber(entityId, value) {
    if (!this._hass || !this._isAvailable(entityId)) return;
    const num = Number(value);
    if (!Number.isFinite(num)) return;
    this._pending.add(entityId);
    this._updateView();
    try {
      await this._hass.callService("number", "set_value", {
        entity_id: entityId,
        value: num,
      });
    } catch (e) {
      console.error("ps2400 number error", e);
    } finally {
      setTimeout(() => {
        this._pending.delete(entityId);
        this._updateView();
      }, 900);
    }
  }

  async _fetchHistory() {
    if (!this._hass || this._chartLoading) return;
    this._chartLoading = true;
    this._chartLastFetch = Date.now();
    try {
      const end = new Date();
      const start = new Date(end.getTime() - this._chartRange * 3600 * 1000);
      const ids = [
        this._E.battery,
        this._E.solarIn,
        this._E.acIn,
        this._E.acOutPower,
      ].join(",");
      const url = `history/period/${start.toISOString()}?end_time=${end.toISOString()}&filter_entity_id=${ids}&minimal_response&no_attributes&significant_changes_only=0`;
      const res = await this._hass.callApi("GET", url);
      this._chartData = this._processHistory(res, start.getTime(), end.getTime());
      this._renderChart();
    } catch (e) {
      console.warn("ps2400 history fetch failed", e);
    } finally {
      this._chartLoading = false;
    }
  }

  _processHistory(raw, startMs, endMs) {
    const map = {};
    if (Array.isArray(raw)) {
      for (const series of raw) {
        if (!Array.isArray(series) || !series.length) continue;
        const eid = series[0].entity_id;
        map[eid] = series
          .map((pt) => ({
            t: Date.parse(pt.last_changed || pt.last_updated),
            v: Number(pt.state),
          }))
          .filter((pt) => Number.isFinite(pt.t) && Number.isFinite(pt.v))
          .sort((a, b) => a.t - b.t);
      }
    }
    const buckets = 72;
    const step = (endMs - startMs) / (buckets - 1);
    const sample = (arr, t) => {
      if (!arr || !arr.length) return null;
      let val = null;
      for (let i = 0; i < arr.length; i++) {
        if (arr[i].t <= t) val = arr[i].v;
        else break;
      }
      return val;
    };
    const points = [];
    for (let i = 0; i < buckets; i++) {
      const t = startMs + i * step;
      points.push({
        t,
        battery: sample(map[this._E.battery], t),
        solar: sample(map[this._E.solarIn], t),
        wall: sample(map[this._E.acIn], t),
        acOut: sample(map[this._E.acOutPower], t),
      });
    }
    return { startMs, endMs, points };
  }

  _buildShell() {
    this.shadowRoot.innerHTML = `
      <style>
        :host {
          display: block;
          font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Inter", "Segoe UI", Roboto, sans-serif;
          color: #eef2f8;
          -webkit-font-smoothing: antialiased;
          --bg-base: #0b0f17;
          --bg-card: rgba(18, 24, 36, 0.86);
          --bg-card-hover: rgba(25, 34, 50, 0.92);
          --bg-elev: rgba(255, 255, 255, 0.04);
          --border: rgba(255, 255, 255, 0.075);
          --border-strong: rgba(255, 255, 255, 0.14);
          --text-primary: #f1f5f9;
          --text-secondary: #8b9bb4;
          --text-muted: #5b6b84;
          --emerald: #10b981;
          --emerald-bright: #34d399;
          --amber: #f59e0b;
          --cyan: #38bdf8;
          --violet: #a78bfa;
          --orange: #fb923c;
          --red: #f87171;
          --radius-xl: 22px;
          --radius-lg: 16px;
          --radius-md: 12px;
          --radius-sm: 9px;
        }

        * { box-sizing: border-box; }

        .console {
          position: relative;
          max-width: 1180px;
          margin: 0 auto;
          padding: 20px;
          border-radius: 26px;
          background: radial-gradient(1200px 500px at 15% -10%, var(--ambient-glow, rgba(16, 185, 129, 0.14)), transparent 60%),
                      radial-gradient(900px 450px at 90% 0%, rgba(56, 189, 248, 0.08), transparent 55%),
                      var(--bg-base);
          border: 1px solid var(--border);
          box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
          transition: background 0.6s ease;
        }

        .console.state-solar { --ambient-glow: rgba(245, 158, 11, 0.18); }
        .console.state-ac    { --ambient-glow: rgba(56, 189, 248, 0.18); }
        .console.state-dual  { --ambient-glow: rgba(16, 185, 129, 0.22); }
        .console.state-dis   { --ambient-glow: rgba(251, 146, 60, 0.16); }
        .console.state-off   { --ambient-glow: rgba(248, 113, 113, 0.10); }

        /* Header */
        .header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 16px;
          margin-bottom: 18px;
          flex-wrap: wrap;
        }

        .brand {
          display: flex;
          align-items: center;
          gap: 14px;
        }

        .brand-mark {
          width: 44px;
          height: 44px;
          border-radius: 14px;
          background: linear-gradient(135deg, rgba(16, 185, 129, 0.22), rgba(56, 189, 248, 0.14));
          border: 1px solid rgba(52, 211, 153, 0.28);
          display: grid;
          place-items: center;
          color: var(--emerald-bright);
          box-shadow: 0 0 24px rgba(16, 185, 129, 0.18);
        }
        .brand-mark svg { width: 22px; height: 22px; }

        .brand-title {
          font-size: 20px;
          font-weight: 700;
          letter-spacing: -0.02em;
          color: var(--text-primary);
          line-height: 1.15;
        }

        .brand-sub {
          font-size: 12.5px;
          color: var(--text-secondary);
          margin-top: 3px;
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
        }

        .dot-sep {
          width: 3px;
          height: 3px;
          border-radius: 50%;
          background: var(--text-muted);
          display: inline-block;
        }

        .status-pill {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          padding: 7px 14px;
          border-radius: 999px;
          font-size: 12.5px;
          font-weight: 600;
          letter-spacing: 0.01em;
          background: rgba(16, 185, 129, 0.12);
          border: 1px solid rgba(52, 211, 153, 0.28);
          color: var(--emerald-bright);
          white-space: nowrap;
        }
        .status-pill.solar {
          background: rgba(245, 158, 11, 0.14);
          border-color: rgba(245, 158, 11, 0.35);
          color: #fbbf24;
        }
        .status-pill.ac {
          background: rgba(56, 189, 248, 0.14);
          border-color: rgba(56, 189, 248, 0.35);
          color: #7dd3fc;
        }
        .status-pill.discharging {
          background: rgba(251, 146, 60, 0.14);
          border-color: rgba(251, 146, 60, 0.35);
          color: #fdba74;
        }
        .status-pill.offline {
          background: rgba(248, 113, 113, 0.12);
          border-color: rgba(248, 113, 113, 0.30);
          color: #fca5a5;
        }

        .pulse-dot {
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: currentColor;
          box-shadow: 0 0 10px currentColor;
          animation: pulse 2.2s infinite ease-in-out;
        }
        .status-pill.offline .pulse-dot { animation: none; opacity: 0.85; }

        @keyframes pulse {
          0%, 100% { transform: scale(1); opacity: 1; }
          50% { transform: scale(0.75); opacity: 0.45; }
        }

        /* Offline banner */
        .offline-banner {
          display: none;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding: 11px 16px;
          margin-bottom: 16px;
          border-radius: var(--radius-md);
          background: rgba(248, 113, 113, 0.08);
          border: 1px solid rgba(248, 113, 113, 0.22);
          color: #fecaca;
          font-size: 13px;
        }
        .offline-banner.show { display: flex; }
        .offline-banner span { color: #fca5a5; font-weight: 500; }

        /* Cards */
        .card {
          background: var(--bg-card);
          border: 1px solid var(--border);
          border-radius: var(--radius-xl);
          padding: 20px;
          backdrop-filter: blur(14px);
          -webkit-backdrop-filter: blur(14px);
        }

        .card-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          margin-bottom: 14px;
        }

        .card-title {
          font-size: 12px;
          font-weight: 600;
          text-transform: uppercase;
          letter-spacing: 0.08em;
          color: var(--text-secondary);
        }

        /* Hero Grid */
        .hero-grid {
          display: grid;
          grid-template-columns: 320px 1fr;
          gap: 16px;
          margin-bottom: 16px;
        }

        /* Battery Ring Card */
        .battery-card {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: space-between;
        }

        .ring-wrap {
          position: relative;
          width: 210px;
          height: 196px;
          display: grid;
          place-items: center;
          cursor: pointer;
        }

        .ring-svg {
          width: 210px;
          height: 210px;
          overflow: visible;
        }

        .ring-center {
          position: absolute;
          inset: 0;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          padding-top: 4px;
          text-align: center;
        }

        .soc-row {
          display: flex;
          align-items: baseline;
          gap: 2px;
        }

        .soc-val {
          font-size: 48px;
          font-weight: 700;
          letter-spacing: -0.04em;
          line-height: 1;
          font-variant-numeric: tabular-nums;
          color: var(--text-primary);
        }

        .soc-unit {
          font-size: 20px;
          font-weight: 600;
          color: var(--text-secondary);
        }

        .wh-sub {
          font-size: 12.5px;
          color: var(--text-secondary);
          margin-top: 6px;
          font-variant-numeric: tabular-nums;
        }

        .charge-badge {
          margin-top: 8px;
          display: inline-flex;
          align-items: center;
          gap: 4px;
          padding: 3px 9px;
          border-radius: 999px;
          font-size: 11px;
          font-weight: 600;
          background: rgba(16, 185, 129, 0.16);
          color: var(--emerald-bright);
          opacity: 0;
          transform: translateY(3px);
          transition: all 0.25s ease;
        }
        .charge-badge.active { opacity: 1; transform: translateY(0); }
        .charge-badge svg { width: 12px; height: 12px; }

        .battery-stats {
          width: 100%;
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 10px;
          margin-top: 8px;
        }

        .mini-stat {
          background: var(--bg-elev);
          border: 1px solid var(--border);
          border-radius: var(--radius-md);
          padding: 10px 12px;
          cursor: pointer;
          transition: border-color 0.2s;
        }
        .mini-stat:hover { border-color: var(--border-strong); }
        .mini-stat-label {
          font-size: 11px;
          color: var(--text-secondary);
          margin-bottom: 3px;
        }
        .mini-stat-val {
          font-size: 16px;
          font-weight: 700;
          font-variant-numeric: tabular-nums;
          color: var(--text-primary);
        }
        .mini-stat-val.pos { color: var(--emerald-bright); }
        .mini-stat-val.neg { color: var(--orange); }

        /* Power Flow Card */
        .flow-card {
          display: flex;
          flex-direction: column;
          justify-content: space-between;
        }

        .flow-svg-wrap {
          width: 100%;
          flex: 1;
          display: grid;
          place-items: center;
          min-height: 215px;
        }

        .flow-svg {
          width: 100%;
          height: 220px;
          max-width: 680px;
          overflow: visible;
        }

        .flow-path-bg {
          fill: none;
          stroke: rgba(255, 255, 255, 0.07);
          stroke-width: 3;
          stroke-linecap: round;
        }

        .flow-path-active {
          fill: none;
          stroke-width: 3.5;
          stroke-linecap: round;
          stroke-dasharray: 8 14;
          opacity: 0;
          transition: opacity 0.35s ease;
        }
        .flow-path-active.on {
          opacity: 1;
          animation: flowMove var(--flow-speed, 1.4s) linear infinite;
        }

        @keyframes flowMove {
          from { stroke-dashoffset: 44; }
          to   { stroke-dashoffset: 0; }
        }

        .energy-strip {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 10px;
          margin-top: 12px;
          padding-top: 12px;
          border-top: 1px solid var(--border);
        }

        .energy-pill {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 8px 12px;
          border-radius: var(--radius-sm);
          background: var(--bg-elev);
          font-size: 12px;
          cursor: pointer;
        }
        .energy-pill-lbl { color: var(--text-secondary); display: flex; align-items: center; gap: 6px; }
        .energy-dot { width: 7px; height: 7px; border-radius: 50%; }
        .energy-pill-val { font-weight: 600; font-variant-numeric: tabular-nums; color: var(--text-primary); }

        /* Controls Dock */
        .dock-grid {
          display: grid;
          grid-template-columns: repeat(6, 1fr);
          gap: 12px;
          margin-bottom: 16px;
        }

        .ctrl-tile {
          position: relative;
          background: var(--bg-card);
          border: 1px solid var(--border);
          border-radius: var(--radius-lg);
          padding: 15px 14px;
          cursor: pointer;
          user-select: none;
          transition: transform 0.15s ease, background 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease;
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        .ctrl-tile:hover {
          background: var(--bg-card-hover);
          border-color: var(--border-strong);
          transform: translateY(-1px);
        }
        .ctrl-tile:active { transform: scale(0.98); }
        .ctrl-tile.disabled { opacity: 0.45; cursor: not-allowed; }

        .ctrl-tile.on {
          border-color: var(--tile-border, rgba(52, 211, 153, 0.45));
          background: linear-gradient(160deg, var(--tile-bg, rgba(16, 185, 129, 0.16)), rgba(18, 24, 36, 0.9));
          box-shadow: 0 8px 24px var(--tile-shadow, rgba(16, 185, 129, 0.12));
        }

        .ctrl-top {
          display: flex;
          align-items: center;
          justify-content: space-between;
        }

        .ctrl-icon {
          width: 36px;
          height: 36px;
          border-radius: 11px;
          background: rgba(255, 255, 255, 0.05);
          display: grid;
          place-items: center;
          color: var(--text-secondary);
          transition: all 0.2s ease;
        }
        .ctrl-icon svg { width: 19px; height: 19px; }

        .ctrl-tile.on .ctrl-icon {
          background: var(--tile-icon-bg, rgba(16, 185, 129, 0.22));
          color: var(--tile-accent, #34d399);
          box-shadow: 0 0 14px var(--tile-shadow, rgba(16, 185, 129, 0.25));
        }

        .ctrl-info-btn {
          width: 24px;
          height: 24px;
          border-radius: 50%;
          border: none;
          background: transparent;
          color: var(--text-muted);
          display: grid;
          place-items: center;
          cursor: pointer;
          padding: 0;
          opacity: 0.7;
          transition: opacity 0.2s, color 0.2s, background 0.2s;
        }
        .ctrl-info-btn:hover { opacity: 1; color: var(--text-primary); background: rgba(255,255,255,0.08); }
        .ctrl-info-btn svg { width: 14px; height: 14px; }

        .ctrl-name {
          font-size: 13.5px;
          font-weight: 600;
          color: var(--text-primary);
          line-height: 1.2;
        }

        .ctrl-state {
          font-size: 12px;
          color: var(--text-secondary);
          margin-top: 2px;
          font-variant-numeric: tabular-nums;
        }
        .ctrl-tile.on .ctrl-state { color: var(--tile-accent, #34d399); font-weight: 600; }

        .ctrl-tile.pending::after {
          content: "";
          position: absolute;
          top: 12px;
          right: 40px;
          width: 12px;
          height: 12px;
          border: 2px solid rgba(255,255,255,0.18);
          border-top-color: var(--emerald-bright);
          border-radius: 50%;
          animation: spin 0.7s linear infinite;
        }
        @keyframes spin { to { transform: rotate(360deg); } }

        /* Charge Mode Segmented Control */
        .mid-grid {
          display: grid;
          grid-template-columns: 1fr;
          gap: 16px;
          margin-bottom: 16px;
        }

        .seg-3 {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 10px;
        }

        .seg-btn {
          background: var(--bg-elev);
          border: 1px solid var(--border);
          border-radius: var(--radius-md);
          padding: 13px 14px;
          text-align: left;
          cursor: pointer;
          color: var(--text-primary);
          transition: all 0.2s ease;
          font-family: inherit;
        }
        .seg-btn:hover { background: rgba(255,255,255,0.07); border-color: var(--border-strong); }
        .seg-btn.active {
          background: linear-gradient(135deg, rgba(56, 189, 248, 0.18), rgba(16, 185, 129, 0.14));
          border-color: rgba(56, 189, 248, 0.5);
          box-shadow: 0 6px 20px rgba(56, 189, 248, 0.14);
        }
        .seg-btn-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          font-size: 14px;
          font-weight: 700;
          margin-bottom: 4px;
        }
        .seg-btn-badge {
          font-size: 11px;
          font-weight: 600;
          padding: 2px 7px;
          border-radius: 6px;
          background: rgba(255,255,255,0.06);
          color: var(--text-secondary);
          font-variant-numeric: tabular-nums;
        }
        .seg-btn.active .seg-btn-badge {
          background: rgba(56, 189, 248, 0.22);
          color: #7dd3fc;
        }
        .seg-btn-desc {
          font-size: 12px;
          color: var(--text-secondary);
          line-height: 1.35;
        }

        /* History Chart Card */
        .chart-controls {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          flex-wrap: wrap;
        }

        .pill-group {
          display: inline-flex;
          gap: 4px;
          background: rgba(255,255,255,0.04);
          padding: 3px;
          border-radius: 10px;
          border: 1px solid var(--border);
        }

        .pill-btn {
          border: none;
          background: transparent;
          color: var(--text-secondary);
          font-family: inherit;
          font-size: 12px;
          font-weight: 600;
          padding: 5px 10px;
          border-radius: 7px;
          cursor: pointer;
          transition: all 0.15s;
        }
        .pill-btn:hover { color: var(--text-primary); }
        .pill-btn.active {
          background: rgba(255,255,255,0.12);
          color: var(--text-primary);
        }

        .legend-group {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
        }

        .legend-pill {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 4px 10px;
          border-radius: 999px;
          font-size: 12px;
          font-weight: 500;
          background: rgba(255,255,255,0.04);
          border: 1px solid var(--border);
          color: var(--text-secondary);
          cursor: pointer;
          transition: all 0.15s;
        }
        .legend-pill.on { color: var(--text-primary); border-color: var(--border-strong); }
        .legend-pill:not(.on) { opacity: 0.42; }
        .legend-dot { width: 8px; height: 8px; border-radius: 50%; }

        .chart-box {
          position: relative;
          width: 100%;
          height: 210px;
          margin-top: 12px;
        }

        .chart-svg {
          width: 100%;
          height: 100%;
          display: block;
          overflow: visible;
        }

        .chart-tooltip {
          position: absolute;
          top: 8px;
          pointer-events: none;
          background: rgba(12, 16, 24, 0.94);
          border: 1px solid var(--border-strong);
          border-radius: 10px;
          padding: 8px 11px;
          font-size: 11.5px;
          box-shadow: 0 10px 28px rgba(0, 0, 0, 0.5);
          backdrop-filter: blur(8px);
          min-width: 145px;
          opacity: 0;
          transition: opacity 0.12s;
          z-index: 5;
        }
        .chart-tooltip.show { opacity: 1; }
        .tt-time { font-weight: 600; color: var(--text-secondary); margin-bottom: 5px; font-size: 11px; }
        .tt-row { display: flex; justify-content: space-between; gap: 12px; margin: 2px 0; font-variant-numeric: tabular-nums; }

        /* Collapsible Settings Drawer */
        .settings-card {
          margin-top: 16px;
          padding: 0;
          overflow: hidden;
        }

        .settings-toggle {
          width: 100%;
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 16px 20px;
          background: transparent;
          border: none;
          color: var(--text-primary);
          font-family: inherit;
          cursor: pointer;
        }
        .settings-toggle:hover { background: rgba(255,255,255,0.025); }
        .settings-toggle-left {
          display: flex;
          align-items: center;
          gap: 10px;
          font-size: 14px;
          font-weight: 600;
        }
        .settings-toggle-left svg { width: 18px; height: 18px; color: var(--text-secondary); }
        .settings-chev { width: 18px; height: 18px; color: var(--text-secondary); transition: transform 0.25s ease; }
        .settings-card.open .settings-chev { transform: rotate(180deg); }

        .settings-body {
          display: none;
          padding: 4px 20px 20px;
          border-top: 1px solid var(--border);
        }
        .settings-card.open .settings-body { display: block; }

        .settings-grid {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 16px;
          margin-top: 14px;
        }

        .setting-group {
          background: var(--bg-elev);
          border: 1px solid var(--border);
          border-radius: var(--radius-md);
          padding: 14px;
        }

        .setting-label {
          display: flex;
          align-items: center;
          justify-content: space-between;
          font-size: 12.5px;
          font-weight: 600;
          color: var(--text-secondary);
          margin-bottom: 10px;
        }

        .seg-inline {
          display: flex;
          gap: 6px;
          flex-wrap: wrap;
        }

        .chip-btn {
          flex: 1;
          min-width: 52px;
          padding: 8px 10px;
          border-radius: 9px;
          border: 1px solid var(--border);
          background: rgba(255,255,255,0.03);
          color: var(--text-secondary);
          font-family: inherit;
          font-size: 12.5px;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.15s;
        }
        .chip-btn:hover { color: var(--text-primary); border-color: var(--border-strong); }
        .chip-btn.active {
          background: rgba(16, 185, 129, 0.2);
          border-color: rgba(52, 211, 153, 0.5);
          color: var(--emerald-bright);
        }

        .num-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          margin-top: 10px;
        }
        .num-row:first-of-type { margin-top: 0; }
        .num-row-lbl { font-size: 13px; color: var(--text-primary); }
        .num-input-wrap {
          display: flex;
          align-items: center;
          gap: 6px;
        }
        .num-input {
          width: 82px;
          padding: 6px 9px;
          border-radius: 8px;
          border: 1px solid var(--border-strong);
          background: rgba(10, 14, 22, 0.8);
          color: var(--text-primary);
          font-family: inherit;
          font-size: 13px;
          font-weight: 600;
          font-variant-numeric: tabular-nums;
          text-align: right;
        }
        .num-unit { font-size: 12px; color: var(--text-secondary); min-width: 26px; }
        .apply-btn {
          padding: 6px 10px;
          border-radius: 8px;
          border: 1px solid rgba(52, 211, 153, 0.35);
          background: rgba(16, 185, 129, 0.15);
          color: var(--emerald-bright);
          font-family: inherit;
          font-size: 11.5px;
          font-weight: 600;
          cursor: pointer;
        }
        .apply-btn:hover { background: rgba(16, 185, 129, 0.25); }

        .switch-pill {
          width: 44px;
          height: 24px;
          border-radius: 999px;
          background: rgba(255,255,255,0.12);
          border: 1px solid var(--border-strong);
          position: relative;
          cursor: pointer;
          transition: background 0.2s;
        }
        .switch-pill::after {
          content: "";
          position: absolute;
          top: 2px;
          left: 2px;
          width: 18px;
          height: 18px;
          border-radius: 50%;
          background: #fff;
          transition: transform 0.2s;
        }
        .switch-pill.on { background: var(--emerald); border-color: var(--emerald-bright); }
        .switch-pill.on::after { transform: translateX(20px); }

        .awake-badge {
          font-size: 11px;
          padding: 2px 8px;
          border-radius: 999px;
          background: rgba(255,255,255,0.06);
          color: var(--text-secondary);
        }
        .awake-badge.on {
          background: rgba(56, 189, 248, 0.18);
          color: #7dd3fc;
        }

        /* Responsive */
        @media (max-width: 960px) {
          .hero-grid { grid-template-columns: 1fr; }
          .dock-grid { grid-template-columns: repeat(3, 1fr); }
          .settings-grid { grid-template-columns: 1fr; }
        }
        @media (max-width: 600px) {
          .console { padding: 14px; border-radius: 20px; }
          .dock-grid { grid-template-columns: repeat(2, 1fr); gap: 10px; }
          .seg-3 { grid-template-columns: 1fr; }
          .energy-strip { grid-template-columns: 1fr; }
          .brand-title { font-size: 17px; }
        }
      </style>

      <div class="console" id="root">
        <div class="header">
          <div class="brand">
            <div class="brand-mark">${ICONS.bolt}</div>
            <div>
              <div class="brand-title" id="title">PPS2400 Power Station</div>
              <div class="brand-sub">
                <span>2,048 Wh LiFePO₄</span>
                <span class="dot-sep"></span>
                <span>2,400 W Inverter</span>
                <span class="dot-sep"></span>
                <span id="ip-label">Local LAN</span>
              </div>
            </div>
          </div>
          <div class="status-pill" id="status-pill">
            <span class="pulse-dot"></span>
            <span id="status-text">Connecting…</span>
          </div>
        </div>

        <div class="offline-banner" id="offline-banner">
          <div>Power station is currently unreachable on local LAN. Showing last known state.</div>
          <span id="last-seen-text"></span>
        </div>

        <div class="hero-grid">
          <!-- Battery Core -->
          <div class="card battery-card">
            <div class="card-header" style="width:100%; margin-bottom:4px;">
              <div class="card-title">Battery Core</div>
              <div class="card-title" id="bat-health-tag" style="color:var(--emerald-bright);">LiFePO₄</div>
            </div>
            <div class="ring-wrap" id="ring-wrap">
              <svg class="ring-svg" viewBox="0 0 210 210">
                <defs>
                  <linearGradient id="socGradGreen" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stop-color="#10b981"/>
                    <stop offset="100%" stop-color="#34d399"/>
                  </linearGradient>
                  <linearGradient id="socGradAmber" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stop-color="#f59e0b"/>
                    <stop offset="100%" stop-color="#fbbf24"/>
                  </linearGradient>
                  <linearGradient id="socGradRed" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stop-color="#ef4444"/>
                    <stop offset="100%" stop-color="#f87171"/>
                  </linearGradient>
                  <filter id="ringGlow" x="-20%" y="-20%" width="140%" height="140%">
                    <feGaussianBlur stdDeviation="4" result="blur"/>
                    <feMerge>
                      <feMergeNode in="blur"/>
                      <feMergeNode in="SourceGraphic"/>
                    </feMerge>
                  </filter>
                </defs>
                <!-- 270 deg arc (r=86, C=540.35, 270deg=405.26) -->
                <circle cx="105" cy="105" r="86" fill="none"
                  stroke="rgba(255,255,255,0.07)" stroke-width="14" stroke-linecap="round"
                  stroke-dasharray="405.26 540.35" transform="rotate(135 105 105)"/>
                <circle id="soc-arc" cx="105" cy="105" r="86" fill="none"
                  stroke="url(#socGradGreen)" stroke-width="14" stroke-linecap="round"
                  stroke-dasharray="0 540.35" transform="rotate(135 105 105)"
                  filter="url(#ringGlow)" style="transition: stroke-dasharray 0.7s cubic-bezier(.22,1,.36,1);"/>
              </svg>
              <div class="ring-center">
                <div class="soc-row">
                  <span class="soc-val" id="soc-val">--</span>
                  <span class="soc-unit">%</span>
                </div>
                <div class="wh-sub" id="wh-sub">-- / 2,048 Wh</div>
                <div class="charge-badge" id="charge-badge">${ICONS.bolt}<span>Charging</span></div>
              </div>
            </div>
            <div class="battery-stats">
              <div class="mini-stat" id="stat-time">
                <div class="mini-stat-label" id="stat-time-lbl">Time remaining</div>
                <div class="mini-stat-val" id="stat-time-val">—</div>
              </div>
              <div class="mini-stat" id="stat-net">
                <div class="mini-stat-label">Net power</div>
                <div class="mini-stat-val" id="stat-net-val">0 W</div>
              </div>
            </div>
          </div>

          <!-- Live Power Flow -->
          <div class="card flow-card">
            <div class="card-header">
              <div class="card-title">Live Power Flow</div>
              <div class="card-title" id="flow-total-in" style="color:var(--text-primary); font-variant-numeric:tabular-nums;">Input: 0 W</div>
            </div>
            <div class="flow-svg-wrap">
              <svg class="flow-svg" viewBox="0 0 640 220" preserveAspectRatio="xMidYMid meet">
                <defs>
                  <filter id="nodeGlow" x="-30%" y="-30%" width="160%" height="160%">
                    <feGaussianBlur stdDeviation="5" result="b"/>
                    <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
                  </filter>
                </defs>

                <!-- Flow paths -->
                <path class="flow-path-bg" d="M 160 56 C 230 56, 235 110, 275 110"/>
                <path id="path-solar" class="flow-path-active" stroke="#f59e0b" d="M 160 56 C 230 56, 235 110, 275 110"/>

                <path class="flow-path-bg" d="M 160 164 C 230 164, 235 110, 275 110"/>
                <path id="path-wall" class="flow-path-active" stroke="#38bdf8" d="M 160 164 C 230 164, 235 110, 275 110"/>

                <path class="flow-path-bg" d="M 365 110 L 480 110"/>
                <path id="path-out" class="flow-path-active" stroke="#a78bfa" d="M 365 110 L 480 110"/>

                <!-- Solar Node -->
                <g id="node-solar" style="cursor:pointer;">
                  <rect x="10" y="20" width="150" height="72" rx="16" fill="rgba(255,255,255,0.035)" stroke="rgba(245,158,11,0.28)" stroke-width="1.2"/>
                  <text x="26" y="44" fill="#fbbf24" font-size="11.5" font-weight="600" letter-spacing="0.04em">SOLAR · XT60</text>
                  <text id="flow-solar-w" x="26" y="72" fill="#f8fafc" font-size="22" font-weight="700">0 W</text>
                </g>

                <!-- Wall AC Node -->
                <g id="node-wall" style="cursor:pointer;">
                  <rect x="10" y="128" width="150" height="72" rx="16" fill="rgba(255,255,255,0.035)" stroke="rgba(56,189,248,0.28)" stroke-width="1.2"/>
                  <text x="26" y="152" fill="#7dd3fc" font-size="11.5" font-weight="600" letter-spacing="0.04em">WALL · AC IN</text>
                  <text id="flow-wall-w" x="26" y="180" fill="#f8fafc" font-size="22" font-weight="700">0 W</text>
                </g>

                <!-- Center Core Node -->
                <g id="node-core" style="cursor:pointer;">
                  <circle cx="320" cy="110" r="46" fill="rgba(16,185,129,0.12)" stroke="rgba(52,211,153,0.45)" stroke-width="1.6" filter="url(#nodeGlow)"/>
                  <text x="320" y="102" text-anchor="middle" fill="#8b9bb4" font-size="10.5" font-weight="600" letter-spacing="0.06em">PS2400</text>
                  <text id="flow-core-soc" x="320" y="126" text-anchor="middle" fill="#f8fafc" font-size="20" font-weight="700">--%</text>
                </g>

                <!-- Output Node -->
                <g id="node-out" style="cursor:pointer;">
                  <rect x="480" y="62" width="150" height="96" rx="16" fill="rgba(255,255,255,0.035)" stroke="rgba(167,139,250,0.28)" stroke-width="1.2"/>
                  <text x="496" y="86" fill="#c4b5fd" font-size="11.5" font-weight="600" letter-spacing="0.04em">AC OUTPUT</text>
                  <text id="flow-out-w" x="496" y="116" fill="#f8fafc" font-size="22" font-weight="700">0 W</text>
                  <text id="flow-out-ports" x="496" y="142" fill="#8b9bb4" font-size="11" font-weight="500">All ports off</text>
                </g>
              </svg>
            </div>

            <div class="energy-strip">
              <div class="energy-pill" id="ep-solar">
                <span class="energy-pill-lbl"><span class="energy-dot" style="background:#f59e0b;"></span>Solar Total</span>
                <span class="energy-pill-val" id="kwh-solar">0.00 kWh</span>
              </div>
              <div class="energy-pill" id="ep-wall">
                <span class="energy-pill-lbl"><span class="energy-dot" style="background:#38bdf8;"></span>Wall Total</span>
                <span class="energy-pill-val" id="kwh-wall">0.00 kWh</span>
              </div>
              <div class="energy-pill" id="ep-out">
                <span class="energy-pill-lbl"><span class="energy-dot" style="background:#a78bfa;"></span>Output Total</span>
                <span class="energy-pill-val" id="kwh-out">0.00 kWh</span>
              </div>
            </div>
          </div>
        </div>

        <!-- Output & Feature Control Dock -->
        <div class="dock-grid" id="dock"></div>

        <!-- Charge Mode Selector -->
        <div class="mid-grid">
          <div class="card">
            <div class="card-header">
              <div class="card-title">AC Wall Charge Speed</div>
              <div class="card-title" id="charge-mode-cur" style="color:var(--cyan);">—</div>
            </div>
            <div class="seg-3" id="charge-modes">
              <button class="seg-btn" data-mode="S-Charging">
                <div class="seg-btn-head"><span>Silent</span><span class="seg-btn-badge">~360 W · 6–7h</span></div>
                <div class="seg-btn-desc">Whisper-quiet fan and minimal heat for overnight or bedroom charging.</div>
              </button>
              <button class="seg-btn" data-mode="N-Charging">
                <div class="seg-btn-head"><span>Normal</span><span class="seg-btn-badge">~500 W · 4–5h</span></div>
                <div class="seg-btn-desc">Balanced everyday wall charging with moderate fan noise.</div>
              </button>
              <button class="seg-btn" data-mode="Q-Charging">
                <div class="seg-btn-head"><span>Quick</span><span class="seg-btn-badge">~1,500 W · 1.5–2h</span></div>
                <div class="seg-btn-desc">Maximum AC charge speed when you need a rapid top-up.</div>
              </button>
            </div>
          </div>
        </div>

        <!-- Interactive History Chart -->
        <div class="card">
          <div class="card-header chart-controls">
            <div class="card-title">Power &amp; Battery History</div>
            <div class="legend-group" id="chart-legend">
              <button class="legend-pill on" data-series="battery"><span class="legend-dot" style="background:#34d399;"></span>Battery %</button>
              <button class="legend-pill on" data-series="solar"><span class="legend-dot" style="background:#f59e0b;"></span>Solar W</button>
              <button class="legend-pill on" data-series="wall"><span class="legend-dot" style="background:#38bdf8;"></span>Wall W</button>
              <button class="legend-pill on" data-series="acOut"><span class="legend-dot" style="background:#a78bfa;"></span>AC Out W</button>
            </div>
            <div class="pill-group" id="chart-ranges">
              <button class="pill-btn" data-hours="6">6h</button>
              <button class="pill-btn active" data-hours="24">24h</button>
              <button class="pill-btn" data-hours="168">7d</button>
            </div>
          </div>
          <div class="chart-box" id="chart-box">
            <svg class="chart-svg" id="chart-svg"></svg>
            <div class="chart-tooltip" id="chart-tooltip"></div>
          </div>
        </div>

        <!-- Collapsible Settings & Timers Drawer -->
        <div class="card settings-card" id="settings-card">
          <button class="settings-toggle" id="settings-toggle">
            <span class="settings-toggle-left">${ICONS.sliders}<span>Device Settings, Lighting &amp; Standby Timers</span></span>
            <span class="settings-chev">${ICONS.chevron}</span>
          </button>
          <div class="settings-body">
            <div class="settings-grid">
              <!-- LED Light -->
              <div class="setting-group">
                <div class="setting-label">
                  <span>LED Floodlight</span>
                  <span id="led-cur">—</span>
                </div>
                <div class="seg-inline" id="led-chips">
                  ${["Off", "Low", "Medium", "High", "SOS"]
                    .map((o) => `<button class="chip-btn" data-led="${o}">${o === "Medium" ? "Med" : o}</button>`)
                    .join("")}
                </div>
              </div>

              <!-- Display Brightness -->
              <div class="setting-group">
                <div class="setting-label">
                  <span>Screen Brightness</span>
                  <span class="awake-badge" id="screen-awake-badge">Asleep</span>
                </div>
                <div class="seg-inline" id="bright-chips">
                  <button class="chip-btn" data-bright="Normal">Normal</button>
                  <button class="chip-btn" data-bright="High">High</button>
                </div>
              </div>

              <!-- Eco Mode -->
              <div class="setting-group">
                <div class="setting-label">
                  <span>Eco Auto-Shutoff (AC Inverter)</span>
                  <div class="switch-pill" id="eco-switch"></div>
                </div>
                <div class="num-row">
                  <span class="num-row-lbl">Power threshold</span>
                  <div class="num-input-wrap">
                    <input class="num-input" id="in-eco-pwr" type="number" min="5" max="65535" step="1"/>
                    <span class="num-unit">W</span>
                    <button class="apply-btn" data-apply="eco_power">Set</button>
                  </div>
                </div>
                <div class="num-row">
                  <span class="num-row-lbl">Shut-off delay</span>
                  <div class="num-input-wrap">
                    <input class="num-input" id="in-eco-time" type="number" min="5" max="1440" step="1"/>
                    <span class="num-unit">min</span>
                    <button class="apply-btn" data-apply="eco_time">Set</button>
                  </div>
                </div>
              </div>

              <!-- Standby Timers -->
              <div class="setting-group">
                <div class="setting-label">
                  <span>Standby Timers</span>
                  <span style="font-weight:400; color:var(--text-muted);">Auto power-off</span>
                </div>
                <div class="num-row">
                  <span class="num-row-lbl">Unit standby</span>
                  <div class="num-input-wrap">
                    <input class="num-input" id="in-unit-stby" type="number" min="5" max="1440" step="1"/>
                    <span class="num-unit">min</span>
                    <button class="apply-btn" data-apply="unit_standby">Set</button>
                  </div>
                </div>
                <div class="num-row">
                  <span class="num-row-lbl">Screen timeout</span>
                  <div class="num-input-wrap">
                    <input class="num-input" id="in-scr-off" type="number" min="0" max="1440" step="1"/>
                    <span class="num-unit">min</span>
                    <button class="apply-btn" data-apply="screen_off">Set</button>
                  </div>
                </div>
                <div class="num-row">
                  <span class="num-row-lbl">DC standby</span>
                  <div class="num-input-wrap">
                    <input class="num-input" id="in-dc-stby" type="number" min="5" max="1440" step="1"/>
                    <span class="num-unit">min</span>
                    <button class="apply-btn" data-apply="dc_standby">Set</button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    this._bindEvents();
  }

  _bindEvents() {
    const $ = (id) => this.shadowRoot.getElementById(id);

    $("ring-wrap").addEventListener("click", () => this._openMoreInfo(this._E.battery));
    $("stat-time").addEventListener("click", () => {
      const charging = this._state(this._E.charging) === "on";
      this._openMoreInfo(charging ? this._E.timeToFull : this._E.timeRem);
    });
    $("stat-net").addEventListener("click", () => this._openMoreInfo(this._E.netPower));
    $("node-solar").addEventListener("click", () => this._openMoreInfo(this._E.solarIn));
    $("node-wall").addEventListener("click", () => this._openMoreInfo(this._E.acIn));
    $("node-core").addEventListener("click", () => this._openMoreInfo(this._E.battery));
    $("node-out").addEventListener("click", () => this._openMoreInfo(this._E.acOutPower));
    $("ep-solar").addEventListener("click", () => this._openMoreInfo(this._E.solarEnergy));
    $("ep-wall").addEventListener("click", () => this._openMoreInfo(this._E.acInEnergy));
    $("ep-out").addEventListener("click", () => this._openMoreInfo(this._E.acOutEnergy));

    $("charge-modes").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-mode]");
      if (btn) this._selectOption(this._E.selChargeMode, btn.dataset.mode);
    });

    $("settings-toggle").addEventListener("click", () => {
      this._settingsOpen = !this._settingsOpen;
      $("settings-card").classList.toggle("open", this._settingsOpen);
    });

    $("led-chips").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-led]");
      if (btn) this._selectOption(this._E.selLed, btn.dataset.led);
    });

    $("bright-chips").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-bright]");
      if (btn) this._selectOption(this._E.selBrightness, btn.dataset.bright);
    });

    $("eco-switch").addEventListener("click", () => this._toggleSwitch(this._E.swEco));

    this.shadowRoot.querySelectorAll("[data-apply]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const map = {
          eco_power: [this._E.numEcoPower, "in-eco-pwr"],
          eco_time: [this._E.numEcoTime, "in-eco-time"],
          unit_standby: [this._E.numUnitStandby, "in-unit-stby"],
          screen_off: [this._E.numScreenOff, "in-scr-off"],
          dc_standby: [this._E.numDcStandby, "in-dc-stby"],
        };
        const [eid, inputId] = map[btn.dataset.apply];
        this._setNumber(eid, $(inputId).value);
      });
    });

    $("chart-ranges").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-hours]");
      if (!btn) return;
      this._chartRange = Number(btn.dataset.hours);
      $("chart-ranges").querySelectorAll(".pill-btn").forEach((b) => b.classList.toggle("active", b === btn));
      this._fetchHistory();
    });

    $("chart-legend").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-series]");
      if (!btn) return;
      const key = btn.dataset.series;
      this._chartSeries[key] = !this._chartSeries[key];
      btn.classList.toggle("on", this._chartSeries[key]);
      this._renderChart();
    });

    const chartBox = $("chart-box");
    const onMove = (clientX) => {
      if (!this._chartData || !this._chartData.points.length) return;
      const rect = chartBox.getBoundingClientRect();
      const padL = 36, padR = 36;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left - padL) / Math.max(1, rect.width - padL - padR)));
      this._hoverIdx = Math.round(ratio * (this._chartData.points.length - 1));
      this._renderChart();
    };
    chartBox.addEventListener("mousemove", (e) => onMove(e.clientX));
    chartBox.addEventListener("touchmove", (e) => { if (e.touches[0]) onMove(e.touches[0].clientX); }, { passive: true });
    chartBox.addEventListener("mouseleave", () => { this._hoverIdx = null; this._renderChart(); });
  }

  _updateView() {
    if (!this._hass) return;
    const $ = (id) => this.shadowRoot.getElementById(id);

    const online = this._isAvailable(this._E.battery);
    const soc = this._num(this._E.battery);
    const solarW = this._num(this._E.solarIn) ?? 0;
    const wallW = this._num(this._E.acIn) ?? 0;
    const totalInW = this._num(this._E.totalIn) ?? (solarW + wallW);
    const acOutW = this._num(this._E.acOutPower) ?? 0;
    const netW = this._num(this._E.netPower) ?? Math.round(totalInW - acOutW);
    const charging = this._state(this._E.charging) === "on";
    const timeRem = this._num(this._E.timeRem);
    const timeToFull = this._num(this._E.timeToFull);
    const opState = this._isAvailable(this._E.opState)
      ? this._state(this._E.opState)
      : (charging ? (solarW > 0 ? "Solar Charging" : "AC Charging") : (acOutW > 0 ? "Discharging" : "Standby"));
    const ip = this._state(this._E.ipAddress);
    const lastSeenRel = formatRelativeTime(this._state(this._E.lastSeen));
    const capWh = this._config.capacity_wh || 2048;
    const whRem = this._num(this._E.energyRem) ?? (soc !== null ? Math.round((soc / 100) * capWh) : null);

    // Header + Ambient State
    $("title").textContent = this._config.title || "PPS2400 Power Station";
    $("ip-label").textContent = (ip && ip !== "unavailable" && ip !== "unknown") ? `Local LAN · ${ip}` : "Local LAN";

    const root = $("root");
    root.classList.remove("state-solar", "state-ac", "state-dual", "state-dis", "state-off");
    const pill = $("status-pill");
    pill.className = "status-pill";
    if (!online) {
      root.classList.add("state-off");
      pill.classList.add("offline");
      $("status-text").textContent = "Offline";
    } else if (opState === "Solar Charging") {
      root.classList.add("state-solar");
      pill.classList.add("solar");
      $("status-text").textContent = "Online · Solar Charging";
    } else if (opState === "AC Charging" || opState === "Pass-Through") {
      root.classList.add("state-ac");
      pill.classList.add("ac");
      $("status-text").textContent = `Online · ${opState}`;
    } else if (opState === "Dual Charging") {
      root.classList.add("state-dual");
      $("status-text").textContent = "Online · Dual Charging";
    } else if (opState === "Discharging") {
      root.classList.add("state-dis");
      pill.classList.add("discharging");
      $("status-text").textContent = "Online · Discharging";
    } else {
      $("status-text").textContent = "Online · Standby";
    }

    $("offline-banner").classList.toggle("show", !online);
    $("last-seen-text").textContent = lastSeenRel ? `Last seen ${lastSeenRel}` : "";

    // Battery Ring
    const arcMax = 405.26;
    const pct = soc !== null ? Math.max(0, Math.min(100, soc)) : 0;
    const arc = $("soc-arc");
    arc.setAttribute("stroke-dasharray", `${(pct / 100) * arcMax} 540.35`);
    arc.setAttribute(
      "stroke",
      pct <= 20 ? "url(#socGradRed)" : pct <= 40 ? "url(#socGradAmber)" : "url(#socGradGreen)"
    );
    $("soc-val").textContent = soc !== null ? Math.round(soc) : "--";
    $("wh-sub").textContent = whRem !== null ? `${whRem.toLocaleString()} / ${capWh.toLocaleString()} Wh` : `-- / ${capWh.toLocaleString()} Wh`;
    $("charge-badge").classList.toggle("active", online && charging);

    // Battery mini stats
    if (online && charging && timeToFull !== null) {
      $("stat-time-lbl").textContent = "Time to full";
      $("stat-time-val").textContent = formatDuration(timeToFull);
    } else {
      $("stat-time-lbl").textContent = "Time remaining";
      $("stat-time-val").textContent = online ? formatDuration(timeRem) : "—";
    }
    const netEl = $("stat-net-val");
    netEl.textContent = online ? `${netW > 0 ? "+" : ""}${Math.round(netW).toLocaleString()} W` : "—";
    netEl.className = "mini-stat-val" + (online && netW > 0 ? " pos" : online && netW < 0 ? " neg" : "");

    // Power Flow
    $("flow-total-in").textContent = `Total Input: ${formatWatts(online ? totalInW : null)}`;
    $("flow-solar-w").textContent = formatWatts(online ? solarW : null);
    $("flow-wall-w").textContent = formatWatts(online ? wallW : null);
    $("flow-out-w").textContent = formatWatts(online ? acOutW : null);
    $("flow-core-soc").textContent = soc !== null ? `${Math.round(soc)}%` : "--%";

    const activePorts = [];
    if (this._state(this._E.swAcOut) === "on") activePorts.push("AC");
    if (this._state(this._E.swDcOut) === "on") activePorts.push("DC 12V");
    if (this._state(this._E.swUsbOut) === "on") activePorts.push("USB");
    $("flow-out-ports").textContent = activePorts.length ? `Active: ${activePorts.join(" · ")}` : "All ports off";

    const setFlow = (id, watts) => {
      const el = $(id);
      const on = online && watts > 0;
      el.classList.toggle("on", on);
      if (on) {
        const speed = Math.max(0.45, Math.min(2.2, 2.1 - (Math.min(watts, 1600) / 1600) * 1.65));
        el.style.setProperty("--flow-speed", `${speed.toFixed(2)}s`);
      }
    };
    setFlow("path-solar", solarW);
    setFlow("path-wall", wallW);
    setFlow("path-out", acOutW);

    // Energy totals
    $("kwh-solar").textContent = formatKwh(this._num(this._E.solarEnergy));
    $("kwh-wall").textContent = formatKwh(this._num(this._E.acInEnergy));
    $("kwh-out").textContent = formatKwh(this._num(this._E.acOutEnergy));

    // Control Dock
    const tiles = [
      {
        id: this._E.swAcOut, name: "AC Out", icon: ICONS.outlet,
        accent: "#34d399", bg: "rgba(16,185,129,0.16)", border: "rgba(52,211,153,0.45)", shadow: "rgba(16,185,129,0.18)",
        sub: (on) => (on ? (acOutW > 0 ? `On · ${Math.round(acOutW)} W` : "On · Idle") : "Off"),
      },
      {
        id: this._E.swDcOut, name: "DC 12V", icon: ICONS.carBattery,
        accent: "#fbbf24", bg: "rgba(245,158,11,0.16)", border: "rgba(251,191,36,0.45)", shadow: "rgba(245,158,11,0.16)",
        sub: (on) => (on ? "On" : "Off"),
      },
      {
        id: this._E.swUsbOut, name: "USB Out", icon: ICONS.usb,
        accent: "#38bdf8", bg: "rgba(56,189,248,0.16)", border: "rgba(56,189,248,0.45)", shadow: "rgba(56,189,248,0.16)",
        sub: (on) => (on ? "On" : "Off"),
      },
      {
        id: this._E.swAts, name: "ATS / UPS", icon: ICONS.ats,
        accent: "#2dd4bf", bg: "rgba(45,212,191,0.15)", border: "rgba(45,212,191,0.45)", shadow: "rgba(45,212,191,0.16)",
        sub: (on) => (on ? "Enabled" : "Off"),
      },
      {
        id: this._E.swSuper, name: "Super Power", icon: ICONS.bolt,
        accent: "#a78bfa", bg: "rgba(167,139,250,0.16)", border: "rgba(167,139,250,0.45)", shadow: "rgba(167,139,250,0.16)",
        sub: (on) => (on ? "Boost On" : "Off"),
      },
      {
        id: this._E.swLamp, name: "Ambient Lamp", icon: ICONS.lamp,
        accent: "#fde047", bg: "rgba(250,204,21,0.14)", border: "rgba(250,204,21,0.42)", shadow: "rgba(250,204,21,0.14)",
        sub: (on) => (on ? "On" : "Off"),
      },
    ];

    const dock = $("dock");
    dock.innerHTML = tiles
      .map((t) => {
        const avail = this._isAvailable(t.id);
        const on = this._state(t.id) === "on";
        const pend = this._pending.has(t.id);
        return `
          <div class="ctrl-tile ${on ? "on" : ""} ${!avail ? "disabled" : ""} ${pend ? "pending" : ""}"
               data-sw="${t.id}"
               style="--tile-accent:${t.accent};--tile-bg:${t.bg};--tile-border:${t.border};--tile-shadow:${t.shadow};--tile-icon-bg:${t.bg};">
            <div class="ctrl-top">
              <div class="ctrl-icon">${t.icon}</div>
              <button class="ctrl-info-btn" data-info="${t.id}" title="Details">${ICONS.info}</button>
            </div>
            <div>
              <div class="ctrl-name">${t.name}</div>
              <div class="ctrl-state">${avail ? t.sub(on) : "Offline"}</div>
            </div>
          </div>`;
      })
      .join("");

    dock.querySelectorAll(".ctrl-tile").forEach((el) => {
      el.addEventListener("click", (e) => {
        const infoBtn = e.target.closest("[data-info]");
        if (infoBtn) {
          e.stopPropagation();
          this._openMoreInfo(infoBtn.dataset.info);
          return;
        }
        this._toggleSwitch(el.dataset.sw);
      });
    });

    // Charge Mode
    const cm = this._state(this._E.selChargeMode);
    $("charge-mode-cur").textContent = this._isAvailable(this._E.selChargeMode) ? cm : "—";
    $("charge-modes").querySelectorAll("[data-mode]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.mode === cm);
    });

    // Settings Drawer
    const led = this._state(this._E.selLed);
    $("led-cur").textContent = this._isAvailable(this._E.selLed) ? led : "—";
    $("led-chips").querySelectorAll("[data-led]").forEach((b) => b.classList.toggle("active", b.dataset.led === led));

    const bright = this._state(this._E.selBrightness);
    $("bright-chips").querySelectorAll("[data-bright]").forEach((b) => b.classList.toggle("active", b.dataset.bright === bright));

    const awake = this._state(this._E.screenOn) === "on";
    const awakeBadge = $("screen-awake-badge");
    awakeBadge.textContent = online ? (awake ? "Display Awake" : "Display Asleep") : "Offline";
    awakeBadge.classList.toggle("on", online && awake);

    $("eco-switch").classList.toggle("on", this._state(this._E.swEco) === "on");

    const syncInput = (inputId, entityId) => {
      const el = $(inputId);
      if (this.shadowRoot.activeElement === el) return;
      const v = this._num(entityId);
      el.value = v !== null ? Math.round(v) : "";
    };
    syncInput("in-eco-pwr", this._E.numEcoPower);
    syncInput("in-eco-time", this._E.numEcoTime);
    syncInput("in-unit-stby", this._E.numUnitStandby);
    syncInput("in-scr-off", this._E.numScreenOff);
    syncInput("in-dc-stby", this._E.numDcStandby);
  }

  _renderChart() {
    const svg = this.shadowRoot.getElementById("chart-svg");
    const tt = this.shadowRoot.getElementById("chart-tooltip");
    if (!svg || !this._chartData) return;

    const { points, startMs, endMs } = this._chartData;
    const W = 800, H = 200;
    const padL = 36, padR = 38, padT = 14, padB = 26;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    let maxW = 100;
    for (const p of points) {
      if (this._chartSeries.solar && p.solar > maxW) maxW = p.solar;
      if (this._chartSeries.wall && p.wall > maxW) maxW = p.wall;
      if (this._chartSeries.acOut && p.acOut > maxW) maxW = p.acOut;
    }
    maxW = Math.ceil(maxW / 100) * 100;

    const xOf = (i) => padL + (i / Math.max(1, points.length - 1)) * plotW;
    const yPct = (v) => padT + plotH - (Math.max(0, Math.min(100, v)) / 100) * plotH;
    const yW = (v) => padT + plotH - (Math.max(0, Math.min(maxW, v)) / maxW) * plotH;

    const buildPath = (key, yFn) => {
      let d = "";
      let area = "";
      let firstX = null, lastX = null;
      points.forEach((p, i) => {
        if (p[key] === null) return;
        const x = xOf(i).toFixed(1);
        const y = yFn(p[key]).toFixed(1);
        if (!d) {
          d = `M ${x} ${y}`;
          firstX = x;
        } else {
          d += ` L ${x} ${y}`;
        }
        lastX = x;
      });
      if (d && firstX !== null && lastX !== null) {
        area = `${d} L ${lastX} ${(padT + plotH).toFixed(1)} L ${firstX} ${(padT + plotH).toFixed(1)} Z`;
      }
      return { d, area };
    };

    const gridLines = [0, 25, 50, 75, 100].map((pct) => {
      const y = yPct(pct).toFixed(1);
      const wLbl = Math.round((pct / 100) * maxW);
      return `
        <line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="rgba(255,255,255,0.06)" stroke-width="1"/>
        <text x="${padL - 6}" y="${Number(y) + 3.5}" text-anchor="end" fill="#5b6b84" font-size="10">${pct}%</text>
        <text x="${W - padR + 6}" y="${Number(y) + 3.5}" text-anchor="start" fill="#5b6b84" font-size="10">${wLbl}W</text>
      `;
    }).join("");

    const timeLabels = [0, 0.25, 0.5, 0.75, 1].map((r) => {
      const t = new Date(startMs + r * (endMs - startMs));
      const lbl = this._chartRange > 48
        ? t.toLocaleDateString([], { weekday: "short", day: "numeric" })
        : t.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
      const x = (padL + r * plotW).toFixed(1);
      return `<text x="${x}" y="${H - 6}" text-anchor="middle" fill="#5b6b84" font-size="10">${lbl}</text>`;
    }).join("");

    const seriesCfg = [
      { key: "solar", color: "#f59e0b", fill: "rgba(245,158,11,0.16)", yFn: yW },
      { key: "wall", color: "#38bdf8", fill: "rgba(56,189,248,0.14)", yFn: yW },
      { key: "acOut", color: "#a78bfa", fill: "rgba(167,139,250,0.14)", yFn: yW },
      { key: "battery", color: "#34d399", fill: "rgba(52,211,153,0.12)", yFn: yPct },
    ];

    const paths = seriesCfg.map((s) => {
      if (!this._chartSeries[s.key]) return "";
      const { d, area } = buildPath(s.key, s.yFn);
      if (!d) return "";
      return `
        <path d="${area}" fill="${s.fill}"/>
        <path d="${d}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
      `;
    }).join("");

    let hoverSvg = "";
    if (this._hoverIdx !== null && points[this._hoverIdx]) {
      const p = points[this._hoverIdx];
      const hx = xOf(this._hoverIdx);
      hoverSvg = `<line x1="${hx}" y1="${padT}" x2="${hx}" y2="${padT + plotH}" stroke="rgba(255,255,255,0.28)" stroke-width="1" stroke-dasharray="3 3"/>`;
      for (const s of seriesCfg) {
        if (this._chartSeries[s.key] && p[s.key] !== null) {
          hoverSvg += `<circle cx="${hx}" cy="${s.yFn(p[s.key])}" r="4" fill="${s.color}" stroke="#0b0f17" stroke-width="1.5"/>`;
        }
      }
      const dt = new Date(p.t);
      const tsLbl = this._chartRange > 48
        ? dt.toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" })
        : dt.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
      tt.innerHTML = `
        <div class="tt-time">${tsLbl}</div>
        ${this._chartSeries.battery ? `<div class="tt-row"><span style="color:#34d399;">Battery</span><span>${p.battery !== null ? Math.round(p.battery) + "%" : "—"}</span></div>` : ""}
        ${this._chartSeries.solar ? `<div class="tt-row"><span style="color:#f59e0b;">Solar</span><span>${p.solar !== null ? Math.round(p.solar) + " W" : "—"}</span></div>` : ""}
        ${this._chartSeries.wall ? `<div class="tt-row"><span style="color:#38bdf8;">Wall</span><span>${p.wall !== null ? Math.round(p.wall) + " W" : "—"}</span></div>` : ""}
        ${this._chartSeries.acOut ? `<div class="tt-row"><span style="color:#a78bfa;">AC Out</span><span>${p.acOut !== null ? Math.round(p.acOut) + " W" : "—"}</span></div>` : ""}
      `;
      const pctX = (this._hoverIdx / Math.max(1, points.length - 1)) * 100;
      tt.style.left = pctX > 65 ? "auto" : `calc(${pctX}% + 14px)`;
      tt.style.right = pctX > 65 ? `calc(${100 - pctX}% + 14px)` : "auto";
      tt.classList.add("show");
    } else {
      tt.classList.remove("show");
    }

    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.innerHTML = `${gridLines}${timeLabels}${paths}${hoverSvg}`;
  }
}

if (!customElements.get("ps2400-card")) {
  customElements.define("ps2400-card", Ps2400Card);
}

window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === "ps2400-card")) {
  window.customCards.push({
    type: "ps2400-card",
    name: "PPS2400 Energy Console",
    description: "Modern dark energy console for the ECO-WORTHY / ALLWEI PPS2400 power station.",
    preview: false,
  });
}

console.info(`%c PPS2400-CARD %c v${CARD_VERSION} `, "background:#10b981;color:#0b0f17;font-weight:700;padding:2px 6px;border-radius:4px 0 0 4px;", "background:#1e293b;color:#f1f5f9;padding:2px 6px;border-radius:0 4px 4px 0;");
