import React from 'react';
import type { TwinSceneProps } from './TwinScenes';

const Pills: React.FC<{
  names: string[];
  state: TwinSceneProps['simState'];
  pending: TwinSceneProps['pendingInputs'];
  onSetInput: TwinSceneProps['onSetInput'];
}> = ({ names, state, pending, onSetInput }) => {
  if (names.length === 0) return null;
  return (
    <div className="lt-float-inputs">
      {names.map((name) => {
        const val = Boolean(name in pending ? pending[name] : state?.inputImage?.[name]);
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

/* ==================== 12. Stairs / Corridor Light (B-06, L-01) ==================== */
export const StairsLightScene: React.FC<TwinSceneProps> = ({ simState, pendingInputs, onSetInput, hideBoolPills }) => {
  const vars = simState?.vars || {};
  const lampOn = Boolean(vars.hall_lamp ?? vars.lamp);
  const pir = Boolean('pir' in pendingInputs ? pendingInputs.pir : simState?.inputImage?.pir);
  const swDown = Boolean('sw_down' in pendingInputs ? pendingInputs.sw_down : simState?.inputImage?.sw_down);
  const swUp = Boolean('sw_up' in pendingInputs ? pendingInputs.sw_up : simState?.inputImage?.sw_up);
  const inputs = Object.keys(simState?.inputImage || {}).slice(0, 4);

  return (
    <div className="lt-scene-wrap">
      <svg viewBox="0 0 380 185" className="lt-scene-svg" aria-label="走廊樓梯燈實景">
        <rect width="380" height="185" fill={lampOn ? '#fef9c3' : '#1e293b'} style={{ transition: 'fill 0.25s' }} />
        {/* Staircase steps */}
        <path
          d="M28,162 L92,162 L92,142 L134,142 L134,122 L176,122 L176,102 L218,102 L218,82 L350,82 L350,185 L28,185 Z"
          fill="#475569"
          stroke="#0f172a"
          strokeWidth="2"
        />
        {/* Ceiling lamp + light cone */}
        {lampOn && <polygon points="180,26 110,162 290,162 210,26" fill="rgba(250,204,21,0.34)" />}
        <rect x="174" y="6" width="42" height="10" rx="3" fill="#334155" />
        <ellipse cx="195" cy="20" rx="16" ry="10" fill={lampOn ? '#facc15' : '#64748b'} stroke="#0f172a" strokeWidth="1.6" />
        {pir && (
          <path d="M276,22 L240,82 L320,82 Z" fill="rgba(34,197,94,0.28)" />
        )}
        {/* PIR or wall switches indicators */}
        {simState?.inputImage?.pir !== undefined ? (
          <g transform="translate(260, 12)">
            <rect width="32" height="12" rx="4" fill={pir ? '#22c55e' : '#334155'} />
            <text x="16" y="9" textAnchor="middle" fill="#fff" fontSize="8" fontWeight="800" fontFamily="monospace">PIR</text>
          </g>
        ) : (
          <>
            <g transform="translate(46, 128)">
              <rect width="36" height="22" rx="4" fill={swDown ? '#16a34a' : '#334155'} stroke="#0f172a" strokeWidth="1.3" />
              <text x="18" y="14" textAnchor="middle" fill="#fff" fontSize="9" fontWeight="800" fontFamily="monospace">1F {swDown ? 'ON' : 'OF'}</text>
            </g>
            <g transform="translate(292, 48)">
              <rect width="36" height="22" rx="4" fill={swUp ? '#16a34a' : '#334155'} stroke="#0f172a" strokeWidth="1.3" />
              <text x="18" y="14" textAnchor="middle" fill="#fff" fontSize="9" fontWeight="800" fontFamily="monospace">2F {swUp ? 'ON' : 'OF'}</text>
            </g>
          </>
        )}
        <g transform="translate(14, 12)">
          <rect width="124" height="24" rx="6" fill="#0f172a" />
          <text x="62" y="16" textAnchor="middle" fill={lampOn ? '#fde047' : '#94a3b8'} fontSize="10.5" fontWeight="800" fontFamily="monospace">
            {lampOn ? '💡 LAMP ON 亮燈' : '● LAMP OFF 熄滅'}
          </text>
        </g>
      </svg>
      {!hideBoolPills && <Pills names={inputs} state={simState} pending={pendingInputs} onSetInput={onSetInput} />}
    </div>
  );
};

/* ==================== 13. Vending Machine (L-02) ==================== */
export const VendingScene: React.FC<TwinSceneProps> = ({ simState, pendingInputs, onSetInput, hideBoolPills }) => {
  const vars = simState?.vars || {};
  const bal = Number(vars.balance ?? 0);
  const ready = Boolean(vars.ready_lamp);
  const dispense = Boolean(vars.dispense);
  const inputs = Object.keys(simState?.inputImage || {}).slice(0, 4);

  return (
    <div className="lt-scene-wrap">
      <svg viewBox="0 0 380 185" className="lt-scene-svg" aria-label="自動販賣機實景">
        <rect width="380" height="185" fill="#e2e8f0" />
        {/* Machine body */}
        <rect x="86" y="12" width="144" height="162" rx="10" fill="#dc2626" stroke="#7f1d1d" strokeWidth="2.4" />
        {/* Display window with cans */}
        <rect x="102" y="26" width="84" height="92" rx="6" fill="#0f172a" stroke="#94a3b8" strokeWidth="1.6" />
        {[42, 72, 102].map((ry, ri) => (
          <g key={ry}>
            {[112, 134, 156].map((cx, ci) => (
              <rect
                key={cx}
                x={cx}
                y={ry}
                width="16"
                height="20"
                rx="3"
                fill={['#38bdf8', '#facc15', '#22c55e'][(ri + ci) % 3]}
              />
            ))}
          </g>
        ))}
        {/* Coin / LCD side panel */}
        <rect x="192" y="28" width="32" height="26" rx="4" fill="#0f172a" />
        <text x="208" y="45" textAnchor="middle" fill={ready ? '#4ade80' : '#facc15'} fontSize="12" fontWeight="900" fontFamily="monospace">
          ${bal}
        </text>
        <circle cx="208" cy="70" r="8" fill={ready ? '#22c55e' : '#334155'} stroke="#0f172a" strokeWidth="1.2" />
        <rect x="201" y="88" width="14" height="22" rx="3" fill="#475569" stroke="#0f172a" />
        {/* Pickup chute */}
        <rect x="102" y="132" width="84" height="28" rx="5" fill="#1e293b" stroke="#0f172a" strokeWidth="1.6" />
        {dispense && (
          <rect x="132" y="138" width="24" height="16" rx="3" fill="#38bdf8" stroke="#e0f2fe" strokeWidth="1.2" />
        )}
        {/* Right HUD */}
        <g transform="translate(248, 30)">
          <rect width="118" height="106" rx="8" fill="#0f172a" stroke={ready ? '#22c55e' : '#334e6f'} strokeWidth="1.6" />
          <text x="59" y="22" textAnchor="middle" fill="#94a3b8" fontSize="9.5" fontWeight="700" fontFamily="monospace">PRICE $30</text>
          <text x="59" y="54" textAnchor="middle" fill={ready ? '#4ade80' : '#fbbf24'} fontSize="22" fontWeight="900" fontFamily="monospace">
            ${bal}
          </text>
          <text x="59" y="84" textAnchor="middle" fill={dispense ? '#38bdf8' : ready ? '#4ade80' : '#94a3b8'} fontSize="10.5" fontWeight="800" fontFamily="monospace">
            {dispense ? '📦 出貨中!' : ready ? '● 可購買' : '請投幣'}
          </text>
        </g>
      </svg>
      {!hideBoolPills && <Pills names={inputs} state={simState} pending={pendingInputs} onSetInput={onSetInput} />}
    </div>
  );
};

/* ==================== 14. Railway Level Crossing (L-04) ==================== */
export const CrossingScene: React.FC<TwinSceneProps> = ({ simState, pendingInputs, onSetInput, hideBoolPills }) => {
  const vars = simState?.vars || {};
  const bell = Boolean(vars.bell);
  const fA = Boolean(vars.flash_a);
  const fB = Boolean(vars.flash_b);
  const gateDown = Boolean(vars.gate_down);
  const trainNear = Boolean('train_near' in pendingInputs ? pendingInputs.train_near : simState?.inputImage?.train_near);
  const inputs = Object.keys(simState?.inputImage || {}).slice(0, 4);

  return (
    <div className="lt-scene-wrap">
      <svg viewBox="0 0 380 185" className="lt-scene-svg" aria-label="鐵路平交道警示實景">
        <rect width="380" height="185" fill="#bae6fd" />
        {/* Railway gravel track & road */}
        <rect x="0" y="128" width="380" height="57" fill="#475569" />
        <line x1="0" y1="146" x2="380" y2="146" stroke="#cbd5e1" strokeWidth="4" />
        <line x1="0" y1="162" x2="380" y2="162" stroke="#cbd5e1" strokeWidth="4" />
        {[12, 42, 72, 102, 132, 162, 192, 222, 252, 282, 312, 342].map((sx) => (
          <rect key={sx} x={sx} y="142" width="10" height="24" fill="#334155" />
        ))}
        {/* Train silhouette when approaching */}
        {trainNear && (
          <g transform="translate(230, 92)">
            <rect width="124" height="52" rx="8" fill="#1d4ed8" stroke="#0f172a" strokeWidth="2" />
            <rect x="10" y="10" width="28" height="20" rx="3" fill="#dbeafe" />
            <rect x="46" y="10" width="28" height="20" rx="3" fill="#dbeafe" />
            <rect x="82" y="10" width="28" height="20" rx="3" fill="#dbeafe" />
            <circle cx="8" cy="40" r="4" fill="#fef08a" />
          </g>
        )}
        {/* Crossing pole & X crossbuck */}
        <rect x="82" y="42" width="10" height="106" fill="#334155" />
        <g transform="translate(87, 36)">
          <rect x="-24" y="-6" width="48" height="12" rx="3" fill="#f8fafc" stroke="#0f172a" strokeWidth="1.5" transform="rotate(35)" />
          <rect x="-24" y="-6" width="48" height="12" rx="3" fill="#f8fafc" stroke="#0f172a" strokeWidth="1.5" transform="rotate(-35)" />
        </g>
        {/* Alternating flashing red lights */}
        <circle cx="62" cy="70" r="13" fill={fA ? '#ef4444' : '#450a0a'} stroke="#0f172a" strokeWidth="2" />
        {fA && <circle cx="62" cy="70" r="20" fill="#ef4444" opacity="0.35" />}
        <circle cx="112" cy="70" r="13" fill={fB ? '#ef4444' : '#450a0a'} stroke="#0f172a" strokeWidth="2" />
        {fB && <circle cx="112" cy="70" r="20" fill="#ef4444" opacity="0.35" />}
        {/* Boom barrier rotating down */}
        <g transform={`translate(94, 118) rotate(${gateDown ? 0 : -72})`} style={{ transition: 'transform 0.4s ease' }}>
          <rect x="0" y="-5" width="136" height="10" rx="3" fill="#facc15" stroke="#0f172a" strokeWidth="1.5" />
          {[18, 52, 86, 116].map((bx) => (
            <rect key={bx} x={bx} y="-4" width="14" height="8" fill="#0f172a" />
          ))}
        </g>
        {/* Bell HUD */}
        <g transform="translate(148, 14)">
          <rect width="166" height="32" rx="7" fill="#0f172a" stroke={bell ? '#ef4444' : '#334e6f'} strokeWidth="1.6" />
          <text x="83" y="20" textAnchor="middle" fill={bell ? '#f87171' : '#94a3b8'} fontSize="11" fontWeight="800" fontFamily="monospace">
            {gateDown ? '🚧 柵欄放下 · 警鈴響' : bell ? '🔔 列車接近預警中!' : '● 平交道暢通'}
          </text>
        </g>
      </svg>
      {!hideBoolPills && <Pills names={inputs} state={simState} pending={pendingInputs} onSetInput={onSetInput} />}
    </div>
  );
};
