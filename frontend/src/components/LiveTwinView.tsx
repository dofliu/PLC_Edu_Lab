import React from 'react';
import type {
  ExercisePack,
  LdIr,
  LogicNode,
  OutputNode,
  Rung,
  SimFbState,
  SimSchemaVar,
  SimState,
} from '../types/plc';

interface Props {
  exercise: ExercisePack | null;
  ldIr: LdIr;
  authorMode: 'LD' | 'ST';
  simState: SimState | null;
  schema: SimSchemaVar[];
  running: boolean;
  pendingInputs: Record<string, boolean | number | string>;
  stVisibleDesktop?: boolean;
  onToggleRun: () => void;
  onStep: (cycles: number) => void;
  onReset: (restart: 'cold' | 'warm') => void;
  onSetInput: (name: string, val: boolean | number | string) => void;
  onOpenLdEditor: (rungId?: string) => void;
  onOpenStView: () => void;
  onToggleContact?: (rungId: string, nodeId: string) => void;
  onAddRung?: () => void;
  enginePhase?: string;
  engineMsg?: string;
}

function san(s: string) {
  return String(s || 'x').replace(/[^A-Za-z0-9_]/g, '_');
}

function parseVarValue(name: string, state: SimState | null): unknown {
  if (!state) return false;
  if (name in state.vars) return state.vars[name];
  const m = name.match(/^([A-Za-z_][A-Za-z0-9_]*)\.([A-Za-z0-9_]+)$/);
  if (m) {
    const fb = state.fbs[m[1]];
    if (fb) {
      const k = m[2].toUpperCase();
      if (k === 'Q') return Boolean(fb.Q ?? fb.Q1);
      if (k === 'Q1') return Boolean(fb.Q1 ?? fb.Q);
      if (k === 'ET') return fb.ET ?? 0;
      if (k === 'CV') return fb.CV ?? 0;
    }
  }
  const num = Number(name);
  if (name.trim() !== '' && !Number.isNaN(num)) return num;
  if (name.toUpperCase() === 'TRUE') return true;
  if (name.toUpperCase() === 'FALSE') return false;
  return false;
}

/**
 * Evaluate a LogicNode's live energized state:
 * - In LD authoring mode, trust exact pre-write `__pf_*` probes from VirtualPLC when present.
 * - In ST authoring mode (or when previewing ST->LD), evaluate cleanly from live vars/fbs.
 */
function evalLogicLive(
  node: LogicNode,
  rid: string,
  state: SimState | null,
  pf: Record<string, boolean>,
  usePf: boolean
): boolean {
  if (!state) return false;
  if (usePf && node.id) {
    const k = `__pf_${san(rid)}_${san(node.id)}`;
    if (k in pf) return Boolean(pf[k]);
  }
  if (node.kind === 'true') return true;
  if (node.kind === 'contact') {
    const v = Boolean(parseVarValue(node.var, state));
    if (node.op === 'NC' || node.op === 'N') return !v;
    return v;
  }
  if (node.kind === 'compare') {
    const l = Number(parseVarValue(node.left, state));
    const r = Number(parseVarValue(node.right, state));
    if (node.op === 'EQ') return l === r;
    if (node.op === 'NE') return l !== r;
    if (node.op === 'GT') return l > r;
    if (node.op === 'GE') return l >= r;
    if (node.op === 'LT') return l < r;
    if (node.op === 'LE') return l <= r;
  }
  if (node.kind === 'series') {
    return node.items.every((it) => evalLogicLive(it, rid, state, pf, usePf));
  }
  if (node.kind === 'parallel') {
    return node.branches.some((br) => evalLogicLive(br, rid, state, pf, usePf));
  }
  return false;
}

function parsePtMs(raw?: string): number {
  if (!raw) return 1000;
  const s = raw.trim().toLowerCase().replace(/^t#|^time#/, '');
  let total = 0;
  const re = /(\d+(?:\.\d+)?)(ms|d|h|m|s)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s)) !== null) {
    const n = Number(m[1]);
    if (m[2] === 'ms') total += n;
    else if (m[2] === 's') total += n * 1000;
    else if (m[2] === 'm') total += n * 60000;
    else if (m[2] === 'h') total += n * 3600000;
    else if (m[2] === 'd') total += n * 86400000;
  }
  return total > 0 ? total : 1000;
}

function isOutputActive(out: OutputNode, rungPwr: boolean, state: SimState | null): boolean {
  if (!state) return false;
  if (out.kind === 'coil') {
    if (out.op === 'NORMAL') return Boolean(state.vars[out.var] ?? rungPwr);
    if (out.op === 'NEG') return !rungPwr;
    if (out.op === 'SET' || out.op === 'RESET') return rungPwr;
  }
  if (out.kind === 'fb') {
    const fb = state.fbs[out.instance];
    return Boolean(fb?.Q ?? fb?.Q1 ?? false);
  }
  return rungPwr;
}

