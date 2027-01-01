import React from 'react';
import type { PlcVariable } from '../types/plc';
import type { StKey } from '../utils/stSnippets';
import { tr } from '../i18n';
import { isPaletteKey, PaletteButton } from './PaletteKeys';

const GROUPS: { name: string; keys: StKey[] }[] = [
  { name: tr('運算'), keys: [':=', 'AND', 'OR', 'NOT', '( )'] },
  { name: tr('判斷與迴圈'), keys: ['IF', 'ELSIF', 'ELSE', 'CASE', 'FOR'] },
  { name: tr('計時與計數'), keys: ['TON', 'TOF', 'TP', 'CTU', 'CTD', 'R_TRIG', 'F_TRIG'] },
  { name: tr('固定值'), keys: ['TRUE', 'FALSE', 'T#'] },
];

const DIRS: [PlcVariable['dir'][], string][] = [
  [['VAR_INPUT'], tr('輸入')],
  [['VAR_OUTPUT', 'VAR_IN_OUT'], tr('輸出')],
  [['VAR', 'VAR_CONSTANT'], tr('內部')],
];

interface Props {
  variables: PlcVariable[];
  onKey: (k: StKey) => void;
  onName: (name: string) => void;
}

/** ST 快捷列：點位名稱用選的，語法用按的，手機上也不用一個字一個字打 */
export const StPalette: React.FC<Props> = ({ variables, onKey, onName }) => (
  <div
    className="st-tools"
    role="toolbar"
    aria-label={tr('ST 快捷元件')}
    // 焦點留在編輯器，手機鍵盤才不會每按一下就收起來又打開；點位選單要能打開，不擋
    onMouseDown={(e) => {
      if ((e.target as Element).closest('button')) e.preventDefault();
    }}
  >
    <label className="pk pk-vars" title={tr('插入點位名稱')}>
      <span aria-hidden="true">x ▾</span>
      <select value="" aria-label={tr('插入點位名稱')} onChange={(e) => e.target.value && onName(e.target.value)}>
        <option value="" disabled>
          {tr('選一個點位')}
        </option>
        {DIRS.map(([dirs, name]) => {
          const list = variables.filter((v) => dirs.includes(v.dir));
          return (
            list.length > 0 && (
              <optgroup key={name} label={name}>
                {list.map((v) => (
                  <option key={v.name} value={v.name}>
                    {v.comment ? `${v.name} · ${v.comment}` : v.name}
                  </option>
                ))}
              </optgroup>
            )
          );
        })}
      </select>
    </label>
    {GROUPS.map((g) => (
      <div key={g.name} role="group" aria-label={g.name}>
        {g.keys.map((k) =>
          isPaletteKey(k) && k !== 'OR' ? (
            <PaletteButton key={k} k={k} onPick={() => onKey(k)} />
          ) : (
            <button key={k} type="button" className="pk txt" data-key={k} onClick={() => onKey(k)}>
              {k}
            </button>
          )
        )}
      </div>
    ))}
  </div>
);
