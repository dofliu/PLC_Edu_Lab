import { describe, expect, it } from 'vitest';
import type { ExerciseCatalogItem, ExerciseHistorySummary, ExercisePack, LogicNode, SimState, TestRunResult } from '../types/plc';
import { DEFAULT_TEACHER_CONFIG } from '../utils/teacherConfig';
import { clockMs, clockText, describeControl } from '../utils/ioStation';
import { conducts, readOperand, rungPower } from '../utils/powerFlow';
import { exerciseStatus, nextExercise, openExercises, pickResume, shortTitle } from '../utils/progress';
import { parseBlocks } from '../utils/richText';
import { parseRoute, routeHash } from '../utils/route';
import { explainFailure } from '../utils/testText';

const files = import.meta.glob<unknown>('../../public/exercises/*.json', { eager: true, import: 'default' });
const catalog = files['../../public/exercises/catalog.json'] as ExerciseCatalogItem[];
const packs = Object.entries(files)
  .filter(([path]) => !path.endsWith('catalog.json'))
  .map(([, pack]) => pack as ExercisePack);

const passed = (id: string, at: string) => ({ exerciseId: id, attempts: 1, everPassed: true, lastAttemptAt: at }) as ExerciseHistorySummary;
const failed = (id: string, at: string) => ({ exerciseId: id, attempts: 2, everPassed: false, lastAttemptAt: at }) as ExerciseHistorySummary;
const none = { drafts: {}, history: {}, unlocked: {} };

describe('網址路由', () => {
  it('題目、沙盒與首頁可以互轉', () => {
    expect(parseRoute('#/x/b-01')).toEqual({ page: 'work', id: 'B-01' });
    expect(parseRoute('#/sandbox')).toEqual({ page: 'work', id: 'SANDBOX' });
    expect(parseRoute('')).toEqual({ page: 'home' });
    expect(parseRoute('#/x/<script>')).toEqual({ page: 'home' });
    for (const tab of ['levels', 'roster', 'records', 'device'] as const) {
      expect(parseRoute(routeHash({ page: 'teacher', tab }))).toEqual({ page: 'teacher', tab });
    }
    expect(parseRoute('#/teacher/nope')).toEqual({ page: 'teacher', tab: 'levels' });
    for (const x of catalog) expect(parseRoute(routeHash({ page: 'work', id: x.exercise_id }))).toEqual({ page: 'work', id: x.exercise_id });
  });
});

