import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  CoachHint,
  Diagnostic,
  ExerciseCatalogItem,
  ExerciseDraft,
  ExerciseHistorySummary,
  ExercisePack,
  LdIr,
  LogicNode,
  PlcVariable,
  SimSchemaVar,
  SimState,
  StudentProfile,
  TeacherConfig,
  TestRunResult,
  ViewMode,
  WaveSample,
} from './types/plc';
import { PlcWorkerClient } from './worker/plcClient';
import { LadderEditor } from './components/LadderEditor';
import { StEditor, type StEditorHandle } from './components/StEditor';
import { GuidedPanel } from './components/GuidedPanel';
import { SimPanel } from './components/SimPanel';
import { LiveTwinView } from './components/LiveTwinView';
import {
  DEFAULT_TEACHER_CONFIG,
  decodeTeacherConfig,
  getDueDateBadge,
} from './utils/teacherConfig';
import { isExercisePassed, storageAdapter } from './utils/storageAdapter';
import {
  buildPortfolioFilename,
  buildPrintablePortfolioHtml,
  buildStudentCsv,
  buildStudentPortfolio,
} from './utils/portfolio';

const ExerciseDrawer = lazy(() => import('./components/ExerciseDrawer'));
const TutorDrawer = lazy(() => import('./components/TutorDrawer'));
const ShowcaseStage = lazy(() => import('./components/ShowcaseStage'));
const StudentProfileModal = lazy(() => import('./components/StudentProfileModal'));
const TeacherAdminDrawer = lazy(() => import('./components/TeacherAdminDrawer'));
const HelpModal = lazy(() => import('./components/HelpModal'));
import {
  EMPTY_STUDENT_PROFILE,
  clearStudentProfile,
  formatShortTime,
  formatStudentLabel,
  hasStudentIdentity,
  loadAllDrafts,
  loadStudentProfile,
  removeDraft,
  saveDraft,
  saveStudentProfile,
} from './utils/studentStorage';

type MobileTab = 'live' | 'guide' | 'ld' | 'st' | 'test';
const ST_SNIPPETS = [':= ', 'AND ', 'OR ', 'NOT ', ';', '(', ')', 'IF ', 'THEN\n  ', 'ELSE\n  ', 'END_IF;', 'TRUE', 'FALSE', 'T#1s'];

function loadInitialTeacherConfig(): { cfg: TeacherConfig; fromUrl: boolean } {
  try {
    const raw = new URLSearchParams(window.location.search).get('cfg');
    if (raw) {
      const decoded = decodeTeacherConfig(raw);
      if (decoded) {
        storageAdapter.saveAdminConfig(decoded);
        return { cfg: decoded, fromUrl: true };
      }
    }
    const saved = storageAdapter.loadAdminConfig();
    if (saved) {
      return { cfg: saved, fromUrl: false };
    }
  } catch {}
  return { cfg: DEFAULT_TEACHER_CONFIG, fromUrl: false };
}

