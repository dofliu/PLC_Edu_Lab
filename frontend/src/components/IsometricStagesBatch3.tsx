import React, { useId } from 'react';
import type { SimState } from '../types/plc';
import type {
  CorridorPirPlant,
  CrossingSimPlant,
  InspectLinePlant,
  MotorDolPlant,
  Stairs2WayPlant,
  VendingSimPlant,
} from '../sim/plantSim';

/* ============================================================================
 * 9. B-01: 2.5D DOL Motor Starter + Magnetic Contactor + Thermal Overload Relay
 * ============================================================================ */
export const MotorDolIsoStage: React.FC<{ plant: MotorDolPlant; simState: SimState | null }> = ({
  plant,
  simState,
}) => {
  const uid = useId().replace(/:/g, '');
  const vars = simState?.vars || {};
  const motorOn = Boolean(vars.motor);
  const faultLamp = Boolean(vars.fault_lamp);
  const pctRpm = Math.round((plant.rpm / 1750) * 100);
  const tempColor = plant.thermal >= 85 ? '#ef4444' : plant.thermal >= 58 ? '#f59e0b' : '#22c55e';

  return (
    <svg viewBox="0 0 640 310" className="sc-iso-svg" aria-label="馬達啟停自保持與過載保護 2.5D 閉迴路舞台">
      <defs>
        <linearGradient id={`md-bg-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#e2e8f0" />
          <stop offset="100%" stopColor="#cbd5e1" />
        </linearGradient>
        <linearGradient id={`md-shell-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#3b82f6" />
          <stop offset="50%" stopColor="#1d4ed8" />
          <stop offset="100%" stopColor="#1e3a8a" />
        </linearGradient>
      </defs>

      <rect width="640" height="310" fill={`url(#md-bg-${uid})`} />
      {/* Isometric workshop floor tile grid */}
      <polygon points="18,224 320,162 622,224 320,298" fill="#94a3b8" opacity="0.35" />
      <polygon points="34,224 320,170 606,224 320,286" fill="#f8fafc" opacity="0.55" />

      {/* Left Control Cabinet (KM1 Contactor + Thermal Relay FR1 + Pilot Lamps) */}
      <g transform="translate(40, 34)">
        <rect x="0" y="0" width="186" height="202" rx="10" fill="#1e293b" stroke="#0f172a" strokeWidth="2.4" />
        <rect x="8" y="8" width="170" height="22" rx="4" fill="#0f172a" />
        <text x="93" y="23" textAnchor="middle" fill="#94a3b8" fontSize="10.5" fontWeight="800" fontFamily="monospace">
          MCC PANEL · 3Φ 380V
        </text>

        {/* 3-phase power busbars */}
        <line x1="36" y1="36" x2="36" y2="62" stroke="#ef4444" strokeWidth="3" />
        <line x1="60" y1="36" x2="60" y2="62" stroke="#facc15" strokeWidth="3" />
        <line x1="84" y1="36" x2="84" y2="62" stroke="#3b82f6" strokeWidth="3" />

        {/* Magnetic Contactor KM1 */}
        <g transform="translate(20, 60)">
          <rect x="0" y="0" width="84" height="72" rx="6" fill="#e2e8f0" stroke={motorOn ? '#16a34a' : '#475569'} strokeWidth="2.4" />
          <rect x="8" y="6" width="68" height="14" rx="2" fill="#334155" />
          {[20, 42, 64].map((cx) => (
            <circle key={cx} cx={cx} cy="13" r="3.2" fill="#cbd5e1" />
          ))}
          {/* Moving armature plunger */}
          <rect
            x="18"
            y={motorOn ? 28 : 24}
            width="48"
            height="22"
            rx="4"
            fill={motorOn ? '#16a34a' : '#64748b'}
            stroke="#0f172a"
            strokeWidth="1.4"
            style={{ transition: 'all 0.14s' }}
          />
          <text x="42" y={motorOn ? 43 : 39} textAnchor="middle" fill="#fff" fontSize="9.5" fontWeight="900" fontFamily="monospace">
            {motorOn ? 'KM1 吸合' : 'KM1 釋放'}
          </text>
          <rect x="8" y="54" width="68" height="12" rx="2" fill="#334155" />
        </g>

        {/* Thermal Overload Relay FR1 */}
        <g transform="translate(20, 140)">
          <rect
            x="0"
            y="0"
            width="84"
            height="48"
            rx="5"
            fill={plant.overloadLatched ? '#fee2e2' : '#cbd5e1'}
            stroke={plant.overloadLatched ? '#dc2626' : '#475569'}
            strokeWidth="2"
          />
          <text x="42" y="15" textAnchor="middle" fill="#0f172a" fontSize="9" fontWeight="800" fontFamily="monospace">
            FR1 熱繼電器
          </text>
          <rect x="10" y="21" width="64" height="9" rx="4" fill="#334155" />
          <rect x="11" y="22" width={(62 * Math.min(100, plant.thermal)) / 100} height="7" rx="3" fill={tempColor} />
          <text x="42" y="42" textAnchor="middle" fill={plant.overloadLatched ? '#b91c1c' : '#334155'} fontSize="8.5" fontWeight="800" fontFamily="monospace">
            {plant.overloadLatched ? '⚠ TRIP 跳脫' : `${Math.round(plant.thermal)}°C 正常`}
          </text>
        </g>

        {/* Right Side Pilot Lamps inside Panel */}
        <g transform="translate(116, 56)">
          <rect x="0" y="0" width="58" height="132" rx="6" fill="#0f172a" stroke="#334155" strokeWidth="1.4" />
          <circle cx="29" cy="30" r="14" fill={motorOn ? '#22c55e' : '#14532d'} stroke="#475569" strokeWidth="2" />
          {motorOn && <circle cx="29" cy="30" r="20" fill="#22c55e" opacity="0.28" />}
          <text x="29" y="56" textAnchor="middle" fill={motorOn ? '#4ade80' : '#94a3b8'} fontSize="9" fontWeight="800" fontFamily="monospace">
            RUN
          </text>
          <circle cx="29" cy="90" r="14" fill={faultLamp ? '#ef4444' : '#450a0a'} stroke="#475569" strokeWidth="2" />
          {faultLamp && <circle cx="29" cy="90" r="21" fill="#ef4444" opacity="0.34" />}
          <text x="29" y="116" textAnchor="middle" fill={faultLamp ? '#fca5a5' : '#94a3b8'} fontSize="9" fontWeight="800" fontFamily="monospace">
            FAULT
          </text>
        </g>
      </g>

      {/* Armored 3-phase cable from panel to motor */}
      <path
        d="M226,184 C264,184 268,214 316,214"
        fill="none"
        stroke={motorOn ? '#16a34a' : '#475569'}
        strokeWidth="6"
        strokeDasharray={motorOn ? '10 6' : undefined}
      />

      {/* 2.5D Industrial Induction Motor + Spinning Cooling Fan & Coupling */}
      <g transform="translate(302, 74)">
        {/* Heavy cast iron baseplate */}
        <polygon points="10,162 214,162 238,184 -10,184" fill="#334155" stroke="#0f172a" strokeWidth="2" />
        {/* Stator housing with cooling fins */}
        <rect x="26" y="42" width="166" height="114" rx="18" fill={`url(#md-shell-${uid})`} stroke="#0f172a" strokeWidth="2.4" />
        {[56, 70, 84, 98, 112, 126, 140].map((fy) => (
          <line key={fy} x1="42" y1={fy} x2="176" y2={fy} stroke="#93c5fd" strokeWidth="2" opacity="0.45" />
        ))}
        {/* Terminal box on top */}
        <rect x="82" y="14" width="54" height="30" rx="5" fill="#1e40af" stroke="#0f172a" strokeWidth="2" />
        <text x="109" y="33" textAnchor="middle" fill="#dbeafe" fontSize="9.5" fontWeight="800" fontFamily="monospace">
          U·V·W
        </text>
        {/* Front endbell & spinning rotor/pulley */}
        <ellipse cx="204" cy="99" rx="22" ry="52" fill="#1e3a8a" stroke="#0f172a" strokeWidth="2.2" />
        <g transform={`translate(248, 99)`}>
          <rect x="-42" y="-12" width="44" height="24" rx="4" fill="#cbd5e1" stroke="#334155" strokeWidth="1.8" />
          <g transform={`rotate(${plant.rotorAngle})`}>
            <circle cx="14" cy="0" r="34" fill="#e2e8f0" stroke="#0f172a" strokeWidth="2.4" />
            <circle cx="14" cy="0" r="24" fill="#cbd5e1" stroke="#475569" strokeWidth="1.4" />
            {[0, 60, 120, 180, 240, 300].map((deg) => (
              <line
                key={deg}
                x1="14"
                y1="0"
                x2={14 + Math.cos((deg * Math.PI) / 180) * 28}
                y2={Math.sin((deg * Math.PI) / 180) * 28}
                stroke={motorOn ? '#16a34a' : '#334155'}
                strokeWidth="3.2"
                strokeLinecap="round"
              />
            ))}
            <circle cx="14" cy="0" r="7" fill="#0f172a" />
          </g>
        </g>
        {/* Spin direction indicator arrow */}
        {plant.rpm > 80 && (
          <path d="M236,48 A44,44 0 0 1 292,72" fill="none" stroke="#16a34a" strokeWidth="3" strokeLinecap="round" />
        )}
      </g>

      {/* Top-right Live Telemetry HUD */}
      <g transform="translate(432, 16)">
        <rect width="192" height="58" rx="8" fill="#0f172a" stroke={faultLamp ? '#ef4444' : motorOn ? '#22c55e' : '#334155'} strokeWidth="2" />
        <text x="14" y="22" fill="#94a3b8" fontSize="9.5" fontWeight="700" fontFamily="monospace">
          MOTOR SPEED
        </text>
        <text x="178" y="24" textAnchor="end" fill={motorOn ? '#4ade80' : '#e2e8f0'} fontSize="15" fontWeight="900" fontFamily="monospace">
          {Math.round(plant.rpm)} RPM
        </text>
        <rect x="14" y="34" width="164" height="8" rx="4" fill="#1e293b" />
        <rect x="14" y="34" width={(164 * pctRpm) / 100} height="8" rx="4" fill={faultLamp ? '#ef4444' : '#22c55e'} />
        <text x="96" y="53" textAnchor="middle" fill={faultLamp ? '#fca5a5' : motorOn ? '#86efac' : '#94a3b8'} fontSize="9" fontWeight="800" fontFamily="monospace">
          {faultLamp ? '🚨 過載跳脫鎖定（須先解除過載再復歸）' : motorOn ? '● 自保持運轉中' : '○ 待機停止'}
        </text>
      </g>
    </svg>
  );
};

/* ============================================================================
 * 10. L-02: 2.5D Interactive Beverage Vending Machine
 * ============================================================================ */
export const VendingIsoStage: React.FC<{ plant: VendingSimPlant; simState: SimState | null }> = ({
  plant,
  simState,
}) => {
  const vars = simState?.vars || {};
  const bal = Number(vars.balance ?? 0);
  const ready = Boolean(vars.ready_lamp);
  const dispense = Boolean(vars.dispense);

  return (
    <svg viewBox="0 0 640 310" className="sc-iso-svg" aria-label="飲料自動販賣機 2.5D 閉迴路舞台">
      <rect width="640" height="310" fill="#dbeafe" />
      <rect x="0" y="250" width="640" height="60" fill="#94a3b8" />
      <line x1="0" y1="250" x2="640" y2="250" stroke="#475569" strokeWidth="2" />

      {/* 2.5D Vending Cabinet with depth side */}
      <g transform="translate(110, 18)">
        <polygon points="240,0 278,18 278,258 240,248" fill="#991b1b" stroke="#450a0a" strokeWidth="2" />
        <rect x="0" y="0" width="240" height="248" rx="12" fill="#dc2626" stroke="#7f1d1d" strokeWidth="2.6" />
        <rect x="12" y="10" width="216" height="22" rx="5" fill="#7f1d1d" />
        <text x="120" y="25" textAnchor="middle" fill="#fef08a" fontSize="11" fontWeight="900" fontFamily="monospace">
          PLC SMART VENDING · $30 / CAN
        </text>

        {/* Glass Beverage Showcase */}
        <rect x="16" y="40" width="144" height="142" rx="7" fill="#0f172a" stroke="#cbd5e1" strokeWidth="2" />
        {[54, 96, 138].map((ry, ri) => (
          <g key={ry}>
            <line x1="22" y1={ry + 30} x2="154" y2={ry + 30} stroke="#475569" strokeWidth="3" />
            {[28, 58, 88, 118].map((cx, ci) => {
              const colors = ['#38bdf8', '#facc15', '#22c55e', '#f472b6'];
              return (
                <g key={cx} transform={`translate(${cx}, ${ry})`}>
                  <rect width="20" height="28" rx="4" fill={colors[(ri + ci) % 4]} stroke="#e2e8f0" strokeWidth="1" />
                  <rect x="3" y="2" width="14" height="4" rx="1" fill="#e2e8f0" />
                </g>
              );
            })}
          </g>
        ))}

        {/* Coin Acceptor + 7-Segment LCD */}
        <g transform="translate(168, 42)">
          <rect width="60" height="36" rx="5" fill="#020617" stroke={ready ? '#22c55e' : '#334155'} strokeWidth="2" />
          <text x="30" y="25" textAnchor="middle" fill={ready ? '#4ade80' : '#facc15'} fontSize="17" fontWeight="900" fontFamily="monospace">
            ${bal}
          </text>
          {/* Ready lamp */}
          <circle cx="30" cy="56" r="10" fill={ready ? '#22c55e' : '#1e293b'} stroke="#0f172a" strokeWidth="1.8" />
          {ready && <circle cx="30" cy="56" r="15" fill="#22c55e" opacity="0.32" />}
          <text x="30" y="77" textAnchor="middle" fill="#fecaca" fontSize="8.5" fontWeight="800" fontFamily="monospace">
            {ready ? 'READY' : 'WAIT'}
          </text>
          {/* Coin slot */}
          <rect x="16" y="86" width="28" height="32" rx="4" fill="#334155" stroke="#0f172a" strokeWidth="1.6" />
          <rect x="28" y="92" width="4" height="18" rx="1" fill="#020617" />
          {/* Animated falling coin */}
          {plant.coinDropY >= 0 && (
            <g transform={`translate(30, ${84 + (plant.coinDropY / 100) * 30})`}>
              <circle r="9" fill="#facc15" stroke="#b45309" strokeWidth="1.8" />
              <text y="3" textAnchor="middle" fill="#78350f" fontSize="7.5" fontWeight="900" fontFamily="monospace">
                {plant.coinLabel}
              </text>
            </g>
          )}
          {/* Refund tray */}
          <rect
            x="10"
            y="126"
            width="40"
            height="22"
            rx="4"
            fill={plant.refundFlash > 0 ? '#facc15' : '#1e293b'}
            stroke="#0f172a"
            strokeWidth="1.5"
          />
          <text x="30" y="140" textAnchor="middle" fill={plant.refundFlash > 0 ? '#0f172a' : '#94a3b8'} fontSize="8" fontWeight="800" fontFamily="monospace">
            退幣口
          </text>
        </g>

        {/* Pickup Chute & Dropping Can */}
        <rect x="16" y="194" width="144" height="42" rx="6" fill="#020617" stroke="#475569" strokeWidth="2" />
        {(plant.canDropY >= 0 || dispense) && (
          <g transform={`translate(70, ${188 + Math.min(1, Math.max(0, plant.canDropY / 100)) * 22})`}>
            <rect width="36" height="20" rx="5" fill={plant.canColor} stroke="#f8fafc" strokeWidth="1.6" />
            <text x="18" y="13" textAnchor="middle" fill="#0f172a" fontSize="8" fontWeight="900" fontFamily="monospace">
              SODA
            </text>
          </g>
        )}
        <text x="88" y="231" textAnchor="middle" fill="#64748b" fontSize="8.5" fontWeight="700" fontFamily="monospace">
          PUSH · 取貨口
        </text>
      </g>

      {/* Right Status Telemetry Board */}
      <g transform="translate(422, 42)">
        <rect width="194" height="196" rx="10" fill="#0f172a" stroke={ready ? '#22c55e' : '#334155'} strokeWidth="2" />
        <text x="97" y="26" textAnchor="middle" fill="#94a3b8" fontSize="10" fontWeight="800" fontFamily="monospace">
          VENDING TELEMETRY
        </text>
        <text x="97" y="72" textAnchor="middle" fill={ready ? '#4ade80' : '#fbbf24'} fontSize="34" fontWeight="900" fontFamily="monospace">
          ${bal}
        </text>
        <text x="97" y="96" textAnchor="middle" fill={ready ? '#86efac' : '#94a3b8'} fontSize="11" fontWeight="800" fontFamily="monospace">
          {ready ? '● 餘額充足可購買 ($30)' : `尚差 $${Math.max(0, 30 - bal)} 元`}
        </text>
        <line x1="16" y1="114" x2="178" y2="114" stroke="#1e293b" strokeWidth="1.5" />
        <text x="20" y="140" fill="#94a3b8" fontSize="10.5" fontFamily="monospace">已出貨飲料：</text>
        <text x="174" y="140" textAnchor="end" fill="#38bdf8" fontSize="14" fontWeight="900" fontFamily="monospace">
          {plant.cansDispensed} 罐
        </text>
        <text x="20" y="168" fill="#94a3b8" fontSize="10.5" fontFamily="monospace">出料脈波：</text>
        <text x="174" y="168" textAnchor="end" fill={dispense ? '#4ade80' : '#64748b'} fontSize="11" fontWeight="800" fontFamily="monospace">
          {dispense ? 'DISPENSE ON' : 'IDLE'}
        </text>
      </g>
    </svg>
  );
};

/* ============================================================================
 * 11. L-04: 2.5D Railway Level Crossing (Approaching Train + 2s Barrier Delay)
 * ============================================================================ */
export const CrossingIsoStage: React.FC<{ plant: CrossingSimPlant; simState: SimState | null }> = ({
  plant,
  simState,
}) => {
  const vars = simState?.vars || {};
  const bell = Boolean(vars.bell);
  const fA = Boolean(vars.flash_a);
  const fB = Boolean(vars.flash_b);
  const gateDown = Boolean(vars.gate_down);
  const trainPx = (plant.trainX / 100) * 640;
  const bellShake = bell ? Math.sin(plant.bellPhase) * 3 : 0;

  return (
    <svg viewBox="0 0 640 310" className="sc-iso-svg" aria-label="鐵路平交道警示與延遲放桿 2.5D 閉迴路舞台">
      <rect width="640" height="310" fill="#bae6fd" />
      {/* Distant hills & grass */}
      <ellipse cx="140" cy="145" rx="190" ry="48" fill="#86efac" opacity="0.7" />
      <ellipse cx="500" cy="148" rx="220" ry="54" fill="#4ade80" opacity="0.5" />
      <rect x="0" y="142" width="640" height="168" fill="#bbf7d0" />

      {/* Crossing asphalt road (vertical perspective) */}
      <polygon points="246,142 394,142 446,310 194,310" fill="#334155" stroke="#1e293b" strokeWidth="2" />
      <line x1="320" y1="150" x2="320" y2="305" stroke="#facc15" strokeWidth="4" strokeDasharray="14 12" />
      {/* Stop lines */}
      <line x1="208" y1="256" x2="314" y2="256" stroke="#f8fafc" strokeWidth="5" />
      <line x1="326" y1="256" x2="432" y2="256" stroke="#f8fafc" strokeWidth="5" />

      {/* Railway ballast & dual tracks */}
      <rect x="0" y="168" width="640" height="58" fill="#64748b" />
      {Array.from({ length: 24 }).map((_, i) => (
        <rect key={i} x={i * 28 + 4} y="174" width="10" height="46" rx="1" fill="#334155" />
      ))}
      <line x1="0" y1="184" x2="640" y2="184" stroke="#e2e8f0" strokeWidth="4" />
      <line x1="0" y1="208" x2="640" y2="208" stroke="#e2e8f0" strokeWidth="4" />
      {/* Proximity track sensor highlight */}
      <rect x="32" y="220" width="490" height="5" fill={plant.trainX >= 5 && plant.trainX <= 82 ? '#ef4444' : '#94a3b8'} opacity="0.7" />

      {/* Commuter Train */}
      <g transform={`translate(${trainPx - 140}, 118)`}>
        <rect width="176" height="72" rx="12" fill="#1d4ed8" stroke="#0f172a" strokeWidth="2.4" />
        <rect x="0" y="46" width="176" height="10" fill="#facc15" />
        {[14, 52, 90, 128].map((wx) => (
          <rect key={wx} x={wx} y="12" width="30" height="24" rx="4" fill="#dbeafe" stroke="#1e3a8a" strokeWidth="1.4" />
        ))}
        {/* Headlight glow */}
        <circle cx="170" cy="58" r="6" fill="#fef08a" />
        <polygon points="176,54 226,42 226,74 176,62" fill="#fef08a" opacity="0.28" />
        {[28, 66, 114, 152].map((wh) => (
          <circle key={wh} cx={wh} cy="74" r="9" fill="#1e293b" stroke="#94a3b8" strokeWidth="2" />
        ))}
      </g>

      {/* Crossing Signal Post + Alternating Red Flashers + Boom Barrier */}
      <g transform="translate(174, 62)">
        <rect x="16" y="28" width="12" height="176" fill="#334155" stroke="#0f172a" strokeWidth="1.8" />
        {/* Acoustic Bell with ring waves */}
        <g transform={`translate(22, 18) rotate(${bellShake})`}>
          <circle r="10" fill="#94a3b8" stroke="#0f172a" strokeWidth="1.6" />
          {bell && (
            <>
              <path d="M-18,-6 A18,18 0 0 0 -18,6" fill="none" stroke="#ef4444" strokeWidth="2.4" />
              <path d="M18,-6 A18,18 0 0 1 18,6" fill="none" stroke="#ef4444" strokeWidth="2.4" />
            </>
          )}
        </g>
        {/* Crossbuck X */}
        <g transform="translate(22, 54)">
          <rect x="-28" y="-6" width="56" height="12" rx="3" fill="#f8fafc" stroke="#0f172a" strokeWidth="1.6" transform="rotate(34)" />
          <rect x="-28" y="-6" width="56" height="12" rx="3" fill="#f8fafc" stroke="#0f172a" strokeWidth="1.6" transform="rotate(-34)" />
        </g>
        {/* Flash A & Flash B */}
        <rect x="-24" y="84" width="92" height="10" rx="3" fill="#1e293b" />
        <circle cx="-10" cy="89" r="15" fill={fA ? '#ef4444' : '#450a0a'} stroke="#0f172a" strokeWidth="2.2" />
        {fA && <circle cx="-10" cy="89" r="24" fill="#ef4444" opacity="0.34" />}
        <circle cx="54" cy="89" r="15" fill={fB ? '#ef4444' : '#450a0a'} stroke="#0f172a" strokeWidth="2.2" />
        {fB && <circle cx="54" cy="89" r="24" fill="#ef4444" opacity="0.34" />}

        {/* Counterweighted Boom Gate */}
        <g transform={`translate(26, 174) rotate(${plant.gateAngle})`}>
          <rect x="-22" y="-7" width="24" height="14" rx="3" fill="#dc2626" stroke="#0f172a" strokeWidth="1.6" />
          <rect x="0" y="-6" width="212" height="12" rx="3" fill="#facc15" stroke="#0f172a" strokeWidth="1.8" />
          {[20, 56, 92, 128, 164, 194].map((bx) => (
            <rect key={bx} x={bx} y="-5" width="16" height="10" fill="#0f172a" />
          ))}
        </g>
        <circle cx="26" cy="174" r="9" fill="#475569" stroke="#0f172a" strokeWidth="2" />
      </g>

      {/* Top HUD */}
      <g transform="translate(384, 16)">
        <rect width="240" height="58" rx="8" fill="#0f172a" stroke={gateDown ? '#ef4444' : bell ? '#f59e0b' : '#22c55e'} strokeWidth="2" />
        <text x="120" y="23" textAnchor="middle" fill={gateDown ? '#f87171' : bell ? '#fbbf24' : '#4ade80'} fontSize="12" fontWeight="900" fontFamily="monospace">
          {gateDown ? '🚧 柵欄放下 · 嚴禁通行' : bell ? '🔔 列車接近預警（2s 延遲放桿）' : '● 平交道安全暢通'}
        </text>
        <text x="120" y="44" textAnchor="middle" fill="#94a3b8" fontSize="9.5" fontFamily="monospace">
          BELL:{bell ? 'ON' : 'OFF'} · A:{fA ? '●' : '○'} B:{fB ? '●' : '○'} · GATE:{gateDown ? 'DOWN' : 'UP'}
        </text>
      </g>
    </svg>
  );
};

/* ============================================================================
 * 12. L-03: 2.5D Quality Inspection & NG Rejection Conveyor
 * ============================================================================ */
export const InspectLineIsoStage: React.FC<{ plant: InspectLinePlant; simState: SimState | null }> = ({
  plant,
  simState,
}) => {
  const vars = simState?.vars || {};
  const pusher = Boolean(vars.pusher);
  const ngLamp = Boolean(vars.ng_lamp);
  const okCount = Number(vars.ok_count ?? 0);
  const ngCount = Number(vars.ng_count ?? 0);

  return (
    <svg viewBox="0 0 640 310" className="sc-iso-svg" aria-label="產線不良品檢料剔除 2.5D 閉迴路舞台">
      <rect width="640" height="310" fill="#e2e8f0" />

      {/* NG Reject Chute (downward branch) */}
      <polygon points="310,180 374,180 398,292 292,292" fill="#fee2e2" stroke="#dc2626" strokeWidth="2" />
      <text x="345" y="280" textAnchor="middle" fill="#b91c1c" fontSize="11" fontWeight="900" fontFamily="monospace">
        NG 剔除區 ({ngCount})
      </text>

      {/* Main Conveyor Frame */}
      <rect x="24" y="136" width="560" height="48" rx="12" fill="#1e293b" stroke="#0f172a" strokeWidth="2.4" />
      <rect x="34" y="144" width="540" height="32" rx="6" fill="#334155" />
      {Array.from({ length: 22 }).map((_, i) => (
        <rect key={i} x={38 + ((i * 24 + plant.beltOffset) % 528)} y="146" width="4" height="28" fill="#475569" />
      ))}

      {/* OK Collection Bin (right) */}
      <rect x="576" y="128" width="54" height="72" rx="6" fill="#dcfce7" stroke="#16a34a" strokeWidth="2" />
      <text x="603" y="160" textAnchor="middle" fill="#15803d" fontSize="10.5" fontWeight="900" fontFamily="monospace">
        OK
      </text>
      <text x="603" y="182" textAnchor="middle" fill="#15803d" fontSize="15" fontWeight="900" fontFamily="monospace">
        {okCount}
      </text>

      {/* Height Laser Gate + Weight Scale Pad at center (x=310..366) */}
      <rect x="314" y="76" width="52" height="14" rx="4" fill="#0f172a" />
      <line x1="340" y1="90" x2="340" y2="144" stroke={ngLamp ? '#ef4444' : '#38bdf8'} strokeWidth="2.5" strokeDasharray="4 3" />
      <rect x="316" y="176" width="48" height="10" rx="2" fill="#0ea5e9" stroke="#0f172a" strokeWidth="1.2" />
      <text x="340" y="70" textAnchor="middle" fill="#334155" fontSize="9.5" fontWeight="800" fontFamily="monospace">
        高度光電＋磅秤檢料站
      </text>

      {/* Pneumatic Reject Pusher (top side pushing down into NG chute) */}
      <g transform="translate(324, 92)">
        <rect x="0" y="0" width="32" height="30" rx="4" fill="#475569" stroke="#0f172a" strokeWidth="1.8" />
        <rect x="11" y="30" width="10" height={12 + plant.pusherPos * 34} fill="#cbd5e1" stroke="#334155" strokeWidth="1.4" />
        <rect
          x="2"
          y={40 + plant.pusherPos * 34}
          width="28"
          height="9"
          rx="2"
          fill={pusher ? '#ef4444' : '#64748b'}
          stroke="#0f172a"
          strokeWidth="1.4"
        />
      </g>

      {/* Cartons moving along conveyor or kicked into NG chute */}
      {plant.items.map((it) => {
        const x = it.rejected ? 324 : 36 + (it.pos / 100) * 518;
        const y = it.rejected ? 156 + (it.sidePos / 100) * 100 : it.defect === 'height' ? 114 : 126;
        const h = it.defect === 'height' ? 42 : it.defect === 'weight' ? 24 : 30;
        const fill = it.defect === 'ok' ? '#f59e0b' : it.defect === 'height' ? '#ef4444' : '#a855f7';
        const tag = it.defect === 'ok' ? 'OK' : it.defect === 'height' ? 'HI!' : 'WT!';
        return (
          <g key={it.id} transform={`translate(${x}, ${y})`}>
            <rect width="34" height={h} rx="4" fill={fill} stroke="#0f172a" strokeWidth="1.8" />
            <text x="17" y={h / 2 + 4} textAnchor="middle" fill="#fff" fontSize="9.5" fontWeight="900" fontFamily="monospace">
              {tag}
            </text>
          </g>
        );
      })}

      {/* Top HUD */}
      <g transform="translate(24, 16)">
        <rect width="234" height="52" rx="8" fill="#0f172a" stroke={ngLamp ? '#ef4444' : '#22c55e'} strokeWidth="2" />
        <text x="14" y="22" fill="#4ade80" fontSize="11.5" fontWeight="900" fontFamily="monospace">
          OK 良品：{okCount}
        </text>
        <text x="124" y="22" fill="#f87171" fontSize="11.5" fontWeight="900" fontFamily="monospace">
          NG 剔除：{ngCount}
        </text>
        <text x="14" y="41" fill="#94a3b8" fontSize="9.5" fontFamily="monospace">
          {ngLamp ? '⚠ 檢出異常！氣缸剔除中' : '● 產線連續檢料監測中'}
        </text>
      </g>
    </svg>
  );
};

/* ============================================================================
 * 13. L-01: 2.5D Smart PIR Corridor Light (3s TOF Countdown Ring)
 * ============================================================================ */
export const CorridorPirIsoStage: React.FC<{ plant: CorridorPirPlant; simState: SimState | null }> = ({
  plant,
  simState,
}) => {
  const vars = simState?.vars || {};
  const lampOn = Boolean(vars.hall_lamp);
  const pir = Boolean(simState?.inputImage?.pir);
  const tofEt = Number(simState?.fbs?.off_timer?.ET ?? 0);
  const remaining = lampOn && !pir && !plant.manualOn ? Math.max(0, (3000 - tofEt) / 1000) : 0;
  const pct = remaining > 0 ? (remaining / 3) * 100 : lampOn ? 100 : 0;
  const pedPx = 44 + (plant.pedX / 100) * 552;

  return (
    <svg viewBox="0 0 640 310" className="sc-iso-svg" aria-label="人體感應走廊燈 TOF 3 秒 2.5D 閉迴路舞台">
      {/* Dark hallway background warming smoothly when lamp turns ON */}
      <rect width="640" height="310" fill="#0f172a" />
      <rect width="640" height="310" fill="#fef3c7" opacity={plant.lampGlow * 0.85} />
      {/* Floor & perspective walls */}
      <polygon points="0,236 640,236 640,310 0,310" fill={lampOn ? '#cbd5e1' : '#1e293b'} />
      <line x1="0" y1="236" x2="640" y2="236" stroke="#475569" strokeWidth="2.5" />

      {/* Warm illumination cone */}
      {plant.lampGlow > 0.05 && (
        <polygon points="282,42 96,260 544,260 358,42" fill="#facc15" opacity={plant.lampGlow * 0.32} />
      )}
      {/* Ceiling Fixture */}
      <rect x="272" y="14" width="96" height="14" rx="4" fill="#334155" />
      <ellipse cx="320" cy="34" rx="34" ry="13" fill={lampOn ? '#facc15' : '#475569'} stroke="#0f172a" strokeWidth="2" />

      {/* PIR Sensor & Active Detection Cone */}
      <g transform="translate(320, 48)">
        {pir && <polygon points="0,4 -116,188 116,188" fill="#22c55e" opacity="0.22" />}
        <rect x="-26" y="-2" width="52" height="16" rx="5" fill={pir ? '#16a34a' : '#334155'} stroke="#0f172a" strokeWidth="1.4" />
        <text x="0" y="9" textAnchor="middle" fill="#fff" fontSize="9" fontWeight="900" fontFamily="monospace">
          PIR {pir ? 'ON' : 'OFF'}
        </text>
      </g>

      {/* Animated Pedestrian */}
      {plant.pedX >= 0 && (
        <g transform={`translate(${pedPx}, 148)`}>
          <circle cx="0" cy="14" r="13" fill="#0ea5e9" stroke="#0f172a" strokeWidth="2" />
          <rect x="-12" y="29" width="24" height="38" rx="8" fill="#2563eb" stroke="#0f172a" strokeWidth="2" />
          <line x1="-5" y1="67" x2="-10" y2="92" stroke="#1e293b" strokeWidth="5" strokeLinecap="round" />
          <line x1="5" y1="67" x2="10" y2="92" stroke="#1e293b" strokeWidth="5" strokeLinecap="round" />
        </g>
      )}

      {/* TOF Countdown HUD */}
      <g transform="translate(22, 18)">
        <rect width="206" height="64" rx="8" fill="#0f172a" stroke={lampOn ? '#facc15' : '#334155'} strokeWidth="2" />
        <text x="14" y="24" fill={lampOn ? '#fde047' : '#94a3b8'} fontSize="11.5" fontWeight="900" fontFamily="monospace">
          {plant.manualOn ? '💡 手動常亮模式' : lampOn ? '💡 走廊燈 ON' : '● 走廊燈 OFF（省電）'}
        </text>
        <rect x="14" y="34" width="178" height="9" rx="4" fill="#1e293b" />
        <rect x="14" y="34" width={(178 * pct) / 100} height="9" rx="4" fill={pir ? '#22c55e' : '#facc15'} />
        <text x="14" y="56" fill="#cbd5e1" fontSize="9.5" fontFamily="monospace">
          {remaining > 0 ? `TOF 延遲關燈倒數：${remaining.toFixed(1)} s` : pir ? '偵測到人員移動（計時重置）' : '待機感測中'}
        </text>
      </g>
    </svg>
  );
};

/* ============================================================================
 * 14. B-06: 2.5D Two-Way Staircase Switch (XOR Corridor Lighting)
 * ============================================================================ */
export const Stairs2WayIsoStage: React.FC<{ plant: Stairs2WayPlant; simState: SimState | null }> = ({
  plant,
  simState,
}) => {
  const vars = simState?.vars || {};
  const lampOn = Boolean(vars.hall_lamp);
  const t = plant.walkerPos / 100;
  const wx = 84 + t * 448;
  const wy = 238 - t * 112;

  return (
    <svg viewBox="0 0 640 310" className="sc-iso-svg" aria-label="樓梯雙控開關 XOR 2.5D 閉迴路舞台">
      <rect width="640" height="310" fill="#0f172a" />
      <rect width="640" height="310" fill="#fef9c3" opacity={plant.lampGlow * 0.88} />

      {/* Warm Ceiling Light Cone */}
      {plant.lampGlow > 0.05 && (
        <polygon points="286,36 74,274 566,274 354,36" fill="#facc15" opacity={plant.lampGlow * 0.34} />
      )}
      <rect x="278" y="10" width="84" height="12" rx="4" fill="#334155" />
      <ellipse cx="320" cy="28" rx="30" ry="12" fill={lampOn ? '#facc15' : '#64748b'} stroke="#0f172a" strokeWidth="2" />

      {/* 2.5D Staircase Geometry */}
      <path
        d="M36,268 L142,268 L142,246 L202,246 L202,224 L262,224 L262,202 L322,202 L322,180 L382,180 L382,158 L442,158 L442,136 L604,136 L604,310 L36,310 Z"
        fill="#475569"
        stroke="#0f172a"
        strokeWidth="2.4"
      />

      {/* 1F Wall Switch Box */}
      <g transform="translate(52, 184)">
        <rect width="68" height="44" rx="6" fill={plant.swDown ? '#16a34a' : '#1e293b'} stroke="#0f172a" strokeWidth="2" />
        <text x="34" y="18" textAnchor="middle" fill="#fff" fontSize="10" fontWeight="900" fontFamily="monospace">
          1F 開關
        </text>
        <text x="34" y="34" textAnchor="middle" fill="#fde047" fontSize="10.5" fontWeight="900" fontFamily="monospace">
          {plant.swDown ? 'ON (1)' : 'OFF (0)'}
        </text>
      </g>

      {/* 2F Wall Switch Box */}
      <g transform="translate(514, 56)">
        <rect width="68" height="44" rx="6" fill={plant.swUp ? '#16a34a' : '#1e293b'} stroke="#0f172a" strokeWidth="2" />
        <text x="34" y="18" textAnchor="middle" fill="#fff" fontSize="10" fontWeight="900" fontFamily="monospace">
          2F 開關
        </text>
        <text x="34" y="34" textAnchor="middle" fill="#fde047" fontSize="10.5" fontWeight="900" fontFamily="monospace">
          {plant.swUp ? 'ON (1)' : 'OFF (0)'}
        </text>
      </g>

      {/* Resident walking stairs */}
      <g transform={`translate(${wx}, ${wy - 48})`}>
        <circle cx="0" cy="10" r="10" fill="#38bdf8" stroke="#0f172a" strokeWidth="1.8" />
        <rect x="-9" y="21" width="18" height="26" rx="6" fill="#0284c7" stroke="#0f172a" strokeWidth="1.8" />
      </g>

      {/* XOR Logic HUD */}
      <g transform="translate(22, 16)">
        <rect width="224" height="54" rx="8" fill="#0f172a" stroke={lampOn ? '#facc15' : '#334155'} strokeWidth="2" />
        <text x="14" y="22" fill={lampOn ? '#fde047' : '#94a3b8'} fontSize="11.5" fontWeight="900" fontFamily="monospace">
          {lampOn ? '💡 走廊燈 ON（兩開關不同）' : '● 走廊燈 OFF（兩開關相同）'}
        </text>
        <text x="14" y="42" fill="#cbd5e1" fontSize="10" fontFamily="monospace">
          {plant.swDown ? '1' : '0'} XOR {plant.swUp ? '1' : '0'} = {lampOn ? '1' : '0'}
        </text>
      </g>
    </svg>
  );
};
