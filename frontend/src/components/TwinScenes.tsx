import React, { useId } from 'react';
import type { ExercisePack, LdIr, SimSchemaVar, SimState } from '../types/plc';
import { CrossingScene, StairsLightScene, VendingScene } from './LifeScenes';

export interface TwinSceneProps {
  exercise: ExercisePack | null;
  ldIr: LdIr;
  simState: SimState | null;
  schema: SimSchemaVar[];
  pendingInputs: Record<string, boolean | number | string>;
  onSetInput: (name: string, val: boolean | number | string) => void;
  hideBoolPills?: boolean;
}

export const SCENE_LABELS: Record<string, string> = {
  motor_panel: '⚙ 馬達實景',
  water_tank: '💧 儲槽液位',
  traffic_light: '🚦 交通號誌',
  stack_light: '🚨 三色塔燈',
  conveyor: '📦 輸送帶／檢料',
  pneumatic: '🔩 雙氣壓缸',
  parking_gate: '🅿 停車場閘門',
  auto_door: '🚪 自動門',
  elevator: '🛗 三層電梯',
  furnace: '🔥 加熱爐溫控',
  car_wash: '🚿 自動洗車機',
  stairs_light: '💡 樓梯感應燈',
  vending: '🥤 自動販賣機',
  crossing: '🚧 鐵路平交道',
  io_panel: '💡 I/O 面板',
};

function readBool(state: SimState | null, pending: Record<string, boolean | number | string>, name: string): boolean {
  if (name in pending) return Boolean(pending[name]);
  return Boolean(state?.inputImage?.[name] ?? state?.vars?.[name]);
}

