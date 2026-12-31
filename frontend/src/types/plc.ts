export type VarDir = 'VAR_INPUT' | 'VAR_OUTPUT' | 'VAR_IN_OUT' | 'VAR' | 'VAR_CONSTANT';

export interface PlcVariable {
  name: string;
  type: string;
  dir: VarDir;
  init?: string | number | boolean | null;
  retain?: boolean;
  comment?: string;
}

export type LogicNode =
  | { kind: 'true'; id?: string }
  | { kind: 'series'; id?: string; items: LogicNode[] }
  | { kind: 'parallel'; id?: string; branches: LogicNode[] }
  | { kind: 'contact'; id: string; op: 'NO' | 'NC' | 'P' | 'N'; var: string }
  | {
      kind: 'compare';
      id: string;
      op: 'EQ' | 'NE' | 'GT' | 'GE' | 'LT' | 'LE';
      left: string;
      right: string;
    };

export type OutputNode =
  | { kind: 'coil'; id: string; op: 'NORMAL' | 'NEG' | 'SET' | 'RESET'; var: string }
  | {
      kind: 'fb';
      id: string;
      fb_type: 'TON' | 'TOF' | 'TP' | 'CTU' | 'CTD' | 'CTUD' | 'RS' | 'SR';
      instance: string;
      params: Record<string, string>;
      eno_outputs?: OutputNode[];
      et_bind?: string;
    }
  | {
      kind: 'box';
      id: string;
      op: 'MOVE' | 'ADD' | 'SUB' | 'MUL' | 'DIV' | 'LIMIT';
      inputs: Record<string, string>;
      output: string;
      eno_outputs?: OutputNode[];
    }
  | {
      kind: 'st_block';
      id: string;
      title: string;
      code: string;
    };

export interface Rung {
  id: string;
  comment?: string;
  sourceLines?: [number, number];
  logic: LogicNode;
  outputs: OutputNode[];
}

export interface LdIr {
  schema_version: 1;
  program: string;
  variables: PlcVariable[];
  rungs: Rung[];
}

export interface Diagnostic {
  code?: string;
  severity: 'error' | 'warning' | 'info' | string;
  line?: number;
  rung_id?: string;
  node_id?: string;
  msg: string;
  zh_msg?: string;
  zh_hint?: string;
}

export interface CompileLdResult {
  ok: boolean;
  displaySt: string;
  instrumentedSt: string;
  pfIds: string[];
  rungToStLines: Record<string, [number, number]>;
  stLineToRung: Record<string, { rungId: string; nodeId?: string }>;
  diagnostics: Diagnostic[];
  issues: Diagnostic[];
  mode: 'native' | 'hybrid';
  error?: string;
}

export interface CompileStResult {
  ok: boolean;
  issues: Diagnostic[];
  variables: string[];
  ldResult: {
    ok: boolean;
    error?: string;
    ldIr: LdIr | null;
    stLineToRung: Record<string, { rungId: string; nodeId?: string }>;
    mode: 'native' | 'hybrid';
  } | null;
}

export interface SimFbState {
  type: string;
  Q?: boolean;
  Q1?: boolean;
  /** 計時器走到哪、設定多久（毫秒）。還沒被呼叫過時 PT 是 0 */
  ET?: number;
  PT?: number;
  /** 計數器數到哪、設定幾次 */
  CV?: number;
  PV?: number;
  IN?: boolean;
}

export interface SimState {
  cycle: number;
  timeMs: number;
  scanMs: number;
  vars: Record<string, boolean | number | string>;
  inputImage: Record<string, boolean | number | string>;
  outputImage: Record<string, boolean | number | string>;
  fbs: Record<string, SimFbState>;
  pf: Record<string, boolean>;
}

export interface SimSchemaVar {
  name: string;
  type: string;
  section: string;
  retain: boolean;
  const: boolean;
}

export interface ScenarioCheck {
  var: string;
  expected: unknown;
  actual: unknown;
  pass: boolean;
  cycle?: number;
  expr?: string;
}

export interface ScenarioStepResult {
  index: number;
  step: string;
  cycles: number;
  t_ms: number;
  set: Record<string, unknown>;
  checks: ScenarioCheck[];
  passed: boolean;
}

export interface TestRunResult {
  ok: boolean;
  passed: boolean;
  issues: Diagnostic[];
  steps: ScenarioStepResult[];
  coverage?: { total: number; covered: number; percent: number | null; cases: unknown[] };
  fastForward?: Record<string, unknown>;
  error?: string;
  /** 程式能跑，但少了測試要用的這個點位；這時 error 已經是完整的說明 */
  missingPoint?: string;
}

export interface GuidedStep {
  id: string;
  title: string;
  concept: string;
  instruction_ld: string;
  instruction_st: string;
  check_scenario: Record<string, unknown>;
}

