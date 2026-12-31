import type {
  ExerciseDraft,
  ExerciseHistorySummary,
  ImportedStudentRecord,
  PracticeAttempt,
  RosterStudent,
  StudentProfile,
  TeacherConfig,
  TeacherPreset,
} from '../types/plc';
import { tr } from '../i18n';

/**
 * Unified storage keys for Local-First persistence.
 * Keeping every key centralized allows future cloud adapters (e.g., Firebase / FastAPI)
 * to migrate or mirror data without modifying UI components.
 */
export const STORAGE_KEYS = {
  profile: 'plcedu.profile.v1',
  drafts: 'plcedu.drafts.v1',
  history: 'plcedu.history.v1',
  unlocked: 'plcedu.unlocked.v1',
  adminConfig: 'plcedu.adminConfig.v1',
  roster: 'plcedu.roster.v1',
  teacherSubmissions: 'plcedu.teacherSubmissions.v1',
  teacherPresets: 'plcedu.teacherPresets.v1',
  theme: 'plcedu.theme',
} as const;

export const MAX_RECENT_ATTEMPTS = 20;

export const EMPTY_STUDENT_PROFILE: StudentProfile = {
  studentId: '',
  name: '',
  className: '',
  updatedAt: '',
};

export const DEFAULT_TEACHER_CONFIG_VALUE: TeacherConfig = {
  enabledTiers: { element: true, warmup: true, basic: true, debug: true, intermediate: true, advanced: true },
  disabledIds: [],
  allowRefPreview: true,
  hideReferenceBtn: false,
  allowModeSwitch: true,
  lockedMode: null,
  pin: '',
  courseName: '',
  assignmentNote: '',
  dueDate: '',
};

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/**
 * Synchronous Local-First adapter interface used directly by React state & beforeunload hooks.
 */
export interface StorageAdapter {
  readonly kind: 'local' | 'remote';
  loadProfile(): StudentProfile;
  saveProfile(profile: StudentProfile): boolean;
  clearProfile(): void;

  loadDrafts(): Record<string, ExerciseDraft>;
  saveDraft(draft: ExerciseDraft): boolean;
  removeDraft(exerciseId: string): void;

  loadHistory(): Record<string, ExerciseHistorySummary>;
  saveHistory(history: Record<string, ExerciseHistorySummary>): boolean;
  recordAttempt(attempt: Omit<PracticeAttempt, 'id'> & { id?: string }): Record<string, ExerciseHistorySummary>;
  clearHistory(exerciseId?: string): Record<string, ExerciseHistorySummary>;

  loadUnlocked(): Record<string, boolean>;
  saveUnlocked(unlocked: Record<string, boolean>): boolean;

  loadAdminConfig(): TeacherConfig | null;
  saveAdminConfig(cfg: TeacherConfig): boolean;

  loadTeacherPresets(): TeacherPreset[];
  saveTeacherPresets(presets: TeacherPreset[]): boolean;

  loadRoster(): RosterStudent[];
  saveRoster(roster: RosterStudent[]): boolean;

  loadTeacherSubmissions(): ImportedStudentRecord[];
  saveTeacherSubmissions(records: ImportedStudentRecord[]): boolean;
  clearTeacherSubmissions(): void;

  loadTheme(): 'light' | 'dark' | null;
  saveTheme(theme: 'light' | 'dark'): void;
}

/**
 * Reserved async contract for future cloud sync backends (Firebase / Google Cloud / FastAPI).
 * Static GitHub Pages builds stay on LocalStorageAdapter until a backend endpoint is configured.
 */
export interface RemoteStorageSyncAdapter {
  readonly endpoint: string;
  pullSnapshot(token?: string): Promise<Partial<LocalDataSnapshot>>;
  pushSnapshot(snapshot: LocalDataSnapshot, token?: string): Promise<{ ok: boolean; syncedAt: string }>;
}

export interface LocalDataSnapshot {
  profile: StudentProfile;
  drafts: Record<string, ExerciseDraft>;
  history: Record<string, ExerciseHistorySummary>;
  unlocked: Record<string, boolean>;
  adminConfig: TeacherConfig | null;
  teacherPresets?: TeacherPreset[];
  roster: RosterStudent[];
  teacherSubmissions: ImportedStudentRecord[];
}

