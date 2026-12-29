/** 用一份精簡的定義產生題目專屬的機台：畫面、物理與狀態文字 */
import type { Iso } from './engine';
import { isOn, num, substeps, type Machine, type SensorValues, type StageStatus, type Vars } from './machine';

export interface Rig {
  view: { bg: string; leader: string; aria: string; draw(s: object): Iso };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  machine: Machine<any>;
}

/** 這次掃描的輸入與輸出 */
export interface Io {
  on(name: string): boolean;
  num(name: string): number;
  /** 感測器由機台送出；false 表示學生正在手動切換 */
  auto: boolean;
}

export interface Common {
  t: number;
  v: Vars;
  auto: boolean;
  /** 剛發生的錯誤，停留幾秒讓學生看得到 */
  bad: string;
  badT: number;
}

/** 記下一個「不該發生卻發生了」的瞬間 */
export function blame(s: Common, text: string) {
  s.bad = text;
  s.badT = 3;
}

export type Verdict = [StageStatus['tone'], string];

interface Definition<S> {
  bg: string;
  leader?: string;
  aria: string;
  sensors?: string[];
  smooth?: string[];
  presets?: Machine<S>['presets'];
  pace?: Machine<S>['pace'];
  /** 物理計算每一小段的最大秒數 */
  maxStep?: number;
  init(): S;
  sense?(s: S & Common): SensorValues;
  /** 每次掃描一次，用來判斷訊號剛變化；dt 是這次掃描的秒數 */
  scan?(s: S & Common, io: Io, dt: number): void;
  /** 依時間推進，手動模式（io.auto 為 false）要改成照感測器說的位置擺 */
  move?(s: S & Common, h: number, io: Io): void;
  reload?(s: S & Common): void;
  status(s: S & Common, io: Io): Verdict;
  draw(s: S & Common, io: Io): Iso;
}

const reader = (v: Vars, auto: boolean): Io => ({ on: (n) => isOn(v, n), num: (n) => num(v, n), auto });

export function defineRig<S extends object>(def: Definition<S>): Rig {
  type State = S & Common;
  const machine: Machine<State> = {
    sensors: def.sensors ?? [],
    smooth: new Set(['t', ...(def.smooth ?? [])]),
    presets: def.presets,
    pace: def.pace,
    init: () => ({ ...def.init(), t: 0, v: {}, auto: true, bad: '', badT: 0 }) as State,
    sense: (s) => def.sense?.(s) ?? {},
    advance(s, dt, vars, auto) {
      const io = reader(vars, auto);
      s.v = vars;
      s.auto = auto;
      s.badT = Math.max(0, s.badT - dt);
      def.scan?.(s, io, dt);
      substeps(
        dt,
        (h) => {
          s.t += h;
          def.move?.(s, h, io);
        },
        def.maxStep
      );
    },
    reload(s) {
      s.badT = 0;
      // 新程式的上升緣記憶是空的，這裡也跟著重新開始
      if ('e' in s) (s as { e: object }).e = {};
      def.reload?.(s);
    },
    status(s, vars) {
      if (s.badT > 0) return { tone: 'warn', text: s.bad };
      const [tone, text] = def.status(s, reader(vars, s.auto));
      return { tone, text };
    },
  };
  return {
    machine,
    view: {
      bg: def.bg,
      leader: def.leader ?? '#FFFFFF',
      aria: def.aria,
      draw: (s) => def.draw(s as State, reader((s as State).v, (s as State).auto)),
    },
  };
}

/** 訊號剛從 FALSE 變 TRUE。edges 是狀態裡記錄上一次值的物件 */
export function rising(edges: Record<string, boolean>, name: string, now: boolean): boolean {
  const before = edges[name] === true;
  edges[name] = now;
  return now && !before;
}

/** 讓數值以固定速率靠近目標 */
export const toward = (v: number, target: number, step: number) =>
  v < target ? Math.min(target, v + step) : Math.max(target, v - step);

/** 取正餘數，用在會循環的位置 */
export const wrap = (v: number, n: number) => ((v % n) + n) % n;