/* ==================== 2.5D Isometric Vector Scenes ==================== */

const Contactor25D: React.FC<{ label: string; sub: string; on: boolean; x: number; y: number }> = ({
  label,
  sub,
  on,
  x,
  y,
}) => (
  <g transform={`translate(${x}, ${y})`}>
    {/* Body housing */}
    <rect x="0" y="0" width="54" height="66" rx="5" fill="#d7e1ec" stroke="#475569" strokeWidth="1.6" />
    <rect x="6" y="4" width="42" height="14" rx="2" fill="#2c3e50" />
    <circle cx="15" cy="11" r="3.4" fill="#cbd5e1" stroke="#0f172a" strokeWidth="1" />
    <circle cx="27" cy="11" r="3.4" fill="#cbd5e1" stroke="#0f172a" strokeWidth="1" />
    <circle cx="39" cy="11" r="3.4" fill="#cbd5e1" stroke="#0f172a" strokeWidth="1" />
    {/* Bottom terminals */}
    <rect x="6" y="48" width="42" height="14" rx="2" fill="#2c3e50" />
    <circle cx="15" cy="55" r="3.4" fill="#cbd5e1" stroke="#0f172a" strokeWidth="1" />
    <circle cx="27" cy="55" r="3.4" fill="#cbd5e1" stroke="#0f172a" strokeWidth="1" />
    <circle cx="39" cy="55" r="3.4" fill="#cbd5e1" stroke="#0f172a" strokeWidth="1" />
    {/* Animated contactor plunger */}
    <rect
      x="11"
      y={on ? 23 : 21}
      width="32"
      height="22"
      rx="3"
      fill={on ? '#16a34a' : '#1e293b'}
      stroke={on ? '#4ade80' : '#64748b'}
      strokeWidth="1.6"
    />
    <text x="27" y={on ? 38 : 36} textAnchor="middle" fill="#fff" fontSize="11" fontWeight="800" fontFamily="monospace">
      {label}
    </text>
    {/* Wire stubs */}
    <line x1="15" y1="62" x2="15" y2="73" stroke={on ? '#22c55e' : '#ef4444'} strokeWidth="2.5" />
    <line x1="27" y1="62" x2="27" y2="73" stroke={on ? '#22c55e' : '#f59e0b'} strokeWidth="2.5" />
    <line x1="39" y1="62" x2="39" y2="73" stroke={on ? '#22c55e' : '#3b82f6'} strokeWidth="2.5" />
    <text x="27" y="84" textAnchor="middle" fill="#0f172a" fontSize="9.5" fontWeight="700" fontFamily="monospace">
      {sub}
    </text>
  </g>
);

