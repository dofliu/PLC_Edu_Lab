import React, { useMemo } from 'react';
import { WAVE_LENGTH, type PlcSim } from '../hooks/usePlcSim';
import type { PlcVariable, WaveSample } from '../types/plc';
import { clockText, describeControl, isClock } from '../utils/ioStation';
import { commentsOf } from '../utils/points';
import { tr } from '../i18n';

interface Props {
  sim: PlcSim;
  variables: PlcVariable[];
  latch: boolean;
  onToggleLatch: () => void;
}

const MAX_BOOL_ROWS = 8;
const MAX_NUM_ROWS = 4;

function boolPath(wave: WaveSample[], name: string): string {
  let d = '';
  let last: number | null = null;
  wave.forEach((s, i) => {
    const y = s.vals[name] ? 4 : 16;
    if (last === null) d += `M0 ${y}`;
    else if (y !== last) d += `V${y}`;
    d += `H${i + 1}`;
    last = y;
  });
  return d;
}

function numberPath(wave: WaveSample[], name: string): string {
  const vals = wave.map((s) => Number(s.vals[name] ?? 0));
  const min = Math.min(...vals);
  const span = Math.max(...vals) - min || 1;
  return vals.map((v, i) => `${i ? 'L' : 'M'}${i + 0.5} ${(17 - ((v - min) / span) * 14).toFixed(1)}`).join('');
}

export const WavePanel: React.FC<Props> = ({ sim, variables, latch, onToggleLatch }) => {
  const comments = useMemo(() => commentsOf(variables), [variables]);
  const { bools, numbers } = useMemo(() => {
    const io = sim.schema.filter((v) => v.section === 'input' || v.section === 'output');
    const ins = io.filter((v) => v.type === 'BOOL' && v.section === 'input');
    const outs = io.filter((v) => v.type === 'BOOL' && v.section === 'output');
    // 輸出是學生寫出來的結果，位置不夠時優先保留輸出
    const outRows = outs.slice(0, MAX_BOOL_ROWS - Math.min(ins.length, 3));
    return {
      bools: [...ins.slice(0, MAX_BOOL_ROWS - outRows.length), ...outRows],
      numbers: io.filter((v) => v.type !== 'BOOL' && typeof sim.state?.vars[v.name] === 'number').slice(0, MAX_NUM_ROWS),
    };
  }, [sim.schema, sim.state]);

  const rowTone = (name: string, section: string) => {
    const tone = describeControl(name, comments.get(name)).tone;
    if (tone === 'trip' || /fault|alarm/i.test(name)) return 'warn';
    return section === 'output' ? 'out' : 'in';
  };

  return (
    <section className="ws-wave" aria-label={tr('訊號波形')}>
      <div className="wv-head">
        <h2>
          {tr('波形')}
          <span>
            {tr('掃描 {0}，每次 {1} ms', sim.state?.cycle ?? 0, sim.state?.scanMs ?? 100)}
          </span>
        </h2>
        <div className="wv-tools">
          <button type="button" onClick={() => sim.setRunning(!sim.running)} disabled={!sim.loaded}>
            {sim.running ? tr('暫停') : tr('執行')}
          </button>
          <button
            type="button"
            onClick={() => {
              sim.setRunning(false);
              void sim.step(1);
            }}
            disabled={!sim.loaded}
          >
            {tr('單步')}
          </button>
          <button
            type="button"
            onClick={() => {
              sim.setRunning(false);
              void sim.step(10);
            }}
            disabled={!sim.loaded}
            aria-label={tr('連續掃描 10 次')}
          >
            {tr('＋10')}
          </button>
          <button type="button" onClick={() => void sim.reset()} disabled={!sim.loaded}>
            {tr('重置')}
          </button>
        </div>
      </div>
      <label className="wv-latch">
        <input type="checkbox" checked={latch} onChange={onToggleLatch} />
        {tr('按鈕按下後不彈回（方便同時按兩顆）')}
      </label>

      <div className="wv-rows">
        {bools.map((v) => {
          const d = boolPath(sim.wave, v.name);
          const on = Boolean(sim.state?.vars[v.name]);
          // 綠色代表通電、紅色代表故障，訊號真的出現過才上色
          const lit = sim.wave.some((s) => s.vals[v.name]);
          return (
            <div key={v.name} className={`wv-row ${lit ? rowTone(v.name, v.section) : 'in'}`}>
              <span title={comments.get(v.name)}>{v.name}</span>
              <svg viewBox={`0 0 ${WAVE_LENGTH} 20`} preserveAspectRatio="none" role="img" aria-label={tr('{0} 目前 {1}', v.name, on ? 'TRUE' : 'FALSE')}>
                {d && <path className="fill" d={`${d}V20H0Z`} />}
                {d && <path className="line" d={d} vectorEffect="non-scaling-stroke" />}
              </svg>
            </div>
          );
        })}
        {numbers.map((v) => (
          <div key={v.name} className="wv-row num">
            <span title={comments.get(v.name)}>{v.name}</span>
            <svg viewBox={`0 0 ${WAVE_LENGTH} 20`} preserveAspectRatio="none" aria-hidden="true">
              <path className="line" d={numberPath(sim.wave, v.name)} vectorEffect="non-scaling-stroke" />
            </svg>
            <b>{isClock(v.type) ? clockText(Number(sim.state?.vars[v.name])) : String(sim.state?.vars[v.name])}</b>
          </div>
        ))}
        {Object.entries(sim.state?.fbs ?? {}).map(([name, fb]) => (
          <div key={name} className={`wv-fb ${fb.Q || fb.Q1 ? 'on' : ''}`}>
            <span>{name}</span>
            <span>
              {fb.type}
              {fb.ET !== undefined && tr('　已計時 {0} ms', fb.ET)}
              {fb.CV !== undefined && tr('　已計數 {0}', fb.CV)}
            </span>
            <b>Q = {fb.Q || fb.Q1 ? 'TRUE' : 'FALSE'}</b>
          </div>
        ))}
      </div>
    </section>
  );
};
