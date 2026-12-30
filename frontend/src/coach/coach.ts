import type { Diagnostic, ExercisePack, LdIr, LogicNode, OutputNode, PlcVariable, TestRunResult } from '../types/plc';
import { readCheck, showValue, type CheckView } from '../utils/testText';
import { COACH_HINTS, type HintPair } from './hints';

/** 助教自己跑的一次檢查：先試還沒通過的步驟，都對了才跑完整測試 */
export interface CoachRun {
  program: CoachProgram;
  diagnostics: Diagnostic[];
  /** 卡在第幾步；完整測試為 null */
  step: { no: number; title: string } | null;
  /** 程式已經做對、但還沒按驗證的步驟 */
  ahead: number[];
  /** 階梯圖還不能編譯時為 null */
  result: TestRunResult | null;
}

export interface CoachTarget {
  rungId?: string;
  line?: number;
  label: string;
}

export type CoachReport =
  | { state: 'broken'; key: string; text: string; tip: string; target: CoachTarget | null }
  | { state: 'passed'; key: string; scenes: number; ahead: number[] }
  | {
      state: 'stuck';
      key: string;
      where: string;
      scene: string;
      ahead: number[];
      /** 這個情境剛改變的輸入 */
      changed: [name: string, value: string][];
      /** 這個情境跑了多久；只有一次掃描就不寫 */
      waited: string;
      facts: { name: string; expected: string; actual: string; once: boolean }[];
      rule: string;
      /** 三個提示：看哪裡、想觀念、怎麼改 */
      hints: [look: string, concept: string, direction: string];
      target: CoachTarget | null;
    };

export interface CoachProgram {
  mode: 'LD' | 'ST';
  st: string;
  /** 以 ST 作答但還有語法錯誤時，階梯圖是舊的，傳 null */
  ld: LdIr | null;
}

type Value = boolean | number | string;
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const CMP: Record<string, string> = { EQ: '=', NE: '≠', GT: '>', GE: '≥', LT: '<', LE: '≤' };

const seconds = (ms: number) => `${Number((ms / 1000).toFixed(ms < 1000 ? 2 : 1))} 秒`;

export function hintFor(exerciseId: string, name: string): HintPair | null {
  const all = COACH_HINTS[exerciseId];
  if (!all) return null;
  const key = Object.keys(all).find((k) => k.split(' ').some((n) => same(n, name)));
  return all[key ?? '*'] ?? null;
}

// ----- 找出是哪一條迴路、哪一行決定這個輸出 -----

interface Writer {
  rungId: string;
  no: number;
  logic: LogicNode;
  kind: 'NORMAL' | 'NEG' | 'SET' | 'RESET' | 'calc';
}

function writes(out: OutputNode, name: string): Writer['kind'] | null {
  if (out.kind === 'coil') return same(out.var, name) ? out.op : null;
  if (out.kind === 'st_block') return stLines(out.code, name).length ? 'calc' : null;
  if (out.kind === 'box' && same(out.output, name)) return 'calc';
  if (out.kind === 'fb' && out.et_bind && same(out.et_bind, name)) return 'calc';
  for (const inner of out.eno_outputs ?? []) {
    // 接在功能塊後面的線圈由功能塊的 Q 供電，不能用迴路條件推算
    if (writes(inner, name)) return 'calc';
  }
  return null;
}

export function ladderWriters(ld: LdIr, name: string): Writer[] {
  return ld.rungs.flatMap((r, i) =>
    r.outputs.flatMap((o) => {
      const kind = writes(o, name);
      return kind ? [{ rungId: r.id, no: i + 1, logic: r.logic, kind }] : [];
    })
  );
}

