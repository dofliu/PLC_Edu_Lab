import React, { useEffect, useState } from 'react';
import type { ExercisePack, PlcVariable, VarDir } from '../types/plc';
import { RichText, renderInline } from '../utils/richText';
import { stepTitle } from '../utils/testText';
import { CheckIcon } from './Icons';
import { tr } from '../i18n';

interface Props {
  exercise: ExercisePack | null;
  authorMode: 'LD' | 'ST';
  variables: PlcVariable[];
  stepPassed: Record<string, boolean>;
  checkingStepId: string | null;
  stepFailure: { id: string; text: string } | null;
  engineReady: boolean;
  testing: boolean;
  draftSavedAt: string;
  hideReference: boolean;
  onCheckStep: (stepId: string, scenario: Record<string, unknown>) => void;
  onRunTest: () => void;
  onLoadReference: () => void;
  onResetTemplate: () => void;
  onAddVariable: (v: PlcVariable) => void;
}

const DIR_TEXT: Record<VarDir, string> = {
  VAR_INPUT: tr('輸入'),
  VAR_OUTPUT: tr('輸出'),
  VAR_IN_OUT: tr('雙向'),
  VAR: tr('內部'),
  VAR_CONSTANT: tr('常數'),
};

const NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;

const AddVariable: React.FC<{ variables: PlcVariable[]; onAdd: (v: PlcVariable) => void }> = ({ variables, onAdd }) => {
  const [name, setName] = useState('');
  const [type, setType] = useState('BOOL');
  const [dir, setDir] = useState<VarDir>('VAR_INPUT');
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const nm = name.trim();
    if (!NAME_PATTERN.test(nm)) {
      setError(tr('名稱要以英文字母或底線開頭，只能用英文、數字和底線。'));
      return;
    }
    if (variables.some((v) => v.name.toLowerCase() === nm.toLowerCase())) {
      setError(tr('已經有「{0}」了，換一個名稱。', nm));
      return;
    }
    const isFb = type === 'TON' || type === 'CTU';
    onAdd({ name: nm, type, dir: isFb ? 'VAR' : dir, comment: comment.trim() });
    setName('');
    setComment('');
    setError('');
  };

  return (
    <form className="st-addvar" onSubmit={submit}>
      <h3>{tr('新增點位')}</h3>
      <label>
        {tr('名稱')}
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={tr('例如 sensor1')}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-invalid={Boolean(error)}
        />
      </label>
      <label>
        {tr('型別')}
        <select value={type} onChange={(e) => setType(e.target.value)}>
          {['BOOL', 'INT', 'REAL', 'TON', 'CTU'].map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </label>
      <label>
        {tr('用途')}
        <select value={dir} onChange={(e) => setDir(e.target.value as VarDir)} disabled={type === 'TON' || type === 'CTU'}>
          <option value="VAR_INPUT">{tr('輸入')}</option>
          <option value="VAR_OUTPUT">{tr('輸出')}</option>
          <option value="VAR">{tr('內部')}</option>
        </select>
      </label>
      <label className="wide">
        {tr('說明（可以不填）')}
        <input value={comment} onChange={(e) => setComment(e.target.value)} placeholder={tr('例如 抽水泵浦')} maxLength={30} />
      </label>
      <p className="st-note">{tr('機台會照輸出的名稱或說明擺設備：motor 馬達、pump 泵浦、fan 風扇、valve 閥、lamp 燈、alarm 警報，認不出來的擺成繼電器。')}</p>
      {error && (
        <p className="st-fail" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="btn-plain">
        {tr('加入點位')}
      </button>
    </form>
  );
};

export const StepsPanel: React.FC<Props> = ({
  exercise,
  authorMode,
  variables,
  stepPassed,
  checkingStepId,
  stepFailure,
  engineReady,
  testing,
  draftSavedAt,
  hideReference,
  onCheckStep,
  onRunTest,
  onLoadReference,
  onResetTemplate,
  onAddVariable,
}) => {
  const steps = exercise?.guided_steps ?? [];
  const nowIndex = steps.findIndex((s) => !stepPassed[s.id]);
  const allDone = steps.length > 0 && nowIndex === -1;
  const [opened, setOpened] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    setOpened(null);
    setConfirmReset(false);
  }, [exercise?.exercise_id]);

  // 通過一步就自動展開下一步
  useEffect(() => setOpened(null), [nowIndex]);

  useEffect(() => {
    if (!confirmReset) return;
    const t = window.setTimeout(() => setConfirmReset(false), 4000);
    return () => window.clearTimeout(t);
  }, [confirmReset]);

  const openId = opened ?? steps[nowIndex]?.id ?? null;

  return (
    <aside className="ws-steps" aria-label={tr('步驟與題目')}>
      {exercise ? (
        <details className="st-spec" open={steps.length === 0} key={exercise.exercise_id}>
          <summary>{tr('題目要求')}</summary>
          <div className="st-spec-body">
            <RichText source={exercise.description} />
          </div>
        </details>
      ) : (
        <div className="st-intro">
          <h2>{tr('自由沙盒')}</h2>
          <p>{tr('沒有題目，也不會評分。加入點位，用階梯圖或 ST 寫任何邏輯，實習台會照點位表擺出按鈕和設備，跟著你的程式動。')}</p>
        </div>
      )}

      {exercise && steps.length === 0 && (
        <p className="st-note">{tr('這題沒有分步導引。先讀題目要求，再直接動手寫；卡住時打開引導助教。')}</p>
      )}

      {steps.length > 0 && (
        <ol className="st-list">
          {steps.map((s, i) => {
            const done = Boolean(stepPassed[s.id]);
            const now = i === nowIndex;
            const open = s.id === openId;
            const busy = checkingStepId === s.id;
            const failed = stepFailure?.id === s.id ? stepFailure.text : null;
            return (
              <li key={s.id} className={`st-step ${done ? 'done' : now ? 'now' : ''}`}>
                <span className="st-rail" aria-hidden="true">
                  <i>{done ? <CheckIcon size={16} /> : i + 1}</i>
                </span>
                <div className="st-body">
                  <button
                    type="button"
                    className="st-title"
                    aria-expanded={open}
                    aria-current={now ? 'step' : undefined}
                    onClick={() => setOpened(open && !now ? null : s.id)}
                  >
                    {stepTitle(s.title)}
                    <span className="sr-only">
                      {done ? tr('，第 {0} 步，已通過', i + 1) : tr('，第 {0} 步', i + 1)}
                    </span>
                  </button>
                  {open && (
                    <>
                      <p>{renderInline(s.concept)}</p>
                      <div className="st-how">
                        {(authorMode === 'LD' ? s.instruction_ld : s.instruction_st).split('\n').map((line, n) => (
                          <p key={n}>{renderInline(line)}</p>
                        ))}
                      </div>
                      <button
                        type="button"
                        className={done ? 'btn-plain' : 'btn-ink'}
                        disabled={busy || !engineReady}
                        onClick={() => onCheckStep(s.id, s.check_scenario)}
                      >
                        {busy ? tr('驗證中…') : done ? tr('重新驗證') : tr('驗證此步驟')}
                      </button>
                      {failed && !busy && (
                        <p className="st-fail" role="alert">
                          {renderInline(failed)}
                        </p>
                      )}
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {allDone && (
        <div className="st-finish">
          <p>{tr('{0} 個步驟都完成了。執行完整測試，把每個情境都跑過一遍。', steps.length)}</p>
          <button type="button" className="btn-ink" disabled={testing || !engineReady} onClick={onRunTest}>
            {testing ? tr('測試中…') : tr('執行完整測試')}
          </button>
        </div>
      )}

      <details className="st-spec" open={!exercise}>
        <summary>{tr('點位表')}</summary>
        <div className="st-vars">
          <table>
            <thead>
              <tr>
                <th>{tr('名稱')}</th>
                <th>{tr('型別')}</th>
                <th>{tr('說明')}</th>
              </tr>
            </thead>
            <tbody>
              {variables.map((v) => (
                <tr key={v.name}>
                  <td>
                    <b>{v.name}</b>
                    <small>{v.retain ? tr('{0}，斷電保持', DIR_TEXT[v.dir]) : DIR_TEXT[v.dir]}</small>
                  </td>
                  <td>{v.type}</td>
                  <td>{v.comment}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>

      {!exercise && authorMode === 'LD' && <AddVariable variables={variables} onAdd={onAddVariable} />}
      {!exercise && authorMode === 'ST' && (
        <p className="st-note">
          {tr('用 ST 作答時，點位直接寫在程式開頭的 VAR 區塊。宣告後面的註解就是說明，例如')} <code className="inline-code">{tr('p1 : BOOL; (* 抽水泵浦 *)')}</code>{tr('，實習台會照它擺設備。')}
        </p>
      )}

      <div className="st-foot">
        {draftSavedAt && <p className="st-saved">{tr('已自動存檔')} {draftSavedAt}</p>}
        <div>
          {exercise &&
            (hideReference ? (
              <p className="st-note">{tr('老師目前關閉了參考解。')}</p>
            ) : (
              <button type="button" className="btn-plain" onClick={onLoadReference}>
                {tr('載入參考解')}
              </button>
            ))}
          {confirmReset ? (
            <button
              type="button"
              className="btn-plain danger"
              onClick={() => {
                setConfirmReset(false);
                onResetTemplate();
              }}
            >
              {tr('確認還原，清掉目前的程式')}
            </button>
          ) : (
            <button type="button" className="btn-plain" onClick={() => setConfirmReset(true)}>
              {tr('還原預設範本')}
            </button>
          )}
        </div>
      </div>
    </aside>
  );
};
