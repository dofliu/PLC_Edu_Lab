import React, { useEffect, useMemo, useRef } from 'react';
import type { PlcVariable, SimState } from '../types/plc';
import type { SignalColors } from '../utils/signalColor';
import { tr } from '../i18n';

interface Props {
  variables: readonly PlcVariable[];
  colors: SignalColors;
  state: SimState | null;
  /** 點一下輸出，帶到階梯圖裡寫它的那條迴路；沒給就只是燈號 */
  onPick?: (name: string) => void;
}

/** 說明裡括號後面的補充太長，燈號上只留前半句 */
const brief = (comment: string | undefined) => (comment || '').replace(/[（(].*$/, '').trim();

/**
 * 輸出燈號：每個輸出一格，顏色和機台標籤、階梯圖的迴路外框相同。
 * 動作時整格填滿顏色並把圓點變實心，不靠顏色也分得出來。
 */
export const OutputStrip: React.FC<Props> = ({ variables, colors, state, onPick }) => {
  const outs = useMemo(() => variables.filter((v) => colors.has(v.name)), [variables, colors]);
  const listRef = useRef<HTMLUListElement | null>(null);

  // 手機上一排放不下時可以左右滑；剛亮起來的那一格若在畫面外，自動滑到看得見的位置
  const onKey = outs.filter((v) => Boolean(state?.vars[v.name])).map((v) => v.name).join(' ');
  const lastOn = useRef('');
  useEffect(() => {
    const before = new Set(lastOn.current.split(' '));
    lastOn.current = onKey;
    const list = listRef.current;
    const fresh = onKey.split(' ').find((name) => name && !before.has(name));
    if (!list || !fresh || list.scrollWidth <= list.clientWidth) return;
    const chip = list.querySelector<HTMLElement>(`[data-out="${CSS.escape(fresh)}"]`);
    if (!chip) return;
    const left = chip.offsetLeft - list.offsetLeft;
    if (left < list.scrollLeft || left + chip.offsetWidth > list.scrollLeft + list.clientWidth) {
      list.scrollTo({ left: Math.max(0, left - 12), behavior: 'auto' });
    }
  }, [onKey]);

  if (outs.length === 0) return null;
  return (
    <ul ref={listRef} className={`outs ${outs.length > 4 ? 'many' : ''}`} aria-label={tr('輸出燈號')}>
      {outs.map((v) => {
        const on = Boolean(state?.vars[v.name]);
        const note = brief(v.comment);
        const body = (
          <>
            <i aria-hidden="true" />
            <b>{v.name}</b>
            {note && <span>{note}</span>}
            <em className="sr-only">{on ? ' TRUE' : ' FALSE'}</em>
          </>
        );
        return (
          <li key={v.name} className={on ? 'on' : ''} style={{ '--sig': colors.get(v.name) } as React.CSSProperties} data-out={v.name}>
            {onPick ? (
              <button type="button" title={tr('看哪條迴路在控制 {0}', v.name)} onClick={() => onPick(v.name)}>
                {body}
              </button>
            ) : (
              <div title={v.comment || undefined}>{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
};

export default OutputStrip;