/** 指派或以 => 綁定這個變數的行號（從 1 起算），略過宣告區與註解 */
export function stLines(st: string, name: string): number[] {
  const text = st.replace(/\(\*[\s\S]*?\*\)/g, (c) => c.replace(/[^\n]/g, ' ')).replace(/\/\/.*$/gm, '');
  const assign = new RegExp(`(^|[^\\w.])${name}\\s*:=`, 'i');
  const bind = new RegExp(`=>\\s*${name}\\b`, 'i');
  const found: number[] = [];
  let declaring = false;
  text.split('\n').forEach((line, i) => {
    if (/^\s*VAR(_\w+)?\b/i.test(line)) declaring = true;
    if (!declaring && (assign.test(line) || bind.test(line))) found.push(i + 1);
    if (/\bEND_VAR\b/i.test(line)) declaring = false;
  });
  return found;
}

// ----- 用已知的輸入值推算迴路通不通；不知道的就是 null -----

type Known = Map<string, Value>;

function operand(text: string, known: Known): Value | null {
  const v = known.get(text.toLowerCase());
  if (v !== undefined) return v;
  if (/^(true|false)$/i.test(text)) return /^true$/i.test(text);
  const n = Number(text);
  return text.trim() !== '' && !Number.isNaN(n) ? n : null;
}

function flows(node: LogicNode, known: Known): boolean | null {
  switch (node.kind) {
    case 'true':
      return true;
    case 'contact': {
      const v = operand(node.var, known);
      if (typeof v !== 'boolean') return null;
      if (node.op === 'NO') return v;
      if (node.op === 'NC') return !v;
      // 邊緣接點：值不對時一定不通，值對了也只通一次掃描
      return (node.op === 'P' ? v : !v) ? null : false;
    }
    case 'compare': {
      const [l, r] = [operand(node.left, known), operand(node.right, known)];
      if (typeof l !== 'number' || typeof r !== 'number') return null;
      return { EQ: l === r, NE: l !== r, GT: l > r, GE: l >= r, LT: l < r, LE: l <= r }[node.op];
    }
    case 'series':
    case 'parallel': {
      const parts = (node.kind === 'series' ? node.items : node.branches).map((n) => flows(n, known));
      const settle = node.kind === 'parallel';
      if (parts.includes(settle)) return settle;
      return parts.includes(null) ? null : !settle;
    }
  }
}

/** 目前看不出通不通、所以要先去查的條件 */
function suspects(node: LogicNode, known: Known): Leaf[] {
  if (flows(node, known) !== null) return [];
  if (node.kind === 'series') return node.items.flatMap((n) => suspects(n, known));
  if (node.kind === 'parallel') return node.branches.flatMap((n) => suspects(n, known));
  return node.kind === 'true' ? [] : [node];
}

type Leaf = Extract<LogicNode, { kind: 'contact' | 'compare' }>;

/** 擋住電流的接點 */
function blockers(node: LogicNode, known: Known): Leaf[] {
  if (flows(node, known) !== false) return [];
  if (node.kind === 'series') return node.items.flatMap((n) => blockers(n, known));
  if (node.kind === 'parallel') return node.branches.flatMap((n) => blockers(n, known));
  return node.kind === 'true' ? [] : [node];
}

/** 電流走得過去的一條路 */
function livePath(node: LogicNode, known: Known): Leaf[] {
  if (node.kind === 'series') return node.items.flatMap((n) => livePath(n, known));
  if (node.kind === 'parallel') {
    const open = node.branches.find((n) => flows(n, known) === true) ?? node.branches.find((n) => flows(n, known) === null);
    return open ? livePath(open, known) : [];
  }
  return node.kind === 'true' ? [] : [node];
}

const nameLeaf = (n: Leaf) => (n.kind === 'contact' ? `\`${n.var}\`${n.op === 'NC' ? ' 的常閉接點' : ''}` : `\`${n.left} ${CMP[n.op]} ${n.right}\``);