export function normalizeTeacherConfig(raw: unknown, fallbackPin = ''): TeacherConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Partial<TeacherConfig> & {
    enabledTiers?: Partial<TeacherConfig['enabledTiers']>;
  };
  return {
    enabledTiers: {
      element: p.enabledTiers?.element ?? p.enabledTiers?.warmup ?? true,
      warmup: p.enabledTiers?.warmup ?? true,
      basic: p.enabledTiers?.basic ?? true,
      debug: p.enabledTiers?.debug ?? p.enabledTiers?.basic ?? true,
      intermediate: p.enabledTiers?.intermediate ?? true,
      advanced: p.enabledTiers?.advanced ?? true,
    },
    disabledIds: Array.isArray(p.disabledIds)
      ? p.disabledIds.filter((x): x is string => typeof x === 'string')
      : [],
    allowRefPreview: p.allowRefPreview !== false,
    hideReferenceBtn: Boolean(p.hideReferenceBtn),
    allowModeSwitch: p.allowModeSwitch !== false,
    lockedMode: p.lockedMode === 'LD' || p.lockedMode === 'ST' ? p.lockedMode : null,
    pin: typeof p.pin === 'string' ? p.pin : fallbackPin,
    courseName: typeof p.courseName === 'string' ? p.courseName.trim().slice(0, 80) : '',
    assignmentNote: typeof p.assignmentNote === 'string' ? p.assignmentNote.trim().slice(0, 160) : '',
    dueDate: typeof p.dueDate === 'string' ? p.dueDate.trim().slice(0, 20) : '',
  };
}

function normalizeAttempt(raw: unknown, fallbackExerciseId: string): PracticeAttempt | null {
  if (!raw || typeof raw !== 'object') return null;
  const a = raw as Partial<PracticeAttempt>;
  const mode = a.mode === 'ST' ? 'ST' : a.mode === 'LD' ? 'LD' : null;
  if (!mode || typeof a.timestamp !== 'string') return null;
  const stepsTotal = Number.isFinite(a.stepsTotal) ? Math.max(0, Math.round(Number(a.stepsTotal))) : 0;
  const stepsPassed = Number.isFinite(a.stepsPassed)
    ? Math.max(0, Math.min(stepsTotal || Number(a.stepsPassed), Math.round(Number(a.stepsPassed))))
    : 0;
  const coveragePercent =
    typeof a.coveragePercent === 'number' && Number.isFinite(a.coveragePercent)
      ? Math.max(0, Math.min(100, Math.round(a.coveragePercent)))
      : null;
  return {
    id: typeof a.id === 'string' && a.id ? a.id : `${a.timestamp}-${fallbackExerciseId}`,
    exerciseId: typeof a.exerciseId === 'string' && a.exerciseId ? a.exerciseId : fallbackExerciseId,
    timestamp: a.timestamp,
    mode,
    passed: Boolean(a.passed),
    stepsPassed,
    stepsTotal,
    coveragePercent,
  };
}

function normalizeHistoryMap(raw: unknown): Record<string, ExerciseHistorySummary> {
  if (!raw || typeof raw !== 'object') return {};
  const result: Record<string, ExerciseHistorySummary> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!v || typeof v !== 'object') continue;
    const h = v as Partial<ExerciseHistorySummary>;
    const recent = Array.isArray(h.recent)
      ? h.recent
          .map((item) => normalizeAttempt(item, k))
          .filter((item): item is PracticeAttempt => item !== null)
          .slice(0, MAX_RECENT_ATTEMPTS)
      : [];
    const attempts = Number.isFinite(h.attempts) ? Math.max(recent.length, Math.round(Number(h.attempts))) : recent.length;
    const passedCount = Number.isFinite(h.passedCount)
      ? Math.max(0, Math.min(attempts, Math.round(Number(h.passedCount))))
      : recent.filter((x) => x.passed).length;
    const bestStepsTotal = Number.isFinite(h.bestStepsTotal) ? Math.max(0, Math.round(Number(h.bestStepsTotal))) : 0;
    const bestStepsPassed = Number.isFinite(h.bestStepsPassed) ? Math.max(0, Math.round(Number(h.bestStepsPassed))) : 0;
    const bestCoveragePercent =
      typeof h.bestCoveragePercent === 'number' && Number.isFinite(h.bestCoveragePercent)
        ? Math.max(0, Math.min(100, Math.round(h.bestCoveragePercent)))
        : null;
    result[k] = {
      exerciseId: typeof h.exerciseId === 'string' && h.exerciseId ? h.exerciseId : k,
      attempts,
      passedCount,
      everPassed: Boolean(h.everPassed) || passedCount > 0,
      bestStepsPassed,
      bestStepsTotal,
      bestCoveragePercent,
      lastAttemptAt: typeof h.lastAttemptAt === 'string' ? h.lastAttemptAt : recent[0]?.timestamp || '',
      lastPassed: Boolean(h.lastPassed),
      lastMode: h.lastMode === 'ST' ? 'ST' : 'LD',
      recent,
    };
  }
  return result;
}

