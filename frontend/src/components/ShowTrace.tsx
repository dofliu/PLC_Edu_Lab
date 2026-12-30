import React from 'react';
import type { Trace, TraceRow } from '../iso/show';
import { clockText, isClock } from '../utils/ioStation';
import { tr } from '../i18n';

interface Props {
  trace: Trace;
  comments: Map<string, string>;
  /** 播放中只看最近一段；演完後攤開整輪 */
  whole: boolean;
}

const WINDOW = 24;
const H = 20;

function rowPath(row: TraceRow, end: number): string {
  const vals = row.marks.map(([, v]) => v);
  const [min, max] = row.type === 'BOOL' ? [0, 1] : [Math.min(...vals), Math.max(...vals)];
  const y = (v: number) => (H - 3 - ((v - min) / (max - min || 1)) * (H - 6)).toFixed(1);
  return row.marks.map(([t, v], i) => (i ? `H${t.toFixed(2)}V${y(v)}` : `M${t.toFixed(2)} ${y(v)}`)).join('') + `H${end.toFixed(2)}`;
}

const reading = (row: TraceRow) => {
  const v = row.marks[row.marks.length - 1]?.[1] ?? 0;
  if (row.type === 'BOOL') return v ? 'TRUE' : 'FALSE';
  if (isClock(row.type)) return clockText(v).slice(0, 5);
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
};

/** 像紀錄器一樣往左走的時序圖，直線是換到下一步的時間 */
export const ShowTrace: React.FC<Props> = ({ trace, comments, whole }) => {
  const end = Math.max(trace.t, 0.1);
  const from = whole ? 0 : Math.max(0, end - WINDOW);
  const span = whole ? end : WINDOW;
  const pos = (t: number) => ((t - from) / span) * 100;
  const cuts = trace.cuts.slice(1).filter((t) => t > from && t < end - 0.01);

  const group = (kind: TraceRow['kind'], title: string) => {
    const rows = trace.rows.filter((r) => r.kind === kind);
    if (rows.length === 0) return null;
    return (
      <>
        <h3>{title}</h3>
        {rows.map((row) => {
          const on = row.type === 'BOOL' && row.marks[row.marks.length - 1]?.[1] === 1;
          const bad = /fault|alarm|overload|overflow|estop|abort/i.test(row.name) && !/_ok$/.test(row.name);
          const d = row.marks.length > 0 ? rowPath(row, end) : '';
          return (
            <div key={row.name} className={`st-row ${kind} ${row.type === 'BOOL' ? 'bool' : 'num'} ${bad ? 'bad' : ''} ${on ? 'on' : ''}`}>
              <span title={comments.get(row.name)}>{row.name}</span>
              <div className="st-lane">
                {cuts.map((t) => (
                  <i key={t} style={{ left: `${pos(t)}%` }} />
                ))}
                <svg viewBox={`${from} 0 ${span} ${H}`} preserveAspectRatio="none" aria-hidden="true">
                  {d && row.type === 'BOOL' && <path className="fill" d={`${d}V${H - 3}H${row.marks[0][0]}Z`} />}
                  {d && <path className="line" d={d} vectorEffect="non-scaling-stroke" />}
                </svg>
              </div>
              <b>{reading(row)}</b>
            </div>
          );
        })}
      </>
    );
  };

  return (
    <section className={`show-trace ${whole ? 'whole' : ''}`} aria-label={whole ? tr('整輪時序圖') : tr('即時時序圖')} tabIndex={0}>
      {group('output', tr('輸出'))}
      {group('input', tr('輸入'))}
    </section>
  );
};
