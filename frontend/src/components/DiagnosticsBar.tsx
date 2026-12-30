import React, { useState } from 'react';
import type { Diagnostic } from '../types/plc';
import { renderInline } from '../utils/richText';
import { WarnIcon } from './Icons';
import { tr } from '../i18n';

interface Props {
  diagnostics: Diagnostic[];
  onJump: (d: Diagnostic) => void;
}

const where = (d: Diagnostic) => [d.line ? tr('第 {0} 行', d.line) : '', d.code || ''].filter(Boolean).join(tr('　'));

/** 編輯器上方的診斷列：先說最重要的一個，其餘收起來 */
export const DiagnosticsBar: React.FC<Props> = ({ diagnostics, onJump }) => {
  const [open, setOpen] = useState(false);
  if (diagnostics.length === 0) return null;

  const sorted = [...diagnostics].sort((a, b) => Number(b.severity === 'error') - Number(a.severity === 'error'));
  const errors = sorted.filter((d) => d.severity === 'error').length;
  const shown = open ? sorted : sorted.slice(0, 1);

  return (
    <div className={`ws-diag ${errors ? 'error' : 'warn'}`} role={errors ? 'alert' : 'status'}>
      <ul>
        {shown.map((d, i) => (
          <li key={i}>
            <WarnIcon size={18} />
            <div>
              <strong>
                {d.severity === 'error' ? tr('錯誤') : tr('提醒')}{tr('：')}{renderInline(d.zh_msg || d.msg)}
              </strong>
              {(d.zh_hint || where(d)) && (
                <span>
                  {d.zh_hint && renderInline(d.zh_hint)}
                  {where(d) && <em>{where(d)}</em>}
                </span>
              )}
            </div>
            {(d.rung_id || d.line) && (
              <button type="button" onClick={() => onJump(d)}>
                {tr('看位置')}
              </button>
            )}
          </li>
        ))}
      </ul>
      {sorted.length > 1 && (
        <button type="button" className="ws-diag-more" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          {open ? tr('收合') : tr('另外還有 {0} 則', sorted.length - 1)}
        </button>
      )}
    </div>
  );
};