export function appendAttemptToHistory(
  current: Record<string, ExerciseHistorySummary>,
  input: Omit<PracticeAttempt, 'id'> & { id?: string }
): Record<string, ExerciseHistorySummary> {
  const attempt: PracticeAttempt = {
    id: input.id || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    exerciseId: input.exerciseId,
    timestamp: input.timestamp,
    mode: input.mode,
    passed: input.passed,
    stepsPassed: Math.max(0, Math.round(input.stepsPassed)),
    stepsTotal: Math.max(0, Math.round(input.stepsTotal)),
    coveragePercent:
      typeof input.coveragePercent === 'number' && Number.isFinite(input.coveragePercent)
        ? Math.max(0, Math.min(100, Math.round(input.coveragePercent)))
        : null,
  };

  const prev = current[attempt.exerciseId];
  let bestStepsPassed = attempt.stepsPassed;
  let bestStepsTotal = attempt.stepsTotal;
  if (prev) {
    const prevRatio = prev.bestStepsTotal > 0 ? prev.bestStepsPassed / prev.bestStepsTotal : -1;
    const nextRatio = attempt.stepsTotal > 0 ? attempt.stepsPassed / attempt.stepsTotal : attempt.passed ? 1 : 0;
    const isBetterSteps =
      nextRatio > prevRatio ||
      (nextRatio === prevRatio &&
        attempt.stepsPassed >= prev.bestStepsPassed &&
        attempt.stepsTotal >= prev.bestStepsTotal);
    if (!isBetterSteps) {
      bestStepsPassed = prev.bestStepsPassed;
      bestStepsTotal = prev.bestStepsTotal;
    }
  }

  const prevCov = prev ? prev.bestCoveragePercent : null;
  const bestCoveragePercent =
    attempt.coveragePercent === null
      ? prevCov
      : prevCov === null
      ? attempt.coveragePercent
      : Math.max(prevCov, attempt.coveragePercent);

  const summary: ExerciseHistorySummary = {
    exerciseId: attempt.exerciseId,
    attempts: (prev?.attempts || 0) + 1,
    passedCount: (prev?.passedCount || 0) + (attempt.passed ? 1 : 0),
    everPassed: Boolean(prev?.everPassed) || attempt.passed,
    bestStepsPassed,
    bestStepsTotal,
    bestCoveragePercent,
    lastAttemptAt: attempt.timestamp,
    lastPassed: attempt.passed,
    lastMode: attempt.mode,
    recent: [attempt, ...(prev?.recent || [])].slice(0, MAX_RECENT_ATTEMPTS),
  };

  return {
    ...current,
    [attempt.exerciseId]: summary,
  };
}

function normalizeRoster(raw: unknown): RosterStudent[] {
  if (!Array.isArray(raw)) return [];
  const items: RosterStudent[] = [];
  for (const row of raw) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Partial<RosterStudent>;
    const studentId = typeof r.studentId === 'string' ? r.studentId.trim().slice(0, 32) : '';
    const name = typeof r.name === 'string' ? r.name.trim().slice(0, 32) : '';
    if (!studentId && !name) continue;
    items.push({
      studentId,
      name,
      group: typeof r.group === 'string' ? r.group.trim().slice(0, 40) : undefined,
      note: typeof r.note === 'string' ? r.note.trim().slice(0, 120) : undefined,
    });
  }
  return items;
}

