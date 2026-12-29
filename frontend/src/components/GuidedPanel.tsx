import React, { useEffect, useState } from 'react';
import type { Diagnostic, ExercisePack, PlcVariable, VarDir, ViewMode } from '../types/plc';

interface Props {
  exercise: ExercisePack | null;
  viewMode: ViewMode;
  diagnostics: Diagnostic[];
  variables: PlcVariable[];
  stepPassed: Record<string, boolean>;
  checkingStepId: string | null;
  onCheckStep: (stepId: string, scenario: Record<string, unknown>) => void;
  onLoadReference: () => void;
  onAddVariable: (v: PlcVariable) => void;
  onJumpRung?: (rungId: string) => void;
  hideReferenceBtn?: boolean;
  draftSavedAt?: string;
  onResetTemplate?: () => void;
}

const renderCodeText = (text: string): React.ReactNode => {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return parts.map((p, i) => {
    if (p.startsWith('`') && p.endsWith('`')) {
      return <code key={i} className="inline-code">{p.slice(1, -1)}</code>;
    }
    if (p.startsWith('**') && p.endsWith('**')) {
      return <strong key={i} style={{ color: 'var(--fg)' }}>{p.slice(2, -2)}</strong>;
    }
    return <React.Fragment key={i}>{p}</React.Fragment>;
  });
};