function readNum(
  state: SimState | null,
  pending: Record<string, boolean | number | string>,
  name: string,
  fallback = 0
): number {
  const raw = name in pending ? pending[name] : state?.vars?.[name] ?? state?.inputImage?.[name];
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

function detectNumericMax(ldIr: LdIr, varName: string, current: number, defaultMax = 100): number {
  const text = JSON.stringify(ldIr.rungs || []);
  const nums = Array.from(text.matchAll(new RegExp(`${varName}[^0-9]{0,12}(\\d+)`, 'gi'))).map((m) => Number(m[1]));
  const mx = Math.max(defaultMax, current, ...nums);
  if (mx > 100 && mx <= 1000) return 1000;
  if (mx > 1000) return Math.ceil(mx / 100) * 100;
  return defaultMax;
}

const QuickInputPills: React.FC<{
  names: string[];
  state: SimState | null;
  pending: Record<string, boolean | number | string>;
  onSetInput: (name: string, val: boolean | number | string) => void;
}> = ({ names, state, pending, onSetInput }) => {
  if (names.length === 0) return null;
  return (
    <div className="lt-float-inputs">
      {names.map((name) => {
        const val = readBool(state, pending, name);
        return (
          <button
            key={name}
            type="button"
            className={`lt-pill-btn ${val ? 'on' : ''}`}
            onClick={() => onSetInput(name, !val)}
          >
            <span className="lt-dot" />
            {name} {val ? '1' : '0'}
          </button>
        );
      })}
    </div>
  );
};

/* ==================== 1. Motor & Contactors ==================== */
const Contactor25D: React.FC<{ label: string; sub: string; on: boolean; x: number; y: number }> = ({
  label,
  sub,
  on,
  x,
  y,
}) => (
  <g transform={`translate(${x}, ${y})`}>
    <rect x="0" y="0" width="54" height="66" rx="5" fill="#d7e1ec" stroke="#475569" strokeWidth="1.6" />
    <rect x="6" y="4" width="42" height="14" rx="2" fill="#2c3e50" />
    <circle cx="15" cy="11" r="3.4" fill="#cbd5e1" stroke="#0f172a" strokeWidth="1" />
    <circle cx="27" cy="11" r="3.4" fill="#cbd5e1" stroke="#0f172a" strokeWidth="1" />
    <circle cx="39" cy="11" r="3.4" fill="#cbd5e1" stroke="#0f172a" strokeWidth="1" />
    <rect x="6" y="48" width="42" height="14" rx="2" fill="#2c3e50" />
    <circle cx="15" cy="55" r="3.4" fill="#cbd5e1" stroke="#0f172a" strokeWidth="1" />
    <circle cx="27" cy="55" r="3.4" fill="#cbd5e1" stroke="#0f172a" strokeWidth="1" />
    <circle cx="39" cy="55" r="3.4" fill="#cbd5e1" stroke="#0f172a" strokeWidth="1" />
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
    <line x1="15" y1="62" x2="15" y2="73" stroke={on ? '#22c55e' : '#ef4444'} strokeWidth="2.5" />
    <line x1="27" y1="62" x2="27" y2="73" stroke={on ? '#22c55e' : '#f59e0b'} strokeWidth="2.5" />
    <line x1="39" y1="62" x2="39" y2="73" stroke={on ? '#22c55e' : '#3b82f6'} strokeWidth="2.5" />
    <text x="27" y="84" textAnchor="middle" fill="#0f172a" fontSize="9.5" fontWeight="700" fontFamily="monospace">
      {sub}
    </text>
  </g>
);

const MotorTwinScene: React.FC<TwinSceneProps> = ({ exercise, simState, pendingInputs, onSetInput, hideBoolPills }) => {
  const uid = useId().replace(/[^A-Za-z0-9]/g, '');
  const vars = simState?.vars || {};
  const k1On = Boolean(vars.motor ?? vars.fwd ?? vars.km_main ?? vars.c1 ?? vars.run);
  const k2On = Boolean(vars.rev ?? vars.km_delta ?? vars.km_star ?? vars.c2);
  const runningFwd = k1On && !Boolean(vars.rev);
  const runningRev = Boolean(vars.rev);
  const faultOn = Boolean(vars.fault_lamp ?? vars.fault ?? vars.alarm ?? vars.estop_lamp ?? vars.break_alarm);
  const waitOn = Boolean(vars.wait_lamp ?? vars.run_lamp ?? vars.km_star ?? vars.clamp ?? vars.drill);
  const quickInputs = Object.keys(simState?.inputImage || {}).slice(0, 4);

  return (
    <div className="lt-scene-wrap">
      <svg viewBox="0 0 380 185" className="lt-scene-svg" aria-label={exercise?.title || '馬達控制實景'}>
        <defs>
          <linearGradient id={`mb_${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#64748b" />
            <stop offset="35%" stopColor="#94a3b8" />
            <stop offset="100%" stopColor="#334155" />
          </linearGradient>
          <linearGradient id={`fl_${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#cbd5e1" />
            <stop offset="100%" stopColor="#e2e8f0" />
          </linearGradient>
          <pattern id={`gr_${uid}`} width="18" height="18" patternUnits="userSpaceOnUse">
            <path d="M 18 0 L 0 0 0 18" fill="none" stroke="rgba(148,163,184,0.28)" strokeWidth="0.7" />
          </pattern>
        </defs>
        <rect width="380" height="185" fill="#f1f5f9" />
        <rect width="380" height="185" fill={`url(#gr_${uid})`} />

        <polygon points="18,148 212,118 258,154 64,180" fill={`url(#fl_${uid})`} stroke="#94a3b8" strokeWidth="1" />
        <rect x="44" y="138" width="132" height="12" rx="2" fill="#334155" />
        <rect x="48" y="64" width="108" height="74" rx="10" fill={`url(#mb_${uid})`} stroke="#1e293b" strokeWidth="1.8" />
        {[76, 86, 96, 106, 116, 126].map((fy) => (
          <line key={fy} x1="56" y1={fy} x2="148" y2={fy} stroke="#1e293b" strokeOpacity="0.45" strokeWidth="2" />
        ))}
        <rect x="78" y="42" width="44" height="24" rx="4" fill="#475569" stroke="#1e293b" strokeWidth="1.6" />
        <circle cx="100" cy="54" r="5" fill={faultOn ? '#ef4444' : k1On || k2On ? '#22c55e' : '#94a3b8'} />
        {(faultOn || k1On || k2On) && (
          <circle cx="100" cy="54" r="9" fill={faultOn ? '#ef4444' : '#22c55e'} opacity="0.28" />
        )}

        <ellipse cx="156" cy="101" rx="24" ry="37" fill="#334155" stroke="#0f172a" strokeWidth="1.8" />
        <ellipse cx="160" cy="101" rx="18" ry="29" fill="#1e293b" />
        <g transform="translate(160, 101)">
          <g className={runningRev ? 'lt-spin-rev' : runningFwd || k2On ? 'lt-spin-fwd' : ''}>
            <line x1="0" y1="-22" x2="0" y2="22" stroke={runningFwd || runningRev || k2On ? '#4ade80' : '#94a3b8'} strokeWidth="4.5" strokeLinecap="round" />
            <line x1="-13" y1="0" x2="13" y2="0" stroke={runningFwd || runningRev || k2On ? '#4ade80' : '#94a3b8'} strokeWidth="4.5" strokeLinecap="round" />
            <circle cx="0" cy="0" r="6" fill={runningFwd || runningRev || k2On ? '#22c55e' : '#64748b'} />
          </g>
        </g>
        <rect x="176" y="96" width="28" height="10" rx="2" fill="#cbd5e1" stroke="#334155" strokeWidth="1.2" />

        <g transform="translate(14, 12)">
          <rect width="128" height="22" rx="6" fill="#0f172a" />
          <circle cx="13" cy="11" r="4" fill={faultOn ? '#ef4444' : runningFwd || runningRev || k2On ? '#22c55e' : '#64748b'} />
          <text x="24" y="15" fill="#f8fafc" fontSize="10.5" fontWeight="700" fontFamily="monospace">
            {faultOn ? 'FAULT 故障跳脫' : runningRev ? 'REV 反轉運轉中' : runningFwd ? 'FWD 正轉運轉中' : k2On ? 'K2 激磁運轉中' : 'STOP 待機中'}
          </text>
        </g>
        <g transform="translate(148, 12)">
          <rect width="74" height="22" rx="6" fill="#0f172a" />
          <circle cx="12" cy="11" r="4" fill={waitOn ? '#f59e0b' : faultOn ? '#ef4444' : '#475569'} />
          <text x="22" y="15" fill="#e2e8f0" fontSize="10" fontWeight="700" fontFamily="monospace">
            {faultOn ? 'FAULT' : vars.km_star ? 'STAR' : vars.km_delta ? 'DELTA' : vars.drill ? 'DRILL' : waitOn ? 'ACTIVE' : 'READY'}
          </text>
        </g>

        <Contactor25D label="K1" sub={vars.fwd !== undefined ? 'FWD' : vars.km_main !== undefined ? 'MAIN' : vars.c1 !== undefined ? 'COMP1' : 'MOTOR'} on={k1On} x={242} y={14} />
        <Contactor25D label="K2" sub={vars.rev !== undefined ? 'REV' : vars.km_delta !== undefined ? 'DELTA' : vars.c2 !== undefined ? 'COMP2' : 'AUX'} on={k2On} x={310} y={14} />

        <path d="M269,88 L269,112 L204,112" fill="none" stroke={k1On ? '#22c55e' : '#94a3b8'} strokeWidth={k1On ? 2.6 : 1.5} strokeDasharray={k1On ? 'none' : '4 3'} />
        <path d="M337,88 L337,120 L204,120" fill="none" stroke={k2On ? '#22c55e' : '#94a3b8'} strokeWidth={k2On ? 2.6 : 1.5} strokeDasharray={k2On ? 'none' : '4 3'} />

        <g transform="translate(240, 128)">
          <rect width="124" height="44" rx="7" fill="#0f172a" />
          <text x="10" y="17" fill="#94a3b8" fontSize="9.5" fontWeight="700" fontFamily="monospace">
            {vars.speed !== undefined ? `SPEED / ${vars.station !== undefined ? `STN ${vars.station}` : 'WINDER'}` : 'MOTOR / CONTACTOR'}
          </text>
          <text x="10" y="34" fill={k1On || k2On ? '#4ade80' : '#f8fafc'} fontSize="13" fontWeight="800" fontFamily="monospace">
            {vars.speed !== undefined ? `${vars.speed}` : k1On ? '100 %' : k2On ? 'ALT ON' : '0 %'}
          </text>
          <text x="114" y="34" textAnchor="end" fill={faultOn ? '#f87171' : '#94a3b8'} fontSize="10" fontWeight="700" fontFamily="monospace">
            {faultOn ? 'TRIP!' : 'OK'}
          </text>
        </g>
      </svg>
      {!hideBoolPills && <QuickInputPills names={quickInputs} state={simState} pending={pendingInputs} onSetInput={onSetInput} />}
    </div>
  );
};

/* ==================== 2. Water / Process Tank ==================== */
const TankTwinScene: React.FC<TwinSceneProps> = ({ ldIr, simState, schema, pendingInputs, onSetInput }) => {
  const uid = useId().replace(/[^A-Za-z0-9]/g, '');
  const vars = simState?.vars || {};
  const levelVar = schema.find((v) => v.section === 'input' && v.type !== 'BOOL' && /level|weight|pv|temp|press/i.test(v.name));
  const rawLevel = levelVar ? readNum(simState, pendingInputs, levelVar.name, 0) : null;
  const maxLevel = levelVar ? detectNumericMax(ldIr, levelVar.name, rawLevel ?? 0, 100) : 100;
  const dualPumpMode = 'pump1' in vars || 'pump2' in vars;
  const pct = rawLevel !== null
    ? Math.max(0, Math.min(100, (rawLevel / maxLevel) * 100))
    : dualPumpMode
      ? Boolean(vars.pump1) && Boolean(vars.pump2)
        ? 88
        : Boolean(vars.pump1 || vars.pump2)
          ? 56
          : 18
      : Boolean(vars.ls_high ?? vars.ls_hh)
        ? 90
        : Boolean(vars.ls_low)
          ? 48
          : 12;

  const lsLow = Boolean(vars.ls_low ?? (rawLevel !== null && pct >= 20));
  const lsMid = Boolean(rawLevel !== null ? pct >= 55 : vars.ls_high || vars.inlet || vars.pump || vars.p1 || vars.pump1 || vars.pump2);
  const lsHigh = Boolean(vars.ls_high ?? vars.ls_hh ?? (rawLevel !== null && pct >= 85));

  const pumpOn = Boolean(
    vars.pump || vars.inlet || vars.p1 || vars.p2 || vars.pump1 || vars.pump2 || vars.valve_a || vars.v_water || vars.dose,
  );
  const drainOn = Boolean(vars.drain ?? vars.discharge ?? vars.v_drain);
  const heaterOn = Boolean(vars.heater);
  const agitatorOn = Boolean(vars.agitator ?? vars.mixer);
  const alarmHi = Boolean(
    vars.alarm_high || vars.hh_alarm || vars.sensor_fault || vars.low_alarm || vars.p1_fault || vars.p2_fault,
  );
  const liquidH = (pct / 100) * 110;
  const liquidY = 148 - liquidH;

  return (
    <div className="lt-scene-wrap">
      <svg viewBox="0 0 380 185" className="lt-scene-svg" aria-label="儲槽液位模擬">
        <defs>
          <linearGradient id={`liq_${uid}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#0284c7" />
            <stop offset="45%" stopColor="#38bdf8" />
            <stop offset="100%" stopColor="#0369a1" />
          </linearGradient>
          <pattern id={`tgr_${uid}`} width="18" height="18" patternUnits="userSpaceOnUse">
            <path d="M 18 0 L 0 0 0 18" fill="none" stroke="rgba(148,163,184,0.28)" strokeWidth="0.7" />
          </pattern>
          <clipPath id={`tc_${uid}`}>
            <rect x="94" y="36" width="112" height="114" rx="12" />
          </clipPath>
        </defs>
        <rect width="380" height="185" fill="#f1f5f9" />
        <rect width="380" height="185" fill={`url(#tgr_${uid})`} />

        <rect x="138" y="8" width="22" height="22" rx="3" fill={pumpOn ? '#f97316' : '#64748b'} stroke="#1e293b" strokeWidth="1.4" />
        {pumpOn && <rect x="145" y="30" width="8" height={Math.max(4, liquidY - 30)} fill="#38bdf8" opacity="0.88" />}

        <rect x="92" y="34" width="116" height="118" rx="14" fill="rgba(226,232,240,0.45)" stroke="#475569" strokeWidth="2.2" />
        <g clipPath={`url(#tc_${uid})`}>
          <rect x="94" y={liquidY} width="112" height={liquidH + 4} fill={`url(#liq_${uid})`} />
          <ellipse cx="150" cy={liquidY} rx="56" ry="5" fill="#7dd3fc" opacity="0.85" />
          {heaterOn && <path d="M110,136 Q120,124 130,136 T150,136 T170,136 T190,136" fill="none" stroke="#f97316" strokeWidth="4" />}
          {agitatorOn && (
            <g className="lt-agitator">
              <line x1="150" y1="36" x2="150" y2="128" stroke="#1e293b" strokeWidth="3" />
              <line x1="126" y1="122" x2="174" y2="122" stroke="#1e293b" strokeWidth="5" strokeLinecap="round" />
            </g>
          )}
        </g>

        <rect x="141" y="152" width="18" height="14" fill={drainOn ? '#38bdf8' : '#64748b'} stroke="#1e293b" strokeWidth="1.2" />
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

        <g transform="translate(106, 158)">
          <rect width="88" height="21" rx="6" fill="#0f1c2e" />
          <text x="44" y="14" textAnchor="middle" fill={alarmHi ? '#f87171' : '#38bdf8'} fontSize="11" fontWeight="800" fontFamily="monospace">
            {levelVar ? `${Math.round(rawLevel ?? 0)} (${Math.round(pct)}%)` : `LV ${Math.round(pct)} %`}
          </text>
        </g>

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

/* ==================== 3. Traffic Light Intersection ==================== */
const SignalHead: React.FC<{ x: number; y: number; title: string; r: boolean; yl: boolean; g: boolean }> = ({
  x,
  y,
  title,
  r,
  yl,
  g,
}) => (
  <g transform={`translate(${x}, ${y})`}>
    <rect x="18" y="88" width="12" height="58" rx="3" fill="#475569" stroke="#1e293b" strokeWidth="1.5" />
    <rect x="0" y="0" width="48" height="94" rx="10" fill="#1e293b" stroke="#0f172a" strokeWidth="2" />
    <circle cx="24" cy="20" r="11" fill={r ? '#ef4444' : '#3f1d1d'} stroke="#0f172a" strokeWidth="1.5" />
    {r && <circle cx="24" cy="20" r="16" fill="#ef4444" opacity="0.28" />}
    <circle cx="24" cy="47" r="11" fill={yl ? '#facc15' : '#42360e'} stroke="#0f172a" strokeWidth="1.5" />
    {yl && <circle cx="24" cy="47" r="16" fill="#facc15" opacity="0.32" />}
    <circle cx="24" cy="74" r="11" fill={g ? '#22c55e' : '#143321'} stroke="#0f172a" strokeWidth="1.5" />
    {g && <circle cx="24" cy="74" r="16" fill="#22c55e" opacity="0.3" />}
    <rect x="-4" y="138" width="56" height="19" rx="5" fill="#0f172a" />
    <text x="24" y="151" textAnchor="middle" fill="#e2e8f0" fontSize="9.5" fontWeight="800" fontFamily="monospace">
      {title}
    </text>
  </g>
);

const TrafficLightScene: React.FC<TwinSceneProps> = ({ simState, pendingInputs, onSetInput, hideBoolPills }) => {
  const vars = simState?.vars || {};
  const nsR = Boolean(vars.ns_red);
  const nsY = Boolean(vars.ns_yellow);
  const nsG = Boolean(vars.ns_green);
  const ewR = Boolean(vars.ew_red);
  const ewY = Boolean(vars.ew_yellow);
  const ewG = Boolean(vars.ew_green);
  const phase = vars.phase ?? 'IDLE';
  const blink = nsY && ewY && !nsR && !ewR;

  return (
    <div className="lt-scene-wrap">
      <svg viewBox="0 0 380 185" className="lt-scene-svg" aria-label="十字路口交通號誌">
        <rect width="380" height="185" fill="#dbeafe" />
        {/* Asphalt crossroad */}
        <rect x="0" y="108" width="380" height="77" fill="#334155" />
        <rect x="135" y="0" width="110" height="185" fill="#475569" />
        <rect x="0" y="128" width="380" height="4" fill="#facc15" opacity="0.7" />
        {[148, 166, 184, 202, 220].map((cx) => (
          <rect key={cx} x={cx} y="140" width="10" height="32" rx="1" fill="#e2e8f0" opacity="0.8" />
        ))}
        {/* Traffic poles */}
        <SignalHead x={42} y={18} title="N-S 南北" r={nsR} yl={nsY} g={nsG} />
        <SignalHead x={290} y={18} title="E-W 東西" r={ewR} yl={ewY} g={ewG} />
        {/* Phase controller HUD */}
        <g transform="translate(122, 18)">
          <rect width="136" height="54" rx="8" fill="#0f172a" stroke="#334e6f" strokeWidth="1.5" />
          <text x="68" y="18" textAnchor="middle" fill="#94a3b8" fontSize="9.5" fontWeight="700" fontFamily="monospace">
            INTERSECTION PHASE
          </text>
          <text x="68" y="38" textAnchor="middle" fill={blink ? '#facc15' : '#4ade80'} fontSize="14" fontWeight="800" fontFamily="monospace">
            {blink ? 'BLINK 閃黃' : `PHASE ${phase}`}
          </text>
        </g>
        {/* Active lane cars indicator */}
        <g transform="translate(132, 82)">
          <rect width="116" height="22" rx="6" fill="#0f172a" opacity="0.92" />
          <text x="58" y="15" textAnchor="middle" fill="#e2e8f0" fontSize="9.5" fontWeight="700" fontFamily="monospace">
            {nsG ? '南北通行 ▲▼' : ewG ? '東西通行 ◀▶' : nsY || ewY ? '黃燈警戒 ●' : '全紅清空 ■'}
          </text>
        </g>
      </svg>
      {!hideBoolPills && (
        <QuickInputPills
          names={Object.keys(simState?.inputImage || {}).slice(0, 4)}
          state={simState}
          pending={pendingInputs}
          onSetInput={onSetInput}
        />
      )}
    </div>
  );
};

/* ==================== 4. Stack Light / Alarm Tower ==================== */
const StackLightScene: React.FC<TwinSceneProps> = ({ simState, pendingInputs, onSetInput, hideBoolPills }) => {
  const vars = simState?.vars || {};
  const redOn = Boolean(vars.red ?? vars.lamp ?? vars.unacked1);
  const yellowOn = Boolean(vars.yellow ?? vars.unacked2);
  const greenOn = Boolean(vars.green);
  const buzzerOn = Boolean(vars.buzzer ?? vars.horn);

  return (
    <div className="lt-scene-wrap">
      <svg viewBox="0 0 380 185" className="lt-scene-svg" aria-label="三色塔燈與蜂鳴器">
        <rect width="380" height="185" fill="#e2e8f0" />
        <rect x="0" y="154" width="380" height="31" fill="#cbd5e1" />
        {/* Control base & pole */}
        <rect x="132" y="136" width="56" height="22" rx="4" fill="#334155" stroke="#0f172a" strokeWidth="1.5" />
        <rect x="155" y="110" width="10" height="28" fill="#94a3b8" stroke="#475569" strokeWidth="1.2" />
        {/* Top cap */}
        <rect x="138" y="14" width="44" height="12" rx="4" fill="#1e293b" />
        {/* Red tier */}
        {redOn && <circle cx="160" cy="40" r="34" fill="#ef4444" opacity="0.24" />}
        <rect x="138" y="26" width="44" height="28" fill={redOn ? '#ef4444' : '#7f1d1d'} stroke="#1e293b" strokeWidth="1.8" />
        {/* Yellow tier */}
        {yellowOn && <circle cx="160" cy="68" r="34" fill="#facc15" opacity="0.26" />}
        <rect x="138" y="54" width="44" height="28" fill={yellowOn ? '#facc15' : '#713f12'} stroke="#1e293b" strokeWidth="1.8" />
        {/* Green tier */}
        {greenOn && <circle cx="160" cy="96" r="34" fill="#22c55e" opacity="0.24" />}
        <rect x="138" y="82" width="44" height="28" fill={greenOn ? '#22c55e' : '#14532d'} stroke="#1e293b" strokeWidth="1.8" />
        {/* Glint highlight */}
        <rect x="145" y="28" width="7" height="80" rx="3" fill="#ffffff" opacity="0.25" />

        {/* Buzzer waves on left */}
        <g transform="translate(82, 42)">
          <rect width="38" height="38" rx="19" fill={buzzerOn ? '#dc2626' : '#334155'} stroke="#0f172a" strokeWidth="1.8" />
          <text x="19" y="24" textAnchor="middle" fill="#fff" fontSize="14">🔔</text>
          {buzzerOn && (
            <>
              <path d="M-8,8 Q-18,19 -8,30" fill="none" stroke="#ef4444" strokeWidth="2.5" className="lt-pulse" />
              <path d="M-16,2 Q-30,19 -16,36" fill="none" stroke="#ef4444" strokeWidth="2" className="lt-pulse" />
            </>
          )}
          <text x="19" y="54" textAnchor="middle" fill="#0f172a" fontSize="9.5" fontWeight="800" fontFamily="monospace">
            {buzzerOn ? 'BUZZ ON!' : 'SILENT'}
          </text>
        </g>

        {/* Status HUD on right */}
        <g transform="translate(226, 26)">
          <rect width="136" height="96" rx="8" fill="#0f172a" stroke="#334e6f" strokeWidth="1.5" />
          <text x="12" y="20" fill="#94a3b8" fontSize="9.5" fontWeight="700" fontFamily="monospace">STACK / ALARM STATUS</text>
          <text x="12" y="42" fill={redOn ? '#f87171' : '#64748b'} fontSize="11.5" fontWeight="800" fontFamily="monospace">
            ● RED    {redOn ? 'ON' : 'OFF'}
          </text>
          <text x="12" y="61" fill={yellowOn ? '#facc15' : '#64748b'} fontSize="11.5" fontWeight="800" fontFamily="monospace">
            ● YELLOW {yellowOn ? 'ON' : 'OFF'}
          </text>
          <text x="12" y="80" fill={greenOn ? '#4ade80' : '#64748b'} fontSize="11.5" fontWeight="800" fontFamily="monospace">
            ● GREEN  {greenOn ? 'ON' : 'OFF'}
          </text>
        </g>
      </svg>
      {!hideBoolPills && (
        <QuickInputPills
          names={Object.keys(simState?.inputImage || {}).slice(0, 4)}
          state={simState}
          pending={pendingInputs}
          onSetInput={onSetInput}
        />
      )}
    </div>
  );
};

/* ==================== 5. Conveyor & Sorter ==================== */
const ConveyorScene: React.FC<TwinSceneProps> = ({ ldIr, simState, schema, pendingInputs, onSetInput, hideBoolPills }) => {
  const vars = simState?.vars || {};
  const highSpd = Boolean(vars.k_high);
  const beltOn = Boolean(vars.conveyor ?? vars.k_low ?? vars.k_high ?? vars.running ?? vars.run);
  const pusherOn = Boolean(vars.pusher ?? vars.gate_reject);
  const okGate = Boolean(vars.gate_ok);
  const sensEntry = Boolean(vars.pe_entry ?? vars.product ?? vars.at_scale);
  const sensMetal = Boolean(vars.metal ?? vars.pe_divert);
  const weightVar = schema.find((v) => v.section === 'input' && v.type !== 'BOOL' && /weight/i.test(v.name));
  const rawWeight = weightVar ? readNum(simState, pendingInputs, weightVar.name, 0) : null;
  const maxW = weightVar ? detectNumericMax(ldIr, weightVar.name, rawWeight ?? 0, 1000) : 1000;
  const cntText =
    vars.metal_count !== undefined
      ? `M:${vars.metal_count} P:${vars.plain_count ?? 0}`
      : vars.n_ok !== undefined
        ? `OK:${vars.n_ok} U:${vars.n_under ?? 0} O:${vars.n_over ?? 0}`
        : `CNT ${vars.count ?? 0}`;

  return (
    <div className="lt-scene-wrap">
      <svg viewBox="0 0 380 185" className="lt-scene-svg" aria-label="輸送帶與分揀">
        <rect width="380" height="185" fill="#f1f5f9" />
        {/* Legs */}
        <rect x="64" y="130" width="12" height="44" fill="#334155" />
        <rect x="304" y="130" width="12" height="44" fill="#334155" />
        {/* Belt frame */}
        <rect x="32" y="102" width="316" height="32" rx="16" fill="#1e293b" stroke="#0f172a" strokeWidth="2" />
        {/* Animated belt slats */}
        <g className={beltOn ? (highSpd ? 'lt-belt-fast' : 'lt-belt-slow') : ''}>
          {[60, 96, 132, 168, 204, 240, 276, 312].map((bx) => (
            <line key={bx} x1={bx} y1="104" x2={bx - 8} y2="112" stroke={beltOn ? '#4ade80' : '#64748b'} strokeWidth="2.6" strokeLinecap="round" />
          ))}
        </g>
        {/* End rollers */}
        <circle cx="48" cy="118" r="10" fill="#64748b" stroke="#0f172a" strokeWidth="1.5" />
        <circle cx="332" cy="118" r="10" fill="#64748b" stroke="#0f172a" strokeWidth="1.5" />

        {/* Overhead photo sensor */}
        <rect x="116" y="34" width="16" height="16" rx="3" fill="#334155" stroke="#0f172a" strokeWidth="1.5" />
        <line x1="124" y1="50" x2="124" y2="100" stroke={sensEntry ? '#22c55e' : '#ef4444'} strokeWidth={sensEntry ? 3 : 1.5} strokeDasharray={sensEntry ? 'none' : '4 3'} />
        {/* Product boxes */}
        <rect x={sensEntry ? 110 : 72} y="76" width="28" height="26" rx="3" fill={sensMetal ? '#64748b' : '#d97706'} stroke="#1e293b" strokeWidth="1.6" />
        <rect x={pusherOn ? 208 : 226} y="76" width="28" height="26" rx="3" fill={okGate ? '#16a34a' : '#f59e0b'} stroke="#1e293b" strokeWidth="1.6" />

        {/* Pneumatic diverter pusher */}
        <rect x="206" y="18" width="32" height="20" rx="3" fill="#475569" stroke="#0f172a" strokeWidth="1.5" />
        <rect x="217" y="38" width="10" height={pusherOn ? 46 : 14} fill="#cbd5e1" stroke="#334155" strokeWidth="1.4" />
        <rect x="206" y={pusherOn ? 82 : 50} width="32" height="8" rx="2" fill={pusherOn ? '#22c55e' : '#94a3b8'} />

        {/* HUD Badges */}
        <g transform="translate(14, 14)">
          <rect width="92" height="24" rx="6" fill="#0f172a" />
          <circle cx="12" cy="12" r="4" fill={beltOn ? '#22c55e' : '#64748b'} />
          <text x="22" y="16" fill="#f8fafc" fontSize="10" fontWeight="800" fontFamily="monospace">
            {highSpd ? 'HIGH FAST' : beltOn ? 'BELT RUN' : 'STOP'}
          </text>
        </g>
        <g transform="translate(254, 14)">
          <rect width="112" height="32" rx="6" fill="#0f172a" />
          <text x="56" y="13" textAnchor="middle" fill="#94a3b8" fontSize="8.5" fontWeight="700" fontFamily="monospace">COUNTER</text>
          <text x="56" y="26" textAnchor="middle" fill="#38bdf8" fontSize="10.5" fontWeight="800" fontFamily="monospace">{cntText}</text>
        </g>
      </svg>
      {weightVar && (
        <div className="lt-tank-slider">
          <span className="mono">{weightVar.name}</span>
          <input
            type="range"
            min={0}
            max={maxW}
            step={10}
            value={Math.max(0, Math.min(maxW, Math.round(rawWeight ?? 0)))}
            onChange={(e) => onSetInput(weightVar.name, Number(e.target.value))}
          />
          <span className="mono">{Math.round(rawWeight ?? 0)} g</span>
        </div>
      )}
      {!hideBoolPills && (
        <QuickInputPills
          names={Object.keys(simState?.inputImage || {}).filter((n) => n !== weightVar?.name).slice(0, 4)}
          state={simState}
          pending={pendingInputs}
          onSetInput={onSetInput}
        />
      )}
    </div>
  );
};

/* ==================== 6. Dual Pneumatic Cylinders (A+ B+ B- A-) ==================== */
const PneumaticScene: React.FC<TwinSceneProps> = ({ simState, pendingInputs, onSetInput, hideBoolPills }) => {
  const vars = simState?.vars || {};
  const ya = Boolean(vars.ya);
  const yb = Boolean(vars.yb);
  const aExt = Boolean(vars.a1 || ya);
  const bExt = Boolean(vars.b1 || yb);
  const a0 = readBool(simState, pendingInputs, 'a0');
  const a1 = readBool(simState, pendingInputs, 'a1');
  const b0 = readBool(simState, pendingInputs, 'b0');
  const b1 = readBool(simState, pendingInputs, 'b1');
  const fault = Boolean(vars.fault);
  const step = vars.seq_step ?? 0;

  return (
    <div className="lt-scene-wrap">
      <svg viewBox="0 0 380 185" className="lt-scene-svg" aria-label="雙氣壓缸 A+ B+ B- A-">
        <rect width="380" height="185" fill="#f1f5f9" />
        {/* Cylinder A (Horizontal) */}
        <rect x="24" y="64" width="96" height="36" rx="5" fill="#cbd5e1" stroke="#334155" strokeWidth="2" />
        <rect x="34" y="72" width="76" height="20" rx="3" fill={ya ? '#16a34a' : '#64748b'} opacity="0.35" />
        <text x="72" y="87" textAnchor="middle" fill="#0f172a" fontSize="12" fontWeight="800" fontFamily="monospace">CYL A</text>
        {/* Piston rod A */}
        <rect x="120" y="77" width={aExt ? 92 : 24} height="10" rx="2" fill="#e2e8f0" stroke="#334155" strokeWidth="1.5" />
        <rect x={aExt ? 208 : 140} y="68" width="12" height="28" rx="2" fill={ya ? '#22c55e' : '#475569'} stroke="#0f172a" strokeWidth="1.4" />
        {/* Reed switches a0/a1 */}
        <rect x="28" y="50" width="28" height="14" rx="4" fill={a0 ? '#16a34a' : '#1e293b'} />
        <text x="42" y="60" textAnchor="middle" fill="#fff" fontSize="9" fontWeight="800" fontFamily="monospace">a0</text>
        <rect x="88" y="50" width="28" height="14" rx="4" fill={a1 ? '#16a34a' : '#1e293b'} />
        <text x="102" y="60" textAnchor="middle" fill="#fff" fontSize="9" fontWeight="800" fontFamily="monospace">a1</text>

        {/* Cylinder B (Vertical) */}
        <rect x="262" y="18" width="38" height="72" rx="5" fill="#cbd5e1" stroke="#334155" strokeWidth="2" />
        <text x="281" y="58" textAnchor="middle" fill="#0f172a" fontSize="11" fontWeight="800" fontFamily="monospace">B</text>
        <rect x="276" y="90" width="10" height={bExt ? 62 : 18} rx="2" fill="#e2e8f0" stroke="#334155" strokeWidth="1.5" />
        <rect x="266" y={bExt ? 148 : 104} width="30" height="10" rx="2" fill={yb ? '#22c55e' : '#475569'} stroke="#0f172a" strokeWidth="1.4" />
        {/* Reed switches b0/b1 */}
        <rect x="306" y="22" width="28" height="15" rx="4" fill={b0 ? '#16a34a' : '#1e293b'} />
        <text x="320" y="33" textAnchor="middle" fill="#fff" fontSize="9" fontWeight="800" fontFamily="monospace">b0</text>
        <rect x="306" y="70" width="28" height="15" rx="4" fill={b1 ? '#16a34a' : '#1e293b'} />
        <text x="320" y="81" textAnchor="middle" fill="#fff" fontSize="9" fontWeight="800" fontFamily="monospace">b1</text>

        {/* Sequence HUD */}
        <g transform="translate(24, 126)">
          <rect width="196" height="42" rx="8" fill="#0f172a" stroke={fault ? '#ef4444' : '#334e6f'} strokeWidth="1.5" />
          <text x="12" y="17" fill="#94a3b8" fontSize="9" fontWeight="700" fontFamily="monospace">SFC STEP / SOLENOIDS</text>
          <text x="12" y="33" fill={fault ? '#f87171' : '#4ade80'} fontSize="11.5" fontWeight="800" fontFamily="monospace">
            {fault ? 'TIMEOUT FAULT!' : `STEP ${step}   YA:${ya ? 1 : 0}  YB:${yb ? 1 : 0}`}
          </text>
        </g>
      </svg>
      {!hideBoolPills && (
        <QuickInputPills
          names={Object.keys(simState?.inputImage || {}).slice(0, 4)}
          state={simState}
          pending={pendingInputs}
          onSetInput={onSetInput}
        />
      )}
    </div>
  );
};

/* ==================== 7. Parking Barrier Gate ==================== */
const ParkingGateScene: React.FC<TwinSceneProps> = ({ simState, pendingInputs, onSetInput, hideBoolPills }) => {
  const vars = simState?.vars || {};
  const gateOpen = Boolean(vars.gate_open ?? vars.gate_allow);
  const full = Boolean(vars.full_lamp);
  const free = vars.free_spaces ?? vars.free_spots ?? '—';
  const carIn = readBool(simState, pendingInputs, 'car_in') || readBool(simState, pendingInputs, 'car_enter');
  const carOut = readBool(simState, pendingInputs, 'car_out') || readBool(simState, pendingInputs, 'car_exit');

  return (
    <div className="lt-scene-wrap">
      <svg viewBox="0 0 380 185" className="lt-scene-svg" aria-label="停車場閘門與剩餘車位">
        <rect width="380" height="185" fill="#e2e8f0" />
        {/* Road surface */}
        <rect x="0" y="128" width="380" height="57" fill="#334155" />
        <line x1="0" y1="156" x2="380" y2="156" stroke="#facc15" strokeWidth="2.5" strokeDasharray="16 12" />
        {/* Induction loops */}
        <rect x="40" y="136" width="54" height="32" rx="4" fill="none" stroke={carIn ? '#22c55e' : '#64748b'} strokeWidth="2.5" />
        <text x="67" y="156" textAnchor="middle" fill={carIn ? '#4ade80' : '#cbd5e1'} fontSize="9.5" fontWeight="800" fontFamily="monospace">IN</text>
        <rect x="286" y="136" width="54" height="32" rx="4" fill="none" stroke={carOut ? '#22c55e' : '#64748b'} strokeWidth="2.5" />
        <text x="313" y="156" textAnchor="middle" fill={carOut ? '#4ade80' : '#cbd5e1'} fontSize="9.5" fontWeight="800" fontFamily="monospace">OUT</text>

        {/* Barrier housing */}
        <rect x="116" y="88" width="34" height="62" rx="5" fill="#f59e0b" stroke="#0f172a" strokeWidth="2" />
        <circle cx="133" cy="106" r="6" fill="#0f172a" />
        {/* Rotating striped boom arm */}
        <g transform={`translate(133, 106) rotate(${gateOpen ? -72 : 0})`} style={{ transition: 'transform 0.35s ease' }}>
          <rect x="0" y="-5" width="136" height="10" rx="3" fill="#ffffff" stroke="#0f172a" strokeWidth="1.5" />
          {[16, 48, 80, 112].map((sx) => (
            <rect key={sx} x={sx} y="-4" width="14" height="8" fill="#ef4444" />
          ))}
        </g>

        {/* Overhead LED vacancy display */}
        <rect x="190" y="16" width="170" height="58" rx="9" fill="#0f172a" stroke={full ? '#ef4444' : '#22c55e'} strokeWidth="2.2" />
        <text x="275" y="34" textAnchor="middle" fill="#94a3b8" fontSize="9.5" fontWeight="700" fontFamily="monospace">
          FREE SPACES 剩餘車位
        </text>
        <text x="275" y="61" textAnchor="middle" fill={full ? '#f87171' : '#4ade80'} fontSize="24" fontWeight="900" fontFamily="monospace">
          {full ? 'FULL' : `${free}`}
        </text>

        <g transform="translate(18, 22)">
          <rect width="128" height="28" rx="7" fill="#0f172a" />
          <circle cx="14" cy="14" r="5" fill={gateOpen ? '#22c55e' : '#ef4444'} />
          <text x="26" y="18" fill="#f8fafc" fontSize="11" fontWeight="800" fontFamily="monospace">
            {gateOpen ? 'GATE OPEN 開啟' : 'GATE CLOSED'}
          </text>
        </g>
      </svg>
      {!hideBoolPills && (
        <QuickInputPills
          names={Object.keys(simState?.inputImage || {}).slice(0, 4)}
          state={simState}
          pending={pendingInputs}
          onSetInput={onSetInput}
        />
      )}
    </div>
  );
};

/* ==================== 8. Automatic Sliding Door / Wash-Dry Station ==================== */
const AutoDoorScene: React.FC<TwinSceneProps> = ({ simState, pendingInputs, onSetInput, hideBoolPills }) => {
  const vars = simState?.vars || {};
  if ('water_valve' in vars || 'dryer_fan' in vars) {
    const handWash = readBool(simState, pendingInputs, 'hand_wash');
    const handDry = readBool(simState, pendingInputs, 'hand_dry');
    const maintStop = readBool(simState, pendingInputs, 'maint_stop');
    const waterOn = Boolean(vars.water_valve);
    const dryerOn = Boolean(vars.dryer_fan);

    return (
      <div className="lt-scene-wrap">
        <svg viewBox="0 0 380 185" className="lt-scene-svg" aria-label="感應式自動洗手烘手機">
          <rect width="380" height="185" fill="#e2e8f0" />
          <rect x="0" y="138" width="380" height="47" fill="#cbd5e1" />
          {/* Left: Sensor Faucet + Basin */}
          <rect x="44" y="124" width="124" height="34" rx="14" fill="#f8fafc" stroke="#475569" strokeWidth="2" />
          <path d="M106,124 L106,66 Q106,52 122,52 L134,52" fill="none" stroke="#64748b" strokeWidth="8" strokeLinecap="round" />
          <circle cx="134" cy="54" r="5" fill={handWash ? '#22c55e' : '#334155'} />
          {waterOn && (
            <g opacity="0.88">
              <rect x="129" y="58" width="10" height="68" rx="4" fill="#38bdf8" />
              <ellipse cx="134" cy="128" rx="18" ry="4" fill="#7dd3fc" />
            </g>
          )}
          <g transform="translate(44, 16)">
            <rect width="128" height="24" rx="6" fill="#0f172a" />
            <text x="64" y="16" textAnchor="middle" fill={waterOn ? '#38bdf8' : '#94a3b8'} fontSize="10" fontWeight="800" fontFamily="monospace">
              {waterOn ? '💧 WATER ON 出水' : 'WATER OFF'}
            </text>
          </g>

          {/* Right: Warm-air Hand Dryer */}
          <rect x="224" y="48" width="110" height="68" rx="12" fill="#f8fafc" stroke="#334155" strokeWidth="2.2" />
          <rect x="246" y="110" width="66" height="10" rx="3" fill="#334155" />
          <circle cx="279" cy="76" r="14" fill={dryerOn ? '#f97316' : '#475569'} />
          {dryerOn && (
            <g stroke="#fb923c" strokeWidth="3" strokeLinecap="round" opacity="0.9">
              <line x1="258" y1="124" x2="254" y2="156" />
              <line x1="279" y1="124" x2="279" y2="160" />
              <line x1="300" y1="124" x2="304" y2="156" />
            </g>
          )}
          <g transform="translate(216, 16)">
            <rect width="144" height="24" rx="6" fill="#0f172a" />
            <text x="72" y="16" textAnchor="middle" fill={dryerOn ? '#fb923c' : handDry ? '#fde047' : '#94a3b8'} fontSize="10" fontWeight="800" fontFamily="monospace">
              {dryerOn ? '🔥 DRYER ON 烘乾' : 'DRYER OFF'}
            </text>
          </g>

          {maintStop && (
            <g transform="translate(128, 152)">
              <rect width="124" height="24" rx="6" fill="#7f1d1d" stroke="#ef4444" strokeWidth="1.4" />
              <text x="62" y="16" textAnchor="middle" fill="#fecaca" fontSize="10" fontWeight="800" fontFamily="monospace">
                🔒 MAINT STOP 鎖定
              </text>
            </g>
          )}
        </svg>
        {!hideBoolPills && (
          <QuickInputPills
            names={Object.keys(simState?.inputImage || {}).slice(0, 4)}
            state={simState}
            pending={pendingInputs}
            onSetInput={onSetInput}
          />
        )}
      </div>
    );
  }

  const openLim = readBool(simState, pendingInputs, 'open_lim');
  const sensor = readBool(simState, pendingInputs, 'sensor');
  const lock = readBool(simState, pendingInputs, 'lock');
  const opening = Boolean(vars.open_motor);
  const closing = Boolean(vars.close_motor);
  const offset = openLim ? 58 : opening ? 38 : closing ? 14 : 0;

  return (
    <div className="lt-scene-wrap">
      <svg viewBox="0 0 380 185" className="lt-scene-svg" aria-label="自動感應門">
        <rect width="380" height="185" fill="#e2e8f0" />
        {/* Storefront wall */}
        <rect x="44" y="28" width="292" height="148" fill="#475569" stroke="#1e293b" strokeWidth="2" />
        {/* Interior dark glow */}
        <rect x="108" y="54" width="164" height="122" fill="#0f172a" />
        {/* Left & Right sliding glass panels */}
        <rect x={110 - offset} y="56" width="79" height="118" fill="rgba(56,189,248,0.42)" stroke="#e0f2fe" strokeWidth="2" style={{ transition: 'x 0.35s ease' }} />
        <rect x={191 + offset} y="56" width="79" height="118" fill="rgba(56,189,248,0.42)" stroke="#e0f2fe" strokeWidth="2" style={{ transition: 'x 0.35s ease' }} />
        {/* Overhead PIR sensor */}
        <rect x="160" y="34" width="60" height="14" rx="4" fill="#1e293b" stroke={sensor ? '#22c55e' : '#64748b'} strokeWidth="1.5" />
        <circle cx="190" cy="41" r="3.5" fill={sensor ? '#22c55e' : '#64748b'} />
        {sensor && (
          <path d="M168,48 L126,160 L254,160 L212,48 Z" fill="rgba(34,197,94,0.16)" />
        )}
        {/* Floor */}
        <rect x="0" y="172" width="380" height="13" fill="#334155" />
        {/* Badges */}
        <g transform="translate(14, 12)">
          <rect width="118" height="22" rx="6" fill="#0f172a" />
          <text x="59" y="15" textAnchor="middle" fill={opening ? '#4ade80' : closing ? '#facc15' : '#cbd5e1'} fontSize="10" fontWeight="800" fontFamily="monospace">
            {opening ? '◀▶ OPENING' : closing ? '▶◀ CLOSING' : openLim ? 'OPEN 保持開啟' : 'CLOSED 關閉'}
          </text>
        </g>
        {lock && (
          <g transform="translate(278, 12)">
            <rect width="88" height="22" rx="6" fill="#7f1d1d" stroke="#ef4444" strokeWidth="1.2" />
            <text x="44" y="15" textAnchor="middle" fill="#fecaca" fontSize="10" fontWeight="800" fontFamily="monospace">🔒 LOCKED</text>
          </g>
        )}
      </svg>
      {!hideBoolPills && (
        <QuickInputPills
          names={Object.keys(simState?.inputImage || {}).slice(0, 4)}
          state={simState}
          pending={pendingInputs}
          onSetInput={onSetInput}
        />
      )}
    </div>
  );
};

/* ==================== 9. 3-Floor Elevator ==================== */
const ElevatorScene: React.FC<TwinSceneProps> = ({ simState, pendingInputs, onSetInput, hideBoolPills }) => {
  const vars = simState?.vars || {};
  const floor = readBool(simState, pendingInputs, 'at3')
    ? 3
    : readBool(simState, pendingInputs, 'at2')
      ? 2
      : readBool(simState, pendingInputs, 'at1')
        ? 1
        : Number(vars.cur_floor) || 1;
  const up = Boolean(vars.up);
  const down = Boolean(vars.down);
  const doorOpen = Boolean(vars.door_open);
  const cabY = floor >= 3 ? 20 : floor === 2 ? 72 : 124;

  return (
    <div className="lt-scene-wrap">
      <svg viewBox="0 0 380 185" className="lt-scene-svg" aria-label="三層樓電梯">
        <rect width="380" height="185" fill="#e2e8f0" />
        {/* Hoistway shaft */}
        <rect x="112" y="12" width="110" height="162" rx="6" fill="#1e293b" stroke="#0f172a" strokeWidth="2.2" />
        {/* Floor dividers */}
        {[64, 116].map((fy) => (
          <line key={fy} x1="42" y1={fy} x2="262" y2={fy} stroke="#64748b" strokeWidth="1.5" strokeDasharray="5 4" />
        ))}
        {/* Cab */}
        <g transform={`translate(122, ${cabY})`} style={{ transition: 'transform 0.35s ease' }}>
          <rect width="90" height="44" rx="5" fill={doorOpen ? '#15803d' : '#475569'} stroke="#38bdf8" strokeWidth="2" />
          <rect x="8" y="6" width={doorOpen ? 16 : 36} height="34" fill="#0f172a" />
          <rect x={doorOpen ? 66 : 46} y="6" width={doorOpen ? 16 : 36} height="34" fill="#0f172a" />
          <text x="45" y="28" textAnchor="middle" fill="#f8fafc" fontSize="13" fontWeight="900" fontFamily="monospace">
            {floor}F
          </text>
        </g>

        {/* Floor call buttons */}
        {[
          { f: 3, y: 36, lamp: Boolean(vars.lamp3), call: readBool(simState, pendingInputs, 'call3') },
          { f: 2, y: 88, lamp: Boolean(vars.lamp2), call: readBool(simState, pendingInputs, 'call2') },
          { f: 1, y: 140, lamp: Boolean(vars.lamp1), call: readBool(simState, pendingInputs, 'call1') },
        ].map((fl) => (
          <g key={fl.f} transform={`translate(56, ${fl.y})`}>
            <circle r="15" fill={fl.lamp || fl.call ? '#f59e0b' : '#334155'} stroke="#0f172a" strokeWidth="1.8" />
            <text y="5" textAnchor="middle" fill="#fff" fontSize="11" fontWeight="800" fontFamily="monospace">{fl.f}F</text>
          </g>
        ))}

        {/* Direction HUD */}
        <g transform="translate(242, 26)">
          <rect width="118" height="72" rx="8" fill="#0f172a" stroke="#334e6f" strokeWidth="1.5" />
          <text x="59" y="20" textAnchor="middle" fill="#94a3b8" fontSize="9.5" fontWeight="700" fontFamily="monospace">ELEVATOR HUD</text>
          <text x="59" y="46" textAnchor="middle" fill={up || down ? '#4ade80' : '#38bdf8'} fontSize="18" fontWeight="900" fontFamily="monospace">
            {up ? '▲ UP' : down ? '▼ DN' : `${floor}F`}
          </text>
          <text x="59" y="64" textAnchor="middle" fill={doorOpen ? '#4ade80' : '#94a3b8'} fontSize="10" fontWeight="700" fontFamily="monospace">
            {doorOpen ? 'DOOR OPEN' : 'DOOR CLOSED'}
          </text>
        </g>
      </svg>
      {!hideBoolPills && (
        <QuickInputPills
          names={Object.keys(simState?.inputImage || {}).slice(0, 6)}
          state={simState}
          pending={pendingInputs}
          onSetInput={onSetInput}
        />
      )}
    </div>
  );
};

/* ==================== 10. Furnace / Temperature Control / Fire Interlock ==================== */
const FurnaceScene: React.FC<TwinSceneProps> = ({ ldIr, simState, schema, pendingInputs, onSetInput, hideBoolPills }) => {
  const vars = simState?.vars || {};
  if ('fire_latched' in vars || 'sprinkler' in vars) {
    const smokeDet = readBool(simState, pendingInputs, 'smoke_det');
    const tempHi = readBool(simState, pendingInputs, 'temp_hi');
    const fireLatched = Boolean(vars.fire_latched);
    const exhaustOn = Boolean(vars.exhaust_fan);
    const sprinklerOn = Boolean(vars.sprinkler);
    const alarmBell = Boolean(vars.alarm_bell);

    return (
      <div className="lt-scene-wrap">
        <svg viewBox="0 0 380 185" className="lt-scene-svg" aria-label="大樓火警排煙與灑水連動">
          <rect width="380" height="185" fill={fireLatched ? '#1f1620' : '#e2e8f0'} style={{ transition: 'fill 0.25s' }} />
          {/* Ceiling duct + Sprinkler head */}
          <rect x="26" y="18" width="212" height="16" rx="4" fill="#334155" stroke="#0f172a" strokeWidth="1.6" />
          <rect x="24" y="34" width="216" height="132" rx="8" fill={tempHi ? '#451a1a' : '#1e293b'} stroke="#475569" strokeWidth="2" />
          {/* Exhaust fan wheel on right wall of room */}
          <circle cx="204" cy="72" r="24" fill="#0f172a" stroke={exhaustOn ? '#38bdf8' : '#64748b'} strokeWidth="2.4" />
          <g className={exhaustOn ? 'lt-spin' : ''} style={{ transformOrigin: '204px 72px' }}>
            <line x1="204" y1="52" x2="204" y2="92" stroke={exhaustOn ? '#7dd3fc' : '#64748b'} strokeWidth="4" strokeLinecap="round" />
            <line x1="184" y1="72" x2="224" y2="72" stroke={exhaustOn ? '#7dd3fc' : '#64748b'} strokeWidth="4" strokeLinecap="round" />
          </g>
          {/* Smoke cloud */}
          {smokeDet && (
            <g fill="#94a3b8" opacity="0.65">
              <circle cx="88" cy="86" r="18" />
              <circle cx="110" cy="78" r="22" />
              <circle cx="132" cy="88" r="16" />
            </g>
          )}
          {/* Fire flame when temp_hi */}
          {tempHi && (
            <path d="M84,158 Q96,116 112,138 Q126,104 142,138 Q154,118 164,158 Z" fill="#f97316" opacity="0.92" />
          )}
          {/* Sprinkler spray */}
          <rect x="116" y="34" width="16" height="8" rx="2" fill={sprinklerOn ? '#38bdf8' : '#64748b'} />
          {sprinklerOn && (
            <g stroke="#38bdf8" strokeWidth="2.4" strokeDasharray="5 5" opacity="0.92">
              <line x1="124" y1="44" x2="88" y2="150" />
              <line x1="124" y1="44" x2="112" y2="156" />
              <line x1="124" y1="44" x2="136" y2="156" />
              <line x1="124" y1="44" x2="160" y2="150" />
            </g>
          )}
          {/* Right status panel */}
          <g transform="translate(254, 24)">
            <rect width="112" height="142" rx="8" fill="#0f172a" stroke={fireLatched ? '#ef4444' : '#334e6f'} strokeWidth="1.8" />
            <text x="56" y="22" textAnchor="middle" fill={fireLatched ? '#f87171' : '#94a3b8'} fontSize="10.5" fontWeight="800" fontFamily="monospace">
              {fireLatched ? '🔥 FIRE ALARM' : '● NORMAL'}
            </text>
            <text x="12" y="52" fill={exhaustOn ? '#38bdf8' : '#64748b'} fontSize="10" fontWeight="700" fontFamily="monospace">
              {exhaustOn ? '● 排煙風機 ON' : '○ 排煙風機 OFF'}
            </text>
            <text x="12" y="78" fill={sprinklerOn ? '#38bdf8' : '#64748b'} fontSize="10" fontWeight="700" fontFamily="monospace">
              {sprinklerOn ? '● 自動灑水 ON' : '○ 自動灑水 OFF'}
            </text>
            <text x="12" y="104" fill={alarmBell ? '#f87171' : fireLatched ? '#facc15' : '#64748b'} fontSize="10" fontWeight="700" fontFamily="monospace">
              {alarmBell ? '🔔 警鈴鳴響中' : fireLatched ? '🔕 已消音靜音' : '○ 警鈴待機'}
            </text>
          </g>
        </svg>
        {!hideBoolPills && (
          <QuickInputPills
            names={Object.keys(simState?.inputImage || {}).slice(0, 4)}
            state={simState}
            pending={pendingInputs}
            onSetInput={onSetInput}
          />
        )}
      </div>
    );
  }

  const tempVar = schema.find((v) => v.section === 'input' && /temp/i.test(v.name));
  const rawTemp = tempVar ? readNum(simState, pendingInputs, tempVar.name, 25) : 25;
  const sp = readNum(simState, pendingInputs, 'sp', 80);
  const maxTemp = tempVar ? Math.max(detectNumericMax(ldIr, tempVar.name, rawTemp, 120), sp + 20) : 120;
  const pct = Math.max(0, Math.min(100, (rawTemp / maxTemp) * 100));
  const spPct = Math.max(0, Math.min(100, (sp / maxTemp) * 100));
  const heater = Boolean(vars.heater);
  const overTemp = Boolean(vars.over_temp);
  const ready = Boolean(vars.ready);

  return (
    <div className="lt-scene-wrap">
      <svg viewBox="0 0 380 185" className="lt-scene-svg" aria-label="加熱爐溫控">
        <rect width="380" height="185" fill="#f1f5f9" />
        {/* Furnace body */}
        <rect x="44" y="24" width="174" height="136" rx="12" fill="#334155" stroke="#0f172a" strokeWidth="2.2" />
        {/* Viewing window */}
        <rect x="68" y="48" width="126" height="82" rx="8" fill={overTemp ? '#991b1b' : heater ? '#c2410c' : '#1e293b'} stroke="#94a3b8" strokeWidth="2" />
        {heater && (
          <g fill="#facc15" opacity="0.9">
            <path d="M96,124 Q102,94 112,110 Q120,82 132,108 Q142,88 152,110 Q162,92 168,124 Z" />
          </g>
        )}
        <text x="131" y="148" textAnchor="middle" fill="#e2e8f0" fontSize="10" fontWeight="800" fontFamily="monospace">
          {heater ? 'HEATER ON 加熱中' : 'HEATER OFF'}
        </text>

        {/* Thermometer gauge bar */}
        <rect x="242" y="24" width="26" height="134" rx="13" fill="#1e293b" stroke="#0f172a" strokeWidth="2" />
        <rect
          x="246"
          y={154 - (pct / 100) * 124}
          width="18"
          height={(pct / 100) * 124}
          rx="9"
          fill={overTemp ? '#ef4444' : heater ? '#f97316' : '#38bdf8'}
        />
        {/* SP marker line */}
        <line x1="234" y1={154 - (spPct / 100) * 124} x2="276" y2={154 - (spPct / 100) * 124} stroke="#4ade80" strokeWidth="2.5" />

        {/* Readout HUD */}
        <g transform="translate(284, 28)">
          <rect width="84" height="114" rx="8" fill="#0f172a" stroke={overTemp ? '#ef4444' : '#334e6f'} strokeWidth="1.5" />
          <text x="42" y="20" textAnchor="middle" fill="#94a3b8" fontSize="9" fontWeight="700" fontFamily="monospace">TEMP</text>
          <text x="42" y="42" textAnchor="middle" fill={overTemp ? '#f87171' : '#fb923c'} fontSize="18" fontWeight="900" fontFamily="monospace">
            {Math.round(rawTemp)}
          </text>
          <text x="42" y="64" textAnchor="middle" fill="#94a3b8" fontSize="9" fontWeight="700" fontFamily="monospace">SP {Math.round(sp)}</text>
          <text x="42" y="96" textAnchor="middle" fill={overTemp ? '#f87171' : ready ? '#4ade80' : '#cbd5e1'} fontSize="10" fontWeight="800" fontFamily="monospace">
            {overTemp ? 'OVER!' : ready ? 'READY' : 'WAIT'}
          </text>
        </g>
      </svg>
      {tempVar && (
        <div className="lt-tank-slider">
          <span className="mono">{tempVar.name}</span>
          <input
            type="range"
            min={0}
            max={maxTemp}
            step={1}
            value={Math.max(0, Math.min(maxTemp, Math.round(rawTemp)))}
            onChange={(e) => onSetInput(tempVar.name, Number(e.target.value))}
          />
          <span className="mono">{Math.round(rawTemp)} / SP {Math.round(sp)}</span>
        </div>
      )}
      {!hideBoolPills && (
        <QuickInputPills
          names={schema.filter((v) => v.section === 'input' && v.type === 'BOOL').map((v) => v.name).slice(0, 4)}
          state={simState}
          pending={pendingInputs}
          onSetInput={onSetInput}
        />
      )}
    </div>
  );
};

/* ==================== 11. Car Wash Gantry ==================== */
const CarWashScene: React.FC<TwinSceneProps> = ({ simState, pendingInputs, onSetInput, hideBoolPills }) => {
  const vars = simState?.vars || {};
  const water = Boolean(vars.water);
  const soap = Boolean(vars.soap);
  const brush = Boolean(vars.brush);
  const dryer = Boolean(vars.dryer);
  const carPresent = readBool(simState, pendingInputs, 'car_present');
  const abort = Boolean(vars.abort_lamp);
  const stage = vars.stage ?? 0;

  return (
    <div className="lt-scene-wrap">
      <svg viewBox="0 0 380 185" className="lt-scene-svg" aria-label="自動洗車機">
        <rect width="380" height="185" fill="#e0f2fe" />
        <rect x="0" y="150" width="380" height="35" fill="#334155" />
        {/* Gantry arch */}
        <path d="M90,150 L90,46 L290,46 L290,150" fill="none" stroke="#1e293b" strokeWidth="14" strokeLinejoin="round" />
        {/* Active spray / foam / brush / air */}
        {water && (
          <g stroke="#38bdf8" strokeWidth="2.5" strokeDasharray="6 6">
            {[130, 155, 180, 205, 230, 250].map((wx) => (
              <line key={wx} x1={wx} y1="42" x2={wx} y2="112" />
            ))}
          </g>
        )}
        {soap && (
          <g fill="#ffffff" opacity="0.88">
            {[125, 148, 175, 200, 224, 248].map((fx, i) => (
              <circle key={fx} cx={fx} cy={92 + (i % 2) * 14} r="10" />
            ))}
          </g>
        )}
        {brush && (
          <g>
            <rect x="114" y="64" width="22" height="72" rx="11" fill="#ec4899" />
            <rect x="244" y="64" width="22" height="72" rx="11" fill="#ec4899" />
          </g>
        )}
        {dryer && (
          <g stroke="#f59e0b" strokeWidth="3">
            <line x1="145" y1="44" x2="145" y2="86" />
            <line x1="190" y1="44" x2="190" y2="86" />
            <line x1="235" y1="44" x2="235" y2="86" />
          </g>
        )}
        {/* Car silhouette */}
        {carPresent && (
          <g transform="translate(132, 96)">
            <path d="M10,36 L22,12 L94,12 L106,36 L116,40 L116,52 L0,52 L0,40 Z" fill="#2563eb" stroke="#0f172a" strokeWidth="2" />
            <circle cx="24" cy="52" r="10" fill="#0f172a" />
            <circle cx="92" cy="52" r="10" fill="#0f172a" />
          </g>
        )}
        <g transform="translate(14, 10)">
          <rect width="128" height="22" rx="6" fill="#0f172a" />
          <text x="64" y="15" textAnchor="middle" fill={abort ? '#f87171' : '#4ade80'} fontSize="10" fontWeight="800" fontFamily="monospace">
            {abort ? 'ABORT 中止' : `STAGE ${stage}`}
          </text>
        </g>
        <g transform="translate(244, 10)">
          <rect width="122" height="22" rx="6" fill="#0f172a" />
          <text x="61" y="15" textAnchor="middle" fill="#e2e8f0" fontSize="9.5" fontWeight="700" fontFamily="monospace">
            {water ? 'WATER' : soap ? 'SOAP' : brush ? 'BRUSH' : dryer ? 'DRYER' : 'STANDBY'}
          </text>
        </g>
      </svg>
      {!hideBoolPills && (
        <QuickInputPills
          names={Object.keys(simState?.inputImage || {}).slice(0, 4)}
          state={simState}
          pending={pendingInputs}
          onSetInput={onSetInput}
        />
      )}
    </div>
  );
};

/* ==================== Fallback: Generic I/O Lamp Panel ==================== */
const GenericTwinScene: React.FC<TwinSceneProps> = ({ simState, schema, pendingInputs, onSetInput, hideBoolPills }) => {
  const outputs = schema.filter((v) => v.section === 'output').slice(0, 6);
  const inputs = schema.filter((v) => v.section === 'input' && v.type === 'BOOL').slice(0, 6).map((v) => v.name);
  return (
    <div className="lt-scene-wrap lt-generic-bg">
      <div className="lt-gen-grid">
        {outputs.map((o) => {
          const v = simState?.outputImage[o.name];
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
      {!hideBoolPills && (
        <QuickInputPills names={inputs} state={simState} pending={pendingInputs} onSetInput={onSetInput} />
      )}
    </div>
  );
};

export const TwinScene: React.FC<TwinSceneProps> = (props) => {
  const w = props.exercise?.widget || 'motor_panel';
  switch (w) {
    case 'water_tank':
      return <TankTwinScene {...props} />;
    case 'traffic_light':
      return <TrafficLightScene {...props} />;
    case 'stack_light':
      return <StackLightScene {...props} />;
    case 'conveyor':
      return <ConveyorScene {...props} />;
    case 'pneumatic':
      return <PneumaticScene {...props} />;
    case 'parking_gate':
      return <ParkingGateScene {...props} />;
    case 'auto_door':
      return <AutoDoorScene {...props} />;
    case 'elevator':
      return <ElevatorScene {...props} />;
    case 'furnace':
      return <FurnaceScene {...props} />;
    case 'car_wash':
      return <CarWashScene {...props} />;
    case 'stairs_light':
      return <StairsLightScene {...props} />;
    case 'vending':
      return <VendingScene {...props} />;
    case 'crossing':
      return <CrossingScene {...props} />;
    case 'motor_panel':
      return <MotorTwinScene {...props} />;
    default:
      return <GenericTwinScene {...props} />;
  }
};