function normalizeTeacherSubmissions(raw: unknown): ImportedStudentRecord[] {
  if (!Array.isArray(raw)) return [];
  const out: ImportedStudentRecord[] = [];
  for (const row of raw) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Partial<ImportedStudentRecord>;
    const studentKey = typeof r.studentKey === 'string' ? r.studentKey.trim() : '';
    if (!studentKey) continue;
    const rawEx = r.exercises && typeof r.exercises === 'object' ? r.exercises : {};
    const exercises: ImportedStudentRecord['exercises'] = {};
    for (const [eid, subRaw] of Object.entries(rawEx)) {
      if (!subRaw || typeof subRaw !== 'object') continue;
      const s = subRaw as Partial<ImportedStudentRecord['exercises'][string]>;
      const exerciseId = typeof s.exerciseId === 'string' && s.exerciseId ? s.exerciseId : eid;
      exercises[eid] = {
        exerciseId,
        passed: Boolean(s.passed),
        attempts: typeof s.attempts === 'number' && Number.isFinite(s.attempts) ? Math.max(0, Math.round(s.attempts)) : 0,
        passedCount: typeof s.passedCount === 'number' && Number.isFinite(s.passedCount) ? Math.max(0, Math.round(s.passedCount)) : 0,
        bestStepsPassed: typeof s.bestStepsPassed === 'number' && Number.isFinite(s.bestStepsPassed) ? Math.max(0, Math.round(s.bestStepsPassed)) : 0,
        bestStepsTotal: typeof s.bestStepsTotal === 'number' && Number.isFinite(s.bestStepsTotal) ? Math.max(0, Math.round(s.bestStepsTotal)) : 0,
        bestCoveragePercent:
          typeof s.bestCoveragePercent === 'number' && Number.isFinite(s.bestCoveragePercent)
            ? Math.max(0, Math.min(100, Math.round(s.bestCoveragePercent)))
            : null,
        authorMode: s.authorMode === 'ST' ? 'ST' : 'LD',
        stCode: typeof s.stCode === 'string' ? s.stCode : '',
        ldIr: s.ldIr && typeof s.ldIr === 'object' ? s.ldIr : null,
        guidedPassed: s.guidedPassed && typeof s.guidedPassed === 'object' ? s.guidedPassed : {},
        submittedAt: typeof s.submittedAt === 'string' ? s.submittedAt : '',
        sourceFile: typeof s.sourceFile === 'string' ? s.sourceFile : '',
      };
    }
    out.push({
      studentKey,
      studentId: typeof r.studentId === 'string' ? r.studentId.trim().slice(0, 32) : '',
      name: typeof r.name === 'string' ? r.name.trim().slice(0, 32) : '',
      className: typeof r.className === 'string' ? r.className.trim().slice(0, 40) : '',
      sourceFiles: Array.isArray(r.sourceFiles)
        ? r.sourceFiles.filter((f): f is string => typeof f === 'string')
        : [],
      lastSubmittedAt: typeof r.lastSubmittedAt === 'string' ? r.lastSubmittedAt : '',
      exercises,
    });
  }
  return out;
}

function getBrowserStorage(): KeyValueStore | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

export class LocalStorageAdapter implements StorageAdapter {
  readonly kind = 'local' as const;
  private readonly store: KeyValueStore | null;

  constructor(store?: KeyValueStore | null) {
    this.store = store === undefined ? getBrowserStorage() : store;
  }

