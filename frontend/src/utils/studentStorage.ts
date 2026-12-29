import type { ExerciseDraft, StudentProfile } from '../types/plc';

export const STUDENT_PROFILE_KEY = 'plcedu.profile.v1';
export const EXERCISE_DRAFTS_KEY = 'plcedu.drafts.v1';

export const EMPTY_STUDENT_PROFILE: StudentProfile = {
  studentId: '',
  name: '',
  className: '',
  updatedAt: '',
};

export function hasStudentIdentity(profile: StudentProfile): boolean {
  return Boolean(profile.studentId.trim() || profile.name.trim() || profile.className.trim());
}

export function formatStudentLabel(profile: StudentProfile): string {
  const name = profile.name.trim();
  const id = profile.studentId.trim();
  if (name && id) return `${id} ${name}`;
  return name || id || profile.className.trim() || '學生身分';
}

export function loadStudentProfile(): StudentProfile {
  try {
    const raw = localStorage.getItem(STUDENT_PROFILE_KEY);
    if (!raw) return EMPTY_STUDENT_PROFILE;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return EMPTY_STUDENT_PROFILE;
    return {
      studentId: typeof parsed.studentId === 'string' ? parsed.studentId : '',
      name: typeof parsed.name === 'string' ? parsed.name : '',
      className: typeof parsed.className === 'string' ? parsed.className : '',
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
    };
  } catch {
    return EMPTY_STUDENT_PROFILE;
  }
}

export function saveStudentProfile(profile: StudentProfile): boolean {
  try {
    const clean: StudentProfile = {
      studentId: profile.studentId.trim().slice(0, 32),
      name: profile.name.trim().slice(0, 32),
      className: profile.className.trim().slice(0, 40),
      updatedAt: new Date().toISOString(),
    };
    localStorage.setItem(STUDENT_PROFILE_KEY, JSON.stringify(clean));
    return true;
  } catch {
    return false;
  }
}

export function clearStudentProfile(): void {
  try {
    localStorage.removeItem(STUDENT_PROFILE_KEY);
  } catch {}
}

export function loadAllDrafts(): Record<string, ExerciseDraft> {
  try {
    const raw = localStorage.getItem(EXERCISE_DRAFTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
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
  } catch {
    return {};
  }
}

export function saveDraft(draft: ExerciseDraft): boolean {
  try {
    const all = loadAllDrafts();
    all[draft.exerciseId] = draft;
    localStorage.setItem(EXERCISE_DRAFTS_KEY, JSON.stringify(all));
    return true;
  } catch {
    return false;
  }
}

export function removeDraft(exerciseId: string): void {
  try {
    const all = loadAllDrafts();
    if (!(exerciseId in all)) return;
    delete all[exerciseId];
    localStorage.setItem(EXERCISE_DRAFTS_KEY, JSON.stringify(all));
  } catch {}
}

export function formatShortTime(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}
