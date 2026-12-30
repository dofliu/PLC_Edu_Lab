/**
 * 過關動畫的導演：照劇本操作機台，等機台真的走到那一步才往下。
 * 劇本只負責按按鈕與旁白，機台怎麼動完全由學生的程式決定。
 */
import type { SimState } from '../types/plc';
import { isEnglish, sourceOf } from '../i18n';

export type Operation = Record<string, number | boolean>;

export interface ShowStep {
  /** 旁白；點位名稱用反引號包起來 */
  say: string;
  /** 按一下就放開的按鈕 */
  press?: string | string[];
  /** 切換開關或改設定值，會一直維持到下次再改 */
  set?: Operation;
  /** 機台狀態文字包含這段，才算走到這一步 */
  until?: string;
  /** 做到之後再停留幾秒；沒有 until 時就是這一步的長度 */
  hold?: number;
  /** 快轉倍率；有 until 時只快轉到那個狀態出現為止。小於 1 是慢動作，整步都慢 */
  rate?: number;
  /** 最多等幾秒。學生的程式可能和參考解不同，等不到也要往下走 */
  max?: number;
}

/** 旁白先出現，隔一下才動手，觀眾才知道要看哪裡 */
const LEAD = 0.7;
const PRESS = 0.4;
const PATIENCE = 60;
// 讀一句旁白要多久：中文一個字約 0.09 秒；英文字母多，一個字母算 0.05 秒
const [ZH_CHAR, EN_CHAR] = [0.09, 0.05];
const readingTime = (say: string, perChar: number) => Math.max(2.2, 0.9 + say.replace(/`/g, '').length * perChar);

export type Director = ReturnType<typeof direct>;

export function direct(steps: readonly ShowStep[]) {
  let index = 0;
  /** 這一步過了多久：機台的時間，以及觀眾感覺到的時間 */
  let t = 0;
  let felt = 0;
  let actedAt = -1;
  let pressed: string[] = [];
  let reachedAt = -1;
  const missed: number[] = [];
  const paceOf = (step?: ShowStep) => (step?.until && reachedAt >= 0 && (step.rate ?? 1) > 1 ? 1 : step?.rate ?? 1);
  // 劇本的節奏照中文旁白排，測試驗證的也是這一份。英文旁白比較長：讀旁白的那幾秒把機台放慢，
  // 機台走的路就和中文版一模一樣，不會因為旁白的長短錯過要等的狀態。
  const reads = steps.map((s) => readingTime(sourceOf(s.say), ZH_CHAR));
  const slows = steps.map((s, i) => (isEnglish() ? Math.min(1, reads[i] / readingTime(s.say, EN_CHAR)) : 1));

  return {
    get index() {
      return Math.min(index, steps.length - 1);
    },
    get step(): ShowStep | undefined {
      return steps[index];
    },
    get done() {
      return index >= steps.length;
    },
    /** 劇本排的播放倍率：快轉或慢動作 */
    get rate() {
      return paceOf(steps[index]);
    },
    /** 機台實際走多快：還在讀英文旁白的時候，比劇本排的再慢一點 */
    get speed() {
      return paceOf(steps[index]) * (index < steps.length && felt < reads[index] ? slows[index] : 1);
    },
    /** 等不到指定狀態的步驟 */
    missed,

    /** 下一次掃描前要做的操作 */
    cue(): Operation | null {
      const step = steps[index];
      if (!step) return null;
      if (actedAt < 0) {
        const idle = !step.press && !step.set;
        if (!idle && felt < LEAD) return null;
        actedAt = t;
        if (idle) return null;
        pressed = step.press ? [step.press].flat() : [];
        return { ...step.set, ...Object.fromEntries(pressed.map((n) => [n, true])) };
      }
      if (pressed.length > 0 && t - actedAt >= PRESS) {
        const back = Object.fromEntries(pressed.map((n) => [n, false]));
        pressed = [];
        return back;
      }
      return null;
    },

    /** 掃描過 dt 秒之後，回報看到的狀態文字 */
    advance(dt: number, texts: readonly string[]) {
      const step = steps[index];
      if (!step) return;
      t += dt;
      felt += dt / paceOf(step);
      if (actedAt < 0) return;
      if (reachedAt < 0 && (!step.until || texts.some((x) => x.includes(step.until!)))) reachedAt = t;
      const late = reachedAt < 0 && t >= (step.max ?? PATIENCE);
      if (late) missed.push(index);
      const settled = reachedAt >= 0 && t - reachedAt >= (step.hold ?? 0.5) && felt >= reads[index];
      if (pressed.length > 0 || !(late || settled)) return;
      index += 1;
      t = felt = 0;
      actedAt = reachedAt = -1;
    },
  };
}

export interface TraceRow {
  name: string;
  type: string;
  kind: 'input' | 'output';
  /** 數值改變的時間與新值 */
  marks: [number, number][];
}

/** 整輪的訊號紀錄，用來畫時序圖。只記變化，跑再久也不會越畫越慢 */
export class Trace {
  t = 0;
  scans = 0;
  /** 每一步開始的時間 */
  readonly cuts: number[] = [0];
  readonly rows: TraceRow[];

  constructor(signals: { name: string; type: string; section: string }[]) {
    const pick = (kind: TraceRow['kind']) =>
      signals.filter((v) => v.section === kind).map((v): TraceRow => ({ name: v.name, type: v.type, kind, marks: [] }));
    this.rows = [...pick('output'), ...pick('input')];
  }

  record(state: SimState, dt: number, scans: number) {
    for (const row of this.rows) {
      const raw = state.vars[row.name];
      const v = typeof raw === 'boolean' ? Number(raw) : typeof raw === 'number' ? raw : NaN;
      if (Number.isNaN(v)) continue;
      const last = row.marks[row.marks.length - 1];
      if (!last || last[1] !== v) row.marks.push([this.t, v]);
    }
    this.t += dt;
    this.scans += scans;
  }

  cut() {
    this.cuts.push(this.t);
  }

  /** 每個輸出從 FALSE 變 TRUE 的次數，全部加起來 */
  get actions() {
    return this.rows
      .filter((r) => r.kind === 'output' && r.type === 'BOOL')
      .reduce((sum, r) => sum + r.marks.filter(([, v], i) => v === 1 && i > 0).length, 0);
  }
}
