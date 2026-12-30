/**
 * 會跟 PLC 對話的機台：每次掃描讀走感測器（sense），掃描後依程式輸出前進一格（advance）。
 * 機台的時間就是 PLC 的時間，所以暫停、單步與重置都會連機台一起生效。
 */
import type { SimFbState } from '../types/plc';

export type Vars = Record<string, unknown>;
export type SensorValues = Record<string, boolean | number>;

export interface StageStatus {
  text: string;
  /** warn 只用在「不該發生卻發生了」；還沒寫好的動作用 off */
  tone: 'on' | 'off' | 'warn';
}

/** 程式宣告的一個點位 */
export interface Point {
  /** 執行環境裡的名稱，一律小寫 */
  id: string;
  /** 學生寫的名稱 */
  name: string;
  type: string;
  section: string;
  comment: string;
}

export interface Machine<S> {
  /** 由機台送出的輸入點位 */
  sensors: readonly string[];
  /** 兩次掃描之間要補成平滑動作的欄位；其他欄位直接換成新值 */
  smooth: ReadonlySet<string>;
  /** 操作者輸入的初始值，例如設定溫度；沒有給就是 0 或 FALSE */
  presets?: Record<string, number | boolean>;
  /** 時間要快轉的題目：隔多少毫秒更新一次、每次更新跑幾次掃描 */
  pace?: { tickMs: number; cycles(s: S): number };
  init(): S;
  sense(s: S): SensorValues;
  /** auto 為 false 時，感測器由學生手動切換，機台改成移到感測器所說的位置 */
  advance(s: S, dt: number, vars: Vars, auto: boolean, fbs?: Record<string, SimFbState>): void;
  /** 設備由程式的點位決定的機台：每次換程式都照新的點位重新擺 */
  wire?(s: S, points: readonly Point[]): void;
  /** 換上新程式：PLC 的記憶清空了，機台上會因此對不起來的東西也要清掉 */
  reload?(s: S): void;
  status(s: S, vars: Vars): StageStatus;
  /** 減少動態時，這串文字變了才換畫面；沒有給就看狀態裡的布林值 */
  signature?(s: S): string;
}

/** 兩次掃描的機台狀態；at 與 span 是畫面要用多久從 prev 走到 next（毫秒） */
export interface MachineFrame {
  /** 這格畫面屬於哪座機台；換題的瞬間不能拿舊機台的狀態去畫新場景 */
  machine: object;
  prev: object;
  next: object;
  at: number;
  span: number;
}

export const isOn = (vars: Vars, name: string) => vars[name] === true;
export const num = (vars: Vars, name: string) => (typeof vars[name] === 'number' ? (vars[name] as number) : 0);

/** 把長的時間切成小段計算，掃描週期不同時機台行為也一致 */
export function substeps(dt: number, run: (h: number) => void, max = 0.025) {
  const n = Math.max(1, Math.ceil(dt / max - 1e-6));
  for (let i = 0; i < n; i++) run(dt / n);
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

/** 兩個狀態之間的中間畫面。陣列裡的物件用 id 配對，新出現的直接用新值 */
export function blend<T extends object>(prev: T, next: T, u: number, smooth: ReadonlySet<string>): T {
  if (u >= 1) return next;
  const out: Obj = {};
  for (const [key, b] of Object.entries(next)) {
    const a = (prev as Obj)[key];
    if (typeof b === 'number' && typeof a === 'number' && smooth.has(key)) out[key] = a + (b - a) * u;
    else if (Array.isArray(b) && Array.isArray(a) && b.some(isObj)) {
      const before = new Map(a.filter(isObj).map((v) => [v.id, v]));
      out[key] = b.map((v) => {
        const p = isObj(v) ? before.get(v.id) : undefined;
        return p ? blend(p, v as Obj, u, smooth) : v;
      });
    } else out[key] = b;
  }
  return out as T;
}
