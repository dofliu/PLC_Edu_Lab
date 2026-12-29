import React, { useMemo } from 'react';
import type { PlcSim } from '../hooks/usePlcSim';
import type { PlcVariable } from '../types/plc';
import { describeControl, type StationControl } from '../utils/ioStation';

interface Props {
  sim: PlcSim;
  variables: PlcVariable[];
  /** 開啟後，彈回式按鈕也會停在按下的位置，方便同時按兩顆 */
  latch: boolean;
}

const Control: React.FC<{ ctl: StationControl; on: boolean; sim: PlcSim; latch: boolean }> = ({ ctl, on, sim, latch }) => {
  // 暫停時沒有掃描會讀走按下的訊號，所以改成按一下切換，等單步掃描來讀
  const toggles = ctl.kind === 'switch' || latch || !sim.running;
  const knob = ctl.kind === 'switch' && ctl.tone !== 'trip';
  const down = () => (toggles ? sim.setInput(ctl.name, !on) : sim.press(ctl.name));
  const up = () => {
    if (!toggles) sim.release(ctl.name);
  };
  return (
    <button
      type="button"
      disabled={!sim.loaded}
      className={`cs-btn ${ctl.tone} ${knob ? 'knob' : ''} ${on ? 'on' : ''}`}
      aria-pressed={on}
      aria-label={`${ctl.name} ${ctl.label}`}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        down();
      }}
      onPointerUp={up}
      onPointerCancel={up}
      onBlur={up}
      onKeyDown={(e) => {
        if (e.key !== ' ' && e.key !== 'Enter') return;
        e.preventDefault();
        if (!e.repeat) down();
      }}
      onKeyUp={(e) => {
        if (e.key === ' ' || e.key === 'Enter') up();
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <span className="cs-ring" aria-hidden="true">
        <i />
      </span>
      <strong>{ctl.name}</strong>
      <span className="cs-label">{ctl.label}</span>
    </button>
  );
};

export const ControlStation: React.FC<Props> = ({ sim, variables, latch }) => {
  const comments = useMemo(() => new Map(variables.map((v) => [v.name, v.comment || ''])), [variables]);
  // 程式還在編譯時先照點位表畫出按鈕，載入完成才能按，版面不會跳動
  const inputs = useMemo(
    () =>
      sim.schema.length > 0 ? sim.schema.filter((v) => v.section === 'input') : variables.filter((v) => v.dir === 'VAR_INPUT'),
    [sim.schema, variables]
  );
  const controls = useMemo(
    () => inputs.filter((v) => v.type === 'BOOL').map((v) => describeControl(v.name, comments.get(v.name))),
    [inputs, comments]
  );
  const numbers = inputs.filter((v) => v.type !== 'BOOL');
  const current = (name: string) => (name in sim.inputs ? sim.inputs[name] : sim.state?.vars[name]);

  if (inputs.length === 0) {
    return (
      <section className="ws-dock empty" aria-label="操作盒">
        <p>{sim.state ? '這支程式沒有輸入點位。' : '程式可以執行之後，按鈕會出現在這裡。'}</p>
      </section>
    );
  }

  return (
    <section
      className={`ws-dock ${inputs.length > 4 ? 'many' : ''}`}
      style={{ '--n': inputs.length } as React.CSSProperties}
      aria-label="操作盒"
    >
      {controls.map((ctl) => (
        <Control key={ctl.name} ctl={ctl} on={Boolean(current(ctl.name))} sim={sim} latch={latch} />
      ))}
      {numbers.map((v) => (
        <label key={v.name} className="cs-num">
          <input
            type="number"
            disabled={!sim.loaded}
            inputMode="decimal"
            value={Number(current(v.name) ?? 0)}
            onChange={(e) => sim.setInput(v.name, Number(e.target.value))}
          />
          <strong>{v.name}</strong>
          <span className="cs-label">{(comments.get(v.name) || v.type).replace(/[（(].*$/, '')}</span>
        </label>
      ))}
    </section>
  );
};
