import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  CoachHint,
  Diagnostic,
  ExerciseCatalogItem,
  ExercisePack,
  LdIr,
  PlcVariable,
  SimSchemaVar,
  SimState,
  TestRunResult,
  ViewMode,
  WaveSample,
} from './types/plc';
import { PlcWorkerClient } from './worker/plcClient';
import { LadderEditor } from './components/LadderEditor';
import { StEditor } from './components/StEditor';
import { GuidedPanel } from './components/GuidedPanel';
import { SimPanel } from './components/SimPanel';
import { ExerciseDrawer } from './components/ExerciseDrawer';
import { TutorDrawer } from './components/TutorDrawer';

const SANDBOX_LD: LdIr = {
  schema_version: 1,
  program: 'SandboxMain',
  variables: [
    { name: 'start', type: 'BOOL', dir: 'VAR_INPUT', comment: '啟動按鈕' },
    { name: 'stop', type: 'BOOL', dir: 'VAR_INPUT', comment: '停止按鈕' },
    { name: 'motor', type: 'BOOL', dir: 'VAR_OUTPUT', comment: '馬達輸出' },
    { name: 'run_lamp', type: 'BOOL', dir: 'VAR_OUTPUT', comment: '延時指示燈' },
    { name: 't1', type: 'TON', dir: 'VAR', comment: '延時計時器' },
  ],
  rungs: [
    {
      id: 'r1',
      comment: '自保持範例（可自由修改或切換成 ST）',
      logic: {
        kind: 'series',
        id: 's1',
        items: [
          {
            kind: 'parallel',
            id: 'p1',
            branches: [
              { kind: 'contact', id: 'n1', op: 'NO', var: 'start' },
              { kind: 'contact', id: 'n2', op: 'NO', var: 'motor' },
            ],
          },
          { kind: 'contact', id: 'n3', op: 'NC', var: 'stop' },
        ],
      },
      outputs: [{ kind: 'coil', id: 'c1', op: 'NORMAL', var: 'motor' }],
    },
    {
      id: 'r2',
      comment: '馬達啟動滿 2 秒亮指示燈',
      logic: { kind: 'contact', id: 'n4', op: 'NO', var: 'motor' },
      outputs: [
        {
          kind: 'fb',
          id: 'fb1',
          fb_type: 'TON',
          instance: 't1',
          params: { PT: 'T#2s' },
          eno_outputs: [{ kind: 'coil', id: 'c2', op: 'NORMAL', var: 'run_lamp' }],
        },
      ],
    },
  ],
};

function makeEmptyLdFromVars(program: string, vars: PlcVariable[]): LdIr {
  const safeName = program.replace(/[^A-Za-z0-9_]/g, '_') || 'Main';
  const boolIn = vars.find((v) => v.dir === 'VAR_INPUT' && v.type === 'BOOL')?.name || 'in1';
  const boolOut = vars.find((v) => v.dir === 'VAR_OUTPUT' && v.type === 'BOOL')?.name || 'out1';
  return {
    schema_version: 1,
    program: safeName,
    variables: vars,
    rungs: [
      {
        id: 'r1',
        comment: '請開始設計階梯迴路',
        logic: { kind: 'contact', id: 'n1', op: 'NO', var: boolIn },
        outputs: [{ kind: 'coil', id: 'c1', op: 'NORMAL', var: boolOut }],
      },
    ],
  };
}

