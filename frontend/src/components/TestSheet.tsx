import React, { useEffect, useRef } from 'react';
import type { ExerciseHistorySummary, TestRunResult } from '../types/plc';
import { formatShortDateTime } from '../utils/storageAdapter';
import { renderInline } from '../utils/richText';
import { checkText, explainFailure } from '../utils/testText';
import { CloseIcon } from './Icons';

interface Props {
  exerciseId: string;
  result: TestRunResult;
  history: ExerciseHistorySummary | null;
  hasDoubleCoil: boolean;
  /** 還沒通過的導引步驟編號；沒有導引或都通過時為 null */
  pendingStep: number | null;
  nextTitle: string | null;
  onClose: () => void;
  onGoStep: () => void;
  onHint: () => void;
  onNext: () => void;
  /** 沒有 2.5D 機台的題目為 null */
  onShowcase: (() => void) | null;
}

const Mark: React.FC<{ ok: boolean }> = ({ ok }) => (
  <svg width="18" height="18" viewBox="0 0 18 18" role="img" aria-label={ok ? '通過' : '未通過'}>
    <rect width="18" height="18" rx={ok ? 9 : 3} className={ok ? 'ok' : 'bad'} />
    <path
      d={ok ? 'M5 9.5l2.8 2.8L13 6.5' : 'M5.5 5.5l7 7M12.5 5.5l-7 7'}
      fill="none"
      stroke="#FFFFFF"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const TestSheet: React.FC<Props> = ({
  exerciseId,
  result,
  history,
  hasDoubleCoil,
  pendingStep,
  nextTitle,
  onClose,
  onGoStep,
  onHint,
  onNext,
  onShowcase,
}) => {
  const headRef = useRef<HTMLHeadingElement | null>(null);
  useEffect(() => headRef.current?.focus({ preventScroll: true }), [result]);

  const ok = result.steps.filter((s) => s.passed).length;
  const total = result.steps.length;
  const heading = result.passed ? `測試通過 ${ok} / ${total}` : total > 0 ? `還沒過關，${ok} / ${total} 個情境正確` : '還不能測試';
  const cov = result.coverage && result.coverage.total > 0 ? result.coverage : null;

  return (
    <section className="ws-sheet" role="dialog" aria-label={`${exerciseId} 測試結果`}>
      <div className="sh-head">
        <h2 ref={headRef} tabIndex={-1}>
          {heading}
        </h2>
        <button type="button" className="sh-close" aria-label="關閉測試結果" onClick={onClose}>
          <CloseIcon size={18} />
        </button>
      </div>

      <p className={result.passed ? '' : 'sh-why'}>{renderInline(explainFailure(result) ?? '每個情境都正確，這一題完成了。')}</p>
      {result.passed && hasDoubleCoil && (
        <p className="sh-warn">同一個輸出寫了兩個線圈（LD-W01）。情境雖然通過，建議合併到同一條迴路。</p>
      )}

      {result.steps.length > 0 && (
        <ol className="sh-rows">
          {result.steps.map((s) => (
            <li key={s.index} className={s.passed ? '' : 'bad'}>
              <Mark ok={s.passed} />
              <span>
                {s.step}
                {!s.passed &&
                  s.checks
                    .filter((c) => !c.pass)
                    .map((c, i) => (
                      <small key={i}>{checkText(c)}</small>
                    ))}
              </span>
            </li>
          ))}
        </ol>
      )}

      {(cov || (history && history.attempts > 0)) && (
        <p className="sh-meta">
          {cov && `CASE 狀態覆蓋 ${cov.covered} / ${cov.total}　`}
          {history &&
            `共測試 ${history.attempts} 次，${history.bestStepsTotal ? `最佳 ${history.bestStepsPassed} / ${history.bestStepsTotal}，` : ''}上次 ${formatShortDateTime(history.lastAttemptAt || '')}`}
        </p>
      )}

      <div className="sh-actions">
        {result.passed ? (
          <>
            {onShowcase && (
              <button type="button" className="btn-ink" onClick={onShowcase}>
                看過關動畫
              </button>
            )}
            {nextTitle && (
              <button type="button" className="btn-plain" onClick={onNext}>
                下一題：{nextTitle}
              </button>
            )}
          </>
        ) : (
          <>
            {total > 0 && pendingStep !== null ? (
              <button type="button" className="btn-ink" onClick={onGoStep}>
                回到第 {pendingStep} 步
              </button>
            ) : (
              <button type="button" className="btn-ink" onClick={onClose}>
                回去修改程式
              </button>
            )}
            {total > 0 && (
              <button type="button" className="btn-plain" onClick={onHint}>
                給我提示
              </button>
            )}
          </>
        )}
      </div>
    </section>
  );
};
