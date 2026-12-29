import React, { useState } from 'react';
import type { ExerciseHistorySummary, ExercisePack, LdIr, SimSchemaVar, SimState, TestRunResult, WaveSample } from '../types/plc';
import { formatShortDateTime } from '../utils/storageAdapter';
import { SCENE_LABELS, TwinScene } from './TwinScenes';

interface Props {
  exercise: ExercisePack | null;
  ldIr: LdIr;
  simState: SimState | null;
  schema: SimSchemaVar[];
  running: boolean;
  simError: string | null;
  pendingInputs: Record<string, boolean | number | string>;
  wave: WaveSample[];
  testResult: TestRunResult | null;
  testing: boolean;
  exerciseHistory?: ExerciseHistorySummary | null;
  onToggleRun: () => void;
  onStep: (cycles: number) => void;
  onReset: (restart: 'cold' | 'warm') => void;
  onSetInput: (name: string, val: boolean | number | string) => void;
  onRunTest: () => void;
  onExportJson: () => void;
  onExportSt?: () => void;
  onCopySt?: () => void;
  onImportFile?: (file: File) => void;
  onOpenLiveView?: () => void;
  rewardUnlocked?: boolean;
  onOpenShowcase?: () => void;
  onOpenRefPreview?: () => void;
  activeTab?: 'sim' | 'test';
  onTabChange?: (t: 'sim' | 'test') => void;
}

