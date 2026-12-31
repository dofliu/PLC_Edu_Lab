import type {
  ExerciseCatalogItem,
  ExerciseDraft,
  ExerciseHistorySummary,
  TeacherConfig,
} from '../types/plc';
import { isExercisePassed } from './storageAdapter';
import { tr } from '../i18n';

export type TierKey = ExerciseCatalogItem['tier'];

export const TIERS: { key: TierKey; name: string; note: string }[] = [
  { key: 'element', name: tr('元件練習'), note: tr('一題只練一個元件：接點、線圈、計時器、計數器') },
  { key: 'warmup', name: tr('入門暖身'), note: tr('串並聯、自保持、延時與閃爍') },
  { key: 'basic', name: tr('基礎核心'), note: tr('自保持、互鎖、邊緣觸發') },
  { key: 'debug', name: tr('除錯練習'), note: tr('程式寫好了但是有一個錯，看機台的反應把它找出來') },
  { key: 'intermediate', name: tr('進階控制'), note: tr('狀態機、類比訊號、回差、警報') },
  { key: 'advanced', name: tr('實戰挑戰'), note: tr('佇列、輪替、PI 與順序控制') },
];

export interface ProgressSource {
  drafts: Record<string, Pick<ExerciseDraft, 'updatedAt'>>;
  history: Record<string, ExerciseHistorySummary>;
  unlocked: Record<string, boolean>;
}

export type ExerciseStatus = 'passed' | 'doing' | 'todo';

/** 老師目前開放給學生的題目 */
export function openExercises(catalog: ExerciseCatalogItem[], cfg: TeacherConfig): ExerciseCatalogItem[] {
  const disabled = new Set(cfg.disabledIds || []);
  return catalog.filter((x) => cfg.enabledTiers[x.tier] && !disabled.has(x.exercise_id));
}

export function exerciseStatus(id: string, src: ProgressSource): ExerciseStatus {
  if (isExercisePassed(id, src.unlocked, src.history)) return 'passed';
  if (src.drafts[id] || (src.history[id]?.attempts ?? 0) > 0) return 'doing';
  return 'todo';
}

/**
 * 首頁「繼續」要帶學生去哪一題：
 * 最近動過且還沒通過的 → 第一題還沒通過的 → 全部通過時回到最後一題。
 */
export function pickResume(
  open: ExerciseCatalogItem[],
  src: ProgressSource
): { item: ExerciseCatalogItem; status: ExerciseStatus } | null {
  if (open.length === 0) return null;
  const touchedAt = (id: string) =>
    [src.drafts[id]?.updatedAt, src.history[id]?.lastAttemptAt].filter(Boolean).sort().pop() || '';
  const pending = open.filter((x) => exerciseStatus(x.exercise_id, src) !== 'passed');
  const recent = pending
    .filter((x) => touchedAt(x.exercise_id))
    .sort((a, b) => touchedAt(b.exercise_id).localeCompare(touchedAt(a.exercise_id)))[0];
  const item = recent || pending[0] || open[open.length - 1];
  return { item, status: exerciseStatus(item.exercise_id, src) };
}

/** 目前這題之後，下一題還沒通過的題目（到底就從頭找） */
export function nextExercise(
  open: ExerciseCatalogItem[],
  currentId: string,
  src: ProgressSource
): ExerciseCatalogItem | null {
  const at = open.findIndex((x) => x.exercise_id === currentId);
  const ordered = [...open.slice(at + 1), ...open.slice(0, Math.max(at, 0))];
  return ordered.find((x) => exerciseStatus(x.exercise_id, src) !== 'passed') || null;
}

/** 按鈕上用的短標題：去掉括號與「+」後面的補充 */
export function shortTitle(title: string): string {
  return title.split(/\s*[（(+]/)[0].trim() || title;
}