  private readJson(key: string): unknown | null {
    if (!this.store) return null;
    try {
      const raw = this.store.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  private writeJson(key: string, value: unknown): boolean {
    if (!this.store) return false;
    try {
      this.store.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  }

  loadProfile(): StudentProfile {
    const parsed = this.readJson(STORAGE_KEYS.profile);
    if (!parsed || typeof parsed !== 'object') return EMPTY_STUDENT_PROFILE;
    const p = parsed as Partial<StudentProfile>;
    return {
      studentId: typeof p.studentId === 'string' ? p.studentId : '',
      name: typeof p.name === 'string' ? p.name : '',
      className: typeof p.className === 'string' ? p.className : '',
      updatedAt: typeof p.updatedAt === 'string' ? p.updatedAt : '',
    };
  }

  saveProfile(profile: StudentProfile): boolean {
    const clean: StudentProfile = {
      studentId: profile.studentId.trim().slice(0, 32),
      name: profile.name.trim().slice(0, 32),
      className: profile.className.trim().slice(0, 40),
      updatedAt: new Date().toISOString(),
    };
    return this.writeJson(STORAGE_KEYS.profile, clean);
  }

  clearProfile(): void {
    try {
      this.store?.removeItem(STORAGE_KEYS.profile);
    } catch {}
  }

  loadDrafts(): Record<string, ExerciseDraft> {
    const parsed = this.readJson(STORAGE_KEYS.drafts);
    if (!parsed || typeof parsed !== 'object') return {};
    const valid: Record<string, ExerciseDraft> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (!v || typeof v !== 'object') continue;
      const d = v as Partial<ExerciseDraft>;
      if ((d.authorMode === 'LD' || d.authorMode === 'ST') && d.ldIr && typeof d.stCode === 'string') {
        valid[k] = {
          exerciseId: typeof d.exerciseId === 'string' ? d.exerciseId : k,
          authorMode: d.authorMode,
          ldIr: d.ldIr,
          stCode: d.stCode,
          stepPassed: d.stepPassed && typeof d.stepPassed === 'object' ? d.stepPassed : {},
          updatedAt: typeof d.updatedAt === 'string' ? d.updatedAt : '',
        };
      }
    }
    return valid;
  }

  saveDraft(draft: ExerciseDraft): boolean {
    const all = this.loadDrafts();
    all[draft.exerciseId] = draft;
    return this.writeJson(STORAGE_KEYS.drafts, all);
  }

  removeDraft(exerciseId: string): void {
    const all = this.loadDrafts();
    if (!(exerciseId in all)) return;
    delete all[exerciseId];
    this.writeJson(STORAGE_KEYS.drafts, all);
  }

  loadHistory(): Record<string, ExerciseHistorySummary> {
    return normalizeHistoryMap(this.readJson(STORAGE_KEYS.history));
  }

  saveHistory(history: Record<string, ExerciseHistorySummary>): boolean {
    return this.writeJson(STORAGE_KEYS.history, history);
  }

  recordAttempt(attempt: Omit<PracticeAttempt, 'id'> & { id?: string }): Record<string, ExerciseHistorySummary> {
    const next = appendAttemptToHistory(this.loadHistory(), attempt);
    this.saveHistory(next);
    return next;
  }

  clearHistory(exerciseId?: string): Record<string, ExerciseHistorySummary> {
    if (!exerciseId) {
      try {
        this.store?.removeItem(STORAGE_KEYS.history);
      } catch {}
      return {};
    }
    const all = this.loadHistory();
    if (exerciseId in all) {
      delete all[exerciseId];
      this.saveHistory(all);
    }
    return all;
  }

  loadUnlocked(): Record<string, boolean> {
    const parsed = this.readJson(STORAGE_KEYS.unlocked);
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (v) out[k] = true;
    }
    return out;
  }

  saveUnlocked(unlocked: Record<string, boolean>): boolean {
    return this.writeJson(STORAGE_KEYS.unlocked, unlocked);
  }

  loadAdminConfig(): TeacherConfig | null {
    return normalizeTeacherConfig(this.readJson(STORAGE_KEYS.adminConfig));
  }

  saveAdminConfig(cfg: TeacherConfig): boolean {
    return this.writeJson(STORAGE_KEYS.adminConfig, cfg);
  }

  loadTeacherPresets(): TeacherPreset[] {
    const raw = this.readJson(STORAGE_KEYS.teacherPresets);
    if (!Array.isArray(raw)) return [];
    const out: TeacherPreset[] = [];
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const p = item as Partial<TeacherPreset>;
      const name = typeof p.name === 'string' ? p.name.trim().slice(0, 60) : '';
      const normCfg = normalizeTeacherConfig(p.config, '');
      if (!name || !normCfg) continue;
      const { pin: _omitPin, ...safeCfg } = normCfg;
      out.push({
        id: typeof p.id === 'string' && p.id ? p.id : `preset-${out.length + 1}`,
        name,
        updatedAt: typeof p.updatedAt === 'string' ? p.updatedAt : '',
        config: safeCfg,
      });
    }
    return out;
  }

