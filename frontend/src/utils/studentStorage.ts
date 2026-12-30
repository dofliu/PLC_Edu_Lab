import type { ExerciseDraft, StudentProfile } from '../types/plc';
import {
  EMPTY_STUDENT_PROFILE,
  STORAGE_KEYS,
  storageAdapter,
} from './storageAdapter';
import { tr } from '../i18n';

export const STUDENT_PROFILE_KEY = STORAGE_KEYS.profile;
export const EXERCISE_DRAFTS_KEY = STORAGE_KEYS.drafts;
export { EMPTY_STUDENT_PROFILE };

export function hasStudentIdentity(profile: StudentProfile): boolean {
  return Boolean(profile.studentId.trim() || profile.name.trim() || profile.className.trim());
}

export function formatStudentLabel(profile: StudentProfile): string {
  const name = profile.name.trim();
  const id = profile.studentId.trim();
  if (name && id) return `${id} ${name}`;
  return name || id || profile.className.trim() || tr('學生身分');
}

export function loadStudentProfile(): StudentProfile {
  return storageAdapter.loadProfile();
}

export function saveStudentProfile(profile: StudentProfile): boolean {
  return storageAdapter.saveProfile(profile);
}

export function clearStudentProfile(): void {
  storageAdapter.clearProfile();
}

export function loadAllDrafts(): Record<string, ExerciseDraft> {
  return storageAdapter.loadDrafts();
}

export function saveDraft(draft: ExerciseDraft): boolean {
  return storageAdapter.saveDraft(draft);
}

export function removeDraft(exerciseId: string): void {
  storageAdapter.removeDraft(exerciseId);
}

export function formatShortTime(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}