const whyBlocked = (n: Leaf) => {
  if (n.kind === 'compare') return `\`${n.left} ${CMP[n.op]} ${n.right}\` 不成立`;
  if (n.op === 'NC') return `\`${n.var}\` 是 TRUE，常閉接點斷開`;
  if (n.op === 'N') return `\`${n.var}\` 沒有剛斷開`;
  return `\`${n.var}\` 是 FALSE`;
};

/** 變數名稱前後留空格，中文和中文之間不留 */
const tidy = (t: string) => t.replace(/([\u3000-\u9fff]) (?=[\u4e00-\u9fff])/g, '$1');
const unique = (list: string[]) => [...new Set(list)];
const leavesOf = (n: LogicNode): Leaf[] =>
  n.kind === 'series' ? n.items.flatMap(leavesOf) : n.kind === 'parallel' ? n.branches.flatMap(leavesOf) : n.kind === 'true' ? [] : [n];
const isOwn = (n: Leaf, name: string) => n.kind === 'contact' && same(n.var, name);
const allHold = (names: string[]) => `${names.join('、')} ${names.length > 1 ? '都' : ''}成立`;

// ----- 第一個提示：從證據說要看哪裡 -----

interface Clue {
  name: string;
  expected: unknown;
  actual: unknown;
  /** 檢查的是「這段時間裡有沒有出現過」 */
  once: boolean;
  /** 從頭到這個情境都沒有變過的輸入（小寫） */
  idle: Set<string>;
}

/** 不管走哪條路都要經過的接點 */
const mustPass = (n: LogicNode): Leaf[] => (n.kind === 'series' ? n.items.flatMap(mustPass) : n.kind === 'contact' || n.kind === 'compare' ? [n] : []);

const checkOne = '用「單步」重現一次，看它停在什麼值。';

const VERB = { NORMAL: '決定', NEG: '決定', SET: '設定', RESET: '清除', calc: '決定' } as const;

