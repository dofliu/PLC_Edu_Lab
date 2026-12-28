import React, { useId } from 'react';
import type { SimState } from '../types/plc';
import type { ConveyorPlant, ElevatorPlant, PneumaticPlant, TankPlant } from '../sim/plantSim';

const Drum3D: React.FC<{ cx: number; cy: number; metal: boolean }> = ({ cx, cy, metal }) => {
  const top = metal ? '#fde047' : '#cbd5e1';
  const sideL = metal ? '#eab308' : '#94a3b8';
  const sideR = metal ? '#ca8a04' : '#64748b';
  const stroke = metal ? '#854d0e' : '#334155';
  return (
    <g transform={`translate(${cx}, ${cy})`}>
      {/* Drop shadow */}
      <ellipse cx="3" cy="24" rx="18" ry="8" fill="rgba(15,23,42,0.28)" />
      {/* Cylinder body */}
      <path d="M-16,0 L-16,22 A16,7.5 0 0,0 16,22 L16,0 Z" fill={sideL} stroke={stroke} strokeWidth="1.2" />
      <path d="M0,7.5 L0,29.5 A16,7.5 0 0,0 16,22 L16,0 Z" fill={sideR} opacity="0.55" />
      {/* Specular highlight band */}
      <rect x="-11" y="5" width="4.5" height="17" rx="2" fill="#ffffff" opacity={metal ? 0.36 : 0.25} />
      {/* Top ellipse */}
      <ellipse cx="0" cy="0" rx="16" ry="7.5" fill={top} stroke={stroke} strokeWidth="1.2" />
      {/* Subtle metallic badge */}
      {metal ? (
        <ellipse cx="0" cy="0" rx="7" ry="3.2" fill="none" stroke="#a16207" strokeWidth="1" strokeDasharray="3 2" />
      ) : (
        <circle cx="0" cy="0" r="2.2" fill="#475569" opacity="0.55" />
      )}
    </g>
  );
};