  saveTeacherPresets(presets: TeacherPreset[]): boolean {
    const clean = presets
      .filter((p) => p && typeof p.name === 'string' && p.name.trim())
      .map((p) => {
        const norm = normalizeTeacherConfig(p.config, '') || DEFAULT_TEACHER_CONFIG_VALUE;
        const { pin: _omitPin, ...safeCfg } = norm;
        return {
          id: p.id || `preset-${Date.now().toString(36)}`,
          name: p.name.trim().slice(0, 60),
          updatedAt: p.updatedAt || new Date().toISOString(),
          config: safeCfg,
        };
      });
    return this.writeJson(STORAGE_KEYS.teacherPresets, clean);
  }

  loadRoster(): RosterStudent[] {
    return normalizeRoster(this.readJson(STORAGE_KEYS.roster));
  }

  saveRoster(roster: RosterStudent[]): boolean {
    return this.writeJson(STORAGE_KEYS.roster, normalizeRoster(roster));
  }

  loadTeacherSubmissions(): ImportedStudentRecord[] {
    return normalizeTeacherSubmissions(this.readJson(STORAGE_KEYS.teacherSubmissions));
  }

  saveTeacherSubmissions(records: ImportedStudentRecord[]): boolean {
    return this.writeJson(STORAGE_KEYS.teacherSubmissions, normalizeTeacherSubmissions(records));
  }

  clearTeacherSubmissions(): void {
    try {
      this.store?.removeItem(STORAGE_KEYS.teacherSubmissions);
    } catch {}
  }

  loadTheme(): 'light' | 'dark' | null {
    if (!this.store) return null;
    try {
      const saved = this.store.getItem(STORAGE_KEYS.theme);
      return saved === 'light' || saved === 'dark' ? saved : null;
    } catch {
      return null;
    }
  }

  saveTheme(theme: 'light' | 'dark'): void {
    try {
      this.store?.setItem(STORAGE_KEYS.theme, theme);
    } catch {}
  }

  exportSnapshot(): LocalDataSnapshot {
    return {
      profile: this.loadProfile(),
      drafts: this.loadDrafts(),
      history: this.loadHistory(),
      unlocked: this.loadUnlocked(),
      adminConfig: this.loadAdminConfig(),
      teacherPresets: this.loadTeacherPresets(),
      roster: this.loadRoster(),
      teacherSubmissions: this.loadTeacherSubmissions(),
    };
  }
}

/**
 * Placeholder implementation demonstrating how a future backend API (e.g., Firebase / FastAPI)
 * plugs into the same contract without rewriting React components.
 */
export class RemoteApiAdapter implements RemoteStorageSyncAdapter {
  readonly endpoint: string;

  constructor(endpoint: string) {
    this.endpoint = endpoint.replace(/\/+$/, '');
  }

  async pullSnapshot(_token?: string): Promise<Partial<LocalDataSnapshot>> {
    throw new Error(tr('尚未接入雲端後端：目前為 GitHub Pages 純靜態 Local-First 模式。'));
  }

  async pushSnapshot(_snapshot: LocalDataSnapshot, _token?: string): Promise<{ ok: boolean; syncedAt: string }> {
    throw new Error(tr('尚未接入雲端後端：目前為 GitHub Pages 純靜態 Local-First 模式。'));
  }
}

export const storageAdapter = new LocalStorageAdapter();

export function isExercisePassed(
  exerciseId: string,
  unlockedMap: Record<string, boolean>,
  historyMap: Record<string, ExerciseHistorySummary>
): boolean {
  return Boolean(unlockedMap[exerciseId] || historyMap[exerciseId]?.everPassed);
}

export function formatShortDateTime(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${mm}/${dd} ${hh}:${min}`;
}
