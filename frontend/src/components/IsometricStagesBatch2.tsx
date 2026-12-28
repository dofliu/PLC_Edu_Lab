import React, { useId } from 'react';
import type { SimState } from '../types/plc';
import type { AutoDoorPlant, CarWashPlant, ParkingPlant, TrafficPlant } from '../sim/plantSim';

/* ==================== 5. BM-04 Isometric Traffic Light Intersection ==================== */
export const TrafficIntersectionIsoStage: React.FC<{ plant: TrafficPlant; simState: SimState | null }> = ({
  plant,
  simState,
}) => {
  const uid = useId().replace(/[^A-Za-z0-9]/g, '');
  const vars = simState?.vars || {};
  const nsR = Boolean(vars.ns_red);
  const nsY = Boolean(vars.ns_yellow);
  const nsG = Boolean(vars.ns_green);
  const ewR = Boolean(vars.ew_red);
  const ewY = Boolean(vars.ew_yellow);
  const ewG = Boolean(vars.ew_green);
  const phase = Number(vars.phase ?? 0);
  const blink = phase === 0;

  return (
    <svg viewBox="0 0 520 265" className="sc-iso-svg" aria-label="十字路口交通號誌與車流 2.5D 閉迴路動畫">
      <defs>
        <linearGradient id={`tbg_${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#86efac" />
          <stop offset="100%" stopColor="#4ade80" />
        </linearGradient>
      </defs>
      {/* Green city lawn backdrop */}
      <rect width="520" height="265" fill={`url(#tbg_${uid})`} />

      {/* Sidewalk curbs */}
      <rect x="190" y="0" width="140" height="265" fill="#cbd5e1" />
      <rect x="0" y="76" width="520" height="114" fill="#cbd5e1" />

      {/* Asphalt roads */}
      <rect x="206" y="0" width="108" height="265" fill="#334155" />
      <rect x="0" y="92" width="520" height="82" fill="#334155" />

      {/* Yellow double center dividers */}
      <line x1="258" y1="0" x2="258" y2="76" stroke="#facc15" strokeWidth="2.5" strokeDasharray="10 8" />
      <line x1="258" y1="190" x2="258" y2="265" stroke="#facc15" strokeWidth="2.5" strokeDasharray="10 8" />
      <line x1="0" y1="133" x2="188" y2="133" stroke="#facc15" strokeWidth="2.5" strokeDasharray="10 8" />
      <line x1="332" y1="133" x2="520" y2="133" stroke="#facc15" strokeWidth="2.5" strokeDasharray="10 8" />

      {/* Crosswalk zebra stripes */}
      {[216, 232, 248, 264, 280, 296].map((x) => (
        <React.Fragment key={x}>
          <rect x={x} y="76" width="9" height="14" rx="1" fill="#f1f5f9" opacity="0.88" />
          <rect x={x} y="176" width="9" height="14" rx="1" fill="#f1f5f9" opacity="0.88" />
        </React.Fragment>
      ))}
      {[100, 114, 128, 142, 156].map((y) => (
        <React.Fragment key={y}>
          <rect x="190" y={y} width="14" height="8" rx="1" fill="#f1f5f9" opacity="0.88" />
          <rect x="316" y={y} width="14" height="8" rx="1" fill="#f1f5f9" opacity="0.88" />
        </React.Fragment>
      ))}

      {/* Stop lines */}
      <line x1="206" y1="73" x2="258" y2="73" stroke="#f8fafc" strokeWidth="3.2" />
      <line x1="187" y1="133" x2="187" y2="174" stroke="#f8fafc" strokeWidth="3.2" />

      {/* N-S Moving Cars (driving down on left southbound lane x=232) */}
      {plant.nsCars.map((c) => {
        const cy = (c.pos / 100) * 265 - 14;
        const braking = !nsG && !blink && c.pos >= 23 && c.pos <= 29;
        return (
          <g key={c.id} transform={`translate(219, ${cy})`}>
            <rect x="2" y="2" width="26" height="38" rx="6" fill="rgba(15,23,42,0.35)" />
            <rect width="26" height="38" rx="6" fill={c.color} stroke="#0f172a" strokeWidth="1.5" />
            <rect x="4" y="18" width="18" height="12" rx="3" fill="#e0f2fe" opacity="0.8" />
            <circle cx="6" cy="36" r="2.2" fill="#fef08a" />
            <circle cx="20" cy="36" r="2.2" fill="#fef08a" />
            {braking && (
              <>
                <circle cx="6" cy="2" r="3" fill="#ef4444" />
                <circle cx="20" cy="2" r="3" fill="#ef4444" />
              </>
            )}
          </g>
        );
      })}

      {/* E-W Moving Cars (driving right on lower eastbound lane y=144) */}
      {plant.ewCars.map((c) => {
        const cx = (c.pos / 100) * 520 - 18;
        const braking = !ewG && !blink && c.pos >= 23 && c.pos <= 29;
        return (
          <g key={c.id} transform={`translate(${cx}, 141)`}>
            <rect x="2" y="2" width="38" height="24" rx="6" fill="rgba(15,23,42,0.35)" />
            <rect width="38" height="24" rx="6" fill={c.color} stroke="#0f172a" strokeWidth="1.5" />
            <rect x="20" y="4" width="10" height="16" rx="2.5" fill="#e0f2fe" opacity="0.8" />
            <circle cx="36" cy="5" r="2.2" fill="#fef08a" />
            <circle cx="36" cy="19" r="2.2" fill="#fef08a" />
            {braking && (
              <>
                <circle cx="2" cy="5" r="3" fill="#ef4444" />
                <circle cx="2" cy="19" r="3" fill="#ef4444" />
              </>
            )}
          </g>
        );
      })}

      {/* Corner Buildings / Trees for isometric depth */}
      <rect x="24" y="14" width="144" height="50" rx="8" fill="#1e293b" stroke="#0f172a" strokeWidth="2" />
      <text x="96" y="34" textAnchor="middle" fill="#94a3b8" fontSize="9.5" fontWeight="700" fontFamily="monospace">INTERSECTION PHASE</text>
      <text x="96" y="54" textAnchor="middle" fill={blink ? '#facc15' : '#4ade80'} fontSize="15" fontWeight="900" fontFamily="monospace">
        {blink ? 'BLINK 夜間閃黃' : `PHASE ${phase}`}
      </text>

      {/* N-S Traffic Pole (Upper-Right corner) */}
      <g transform="translate(342, 12)">
        <rect width="148" height="54" rx="9" fill="#0f172a" stroke="#334155" strokeWidth="2" />
        <text x="14" y="18" fill="#cbd5e1" fontSize="10" fontWeight="800" fontFamily="monospace">N-S 南北號誌</text>
        <circle cx="28" cy="36" r="10" fill={nsR ? '#ef4444' : '#450a0a'} />
        {nsR && <circle cx="28" cy="36" r="14" fill="#ef4444" opacity="0.28" />}
        <circle cx="64" cy="36" r="10" fill={nsY ? '#facc15' : '#422006'} />
        {nsY && <circle cx="64" cy="36" r="14" fill="#facc15" opacity="0.32" />}
        <circle cx="100" cy="36" r="10" fill={nsG ? '#22c55e' : '#052e16'} />
        {nsG && <circle cx="100" cy="36" r="14" fill="#22c55e" opacity="0.32" />}
      </g>

      {/* E-W Traffic Pole (Lower-Left corner) */}
      <g transform="translate(24, 198)">
        <rect width="148" height="54" rx="9" fill="#0f172a" stroke="#334155" strokeWidth="2" />
        <text x="14" y="18" fill="#cbd5e1" fontSize="10" fontWeight="800" fontFamily="monospace">E-W 東西號誌</text>
        <circle cx="28" cy="36" r="10" fill={ewR ? '#ef4444' : '#450a0a'} />
        {ewR && <circle cx="28" cy="36" r="14" fill="#ef4444" opacity="0.28" />}
        <circle cx="64" cy="36" r="10" fill={ewY ? '#facc15' : '#422006'} />
        {ewY && <circle cx="64" cy="36" r="14" fill="#facc15" opacity="0.32" />}
        <circle cx="100" cy="36" r="10" fill={ewG ? '#22c55e' : '#052e16'} />
        {ewG && <circle cx="100" cy="36" r="14" fill="#22c55e" opacity="0.32" />}
      </g>

      {/* Active flow readout (Lower-Right corner) */}
      <g transform="translate(342, 198)">
        <rect width="150" height="54" rx="9" fill="#0f172a" stroke="#334155" strokeWidth="2" />
        <text x="75" y="21" textAnchor="middle" fill="#94a3b8" fontSize="9.5" fontWeight="700" fontFamily="monospace">TRAFFIC STATUS</text>
        <text x="75" y="42" textAnchor="middle" fill="#f8fafc" fontSize="12.5" fontWeight="800" fontFamily="monospace">
          {blink ? '黃燈警戒慢行' : nsG ? '南北通行 ▼' : ewG ? '東西通行 ▶' : nsY || ewY ? '黃燈清空' : '全紅保護 ■'}
        </text>
      </g>
    </svg>
  );
};

/* ==================== 6. BM-17 Isometric 5-Stage Car Wash Gantry ==================== */
export const CarWashIsoStage: React.FC<{ plant: CarWashPlant; simState: SimState | null }> = ({ plant, simState }) => {
  const uid = useId().replace(/[^A-Za-z0-9]/g, '');
  const vars = simState?.vars || {};
  const water = Boolean(vars.water);
  const soap = Boolean(vars.soap);
  const brush = Boolean(vars.brush);
  const dryer = Boolean(vars.dryer);
  const busy = Boolean(vars.busy);
  const abort = Boolean(vars.abort_lamp);
  const stage = Number(vars.stage ?? 0);

  const carSvgX = 60 + (plant.carX / 100) * 320 - 80;
  const gantrySvgX = 110 + (plant.gantryX / 100) * 290;

  return (
    <svg viewBox="0 0 520 265" className="sc-iso-svg" aria-label="五段自動洗車機 2.5D 閉迴路動畫">
      <defs>
        <linearGradient id={`cwbg_${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#bae6fd" />
          <stop offset="100%" stopColor="#e0f2fe" />
        </linearGradient>
      </defs>
      <rect width="520" height="265" fill={`url(#cwbg_${uid})`} />

      {/* Wet bay floor & rails */}
      <rect x="0" y="200" width="520" height="65" fill="#334155" />
      <rect x="52" y="204" width="416" height="8" rx="3" fill="#64748b" />
      {water && <ellipse cx="260" cy="218" rx="165" ry="14" fill="#38bdf8" opacity="0.32" />}

      {/* Sedan Car Body */}
      <g transform={`translate(${carSvgX}, 136)`}>
        <ellipse cx="78" cy="68" rx="76" ry="8" fill="rgba(15,23,42,0.35)" />
        <path
          d="M12,48 L28,16 L112,16 L134,42 L152,46 L154,62 L4,62 L4,50 Z"
          fill="#2563eb"
          stroke="#0f172a"
          strokeWidth="2.2"
        />
        {/* Windows */}
        <path d="M35,20 L68,20 L68,38 L22,38 Z" fill="#dbeafe" stroke="#1e3a8a" strokeWidth="1.2" />
        <path d="M74,20 L108,20 L124,38 L74,38 Z" fill="#dbeafe" stroke="#1e3a8a" strokeWidth="1.2" />
        {/* Headlight & taillight */}
        <rect x="144" y="47" width="8" height="6" rx="2" fill="#fef08a" />
        <rect x="5" y="47" width="7" height="6" rx="2" fill="#ef4444" />
        {/* Wheels */}
        <circle cx="38" cy="62" r="14" fill="#0f172a" stroke="#475569" strokeWidth="2.5" />
        <circle cx="38" cy="62" r="6" fill="#cbd5e1" />
        <circle cx="122" cy="62" r="14" fill="#0f172a" stroke="#475569" strokeWidth="2.5" />
        <circle cx="122" cy="62" r="6" fill="#cbd5e1" />
      </g>

      {/* Moving Wash Gantry Arch */}
      <g transform={`translate(${gantrySvgX}, 0)`}>
        {/* Floor guide carriage */}
        <rect x="-34" y="66" width="68" height="142" fill="none" stroke="#1e293b" strokeWidth="10" rx="6" />
        <rect x="-40" y="54" width="80" height="22" rx="5" fill="#0f172a" stroke="#38bdf8" strokeWidth="1.6" />
        <text y="69" textAnchor="middle" fill="#e2e8f0" fontSize="9.5" fontWeight="800" fontFamily="monospace">
          {dryer ? 'DRY AIR' : brush ? 'BRUSH' : soap ? 'SOAP' : water ? 'WATER' : 'GANTRY'}
        </text>

        {/* Active effects under gantry */}
        {water && (
          <g stroke="#0ea5e9" strokeWidth="3" strokeDasharray="8 6">
            {[-22, -10, 2, 14, 24].map((wx) => (
              <line key={wx} x1={wx} y1="78" x2={wx} y2="188" />
            ))}
          </g>
        )}
        {soap && (
          <g fill="#ffffff" stroke="#cbd5e1" strokeWidth="1" opacity="0.92">
            {[-20, -4, 12, 22, -12, 8].map((fx, i) => (
              <circle key={fx} cx={fx} cy={128 + (i % 3) * 18} r={10 + (i % 2) * 3} />
            ))}
          </g>
        )}
        {brush && (
          <g transform={`translate(0, 144)`}>
            <g transform={`translate(-24, 0) rotate(${plant.brushAngle})`}>
              <circle r="18" fill="#ec4899" opacity="0.88" />
              <line x1="-18" y1="0" x2="18" y2="0" stroke="#fdf2f8" strokeWidth="4" />
              <line x1="0" y1="-18" x2="0" y2="18" stroke="#fdf2f8" strokeWidth="4" />
            </g>
            <g transform={`translate(24, 0) rotate(${-plant.brushAngle})`}>
              <circle r="18" fill="#ec4899" opacity="0.88" />
              <line x1="-18" y1="0" x2="18" y2="0" stroke="#fdf2f8" strokeWidth="4" />
              <line x1="0" y1="-18" x2="0" y2="18" stroke="#fdf2f8" strokeWidth="4" />
            </g>
          </g>
        )}
        {dryer && (
          <g stroke="#f59e0b" strokeWidth="3.5" opacity="0.9">
            <line x1="-18" y1="80" x2="-24" y2="138" strokeDasharray="10 6" />
            <line x1="0" y1="80" x2="0" y2="138" strokeDasharray="10 6" />
            <line x1="18" y1="80" x2="24" y2="138" strokeDasharray="10 6" />
          </g>
        )}
      </g>

      {/* Top Stage HUD */}
      <g transform="translate(16, 12)">
        <rect width="236" height="34" rx="8" fill="#0f172a" stroke={abort ? '#ef4444' : busy ? '#22c55e' : '#334155'} strokeWidth="1.6" />
        <text x="12" y="21" fill={abort ? '#f87171' : busy ? '#4ade80' : '#cbd5e1'} fontSize="11.5" fontWeight="900" fontFamily="monospace">
          {abort
            ? '⚠ ABORT 急停/離場中止'
            : stage === 1
              ? 'STAGE 1/5: 清水預濕 WATER'
              : stage === 2
                ? 'STAGE 2/5: 泡沫噴灑 SOAP'
                : stage === 3
                  ? 'STAGE 3/5: 毛刷清洗 BRUSH'
                  : stage === 4
                    ? 'STAGE 4/5: 清水沖洗 RINSE'
                    : stage === 5
                      ? 'STAGE 5/5: 熱風烘乾 DRYER'
                      : 'STANDBY 待命'}
        </text>
      </g>

      {/* 5-stage progress pills */}
      <g transform="translate(268, 12)">
        {['1', '2', '3', '4', '5'].map((lbl, idx) => {
          const active = stage === idx + 1;
          const done = stage > idx + 1;
          return (
            <g key={lbl} transform={`translate(${idx * 46}, 0)`}>
              <rect width="40" height="34" rx="7" fill={active ? '#16a34a' : done ? '#0284c7' : '#1e293b'} stroke="#334155" strokeWidth="1.2" />
              <text x="20" y="21" textAnchor="middle" fill="#fff" fontSize="12" fontWeight="800" fontFamily="monospace">
                S{lbl}
              </text>
            </g>
          );
        })}
      </g>
    </svg>
  );
};

/* ==================== 7. BM-18 Isometric Auto Sliding Door ==================== */
export const AutoDoorIsoStage: React.FC<{ plant: AutoDoorPlant; simState: SimState | null }> = ({ plant, simState }) => {
  const vars = simState?.vars || {};
  const openMotor = Boolean(vars.open_motor);
  const closeMotor = Boolean(vars.close_motor);
  const sensor = Boolean(simState?.inputImage?.sensor);
  const openLim = plant.doorPos >= 0.96;
  const closedLim = plant.doorPos <= 0.04;
  const slide = plant.doorPos * 74;
  const pedSvgX = 64 + (plant.pedX / 100) * 392;

  return (
    <svg viewBox="0 0 520 265" className="sc-iso-svg" aria-label="自動感應門與防夾 2.5D 閉迴路動畫">
      <rect width="520" height="265" fill="#cbd5e1" />
      {/* Storefront facade */}
      <rect x="44" y="26" width="432" height="196" rx="6" fill="#475569" stroke="#1e293b" strokeWidth="2.5" />
      {/* Warm lit shop interior */}
      <rect x="136" y="70" width="248" height="152" fill="#0f172a" />
      <rect x="166" y="96" width="188" height="126" fill="#fef3c7" opacity="0.16" />

      {/* Sliding glass doors */}
      <rect x={136 - slide} y="72" width="122" height="148" fill="rgba(56,189,248,0.45)" stroke="#e0f2fe" strokeWidth="2.5" />
      <rect x={262 + slide} y="72" width="122" height="148" fill="rgba(56,189,248,0.45)" stroke="#e0f2fe" strokeWidth="2.5" />
      {/* Side wall mask to hide retracted panels realistically */}
      <rect x="44" y="70" width="90" height="152" fill="#475569" />
      <rect x="386" y="70" width="90" height="152" fill="#475569" />
      <rect x="134" y="68" width="252" height="4" fill="#1e293b" />

      {/* Overhead PIR radar sensor + detection cone */}
      {sensor && <path d="M236,60 L152,222 L368,222 L284,60 Z" fill="rgba(34,197,94,0.2)" />}
      <rect x="218" y="38" width="84" height="24" rx="6" fill="#0f172a" stroke={sensor ? '#22c55e' : '#64748b'} strokeWidth="2" />
      <circle cx="260" cy="50" r="5" fill={sensor ? '#22c55e' : '#64748b'} />

      {/* Limit switch LEDs on frame header */}
      <g transform="translate(64, 40)">
        <rect width="74" height="22" rx="5" fill={closedLim ? '#f59e0b' : '#1e293b'} />
        <text x="37" y="15" textAnchor="middle" fill={closedLim ? '#0f172a' : '#94a3b8'} fontSize="9.5" fontWeight="800" fontFamily="monospace">
          closed_lim
        </text>
      </g>
      <g transform="translate(382, 40)">
        <rect width="74" height="22" rx="5" fill={openLim ? '#22c55e' : '#1e293b'} />
        <text x="37" y="15" textAnchor="middle" fill={openLim ? '#052e16' : '#94a3b8'} fontSize="9.5" fontWeight="800" fontFamily="monospace">
          open_lim
        </text>
      </g>

      {/* Walkway floor */}
      <rect x="0" y="220" width="520" height="45" fill="#334155" />

      {/* Pedestrian walking across */}
      {plant.pedX >= 0 && (
        <g transform={`translate(${pedSvgX}, 152)`}>
          <ellipse cx="0" cy="70" rx="14" ry="5" fill="rgba(15,23,42,0.45)" />
          <circle cx="0" cy="10" r="10" fill="#fde68a" stroke="#0f172a" strokeWidth="1.6" />
          <rect x="-9" y="22" width="18" height="26" rx="5" fill="#2563eb" stroke="#0f172a" strokeWidth="1.6" />
          <line x1="-5" y1="48" x2="-9" y2="68" stroke="#0f172a" strokeWidth="5" strokeLinecap="round" />
          <line x1="5" y1="48" x2="9" y2="68" stroke="#0f172a" strokeWidth="5" strokeLinecap="round" />
        </g>
      )}

      {/* Status HUD */}
      <g transform="translate(16, 228)">
        <rect width="212" height="26" rx="6" fill="#0f172a" />
        <text x="12" y="17" fill={openMotor ? '#4ade80' : closeMotor ? '#facc15' : '#cbd5e1'} fontSize="11" fontWeight="800" fontFamily="monospace">
          {openMotor ? '◀▶ OPEN_MOTOR 開門中' : closeMotor ? '▶◀ CLOSE_MOTOR 關門中' : openLim ? 'HOLD 全開保持' : 'IDLE 門已關'}
        </text>
      </g>
      {plant.lockOn && (
        <g transform="translate(384, 228)">
          <rect width="120" height="26" rx="6" fill="#7f1d1d" stroke="#ef4444" strokeWidth="1.5" />
          <text x="60" y="17" textAnchor="middle" fill="#fecaca" fontSize="11" fontWeight="800" fontFamily="monospace">
            🔒 NIGHT LOCK
          </text>
        </g>
      )}
    </svg>
  );
};

/* ==================== 8. B-05 Isometric Parking Lot & Boom Barrier ==================== */
export const ParkingLotIsoStage: React.FC<{ plant: ParkingPlant; simState: SimState | null }> = ({ plant, simState }) => {
  const vars = simState?.vars || {};
  const gateOpen = Boolean(vars.gate_open);
  const full = Boolean(vars.full_lamp);
  const free = Number(vars.free_spaces ?? 8);
  const occupied = Math.max(0, Math.min(8, 8 - free));
  const deg = -plant.gatePos * 72;

  return (
    <svg viewBox="0 0 520 265" className="sc-iso-svg" aria-label="停車場車位計數與閘門 2.5D 閉迴路動畫">
      <rect width="520" height="265" fill="#cbd5e1" />
      {/* Parking yard asphalt */}
      <rect x="0" y="84" width="520" height="181" fill="#334155" />

      {/* 8 visual parking stalls along the top lot */}
      <rect x="24" y="16" width="320" height="86" rx="8" fill="#1e293b" stroke="#64748b" strokeWidth="2" />
      {Array.from({ length: 8 }).map((_, i) => {
        const sx = 34 + i * 38;
        const parked = i < occupied;
        return (
          <g key={i} transform={`translate(${sx}, 28)`}>
            <rect width="32" height="62" rx="4" fill="none" stroke="#94a3b8" strokeWidth="1.4" strokeDasharray="4 3" />
            {parked ? (
              <rect x="4" y="8" width="24" height="44" rx="5" fill={['#ef4444', '#3b82f6', '#f59e0b', '#10b981'][i % 4]} stroke="#0f172a" strokeWidth="1.2" />
            ) : (
              <text x="16" y="36" textAnchor="middle" fill="#64748b" fontSize="10" fontWeight="700" fontFamily="monospace">
                P{i + 1}
              </text>
            )}
          </g>
        );
      })}

      {/* Overhead LED Vacancy Signboard */}
      <rect x="358" y="16" width="146" height="86" rx="10" fill="#0f172a" stroke={full ? '#ef4444' : '#22c55e'} strokeWidth="2.5" />
      <text x="431" y="38" textAnchor="middle" fill="#94a3b8" fontSize="10" fontWeight="700" fontFamily="monospace">
        FREE SPACES 剩餘
      </text>
      <text x="431" y="76" textAnchor="middle" fill={full ? '#f87171' : '#4ade80'} fontSize="30" fontWeight="900" fontFamily="monospace">
        {full ? 'FULL' : `${free}/8`}
      </text>

      {/* Road lanes */}
      <line x1="0" y1="184" x2="520" y2="184" stroke="#facc15" strokeWidth="2.5" strokeDasharray="14 10" />

      {/* Induction Loops */}
      <rect x="138" y="136" width="52" height="36" rx="4" fill="none" stroke={plant.entryReq ? '#22c55e' : '#64748b'} strokeWidth="2.4" />
      <text x="164" y="158" textAnchor="middle" fill={plant.entryReq ? '#4ade80' : '#94a3b8'} fontSize="9.5" fontWeight="800" fontFamily="monospace">REQ</text>

      <rect x="242" y="136" width="52" height="36" rx="4" fill="none" stroke={simState?.inputImage?.car_in ? '#4ade80' : '#64748b'} strokeWidth="2.4" />
      <text x="268" y="158" textAnchor="middle" fill="#cbd5e1" fontSize="9.5" fontWeight="800" fontFamily="monospace">car_in</text>

      <rect x="210" y="198" width="60" height="36" rx="4" fill="none" stroke={simState?.inputImage?.car_out ? '#f59e0b' : '#64748b'} strokeWidth="2.4" />
      <text x="240" y="220" textAnchor="middle" fill="#cbd5e1" fontSize="9.5" fontWeight="800" fontFamily="monospace">car_out</text>

      {/* Entering car */}
      {plant.inCarX >= 0 && (
        <g transform={`translate(${(plant.inCarX / 100) * 440 - 10}, 141)`}>
          <rect width="46" height="26" rx="6" fill={plant.carColor} stroke="#0f172a" strokeWidth="1.6" />
          <rect x="24" y="4" width="12" height="18" rx="3" fill="#dbeafe" opacity="0.85" />
          <circle cx="44" cy="6" r="2.2" fill="#fef08a" />
          <circle cx="44" cy="20" r="2.2" fill="#fef08a" />
        </g>
      )}

      {/* Exiting car */}
      {plant.outCarX >= 0 && (
        <g transform={`translate(${480 - (plant.outCarX / 100) * 480}, 203)`}>
          <rect width="46" height="26" rx="6" fill="#f59e0b" stroke="#0f172a" strokeWidth="1.6" />
          <rect x="10" y="4" width="12" height="18" rx="3" fill="#dbeafe" opacity="0.85" />
          <circle cx="2" cy="6" r="2.2" fill="#fef08a" />
          <circle cx="2" cy="20" r="2.2" fill="#fef08a" />
        </g>
      )}

      {/* Barrier booth & rotating striped arm */}
      <rect x="196" y="106" width="24" height="28" rx="4" fill="#f59e0b" stroke="#0f172a" strokeWidth="2" />
      <g transform={`translate(208, 120) rotate(${deg})`}>
        <rect x="-4" y="-5" width="7" height="58" rx="3" fill="#ffffff" stroke="#0f172a" strokeWidth="1.4" />
        {[8, 24, 40].map((sy) => (
          <rect key={sy} x="-3" y={sy} width="5" height="9" fill="#ef4444" />
        ))}
      </g>

      <g transform="translate(16, 236)">
        <rect width="176" height="22" rx="6" fill="#0f172a" />
        <text x="10" y="15" fill={gateOpen ? '#4ade80' : '#f87171'} fontSize="10" fontWeight="800" fontFamily="monospace">
          {gateOpen ? '● GATE OPEN 放行中' : full ? '■ FULL 滿位鎖閘' : '■ GATE CLOSED 待命'}
        </text>
      </g>
    </svg>
  );
};