describe('首頁進度', () => {
  it('第一次來：從第一題開始', () => {
    expect(pickResume(catalog, none)).toMatchObject({ item: { exercise_id: 'E-01' }, status: 'todo' });
  });

  it('接續最近動過、還沒通過的題目', () => {
    const src = {
      drafts: { 'B-01': { updatedAt: '2026-12-29T02:00:00Z' }, 'G0-02': { updatedAt: '2026-12-28T02:00:00Z' } },
      history: { 'G0-01': passed('G0-01', '2026-12-29T09:00:00Z'), 'BM-05': failed('BM-05', '2026-12-29T08:00:00Z') },
      unlocked: {},
    };
    expect(pickResume(catalog, src)?.item.exercise_id).toBe('BM-05');
    expect(exerciseStatus('G0-01', src)).toBe('passed');
    expect(exerciseStatus('B-01', src)).toBe('doing');
    expect(nextExercise(catalog, 'G0-01', src)?.exercise_id).toBe('G0-02');
  });

  it('老師沒開放的題目不會被推薦', () => {
    const cfg = { ...DEFAULT_TEACHER_CONFIG, enabledTiers: { ...DEFAULT_TEACHER_CONFIG.enabledTiers, element: false, warmup: false }, disabledIds: ['B-01'] };
    const open = openExercises(catalog, cfg);
    expect(open.some((x) => x.tier === 'element' || x.tier === 'warmup' || x.exercise_id === 'B-01')).toBe(false);
    expect(pickResume(open, none)?.item.exercise_id).toBe('B-06');
    expect(pickResume([], none)).toBeNull();
  });

  it('全部通過後沒有下一題', () => {
    const unlocked = Object.fromEntries(catalog.map((x) => [x.exercise_id, true]));
    expect(nextExercise(catalog, 'B-01', { ...none, unlocked })).toBeNull();
    expect(pickResume(catalog, { ...none, unlocked })?.status).toBe('passed');
  });

  it('短標題不留括號與補充', () => {
    expect(shortTitle('馬達啟停自保持 + 過載跳脫與復歸')).toBe('馬達啟停自保持');
    for (const x of catalog) expect(shortTitle(x.title)).toMatch(/^[^（(+]+$/);
  });
});

describe('操作盒元件', () => {
  it('B-01：三顆按鈕會彈回，過載熱繼電器扳著不動', () => {
    const b01 = packs.find((p) => p.exercise_id === 'B-01')!;
    const got = b01.variables.filter((v) => v.dir === 'VAR_INPUT').map((v) => describeControl(v.name, v.comment));
    expect(got).toEqual([
      { name: 'start', label: '啟動', kind: 'push', tone: 'go' },
      { name: 'stop', label: '停止', kind: 'push', tone: 'stop' },
      { name: 'overload', label: '過載熱繼電器', kind: 'switch', tone: 'trip' },
      { name: 'reset', label: '故障復歸', kind: 'push', tone: 'reset' },
    ]);
  });

  it('感測器、極限與選擇開關一律停在扳到的位置', () => {
    for (const [name, comment] of [
      ['estop_ok', '緊急停止常閉接點(TRUE=正常)'],
      ['high_sel', '高速選擇開關'],
      ['sw_start', '啟動開關（需持續維持 ON）'],
      ['a0', 'A 缸縮回到位'],
      ['smoke_det', '煙霧偵測器'],
    ]) {
      expect(describeControl(name, comment).kind, name).toBe('switch');
    }
    expect(describeControl('call1', '1 樓呼叫').kind).toBe('push');
    expect(describeControl('coin_10', '投入 10 元硬幣').kind).toBe('push');
    expect(describeControl('mystery').label).toBe('mystery');
    expect(describeControl('buy_btn', '選擇飲料購買鍵').kind, '名稱寫明是按鈕').toBe('push');
  });
});

describe('即時時鐘', () => {
  it('毫秒與時分秒可以互轉', () => {
    expect(clockText(27_382_000)).toBe('07:36:22');
    expect(clockText(86_400_000), '午夜回到零點').toBe('00:00:00');
    expect(clockMs('18:00')).toBe(64_800_000);
    expect(clockMs(clockText(64_801_000))).toBe(64_801_000);
    expect(clockMs('')).toBe(0);
  });
});

describe('能流推算', () => {
  const contact = (id: string, v: string, op: 'NO' | 'NC' | 'P' = 'NO'): LogicNode => ({ kind: 'contact', id, op, var: v });
  const logic: LogicNode = {
    kind: 'series',
    id: 's1',
    items: [{ kind: 'parallel', id: 'p1', branches: [contact('n1', 'start'), contact('n2', 'motor')] }, contact('n3', 'stop', 'NC')],
  };
  const state = (vars: SimState['vars'], pf: SimState['pf'] = {}) =>
    ({ cycle: 1, timeMs: 100, scanMs: 100, vars, inputImage: {}, outputImage: {}, fbs: { t1: { type: 'TON', Q: true, ET: 1200 } }, pf }) as unknown as SimState;

  it('沒有探針時由變數現值推算', () => {
    expect(conducts(logic, 'r1', state({ start: false, motor: true, stop: false }))).toBe(true);
    expect(conducts(logic, 'r1', state({ start: true, motor: true, stop: true }))).toBe(false);
    expect(conducts(logic, 'r1', null)).toBe(false);
  });

  it('有探針時以掃描當下為準', () => {
    const s = state({ start: false, motor: false, stop: true }, { __pf_r1_n2: true, __pf_r1_pwr: false });
    expect(conducts(contact('n2', 'motor'), 'r1', s)).toBe(true);
    expect(rungPower({ id: 'r1', logic, outputs: [] }, s)).toBe(false);
  });

  it('讀得到功能塊接腳與常數', () => {
    expect(readOperand('t1.Q', state({}))).toBe(true);
    expect(readOperand('t1.ET', state({}))).toBe(1200);
    expect(readOperand('300', state({}))).toBe(300);
    expect(readOperand('TRUE', state({}))).toBe(true);
  });
});

describe('測試失敗說明', () => {
  const run = (over: Partial<TestRunResult>): TestRunResult => ({ ok: true, passed: false, issues: [], steps: [], ...over });
  const step = (name: string, checks: TestRunResult['steps'][0]['checks']) => ({ index: 0, step: name, cycles: 1, t_ms: 100, set: {}, checks, passed: checks.every((c) => c.pass) });

  it('指出第一個卡住的情境與差異', () => {
    const steps = [
      step('按啟動', [{ var: 'motor', expected: true, actual: true, pass: true }]),
      step('放開仍自保持', [{ var: 'motor', expected: true, actual: false, pass: false }]),
    ];
    expect(explainFailure(run({ steps }))).toBe('第一個卡住的情境是「放開仍自保持」：motor 應該是 TRUE，現在是 FALSE。');
    expect(explainFailure(run({ passed: true, steps: [] }))).toBeNull();
  });

  it('不變式與編譯錯誤也說得清楚', () => {
    const inv = [step('啟動停止同時按', [{ var: '停止按下時馬達不得運轉', expected: true, actual: false, pass: false, expr: 'NOT (motor AND stop)' }])];
    expect(explainFailure(run({ steps: inv }))).toContain('違反了規則「停止按下時馬達不得運轉」');
    expect(explainFailure(run({ error: '第 3 行少了分號' }))).toBe('程式還不能執行：第 3 行少了分號');
  });

  it('少了題目的點位：程式能跑，不說「程式還不能執行」', () => {
    const error = '你的程式裡沒有點位 `step_no`，測試要用到它。你宣告了 `step`；如果是同一個點位，把程式裡的 `step` 都改成 `step_no`。';
    expect(explainFailure(run({ ok: false, error, missingPoint: 'step_no' }))).toBe(error);
  });
});

describe('題目描述排版', () => {
  it('段落、巢狀清單與表格', () => {
    const b = parseBlocks('說明第一行\n接續\n\n- 甲\n  補充\n  - 甲之一\n- 乙\n\n| a | b |\n|---|---|\n| 0 | 待機 |');
    expect(b).toEqual([
      { kind: 'p', text: '說明第一行接續' },
      { kind: 'ul', items: [{ text: '甲補充', sub: { kind: 'ul', items: [{ text: '甲之一' }] } }, { text: '乙' }] },
      { kind: 'table', head: ['a', 'b'], rows: [['0', '待機']] },
    ]);
  });

  it('每一題的描述都能排版，內容一字不漏', () => {
    expect(packs).toHaveLength(catalog.length);
    expect(packs.length).toBeGreaterThanOrEqual(64);
    const squash = (s: string) => s.replace(/^\s*\d+[.)]\s/gm, '').replace(/[\s|-]/g, '');
    const flat = (blocks: ReturnType<typeof parseBlocks>): string =>
      blocks.map((b) => (b.kind === 'p' ? b.text : b.kind === 'table' ? [b.head, ...b.rows].flat().join('') : b.items.map((it) => it.text + (it.sub ? flat([it.sub]) : '')).join(''))).join('');
    for (const p of packs) expect(squash(flat(parseBlocks(p.description))), p.exercise_id).toBe(squash(p.description));
  });
});