export const SimPanel: React.FC<Props> = ({
  exercise,
  ldIr,
  simState,
  schema,
  running,
  simError,
  pendingInputs,
  wave,
  testResult,
  testing,
  exerciseHistory,
  onToggleRun,
  onStep,
  onReset,
  onSetInput,
  onRunTest,
  onExportJson,
  onExportSt,
  onCopySt,
  onImportFile,
  onOpenLiveView,
  rewardUnlocked = false,
  onOpenShowcase,
  onOpenRefPreview,
  activeTab,
  onTabChange,
}) => {
  const [innerTab, setInnerTab] = useState<'sim' | 'test'>('sim');
  const tab = activeTab ?? innerTab;
  const setTab = (t: 'sim' | 'test') => {
    setInnerTab(t);
    onTabChange?.(t);
  };
  const inputs = schema.filter((v) => v.section === 'input');
  const outputs = schema.filter((v) => v.section === 'output');
  const sceneLabel = SCENE_LABELS[exercise?.widget || 'motor_panel'] || '💡 實景模擬';
  const waveKeys = [
    ...outputs.filter((o) => o.type === 'BOOL').slice(0, 3).map((o) => o.name),
    ...inputs.filter((i) => i.type === 'BOOL').slice(0, 3).map((i) => i.name),
  ];

  const renderWaveform = () => {
    if (wave.length < 2 || waveKeys.length === 0) return null;
    const W = 200;
    const H = 16;
    return (
      <div className="wave-wrap">
        <div style={{ fontSize: 11, fontWeight: 700, marginBottom: 4, color: 'var(--fg-muted)' }}>
          即時波形追蹤（最近 {wave.length} 週期）
        </div>
        {waveKeys.map((k) => {
          const pts = wave.map((s, idx) => {
            const x = (idx / Math.max(1, wave.length - 1)) * W;
            const y = s.vals[k] ? 2 : H - 2;
            if (idx === 0) return `M${x},${y}`;
            const prevY = wave[idx - 1].vals[k] ? 2 : H - 2;
            return `L${x},${prevY} L${x},${y}`;
          }).join(' ');
          return (
            <div key={k} className="wave-row">
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{k}</span>
              <svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
                <line x1="0" y1={H - 2} x2={W} y2={H - 2} stroke="var(--bd)" strokeWidth="1" />
                <path d={pts} fill="none" stroke="var(--pf)" strokeWidth="1.8" />
              </svg>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <aside className="pane">
      <div className="pane-tabs">
        <button className={`pane-tab ${tab === 'sim' ? 'active' : ''}`} onClick={() => setTab('sim')}>
          虛擬 PLC 模擬
        </button>
        <button className={`pane-tab ${tab === 'test' ? 'active' : ''}`} onClick={() => setTab('test')}>
          即時測試
          {testResult && (
            <span className={`pill ${testResult.passed ? 'ok' : 'er'}`}>
              {testResult.passed ? 'PASS' : 'FAIL'}
            </span>
          )}
        </button>
      </div>

      <div className="sim-controls">
        <button className={`btn btn-sm ${running ? 'btn-danger' : 'btn-ok'}`} onClick={onToggleRun}>
          {running ? '⏸ 暫停' : '▶ 執行'}
        </button>
        <button className="btn btn-sm" onClick={() => onStep(1)} title="執行單一掃描週期">
          +1 掃描
        </button>
        <button className="btn btn-sm" onClick={() => onStep(10)} title="連續掃描 10 次">
          +10
        </button>
        <button className="btn btn-sm" onClick={() => onReset('cold')} title="冷啟動重置">
          重置
        </button>
      </div>

      <div className="pane-body">
        {tab === 'sim' && (
          <div>
            {simError && <div className="diag-item">{simError}</div>}
            {simState && (
              <div className="sim-meta">
                <span>週期 #{simState.cycle}</span>
                <span>時間 {(simState.timeMs / 1000).toFixed(1)} s</span>
                <span>Scan {simState.scanMs}ms</span>
              </div>
            )}

            {exercise && (onOpenShowcase || onOpenRefPreview) && (
              <div className={`reward-strip ${rewardUnlocked ? 'unlocked' : ''}`}>
                {rewardUnlocked ? (
                  <>
                    <span>🏆 已解鎖過關獎勵動畫！</span>
                    <button type="button" className="btn btn-sm btn-ok" onClick={onOpenShowcase}>
                      觀看 2.5D 動畫
                    </button>
                  </>
                ) : (
                  <>
                    <span style={{ color: 'var(--fg-muted)' }}>🔒 測試 PASS 解鎖 2.5D 獎勵動畫</span>
                    {onOpenRefPreview && (
                      <button type="button" className="btn btn-sm" onClick={onOpenRefPreview} title="不覆蓋你的程式，僅預覽參考解動畫">
                        🎬 預覽示範
                      </button>
                    )}
                  </>
                )}
              </div>
            )}

            {simState ? (
              <>
                <div className="sim-scene-card">
                  <div className="sim-scene-head">
                    <span>{sceneLabel}</span>
                    {onOpenLiveView && (
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost desktop-only"
                        style={{ padding: '1px 6px', fontSize: 10.5 }}
                        onClick={onOpenLiveView}
                        title="切換至全寬實景互動模式"
                      >
                        放大實景 ↗
                      </button>
                    )}
                  </div>
                  <TwinScene
                    exercise={exercise}
                    ldIr={ldIr}
                    simState={simState}
                    schema={schema}
                    pendingInputs={pendingInputs}
                    onSetInput={onSetInput}
                    hideBoolPills
                  />
                </div>

                <div className="widget-box">
                  <div style={{ fontSize: 11.5, fontWeight: 700, marginBottom: 6 }}>輸入映像（點擊切換）</div>
                  <div className="io-grid" style={{ marginBottom: 10 }}>
                    {inputs.map((v) => {
                      const cur = v.name in pendingInputs ? pendingInputs[v.name] : simState.inputImage[v.name];
                      if (v.type === 'BOOL') {
                        return (
                          <button
                            key={v.name}
                            className={`io-btn ${cur ? 'on' : ''}`}
                            onClick={() => onSetInput(v.name, !cur)}
                          >
                          <span>{v.name}</span>
                          <span>{cur ? 'ON' : 'OFF'}</span>
                        </button>
                      );
                    }
                    return (
                      <label key={v.name} style={{ display: 'flex', flexDirection: 'column', fontSize: 11, fontFamily: 'var(--font-code)' }}>
                        {v.name}
                        <input
                          type="number"
                          value={Number(cur ?? 0)}
                          onChange={(e) => onSetInput(v.name, Number(e.target.value))}
                          style={{ padding: '3px 5px', borderRadius: 4, border: '1px solid var(--bd)', background: 'var(--surface)' }}
                        />
                      </label>
                    );
                  })}
                </div>
                <div style={{ fontSize: 11.5, fontWeight: 700, marginBottom: 6 }}>輸出映像</div>
                <div className="io-grid">
                  {outputs.map((v) => {
                    const val = simState.outputImage[v.name];
                    return (
                      <div key={v.name} className="io-led">
                        <span>{v.name}</span>
                        {v.type === 'BOOL' ? (
                          <span className={`led-dot ${v.name.includes('fault') || v.name.includes('alarm') ? 'err' : ''} ${val ? 'on' : ''}`} />
                        ) : (
                          <strong>{String(val ?? 0)}</strong>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
              </>
            ) : (
              <div style={{ color: 'var(--fg-muted)', fontSize: 12 }}>模擬引擎準備中或程式尚有錯誤。</div>
            )}

            {simState && Object.keys(simState.fbs).length > 0 && (
              <div className="widget-box">
                <div style={{ fontSize: 11.5, fontWeight: 700, marginBottom: 6 }}>功能塊即時狀態（計時 / 計數）</div>
                {Object.entries(simState.fbs).map(([name, fb]) => (
                  <div key={name} className="mono" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, padding: '3px 0', borderBottom: '1px dashed var(--bd)' }}>
                    <span>{name} ({fb.type})</span>
                    <span>
                      Q={fb.Q || fb.Q1 ? '1' : '0'}
                      {fb.ET !== undefined ? ` · ET=${fb.ET}ms` : ''}
                      {fb.CV !== undefined ? ` · CV=${fb.CV}` : ''}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {renderWaveform()}
          </div>
        )}

        {tab === 'test' && (
          <div>
            {exercise ? (
              <>
                <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                  <button className="btn btn-primary" style={{ flex: 1, justifyContent: 'center' }} disabled={testing} onClick={onRunTest}>
                    {testing ? '測試執行中...' : '▶ 執行即時測試'}
                  </button>
                </div>
                <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 10 }}>
                  {onImportFile && (
                    <label className="btn btn-sm" style={{ cursor: 'pointer' }} title="匯入 .st / .txt 或 .plcedu.json 備份檔">
                      📥 匯入程式
                      <input
                        type="file"
                        accept=".st,.txt,.json"
                        hidden
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) onImportFile(f);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  )}
                  {onExportSt && (
                    <button className="btn btn-sm" onClick={onExportSt} title="下載純 IEC 61131-3 .st 程式碼">
                      匯出 .st
                    </button>
                  )}
                  <button className="btn btn-sm" onClick={onExportJson} title="下載完整 LD/ST 與過關紀錄 JSON">
                    匯出 JSON
                  </button>
                  {onCopySt && (
                    <button className="btn btn-sm" onClick={onCopySt} title="複製 ST 程式碼至剪貼簿">
                      複製 ST
                    </button>
                  )}
                </div>
                {testResult && (
                  <div>
                    <div className={`step-card ${testResult.passed ? 'done' : ''}`} style={{ borderColor: testResult.passed ? 'var(--pf)' : 'var(--er)', background: testResult.passed ? 'var(--pf-bg)' : 'var(--er-bg)' }}>
                      <div className="step-title">
                        <span>{testResult.passed ? '🎉 全部情境通過！' : '❌ 尚有未通過項目'}</span>
                        <span>
                          {testResult.steps.filter((s) => s.passed).length}/{testResult.steps.length}
                        </span>
                      </div>
                      {testResult.error && <div style={{ fontSize: 12 }}>{testResult.error}</div>}
                      {testResult.coverage && testResult.coverage.total > 0 && (
                        <div style={{ fontSize: 11.5, marginTop: 4 }}>
                          CASE 狀態覆蓋率：{testResult.coverage.covered}/{testResult.coverage.total} ({testResult.coverage.percent ?? 0}%)
                        </div>
                      )}
                      {testResult.passed && onOpenShowcase && (
                        <button
                          type="button"
                          className="btn btn-ok"
                          style={{ width: '100%', justifyContent: 'center', marginTop: 8, fontWeight: 700 }}
                          onClick={onOpenShowcase}
                        >
                          🏆 觀看 2.5D 閉迴路過關動畫
                        </button>
                      )}
                    </div>
                    {testResult.steps.map((st) => (
                      <div
                        key={st.index}
                        style={{
                          border: '1px solid var(--bd)',
                          borderLeft: `3px solid ${st.passed ? 'var(--pf)' : 'var(--er)'}`,
                          borderRadius: 6,
                          padding: '6px 8px',
                          marginBottom: 6,
                          fontSize: 11.5,
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600 }}>
                          <span>{st.passed ? '✔' : '✖'} {st.step}</span>
                          <span className="mono" style={{ fontSize: 10, color: 'var(--fg-muted)' }}>{st.t_ms}ms</span>
                        </div>
                        {!st.passed &&
                          st.checks
                            .filter((c) => !c.pass)
                            .map((c, ci) => (
                              <div key={ci} className="mono" style={{ fontSize: 10.5, color: 'var(--er)', marginTop: 3 }}>
                                {c.var}：預期 {String(c.expected)} / 實際 {String(c.actual)}
                                {c.cycle ? ` (週期 #${c.cycle})` : ''}
                              </div>
                            ))}
                      </div>
                    ))}
                  </div>
                )}
                {exerciseHistory && exerciseHistory.attempts > 0 && (
                  <div className="hist-panel" aria-label="本題測試歷程">
                    <div className="hist-panel-head">
                      <span>📈 本題練習歷程</span>
                      <span className="mono hist-panel-summary">
                        {exerciseHistory.everPassed ? '已過關 · ' : ''}
                        最佳 {exerciseHistory.bestStepsPassed}/{exerciseHistory.bestStepsTotal || '-'}
                        {exerciseHistory.bestCoveragePercent !== null
                          ? ` · 覆蓋 ${exerciseHistory.bestCoveragePercent}%`
                          : ''}
                        {` · 共 ${exerciseHistory.attempts} 次`}
                      </span>
                    </div>
                    <div className="hist-attempt-list">
                      {exerciseHistory.recent.slice(0, 4).map((at) => (
                        <div key={at.id} className="hist-attempt-row">
                          <span className={`pill ${at.passed ? 'ok' : 'er'}`} style={{ padding: '1px 6px', fontSize: 10 }}>
                            {at.passed ? 'PASS' : 'FAIL'}
                          </span>
                          <span className="mono">{at.stepsPassed}/{at.stepsTotal || '-'}</span>
                          <span className="mono hist-mode">{at.mode}</span>
                          {at.coveragePercent !== null && (
                            <span className="mono hist-cov">{at.coveragePercent}%</span>
                          )}
                          <span className="mono hist-time">{formatShortDateTime(at.timestamp)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div>
                <div style={{ fontSize: 12, color: 'var(--fg-muted)', marginBottom: 10 }}>
                  目前處於自由沙盒模式，沒有綁定情境測資。你可以隨時匯入或匯出目前的 LD/ST 作品檔案。
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {onImportFile && (
                    <label className="btn btn-primary" style={{ cursor: 'pointer' }}>
                      📥 匯入 .st / JSON
                      <input
                        type="file"
                        accept=".st,.txt,.json"
                        hidden
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) onImportFile(f);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  )}
                  {onExportSt && (
                    <button className="btn" onClick={onExportSt}>匯出 .st</button>
                  )}
                  <button className="btn" onClick={onExportJson}>匯出 JSON</button>
                  {onCopySt && (
                    <button className="btn" onClick={onCopySt}>複製 ST</button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