function lookAtLadder(ld: LdIr, clue: Clue, known: Known): { text: string; target: CoachTarget | null } {
  const { name, expected, actual } = clue;
  const all = ladderWriters(ld, name);
  if (all.length === 0) {
    const how = typeof expected === 'number' ? '再加上寫入它的那一條。' : '再加一條，右端接上它的線圈。';
    return { text: `還沒有任何一條迴路寫到 \`${name}\`。先想好它什麼時候要改變，${how}`, target: null };
  }

  const at = (w: Writer): CoachTarget => ({ rungId: w.rungId, label: `第 ${w.no} 條迴路` });
  const coils = all.filter((w) => w.kind === 'NORMAL' || w.kind === 'NEG');
  const last = all[all.length - 1];
  if (coils.length > 1) {
    const final = coils[coils.length - 1];
    return {
      text: `\`${name}\` 的線圈寫了 ${coils.length} 次，在第 ${coils.map((w) => w.no).join('、')} 條。每次掃描只有最後一次算數，前面的結果都會被蓋掉。`,
      target: at(final),
    };
  }

  if (typeof expected === 'number' && typeof actual === 'number') {
    return { text: lookAtNumber(name, expected, actual, `第 ${last.no} 條迴路`), target: at(last) };
  }

  if (clue.once) return { text: onceText(name, expected, `第 ${last.no} 條迴路`), target: at(last) };

  if (typeof expected === 'boolean' && typeof actual === 'boolean' && expected !== actual) {
    const sets = all.filter((w) => w.kind === 'SET');
    const resets = all.filter((w) => w.kind === 'RESET');
    if (sets.length + resets.length > 0) {
      // 栓鎖的狀態可能是好幾個情境以前留下的，只說現在看得到的部分
      const push = expected ? sets : resets;
      const pull = expected ? resets : sets;
      if (push.length === 0) {
        return { text: `\`${name}\` 只有${expected ? '清除，沒有設定' : '設定，沒有清除'}的迴路，所以一直${expected ? '亮不起來' : '停在 TRUE'}。`, target: at(last) };
      }
      const winning = pull.find((w) => flows(w.logic, known) === true);
      if (winning) {
        const path = livePath(winning.logic, known).map(nameLeaf);
        return {
          text: `第 ${winning.no} 條迴路現在正在${VERB[winning.kind]} \`${name}\`，電經過 ${unique(path).join('、')}。想一想，這時候它應該動作嗎？`,
          target: at(winning),
        };
      }
      const stop = blockers(push[0].logic, known);
      return {
        text:
          `${VERB[push[0].kind]} \`${name}\` 的是第 ${push[0].no} 條迴路。` +
          (stop.length ? `現在 ${unique(stop.map(whyBlocked)).join('；')}，所以沒有動作。` : '看它該動作的時候有沒有接通。'),
        target: at(push[0]),
      };
    }

    const w = last;
    if (w.kind !== 'calc') {
      const wantFlow = w.kind === 'NEG' ? !expected : expected;
      const flow = flows(w.logic, known);
      if (wantFlow && flow !== true) {
        // 沒有人動過的輸入擋在必經之路上，那個接點一定選錯了
        const wall = mustPass(w.logic).filter((n) => n.kind === 'contact' && /^N[OC]$/.test(n.op) && clue.idle.has(n.var.toLowerCase()) && flows(n, known) === false);
        if (wall.length) {
          return {
            text: `第 ${w.no} 條迴路的電過不去：${unique(wall.map(whyBlocked)).join('；')}，而且從頭到現在都沒有變過。這裡該用常開接點，還是常閉接點？`,
            target: at(w),
          };
        }
        // 自己的接點斷開是結果，不是原因；有別的線索時不提
        const found = blockers(w.logic, known);
        const stop = found.some((n) => !isOwn(n, name)) ? found.filter((n) => !isOwn(n, name)) : found;
        const unsure = suspects(w.logic, known);
        return {
          text: stop.length
            ? `第 ${w.no} 條迴路的電過不去：${unique(stop.map(whyBlocked)).slice(0, 4).join('；')}。這時候，電還有別的路可以走嗎？`
            : `第 ${w.no} 條迴路的電過不去，問題在 ${unique(unsure.map(nameLeaf)).slice(0, 3).join('、')}。${checkOne}`,
          target: at(w),
        };
      }
      if (!wantFlow && flow !== false) {
        const path = unique(livePath(w.logic, known).map(nameLeaf));
        return {
          text: path.length
            ? `第 ${w.no} 條迴路還有電：電從 ${path.join('、')} 流過去。這條路上，沒有接點會在這時候斷開。`
            : `第 ${w.no} 條迴路左邊沒有任何條件，所以一直有電。`,
          target: at(w),
        };
      }
    }
  }

  return { text: `決定 \`${name}\` 的是第 ${last.no} 條迴路。把它的條件逐一和上面的狀況對照，看哪一個和你想的不一樣。`, target: at(last) };
}

const onceText = (name: string, expected: unknown, where: string) =>
  `這段時間裡，\`${name}\` 至少要有一次變成 ${showValue(expected)}，結果一直沒有。它在${where}決定，看它會不會自己變化，還是只停在同一個值。`;

/** 步驟編號這類變數，差多少沒有意義，重點是太早還是太晚換 */
const STEP_LIKE = /(step|phase|stage|state|station)$/i;
const PICK_LIKE = /(lead|floor|next_pump|class)$/i;

function lookAtNumber(name: string, expected: number, actual: number, where: string): string {
  if (STEP_LIKE.test(name)) {
    return actual < expected
      ? `\`${name}\` 應該已經到 ${expected}，現在還是 ${actual}。它在${where}改變，看換過去的條件缺了哪一個。`
      : `\`${name}\` 應該還在 ${expected}，現在已經是 ${actual}。它在${where}改變，看是哪個條件讓它太早換過去。`;
  }
  if (PICK_LIKE.test(name)) return `\`${name}\` 應該是 ${expected}，現在是 ${actual}。它在${where}改變，看是哪個條件改了它，或是該改的時候沒有改。`;
  const gap = Number(Math.abs(expected - actual).toFixed(3));
  return actual < expected
    ? `\`${name}\` 少了 ${gap}。它在${where}改變，看該加的時候有沒有執行到，或是不是太早歸零。`
    : `\`${name}\` 多了 ${gap}。它在${where}改變，看同一個訊號有沒有重複算，或是該歸零的時候沒有歸零。`;
}

