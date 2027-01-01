import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  Diagnostic,
  ExerciseCatalogItem,
  ExerciseDraft,
  ExerciseHistorySummary,
  ExercisePack,
  LdIr,
  PlcVariable,
  SimSchemaVar,
  SimState,
  StudentProfile,
  TeacherConfig,
  TestRunResult,
  ViewMode,
  WorkTab,
} from './types/plc';
import { PlcWorkerClient } from './worker/plcClient';
import { HomePage } from './components/HomePage';
import type { MenuItem } from './components/MoreMenu';
import type { TutorAsk } from './components/TutorPanel';
import type { CoachRun } from './coach/coach';
import { Workspace } from './components/Workspace';
import { RIGS, rigFor } from './iso/rigs';
import { usePlcSim } from './hooks/usePlcSim';
import { DEFAULT_TEACHER_CONFIG, decodeTeacherConfig } from './utils/teacherConfig';
import { isExercisePassed, storageAdapter } from './utils/storageAdapter';
import {
  buildPortfolioFilename,
  buildPrintablePortfolioHtml,
  buildStudentCsv,
  buildStudentPortfolio,
} from './utils/portfolio';
import { nextExercise, openExercises, shortTitle } from './utils/progress';
import { SANDBOX_ID, parseRoute, routeHash, type Route, type TeacherTab } from './utils/route';
import { explainFailure, stepTitle } from './utils/testText';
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
import { exercisePath, otherLang, switchLang, tr } from './i18n';

const ShowStage = lazy(() => import('./components/ShowStage'));
const StudentProfileModal = lazy(() => import('./components/StudentProfileModal'));
const TeacherPage = lazy(() => import('./components/teacher/TeacherPage'));
const HelpModal = lazy(() => import('./components/HelpModal'));

const IMPORT_TYPES = '.st,.txt,.json';

/** 題目點位的名稱，跟著程式一起交給測試 */
const pointNames = (ex: ExercisePack | null) => (ex?.variables ?? []).map((v) => v.name);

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
  lines.push('', tr('(* 請在此撰寫 IEC 61131-3 ST 控制邏輯 *)'), '', 'END_PROGRAM');
  return lines.join('\n');
}

const SANDBOX_LD: LdIr = {
  schema_version: 1,
  program: 'SandboxMain',
  variables: [
    { name: 'start', type: 'BOOL', dir: 'VAR_INPUT', comment: tr('啟動按鈕') },
    { name: 'stop', type: 'BOOL', dir: 'VAR_INPUT', comment: tr('停止按鈕') },
    { name: 'motor', type: 'BOOL', dir: 'VAR_OUTPUT', comment: tr('馬達輸出') },
    { name: 'run_lamp', type: 'BOOL', dir: 'VAR_OUTPUT', comment: tr('延時指示燈') },
    { name: 't1', type: 'TON', dir: 'VAR', comment: tr('延時計時器') },
  ],
  rungs: [
    {
      id: 'r1',
      comment: tr('自保持範例（可自由修改或切換成 ST）'),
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
      comment: tr('馬達啟動滿 2 秒亮指示燈'),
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
        comment: tr('請開始設計階梯迴路'),
        logic: { kind: 'contact', id: 'n1', op: 'NO', var: boolIn },
        outputs: [{ kind: 'coil', id: 'c1', op: 'NORMAL', var: boolOut }],
      },
    ],
  };
}