/* ==================== 1. BM-06 Isometric L-Shaped Conveyor Sorter ==================== */
export const ConveyorSortIsoStage: React.FC<{ plant: ConveyorPlant; simState: SimState | null }> = ({ plant, simState }) => {
  const uid = useId().replace(/[^A-Za-z0-9]/g, '');
  const vars = simState?.vars || {};
  const conveyorOn = Boolean(vars.conveyor);
  const pusherOn = Boolean(vars.pusher);
  const peEntry = Boolean(simState?.inputImage?.pe_entry);
  const metalSen = Boolean(simState?.inputImage?.metal);
  const peDivert = Boolean(simState?.inputImage?.pe_divert);
  const pushExt = plant.pusherPos; // 0..1

  // Map Conveyor 1 pos (0..100) along isometric upper-right -> lower-left axis
  const mapC1 = (pos: number) => ({
    x: 420 - (pos / 100) * 195,
    y: 42 + (pos / 100) * 112,
  });
  // Map Conveyor 2 sidePos (0..100) from junction upper-left along blue belt
  const mapC2 = (sp: number) => ({
    x: 242 - (sp / 100) * 155,
    y: 120 - (sp / 100) * 86,
  });

  // Sort painter order: back items first so front drums cleanly overlap
  const c1Items = plant.items.filter((i) => !i.diverted).sort((a, b) => a.pos - b.pos);
  const c2Items = plant.items.filter((i) => i.diverted).sort((a, b) => b.sidePos - a.sidePos);

  const rodLen = 10 + pushExt * 44;
  const rx = -0.86 * rodLen; // piston pushes toward upper-left onto blue Conveyor 2
  const ry = -0.50 * rodLen;

  return (
    <svg viewBox="0 0 520 265" className="sc-iso-svg" aria-label="L型輸送帶金屬件分揀 2.5D 動畫">
      <defs>
        <linearGradient id={`bg_${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#93c5fd" />
          <stop offset="55%" stopColor="#60a5fa" />
          <stop offset="100%" stopColor="#1e40af" />
        </linearGradient>
        <linearGradient id={`c2_${uid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#1d4ed8" />
          <stop offset="100%" stopColor="#2563eb" />
        </linearGradient>
        <linearGradient id={`c1_${uid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#e2e8f0" />
          <stop offset="100%" stopColor="#94a3b8" />
        </linearGradient>
      </defs>
      <rect width="520" height="265" fill={`url(#bg_${uid})`} />

      {/* Subtle studio floor reflection */}
      <ellipse cx="260" cy="238" rx="220" ry="22" fill="rgba(15,23,42,0.18)" />

      {/* === Conveyor 2 (Blue side-discharge belt, rear) === */}
      <g>
        {/* Side skirt */}
        <polygon points="74,78 242,174 242,196 74,98" fill="#64748b" stroke="#1e293b" strokeWidth="1.2" />
        <polygon points="74,78 122,48 286,144 242,174" fill="#cbd5e1" stroke="#1e293b" strokeWidth="1.2" />
        {/* Blue belt surface */}
        <polygon points="82,76 120,54 272,142 238,164" fill={`url(#c2_${uid})`} stroke="#0f172a" strokeWidth="1" />
        {/* Moving belt chevron ribs */}
        {[0, 20, 40, 60, 80].map((off) => {
          const p = (off + plant.sideOffset) % 100;
          const pt = mapC2(p);
          return (
            <line
              key={off}
              x1={pt.x - 16}
              y1={pt.y + 10}
              x2={pt.x + 14}
              y2={pt.y - 10}
              stroke="#93c5fd"
              strokeWidth="2.2"
              opacity={conveyorOn ? 0.72 : 0.25}
            />
          );
        })}
      </g>

      {/* === Conveyor 1 (Main silver belt, front-right -> front-left) === */}
      <g>
        {/* Lower chassis side */}
        <polygon points="200,192 454,48 454,74 200,218" fill="#475569" stroke="#0f172a" strokeWidth="1.3" />
        <polygon points="168,172 200,192 200,218 168,198" fill="#1e293b" stroke="#0f172a" strokeWidth="1.2" />
        {/* Top rails */}
        <polygon points="168,172 422,28 454,48 200,192" fill="#1e293b" stroke="#0f172a" strokeWidth="1.2" />
        <polygon points="178,168 424,30 448,46 202,184" fill={`url(#c1_${uid})`} stroke="#475569" strokeWidth="1" />
        {/* Moving belt ribs on C1 */}
        {[0, 16, 32, 48, 64, 80].map((off) => {
          const p = (off + plant.beltOffset) % 100;
          const pt = mapC1(p);
          return (
            <line
              key={off}
              x1={pt.x - 14}
              y1={pt.y - 8}
              x2={pt.x + 12}
              y2={pt.y + 10}
              stroke={conveyorOn ? '#334155' : '#64748b'}
              strokeWidth="2"
              opacity={conveyorOn ? 0.55 : 0.22}
            />
          );
        })}
      </g>

      {/* Drums on Conveyor 2 (diverted metal parts!) */}
      {c2Items.map((it) => {
        const pt = mapC2(it.sidePos);
        return <Drum3D key={it.id} cx={pt.x} cy={pt.y - 16} metal={it.metal} />;
      })}

      {/* Sensor 1 (Inductive Entry + Metal detector, upper right) */}
      <g transform="translate(362, 62)">
        <rect x="-6" y="-22" width="12" height="24" rx="2" fill="#334155" stroke="#0f172a" strokeWidth="1.2" />
        <line
          x1="0"
          y1="2"
          x2="-16"
          y2="24"
          stroke={peEntry ? (metalSen ? '#facc15' : '#22c55e') : '#ef4444'}
          strokeWidth={peEntry ? 3.2 : 1.6}
          strokeDasharray={peEntry ? 'none' : '4 3'}
        />
        <circle cx="0" cy="-14" r="3.5" fill={peEntry ? (metalSen ? '#facc15' : '#22c55e') : '#475569'} />
      </g>

      {/* Drums on Conveyor 1 */}
      {c1Items.map((it) => {
        const pt = mapC1(it.pos);
        return <Drum3D key={it.id} cx={pt.x} cy={pt.y - 18} metal={it.metal} />;
      })}

      {/* Sensor 2 (Optical Divert Trigger — glows bright RED when blocked!) */}
      <g transform="translate(226, 178)">
        <path d="M-28,16 L0,0 L8,14 L-20,30 Z" fill={peDivert ? '#ef4444' : '#475569'} stroke="#0f172a" strokeWidth="1.4" />
        <path d="M-28,16 Q-36,28 -30,44" fill="none" stroke="#0f172a" strokeWidth="3.2" strokeLinecap="round" />
        <line
          x1="4"
          y1="6"
          x2="26"
          y2="-24"
          stroke={peDivert ? '#ef4444' : '#94a3b8'}
          strokeWidth={peDivert ? 3.6 : 1.4}
          strokeDasharray={peDivert ? 'none' : '3 3'}
        />
        {peDivert && <circle cx="4" cy="6" r="10" fill="#ef4444" opacity="0.35" />}
      </g>

      {/* Pneumatic Diverter Cylinder (Foreground Right) */}
      <g transform="translate(314, 152)">
        {/* Blue pneumatic air hose */}
        <path d="M12,32 Q24,52 68,60" fill="none" stroke="#0ea5e9" strokeWidth="3.2" />
        {/* Extending stainless steel rod + black pusher plate */}
        <line x1="0" y1="0" x2={rx} y2={ry} stroke="#e2e8f0" strokeWidth="11" strokeLinecap="round" />
        <line x1="0" y1="0" x2={rx} y2={ry} stroke="#475569" strokeWidth="11" strokeLinecap="round" strokeDasharray="0 10" opacity="0.18" />
        <g transform={`translate(${rx - 12}, ${ry - 14}) rotate(-28)`}>
          <rect x="0" y="0" width="12" height="32" rx="3" fill={pusherOn ? '#22c55e' : '#0f172a'} stroke="#475569" strokeWidth="1.6" />
        </g>
        {/* Cylinder aluminum housing */}
        <g transform="rotate(30)">
          <rect x="0" y="-14" width="66" height="28" rx="5" fill="#475569" stroke="#0f172a" strokeWidth="1.8" />
          <rect x="64" y="-17" width="16" height="34" rx="5" fill="#1e293b" stroke="#0f172a" strokeWidth="1.5" />
          {/* Sensor 3 (Extended reed) */}
          <rect x="8" y="-19" width="16" height="9" rx="2" fill={pushExt > 0.7 ? '#22c55e' : '#1e293b'} stroke="#f8fafc" strokeWidth="0.9" />
          {/* Sensor 1 (Retracted reed) */}
          <rect x="44" y="-19" width="16" height="9" rx="2" fill={pushExt < 0.15 ? '#ef4444' : '#1e293b'} stroke="#f8fafc" strokeWidth="0.9" />
        </g>
      </g>

      {/* === Callout Labels (inspired by Gm Electricals diagram) === */}
      <g fontFamily="ui-sans-serif, system-ui, sans-serif" fontWeight="800" fontSize="12">
        <path d="M270,22 L292,22 L318,52" fill="none" stroke="#0f172a" strokeWidth="1.6" />
        <text x="196" y="26" fill="#7c2d12">Conveyor 1</text>

        <path d="M108,116 L130,116 L146,102" fill="none" stroke="#0f172a" strokeWidth="1.6" />
        <text x="26" y="120" fill="#7c2d12">Conveyor 2</text>

        <path d="M106,204 L182,204 L196,194" fill="none" stroke="#0f172a" strokeWidth="1.6" />
        <text x="22" y="208" fill="#7f1d1d">pe_divert {peDivert ? '●' : ''}</text>

        <path d="M402,110 L380,110 L364,86" fill="none" stroke="#0f172a" strokeWidth="1.6" />
        <text x="406" y="106" fill="#0f172a">pe_entry</text>
        <text x="406" y="122" fill={metalSen ? '#fef08a' : '#e2e8f0'} fontSize="11">
          {metalSen ? 'METAL 金屬!' : peEntry ? 'PLAIN 一般' : '待機'}
        </text>

        <text x="384" y="216" fill="#0f172a">Pneumatic Pusher</text>
        <text x="384" y="232" fill="#f8fafc" fontSize="10.5">
          金屬:{String(vars.metal_count ?? 0)}  一般:{String(vars.plain_count ?? 0)}
        </text>
      </g>

      {/* Top-left crisp counters HUD */}
      <g transform="translate(14, 14)">
        <rect width="150" height="32" rx="7" fill="rgba(15,23,42,0.88)" stroke={vars.overflow ? '#ef4444' : '#38bdf8'} strokeWidth="1.4" />
        <text x="12" y="20" fill={vars.overflow ? '#f87171' : '#4ade80'} fontSize="11" fontWeight="800" fontFamily="monospace">
          {vars.overflow ? 'OVERFLOW 溢出!' : conveyorOn ? '● RUN 閉迴路分揀中' : '■ STOP 待機'}
        </text>
      </g>
    </svg>
  );
};

/* ==================== 2. BM-16 Isometric Dual Pneumatic Cylinders ==================== */
export const PneumaticSeqIsoStage: React.FC<{ plant: PneumaticPlant; simState: SimState | null }> = ({ plant, simState }) => {
  const uid = useId().replace(/[^A-Za-z0-9]/g, '');
  const vars = simState?.vars || {};
  const ya = Boolean(vars.ya);
  const yb = Boolean(vars.yb);
  const a0 = plant.aPos <= 0.04;
  const a1 = plant.aPos >= 0.96;
  const b0 = plant.bPos <= 0.04;
  const b1 = plant.bPos >= 0.96;
  const fault = Boolean(vars.fault);
  const step = Number(vars.seq_step ?? 0);

  const aStroke = plant.aPos * 104;
  const bStroke = plant.bPos * 76;

  return (
    <svg viewBox="0 0 520 265" className="sc-iso-svg" aria-label="雙氣壓缸 A+ B+ B- A- 2.5D 閉迴路動畫">
      <defs>
        <linearGradient id={`pbg_${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#1e293b" />
          <stop offset="100%" stopColor="#0f172a" />
        </linearGradient>
        <linearGradient id={`alu_${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f1f5f9" />
          <stop offset="50%" stopColor="#94a3b8" />
          <stop offset="100%" stopColor="#475569" />
        </linearGradient>
      </defs>
      <rect width="520" height="265" fill={`url(#pbg_${uid})`} />
      {/* Isometric optical breadboard baseplate */}
      <polygon points="36,192 270,122 486,184 252,254" fill="#334155" stroke="#64748b" strokeWidth="1.5" />
      <polygon points="36,192 252,254 252,262 36,200" fill="#1e293b" />
      <polygon points="252,254 486,184 486,192 252,262" fill="#0f172a" />

      {/* Blue pneumatic hoses */}
      <path d="M98,136 Q66,186 140,214" fill="none" stroke={ya ? '#38bdf8' : '#0369a1'} strokeWidth={ya ? 4 : 2.5} />
      <path d="M358,58 Q420,94 388,184" fill="none" stroke={yb ? '#38bdf8' : '#0369a1'} strokeWidth={yb ? 4 : 2.5} />

      {/* Workpiece target station */}
      <g transform="translate(274, 150)">
        <ellipse cx="0" cy="22" rx="34" ry="14" fill="#1e293b" stroke="#475569" strokeWidth="1.5" />
        <rect x="-18" y="2" width="36" height="18" rx="4" fill={a1 && b1 ? '#22c55e' : '#eab308'} stroke="#713f12" strokeWidth="1.5" />
        <ellipse cx="0" cy="2" rx="18" ry="7" fill={a1 && b1 ? '#86efac' : '#fde047'} stroke="#713f12" strokeWidth="1.3" />
      </g>

      {/* === Cylinder A (Horizontal anodized aluminum) === */}
      <g transform="translate(36, 94)">
        <rect x="0" y="0" width="128" height="44" rx="6" fill={`url(#alu_${uid})`} stroke="#0f172a" strokeWidth="2" />
        <rect x="-6" y="-4" width="16" height="52" rx="4" fill="#1e293b" />
        <rect x="118" y="-4" width="14" height="52" rx="4" fill="#1e293b" />
        {/* Pressure glow */}
        {ya && <rect x="12" y="10" width="102" height="24" rx="3" fill="#22c55e" opacity="0.28" />}
        <text x="64" y="27" textAnchor="middle" fill="#0f172a" fontSize="14" fontWeight="900" fontFamily="monospace">CYL A</text>
        {/* Piston rod + clamp jaw */}
        <rect x="132" y="16" width={16 + aStroke} height="12" rx="3" fill="#e2e8f0" stroke="#334155" strokeWidth="1.5" />
        <rect x={144 + aStroke} y="2" width="16" height="40" rx="4" fill={ya ? '#22c55e' : '#475569'} stroke="#0f172a" strokeWidth="1.6" />
        {/* Reed switches */}
        <rect x="14" y="-18" width="32" height="16" rx="4" fill={a0 ? '#16a34a' : '#1e293b'} stroke="#94a3b8" strokeWidth="1" />
        <text x="30" y="-6" textAnchor="middle" fill="#fff" fontSize="10" fontWeight="800" fontFamily="monospace">a0</text>
        <rect x="82" y="-18" width="32" height="16" rx="4" fill={a1 ? '#16a34a' : '#1e293b'} stroke="#94a3b8" strokeWidth="1" />
        <text x="98" y="-6" textAnchor="middle" fill="#fff" fontSize="10" fontWeight="800" fontFamily="monospace">a1</text>
        {/* Solenoid coil indicator */}
        <rect x="40" y="48" width="48" height="20" rx="4" fill={ya ? '#16a34a' : '#334155'} stroke="#0f172a" strokeWidth="1.2" />
        <text x="64" y="62" textAnchor="middle" fill="#fff" fontSize="10" fontWeight="800" fontFamily="monospace">YA {ya ? 'ON' : 'OFF'}</text>
      </g>

      {/* === Cylinder B (Vertical mounted on gantry) === */}
      <g transform="translate(310, 14)">
        <rect x="0" y="0" width="48" height="94" rx="6" fill={`url(#alu_${uid})`} stroke="#0f172a" strokeWidth="2" />
        <rect x="-4" y="-4" width="56" height="14" rx="4" fill="#1e293b" />
        <rect x="-4" y="84" width="56" height="14" rx="4" fill="#1e293b" />
        {yb && <rect x="10" y="12" width="28" height="70" rx="3" fill="#22c55e" opacity="0.28" />}
        <text x="24" y="54" textAnchor="middle" fill="#0f172a" fontSize="15" fontWeight="900" fontFamily="monospace">B</text>
        {/* Piston rod B */}
        <rect x="18" y="98" width="12" height={12 + bStroke} rx="3" fill="#e2e8f0" stroke="#334155" strokeWidth="1.5" />
        <rect x="2" y={106 + bStroke} width="44" height="14" rx="4" fill={yb ? '#22c55e' : '#475569'} stroke="#0f172a" strokeWidth="1.6" />
        {/* Reed switches b0 / b1 */}
        <rect x="56" y="12" width="32" height="16" rx="4" fill={b0 ? '#16a34a' : '#1e293b'} stroke="#94a3b8" strokeWidth="1" />
        <text x="72" y="24" textAnchor="middle" fill="#fff" fontSize="10" fontWeight="800" fontFamily="monospace">b0</text>
        <rect x="56" y="64" width="32" height="16" rx="4" fill={b1 ? '#16a34a' : '#1e293b'} stroke="#94a3b8" strokeWidth="1" />
        <text x="72" y="76" textAnchor="middle" fill="#fff" fontSize="10" fontWeight="800" fontFamily="monospace">b1</text>
        <rect x="-54" y="36" width="48" height="20" rx="4" fill={yb ? '#16a34a' : '#334155'} stroke="#0f172a" strokeWidth="1.2" />
        <text x="-30" y="50" textAnchor="middle" fill="#fff" fontSize="10" fontWeight="800" fontFamily="monospace">YB {yb ? 'ON' : 'OFF'}</text>
      </g>

      {/* Sequence progress strip */}
      <g transform="translate(18, 16)">
        <rect width="194" height="44" rx="8" fill="rgba(15,23,42,0.9)" stroke={fault ? '#ef4444' : '#38bdf8'} strokeWidth="1.5" />
        <text x="12" y="18" fill="#94a3b8" fontSize="9.5" fontWeight="700" fontFamily="monospace">A+ → B+ → B- → A-  (CYCLE {plant.cyclesCompleted})</text>
        <text x="12" y="35" fill={fault ? '#f87171' : '#4ade80'} fontSize="12.5" fontWeight="900" fontFamily="monospace">
          {fault ? 'TIMEOUT FAULT 逾時!' : step === 0 ? 'IDLE 待命' : step === 1 ? 'STEP 1: A+ 伸出' : step === 2 ? 'STEP 2: B+ 壓下' : step === 3 ? 'STEP 3: B- 退回' : 'STEP 4: A- 復歸'}
        </text>
      </g>
    </svg>
  );
};

/* ==================== 3. BM-05 Isometric Water Tower ==================== */
export const WaterTankIsoStage: React.FC<{ plant: TankPlant; simState: SimState | null }> = ({ plant, simState }) => {
  const uid = useId().replace(/[^A-Za-z0-9]/g, '');
  const vars = simState?.vars || {};
  const level = Math.max(0, Math.min(1000, plant.level));
  const pct = level / 10;
  const pump = Boolean(vars.pump);
  const hi = Boolean(vars.alarm_high);
  const lo = Boolean(vars.alarm_low);
  const fault = Boolean(vars.sensor_fault);

  const h = (pct / 100) * 126;
  const topY = 178 - h;
  const waveAmp = pump ? 3.5 : 1.5;
  const w1 = Math.sin(plant.wavePhase) * waveAmp;
  const w2 = Math.cos(plant.wavePhase) * waveAmp;

  return (
    <svg viewBox="0 0 520 265" className="sc-iso-svg" aria-label="水塔液位回差控制 2.5D 閉迴路動畫">
      <defs>
        <linearGradient id={`wbg_${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#e0f2fe" />
          <stop offset="100%" stopColor="#bae6fd" />
        </linearGradient>
        <linearGradient id={`wat_${uid}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#0284c7" />
          <stop offset="50%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#0369a1" />
        </linearGradient>
        <clipPath id={`wcl_${uid}`}>
          <rect x="172" y="48" width="136" height="132" rx="12" />
        </clipPath>
      </defs>
      <rect width="520" height="265" fill={`url(#wbg_${uid})`} />
      <rect x="0" y="218" width="520" height="47" fill="#475569" />

      {/* Support frame legs */}
      <rect x="180" y="178" width="12" height="44" fill="#334155" />
      <rect x="288" y="178" width="12" height="44" fill="#334155" />

      {/* Riser pipe from pump to top inlet */}
      <path d="M98,196 L98,32 L240,32 L240,52" fill="none" stroke={pump ? '#0284c7' : '#64748b'} strokeWidth="10" strokeLinejoin="round" />
      {pump && <path d="M98,196 L98,32 L240,32 L240,52" fill="none" stroke="#7dd3fc" strokeWidth="4" strokeDasharray="10 10" />}

      {/* Centrifugal pump unit */}
      <g transform="translate(98, 200)">
        <circle r="24" fill={pump ? '#16a34a' : '#334155'} stroke="#0f172a" strokeWidth="2.5" />
        <g transform={`rotate(${plant.pumpAngle})`}>
          <line x1="-14" y1="0" x2="14" y2="0" stroke="#e2e8f0" strokeWidth="4.5" strokeLinecap="round" />
          <line x1="0" y1="-14" x2="0" y2="14" stroke="#e2e8f0" strokeWidth="4.5" strokeLinecap="round" />
        </g>
        <text y="38" textAnchor="middle" fill="#f8fafc" fontSize="11" fontWeight="800" fontFamily="monospace">
          PUMP {pump ? 'ON' : 'OFF'}
        </text>
      </g>

      {/* Glass tank shell */}
      <rect x="170" y="46" width="140" height="136" rx="14" fill="rgba(255,255,255,0.45)" stroke="#334155" strokeWidth="3" />
      <g clipPath={`url(#wcl_${uid})`}>
        {pump && <rect x="234" y="48" width="12" height={Math.max(4, topY - 48)} fill="#38bdf8" opacity="0.88" />}
        <path
          d={`M170,${topY + w1} Q205,${topY - w2} 240,${topY + w1} T310,${topY + w2} L310,184 L170,184 Z`}
          fill={`url(#wat_${uid})`}
        />
        {/* Threshold dashed lines */}
        <line x1="170" y1={178 - 126 * 0.8} x2="310" y2={178 - 126 * 0.8} stroke="#22c55e" strokeWidth="1.5" strokeDasharray="5 4" />
        <line x1="170" y1={178 - 126 * 0.3} x2="310" y2={178 - 126 * 0.3} stroke="#f59e0b" strokeWidth="1.5" strokeDasharray="5 4" />
      </g>

      {/* Tank glass highlight */}
      <rect x="182" y="58" width="12" height="108" rx="6" fill="#ffffff" opacity="0.32" />

      {/* Drain valve on bottom right */}
      <path d="M310,166 L360,166 L360,218" fill="none" stroke="#38bdf8" strokeWidth={plant.drainRate > 0 ? 7 : 3} opacity="0.7" />
      <rect x="336" y="156" width="18" height="20" rx="3" fill="#1e293b" stroke="#0f172a" strokeWidth="1.5" />

      {/* Probe rod & LED indicator stack */}
      <g transform="translate(382, 46)">
        <rect width="122" height="148" rx="9" fill="#0f172a" stroke={fault ? '#ef4444' : '#334e6f'} strokeWidth="1.6" />
        <text x="61" y="22" textAnchor="middle" fill="#94a3b8" fontSize="10" fontWeight="700" fontFamily="monospace">LEVEL SENSOR</text>
        <text x="61" y="54" textAnchor="middle" fill={fault ? '#f87171' : '#38bdf8'} fontSize="24" fontWeight="900" fontFamily="monospace">
          {fault ? 'ERR!' : `${pct.toFixed(1)}%`}
        </text>
        <text x="61" y="84" textAnchor="middle" fill={hi ? '#f87171' : '#64748b'} fontSize="11" fontWeight="800" fontFamily="monospace">
          ● HI ALARM {hi ? 'ON' : 'OFF'}
        </text>
        <text x="61" y="106" textAnchor="middle" fill={lo ? '#facc15' : '#64748b'} fontSize="11" fontWeight="800" fontFamily="monospace">
          ● LO ALARM {lo ? 'ON' : 'OFF'}
        </text>
        <text x="61" y="128" textAnchor="middle" fill={fault ? '#f87171' : '#4ade80'} fontSize="11" fontWeight="800" fontFamily="monospace">
          ● {fault ? 'SENSOR FAULT' : '回差 30–80%'}
        </text>
      </g>

      {/* Top alarm beacon */}
      {(hi || fault) && (
        <g transform="translate(226, 8)">
          <circle cx="14" cy="14" r="18" fill="#ef4444" opacity="0.32" className="lt-pulse" />
          <rect x="2" y="6" width="24" height="18" rx="6" fill="#ef4444" stroke="#7f1d1d" strokeWidth="1.5" />
        </g>
      )}
    </svg>
  );
};

/* ==================== 4. BM-13 Isometric 3-Floor Elevator ==================== */
export const ElevatorIsoStage: React.FC<{ plant: ElevatorPlant; simState: SimState | null }> = ({ plant, simState }) => {
  const vars = simState?.vars || {};
  const up = Boolean(vars.up);
  const down = Boolean(vars.down);
  const doorOpen = Boolean(vars.door_open);
  const floorLabel = Math.round(plant.cabY);
  // Map continuous cabY (1..3) -> shaft vertical coordinate
  const cabTop = 186 - ((plant.cabY - 1.0) / 2.0) * 124;
  const cwTop = 62 + ((plant.cabY - 1.0) / 2.0) * 124;
  const doorSlide = plant.doorPos * 26;

  return (
    <svg viewBox="0 0 520 265" className="sc-iso-svg" aria-label="三層樓電梯 2.5D 閉迴路動畫">
      <rect width="520" height="265" fill="#1e293b" />
      {/* Building cutaway slabs */}
      {[114, 176, 238].map((sy, idx) => (
        <g key={sy}>
          <rect x="64" y={sy} width="268" height="8" fill="#64748b" />
          <text x="82" y={sy - 16} fill="#cbd5e1" fontSize="15" fontWeight="900" fontFamily="monospace">{3 - idx}F</text>
        </g>
      ))}
      {/* Hoistway steel frame */}
      <rect x="136" y="42" width="136" height="202" rx="6" fill="#0f172a" stroke="#475569" strokeWidth="3" />
      <line x1="152" y1="42" x2="152" y2="244" stroke="#334155" strokeWidth="3" />
      <line x1="256" y1="42" x2="256" y2="244" stroke="#334155" strokeWidth="3" />

      {/* Top traction motor & rotating sheave */}
      <g transform="translate(204, 24)">
        <circle r="16" fill="#334155" stroke="#94a3b8" strokeWidth="2" />
        <g transform={`rotate(${plant.sheaveAngle})`}>
          <line x1="-11" y1="0" x2="11" y2="0" stroke={up || down ? '#4ade80' : '#cbd5e1'} strokeWidth="3" />
          <line x1="0" y1="-11" x2="0" y2="11" stroke={up || down ? '#4ade80' : '#cbd5e1'} strokeWidth="3" />
        </g>
      </g>

      {/* Hoist cables */}
      <line x1="194" y1="24" x2="194" y2={cabTop} stroke="#94a3b8" strokeWidth="2" />
      <line x1="214" y1="24" x2="294" y2={cwTop} stroke="#64748b" strokeWidth="1.6" strokeDasharray="3 2" />
      {/* Counterweight */}
      <rect x="282" y={cwTop} width="24" height="36" rx="3" fill="#475569" stroke="#94a3b8" strokeWidth="1.2" />

      {/* Elevator Cab */}
      <g transform={`translate(158, ${cabTop})`}>
        <rect width="92" height="50" rx="5" fill="#1e3a5f" stroke={doorOpen ? '#4ade80' : '#38bdf8'} strokeWidth="2.2" />
        {/* Lit interior */}
        <rect x="10" y="6" width="72" height="38" fill={doorOpen ? '#fef9c3' : '#0f172a'} opacity="0.88" />
        {/* Twin sliding doors */}
        <rect x={10} y="6" width={Math.max(8, 35 - doorSlide)} height="38" fill="#64748b" stroke="#0f172a" strokeWidth="1" />
        <rect x={47 + doorSlide} y="6" width={Math.max(8, 35 - doorSlide)} height="38" fill="#64748b" stroke="#0f172a" strokeWidth="1" />
        <text x="46" y="30" textAnchor="middle" fill={doorOpen ? '#0f172a' : '#38bdf8'} fontSize="13" fontWeight="900" fontFamily="monospace">
          {floorLabel}F
        </text>
      </g>

      {/* Hall call status column */}
      {[
        { f: 3, y: 84, lamp: Boolean(vars.lamp3) },
        { f: 2, y: 146, lamp: Boolean(vars.lamp2) },
        { f: 1, y: 208, lamp: Boolean(vars.lamp1) },
      ].map((fl) => (
        <circle
          key={fl.f}
          cx="116"
          cy={fl.y}
          r="9"
          fill={fl.lamp ? '#f59e0b' : '#334155'}
          stroke={fl.lamp ? '#fef08a' : '#64748b'}
          strokeWidth="2"
        />
      ))}

      {/* Right Control Panel HUD */}
      <g transform="translate(342, 46)">
        <rect width="154" height="154" rx="10" fill="#0f172a" stroke="#334e6f" strokeWidth="1.8" />
        <text x="77" y="26" textAnchor="middle" fill="#94a3b8" fontSize="10" fontWeight="700" fontFamily="monospace">
          ELEVATOR CONTROLLER
        </text>
        <text x="77" y="68" textAnchor="middle" fill={up || down ? '#4ade80' : '#38bdf8'} fontSize="30" fontWeight="900" fontFamily="monospace">
          {up ? `▲ ${floorLabel}F` : down ? `▼ ${floorLabel}F` : `${floorLabel}F`}
        </text>
        <text x="77" y="102" textAnchor="middle" fill={doorOpen ? '#4ade80' : '#cbd5e1'} fontSize="12" fontWeight="800" fontFamily="monospace">
          {doorOpen ? 'DOOR OPEN 開門中' : up ? 'MOVING UP 上行' : down ? 'MOVING DN 下行' : 'IDLE 待命'}
        </text>
        <text x="77" y="132" textAnchor="middle" fill="#94a3b8" fontSize="10.5" fontFamily="monospace">
          at1:{plant.cabY <= 1.07 ? '1' : '0'} at2:{Math.abs(plant.cabY - 2) <= 0.07 ? '1' : '0'} at3:{plant.cabY >= 2.93 ? '1' : '0'}
        </text>
      </g>
    </svg>
  );
};