const MotorTwinScene: React.FC<{
  state: SimState | null;
  pending: Record<string, boolean | number | string>;
  onSetInput: (name: string, val: boolean | number | string) => void;
  title: string;
}> = ({ state, pending, onSetInput, title }) => {
  const vars = state?.vars || {};
  const k1On = Boolean(vars.motor ?? vars.fwd ?? vars.km_main ?? vars.run);
  const k2On = Boolean(vars.rev ?? vars.km_delta ?? vars.km_star);
  const runningFwd = k1On && !Boolean(vars.rev);
  const runningRev = Boolean(vars.rev);
  const faultOn = Boolean(vars.fault_lamp ?? vars.fault ?? vars.alarm);
  const waitOn = Boolean(vars.wait_lamp ?? vars.run_lamp ?? vars.km_star);

  const quickInputs = Object.keys(state?.inputImage || {}).slice(0, 4);

  return (
    <div className="lt-scene-wrap">
      <svg viewBox="0 0 380 185" className="lt-scene-svg" aria-label={title}>
        <defs>
          <linearGradient id="ltMotorBody" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#64748b" />
            <stop offset="35%" stopColor="#94a3b8" />
            <stop offset="100%" stopColor="#334155" />
          </linearGradient>
          <linearGradient id="ltFloor" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#cbd5e1" />
            <stop offset="100%" stopColor="#e2e8f0" />
          </linearGradient>
          <pattern id="ltGrid" width="18" height="18" patternUnits="userSpaceOnUse">
            <path d="M 18 0 L 0 0 0 18" fill="none" stroke="rgba(148,163,184,0.28)" strokeWidth="0.7" />
          </pattern>
        </defs>
        <rect width="380" height="185" fill="#f1f5f9" />
        <rect width="380" height="185" fill="url(#ltGrid)" />

        {/* Floor platform */}
        <polygon points="18,148 212,118 258,154 64,180" fill="url(#ltFloor)" stroke="#94a3b8" strokeWidth="1" />
        {/* Mounting rails */}
        <rect x="44" y="138" width="132" height="12" rx="2" fill="#334155" />

        {/* Motor cooling body (2.5D cylinder) */}
        <rect x="48" y="64" width="108" height="74" rx="10" fill="url(#ltMotorBody)" stroke="#1e293b" strokeWidth="1.8" />
        {[76, 86, 96, 106, 116, 126].map((fy) => (
          <line key={fy} x1="56" y1={fy} x2="148" y2={fy} stroke="#1e293b" strokeOpacity="0.45" strokeWidth="2" />
        ))}
        {/* Terminal box */}
        <rect x="78" y="42" width="44" height="24" rx="4" fill="#475569" stroke="#1e293b" strokeWidth="1.6" />
        <circle cx="100" cy="54" r="5" fill={faultOn ? '#ef4444' : k1On || k2On ? '#22c55e' : '#94a3b8'} />
        { (faultOn || k1On || k2On) && (
          <circle cx="100" cy="54" r="9" fill={faultOn ? '#ef4444' : '#22c55e'} opacity="0.28" />
        )}

        {/* Motor end-bell & rotating fan/rotor */}
        <ellipse cx="156" cy="101" rx="24" ry="37" fill="#334155" stroke="#0f172a" strokeWidth="1.8" />
        <ellipse cx="160" cy="101" rx="18" ry="29" fill="#1e293b" />
        <g transform="translate(160, 101)">
          <g className={runningRev ? 'lt-spin-rev' : runningFwd || k2On ? 'lt-spin-fwd' : ''}>
            <line x1="0" y1="-22" x2="0" y2="22" stroke={runningFwd || runningRev || k2On ? '#4ade80' : '#94a3b8'} strokeWidth="4.5" strokeLinecap="round" />
            <line x1="-13" y1="0" x2="13" y2="0" stroke={runningFwd || runningRev || k2On ? '#4ade80' : '#94a3b8'} strokeWidth="4.5" strokeLinecap="round" />
            <circle cx="0" cy="0" r="6" fill={runningFwd || runningRev || k2On ? '#22c55e' : '#64748b'} />
          </g>
        </g>

        {/* Output shaft */}
        <rect x="176" y="96" width="28" height="10" rx="2" fill="#cbd5e1" stroke="#334155" strokeWidth="1.2" />

        {/* Status badge top-left */}
        <g transform="translate(14, 12)">
          <rect width="128" height="22" rx="6" fill="#0f172a" />
          <circle cx="13" cy="11" r="4" fill={faultOn ? '#ef4444' : runningFwd || runningRev || k2On ? '#22c55e' : '#64748b'} />
          <text x="24" y="15" fill="#f8fafc" fontSize="10.5" fontWeight="700" fontFamily="monospace">
            {faultOn ? 'FAULT 故障跳脫' : runningRev ? 'REV 反轉運轉中' : runningFwd ? 'FWD 正轉運轉中' : k2On ? 'K2 激磁運轉中' : 'STOP 待機中'}
          </text>
        </g>

        {/* Pilot lamp badge */}
        <g transform="translate(148, 12)">
          <rect width="74" height="22" rx="6" fill="#0f172a" />
          <circle cx="12" cy="11" r="4" fill={waitOn ? '#f59e0b' : faultOn ? '#ef4444' : '#475569'} />
          <text x="22" y="15" fill="#e2e8f0" fontSize="10" fontWeight="700" fontFamily="monospace">
            {faultOn ? 'FAULT' : vars.km_star ? 'STAR' : vars.km_delta ? 'DELTA' : waitOn ? 'LAMP' : 'READY'}
          </text>
        </g>

        {/* Contactors K1 & K2 on the right */}
        <Contactor25D label="K1" sub={vars.fwd !== undefined ? 'FWD' : vars.km_main !== undefined ? 'MAIN' : 'MOTOR'} on={k1On} x={242} y={14} />
        <Contactor25D label="K2" sub={vars.rev !== undefined ? 'REV' : vars.km_delta !== undefined ? 'DELTA' : 'AUX'} on={k2On} x={310} y={14} />

        {/* Live power bus lines from contactors to motor */}
        <path d="M269,88 L269,112 L204,112" fill="none" stroke={k1On ? '#22c55e' : '#94a3b8'} strokeWidth={k1On ? 2.6 : 1.5} strokeDasharray={k1On ? 'none' : '4 3'} />
        <path d="M337,88 L337,120 L204,120" fill="none" stroke={k2On ? '#22c55e' : '#94a3b8'} strokeWidth={k2On ? 2.6 : 1.5} strokeDasharray={k2On ? 'none' : '4 3'} />

        {/* Floating interactive callout pill for overload/start */}
        <g transform="translate(240, 128)">
          <rect width="124" height="44" rx="7" fill="#0f172a" />
          <text x="10" y="17" fill="#94a3b8" fontSize="9.5" fontWeight="700" fontFamily="monospace">
            MOTOR / CONTACTOR
          </text>
          <text x="10" y="34" fill={k1On || k2On ? '#4ade80' : '#f8fafc'} fontSize="13" fontWeight="800" fontFamily="monospace">
            {k1On ? '100 %' : k2On ? 'ALT ON' : '0 %'}
          </text>
          <text x="114" y="34" textAnchor="end" fill={faultOn ? '#f87171' : '#94a3b8'} fontSize="10" fontWeight="700" fontFamily="monospace">
            {faultOn ? 'TRIP!' : 'OK'}
          </text>
        </g>
      </svg>

      {quickInputs.length > 0 && (
        <div className="lt-float-inputs">
          {quickInputs.map((name) => {
            const val = Boolean(name in pending ? pending[name] : state?.inputImage[name]);
            return (
              <button
                key={name}
                className={`lt-pill-btn ${val ? 'on' : ''}`}
                onClick={() => onSetInput(name, !val)}
              >
                <span className="lt-dot" />
                {name} {val ? '1' : '0'}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

const TankTwinScene: React.FC<{
  ldIr: LdIr;
  state: SimState | null;
  schema: SimSchemaVar[];
  pending: Record<string, boolean | number | string>;
  onSetInput: (name: string, val: boolean | number | string) => void;
}> = ({ ldIr, state, schema, pending, onSetInput }) => {
  const vars = state?.vars || {};
  const levelVar = schema.find((v) => v.name.toLowerCase().includes('level') && v.type !== 'BOOL');
  const rawLevel = levelVar ? Number(levelVar.name in pending ? pending[levelVar.name] : vars[levelVar.name] ?? 0) : null;

  // Detect 0..1000 (0.1%) or larger engineering scale from rungs / ST blocks
  const detectMax = (): number => {
    if (!levelVar) return 100;
    const text = JSON.stringify(ldIr.rungs || []);
    const nums = Array.from(text.matchAll(new RegExp(`${levelVar.name}[^0-9]{0,12}(\\d+)`, 'gi'))).map((m) => Number(m[1]));
    const mx = Math.max(100, rawLevel ?? 0, ...nums);
    if (mx > 100 && mx <= 1000) return 1000;
    if (mx > 1000) return Math.ceil(mx / 100) * 100;
    return 100;
  };
  const maxLevel = detectMax();
  const pct = rawLevel !== null
    ? Math.max(0, Math.min(100, (rawLevel / maxLevel) * 100))
    : Boolean(vars.ls_high ?? vars.ls_hh)
      ? 90
      : Boolean(vars.ls_low)
        ? 48
        : 12;

  const lsLow = Boolean(vars.ls_low ?? (rawLevel !== null && pct >= 20));
  const lsMid = Boolean(rawLevel !== null ? pct >= 55 : vars.ls_high || vars.inlet || vars.pump);
  const lsHigh = Boolean(vars.ls_high ?? vars.ls_hh ?? (rawLevel !== null && pct >= 85));

  const pumpOn = Boolean(vars.pump ?? vars.inlet ?? vars.p1 ?? vars.p2);
  const drainOn = Boolean(vars.drain);
  const heaterOn = Boolean(vars.heater);
  const agitatorOn = Boolean(vars.agitator);
  const alarmHi = Boolean(vars.alarm_high ?? vars.hh_alarm ?? vars.sensor_fault);

  const liquidH = (pct / 100) * 110;
  const liquidY = 148 - liquidH;

  return (
    <div className="lt-scene-wrap">
      <svg viewBox="0 0 380 185" className="lt-scene-svg" aria-label="儲槽液位模擬">
        <defs>
          <linearGradient id="ltLiquid" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#0284c7" />
            <stop offset="45%" stopColor="#38bdf8" />
            <stop offset="100%" stopColor="#0369a1" />
          </linearGradient>
          <pattern id="ltGrid2" width="18" height="18" patternUnits="userSpaceOnUse">
            <path d="M 18 0 L 0 0 0 18" fill="none" stroke="rgba(148,163,184,0.28)" strokeWidth="0.7" />
          </pattern>
        </defs>
        <rect width="380" height="185" fill="#f1f5f9" />
        <rect width="380" height="185" fill="url(#ltGrid2)" />

        {/* Inlet nozzle & falling stream */}
        <rect x="138" y="8" width="22" height="22" rx="3" fill={pumpOn ? '#f97316' : '#64748b'} stroke="#1e293b" strokeWidth="1.4" />
        {pumpOn && (
          <rect x="145" y="30" width="8" height={Math.max(4, liquidY - 30)} fill="#38bdf8" opacity="0.88" />
        )}

        {/* Glass Tank Shell */}
        <rect x="92" y="34" width="116" height="118" rx="14" fill="rgba(226,232,240,0.45)" stroke="#475569" strokeWidth="2.2" />
        {/* Liquid Fill */}
        <clipPath id="ltTankClip">
          <rect x="94" y="36" width="112" height="114" rx="12" />
        </clipPath>
        <g clipPath="url(#ltTankClip)">
          <rect x="94" y={liquidY} width="112" height={liquidH + 4} fill="url(#ltLiquid)" />
          <ellipse cx="150" cy={liquidY} rx="56" ry="5" fill="#7dd3fc" opacity="0.85" />
          {heaterOn && (
            <path d="M110,136 Q120,124 130,136 T150,136 T170,136 T190,136" fill="none" stroke="#f97316" strokeWidth="4" />
          )}
          {agitatorOn && (
            <g>
              <line x1="150" y1="36" x2="150" y2="128" stroke="#1e293b" strokeWidth="3" />
              <line x1="126" y1="122" x2="174" y2="122" stroke="#1e293b" strokeWidth="5" strokeLinecap="round" />
            </g>
          )}
        </g>

        {/* Drain pipe */}
        <rect x="141" y="152" width="18" height="14" fill={drainOn ? '#38bdf8' : '#64748b'} stroke="#1e293b" strokeWidth="1.2" />

        {/* Vertical level sensor rod */}
        <rect x="220" y="34" width="10" height="118" rx="4" fill="#334155" stroke="#0f172a" strokeWidth="1.2" />
        {[
          { y: 48, on: lsHigh, label: 'HIGH 高液位', color: alarmHi ? '#ef4444' : '#22c55e' },
          { y: 92, on: lsMid, label: 'MID  中液位', color: '#22c55e' },
          { y: 136, on: lsLow, label: 'LOW  低液位', color: '#f59e0b' },
        ].map((s) => (
          <g key={s.label} transform={`translate(225, ${s.y})`}>
            <circle r="4.2" fill={s.on ? s.color : '#64748b'} stroke="#0f172a" strokeWidth="1" />
            <rect x="14" y="-11" width="114" height="22" rx="5" fill="#0f172a" />
            <circle cx="24" cy="0" r="3" fill={s.on ? s.color : '#475569'} />
            <text x="33" y="4" fill={s.on ? '#4ade80' : '#cbd5e1'} fontSize="10" fontWeight="700" fontFamily="monospace">
              {s.label}
            </text>
          </g>
        ))}

        {/* Bottom percentage pill */}
        <g transform="translate(106, 158)">
          <rect width="88" height="21" rx="6" fill="#0f1c2e" />
          <text x="44" y="14" textAnchor="middle" fill={alarmHi ? '#f87171' : '#38bdf8'} fontSize="11" fontWeight="800" fontFamily="monospace">
            LV {Math.round(pct)} %
          </text>
        </g>

        {/* Pump badge left */}
        <g transform="translate(12, 42)">
          <rect width="70" height="36" rx="6" fill="#0f1c2e" />
          <text x="35" y="14" textAnchor="middle" fill="#94a3b8" fontSize="9" fontWeight="700" fontFamily="monospace">PUMP / IN</text>
          <text x="35" y="29" textAnchor="middle" fill={pumpOn ? '#4ade80' : '#64748b'} fontSize="11.5" fontWeight="800" fontFamily="monospace">
            {pumpOn ? 'ON ●' : 'OFF'}
          </text>
        </g>
        {alarmHi && (
          <g transform="translate(12, 88)">
            <rect width="70" height="26" rx="6" fill="#7f1d1d" stroke="#ef4444" strokeWidth="1.2" />
            <text x="35" y="17" textAnchor="middle" fill="#fecaca" fontSize="10.5" fontWeight="800" fontFamily="monospace">ALARM!</text>
          </g>
        )}
      </svg>

      {levelVar && (
        <div className="lt-tank-slider">
          <span className="mono">{levelVar.name}</span>
          <input
            type="range"
            min={0}
            max={maxLevel}
            step={maxLevel >= 1000 ? 10 : 1}
            value={Math.max(0, Math.min(maxLevel, Math.round(rawLevel ?? 0)))}
            onChange={(e) => onSetInput(levelVar.name, Number(e.target.value))}
          />
          <span className="mono">{Math.round(rawLevel ?? 0)} ({Math.round(pct)}%)</span>
        </div>
      )}
    </div>
  );
};

const GenericTwinScene: React.FC<{
  state: SimState | null;
  schema: SimSchemaVar[];
  pending: Record<string, boolean | number | string>;
  onSetInput: (name: string, val: boolean | number | string) => void;
}> = ({ state, schema, pending, onSetInput }) => {
  const outputs = schema.filter((v) => v.section === 'output').slice(0, 6);
  const inputs = schema.filter((v) => v.section === 'input' && v.type === 'BOOL').slice(0, 6);
  return (
    <div className="lt-scene-wrap lt-generic-bg">
      <div className="lt-gen-grid">
        {outputs.map((o) => {
          const v = state?.outputImage[o.name];
          const on = Boolean(v);
          return (
            <div key={o.name} className={`lt-lamp-card ${on ? 'on' : ''}`}>
              <span className={`lt-bulb ${on ? 'on' : ''}`} />
              <span className="mono" style={{ fontWeight: 700, fontSize: 11 }}>{o.name}</span>
              <span className="mono" style={{ fontSize: 10, opacity: 0.8 }}>
                {o.type === 'BOOL' ? (on ? 'ON' : 'OFF') : String(v ?? 0)}
              </span>
            </div>
          );
        })}
      </div>
      {inputs.length > 0 && (
        <div className="lt-float-inputs">
          {inputs.map((inp) => {
            const val = Boolean(inp.name in pending ? pending[inp.name] : state?.inputImage[inp.name]);
            return (
              <button
                key={inp.name}
                className={`lt-pill-btn ${val ? 'on' : ''}`}
                onClick={() => onSetInput(inp.name, !val)}
              >
                <span className="lt-dot" />
                {inp.name} {val ? '1' : '0'}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

/* ==================== Compact High-Contrast Ladder ==================== */

const CompactLogic: React.FC<{
  node: LogicNode;
  rid: string;
  state: SimState | null;
  pf: Record<string, boolean>;
  usePf: boolean;
  onToggleContact?: (rungId: string, nodeId: string) => void;
}> = ({ node, rid, state, pf, usePf, onToggleContact }) => {
  if (node.kind === 'true') {
    return <div className="cl-wire on" style={{ flex: 1 }} />;
  }
  if (node.kind === 'series') {
    return (
      <div className="cl-series">
        {node.items.map((it, i) => {
          const prevOn = i === 0 ? true : evalLogicLive(node.items[i - 1], rid, state, pf, usePf);
          return (
            <React.Fragment key={it.id || i}>
              {i > 0 && <div className={`cl-wire ${prevOn ? 'on' : ''}`} />}
              <CompactLogic node={it} rid={rid} state={state} pf={pf} usePf={usePf} onToggleContact={onToggleContact} />
            </React.Fragment>
          );
        })}
      </div>
    );
  }
  if (node.kind === 'parallel') {
    const anyOn = node.branches.some((b) => evalLogicLive(b, rid, state, pf, usePf));
    return (
      <div className={`cl-parallel ${anyOn ? 'on' : ''}`}>
        {node.branches.map((br, i) => {
          const bOn = evalLogicLive(br, rid, state, pf, usePf);
          return (
            <div key={br.id || i} className={`cl-br ${bOn ? 'on' : ''}`}>
              <div className="cl-pad" />
              <CompactLogic node={br} rid={rid} state={state} pf={pf} usePf={usePf} onToggleContact={onToggleContact} />
              <div className="cl-pad" />
            </div>
          );
        })}
      </div>
    );
  }
  if (node.kind === 'contact') {
    const on = evalLogicLive(node, rid, state, pf, usePf);
    const sym = node.op === 'NC' ? '|/|' : node.op === 'P' ? '|P|' : node.op === 'N' ? '|N|' : '| |';
    if (onToggleContact && usePf) {
      return (
        <button
          type="button"
          className={`cl-contact editable ${on ? 'on' : ''}`}
          title={`點擊切換 ${node.var} 的 NO / NC / P / N`}
          onClick={() => onToggleContact(rid, node.id)}
        >
          <span className="cl-tag">{node.var}</span>
          <span className="cl-sym">{sym}</span>
        </button>
      );
    }
    return (
      <div className={`cl-contact ${on ? 'on' : ''}`}>
        <span className="cl-tag">{node.var}</span>
        <span className="cl-sym">{sym}</span>
      </div>
    );
  }
  if (node.kind === 'compare') {
    const on = evalLogicLive(node, rid, state, pf, usePf);
    const ops: Record<string, string> = { EQ: '=', NE: '≠', GT: '>', GE: '≥', LT: '<', LE: '≤' };
    return (
      <div className={`cl-contact ${on ? 'on' : ''}`}>
        <span className="cl-tag">{node.left}{ops[node.op] || '='}{node.right}</span>
        <span className="cl-sym">| |</span>
      </div>
    );
  }
  return null;
};

const CompactOutput: React.FC<{
  out: OutputNode;
  rungPwr: boolean;
  state: SimState | null;
}> = ({ out, rungPwr, state }) => {
  if (out.kind === 'coil') {
    const on = isOutputActive(out, rungPwr, state);
    if (out.op === 'SET' || out.op === 'RESET') {
      return (
        <div className={`cl-dark-box ${on ? 'on' : ''}`}>
          <span>{out.op === 'SET' ? 'SET' : 'RST'} {out.var}</span>
        </div>
      );
    }
    return (
      <div className={`cl-coil ${on ? 'on' : ''}`}>
        <span className="cl-coil-name">{out.var}</span>
        <span className="cl-coil-sym">{out.op === 'NEG' ? '( / )' : on ? '( ● )' : '(   )'}</span>
      </div>
    );
  }
  if (out.kind === 'fb') {
    const fb: SimFbState | undefined = state?.fbs[out.instance];
    const qOn = Boolean(fb?.Q ?? fb?.Q1);
    const ptMs = parsePtMs(out.params?.PT);
    const etMs = fb?.ET ?? 0;
    const pct = ptMs > 0 ? Math.min(100, Math.round((etMs / ptMs) * 100)) : 0;
    return (
      <div className={`cl-dark-box ${qOn ? 'on' : ''}`}>
        <span>
          {out.instance} {out.fb_type}{' '}
          {out.fb_type === 'TON' || out.fb_type === 'TOF' || out.fb_type === 'TP'
            ? `${(etMs / 1000).toFixed(2)}/${(ptMs / 1000).toFixed(1)}s`
            : `CV ${fb?.CV ?? 0}/${out.params?.PV ?? '?'}`}
        </span>
        {(out.fb_type === 'TON' || out.fb_type === 'TOF' || out.fb_type === 'TP') && (
          <div className="cl-bar"><div style={{ width: `${pct}%` }} /></div>
        )}
      </div>
    );
  }
  if (out.kind === 'box') {
    return (
      <div className={`cl-dark-box ${rungPwr ? 'on' : ''}`}>
        <span>{out.op} → {out.output}</span>
      </div>
    );
  }
  if (out.kind === 'st_block') {
    const firstLine = (out.code || '').split('\n').map((l) => l.trim()).find((l) => l && !l.startsWith('(*')) || out.title;
    const label = firstLine.length > 26 ? `${firstLine.slice(0, 26)}…` : firstLine;
    return (
      <div className={`cl-dark-box ${rungPwr ? 'on' : ''}`} title={out.code}>
        <span>{label}</span>
      </div>
    );
  }
  return null;
};

export const LiveTwinView: React.FC<Props> = ({
  exercise,
  ldIr,
  authorMode,
  simState,
  schema,
  running,
  pendingInputs,
  stVisibleDesktop = true,
  onToggleRun,
  onStep,
  onReset,
  onSetInput,
  onOpenLdEditor,
  onOpenStView,
  onToggleContact,
  onAddRung,
  enginePhase,
  engineMsg,
}) => {
  const usePf = authorMode === 'LD';
  const pf = simState?.pf || {};
  const widget = exercise?.widget || 'motor_panel';
  const inputs = schema.filter((v) => v.section === 'input');
  const outputs = schema.filter((v) => v.section === 'output');
  const ioList = [...inputs, ...outputs].slice(0, 8);

  return (
    <div className="lt-shell">
      {/* Top 2.5D Animated Scene */}
      {widget === 'water_tank' ? (
        <TankTwinScene ldIr={ldIr} state={simState} schema={schema} pending={pendingInputs} onSetInput={onSetInput} />
      ) : widget === 'motor_panel' ? (
        <MotorTwinScene
          state={simState}
          pending={pendingInputs}
          onSetInput={onSetInput}
          title={exercise?.title || '馬達控制實景'}
        />
      ) : (
        <GenericTwinScene state={simState} schema={schema} pending={pendingInputs} onSetInput={onSetInput} />
      )}

      {/* Dark PLC / LADDER Header Strip */}
      <div className="lt-divider">
        <span className="lt-div-title">PLC / LADDER</span>
        <span className="lt-div-count">
          {ldIr.rungs.length > 0 ? `01–${String(ldIr.rungs.length).padStart(2, '0')} / ${ldIr.rungs.length}` : '0 Rungs'}
        </span>
        <div className="lt-div-ctrl">
          <button className={`lt-mini-btn ${running ? 'stop' : 'go'}`} onClick={onToggleRun}>
            {running ? '⏸' : '▶'}
          </button>
          <button className="lt-mini-btn" onClick={() => onStep(1)}>+1</button>
          <button className="lt-mini-btn" onClick={() => onReset('cold')}>↺</button>
          <span className={`lt-live-dot ${running ? 'on' : ''}`}>
            ● {running ? '模擬中' : `#${simState?.cycle ?? 0}`}
          </span>
        </div>
      </div>

      {/* Quick Action Bar: Edit LD / Add Rung / View ST */}
      <div className="lt-action-bar">
        <button className="lt-act-btn primary" onClick={() => onOpenLdEditor()}>
          ✎ 編輯 / 加元件
        </button>
        {authorMode === 'LD' && onAddRung && (
          <button className="lt-act-btn" onClick={onAddRung}>
            ＋ Rung
          </button>
        )}
        <button
          className={`lt-act-btn ${stVisibleDesktop ? 'active-st' : ''}`}
          onClick={onOpenStView}
          title="切換檢視或編輯 IEC ST 程式碼"
        >
          &lt;/&gt; {authorMode === 'ST' ? 'ST 碼（主檔）' : '看 ST 碼'}
        </button>
      </div>

      {/* Middle Compact High-Contrast Ladder Rungs */}
      <div className="lt-rungs">
        {ldIr.rungs.map((r: Rung, idx: number) => {
          const rungPwr = usePf && `__pf_${san(r.id)}_pwr` in pf
            ? Boolean(pf[`__pf_${san(r.id)}_pwr`])
            : evalLogicLive(r.logic, r.id, simState, pf, usePf);
          const qOn = r.outputs.some((o) => isOutputActive(o, rungPwr, simState));
          return (
            <div key={r.id} className={`cl-rung ${qOn ? 'active' : ''}`}>
              <div className="cl-head">
                <span className={`cl-num ${qOn ? 'on' : ''}`}>{String(idx + 1).padStart(2, '0')}</span>
                <span className="cl-title">{r.comment || `Rung ${idx + 1}`}</span>
                <button
                  type="button"
                  className="cl-edit-btn"
                  title="編輯此 Rung（加接點/並聯/計時器）"
                  onClick={() => onOpenLdEditor(r.id)}
                >
                  ✎
                </button>
                <span className={`cl-q ${qOn ? 'on' : ''}`}>{qOn ? 'Q ON' : 'Q OFF'}</span>
              </div>
              <div className="cl-body">
                <div className="cl-rail on" />
                <div className="cl-wire on" />
                <CompactLogic
                  node={r.logic}
                  rid={r.id}
                  state={simState}
                  pf={pf}
                  usePf={usePf}
                  onToggleContact={onToggleContact}
                />
                <div className={`cl-wire ${rungPwr ? 'on' : ''}`} style={{ flex: 1, minWidth: 10 }} />
                <div className="cl-outs">
                  {r.outputs.map((o) => (
                    <CompactOutput key={o.id} out={o} rungPwr={rungPwr} state={simState} />
                  ))}
                </div>
                <div className={`cl-wire ${qOn ? 'on' : ''}`} style={{ width: 8 }} />
                <div className={`cl-rail ${qOn ? 'on' : ''}`} />
              </div>
            </div>
          );
        })}

        <button type="button" className="lt-add-btn" onClick={() => onOpenLdEditor()}>
          {usePf
            ? '💡 可直接點擊接點切換 NO/NC，或按此進入完整編輯器新增並聯 / TON / CTU'
            : '✎ 按此進入完整階梯圖編輯器，或點上方 </> ST 碼直接編輯程式'}
        </button>
      </div>

      {/* Bottom 2-Column Dark I/O Strip */}
      <div className="lt-io-strip">
        {ioList.length === 0 ? (
          <div className={`lt-io-status ${enginePhase === 'error' ? 'err' : ''}`}>
            {enginePhase === 'error'
              ? `⚠ 模擬引擎異常：${engineMsg || '請重新整理頁面'}`
              : `⏳ ${engineMsg || '模擬引擎載入中...'}（首次載入完成即可點擊 I/O 測試）`}
          </div>
        ) : (
          ioList.map((v) => {
            const isIn = v.section === 'input';
            const curVal = isIn && v.name in pendingInputs ? pendingInputs[v.name] : simState?.vars[v.name];
            const isPending = isIn && v.name in pendingInputs && pendingInputs[v.name] !== simState?.inputImage[v.name];
            const on = Boolean(curVal);
            if (isIn && v.type === 'BOOL') {
              return (
                <button
                  key={v.name}
                  className={`lt-io-cell interactive ${on ? 'on' : ''}`}
                  onClick={() => onSetInput(v.name, !on)}
                  title="點擊切換輸入（下個掃描週期讀入）"
                >
                  <span className={`lt-io-led ${on ? 'on' : ''}`} />
                  <span className="lt-io-name">{v.name}{isPending ? '*' : ''}</span>
                  <span className="lt-io-val">{on ? '1' : '0'}</span>
                </button>
              );
            }
            return (
              <div key={v.name} className={`lt-io-cell ${on ? 'on' : ''}`}>
                <span className={`lt-io-led ${v.name.includes('fault') || v.name.includes('alarm') ? 'err' : ''} ${on ? 'on' : ''}`} />
                <span className="lt-io-name">{v.name}</span>
                <span className="lt-io-val">{v.type === 'BOOL' ? (on ? '1' : '0') : String(curVal ?? 0)}</span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