function makeEmptyStFromVars(program: string, vars: PlcVariable[]): string {
  const safeName = program.replace(/[^A-Za-z0-9_]/g, '_') || 'Main';
  const groups: Record<string, PlcVariable[]> = {};
  for (const v of vars) {
    (groups[v.dir] ||= []).push(v);
  }
  const lines = [`PROGRAM ${safeName}`];
  for (const sec of ['VAR_INPUT', 'VAR_OUTPUT', 'VAR_IN_OUT', 'VAR', 'VAR_CONSTANT']) {
    const items = groups[sec];
    if (!items?.length) continue;
    lines.push(sec === 'VAR_CONSTANT' ? 'VAR CONSTANT' : sec);
    for (const v of items) {
      const init = v.init !== undefined && v.init !== null ? ` := ${String(v.init)}` : '';
      const cmt = v.comment ? ` (* ${v.comment} *)` : '';
      lines.push(`  ${v.name} : ${v.type}${init};${cmt}`);
    }
    lines.push('END_VAR');
  }
  lines.push('', '(* 請在此撰寫 IEC 61131-3 ST 控制邏輯 *)', '', 'END_PROGRAM');
  return lines.join('\n');
}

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
  const stEditorRef = useRef<StEditorHandle | null>(null);
  const [enginePhase, setEnginePhase] = useState('loading');
  const [engineMsg, setEngineMsg] = useState('準備載入模擬引擎...');
  const [engineVersion, setEngineVersion] = useState('');

  const [catalog, setCatalog] = useState<ExerciseCatalogItem[]>([]);
  const [exercise, setExercise] = useState<ExercisePack | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [tutorOpen, setTutorOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [studentProfile, setStudentProfile] = useState<StudentProfile>(() => loadStudentProfile());
  const [drafts, setDrafts] = useState<Record<string, ExerciseDraft>>(() => loadAllDrafts());
  const initCfgRef = useRef<{ cfg: TeacherConfig; fromUrl: boolean } | null>(null);
  if (!initCfgRef.current) initCfgRef.current = loadInitialTeacherConfig();
  const [teacherConfig, setTeacherConfig] = useState<TeacherConfig>(() => initCfgRef.current!.cfg);
  const teacherConfigRef = useRef(teacherConfig);
  teacherConfigRef.current = teacherConfig;
  const catalogRef = useRef(catalog);
  catalogRef.current = catalog;
  const draftsRef = useRef(drafts);
  draftsRef.current = drafts;
  const [mobileTab, setMobileTab] = useState<MobileTab>('live');
  const [simTab, setSimTab] = useState<'sim' | 'test'>('sim');
  const [showStInLive, setShowStInLive] = useState(true);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = document.documentElement.dataset.theme;
    if (saved === 'light' || saved === 'dark') return saved;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });

  // Authoring state: which side is the live source of truth?
  const [authorMode, setAuthorMode] = useState<'LD' | 'ST'>('LD');
  const [viewMode, setViewMode] = useState<ViewMode>('SPLIT');
  const [ldIr, setLdIr] = useState<LdIr>(SANDBOX_LD);
  const [ldUndoStack, setLdUndoStack] = useState<LdIr[]>([]);
  const [ldRedoStack, setLdRedoStack] = useState<LdIr[]>([]);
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
  const toastTimerRef = useRef<number | null>(null);
  const draftTimerRef = useRef<number | null>(null);
  const draftDirtyRef = useRef(false);
  const exerciseRef = useRef<ExercisePack | null>(exercise);
  exerciseRef.current = exercise;
  const authorModeRef = useRef<'LD' | 'ST'>(authorMode);
  authorModeRef.current = authorMode;
  const ldIrRef = useRef<LdIr>(ldIr);
  ldIrRef.current = ldIr;
  const stCodeRef = useRef<string>(stCode);
  stCodeRef.current = stCode;
  const stepPassedRef = useRef<Record<string, boolean>>(stepPassed);
  stepPassedRef.current = stepPassed;
  const [unlockedRewards, setUnlockedRewards] = useState<Record<string, boolean>>(() =>
    storageAdapter.loadUnlocked()
  );
  const [historyMap, setHistoryMap] = useState<Record<string, ExerciseHistorySummary>>(() =>
    storageAdapter.loadHistory()
  );
  const [showcaseMode, setShowcaseMode] = useState<null | 'student' | 'ref_preview'>(null);
  const [showcaseSimState, setShowcaseSimState] = useState<SimState | null>(null);
  const [showcaseSchema, setShowcaseSchema] = useState<SimSchemaVar[]>([]);

  const showToast = useCallback((msg: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast(msg);
    toastTimerRef.current = window.setTimeout(() => {
      setToast((t) => (t === msg ? null : t));
      toastTimerRef.current = null;
    }, 3000);
  }, []);

  const flushDraftNow = useCallback(() => {
    if (draftTimerRef.current !== null) {
      window.clearTimeout(draftTimerRef.current);
      draftTimerRef.current = null;
    }
    if (!draftDirtyRef.current) return;
    const key = exerciseRef.current?.exercise_id || 'SANDBOX';
    const nextDraft: ExerciseDraft = {
      exerciseId: key,
      authorMode: authorModeRef.current,
      ldIr: ldIrRef.current,
      stCode: stCodeRef.current,
      stepPassed: stepPassedRef.current,
      updatedAt: new Date().toISOString(),
    };
    draftDirtyRef.current = false;
    if (saveDraft(nextDraft)) {
      setDrafts((prev) => ({ ...prev, [key]: nextDraft }));
    }
  }, []);

  const scheduleDraftSave = useCallback(() => {
    draftDirtyRef.current = true;
    if (draftTimerRef.current !== null) {
      window.clearTimeout(draftTimerRef.current);
    }
    draftTimerRef.current = window.setTimeout(() => {
      draftTimerRef.current = null;
      flushDraftNow();
    }, 450);
  }, [flushDraftNow]);

  const handleSaveProfile = (next: StudentProfile) => {
    if (saveStudentProfile(next)) {
      const saved = loadStudentProfile();
      setStudentProfile(saved);
      showToast(hasStudentIdentity(saved) ? `已儲存學生身分：${formatStudentLabel(saved)}` : '已清除學生身分資訊');
    } else {
      showToast('瀏覽器儲存空間不足，無法儲存身分');
    }
  };

  const handleClearProfile = () => {
    clearStudentProfile();
    setStudentProfile(EMPTY_STUDENT_PROFILE);
    showToast('已清除本機學生身分資訊');
  };

  useEffect(() => {
    const onBeforeUnload = () => {
      flushDraftNow();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      flushDraftNow();
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, [flushDraftNow]);

  const updateTeacherConfig = (next: TeacherConfig) => {
    setTeacherConfig(next);
    teacherConfigRef.current = next;
    storageAdapter.saveAdminConfig(next);
    if (next.lockedMode === 'LD' && authorMode !== 'LD') {
      setAuthorMode('LD');
    } else if (next.lockedMode === 'ST' && authorMode !== 'ST') {
      setAuthorMode('ST');
    }
  };

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    document.documentElement.dataset.theme = next;
    storageAdapter.saveTheme(next);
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
    if (initCfgRef.current?.fromUrl) {
      showToast('已套用老師分享的課堂開放設定');
    }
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
        const cfg = teacherConfigRef.current;
        const disabled = new Set(cfg.disabledIds || []);
        const openItems = items.filter((i) => cfg.enabledTiers[i.tier] && !disabled.has(i.exercise_id));
        const initial = openItems.find((i) => i.exercise_id === 'B-01') || openItems[0];
        if (initial) {
          const ex: ExercisePack = await fetch(`./exercises/${initial.file}`).then((r) => r.json());
          const restored = loadExercisePack(ex, cfg);
          if (restored) {
            showToast(`已恢復 ${ex.exercise_id} 上次自動存檔草稿`);
          }
        }
      })
      .catch(() => {});

    return () => {
      client.dispose();
    };
  }, []);

  const loadExercisePack = (ex: ExercisePack, cfgOverride?: TeacherConfig, ignoreDraft = false): boolean => {
    const cfg = cfgOverride ?? teacherConfigRef.current;
    if (draftTimerRef.current !== null) {
      window.clearTimeout(draftTimerRef.current);
      draftTimerRef.current = null;
    }
    draftDirtyRef.current = false;
    setRunning(false);
    setExercise(ex);
    exerciseRef.current = ex;
    setTestResult(null);
    setWave([]);
    setPendingInputs({});
    pendingRef.current = {};
    setSimSchema([]);
    setSimState(null);
    setStParseStale(false);
    setLdUndoStack([]);
    setLdRedoStack([]);

    const saved = !ignoreDraft ? draftsRef.current[ex.exercise_id] : undefined;
    if (saved) {
      const nextMode: 'LD' | 'ST' =
        cfg.lockedMode || (saved.authorMode === 'ST' ? 'ST' : ex.starter_ld || saved.ldIr ? 'LD' : 'ST');
      setAuthorMode(nextMode);
      authorModeRef.current = nextMode;
      setViewMode((v) => (v === 'LIVE' ? 'LIVE' : 'SPLIT'));
      setLdIr(saved.ldIr);
      ldIrRef.current = saved.ldIr;
      setStCode(saved.stCode);
      stCodeRef.current = saved.stCode;
      setStepPassed(saved.stepPassed || {});
      stepPassedRef.current = saved.stepPassed || {};
      return true;
    }

    setStepPassed({});
    stepPassedRef.current = {};
    const preferMode = cfg.lockedMode || ex.default_mode;
    if (preferMode === 'LD' && ex.starter_ld) {
      setAuthorMode('LD');
      authorModeRef.current = 'LD';
      setViewMode((v) => (v === 'LIVE' ? 'LIVE' : 'SPLIT'));
      setLdIr(ex.starter_ld);
      ldIrRef.current = ex.starter_ld;
      setStCode('');
      stCodeRef.current = '';
    } else if (preferMode === 'ST') {
      const initSt = ex.starter_st || makeEmptyStFromVars(ex.exercise_id, ex.variables);
      const initLd = ex.starter_ld || makeEmptyLdFromVars(ex.exercise_id, ex.variables);
      setAuthorMode('ST');
      authorModeRef.current = 'ST';
      setViewMode((v) => (v === 'LIVE' ? 'LIVE' : 'SPLIT'));
      setStCode(initSt);
      stCodeRef.current = initSt;
      setLdIr(initLd);
      ldIrRef.current = initLd;
    } else if (ex.starter_ld) {
      setAuthorMode('LD');
      authorModeRef.current = 'LD';
      setViewMode((v) => (v === 'LIVE' ? 'LIVE' : 'SPLIT'));
      setLdIr(ex.starter_ld);
      ldIrRef.current = ex.starter_ld;
      setStCode('');
      stCodeRef.current = '';
    } else {
      const initSt = ex.starter_st || makeEmptyStFromVars(ex.exercise_id, ex.variables);
      setAuthorMode('ST');
      authorModeRef.current = 'ST';
      setViewMode((v) => (v === 'LIVE' ? 'LIVE' : 'SPLIT'));
      setStCode(initSt);
      stCodeRef.current = initSt;
    }
    return false;
  };

  const openExercise = async (item: ExerciseCatalogItem) => {
    flushDraftNow();
    const ex: ExercisePack = await fetch(`./exercises/${item.file}`).then((r) => r.json());
    const restored = loadExercisePack(ex);
    showToast(restored ? `已載入：${ex.exercise_id}（恢復自動存檔草稿）` : `已載入：${ex.exercise_id} ${ex.title}`);
  };

  const openSandbox = (ignoreDraft = false) => {
    flushDraftNow();
    if (draftTimerRef.current !== null) {
      window.clearTimeout(draftTimerRef.current);
      draftTimerRef.current = null;
    }
    draftDirtyRef.current = false;
    const cfg = teacherConfigRef.current;
    setRunning(false);
    setExercise(null);
    exerciseRef.current = null;
    setTestResult(null);
    setWave([]);
    setPendingInputs({});
    pendingRef.current = {};
    setSimSchema([]);
    setSimState(null);
    setLdUndoStack([]);
    setLdRedoStack([]);
    const saved = !ignoreDraft ? draftsRef.current.SANDBOX : undefined;
    if (saved) {
      const nextMode: 'LD' | 'ST' = cfg.lockedMode || saved.authorMode;
      setAuthorMode(nextMode);
      authorModeRef.current = nextMode;
      setLdIr(saved.ldIr);
      ldIrRef.current = saved.ldIr;
      setStCode(saved.stCode);
      stCodeRef.current = saved.stCode;
      setStepPassed({});
      stepPassedRef.current = {};
      setViewMode('SPLIT');
      showToast('已開啟自由沙盒（恢復上次草稿）');
      return;
    }
    setStepPassed({});
    stepPassedRef.current = {};
    if (cfg.lockedMode === 'ST') {
      const initSt = makeEmptyStFromVars('SandboxMain', SANDBOX_LD.variables);
      setAuthorMode('ST');
      authorModeRef.current = 'ST';
      setStCode(initSt);
      stCodeRef.current = initSt;
    } else {
      setAuthorMode('LD');
      authorModeRef.current = 'LD';
      setStCode('');
      stCodeRef.current = '';
    }
    setViewMode('SPLIT');
    setLdIr(SANDBOX_LD);
    ldIrRef.current = SANDBOX_LD;
    showToast('已開啟自由沙盒模式');
  };

  const handleResetTemplate = () => {
    if (draftTimerRef.current !== null) {
      window.clearTimeout(draftTimerRef.current);
      draftTimerRef.current = null;
    }
    draftDirtyRef.current = false;
    const key = exerciseRef.current?.exercise_id || 'SANDBOX';
    removeDraft(key);
    setDrafts((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    if (exerciseRef.current) {
      loadExercisePack(exerciseRef.current, undefined, true);
    } else {
      openSandbox(true);
    }
    showToast('已清除草稿並還原為預設範本');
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
          stCodeRef.current = res.displaySt;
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
          ldIrRef.current = res.ldResult.ldIr;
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
    const next = { ...pendingRef.current, [name]: val };
    pendingRef.current = next;
    setPendingInputs(next);
  };

  const handleReset = async (restart: 'cold' | 'warm') => {
    setRunning(false);
    pendingRef.current = {};
    setPendingInputs({});
    const res = await clientRef.current?.simReset(restart);
    if (res?.ok && res.state) {
      setSimState(res.state);
      setWave([]);
      appendWave(res.state);
    }
  };

  const handleUserLdChange = useCallback(
    (next: LdIr) => {
      const prevSnapshot = ldIrRef.current;
      setLdUndoStack((stack) => [...stack.slice(-39), prevSnapshot]);
      setLdRedoStack([]);
      setLdIr(next);
      ldIrRef.current = next;
      scheduleDraftSave();
    },
    [scheduleDraftSave]
  );

  const handleUndoLd = useCallback(() => {
    setLdUndoStack((stack) => {
      if (stack.length === 0) return stack;
      const prev = stack[stack.length - 1];
      const current = ldIrRef.current;
      setLdRedoStack((redo) => [...redo.slice(-39), current]);
      setLdIr(prev);
      ldIrRef.current = prev;
      scheduleDraftSave();
      showToast('↶ 已復原上一步階梯圖變更');
      return stack.slice(0, -1);
    });
  }, [scheduleDraftSave, showToast]);

  const handleRedoLd = useCallback(() => {
    setLdRedoStack((redo) => {
      if (redo.length === 0) return redo;
      const next = redo[redo.length - 1];
      const current = ldIrRef.current;
      setLdUndoStack((stack) => [...stack.slice(-39), current]);
      setLdIr(next);
      ldIrRef.current = next;
      scheduleDraftSave();
      showToast('↷ 已重做階梯圖變更');
      return redo.slice(0, -1);
    });
  }, [scheduleDraftSave, showToast]);

  const handleUserStChange = useCallback(
    (next: string) => {
      setStCode(next);
      stCodeRef.current = next;
      scheduleDraftSave();
    },
    [scheduleDraftSave]
  );

  const convertToStAuthor = () => {
    const cfg = teacherConfigRef.current;
    if (cfg.lockedMode === 'LD' || !cfg.allowModeSwitch) {
      showToast('教師目前已鎖定題型模式，無法切換為 ST');
      return;
    }
    if (authorMode === 'ST') return;
    setAuthorMode('ST');
    authorModeRef.current = 'ST';
    scheduleDraftSave();
    showToast('已轉成可編輯 ST（保留原 LD 編譯結果）');
  };

  const convertToLdAuthor = async () => {
    const cfg = teacherConfigRef.current;
    if (cfg.lockedMode === 'ST' || !cfg.allowModeSwitch) {
      showToast('教師目前已鎖定題型模式，無法切換為 Ladder');
      return;
    }
    if (authorMode === 'LD') return;
    if (stParseStale) {
      showToast('目前 ST 尚有語法錯誤，請先修正再轉換回 Ladder。');
      return;
    }
    setAuthorMode('LD');
    authorModeRef.current = 'LD';
    scheduleDraftSave();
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
      const codeToRun = stCode;
      const res = await clientRef.current.runTest(codeToRun, exercise.scenario);
      setTestResult(res);
      const eid = exercise.exercise_id;
      const stepsTotal = res.steps.length;
      const stepsPassedCount = res.steps.filter((s) => s.passed).length;
      const coveragePercent =
        res.coverage && res.coverage.total > 0 && typeof res.coverage.percent === 'number'
          ? res.coverage.percent
          : null;
      const nextHistory = storageAdapter.recordAttempt({
        exerciseId: eid,
        timestamp: new Date().toISOString(),
        mode: authorMode,
        passed: Boolean(res.passed),
        stepsPassed: stepsPassedCount,
        stepsTotal,
        coveragePercent,
      });
      setHistoryMap(nextHistory);

      if (res.passed) {
        setUnlockedRewards((prev) => {
          const next = { ...prev, [eid]: true };
          storageAdapter.saveUnlocked(next);
          return next;
        });
        const hasDoubleCoil = diagnostics.some((d) => d.code === 'LD-W01');
        if (hasDoubleCoil) {
          showToast('情境通過！建議修復 LD-W01 雙線圈警告（已解鎖 2.5D 獎勵動畫）');
        } else {
          showToast(`🎉 ${eid} 通過！已解鎖 2.5D 閉迴路過關動畫`);
        }
      } else {
        showToast(`${eid} 測試未完全通過（${stepsPassedCount}/${stepsTotal} 步驟），已記錄本次練習`);
      }
    } finally {
      setTesting(false);
    }
  };

  const openShowcase = async () => {
    const client = clientRef.current;
    if (!client || !exercise) return;
    setRunning(false);
    const code = instSt || stCode;
    const loadRes = await client.simLoad(code, exercise.scan_ms || 100, authorMode === 'LD' ? pfIds : []);
    if (loadRes.ok && loadRes.state) {
      setShowcaseSchema(loadRes.schema || simSchema);
      setShowcaseSimState(loadRes.state);
      setShowcaseMode('student');
    } else {
      showToast('目前程式尚有錯誤，無法啟動過關動畫。');
    }
  };

  const openRefPreview = async () => {
    const client = clientRef.current;
    if (!client || !exercise) return;
    setRunning(false);
    const loadRes = await client.simLoad(exercise.reference_st, exercise.scan_ms || 100, []);
    if (loadRes.ok && loadRes.state) {
      setShowcaseSchema(loadRes.schema || simSchema);
      setShowcaseSimState(loadRes.state);
      setShowcaseMode('ref_preview');
    } else {
      showToast('載入參考解示範失敗。');
    }
  };

  const exitShowcase = async () => {
    const wasRef = showcaseMode === 'ref_preview';
    setShowcaseMode(null);
    setShowcaseSimState(null);
    const client = clientRef.current;
    if (client && wasRef && (instSt || stCode)) {
      // Restore student's own compiled program cleanly inside VirtualPLC!
      const loadRes = await client.simLoad(instSt || stCode, exercise?.scan_ms || 100, authorMode === 'LD' ? pfIds : []);
      if (loadRes.ok && loadRes.state) {
        setSimSchema(loadRes.schema || []);
        setSimState(loadRes.state);
      }
    }
  };

  const stepShowcaseWithInputs = useCallback(async (inputs: Record<string, boolean | number | string>) => {
    const client = clientRef.current;
    if (!client) return null;
    const res = await client.simStep(1, inputs);
    if (res.ok && res.state) {
      setShowcaseSimState(res.state);
      return res.state;
    }
    return null;
  }, []);

  const resetShowcaseSim = useCallback(async () => {
    const client = clientRef.current;
    if (!client) return null;
    const res = await client.simReset('cold');
    if (res.ok && res.state) {
      setShowcaseSimState(res.state);
      return res.state;
    }
    return null;
  }, []);

  const handleCheckStep = async (stepId: string, scenario: Record<string, unknown>) => {
    if (!clientRef.current) return;
    setCheckingStepId(stepId);
    try {
      const res = await clientRef.current.runTest(stCode, scenario);
      setTestResult(res);
      const hasDoubleCoil = diagnostics.some((d) => d.code === 'LD-W01');
      if (res.passed && !(exercise?.exercise_id === 'G0-03' && hasDoubleCoil)) {
        const nextSteps = { ...stepPassedRef.current, [stepId]: true };
        setStepPassed(nextSteps);
        stepPassedRef.current = nextSteps;
        scheduleDraftSave();
        showToast('✔ 本步驟驗證通過！');
      } else {
        const nextSteps = { ...stepPassedRef.current, [stepId]: false };
        setStepPassed(nextSteps);
        stepPassedRef.current = nextSteps;
        showToast('尚未完全通過，請查看「即時測試」或開啟引導助教');
      }
    } finally {
      setCheckingStepId(null);
    }
  };

  const handleLoadReference = () => {
    if (!exercise) return;
    setAuthorMode('ST');
    authorModeRef.current = 'ST';
    setStCode(exercise.reference_st);
    stCodeRef.current = exercise.reference_st;
    setViewMode('SPLIT');
    scheduleDraftSave();
    showToast('已載入參考解（可即時觀察 ST → Ladder 轉換結果）');
  };

  const handleExportJson = () => {
    const eid = exercise?.exercise_id || 'SANDBOX';
    const hist = exercise ? historyMap[eid] : undefined;
    const payload = {
      exported_at: new Date().toISOString(),
      student_profile: hasStudentIdentity(studentProfile)
        ? {
            studentId: studentProfile.studentId,
            name: studentProfile.name,
            className: studentProfile.className,
          }
        : null,
      exercise_id: eid,
      author_mode: authorMode,
      ld_ir: ldIr,
      st_code: stCode,
      test_passed: testResult?.passed ?? null,
      guided_passed: stepPassed,
      history_summary: hist
        ? {
            attempts: hist.attempts,
            passedCount: hist.passedCount,
            everPassed: hist.everPassed,
            bestStepsPassed: hist.bestStepsPassed,
            bestStepsTotal: hist.bestStepsTotal,
            bestCoveragePercent: hist.bestCoveragePercent,
            lastAttemptAt: hist.lastAttemptAt,
          }
        : null,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${(exercise?.exercise_id || 'sandbox').toLowerCase()}.plcedu.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    showToast('已匯出練習紀錄 JSON');
  };

  const getCurrentPortfolioSnapshot = () => {
    flushDraftNow();
    const latestDrafts = loadAllDrafts();
    return buildStudentPortfolio({
      profile: studentProfile,
      catalog,
      drafts: latestDrafts,
      historyMap,
      unlockedMap: unlockedRewards,
    });
  };

  const handleExportPortfolioJson = () => {
    const portfolio = getCurrentPortfolioSnapshot();
    const blob = new Blob([JSON.stringify(portfolio, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = buildPortfolioFilename(studentProfile, 'plcedu-portfolio.json');
    a.click();
    URL.revokeObjectURL(a.href);
    showToast(`已匯出學習歷程包（含 ${portfolio.exercises.length} 題紀錄）`);
  };

  const handleExportPortfolioCsv = () => {
    const portfolio = getCurrentPortfolioSnapshot();
    const csv = buildStudentCsv(portfolio, catalog);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = buildPortfolioFilename(studentProfile, 'csv');
    a.click();
    URL.revokeObjectURL(a.href);
    showToast('已匯出個人 CSV 成績單（UTF-8 BOM）');
  };

  const handleOpenPrintableReport = () => {
    const portfolio = getCurrentPortfolioSnapshot();
    const html = buildPrintablePortfolioHtml(portfolio, catalog);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const win = window.open(url, '_blank', 'noopener,noreferrer');
    if (win) {
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
      showToast('已開啟可列印學習歷程摘要（可按列印／另存 PDF）');
    } else {
      const a = document.createElement('a');
      a.href = url;
      a.download = buildPortfolioFilename(studentProfile, 'html');
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast('瀏覽器攔截新分頁，已改為下載 HTML 學習摘要報告');
    }
  };

  const handleExportSt = () => {
    const content = stCode.trim()
      ? stCode
      : makeEmptyStFromVars(exercise?.exercise_id || 'SandboxMain', currentVariables);
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${(exercise?.exercise_id || 'sandbox').toLowerCase()}.st`;
    a.click();
    URL.revokeObjectURL(a.href);
    showToast('已匯出 IEC 61131-3 .st 程式碼');
  };

  const handleCopySt = async () => {
    const content = stCode.trim()
      ? stCode
      : makeEmptyStFromVars(exercise?.exercise_id || 'SandboxMain', currentVariables);
    try {
      await navigator.clipboard.writeText(content);
      showToast('已複製 ST 程式碼至剪貼簿');
    } catch {
      showToast('複製失敗，請手動選取複製');
    }
  };

  const handleImportFile = async (file: File) => {
    const text = await file.text();
    const name = file.name.toLowerCase();
    const cfg = teacherConfigRef.current;

    if (name.endsWith('.json')) {
      try {
        const parsed = JSON.parse(text);
        if (!parsed || typeof parsed !== 'object' || (!parsed.ld_ir && !parsed.st_code)) {
          showToast('JSON 檔案缺少 ld_ir 或 st_code 欄位');
          return;
        }
        setRunning(false);
        setTestResult(null);
        setWave([]);
        setPendingInputs({});
        pendingRef.current = {};
        const targetId = typeof parsed.exercise_id === 'string' ? parsed.exercise_id : null;
        if (targetId && targetId !== 'SANDBOX') {
          const item = catalogRef.current.find((c) => c.exercise_id === targetId);
          if (item) {
            const ex: ExercisePack = await fetch(`./exercises/${item.file}`).then((r) => r.json());
            setExercise(ex);
            exerciseRef.current = ex;
          }
        } else {
          setExercise(null);
          exerciseRef.current = null;
        }
        const nextMode: 'LD' | 'ST' =
          cfg.lockedMode ||
          (parsed.author_mode === 'ST' || (parsed.st_code && !parsed.ld_ir) ? 'ST' : 'LD');
        if (parsed.ld_ir) {
          setLdIr(parsed.ld_ir as LdIr);
          ldIrRef.current = parsed.ld_ir as LdIr;
        }
        if (typeof parsed.st_code === 'string') {
          setStCode(parsed.st_code);
          stCodeRef.current = parsed.st_code;
        }
        if (parsed.guided_passed && typeof parsed.guided_passed === 'object') {
          const gp = parsed.guided_passed as Record<string, boolean>;
          setStepPassed(gp);
          stepPassedRef.current = gp;
        } else {
          setStepPassed({});
          stepPassedRef.current = {};
        }
        setAuthorMode(nextMode);
        authorModeRef.current = nextMode;
        setViewMode('SPLIT');
        setMobileTab(nextMode === 'ST' ? 'st' : 'ld');
        scheduleDraftSave();
        showToast(`已匯入備份檔：${file.name}`);
      } catch {
        showToast('無法解析 JSON 檔案，請確認格式');
      }
      return;
    }

    if (cfg.lockedMode === 'LD') {
      showToast('教師目前已鎖定 Ladder 模式，無法直接匯入 .st 覆蓋');
      return;
    }
    if (!text.trim()) {
      showToast('匯入的程式碼檔案是空的');
      return;
    }
    setRunning(false);
    setTestResult(null);
    setWave([]);
    setPendingInputs({});
    pendingRef.current = {};
    setAuthorMode('ST');
    authorModeRef.current = 'ST';
    setStCode(text);
    stCodeRef.current = text;
    setViewMode('SPLIT');
    setMobileTab('st');
    scheduleDraftSave();
    showToast(`已匯入 ${file.name}（自動執行 ST → LD 轉換）`);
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

  const errCount = diagnostics.filter((d) => d.severity === 'error').length;
  const guidedDone = Object.values(stepPassed).filter(Boolean).length;
  const guidedTotal = exercise?.guided_steps?.length || 0;

  const toggleContactInLd = (rungId: string, nodeId: string) => {
    const NEXT_OP: Record<'NO' | 'NC' | 'P' | 'N', 'NO' | 'NC' | 'P' | 'N'> = { NO: 'NC', NC: 'P', P: 'N', N: 'NO' };
    const flip = (n: LogicNode): LogicNode => {
      if (n.kind === 'contact' && n.id === nodeId) return { ...n, op: NEXT_OP[n.op] };
      if (n.kind === 'series') return { ...n, items: n.items.map(flip) };
      if (n.kind === 'parallel') return { ...n, branches: n.branches.map(flip) };
      return n;
    };
    const prev = ldIrRef.current;
    handleUserLdChange({
      ...prev,
      rungs: prev.rungs.map((r) => (r.id === rungId ? { ...r, logic: flip(r.logic) } : r)),
    });
  };

  const quickAddRungInLd = () => {
    const prev = ldIrRef.current;
    const boolIn = prev.variables.find((v) => v.dir === 'VAR_INPUT' && v.type.toUpperCase() === 'BOOL')?.name || 'start';
    const boolOut = prev.variables.find((v) => v.dir !== 'VAR_INPUT' && v.dir !== 'VAR_CONSTANT' && v.type.toUpperCase() === 'BOOL')?.name || 'motor';
    const suf = Date.now().toString(36).slice(-4);
    handleUserLdChange({
      ...prev,
      rungs: [
        ...prev.rungs,
        {
          id: `r_${suf}`,
          comment: '新增階梯迴路（點 ✎ 編輯元件）',
          logic: { kind: 'contact' as const, id: `n_${suf}`, op: 'NO' as const, var: boolIn },
          outputs: [{ kind: 'coil' as const, id: `c_${suf}`, op: 'NORMAL' as const, var: boolOut }],
        },
      ],
    });
    showToast('已新增 Rung（可點 ✎ 進入完整編輯器新增並聯/計時器）');
  };

  const runTestRef = useRef(handleRunTest);
  runTestRef.current = handleRunTest;
  const exportStRef = useRef(handleExportSt);
  exportStRef.current = handleExportSt;

  // Global keyboard shortcuts: Ctrl/Cmd+Z (Undo), Ctrl/Cmd+Y or Shift+Z (Redo), Ctrl/Cmd+Enter (Test), Ctrl/Cmd+S (Export .st), Esc (Close modals)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (helpOpen) setHelpOpen(false);
        else if (profileOpen) setProfileOpen(false);
        else if (adminOpen) setAdminOpen(false);
        else if (tutorOpen) setTutorOpen(false);
        else if (drawerOpen) setDrawerOpen(false);
        return;
      }

      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;

      const target = e.target as HTMLElement | null;
      const inEditable = Boolean(
        target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.isContentEditable ||
            target.closest('.cm-editor'))
      );

      if (e.key === 'Enter' && exerciseRef.current && !showcaseMode) {
        e.preventDefault();
        setSimTab('test');
        void runTestRef.current();
        return;
      }

      if (e.key.toLowerCase() === 's') {
        e.preventDefault();
        exportStRef.current();
        return;
      }

      if (!inEditable && authorModeRef.current === 'LD' && !showcaseMode) {
        if (e.key.toLowerCase() === 'z' && !e.shiftKey) {
          e.preventDefault();
          handleUndoLd();
        } else if (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey)) {
          e.preventDefault();
          handleRedoLd();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [helpOpen, profileOpen, adminOpen, tutorOpen, drawerOpen, showcaseMode, handleUndoLd, handleRedoLd]);

  const openLdEditorFromLive = async (rungId?: string) => {
    if (authorMode === 'ST') {
      if (stParseStale) {
        showToast('目前 ST 尚有語法錯誤，已切至 ST 編輯器供修正');
        setViewMode('SPLIT');
        setMobileTab('st');
        return;
      }
      await convertToLdAuthor();
    }
    if (rungId) setHlRungId(rungId);
    setViewMode('SPLIT');
    setMobileTab('ld');
  };

  const openStViewFromLive = () => {
    if (window.innerWidth <= 900) {
      setMobileTab('st');
    } else {
      setShowStInLive((v) => !v);
    }
  };

  const hasClassroomBanner =
    !bannerDismissed &&
    Boolean(teacherConfig.courseName || teacherConfig.assignmentNote || teacherConfig.dueDate);
  const classroomDue = getDueDateBadge(teacherConfig.dueDate);

  return (
    <div className="app-shell" data-mobile-tab={mobileTab}>
      <header className="topbar">
        <div className="brand">
          <div className="brand-dot">LD</div>
          <span className="brand-name">PLC Edu Lab</span>
          <span className="brand-sub desktop-only">IEC 61131-3</span>
        </div>

        <div className="topbar-sep desktop-only" />

        <button className="btn btn-sm ex-picker-btn" onClick={() => setDrawerOpen(true)}>
          <span className="ex-picker-text">
            📚 {exercise ? `${exercise.exercise_id} · ${exercise.title}` : '自由沙盒'}
          </span>
          <span>▾</span>
        </button>

        <div className="seg desktop-only" role="group" aria-label="檢視模式">
          <button className={viewMode === 'LD' ? 'active' : ''} onClick={() => setViewMode('LD')}>Ladder</button>
          <button className={viewMode === 'SPLIT' ? 'active' : ''} onClick={() => setViewMode('SPLIT')}>雙視圖</button>
          <button className={viewMode === 'ST' ? 'active' : ''} onClick={() => setViewMode('ST')}>ST</button>
          <button className={viewMode === 'LIVE' ? 'active' : ''} onClick={() => setViewMode('LIVE')}>實景</button>
        </div>

        {teacherConfig.lockedMode || !teacherConfig.allowModeSwitch ? (
          <span className="pill wn desktop-only" title="教師管理設定已鎖定作答模式">
            🔒 限定 {teacherConfig.lockedMode || authorMode}
          </span>
        ) : authorMode === 'LD' ? (
          <button className="btn btn-sm btn-primary desktop-only" onClick={convertToStAuthor} title="將目前 Ladder 編譯結果轉為 ST 自由編輯">
            LD → 轉成 ST 編輯
          </button>
        ) : (
          <button className="btn btn-sm btn-primary desktop-only" onClick={convertToLdAuthor} title="將目前 ST AST 轉成 Ladder 圖形編輯">
            ST → 轉成 LD 編輯
          </button>
        )}

        <div className="topbar-spacer" />

        <span
          className={`pill ${enginePhase === 'ready' ? 'ok' : enginePhase === 'error' ? 'er' : 'wn'}`}
          title={engineMsg}
        >
          <span className="dot" />
          <span className="desktop-only">
            {enginePhase === 'ready' ? engineVersion || '引擎就緒' : enginePhase === 'error' ? '引擎異常' : '載入引擎中...'}
          </span>
        </span>

        <button
          className={`btn btn-sm btn-ghost topbar-icon-btn profile-topbar-btn ${hasStudentIdentity(studentProfile) ? 'has-profile' : ''}`}
          onClick={() => setProfileOpen(true)}
          title={
            hasStudentIdentity(studentProfile)
              ? `學生身分：${formatStudentLabel(studentProfile)}${studentProfile.className ? `（${studentProfile.className}）` : ''}`
              : '設定學生身分（學號／姓名／班級）'
          }
          aria-label="學生身分卡"
        >
          <span aria-hidden="true">👤</span>
          <span className="desktop-only profile-topbar-label">
            {hasStudentIdentity(studentProfile) ? formatStudentLabel(studentProfile) : '學生身分'}
          </span>
          {hasStudentIdentity(studentProfile) && <span className="profile-dot mobile-only" aria-hidden="true" />}
        </button>

        <button className="btn btn-sm btn-ghost topbar-icon-btn" onClick={() => setTutorOpen(true)} title="引導助教" aria-label="引導助教">
          <span aria-hidden="true">🤖</span>
          <span className="desktop-only">引導助教</span>
        </button>
        <button
          className="btn btn-sm btn-ghost topbar-icon-btn"
          onClick={() => setAdminOpen(true)}
          title="教師管理介面（開放關卡與題型）"
          aria-label="教師管理介面"
        >
          <span aria-hidden="true">⚙</span>
          <span className="desktop-only">管理</span>
        </button>
        <button
          className="btn btn-sm btn-ghost topbar-icon-btn desktop-only"
          onClick={() => setHelpOpen(true)}
          title="快速上手與快捷鍵（Ctrl+Enter 測試 / Ctrl+Z 復原）"
          aria-label="使用指南與快捷鍵"
        >
          <span aria-hidden="true">?</span>
        </button>
        <button className="btn btn-sm btn-ghost topbar-icon-btn" onClick={toggleTheme} title="切換深淺色主題" aria-label="切換深淺色主題">
          {theme === 'dark' ? (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
            </svg>
          ) : (
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
            </svg>
          )}
        </button>
      </header>

      {hasClassroomBanner && (
        <div className="classroom-banner" role="region" aria-label="課堂作業通知">
          <div className="classroom-banner-main">
            <span className="classroom-banner-course">
              📣 {teacherConfig.courseName || '教師指定課堂任務'}
            </span>
            {teacherConfig.assignmentNote && (
              <span className="classroom-banner-note">{teacherConfig.assignmentNote}</span>
            )}
            {classroomDue && (
              <span className={`pill ${classroomDue.tone}`}>{classroomDue.text}</span>
            )}
          </div>
          <div className="classroom-banner-actions">
            <button type="button" className="btn btn-sm" onClick={() => setDrawerOpen(true)}>
              查看指定題目
            </button>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => setBannerDismissed(true)}
              aria-label="關閉課堂橫幅"
              title="暫時收合橫幅"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      <main className="workspace">
        <GuidedPanel
          exercise={exercise}
          viewMode={viewMode}
          diagnostics={diagnostics}
          variables={currentVariables}
          stepPassed={stepPassed}
          checkingStepId={checkingStepId}
          hideReferenceBtn={teacherConfig.hideReferenceBtn}
          draftSavedAt={formatShortTime(drafts[exercise?.exercise_id || 'SANDBOX']?.updatedAt || '')}
          onResetTemplate={handleResetTemplate}
          onCheckStep={(stepId, scenario) => {
            handleCheckStep(stepId, scenario);
          }}
          onLoadReference={() => {
            handleLoadReference();
            setMobileTab('live');
          }}
          onAddVariable={(v) => {
            setLdIr((prev) => {
              const next = {
                ...prev,
                variables: prev.variables.some((x) => x.name === v.name) ? prev.variables : [...prev.variables, v],
              };
              ldIrRef.current = next;
              return next;
            });
            scheduleDraftSave();
          }}
          onJumpRung={(rid) => {
            setHlRungId(rid);
            setMobileTab('ld');
          }}
        />

        <section className="pane-center">
          <div className={`editor-split ${viewMode === 'SPLIT' ? 'side-by-side' : viewMode === 'LIVE' && showStInLive ? 'live-with-st' : ''}`}>
            <div className={`editor-card card-live ${viewMode !== 'LIVE' ? 'desktop-hide' : ''}`}>
              <LiveTwinView
                exercise={exercise}
                ldIr={ldIr}
                authorMode={authorMode}
                simState={simState}
                schema={simSchema}
                running={running}
                pendingInputs={pendingInputs}
                stVisibleDesktop={showStInLive}
                enginePhase={enginePhase}
                engineMsg={engineMsg}
                onToggleRun={() => setRunning((r) => !r)}
                onStep={stepOnce}
                onReset={handleReset}
                onSetInput={handleSetInput}
                onOpenLdEditor={openLdEditorFromLive}
                onOpenStView={openStViewFromLive}
                onToggleContact={toggleContactInLd}
                onAddRung={quickAddRungInLd}
                rewardUnlocked={Boolean(exercise && isExercisePassed(exercise.exercise_id, unlockedRewards, historyMap))}
                onOpenShowcase={openShowcase}
                onOpenRefPreview={teacherConfig.allowRefPreview ? openRefPreview : undefined}
                lockedMode={teacherConfig.lockedMode}
              />
            </div>

            <div className={`editor-card card-ld ${viewMode === 'ST' || viewMode === 'LIVE' ? 'desktop-hide' : ''}`}>
              <div className="editor-header">
                <button
                  type="button"
                  className="btn btn-sm mobile-only"
                  onClick={() => setMobileTab('live')}
                  title="返回實景模擬測試"
                >
                  ← 實景
                </button>
                <span className="desktop-only" style={{ whiteSpace: 'nowrap' }}>Ladder 階梯圖</span>
                <span className="mobile-only" style={{ whiteSpace: 'nowrap' }}>編輯 LD</span>
                <span className={`pill ${authorMode === 'LD' ? 'ac' : ''}`}>
                  {authorMode === 'LD' ? '主檔' : stParseStale ? '語法未完' : `預覽·${ldConvMode === 'hybrid' ? '混合' : '純LD'}`}
                </span>
                <div className="editor-header-spacer" />
                {authorMode === 'LD' && (
                  <div className="ld-undo-group" role="group" aria-label="階梯圖復原與重做">
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost ld-undo-btn"
                      disabled={ldUndoStack.length === 0}
                      onClick={handleUndoLd}
                      title="復原上一步（Ctrl+Z）"
                      aria-label="復原"
                    >
                      ↶
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost ld-undo-btn"
                      disabled={ldRedoStack.length === 0}
                      onClick={handleRedoLd}
                      title="重做下一步（Ctrl+Y）"
                      aria-label="重做"
                    >
                      ↷
                    </button>
                  </div>
                )}
                <span className="desktop-only" style={{ fontSize: 10.5, color: 'var(--fg-muted)' }}>
                  {authorMode === 'LD' ? '綠線 = 掃描即時能流' : '即時 AST 結構預覽'}
                </span>
                {teacherConfig.lockedMode || !teacherConfig.allowModeSwitch ? null : authorMode === 'LD' ? (
                  <button
                    className="btn btn-sm btn-primary mobile-only"
                    onClick={() => {
                      convertToStAuthor();
                      setMobileTab('st');
                    }}
                  >
                    轉成 ST →
                  </button>
                ) : (
                  <button className="btn btn-sm btn-primary mobile-only" onClick={convertToLdAuthor}>
                    改用 LD
                  </button>
                )}
              </div>
              <LadderEditor
                ldIr={ldIr}
                readOnly={authorMode !== 'LD'}
                pf={simState?.pf}
                fbs={simState?.fbs}
                diagnostics={diagnostics}
                highlightedRungId={hlRungId}
                onHighlightRung={setHlRungId}
                onChange={handleUserLdChange}
              />
            </div>

            <div className={`editor-card card-st ${viewMode === 'LD' || (viewMode === 'LIVE' && !showStInLive) ? 'desktop-hide' : ''}`}>
              <div className="editor-header">
                <button
                  type="button"
                  className="btn btn-sm mobile-only"
                  onClick={() => setMobileTab('live')}
                  title="返回實景模擬測試"
                >
                  ← 實景
                </button>
                <span className="desktop-only" style={{ whiteSpace: 'nowrap' }}>IEC ST 程式碼</span>
                <span className="mobile-only" style={{ whiteSpace: 'nowrap' }}>ST 碼</span>
                <span className={`pill ${authorMode === 'ST' ? 'ac' : ''}`}>
                  {authorMode === 'ST' ? '主檔' : '預覽'}
                </span>
                <div className="editor-header-spacer" />
                {errCount > 0 && <span className="pill er">錯誤 {errCount}</span>}
                <label className="btn btn-sm desktop-only" style={{ cursor: 'pointer' }} title="匯入 .st / .txt 或 .plcedu.json 備份檔">
                  匯入
                  <input
                    type="file"
                    accept=".st,.txt,.json"
                    hidden
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleImportFile(f);
                      e.target.value = '';
                    }}
                  />
                </label>
                <button type="button" className="btn btn-sm desktop-only" onClick={handleExportSt} title="下載純 IEC .st 檔案">
                  匯出 .st
                </button>
                {teacherConfig.lockedMode || !teacherConfig.allowModeSwitch ? null : authorMode === 'ST' ? (
                  <button
                    className="btn btn-sm btn-primary mobile-only"
                    onClick={() => {
                      convertToLdAuthor();
                      if (!stParseStale) setMobileTab('ld');
                    }}
                  >
                    ← 轉成 LD
                  </button>
                ) : (
                  <button className="btn btn-sm btn-primary mobile-only" onClick={convertToStAuthor}>
                    改用 ST
                  </button>
                )}
              </div>
              <StEditor
                ref={stEditorRef}
                value={stCode}
                readOnly={authorMode !== 'ST'}
                onChange={handleUserStChange}
                highlightLines={highlightedStLines}
                diagnostics={diagnostics}
                onCursorLine={(ln) => {
                  const hit = stLineToRung[String(ln)];
                  if (hit) setHlRungId(hit.rungId);
                }}
              />
              {authorMode === 'ST' && (
                <div className="st-snippet-bar mobile-only" aria-label="ST 快捷符號列">
                  {ST_SNIPPETS.map((sn) => (
                    <button
                      key={sn}
                      type="button"
                      className="btn btn-sm mono"
                      onClick={() => stEditorRef.current?.insertSnippet(sn)}
                    >
                      {sn.replace('\n  ', '↵').trim()}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>

        <SimPanel
          exercise={exercise}
          ldIr={ldIr}
          simState={simState}
          schema={simSchema}
          running={running}
          simError={simError}
          pendingInputs={pendingInputs}
          wave={wave}
          testResult={testResult}
          testing={testing}
          exerciseHistory={exercise ? historyMap[exercise.exercise_id] || null : null}
          activeTab={simTab}
          onTabChange={(t) => {
            setSimTab(t);
            if (mobileTab === 'test') setMobileTab('test');
          }}
          onOpenLiveView={() => setViewMode('LIVE')}
          rewardUnlocked={Boolean(exercise && isExercisePassed(exercise.exercise_id, unlockedRewards, historyMap))}
          onOpenShowcase={openShowcase}
          onOpenRefPreview={teacherConfig.allowRefPreview ? openRefPreview : undefined}
          onToggleRun={() => setRunning((r) => !r)}
          onStep={stepOnce}
          onReset={handleReset}
          onSetInput={handleSetInput}
          onRunTest={handleRunTest}
          onExportJson={handleExportJson}
          onExportSt={handleExportSt}
          onCopySt={handleCopySt}
          onImportFile={handleImportFile}
        />
      </main>

      <nav className="mobile-tabs mobile-only" aria-label="手機主切換列">
        <button className={mobileTab === 'live' ? 'active' : ''} onClick={() => setMobileTab('live')}>
          <span className="mt-icon">{running ? '🟢' : '⚡'}</span>
          <span>實景</span>
        </button>
        <button className={mobileTab === 'guide' ? 'active' : ''} onClick={() => setMobileTab('guide')}>
          <span className="mt-icon">📋</span>
          <span>步驟</span>
          {guidedTotal > 0 && <em className="mt-badge">{guidedDone}/{guidedTotal}</em>}
        </button>
        <button className={mobileTab === 'ld' ? 'active' : ''} onClick={() => setMobileTab('ld')}>
          <span className="mt-icon">┤├</span>
          <span>編輯 LD</span>
          {authorMode === 'LD' && <em className="mt-dot ac" />}
        </button>
        <button className={mobileTab === 'st' ? 'active' : ''} onClick={() => setMobileTab('st')}>
          <span className="mt-icon">&lt;/&gt;</span>
          <span>ST 碼</span>
          {errCount > 0 ? <em className="mt-dot er" /> : authorMode === 'ST' ? <em className="mt-dot ac" /> : null}
        </button>
        <button
          className={mobileTab === 'test' ? 'active' : ''}
          onClick={() => {
            setSimTab('test');
            setMobileTab('test');
          }}
        >
          <span className="mt-icon">✓</span>
          <span>測試</span>
          {testResult && <em className={`mt-dot ${testResult.passed ? 'ok' : 'er'}`} />}
        </button>
      </nav>

      {toast && (
        <div className="toast-float" role="status" aria-live="polite">
          <span className="toast-float-dot" aria-hidden="true" />
          <span>{toast}</span>
        </div>
      )}

      <footer className="disclaimer-bar">
        <span className="desktop-only">⚠ 非安全等級教學模擬空間（真實急停與安全防護須用認證安全 PLC）。</span>
        <span className="mobile-only">⚠ 非安全等級教學模擬，勿用於真實急停 / 安全控制</span>
        <span className="desktop-only" style={{ opacity: 0.85 }}>核心：plc-st-auto (Pyodide 純網頁免後端)</span>
      </footer>

      <Suspense fallback={null}>
        {drawerOpen && (
          <ExerciseDrawer
            open={drawerOpen}
            catalog={catalog}
            currentId={exercise?.exercise_id ?? null}
            unlockedMap={unlockedRewards}
            historyMap={historyMap}
            draftIds={Object.fromEntries(Object.entries(drafts).map(([k, v]) => [k, v.updatedAt]))}
            studentProfile={studentProfile}
            teacherConfig={teacherConfig}
            onClose={() => setDrawerOpen(false)}
            onSelectExercise={openExercise}
            onOpenSandbox={() => openSandbox(false)}
            onOpenProfile={() => setProfileOpen(true)}
            onExportPortfolioJson={handleExportPortfolioJson}
            onExportPortfolioCsv={handleExportPortfolioCsv}
            onOpenPrintableReport={handleOpenPrintableReport}
          />
        )}

        {profileOpen && (
          <StudentProfileModal
            open={profileOpen}
            profile={studentProfile}
            draftCount={Object.keys(drafts).length}
            unlockedCount={
              new Set([
                ...Object.keys(unlockedRewards).filter((k) => unlockedRewards[k]),
                ...Object.keys(historyMap).filter((k) => isExercisePassed(k, unlockedRewards, historyMap)),
              ]).size
            }
            totalAttempts={Object.values(historyMap).reduce((sum, h) => sum + h.attempts, 0)}
            onSave={handleSaveProfile}
            onClear={handleClearProfile}
            onClose={() => setProfileOpen(false)}
          />
        )}

        {tutorOpen && (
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
        )}

        {adminOpen && (
          <TeacherAdminDrawer
            open={adminOpen}
            catalog={catalog}
            config={teacherConfig}
            localSummary={{
              hasProfile: hasStudentIdentity(studentProfile),
              profileLabel: formatStudentLabel(studentProfile),
              draftCount: Object.keys(drafts).length,
              historyCount: Object.keys(historyMap).length,
              passedCount: new Set([
                ...Object.keys(unlockedRewards).filter((k) => unlockedRewards[k]),
                ...Object.keys(historyMap).filter((k) => isExercisePassed(k, unlockedRewards, historyMap)),
              ]).size,
              rosterCount: storageAdapter.loadRoster().length,
            }}
            onChange={updateTeacherConfig}
            onToast={showToast}
            onClose={() => setAdminOpen(false)}
          />
        )}

        {helpOpen && (
          <HelpModal
            open={helpOpen}
            onClose={() => setHelpOpen(false)}
            onOpenExercises={() => setDrawerOpen(true)}
            onOpenAdmin={() => setAdminOpen(true)}
            onOpenProfile={() => setProfileOpen(true)}
          />
        )}

        {showcaseMode && (
          <ShowcaseStage
            exercise={exercise}
            ldIr={ldIr}
            authorMode={authorMode}
            simState={showcaseSimState}
            schema={showcaseSchema}
            isPreviewRef={showcaseMode === 'ref_preview'}
            onStepWithInputs={stepShowcaseWithInputs}
            onResetSim={resetShowcaseSim}
            onExit={exitShowcase}
          />
        )}
      </Suspense>
    </div>
  );
}