export default function App() {
  const clientRef = useRef<PlcWorkerClient | null>(null);
  const [enginePhase, setEnginePhase] = useState('loading');
  const [engineMsg, setEngineMsg] = useState(tr('準備載入模擬引擎...'));
  const [engineVersion, setEngineVersion] = useState('');

  const [catalog, setCatalog] = useState<ExerciseCatalogItem[]>([]);
  const [exercise, setExercise] = useState<ExercisePack | null>(null);
  const [tutorOpen, setTutorOpen] = useState(false);
  const [tutorAsk, setTutorAsk] = useState<TutorAsk>({ full: false, n: 0 });
  const [profileOpen, setProfileOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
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
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.hash));
  const routeRef = useRef(route);
  routeRef.current = route;
  /** 教師管理的返回鍵要回到進來之前的那一頁 */
  const beforeTeacherRef = useRef<Route>({ page: 'home' });
  if (route.page !== 'teacher') beforeTeacherRef.current = route;
  const [catalogState, setCatalogState] = useState<'loading' | 'ready' | 'error'>('loading');
  /** 工作台目前載入的是哪一題（或沙盒）；null 代表還沒載入過 */
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const loadedIdRef = useRef(loadedId);
  loadedIdRef.current = loadedId;
  /** 每次載入程式加一，內容相同也要重新編譯並重啟虛擬 PLC */
  const [loadSeq, setLoadSeq] = useState(0);
  const homeScrollRef = useRef(0);
  const [tab, setTab] = useState<WorkTab>('ld');
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = document.documentElement.dataset.theme;
    if (saved === 'light' || saved === 'dark') return saved;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });

  // Authoring state: which side is the live source of truth?
  const [authorMode, setAuthorMode] = useState<'LD' | 'ST'>('LD');
  const [view, setView] = useState<ViewMode>('SPLIT');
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

  // Test & guided step state
  const [testResult, setTestResult] = useState<TestRunResult | null>(null);
  /** 完整情境測試的結果；步驟驗證的結果只給助教參考，不會蓋掉它 */
  const [fullResult, setFullResult] = useState<TestRunResult | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [stepFailure, setStepFailure] = useState<{ id: string; text: string } | null>(null);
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
  /** 正在播放的動畫：學生自己的程式，或老師開放的參考解示範 */
  const [show, setShow] = useState<null | 'student' | 'ref'>(null);
  /** 從按下播放就算數，載入期間即時編譯不能把程式換掉 */
  const showRef = useRef(false);

  const onWork = route.page === 'work' && loadedId === route.id;
  const rig = rigFor(exercise?.exercise_id);
  /** 有專屬機台的題目才有過關動畫的劇本 */
  const hasShow = exercise !== null && exercise.exercise_id in RIGS;
  const currentVariables: PlcVariable[] = authorMode === 'LD' ? ldIr.variables : exercise?.variables || ldIr.variables;
  const sim = usePlcSim(clientRef, onWork && !show && enginePhase === 'ready', rig, currentVariables);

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
    const key = exerciseRef.current?.exercise_id || SANDBOX_ID;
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
      showToast(hasStudentIdentity(saved) ? tr('已儲存學生身分：{0}', formatStudentLabel(saved)) : tr('已清除學生身分資訊'));
    } else {
      showToast(tr('瀏覽器儲存空間不足，無法儲存身分'));
    }
  };

  const handleClearProfile = () => {
    clearStudentProfile();
    setStudentProfile(EMPTY_STUDENT_PROFILE);
    showToast(tr('已清除本機學生身分資訊'));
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

  const startEngine = useCallback((boot: Promise<{ plcStVersion: string }>) => {
    boot
      .then((info) => {
        setEngineVersion(`plc-st ${info.plcStVersion}`);
        setEnginePhase('ready');
        setEngineMsg(tr('模擬引擎就緒'));
      })
      .catch((err) => {
        setEnginePhase('error');
        const detail = String(err?.message || '');
        setEngineMsg(
          !detail || /fetch|import|network|load/i.test(detail)
            ? tr('模擬引擎沒有下載成功，請檢查網路後重新啟動。你的程式都還在。')
            : detail
        );
      });
  }, []);

  const restartEngine = () => {
    if (!clientRef.current) return;
    setEnginePhase('loading');
    setEngineMsg(tr('重新載入模擬引擎…'));
    sim.suspend();
    startEngine(clientRef.current.restart());
  };

  const fetchCatalog = useCallback(() => {
    setCatalogState('loading');
    fetch(exercisePath('catalog.json'))
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((items: ExerciseCatalogItem[]) => {
        setCatalog(items);
        setCatalogState('ready');
      })
      .catch(() => setCatalogState('error'));
  }, []);

  // 進首頁就在背景載入引擎，學生打開題目時通常已經好了
  useEffect(() => {
    if (initCfgRef.current?.fromUrl) {
      showToast(tr('已套用老師分享的課堂設定'));
    }
    const client = new PlcWorkerClient((phase, msg) => {
      setEnginePhase(phase);
      setEngineMsg(msg);
    });
    clientRef.current = client;
    startEngine(client.init());
    fetchCatalog();
    return () => {
      client.dispose();
    };
  }, []);

  const openTeacher = useCallback(() => {
    window.location.hash = routeHash({ page: 'teacher', tab: 'levels' });
  }, []);

  /** 換分頁不留歷程，按上一頁才會離開教師管理 */
  const setTeacherTab = useCallback((next: TeacherTab) => {
    window.history.replaceState(null, '', routeHash({ page: 'teacher', tab: next }));
    setRoute({ page: 'teacher', tab: next });
  }, []);

  const goHome = useCallback(() => {
    window.location.hash = routeHash({ page: 'home' });
  }, []);

  useEffect(() => {
    const onHashChange = () => {
      const next = parseRoute(window.location.hash);
      if (routeRef.current.page === 'home') homeScrollRef.current = window.scrollY;
      flushDraftNow();
      setSheetOpen(false);
      setTutorOpen(false);
      setRoute(next);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [flushDraftNow]);

  // 回到題庫時停在原本捲到的位置
  useEffect(() => {
    if (route.page === 'home') window.scrollTo(0, homeScrollRef.current);
  }, [route.page]);

  // 網址指到哪一題，就載入哪一題；已經載入的不重來，學生的進度才不會被洗掉
  useEffect(() => {
    if (route.page !== 'work' || loadedIdRef.current === route.id) return;
    const id = route.id;
    if (id === SANDBOX_ID) {
      openSandbox();
      return;
    }
    if (catalogState === 'loading') return;
    if (catalogState === 'error') {
      goHome();
      return;
    }
    const item = openExercises(catalog, teacherConfigRef.current).find((x) => x.exercise_id === id);
    if (!item) {
      showToast(catalog.some((x) => x.exercise_id === id) ? tr('老師目前沒有開放 {0}', id) : tr('題庫裡沒有 {0}', id));
      goHome();
      return;
    }
    let cancelled = false;
    fetch(exercisePath(item.file))
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((ex: ExercisePack) => {
        if (cancelled) return;
        if (loadExercisePack(ex)) showToast(tr('已接續 {0} 上次的進度', ex.exercise_id));
      })
      .catch(() => {
        if (cancelled) return;
        showToast(tr('{0} 沒有載入成功，請檢查網路後再試一次', id));
        goHome();
      });
    return () => {
      cancelled = true;
    };
  }, [route, catalogState]);

  const setProgram = (next: { mode: 'LD' | 'ST'; ld: LdIr; st: string; steps?: Record<string, boolean> }) => {
    setAuthorMode(next.mode);
    authorModeRef.current = next.mode;
    setLdIr(next.ld);
    ldIrRef.current = next.ld;
    setStCode(next.st);
    stCodeRef.current = next.st;
    setStepPassed(next.steps || {});
    stepPassedRef.current = next.steps || {};
  };

  /** 換題或還原前的共同清理 */
  const beginLoad = (ex: ExercisePack | null) => {
    if (draftTimerRef.current !== null) {
      window.clearTimeout(draftTimerRef.current);
      draftTimerRef.current = null;
    }
    draftDirtyRef.current = false;
    sim.clear();
    setExercise(ex);
    exerciseRef.current = ex;
    setTestResult(null);
    setFullResult(null);
    setSheetOpen(false);
    setStepFailure(null);
    setDiagnostics([]);
    setStParseStale(false);
    setHlRungId(null);
    setLdUndoStack([]);
    setLdRedoStack([]);
    setView('SPLIT');
    const id = ex?.exercise_id || SANDBOX_ID;
    setLoadedId(id);
    loadedIdRef.current = id;
    setLoadSeq((n) => n + 1);
  };

  /** 載入題目；有草稿就接續草稿，回傳是否用了草稿 */
  const loadExercisePack = (ex: ExercisePack, ignoreDraft = false): boolean => {
    const cfg = teacherConfigRef.current;
    beginLoad(ex);
    const emptyLd = () => ex.starter_ld || makeEmptyLdFromVars(ex.exercise_id, ex.variables);
    const emptySt = () => ex.starter_st || makeEmptyStFromVars(ex.exercise_id, ex.variables);

    const saved = ignoreDraft ? undefined : draftsRef.current[ex.exercise_id];
    if (saved) {
      const mode = cfg.lockedMode || (saved.authorMode === 'ST' ? 'ST' : ex.starter_ld || saved.ldIr ? 'LD' : 'ST');
      setProgram({ mode, ld: saved.ldIr || emptyLd(), st: saved.stCode, steps: saved.stepPassed });
      setTab(mode === 'ST' ? 'st' : 'ld');
      return true;
    }

    const mode = (cfg.lockedMode || ex.default_mode) === 'LD' && ex.starter_ld ? 'LD' : 'ST';
    setProgram({ mode, ld: emptyLd(), st: mode === 'LD' ? '' : emptySt() });
    // 第一次打開先看步驟；沒有導引的題目先看題目要求
    setTab('steps');
    return false;
  };

  const openSandbox = (ignoreDraft = false) => {
    const cfg = teacherConfigRef.current;
    beginLoad(null);
    const saved = ignoreDraft ? undefined : draftsRef.current[SANDBOX_ID];
    if (saved) {
      setProgram({ mode: cfg.lockedMode || saved.authorMode, ld: saved.ldIr, st: saved.stCode });
      setTab((cfg.lockedMode || saved.authorMode) === 'ST' ? 'st' : 'ld');
      showToast(tr('已接續沙盒上次的內容'));
      return;
    }
    const mode = cfg.lockedMode === 'ST' ? 'ST' : 'LD';
    setProgram({ mode, ld: SANDBOX_LD, st: mode === 'ST' ? makeEmptyStFromVars('SandboxMain', SANDBOX_LD.variables) : '' });
    setTab(mode === 'ST' ? 'st' : 'ld');
  };

  const handleResetTemplate = () => {
    const key = exerciseRef.current?.exercise_id || SANDBOX_ID;
    removeDraft(key);
    setDrafts((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    if (exerciseRef.current) {
      loadExercisePack(exerciseRef.current, true);
    } else {
      openSandbox(true);
    }
    showToast(tr('已還原為預設範本'));
  };

  const scanMs = exercise?.scan_ms || 100;

  // 程式一改，上一次的驗證結果就不算數了。用 ST 作答時階梯圖是自動轉出來的，晚一點才更新，不能算是改了程式
  const authored = authorMode === 'LD' ? ldIr : stCode;
  useEffect(() => setStepFailure(null), [authored]);

  // 階梯圖 → ST：即時編譯，成功就換上新程式
  useEffect(() => {
    if (enginePhase !== 'ready' || authorMode !== 'LD' || loadSeq === 0) return;
    let stale = false;
    const t = window.setTimeout(async () => {
      const client = clientRef.current;
      if (!client) return;
      try {
        const res = await client.compileLd(ldIr);
        if (stale) return;
        setDiagnostics([...(res.diagnostics || []), ...(res.issues || [])]);
        setRungToStLines(res.rungToStLines || {});
        setStLineToRung(res.stLineToRung || {});
        setLdConvMode(res.mode || 'native');
        if (res.ok) {
          setStCode(res.displaySt);
          stCodeRef.current = res.displaySt;
          setInstSt(res.instrumentedSt);
          setPfIds(res.pfIds || []);
          setStParseStale(false);
          if (!showRef.current) await sim.load(res.instrumentedSt, scanMs, res.pfIds || []);
        } else {
          sim.setError(tr('階梯圖還有錯誤'));
        }
      } catch (err: any) {
        if (!stale) sim.setError(err?.message || String(err));
      }
    }, 160);
    return () => {
      stale = true;
      window.clearTimeout(t);
    };
  }, [ldIr, authorMode, enginePhase, scanMs, loadSeq, sim.load, sim.setError]);

  // ST → 階梯圖：即時編譯，成功就換上新程式
  useEffect(() => {
    if (enginePhase !== 'ready' || authorMode !== 'ST' || loadSeq === 0 || !stCode.trim()) return;
    let stale = false;
    const t = window.setTimeout(async () => {
      const client = clientRef.current;
      if (!client) return;
      try {
        const res = await client.compileSt(stCode, true);
        if (stale) return;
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
          if (!showRef.current) await sim.load(stCode, scanMs, []);
        } else {
          sim.setError(tr('ST 還有語法或型別錯誤'));
        }
      } catch (err: any) {
        if (!stale) sim.setError(err?.message || String(err));
      }
    }, 240);
    return () => {
      stale = true;
      window.clearTimeout(t);
    };
  }, [stCode, authorMode, enginePhase, scanMs, loadSeq, sim.load, sim.setError]);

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
      showToast(tr('已復原上一步'));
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
      showToast(tr('已重做'));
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
      showToast(tr('老師限定用階梯圖作答'));
      return;
    }
    if (authorMode === 'ST') return;
    setAuthorMode('ST');
    authorModeRef.current = 'ST';
    scheduleDraftSave();
    setTab('st');
    showToast(tr('現在用 ST 作答，階梯圖會跟著更新'));
  };

  const convertToLdAuthor = () => {
    const cfg = teacherConfigRef.current;
    if (cfg.lockedMode === 'ST' || !cfg.allowModeSwitch) {
      showToast(tr('老師限定用 ST 作答'));
      return;
    }
    if (authorMode === 'LD') return;
    if (stParseStale) {
      showToast(tr('ST 還有語法錯誤，先修正才能轉成階梯圖'));
      return;
    }
    setAuthorMode('LD');
    authorModeRef.current = 'LD';
    scheduleDraftSave();
    setTab('ld');
    showToast(
      ldConvMode === 'hybrid'
        ? tr('現在用階梯圖作答，進階語法保留成 ST 方塊')
        : tr('現在用階梯圖作答，ST 會跟著更新')
    );
  };

  /**
   * 測試一律針對畫面上這一版程式。
   * 階梯圖剛改完就按測試時，自動編譯可能還沒跑完，所以這裡重編一次；診斷訊息也用這次的。
   */
  const compileCurrent = async (): Promise<{ code: string | null; found: Diagnostic[] }> => {
    const client = clientRef.current;
    if (!client) return { code: null, found: [] };
    if (authorModeRef.current === 'ST') return { code: stCodeRef.current, found: diagnostics };
    const res = await client.compileLd(ldIrRef.current);
    const found = [...(res.diagnostics || []), ...(res.issues || [])];
    setDiagnostics(found);
    return { code: res.ok ? res.displaySt : null, found };
  };

  const handleRunTest = async () => {
    if (!exercise || !clientRef.current || testing || enginePhase !== 'ready') return;
    setTesting(true);
    try {
      const { code: codeToRun } = await compileCurrent();
      if (codeToRun === null) {
        showToast(tr('階梯圖還有錯誤，先修正再測試'));
        return;
      }
      const res = await clientRef.current.runTest(codeToRun, exercise.scenario, pointNames(exercise));
      if (exerciseRef.current?.exercise_id !== exercise.exercise_id) return;
      setTestResult(res);
      setFullResult(res);
      setTutorOpen(false);
      setSheetOpen(true);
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
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : tr('測試沒有完成，請再執行一次'));
    } finally {
      setTesting(false);
    }
  };

  /** 動畫和工作台共用同一台虛擬 PLC；離開時把編輯中的程式重新載回去 */
  const openShow = async (kind: 'student' | 'ref') => {
    if (!exercise || !clientRef.current) return;
    showRef.current = true;
    setSheetOpen(false);
    try {
      // 用階梯圖作答的人，載入帶探針的版本，動畫裡的階梯圖才看得到確實的能流
      let code: string | null;
      let probes: string[] = [];
      if (kind === 'ref') {
        code = exercise.reference_st;
      } else if (authorModeRef.current === 'LD') {
        const res = await clientRef.current.compileLd(ldIrRef.current);
        code = res.ok ? res.instrumentedSt : null;
        probes = res.ok ? res.pfIds || [] : [];
        if (!res.ok) setDiagnostics([...(res.diagnostics || []), ...(res.issues || [])]);
      } else {
        code = stCodeRef.current;
      }
      sim.suspend();
      if (code !== null && (await sim.load(code, scanMs, probes))) {
        setShow(kind);
        return;
      }
    } catch {
      // 和載入失敗一樣處理
    }
    showRef.current = false;
    showToast(kind === 'ref' ? tr('參考解示範沒有載入成功') : tr('程式還有錯誤，沒辦法播放過關動畫'));
    setLoadSeq((n) => n + 1);
  };

  const closeShow = useCallback(() => {
    showRef.current = false;
    setShow(null);
    sim.suspend();
    sim.rewind();
    sim.setRunning(true);
    setLoadSeq((n) => n + 1);
  }, [sim.suspend, sim.rewind, sim.setRunning]);

  // 播放中按上一頁或換題，動畫要跟著收起來
  useEffect(() => {
    if (showRef.current) closeShow();
  }, [route, closeShow]);

  const handleCheckStep = async (stepId: string, scenario: Record<string, unknown>) => {
    if (!clientRef.current) return;
    setCheckingStepId(stepId);
    setStepFailure(null);
    const mark = (ok: boolean) => {
      const next = { ...stepPassedRef.current, [stepId]: ok };
      setStepPassed(next);
      stepPassedRef.current = next;
      scheduleDraftSave();
    };
    try {
      const { code, found } = await compileCurrent();
      if (code === null) {
        setStepFailure({ id: stepId, text: tr('階梯圖還有錯誤，先依編輯器上方的提示修正。') });
        return;
      }
      const res = await clientRef.current.runTest(code, scenario, pointNames(exercise));
      setTestResult(res);
      const hasDoubleCoil = found.some((d) => d.code === 'LD-W01');
      if (!res.passed) {
        mark(false);
        setStepFailure({ id: stepId, text: explainFailure(res) || tr('這一步還沒有通過。') });
      } else if (exercise?.exercise_id === 'G0-03' && hasDoubleCoil) {
        mark(false);
        setStepFailure({ id: stepId, text: tr('結果對了，但同一個輸出還是寫了兩個線圈（LD-W01）。把兩條迴路合併成並聯。') });
      } else {
        mark(true);
        showToast(tr('這一步通過了'));
      }
    } catch (err) {
      setStepFailure({ id: stepId, text: err instanceof Error ? err.message : tr('驗證沒有完成，請再試一次。') });
    } finally {
      setCheckingStepId(null);
    }
  };

  const handleLoadReference = () => {
    if (!exercise) return;
    setProgram({ mode: 'ST', ld: ldIrRef.current, st: exercise.reference_st, steps: stepPassedRef.current });
    setView('SPLIT');
    setTab('ld');
    scheduleDraftSave();
    showToast(tr('已載入參考解，階梯圖由 ST 自動產生'));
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
      test_passed: fullResult?.passed ?? null,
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
    showToast(tr('已下載這一題的備份檔'));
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
    showToast(tr('已下載學習歷程檔，共 {0} 題', portfolio.exercises.length));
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
    showToast(tr('已下載 CSV 成績單'));
  };

  const handleOpenPrintableReport = () => {
    const portfolio = getCurrentPortfolioSnapshot();
    const html = buildPrintablePortfolioHtml(portfolio, catalog);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const win = window.open(url, '_blank', 'noopener,noreferrer');
    if (win) {
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
      showToast(tr('已在新分頁開啟學習摘要，可以列印或存成 PDF'));
    } else {
      const a = document.createElement('a');
      a.href = url;
      a.download = buildPortfolioFilename(studentProfile, 'html');
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast(tr('瀏覽器擋住了新分頁，已改為下載學習摘要'));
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
    showToast(tr('已下載 .st 程式碼'));
  };

  const handleCopySt = async () => {
    const content = stCode.trim()
      ? stCode
      : makeEmptyStFromVars(exercise?.exercise_id || 'SandboxMain', currentVariables);
    try {
      await navigator.clipboard.writeText(content);
      showToast(tr('已複製 ST 程式碼'));
    } catch {
      showToast(tr('瀏覽器不允許複製，請到 ST 分頁手動選取'));
    }
  };

  /** 換上匯入的內容，並讓網址對到那一題（不經過路由載入，匯入的內容才不會被草稿蓋掉） */
  const showImported = (ex: ExercisePack | null) => {
    const hash = routeHash({ page: 'work', id: ex?.exercise_id || SANDBOX_ID });
    if (window.location.hash !== hash) window.location.hash = hash;
  };

  const handleImportFile = async (file: File) => {
    const text = await file.text();
    const cfg = teacherConfigRef.current;
    flushDraftNow();

    if (file.name.toLowerCase().endsWith('.json')) {
      let parsed: any;
      try {
        parsed = JSON.parse(text);
      } catch {
        showToast(tr('這個 JSON 檔讀不出來，請確認是從這裡匯出的備份檔'));
        return;
      }
      if (!parsed || typeof parsed !== 'object' || (!parsed.ld_ir && !parsed.st_code)) {
        showToast(tr('這個檔案裡沒有階梯圖或 ST 程式'));
        return;
      }
      const item = catalogRef.current.find((c) => c.exercise_id === parsed.exercise_id);
      let ex: ExercisePack | null = null;
      if (item) {
        try {
          ex = await fetch(exercisePath(item.file)).then((r) => r.json());
        } catch {
          showToast(tr('{0} 沒有載入成功，請檢查網路後再匯入一次', item.exercise_id));
          return;
        }
      }
      beginLoad(ex);
      const mode: 'LD' | 'ST' =
        cfg.lockedMode || (parsed.author_mode === 'ST' || (parsed.st_code && !parsed.ld_ir) ? 'ST' : 'LD');
      const steps = parsed.guided_passed && typeof parsed.guided_passed === 'object' ? parsed.guided_passed : {};
      setProgram({
        mode,
        ld: parsed.ld_ir || (ex ? makeEmptyLdFromVars(ex.exercise_id, ex.variables) : SANDBOX_LD),
        st: typeof parsed.st_code === 'string' ? parsed.st_code : '',
        steps,
      });
      setTab(mode === 'ST' ? 'st' : 'ld');
      scheduleDraftSave();
      showImported(ex);
      showToast(tr('已匯入 {0}', file.name));
      return;
    }

    if (cfg.lockedMode === 'LD') {
      showToast(tr('老師限定用階梯圖作答，不能匯入 ST 程式'));
      return;
    }
    if (!text.trim()) {
      showToast(tr('這個檔案是空的'));
      return;
    }
    // 在題庫首頁匯入時沒有「目前這一題」，放進沙盒
    const ex = routeRef.current.page === 'work' ? exerciseRef.current : null;
    beginLoad(ex);
    setProgram({ mode: 'ST', ld: ldIrRef.current, st: text });
    setTab('st');
    scheduleDraftSave();
    showImported(ex);
    showToast(tr('已匯入 {0}', file.name));
  };

  /** 助教自己試跑，不算進測試次數。先跑還沒通過的步驟，都對了才跑完整測試 */
  const handleCoachCheck = async (full: boolean): Promise<CoachRun> => {
    const client = clientRef.current;
    if (!client || !exercise) throw new Error(tr('模擬引擎還沒準備好，請稍後再試。'));
    const mode = authorModeRef.current;
    const run: CoachRun = {
      program: { mode, st: stCodeRef.current, ld: mode === 'ST' && stParseStale ? null : ldIrRef.current },
      diagnostics,
      step: null,
      ahead: [],
      result: null,
    };
    if (mode === 'LD') {
      const res = await client.compileLd(ldIrRef.current);
      run.diagnostics = [...(res.diagnostics || []), ...(res.issues || [])];
      if (!res.ok) return run;
      run.program.st = res.displaySt;
    }
    if (!full) {
      for (const [i, step] of exercise.guided_steps.entries()) {
        if (stepPassedRef.current[step.id]) continue;
        const res = await client.runTest(run.program.st, step.check_scenario, pointNames(exercise));
        if (!res.passed) return { ...run, step: { no: i + 1, title: stepTitle(step.title) }, result: res };
        run.ahead.push(i + 1);
      }
    }
    return { ...run, result: await client.runTest(run.program.st, exercise.scenario, pointNames(exercise)) };
  };

  const openTutor = (full = false) => {
    setSheetOpen(false);
    setTutorAsk((a) => ({ full, n: a.n + 1 }));
    setTutorOpen(true);
  };

  const highlightedStLines = useMemo<[number, number] | null>(() => {
    if (!hlRungId) return null;
    if (authorMode === 'LD') return rungToStLines[hlRungId] || null;
    const found = ldIr.rungs.find((r) => r.id === hlRungId);
    return found?.sourceLines || null;
  }, [hlRungId, authorMode, rungToStLines, ldIr.rungs]);


  const runTestRef = useRef(handleRunTest);
  runTestRef.current = handleRunTest;
  const exportStRef = useRef(handleExportSt);
  exportStRef.current = handleExportSt;

  // 快捷鍵：Ctrl/Cmd+Z 復原、Ctrl/Cmd+Y 重做、Ctrl/Cmd+Enter 測試、Ctrl/Cmd+S 下載 .st、Esc 關閉視窗
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (helpOpen) setHelpOpen(false);
        else if (profileOpen) setProfileOpen(false);
        else if (tutorOpen) setTutorOpen(false);
        else if (show) closeShow();
        else if (sheetOpen) setSheetOpen(false);
        return;
      }

      const mod = e.ctrlKey || e.metaKey;
      if (!mod || routeRef.current.page !== 'work') return;

      const target = e.target as HTMLElement | null;
      const inEditable = Boolean(
        target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.isContentEditable ||
            target.closest('.cm-editor'))
      );

      if (e.key === 'Enter' && exerciseRef.current && !show) {
        e.preventDefault();
        void runTestRef.current();
        return;
      }

      if (e.key.toLowerCase() === 's') {
        e.preventDefault();
        exportStRef.current();
        return;
      }

      if (!inEditable && authorModeRef.current === 'LD' && !show) {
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
  }, [helpOpen, profileOpen, tutorOpen, sheetOpen, show, closeShow, handleUndoLd, handleRedoLd]);

  const progress = useMemo(
    () => ({ drafts, history: historyMap, unlocked: unlockedRewards }),
    [drafts, historyMap, unlockedRewards]
  );
  const upNext = useMemo(
    () => (exercise ? nextExercise(openExercises(catalog, teacherConfig), exercise.exercise_id, progress) : null),
    [exercise, catalog, teacherConfig, progress]
  );
  const unlocked = Boolean(exercise && isExercisePassed(exercise.exercise_id, unlockedRewards, historyMap));

  useEffect(() => {
    if (route.page !== 'work') return;
    document.title = exercise ? tr('{0} {1}｜PLC Edu Lab', exercise.exercise_id, shortTitle(exercise.title)) : tr('自由沙盒｜PLC Edu Lab');
  }, [route.page, exercise]);

  const generalMenu: MenuItem[] = [
    { label: tr('使用說明'), hint: tr('練習流程與快捷鍵'), onSelect: () => setHelpOpen(true) },
    { label: theme === 'dark' ? tr('改用淺色畫面') : tr('改用深色畫面'), onSelect: toggleTheme },
    { label: otherLang().label, hint: otherLang().hint, lang: otherLang().lang === 'en' ? 'en' : 'zh-Hant', onSelect: () => switchLang(otherLang().lang) },
  ];
  const appMenu: MenuItem[] = [{ label: tr('教師管理'), hint: tr('開放題目、班級名單、學生紀錄'), onSelect: openTeacher }, ...generalMenu];
  const importItem: MenuItem = { label: tr('匯入檔案'), hint: tr('.st 程式或 .plcedu.json 備份'), accept: IMPORT_TYPES, onFile: handleImportFile };
  const homeMenu: MenuItem[][] = [[importItem], appMenu];
  const workMenu: MenuItem[][] = [
    exercise
      ? [
          ...(unlocked && hasShow ? [{ label: tr('看過關動畫'), hint: tr('由你的程式驅動'), onSelect: () => void openShow('student'), disabled: enginePhase !== 'ready' }] : []),
          ...(teacherConfig.allowRefPreview && hasShow
            ? [{ label: tr('看參考解示範'), hint: tr('不會動到你的程式'), onSelect: () => void openShow('ref'), disabled: enginePhase !== 'ready' }]
            : []),
        ]
      : [],
    [
      importItem,
      { label: tr('下載 .st 程式'), hint: 'Ctrl+S', onSelect: handleExportSt },
      { label: tr('下載備份檔'), hint: tr('階梯圖、ST 與進度'), onSelect: handleExportJson },
      { label: tr('複製 ST 程式'), onSelect: handleCopySt },
    ],
    [
      {
        label: tr('學生身分'),
        hint: hasStudentIdentity(studentProfile) ? formatStudentLabel(studentProfile) : tr('還沒填寫'),
        onSelect: () => setProfileOpen(true),
      },
      ...appMenu,
    ],
  ];

  return (
    <>
      {route.page === 'home' ? (
        <HomePage
          catalog={catalog}
          catalogState={catalogState}
          config={teacherConfig}
          progress={progress}
          profile={studentProfile}
          menu={homeMenu}
          onRetry={fetchCatalog}
          onOpenExercise={(id) => {
            window.location.hash = routeHash({ page: 'work', id });
          }}
          onOpenSandbox={() => {
            window.location.hash = routeHash({ page: 'work', id: SANDBOX_ID });
          }}
          onOpenProfile={() => setProfileOpen(true)}
          onExportJson={handleExportPortfolioJson}
          onExportCsv={handleExportPortfolioCsv}
          onPrintReport={handleOpenPrintableReport}
        />
      ) : route.page === 'teacher' ? (
        <Suspense fallback={<div className="tc-wait">{tr('載入中…')}</div>}>
          <TeacherPage
            tab={route.tab}
            onTab={setTeacherTab}
            back={{ href: routeHash(beforeTeacherRef.current), label: beforeTeacherRef.current.page === 'work' ? tr('工作台') : tr('題庫') }}
            menu={[generalMenu]}
            catalog={catalog}
            config={teacherConfig}
            local={{
              profileLabel: hasStudentIdentity(studentProfile) ? formatStudentLabel(studentProfile) : '',
              draftCount: Object.keys(drafts).length,
              historyCount: Object.keys(historyMap).length,
              passedCount: new Set(
                [...Object.keys(unlockedRewards), ...Object.keys(historyMap)].filter((k) => isExercisePassed(k, unlockedRewards, historyMap))
              ).size,
            }}
            onChange={updateTeacherConfig}
            onToast={showToast}
          />
        </Suspense>
      ) : (
        <Workspace
          loading={!onWork}
          exercise={onWork ? exercise : null}
          config={teacherConfig}
          menu={workMenu}
          engine={{ phase: enginePhase, msg: engineMsg, version: engineVersion, restart: restartEngine }}
          sim={sim}
          view={view}
          onView={setView}
          tab={tab}
          onTab={setTab}
          authorMode={authorMode}
          ldIr={ldIr}
          stCode={stCode}
          ldConvMode={ldConvMode}
          stParseStale={stParseStale}
          variables={currentVariables}
          diagnostics={diagnostics}
          highlightedRungId={hlRungId}
          highlightedStLines={highlightedStLines}
          onHighlightRung={setHlRungId}
          onCursorLine={(ln) => {
            const hit = stLineToRung[String(ln)];
            if (hit) setHlRungId(hit.rungId);
          }}
          onLdChange={handleUserLdChange}
          onStChange={handleUserStChange}
          onToLd={convertToLdAuthor}
          onToSt={convertToStAuthor}
          canUndo={ldUndoStack.length > 0}
          canRedo={ldRedoStack.length > 0}
          onUndo={handleUndoLd}
          onRedo={handleRedoLd}
          stepPassed={stepPassed}
          checkingStepId={checkingStepId}
          stepFailure={stepFailure}
          draftSavedAt={formatShortTime(drafts[exercise?.exercise_id || SANDBOX_ID]?.updatedAt || '')}
          onCheckStep={handleCheckStep}
          onLoadReference={handleLoadReference}
          onResetTemplate={handleResetTemplate}
          onAddVariable={(v) =>
            handleUserLdChange({ ...ldIrRef.current, variables: [...ldIrRef.current.variables, v] })
          }
          onNotice={showToast}
          testing={testing}
          sheet={sheetOpen ? fullResult : null}
          history={exercise ? historyMap[exercise.exercise_id] || null : null}
          nextTitle={upNext ? `${upNext.exercise_id} ${shortTitle(upNext.title)}` : null}
          onRunTest={handleRunTest}
          onCloseSheet={() => setSheetOpen(false)}
          onNext={() => {
            if (upNext) window.location.hash = routeHash({ page: 'work', id: upNext.exercise_id });
          }}
          onShowcase={hasShow ? () => void openShow('student') : null}
          covered={show !== null}
          tutorOpen={tutorOpen}
          tutorAsk={tutorAsk}
          onOpenTutor={openTutor}
          onCloseTutor={() => setTutorOpen(false)}
          onCoachCheck={handleCoachCheck}
        />
      )}

      {toast && (
        <div className="toast-float" role="status" aria-live="polite">
          <span className="toast-float-dot" aria-hidden="true" />
          <span>{toast}</span>
        </div>
      )}

      <Suspense fallback={null}>
        {profileOpen && (
          <StudentProfileModal
            profile={studentProfile}
            draftCount={Object.keys(drafts).length}
            passedCount={
              new Set([...Object.keys(unlockedRewards), ...Object.keys(historyMap)].filter((k) => isExercisePassed(k, unlockedRewards, historyMap))).size
            }
            attempts={Object.values(historyMap).reduce((sum, h) => sum + h.attempts, 0)}
            onSave={handleSaveProfile}
            onClear={handleClearProfile}
            onClose={() => setProfileOpen(false)}
          />
        )}

        {helpOpen && (
          <HelpModal
            atHome={route.page === 'home'}
            onClose={() => setHelpOpen(false)}
            onOpenExercises={goHome}
            onOpenAdmin={openTeacher}
            onOpenProfile={() => setProfileOpen(true)}
          />
        )}

        {show && exercise && hasShow && (
          <ShowStage
            exercise={exercise}
            kind={show}
            sim={sim}
            ldIr={show === 'student' && !stParseStale ? ldIr : null}
            programText={authorMode === 'LD' ? tr('階梯圖 {0} 條', ldIr.rungs.length) : tr('ST {0} 行', stCode.trim().split('\n').length)}
            designer={hasStudentIdentity(studentProfile) ? formatStudentLabel(studentProfile) : ''}
            history={historyMap[exercise.exercise_id] || null}
            nextTitle={upNext ? `${upNext.exercise_id} ${shortTitle(upNext.title)}` : null}
            onNext={() => {
              if (upNext) window.location.hash = routeHash({ page: 'work', id: upNext.exercise_id });
            }}
            onExit={closeShow}
          />
        )}
      </Suspense>
    </>
  );
}
