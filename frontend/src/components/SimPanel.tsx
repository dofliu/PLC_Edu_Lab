import React, { useState } from 'react';
import type { ExercisePack, SimSchemaVar, SimState, TestRunResult, WaveSample } from '../types/plc';

interface Props {
  exercise: ExercisePack | null;
  simState: SimState | null;
  schema: SimSchemaVar[];
  running: boolean;
  simError: string | null;
  pendingInputs: Record<string, boolean | number | string>;
  wave: WaveSample[];
  testResult: TestRunResult | null;
  testing: boolean;
  onToggleRun: () => void;
  onStep: (cycles: number) => void;
  onReset: (restart: 'cold' | 'warm') => void;
  onSetInput: (name: string, val: boolean | number | string) => void;
  onRunTest: () => void;
  onExportJson: () => void;
  activeTab?: 'sim' | 'test';
  onTabChange?: (t: 'sim' | 'test') => void;
}

const MotorWidget: React.FC<{
  state: SimState;
  schema: SimSchemaVar[];
  pending: Record<string, boolean | number | string>;
  onSetInput: (name: string, val: boolean | number | string) => void;
}> = ({ state, schema, pending, onSetInput }) => {
  const vars = state.vars;
  const fwd = Boolean(vars.motor ?? vars.fwd ?? vars.motor_fwd ?? vars.main_contactor ?? vars.run);
  const rev = Boolean(vars.rev ?? vars.motor_rev);
  const fault = Boolean(vars.fault_lamp ?? vars.fault ?? vars.alarm);
  const inputNames = schema.filter((v) => v.section === 'input' && v.type === 'BOOL').map((v) => v.name);

  return (
    <div className="widget-box">
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10 }}>
        <svg width="86" height="86" viewBox="0 0 100 100" aria-label="馬達模擬圖">
          <circle cx="50" cy="50" r="42" fill="var(--surface)" stroke={fault ? '#ef4444' : fwd || rev ? 'var(--pf)' : 'var(--bd-strong)'} strokeWidth="5" />
          <g className={rev ? 'motor-spin-rev' : fwd ? 'motor-spin-fwd' : ''}>
            <line x1="50" y1="18" x2="50" y2="82" stroke={fwd || rev ? 'var(--pf)' : 'var(--wire)'} strokeWidth="6" strokeLinecap="round" />
            <line x1="18" y1="50" x2="82" y2="50" stroke={fwd || rev ? 'var(--pf)' : 'var(--wire)'} strokeWidth="6" strokeLinecap="round" />
            <circle cx="50" cy="50" r="10" fill={fwd || rev ? 'var(--pf)' : 'var(--wire)'} />
          </g>
        </svg>
        <div style={{ flex: 1, fontSize: 12 }}>
          <div style={{ fontWeight: 700, marginBottom: 4 }}>2D 馬達控制面板</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            <span>
              狀態：
              <strong style={{ color: fault ? '#ef4444' : fwd || rev ? 'var(--pf)' : 'var(--fg-muted)' }}>
                {fault ? '故障跳脫' : rev ? '反轉運轉' : fwd ? '運轉中' : '停止待機'}
              </strong>
            </span>
            {Object.entries(state.outputImage).slice(0, 4).map(([k, v]) => (
              <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 6, fontFamily: 'var(--font-code)', fontSize: 11 }}>
                <span className={`led-dot ${k.includes('fault') || k.includes('alarm') ? 'err' : ''} ${v ? 'on' : ''}`} />
                <span>{k}: {String(v)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="io-grid">
        {inputNames.map((name) => {
          const val = Boolean(name in pending ? pending[name] : state.inputImage[name]);
          return (
            <button
              key={name}
              className={`io-btn ${val ? 'on' : ''}`}
              onClick={() => onSetInput(name, !val)}
              title="點擊切換 ON / OFF（將於下個掃描週期讀入輸入映像）"
            >
              <span>{name}</span>
              <span>{val ? 'ON' : 'OFF'}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export const SimPanel: React.FC<Props> = ({
  exercise,
  simState,
  schema,
  running,
  simError,
  pendingInputs,
  wave,
  testResult,
  testing,
  onToggleRun,
  onStep,
  onReset,
  onSetInput,
  onRunTest,
  onExportJson,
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

            {simState && exercise?.widget === 'motor_panel' ? (
              <MotorWidget state={simState} schema={schema} pending={pendingInputs} onSetInput={onSetInput} />
            ) : simState ? (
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
                <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
                  <button className="btn btn-primary" style={{ flex: 1, justifyContent: 'center' }} disabled={testing} onClick={onRunTest}>
                    {testing ? '測試執行中...' : '▶ 執行即時測試'}
                  </button>
                  <button className="btn" onClick={onExportJson} title="匯出練習紀錄 JSON">
                    匯出
                  </button>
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
              </>
            ) : (
              <div>
                <div style={{ fontSize: 12, color: 'var(--fg-muted)', marginBottom: 10 }}>
                  目前處於自由沙盒模式，沒有綁定情境測資。你可以隨時匯出目前的 LD/ST 作品備份。
                </div>
                <button className="btn btn-primary" onClick={onExportJson}>匯出沙盒作品 JSON</button>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