function lookAtSt(program: CoachProgram, clue: Clue, known: Known): { text: string; target: CoachTarget | null } {
  const { name, expected, actual } = clue;
  const lines = stLines(program.st, name);
  if (lines.length === 0) {
    const when = typeof expected === 'number' ? '改變、變成多少' : '成立';
    return { text: `程式裡還沒有任何一行寫到 \`${name}\`。先想好它什麼時候要${when}，再加上那一行。`, target: null };
  }
  const target: CoachTarget = { line: lines[lines.length - 1], label: `第 ${lines[lines.length - 1]} 行` };
  if (typeof expected === 'number' && typeof actual === 'number') {
    return { text: lookAtNumber(name, expected, actual, `第 ${lines.join('、')} 行`), target };
  }

  if (clue.once) return { text: onceText(name, expected, `第 ${lines.join('、')} 行`), target };

  // 分支裡各寫一次 TRUE / FALSE：直接說這時候該走到哪一行
  if (lines.length > 1 && typeof expected === 'boolean' && expected !== actual) {
    const source = program.st.split('\n');
    const setTo = (v: boolean) => lines.filter((n) => new RegExp(`\\b${name}\\s*:=\\s*${v}\\s*;`, 'i').test(source[n - 1]));
    const want = setTo(expected);
    if (want.length + setTo(!expected).length === lines.length) {
      const word = showValue(expected);
      return want.length
        ? {
            text: `這時候應該執行第 ${want.join(' 或 ')} 行，把 \`${name}\` 變成 ${word}。看那一段的條件為什麼沒有成立，或是後面又被別行蓋掉。`,
            target: { line: want[0], label: `第 ${want[0]} 行` },
          }
        : { text: `程式裡沒有任何一行會把 \`${name}\` 變成 ${word}。它在第 ${lines.join('、')} 行都是寫 ${showValue(!expected)}。`, target };
    }
  }

  // 單獨一行的指派，用轉出來的階梯圖就能看出是哪個條件
  const writers = program.ld ? ladderWriters(program.ld, name) : [];
  if (lines.length === 1 && writers.length === 1 && writers[0].kind === 'NORMAL' && typeof expected === 'boolean' && expected !== actual) {
    const { logic } = writers[0];
    if (expected) {
      const stop = blockers(logic, known).filter((n) => !isOwn(n, name));
      if (stop.length) return { text: `第 ${lines[0]} 行算出來是 FALSE，因為 ${unique(stop.map(whyBlockedSt)).slice(0, 4).join('；')}。這時候還有別的條件可以讓它成立嗎？`, target };
      const unsure = unique(suspects(logic, known).map(nameLeafSt)).slice(0, 3);
      if (unsure.length) return { text: `第 ${lines[0]} 行算出來是 FALSE，要查的是 ${unsure.join('、')}。${checkOne}`, target };
    } else if (flows(logic, known) !== false) {
      const path = unique(livePath(logic, known).map(nameLeafSt));
      if (path.length) return { text: `第 ${lines[0]} 行算出來還是 TRUE，因為 ${allHold(path)}。這時候沒有條件把它擋下來。`, target };
    }
  }
  return {
    text:
      lines.length === 1
        ? `決定 \`${name}\` 的是第 ${lines[0]} 行。把上面的狀況代進去，看結果和你想的一不一樣。`
        : `\`${name}\` 在第 ${lines.join('、')} 行都有寫到，最後執行到的那一行才算數。用上面的狀況走一遍，看程式會進到哪一行。`,
    target,
  };
}