/** 題組，由淺到深。element 是一次只練一個元件的練習，debug 是修好別人寫錯的程式 */
export type Tier = 'element' | 'warmup' | 'basic' | 'debug' | 'intermediate' | 'advanced';

export interface ExerciseCatalogItem {
  exercise_id: string;
  file: string;
  tier: Tier;
  tier_label: string;
  difficulty: number;
  title: string;
  tags: string[];
  default_mode: 'LD' | 'ST';
  guided_count: number;
  widget: string;
  source_task?: string | null;
}

export interface ExercisePack {
  exercise_id: string;
  source_task?: string | null;
  tier: Tier;
  tier_label: string;
  difficulty: number;
  title: string;
  tags: string[];
  allowed_modes: ('LD' | 'ST')[];
  default_mode: 'LD' | 'ST';
  scan_ms: number;
  widget: string;
  description: string;
  variables: PlcVariable[];
  starter_ld?: LdIr | null;
  starter_st?: string;
  reference_st: string;
  guided_steps: GuidedStep[];
  scenario: Record<string, unknown>;
}

/** 寬螢幕的檢視：只看階梯圖、並排、只看 ST */
export type ViewMode = 'LD' | 'SPLIT' | 'ST';

/** 中、窄螢幕一次顯示一個分頁 */
export type WorkTab = 'ld' | 'steps' | 'st' | 'wave';

export interface WaveSample {
  cycle: number;
  timeMs: number;
  vals: Record<string, number | boolean>;
}

export interface TeacherConfig {
  enabledTiers: Record<Tier, boolean>;
  disabledIds: string[];
  allowRefPreview: boolean;
  hideReferenceBtn: boolean;
  allowModeSwitch: boolean;
  lockedMode?: 'LD' | 'ST' | null;
  pin?: string;
  courseName?: string;
  assignmentNote?: string;
  dueDate?: string;
}

export interface TeacherPreset {
  id: string;
  name: string;
  updatedAt: string;
  config: Omit<TeacherConfig, 'pin'>;
}

export interface StudentProfile {
  studentId: string;
  name: string;
  className: string;
  updatedAt: string;
}

export interface ExerciseDraft {
  exerciseId: string;
  authorMode: 'LD' | 'ST';
  ldIr: LdIr;
  stCode: string;
  stepPassed: Record<string, boolean>;
  updatedAt: string;
}

export interface PracticeAttempt {
  id: string;
  exerciseId: string;
  timestamp: string;
  mode: 'LD' | 'ST';
  passed: boolean;
  stepsPassed: number;
  stepsTotal: number;
  coveragePercent: number | null;
}

export interface ExerciseHistorySummary {
  exerciseId: string;
  attempts: number;
  passedCount: number;
  everPassed: boolean;
  bestStepsPassed: number;
  bestStepsTotal: number;
  bestCoveragePercent: number | null;
  lastAttemptAt: string;
  lastPassed: boolean;
  lastMode: 'LD' | 'ST';
  recent: PracticeAttempt[];
}

export interface RosterStudent {
  studentId: string;
  name: string;
  group?: string;
  note?: string;
}

export interface PortfolioExerciseRecord {
  exercise_id: string;
  title?: string;
  tier?: Tier;
  passed: boolean;
  attempts: number;
  passedCount: number;
  bestStepsPassed: number;
  bestStepsTotal: number;
  bestCoveragePercent: number | null;
  lastAttemptAt: string;
  lastMode: 'LD' | 'ST';
  authorMode: 'LD' | 'ST';
  st_code: string;
  ld_ir: LdIr | null;
  guided_passed: Record<string, boolean>;
  updatedAt: string;
  recent: PracticeAttempt[];
}

export interface StudentPortfolioExport {
  format: 'plcedu-portfolio';
  version: 1;
  exported_at: string;
  student_profile: {
    studentId: string;
    name: string;
    className: string;
  } | null;
  summary: {
    totalCatalog: number;
    passedCount: number;
    attemptedCount: number;
    totalAttempts: number;
    completionPercent: number;
  };
  exercises: PortfolioExerciseRecord[];
}

export interface ImportedExerciseSubmission {
  exerciseId: string;
  passed: boolean;
  attempts: number;
  passedCount: number;
  bestStepsPassed: number;
  bestStepsTotal: number;
  bestCoveragePercent: number | null;
  authorMode: 'LD' | 'ST';
  stCode: string;
  ldIr: LdIr | null;
  guidedPassed: Record<string, boolean>;
  submittedAt: string;
  sourceFile: string;
}

export interface ImportedStudentRecord {
  studentKey: string;
  studentId: string;
  name: string;
  className: string;
  sourceFiles: string[];
  lastSubmittedAt: string;
  exercises: Record<string, ImportedExerciseSubmission>;
}