export const GuidedPanel: React.FC<Props> = ({
  exercise,
  viewMode,
  diagnostics,
  variables,
  stepPassed,
  checkingStepId,
  onCheckStep,
  onLoadReference,
  onAddVariable,
  onJumpRung,
  hideReferenceBtn = false,
  draftSavedAt,
  onResetTemplate,
}) => {
  const [tab, setTab] = useState<'guide' | 'spec' | 'diag'>(exercise?.guided_steps?.length ? 'guide' : 'spec');
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState('BOOL');
  const [newDir, setNewDir] = useState<VarDir>('VAR_INPUT');
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    setTab(exercise?.guided_steps?.length ? 'guide' : 'spec');
    setConfirmReset(false);
  }, [exercise?.exercise_id, exercise?.guided_steps?.length]);

  useEffect(() => {
    if (!confirmReset) return;
    const t = window.setTimeout(() => setConfirmReset(false), 3800);
    return () => window.clearTimeout(t);
  }, [confirmReset]);

  const errCount = diagnostics.filter((d) => d.severity === 'error').length;
  const warnCount = diagnostics.filter((d) => d.severity === 'warning').length;

  const submitVar = (e: React.FormEvent) => {
    e.preventDefault();
    const nm = newName.trim();
    if (!nm) return;
    onAddVariable({ name: nm, type: newType, dir: newDir, comment: '' });
    setNewName('');
  };

  const renderDraftStrip = () => {
    if (!draftSavedAt) return null;
    return (
      <div className="draft-strip">
        <span className="draft-status">
          <span className="draft-dot" />
          已自動存檔 {draftSavedAt}
        </span>
        {onResetTemplate && (
          confirmReset ? (
            <button
              type="button"
              className="btn btn-sm btn-danger"
              onClick={() => {
                setConfirmReset(false);
                onResetTemplate();
              }}
            >
              確認還原？
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setConfirmReset(true)}
              title="清除本題自動存檔草稿並還原為預設範本"
            >
              ↺ 還原預設範本
            </button>
          )
        )}
      </div>
    );
  };

  return (
    <aside className="pane">
      <div className="pane-tabs">
        {exercise && exercise.guided_steps.length > 0 && (
          <button className={`pane-tab ${tab === 'guide' ? 'active' : ''}`} onClick={() => setTab('guide')}>
            導引步驟
            <span className="pill ac">{Object.values(stepPassed).filter(Boolean).length}/{exercise.guided_steps.length}</span>
          </button>
        )}
        <button className={`pane-tab ${tab === 'spec' ? 'active' : ''}`} onClick={() => setTab('spec')}>
          題目與點位
        </button>
        <button className={`pane-tab ${tab === 'diag' ? 'active' : ''}`} onClick={() => setTab('diag')}>
          診斷
          {errCount > 0 && <span className="pill er">{errCount}</span>}
          {errCount === 0 && warnCount > 0 && <span className="pill wn">{warnCount}</span>}
        </button>
      </div>

      <div className="pane-body">
        {tab === 'guide' && exercise && (
          <div>
            {renderDraftStrip()}
            <div style={{ marginBottom: 10 }}>
              <span className="pill ac">{exercise.tier_label}</span>
              <h3 style={{ margin: '6px 0 4px', fontSize: 14 }}>{exercise.exercise_id} {exercise.title}</h3>
              <div style={{ fontSize: 12, color: 'var(--fg-muted)' }}>{renderCodeText(exercise.description)}</div>
            </div>
            {exercise.guided_steps.map((gs, idx) => {
              const done = Boolean(stepPassed[gs.id]);
              const isBusy = checkingStepId === gs.id;
              return (
                <div key={gs.id} className={`step-card ${done ? 'done' : idx === 0 ? 'active' : ''}`}>
                  <div className="step-title">
                    <span>{done ? '✔ ' : ''}{gs.title}</span>
                    {done && <span className="pill ok">通過</span>}
                  </div>
                  <div className="step-concept">{renderCodeText(gs.concept)}</div>
                  <div className="step-inst">
                    {viewMode === 'ST' ? (
                      <div><strong>ST：</strong>{renderCodeText(gs.instruction_st)}</div>
                    ) : viewMode === 'LD' ? (
                      <div><strong>LD：</strong>{renderCodeText(gs.instruction_ld)}</div>
                    ) : (
                      <>
                        <div><strong>LD：</strong>{renderCodeText(gs.instruction_ld)}</div>
                        <div style={{ marginTop: 3 }}><strong>ST：</strong>{renderCodeText(gs.instruction_st)}</div>
                      </>
                    )}
                  </div>
                  <button
                    className={`btn btn-sm ${done ? '' : 'btn-primary'}`}
                    disabled={isBusy}
                    onClick={() => onCheckStep(gs.id, gs.check_scenario)}
                  >
                    {isBusy ? '驗證中...' : done ? '重新驗證此步' : '驗證此步驟'}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {tab === 'spec' && (
          <div>
            {renderDraftStrip()}
            {exercise ? (
              <div style={{ marginBottom: 12 }}>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
                  <span className="pill ac">{exercise.tier_label}</span>
                  {exercise.tags.map((tg) => (
                    <span key={tg} className="pill">{tg}</span>
                  ))}
                </div>
                <h3 style={{ margin: '4px 0 6px', fontSize: 14 }}>{exercise.exercise_id} {exercise.title}</h3>
                <div style={{ fontSize: 12, whiteSpace: 'pre-wrap', color: 'var(--fg-muted)', marginBottom: 10 }}>
                  {renderCodeText(exercise.description)}
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  {hideReferenceBtn ? (
                    <div style={{ fontSize: 11.5, color: 'var(--fg-muted)' }}>
                      🔒 教師目前設定隱藏參考解（測驗模式）
                    </div>
                  ) : (
                    <button className="btn btn-sm" onClick={onLoadReference}>
                      載入參考解（學習對照）
                    </button>
                  )}
                  {onResetTemplate && !draftSavedAt && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={onResetTemplate}
                      title="還原為題目初始範本"
                    >
                      ↺ 還原預設範本
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div style={{ marginBottom: 12 }}>
                <span className="pill ac">自由沙盒模式</span>
                <h3 style={{ margin: '6px 0 4px', fontSize: 14 }}>自由實驗與雙向轉換</h3>
                <div style={{ fontSize: 12, color: 'var(--fg-muted)' }}>
                  隨時新增點位、撰寫 Ladder 或 ST，即時觀察編譯結果與雙向轉換。
                </div>
              </div>
            )}

            <h4 style={{ margin: '10px 0 6px', fontSize: 12 }}>點位與變數宣告表</h4>
            <table className="mini-table">
              <thead>
                <tr>
                  <th>名稱</th>
                  <th>型別</th>
                  <th>區段</th>
                  <th>說明</th>
                </tr>
              </thead>
              <tbody>
                {variables.map((v) => (
                  <tr key={v.name}>
                    <td className="mono" style={{ fontWeight: 600 }}>{v.name}</td>
                    <td className="mono">{v.type}</td>
                    <td className="mono" style={{ fontSize: 10 }}>{v.dir.replace('VAR_', '')}{v.retain ? '·R' : ''}</td>
                    <td style={{ color: 'var(--fg-muted)' }}>{v.comment}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            {!exercise && (
              <form onSubmit={submitVar} style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ fontSize: 11.5, fontWeight: 600 }}>新增變數（沙盒）</div>
                <input
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="變數名稱（例：sensor1）"
                  style={{ padding: '5px 8px', border: '1px solid var(--bd)', borderRadius: 6, background: 'var(--surface)' }}
                />
                <div style={{ display: 'flex', gap: 5 }}>
                  <select value={newType} onChange={(e) => setNewType(e.target.value)} style={{ flex: 1, padding: 4, borderRadius: 6, border: '1px solid var(--bd)', background: 'var(--surface)' }}>
                    <option value="BOOL">BOOL</option>
                    <option value="INT">INT</option>
                    <option value="REAL">REAL</option>
                    <option value="TON">TON</option>
                    <option value="CTU">CTU</option>
                  </select>
                  <select value={newDir} onChange={(e) => setNewDir(e.target.value as VarDir)} style={{ flex: 1, padding: 4, borderRadius: 6, border: '1px solid var(--bd)', background: 'var(--surface)' }}>
                    <option value="VAR_INPUT">INPUT</option>
                    <option value="VAR_OUTPUT">OUTPUT</option>
                    <option value="VAR">VAR</option>
                  </select>
                  <button type="submit" className="btn btn-sm btn-primary">＋</button>
                </div>
              </form>
            )}
          </div>
        )}

        {tab === 'diag' && (
          <div>
            {diagnostics.length === 0 ? (
              <div className="step-card done">
                <div className="step-title">✔ 編譯檢查通過</div>
                <div className="step-concept">目前沒有語法錯誤、雙線圈或工控安全警示。</div>
              </div>
            ) : (
              diagnostics.map((d, i) => (
                <div
                  key={i}
                  className={`diag-item ${d.severity === 'warning' ? 'warning' : ''}`}
                  onClick={() => d.rung_id && onJumpRung?.(d.rung_id)}
                  style={{ cursor: d.rung_id ? 'pointer' : 'default' }}
                >
                  <div className="diag-code">
                    {d.severity === 'error' ? '錯誤' : '警示'}
                    {d.code ? ` · ${d.code}` : ''}
                    {d.line ? ` · 第 ${d.line} 行` : ''}
                    {d.rung_id ? ` · ${d.rung_id}` : ''}
                  </div>
                  <div style={{ fontWeight: 600, marginTop: 2 }}>{d.zh_msg || d.msg}</div>
                  {d.zh_hint && <div className="diag-hint">💡 {d.zh_hint}</div>}
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