const whyBlockedSt = (n: Leaf) => (n.kind === 'contact' && n.op === 'NC' ? `\`${n.var}\` 是 TRUE，\`NOT ${n.var}\` 就不成立` : whyBlocked(n));
const nameLeafSt = (n: Leaf) => (n.kind === 'contact' ? `\`${n.op === 'NC' ? 'NOT ' : ''}${n.var}\`` : nameLeaf(n));

// ----- 整理成一份報告 -----

function initial(v: PlcVariable): Value {
  const raw = v.init ?? '';
  if (/^BOOL$/i.test(v.type)) return /^(true|1)$/i.test(String(raw));
  const n = Number(raw);
  return raw === '' ? 0 : Number.isNaN(n) ? String(raw) : n;
}

function targetOf(d: Diagnostic | undefined, ld: LdIr | null): CoachTarget | null {
  if (d?.rung_id) {
    const at = ld?.rungs.findIndex((r) => r.id === d.rung_id) ?? -1;
    return { rungId: d.rung_id, label: at >= 0 ? `第 ${at + 1} 條迴路` : '那條迴路' };
  }
  return d?.line ? { line: d.line, label: `第 ${d.line} 行` } : null;
}

export function brokenReport(diagnostics: Diagnostic[], ld: LdIr | null, error = ''): CoachReport {
  const d = diagnostics.find((x) => x.severity === 'error') ?? diagnostics[0];
  const text = d ? d.zh_msg || d.msg : error || '測試沒有跑完，請再檢查一次。';
  return { state: 'broken', key: `broken:${text}`, text, tip: d?.zh_hint ?? '', target: targetOf(d, ld) };
}

/** 好幾個輸出同時不對時，先查被別人引用的那一個，它對了其他的常常就跟著對 */
function rootCause(facts: CheckView[], program: CoachProgram): CheckView {
  const source = program.st.split('\n');
  const uses = (name: string) => {
    const words = program.ld ? ladderWriters(program.ld, name).flatMap((w) => leavesOf(w.logic).flatMap((n) => (n.kind === 'contact' ? [n.var] : [n.left, n.right]))) : [];
    if (program.mode === 'ST') for (const n of stLines(program.st, name)) words.push(...(source[n - 1].match(/[A-Za-z_]\w*/g) ?? []));
    return new Set(words.map((w) => w.toLowerCase()));
  };
  const seen = new Set<CheckView>();
  let at = facts[0];
  for (;;) {
    seen.add(at);
    const used = uses(at.name);
    const deeper = facts.find((f) => !seen.has(f) && !same(f.name, at.name) && used.has(f.name.toLowerCase()));
    if (!deeper) return at;
    at = deeper;
  }
}

/** 規則裡第一個有提示的輸出，就是要查的對象 */
function ruleSubject(exercise: ExercisePack, check?: CheckView): string {
  const words = (check?.rule ?? '').match(/[A-Za-z_]\w*/g) ?? [];
  const outputs = exercise.variables.filter((v) => v.dir === 'VAR_OUTPUT').map((v) => v.name);
  return words.find((w) => outputs.some((o) => same(o, w)) && hintFor(exercise.exercise_id, w)) ?? outputs[0] ?? '';
}