export default function App() {
  const clientRef = useRef<PlcWorkerClient | null>(null);
  const [enginePhase, setEnginePhase] = useState('loading');
  const [engineMsg, setEngineMsg] = useState('準備載入模擬引擎...');
  const [engineVersion, setEngineVersion] = useState('');

  const [catalog, setCatalog] = useState<ExerciseCatalogItem[]>([]);
  const [exercise, setExercise] = useState<ExercisePack | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [tutorOpen, setTutorOpen] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = document.documentElement.dataset.theme;
    if (saved === 'light' || saved === 'dark') return saved;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });

  // Authoring state: which side is the live source of truth?
  const [authorMode, setAuthorMode] = useState<'LD' | 'ST'>('LD');
  const [viewMode, setViewMode] = useState<ViewMode>('SPLIT');
  const [ldIr, setLdIr] = useState<LdIr>(SANDBOX_LD);
  const [stCode, setStCode] = useState<string>('');
  const [instSt, setInstSt] = useState<string>('');
  const [pfIds, setPfIds] = useState<string[]>([]);
  const [diagnostics, setDiagnostics] = useState<Diagnostic[]>([]);
  const [ldConvMode, setLdConvMode] = useState<'native' | 'hybrid'>('native');
  const [stParseStale, setStParseStale] = useState(false);

  const [rungToStLines, setRungToStLines] = useState<Record<string, [number, number]>>({});
  const [stLineToRung, setStLineToRung] = useState<Record<string, { rungId: string }>>({});
  const [hlRungId, setHlRungId] = useState<string | null>(null);

  // Simulation state
  const [simSchema, setSimSchema] = useState<SimSchemaVar[]>([]);
  const [simState, setSimState] = useState<SimState | null>(null);
  const [simError, setSimError] = useState<string | null>(null);
  const [pendingInputs, setPendingInputs] = useState<Record<string, boolean | number | string>>({});
  const pendingRef = useRef(pendingInputs);
  pendingRef.current = pendingInputs;
  const [running, setRunning] = useState(false);
  const [wave, setWave] = useState<WaveSample[]>([]);

  // Test & guided step state
  const [testResult, setTestResult] = useState<TestRunResult | null>(null);
  const [testing, setTesting] = useState(false);
  const [stepPassed, setStepPassed] = useState<Record<string, boolean>>({});
  const [checkingStepId, setCheckingStepId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((t) => (t === msg ? null : t)), 2800);
  };

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem('plcedu.theme', next);
    } catch {}
  };

  const appendWave = useCallback((state: SimState) => {
    setWave((prev) => {
      const vals: Record<string, number | boolean> = {};
      Object.entries(state.vars).forEach(([k, v]) => {
        if (typeof v === 'boolean' || typeof v === 'number') vals[k] = v;
      });
      return [...prev.slice(-49), { cycle: state.cycle, timeMs: state.timeMs, vals }];
    });
  }, []);

  // Init Pyodide worker + fetch catalog
  useEffect(() => {
    const client = new PlcWorkerClient((phase, msg) => {
      setEnginePhase(phase);
      setEngineMsg(msg);
    });
    clientRef.current = client;

    client
      .init()
      .then((info) => {
        setEngineVersion(`plc-st ${info.plcStVersion}`);
        setEnginePhase('ready');
        setEngineMsg('模擬引擎就緒');
      })
      .catch((err) => {
        setEnginePhase('error');
        setEngineMsg(err?.message || '引擎載入失敗');
      });

    fetch('./exercises/catalog.json')
      .then((r) => r.json())
      .then(async (items: ExerciseCatalogItem[]) => {
        setCatalog(items);
        const initial = items.find((i) => i.exercise_id === 'B-01') || items[0];
        if (initial) {
          const ex: ExercisePack = await fetch(`./exercises/${initial.file}`).then((r) => r.json());
          loadExercisePack(ex);
        }
      })
      .catch(() => {});

    return () => {
      client.dispose();
    };
  }, []);

  const loadExercisePack = (ex: ExercisePack) => {
    setRunning(false);
    setExercise(ex);
    setStepPassed({});
    setTestResult(null);
    setWave([]);
    setPendingInputs({});
    setStParseStale(false);
    if (ex.default_mode === 'LD' && ex.starter_ld) {
      setAuthorMode('LD');
      setViewMode('SPLIT');
      setLdIr(ex.starter_ld);
      setStCode('');
    } else if (ex.default_mode === 'ST' && ex.starter_st) {
      setAuthorMode('ST');
      setViewMode('SPLIT');
      setStCode(ex.starter_st);
      setLdIr(makeEmptyLdFromVars(ex.exercise_id, ex.variables));
    } else if (ex.starter_ld) {
      setAuthorMode('LD');
      setViewMode('SPLIT');
      setLdIr(ex.starter_ld);
    } else {
      setAuthorMode('ST');
      setViewMode('SPLIT');
      setStCode(ex.starter_st || ex.reference_st);
    }
  };

  const openExercise = async (item: ExerciseCatalogItem) => {
    const ex: ExercisePack = await fetch(`./exercises/${item.file}`).then((r) => r.json());
    loadExercisePack(ex);
    showToast(`已載入：${ex.exercise_id} ${ex.title}`);
  };

  const openSandbox = () => {
    setRunning(false);
    setExercise(null);
    setStepPassed({});
    setTestResult(null);
    setWave([]);
    setPendingInputs({});
    setAuthorMode('LD');
    setViewMode('SPLIT');
    setLdIr(SANDBOX_LD);
    showToast('已開啟自由沙盒模式');
  };

  // Real-time LD -> ST compile + live simulation reload
  useEffect(() => {
    if (enginePhase !== 'ready' || authorMode !== 'LD') return;
    const t = window.setTimeout(async () => {
      const client = clientRef.current;
      if (!client) return;
      try {
        const res = await client.compileLd(ldIr);
        const allDiags = [...(res.diagnostics || []), ...(res.issues || [])];
        setDiagnostics(allDiags);
        setRungToStLines(res.rungToStLines || {});
        setStLineToRung(res.stLineToRung || {});
        setLdConvMode(res.mode || 'native');
        if (res.ok) {
          setStCode(res.displaySt);
          setInstSt(res.instrumentedSt);
          setPfIds(res.pfIds || []);
          setStParseStale(false);
          const loadRes = await client.simLoad(res.instrumentedSt, exercise?.scan_ms || 100, res.pfIds || []);
          if (loadRes.ok && loadRes.state) {
            setSimError(null);
            setSimSchema(loadRes.schema || []);
            setSimState(loadRes.state);
            setWave([]);
            appendWave(loadRes.state);
          } else {
            setSimError(loadRes.error || '載入模擬失敗');
          }
        } else {
          setSimError('階梯圖有錯誤，請查看左側診斷區。');
        }
      } catch (err: any) {
        setSimError(err?.message || String(err));
      }
    }, 160);
    return () => window.clearTimeout(t);
  }, [ldIr, authorMode, enginePhase, exercise?.scan_ms, appendWave]);

  // Real-time ST -> LD compile + live simulation reload
  useEffect(() => {
    if (enginePhase !== 'ready' || authorMode !== 'ST' || !stCode.trim()) return;
    const t = window.setTimeout(async () => {
      const client = clientRef.current;
      if (!client) return;
      try {
        const res = await client.compileSt(stCode, true);
        setDiagnostics(res.issues || []);
        if (res.ldResult?.ok && res.ldResult.ldIr) {
          setLdIr(res.ldResult.ldIr);
          setStLineToRung(res.ldResult.stLineToRung || {});
          setLdConvMode(res.ldResult.mode || 'native');
          setStParseStale(false);
        } else if (res.ldResult && !res.ldResult.ok) {
          setStParseStale(true);
        }
        if (res.ok) {
          setInstSt(stCode);
          setPfIds([]);
          const loadRes = await client.simLoad(stCode, exercise?.scan_ms || 100, []);
          if (loadRes.ok && loadRes.state) {
            setSimError(null);
            setSimSchema(loadRes.schema || []);
            setSimState(loadRes.state);
            setWave([]);
            appendWave(loadRes.state);
          } else {
            setSimError(loadRes.error || '載入模擬失敗');
          }
        } else {
          setSimError('ST 程式尚有語法或型別錯誤，請看診斷區。');
        }
      } catch (err: any) {
        setSimError(err?.message || String(err));
      }
    }, 240);
    return () => window.clearTimeout(t);
  }, [stCode, authorMode, enginePhase, exercise?.scan_ms, appendWave]);

  // Continuous scan loop
  const stepOnce = useCallback(
    async (cycles = 1) => {
      const client = clientRef.current;
      if (!client || enginePhase !== 'ready') return;
      const res = await client.simStep(cycles, pendingRef.current);
      if (res.ok && res.state) {
        setSimState(res.state);
        appendWave(res.state);
      }
    },
    [enginePhase, appendWave]
  );

  useEffect(() => {
    if (!running || enginePhase !== 'ready') return;
    let alive = true;
    const loop = async () => {
      if (!alive) return;
      await stepOnce(1);
      if (alive) timer = window.setTimeout(loop, 140);
    };
    let timer = window.setTimeout(loop, 140);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [running, enginePhase, stepOnce]);

  const handleSetInput = (name: string, val: boolean | number | string) => {
    setPendingInputs((prev) => ({ ...prev, [name]: val }));
  };

  const handleReset = async (restart: 'cold' | 'warm') => {
    setRunning(false);
    setPendingInputs({});
    const res = await clientRef.current?.simReset(restart);
    if (res?.ok && res.state) {
      setSimState(res.state);
      setWave([]);
      appendWave(res.state);
    }
  };

  const convertToStAuthor = () => {
    if (authorMode === 'ST') return;
    setAuthorMode('ST');
    showToast('已轉成可編輯 ST（保留原 LD 編譯結果）');
  };

  const convertToLdAuthor = async () => {
    if (authorMode === 'LD') return;
    if (stParseStale) {
      showToast('目前 ST 尚有語法錯誤，請先修正再轉換回 Ladder。');
      return;
    }
    setAuthorMode('LD');
    showToast(
      ldConvMode === 'hybrid'
        ? '已轉為 Ladder（部分進階語法保留於 ST 內嵌方塊中）'
        : '已完整轉換為可編輯 IEC Ladder！'
    );
  };

  const handleRunTest = async () => {
    if (!exercise || !clientRef.current) return;
    setTesting(true);
    try {
      const codeToRun = authorMode === 'LD' ? stCode : stCode;
      const res = await clientRef.current.runTest(codeToRun, exercise.scenario);
      setTestResult(res);
      if (res.passed) {
        const hasDoubleCoil = diagnostics.some((d) => d.code === 'LD-W01');
        if (hasDoubleCoil) {
          showToast('情境通過，但仍有雙線圈警告 LD-W01，建議一併修復！');
        } else {
          showToast(`🎉 ${exercise.exercise_id} 全部測試通過！`);
        }
      }
    } finally {
      setTesting(false);
    }
  };

  const handleCheckStep = async (stepId: string, scenario: Record<string, unknown>) => {
    if (!clientRef.current) return;
    setCheckingStepId(stepId);
    try {
      const res = await clientRef.current.runTest(stCode, scenario);
      setTestResult(res);
      const hasDoubleCoil = diagnostics.some((d) => d.code === 'LD-W01');
      if (res.passed && !(exercise?.exercise_id === 'G0-03' && hasDoubleCoil)) {
        setStepPassed((p) => ({ ...p, [stepId]: true }));
        showToast('✔ 本步驟驗證通過！');
      } else {
        setStepPassed((p) => ({ ...p, [stepId]: false }));
        showToast('尚未完全通過，請查看「即時測試」或開啟引導助教');
      }
    } finally {
      setCheckingStepId(null);
    }
  };

  const handleLoadReference = () => {
    if (!exercise) return;
    setAuthorMode('ST');
    setStCode(exercise.reference_st);
    setViewMode('SPLIT');
    showToast('已載入參考解（可即時觀察 ST → Ladder 轉換結果）');
  };

  const handleExportJson = () => {
    const payload = {
      exported_at: new Date().toISOString(),
      exercise_id: exercise?.exercise_id || 'SANDBOX',
      author_mode: authorMode,
      ld_ir: ldIr,
      st_code: stCode,
      test_passed: testResult?.passed ?? null,
      guided_passed: stepPassed,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${(exercise?.exercise_id || 'sandbox').toLowerCase()}.plcedu.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    showToast('已匯出練習紀錄 JSON');
  };

  const handleAskOfflineCoach = async (stage: number): Promise<CoachHint> => {
    const failStep = testResult?.steps.find((s) => !s.passed);
    const failCheck = failStep?.checks.find((c) => !c.pass);
    const res = await clientRef.current!.getCoachHint({
      hint_stage: stage,
      mode: authorMode,
      static_issues: diagnostics,
      exercise_hints: exercise?.hints || [],
      failing_test: failStep
        ? {
            step_name: failStep.step,
            cycle: failCheck?.cycle ?? null,
            var: failCheck?.var,
            expected: failCheck?.expected,
            actual: failCheck?.actual,
            violated_invariant: failCheck?.expr ? failCheck.var : null,
          }
        : null,
    });
    return res.hint;
  };

  const highlightedStLines = useMemo<[number, number] | null>(() => {
    if (!hlRungId) return null;
    if (authorMode === 'LD') return rungToStLines[hlRungId] || null;
    const found = ldIr.rungs.find((r) => r.id === hlRungId);
    return found?.sourceLines || null;
  }, [hlRungId, authorMode, rungToStLines, ldIr.rungs]);

  const currentVariables: PlcVariable[] = authorMode === 'LD' ? ldIr.variables : exercise?.variables || ldIr.variables;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-dot">LD</div>
          <span>PLC Edu Lab</span>
          <span className="brand-sub">IEC 61131-3</span>
        </div>

        <div className="topbar-sep" />

        <button className="btn btn-sm" onClick={() => setDrawerOpen(true)}>
          📚 {exercise ? `${exercise.exercise_id} · ${exercise.title}` : '自由沙盒'} ▾
        </button>

        <div className="seg" role="group" aria-label="檢視模式">
          <button className={viewMode === 'LD' ? 'active' : ''} onClick={() => setViewMode('LD')}>Ladder</button>
          <button className={viewMode === 'SPLIT' ? 'active' : ''} onClick={() => setViewMode('SPLIT')}>雙視圖</button>
          <button className={viewMode === 'ST' ? 'active' : ''} onClick={() => setViewMode('ST')}>ST</button>
        </div>

        {authorMode === 'LD' ? (
          <button className="btn btn-sm btn-primary" onClick={convertToStAuthor} title="將目前 Ladder 編譯結果轉為 ST 自由編輯">
            LD → 轉成 ST 編輯
          </button>
        ) : (
          <button className="btn btn-sm btn-primary" onClick={convertToLdAuthor} title="將目前 ST AST 轉成 Ladder 圖形編輯">
            ST → 轉成 LD 編輯
          </button>
        )}

        <div className="topbar-spacer" />

        <span
          className={`pill ${enginePhase === 'ready' ? 'ok' : enginePhase === 'error' ? 'er' : 'wn'}`}
          title={engineMsg}
        >
          <span className="dot" />
          {enginePhase === 'ready' ? engineVersion || '引擎就緒' : enginePhase === 'error' ? '引擎異常' : '載入引擎中...'}
        </span>

        <button className="btn btn-sm" onClick={() => setTutorOpen(true)}>🤖 引導助教</button>
        <button className="btn btn-sm btn-ghost" onClick={toggleTheme} title="切換深淺色主題">
          {theme === 'dark' ? '☀' : '☾'}
        </button>
      </header>

      <main className="workspace">
        <GuidedPanel
          exercise={exercise}
          viewMode={viewMode}
          diagnostics={diagnostics}
          variables={currentVariables}
          stepPassed={stepPassed}
          checkingStepId={checkingStepId}
          onCheckStep={handleCheckStep}
          onLoadReference={handleLoadReference}
          onAddVariable={(v) =>
            setLdIr((prev) => ({
              ...prev,
              variables: prev.variables.some((x) => x.name === v.name) ? prev.variables : [...prev.variables, v],
            }))
          }
          onJumpRung={(rid) => setHlRungId(rid)}
        />

        <section className="pane-center">
          <div className={`editor-split ${viewMode === 'SPLIT' ? 'side-by-side' : ''}`}>
            {viewMode !== 'ST' && (
              <div className="editor-card">
                <div className="editor-header">
                  <span>Ladder 階梯圖</span>
                  <span className={`pill ${authorMode === 'LD' ? 'ac' : ''}`}>
                    {authorMode === 'LD' ? '編輯主檔' : stParseStale ? '語法未完 · 顯示上版' : `即時預覽 · ${ldConvMode === 'hybrid' ? '含 ST 方塊' : '純 LD'}`}
                  </span>
                  <div className="editor-header-spacer" />
                  <span style={{ fontSize: 10.5, color: 'var(--fg-muted)' }}>
                    {authorMode === 'LD' ? '綠線 = 掃描即時能流' : '即時 AST 結構預覽'}
                  </span>
                </div>
                <LadderEditor
                  ldIr={ldIr}
                  readOnly={authorMode !== 'LD'}
                  pf={simState?.pf}
                  fbs={simState?.fbs}
                  diagnostics={diagnostics}
                  highlightedRungId={hlRungId}
                  onHighlightRung={setHlRungId}
                  onChange={setLdIr}
                />
              </div>
            )}

            {viewMode !== 'LD' && (
              <div className="editor-card">
                <div className="editor-header">
                  <span style={{ whiteSpace: 'nowrap' }}>IEC ST 程式碼</span>
                  <span className={`pill ${authorMode === 'ST' ? 'ac' : ''}`}>
                    {authorMode === 'ST' ? '編輯主檔' : '即時同步預覽（唯讀）'}
                  </span>
                  <div className="editor-header-spacer" />
                  {diagnostics.some((d) => d.severity === 'error') && (
                    <span className="pill er">語法/型別錯誤</span>
                  )}
                </div>
                <StEditor
                  value={stCode}
                  readOnly={authorMode !== 'ST'}
                  onChange={setStCode}
                  highlightLines={highlightedStLines}
                  diagnostics={diagnostics}
                  onCursorLine={(ln) => {
                    const hit = stLineToRung[String(ln)];
                    if (hit) setHlRungId(hit.rungId);
                  }}
                />
              </div>
            )}
          </div>
        </section>

        <SimPanel
          exercise={exercise}
          simState={simState}
          schema={simSchema}
          running={running}
          simError={simError}
          pendingInputs={pendingInputs}
          wave={wave}
          testResult={testResult}
          testing={testing}
          onToggleRun={() => setRunning((r) => !r)}
          onStep={stepOnce}
          onReset={handleReset}
          onSetInput={handleSetInput}
          onRunTest={handleRunTest}
          onExportJson={handleExportJson}
        />
      </main>

      <footer className="disclaimer-bar">
        <span>⚠ 非安全等級教學模擬空間：急停與高風險防護須實作於認證安全繼電器 / 安全 PLC（ISO 13849 / IEC 61508）。</span>
        <span style={{ opacity: 0.85 }}>{toast ? `📣 ${toast}` : '核心：plc-st-auto (Pyodide 純網頁免後端)'}</span>
      </footer>

      <ExerciseDrawer
        open={drawerOpen}
        catalog={catalog}
        currentId={exercise?.exercise_id ?? null}
        onClose={() => setDrawerOpen(false)}
        onSelectExercise={openExercise}
        onOpenSandbox={openSandbox}
      />

      <TutorDrawer
        open={tutorOpen}
        exercise={exercise}
        mode={authorMode}
        currentSt={stCode}
        diagnostics={diagnostics}
        testResult={testResult}
        onAskOfflineCoach={handleAskOfflineCoach}
        onClose={() => setTutorOpen(false)}
      />
    </div>
  );
}
