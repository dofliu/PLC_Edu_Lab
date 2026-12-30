import React, { useMemo, useState } from 'react';
import type { PlcSim } from '../hooks/usePlcSim';
import type { PlcVariable } from '../types/plc';
import { commentsOf } from '../utils/points';
import { clockMs, clockText, describeControl, isClock, type StationControl } from '../utils/ioStation';
import { tr } from '../i18n';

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

/** 24 小時制的時刻，打完整才送出。瀏覽器的 time 欄位會跟著系統變成 12 小時制，和題目寫法對不上 */
const ClockInput: React.FC<{ ms: number; disabled: boolean; onSet: (ms: number) => void }> = ({ ms, disabled, onSet }) => {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      type="text"
      maxLength={5}
      placeholder="18:00"
      disabled={disabled}
      value={draft ?? clockText(ms).slice(0, 5)}
      onChange={(e) => {
        setDraft(e.target.value);
        if (/^([01]?\d|2[0-3]):[0-5]\d$/.test(e.target.value)) onSet(clockMs(e.target.value));
      }}
      onBlur={() => setDraft(null)}
    />
  );
};

/** 機台感測器的目前讀值。預設由機台送出；改成手動後，感測器會變成可以切換的開關 */
const SensorBar: React.FC<{ sim: PlcSim; sensors: { name: string; type: string }[]; comments: Map<string, string> }> = ({ sim, sensors, comments }) => (
  <div className="cs-sensors" role="group" aria-label={tr('機台感測器')}>
    <p>{sim.autoSense ? tr('感測器由機台送出') : tr('感測器由你切換')}</p>
    {sim.autoSense && (
      <ul>
        {sensors.map(({ name, type }) => {
          const v = sim.state?.vars[name];
          return (
            <li key={name} className={v === true ? 'on' : ''} title={comments.get(name)}>
              {typeof v === 'boolean' ? <i aria-hidden="true" /> : null}
              {name}
              {typeof v === 'boolean' ? <span className="sr-only">{v ? ' TRUE' : ' FALSE'}</span> : <b>{typeof v === 'number' && isClock(type) ? clockText(v) : String(v ?? '')}</b>}
            </li>
          );
        })}
      </ul>
    )}
    <button type="button" disabled={!sim.loaded} onClick={() => sim.setAutoSense(!sim.autoSense)}>
      {sim.autoSense ? tr('改成手動') : tr('交還機台')}
    </button>
  </div>
);

export const ControlStation: React.FC<Props> = ({ sim, variables, latch }) => {
  const comments = useMemo(() => commentsOf(variables), [variables]);
  // 程式還在編譯時先照點位表畫出按鈕，載入完成才能按，版面不會跳動
  const inputs = useMemo(
    () =>
      sim.schema.length > 0 ? sim.schema.filter((v) => v.section === 'input') : variables.filter((v) => v.dir === 'VAR_INPUT'),
    [sim.schema, variables]
  );
  const sensors = inputs.filter((v) => sim.sensors.includes(v.name));
  const operated = useMemo(
    () => (sim.autoSense ? inputs.filter((v) => !sim.sensors.includes(v.name)) : inputs),
    [inputs, sim.autoSense, sim.sensors]
  );
  const controls = useMemo(
    () => operated.filter((v) => v.type === 'BOOL').map((v) => describeControl(v.name, comments.get(v.name))),
    [operated, comments]
  );
  const numbers = operated.filter((v) => v.type !== 'BOOL');
  const current = (name: string) => (name in sim.inputs ? sim.inputs[name] : sim.state?.vars[name]);

  if (inputs.length === 0) {
    return (
      <section className="ws-dock empty" aria-label={tr('操作盒')}>
        <p>{sim.state ? tr('這支程式沒有輸入點位。') : tr('程式可以執行之後，按鈕會出現在這裡。')}</p>
      </section>
    );
  }

  return (
    <section className="ws-dock" aria-label={tr('操作盒')}>
      {sensors.length > 0 && <SensorBar sim={sim} sensors={sensors} comments={comments} />}
      {operated.length > 0 && (
        <div
          className={`cs-pad ${operated.length > 4 ? 'many' : ''} ${operated.length === 5 || operated.length === 6 ? 'trio' : ''}`}
          style={{ '--n': operated.length } as React.CSSProperties}
        >
          {controls.map((ctl) => (
            <Control key={ctl.name} ctl={ctl} on={Boolean(current(ctl.name))} sim={sim} latch={latch} />
          ))}
          {numbers.map((v) => (
            <label key={v.name} className="cs-num">
              {isClock(v.type) ? (
                <ClockInput disabled={!sim.loaded} ms={Number(current(v.name) ?? 0)} onSet={(ms) => sim.setInput(v.name, ms)} />
              ) : (
                <input
                  type="number"
                  disabled={!sim.loaded}
                  inputMode="decimal"
                  value={Number(current(v.name) ?? 0)}
                  onChange={(e) => sim.setInput(v.name, Number(e.target.value))}
                />
              )}
              <strong>{v.name}</strong>
              <span className="cs-label">{(comments.get(v.name) || v.type).replace(/[（(].*$/, '')}</span>
            </label>
          ))}
        </div>
      )}
    </section>
  );
};