export function buildReport(exercise: ExercisePack, run: CoachRun): CoachReport {
  const { program, diagnostics, result, step, ahead } = run;
  if (!result) return brokenReport(diagnostics, program.ld);
  const at = result.steps.findIndex((s) => !s.passed);
  if (at === -1 && !result.passed) return brokenReport(result.issues, program.ld, result.error);

  // 這題就是在練雙重線圈：結果對了，寫法還是要改
  const doubled = exercise.exercise_id === 'G0-03' && diagnostics.find((d) => d.code === 'LD-W01');
  if (at === -1 && !doubled) return { state: 'passed', key: 'passed', scenes: result.steps.length, ahead };

  const failing = at === -1 ? null : result.steps[at];
  const bad = (failing?.checks ?? []).filter((c) => !c.pass).map(readCheck);
  const facts = bad.filter((c) => !c.rule);
  const first: CheckView | undefined = facts.length ? rootCause(facts, program) : bad[0];
  const isRule = Boolean(first?.rule);

  const known: Known = new Map();
  for (const v of exercise.variables) if (v.dir === 'VAR_INPUT') known.set(v.name.toLowerCase(), initial(v));
  const before = new Map(known);
  result.steps.slice(0, at === -1 ? undefined : at + 1).forEach((s, i) => {
    if (i === at) known.forEach((v, k) => before.set(k, v));
    for (const [k, v] of Object.entries(s.set ?? {})) known.set(k.toLowerCase(), v as Value);
  });
  const idle = new Set(known.keys());
  for (const s of result.steps.slice(0, at === -1 ? undefined : at + 1))
    for (const [k, v] of Object.entries(s.set ?? {})) {
      const input = exercise.variables.find((x) => same(x.name, k));
      if (input && initial(input) !== v) idle.delete(k.toLowerCase());
    }
  const changed = Object.entries(failing?.set ?? {})
    .filter(([k, v]) => before.get(k.toLowerCase()) !== v)
    .map(([k, v]) => [k, showValue(v)] as [string, string]);
  const lasted = failing ? failing.t_ms - (result.steps[at - 1]?.t_ms ?? 0) : 0;
  for (const c of (failing?.checks ?? []).map(readCheck)) if (!c.rule && !c.once) known.set(c.name.toLowerCase(), c.actual as Value);

  const name = first && !isRule ? first.name : ruleSubject(exercise, first);

  // 「NOT (輸出 AND 條件)」：違反時輸出和條件都是 TRUE
  const forbids = isRule && /^\s*NOT\s*\(\s*(\w+)\s+AND\s+(NOT\s+)?(\w+)\s*\)\s*$/i.exec(first!.rule);
  let clue: Clue = isRule || !first ? { name, expected: undefined, actual: undefined, once: false, idle } : { name, expected: first.expected, actual: first.actual, once: first.once, idle };
  if (forbids && same(forbids[1], name)) {
    clue = { name, expected: false, actual: true, once: false, idle };
    known.set(name.toLowerCase(), true);
    known.set(forbids[3].toLowerCase(), !forbids[2]);
  }

  const look = program.mode === 'LD' && program.ld ? lookAtLadder(program.ld, clue, known) : lookAtSt(program, clue, known);
  const trap = diagnostics.find((d) => /分支裡面/.test(d.zh_msg ?? ''));
  const [concept, direction] = hintFor(exercise.exercise_id, name) ?? [
    '先不看程式，用自己的話說一次：這個輸出什麼時候要成立，什麼時候一定不能成立？',
    '把剛才說的條件一個一個對到程式裡，缺哪一個就補哪一個。',
  ];

  return {
    state: 'stuck',
    key: [step?.no ?? 'full', at, isRule ? first!.name : name].join(':'),
    where: step ? `卡在第 ${step.no} 步：${step.title}` : '完整測試還沒過關',
    scene: failing ? (step && result.steps.length === 1 ? '' : failing.step) : '',
    ahead,
    changed,
    waited: failing && (lasted > exercise.scan_ms || changed.length === 0) ? seconds(lasted) : '',
    facts: facts.map((c) => ({ name: c.name, expected: showValue(c.expected), actual: showValue(c.actual), once: c.once })),
    rule: bad.find((c) => c.rule)?.name ?? '',
    hints: [tidy(trap ? `${look.text}\n另外，${trap.zh_msg}${trap.zh_hint ?? ''}` : look.text), concept, direction],
    target: look.target,
  };
}
