import { describe, expect, it } from 'vitest';
import { buildReport, hintFor, stLines, type CoachProgram, type CoachReport, type CoachRun } from '../coach/coach';
import { COACH_HINTS } from '../coach/hints';
import { PROVIDERS, buildRequest, explainStatus, leaksAnswer, loadOwnKey, saveOwnKey } from '../coach/ownKey';
import type { ExercisePack, LdIr, LogicNode, OutputNode, ScenarioCheck, ScenarioStepResult } from '../types/plc';
import { checkText } from '../utils/testText';

const files = import.meta.glob<unknown>('../../public/exercises/*.json', { eager: true, import: 'default' });
const packs = Object.entries(files)
  .filter(([path]) => !path.endsWith('catalog.json'))
  .map(([, pack]) => pack as ExercisePack);
const pack = (id: string) => packs.find((p) => p.exercise_id === id)!;

interface RawStep {
  expect?: Record<string, unknown>;
  observe?: Record<string, unknown>;
}

const checkedVars = (p: ExercisePack) => {
  const scenarios = [p.scenario, ...p.guided_steps.map((g) => g.check_scenario)] as { steps: RawStep[] }[];
  return [...new Set(scenarios.flatMap((s) => s.steps.flatMap((x) => [...Object.keys(x.expect ?? {}), ...Object.keys(x.observe ?? {})])))];
};

describe('每一題的提示內容', () => {
  it('每一題都有，而且會被檢查的輸出全都有自己的提示', () => {
    expect(Object.keys(COACH_HINTS).sort()).toEqual(packs.map((p) => p.exercise_id).sort());
    const missing = packs.flatMap((p) => checkedVars(p).filter((v) => !hintFor(p.exercise_id, v)).map((v) => `${p.exercise_id} ${v}`));
    expect(missing).toEqual([]);
  });

  it('提示裡的名稱都真的存在；* 只用在一個輸出的題目', () => {
    for (const p of packs) {
      const names = new Set(p.variables.map((v) => v.name));
      for (const key of Object.keys(COACH_HINTS[p.exercise_id])) {
        if (key === '*') expect(checkedVars(p), p.exercise_id).toHaveLength(1);
        else for (const n of key.split(' ')) expect(names.has(n), `${p.exercise_id} ${n}`).toBe(true);
      }
    }
  });

  it('只給方向：沒有指派式、沒有整段參考解，也沒有舊按鈕名稱或簡體字', () => {
    const squash = (t: string) => t.replace(/[\s`]/g, '').toUpperCase();
    for (const p of packs) {
      const answers = [...p.reference_st.matchAll(/:=\s*([^;]{14,});/g)].map((m) => squash(m[1]));
      for (const [key, pair] of Object.entries(COACH_HINTS[p.exercise_id])) {
        const [concept, direction] = pair;
        const label = `${p.exercise_id} ${key}`;
        expect(concept, label).not.toBe(direction);
        for (const t of pair) {
          expect(t.length, label).toBeLessThan(130);
          expect(t, label).toMatch(/[。？]$/);
          expect(t, label).not.toMatch(/:=|END_IF|\+1 掃描|即時測試|Stage|Rung|对|换|灯|开|关|时|个|这|机|设/);
          for (const a of answers) expect(squash(t).includes(a), `${label} 洩漏 ${a}`).toBe(false);
        }
      }
    }
  });
});

// ----- 用手寫的測試結果檢查推論 -----

const no = (v: string): LogicNode => ({ kind: 'contact', id: `c_${v}`, op: 'NO', var: v });
const nc = (v: string): LogicNode => ({ kind: 'contact', id: `n_${v}`, op: 'NC', var: v });
const and = (...items: LogicNode[]): LogicNode => ({ kind: 'series', items });
const or = (...branches: LogicNode[]): LogicNode => ({ kind: 'parallel', branches });
const coil = (v: string, op: 'NORMAL' | 'SET' | 'RESET' = 'NORMAL'): OutputNode => ({ kind: 'coil', id: `q_${v}`, op, var: v });
const ladder = (...rungs: [LogicNode, OutputNode][]): LdIr => ({
  schema_version: 1,
  program: 'P',
  variables: [],
  rungs: rungs.map(([logic, out], i) => ({ id: `r${i + 1}`, logic, outputs: [out] })),
});
const check = (v: string, expected: unknown, actual: unknown, extra: Partial<ScenarioCheck> = {}): ScenarioCheck => ({ var: v, expected, actual, pass: expected === actual, ...extra });
const scene = (step: string, set: Record<string, unknown>, checks: ScenarioCheck[], t_ms = 100): ScenarioStepResult => ({
  index: 0,
  step,
  cycles: 1,
  t_ms,
  set,
  checks,
  passed: checks.every((c) => c.pass),
});
const run = (steps: ScenarioStepResult[], program: CoachProgram, extra: Partial<CoachRun> = {}): CoachRun => ({
  program,
  diagnostics: [],
  step: null,
  ahead: [],
  result: { ok: true, passed: steps.every((s) => s.passed), issues: [], steps },
  ...extra,
});
const stuck = (r: CoachReport) => {
  if (r.state !== 'stuck') throw new Error(r.state);
  return r;
};
const inLd = (id: string, ld: LdIr, steps: ScenarioStepResult[]) => stuck(buildReport(pack(id), run(steps, { mode: 'LD', st: '', ld })));
const inSt = (id: string, st: string, steps: ScenarioStepResult[], ld: LdIr | null = null) => stuck(buildReport(pack(id), run(steps, { mode: 'ST', st, ld })));

describe('第一個提示：從測試結果推出要看哪裡', () => {
  const press = scene('按啟動', { start: true }, [check('motor', true, true)]);

  it('該亮沒亮：指出斷開的接點，附上剛改變的輸入', () => {
    const r = inLd('B-01', ladder([and(no('start'), nc('stop')), coil('motor')]), [press, scene('放開啟動', { start: false }, [check('motor', true, false)], 400)]);
    expect(r.hints[0]).toContain('第 1 條迴路的電過不去：`start` 是 FALSE');
    expect(r.hints[0]).not.toContain('stop');
    expect(r.changed).toEqual([['start', 'FALSE']]);
    expect(r.waited).toBe('0.3 秒');
    expect(r.target).toEqual({ rungId: 'r1', label: '第 1 條迴路' });
    expect(r.hints.slice(1)).toEqual([...COACH_HINTS['B-01'].motor]);
  });

  it('沒有人動過的輸入擋在必經之路上：問接點該用哪一種', () => {
    const fail = [scene('按啟動', { start: true }, [check('motor', true, false)])];
    const text = inLd('B-01', ladder([and(no('start'), no('stop')), coil('motor')]), fail).hints[0];
    expect(text).toContain('`stop` 是 FALSE，而且從頭到現在都沒有變過');
    expect(text).toContain('常開接點，還是常閉接點');
    // 並聯的另一條路沒有接通不算錯；按過又放開的也不算
    expect(inLd('B-01', ladder([or(and(no('start'), no('motor')), no('reset')), coil('motor')]), fail).hints[0]).toContain('別的路');
    expect(inLd('B-01', ladder([no('start'), coil('motor')]), [press, scene('放開', { start: false }, [check('motor', true, false)])]).hints[0]).toContain('別的路');
  });

  it('該熄沒熄：指出電從哪條路流過去', () => {
    const r = inLd('B-01', ladder([or(and(no('start'), nc('stop')), no('motor')), coil('motor')]), [
      press,
      scene('停止', { start: false, stop: true }, [check('motor', false, true)]),
    ]);
    expect(r.hints[0]).toContain('電從 `motor` 流過去');
  });

  it('同一個線圈寫兩次、還沒有線圈、只有設定沒有清除', () => {
    const fail = [scene('按 A', { btn_a: true }, [check('motor', true, false)])];
    expect(inLd('G0-03', ladder([no('btn_a'), coil('motor')], [no('btn_b'), coil('motor')]), fail).hints[0]).toContain('寫了 2 次，在第 1、2 條');
    expect(inLd('G0-03', ladder(), fail).target).toBeNull();
    const stop = [press, scene('停止', { start: false, stop: true }, [check('motor', false, true)])];
    expect(inLd('B-01', ladder([no('start'), coil('motor', 'SET')]), stop).hints[0]).toContain('只有設定，沒有清除');
    expect(inLd('B-01', ladder([no('start'), coil('motor', 'SET')], [no('overload'), coil('motor', 'RESET')]), stop).hints[0]).toContain('`overload` 是 FALSE');
  });

  it('看不到的內部條件，請學生去查那一個', () => {
    const r = inLd('B-04', ladder([no('t_star.Q'), coil('km_delta')]), [scene('5 秒後', {}, [check('km_delta', true, false)], 5400)]);
    expect(r.hints[0]).toContain('問題在 `t_star.Q`');
    expect(r.waited).toBe('5.4 秒');
  });

  it('數字與步驟編號用不同的說法', () => {
    const st = 'VAR\n  cnt : INT := 0;\nEND_VAR\n(* cnt := 9; *)\ncnt := cnt + 2; // cnt := 1;';
    expect(stLines(st, 'cnt')).toEqual([5]);
    expect(inSt('G0-06', st, [scene('第一次', {}, [check('cnt', 1, 2)])]).hints[0]).toContain('`cnt` 多了 1');
    expect(inSt('BM-11', 'seq_step := 2;', [scene('加 A', {}, [check('seq_step', 1, 2)])]).hints[0]).toContain('應該還在 1，現在已經是 2');
  });

  it('ST 還沒寫到這個輸出：數值問什麼時候改變，開關問什麼時候成立', () => {
    const number = inSt('G0-06', 'done := FALSE;', [scene('第一次', {}, [check('cnt', 1, 0)])]).hints[0];
    expect(number).toContain('還沒有任何一行寫到 `cnt`');
    expect(number).toContain('什麼時候要改變、變成多少');
    expect(number).not.toContain('成立');
    const flag = inSt('B-01', 'fault_lamp := FALSE;', [scene('按啟動', { start: true }, [check('motor', true, false)])]).hints[0];
    expect(flag).toContain('什麼時候要成立');
  });

  it('ST 的 IF 分支：說出該走到的那一行', () => {
    const st = 'IF stop THEN\n  motor := FALSE;\nELSIF start THEN\n  motor := TRUE;\nEND_IF;';
    const r = inSt('B-01', st, [press, scene('過載', { overload: true }, [check('motor', false, true)])]);
    expect(r.hints[0]).toContain('應該執行第 2 行');
    expect(r.target).toEqual({ line: 2, label: '第 2 行' });
  });

  it('ST 的單行指派：用同一套推論', () => {
    const r = inSt('B-01', 'motor := start;', [press, scene('放開', { start: false }, [check('motor', true, false)])], ladder([no('start'), coil('motor')]));
    expect(r.hints[0]).toContain('第 1 行算出來是 FALSE，因為 `start` 是 FALSE');
  });

  it('好幾個輸出都錯時，先查源頭', () => {
    const ld = ladder([no('start'), coil('km_main')], [and(no('km_main'), nc('t.Q')), coil('km_star')]);
    const r = inLd('B-04', ld, [scene('放開', { start: false }, [check('km_star', true, false), check('km_main', true, false)])]);
    expect(r.facts.map((f) => f.name)).toEqual(['km_star', 'km_main']);
    expect(r.hints[1]).toBe(COACH_HINTS['B-04'].km_main[0]);
  });

  it('安全規則與閃爍檢查都去掉引擎的內部標記', () => {
    const rule = check('⚠ 過載時馬達不得運轉', true, false, { expr: 'NOT (motor AND overload)', cycle: 3 });
    const r = inLd('B-01', ladder([no('start'), coil('motor')]), [scene('過載', { start: true, overload: true }, [rule])]);
    expect(r.rule).toBe('過載時馬達不得運轉');
    expect(r.hints[0]).toContain('電從 `start` 流過去');
    expect(checkText(rule)).toBe('違反了規則「過載時馬達不得運轉」（第 3 次掃描）');

    const blink = check('lamp(observe)', true, [false]);
    const b = inLd('BM-08', ladder([no('alm1'), coil('lamp')]), [scene('閃爍', {}, [blink])]);
    expect(b.facts).toEqual([{ name: 'lamp', expected: 'TRUE', actual: 'FALSE', once: true }]);
    expect(b.hints[0]).toContain('至少要有一次變成 TRUE');
    expect(checkText(blink)).not.toContain('observe');
  });

  it('全部通過、語法錯誤、G0-03 結果對但寫法要改', () => {
    const ok = [scene('按 A', { btn_a: true }, [check('motor', true, true)])];
    const program = { mode: 'LD' as const, st: '', ld: ladder([no('btn_a'), coil('motor')], [no('btn_b'), coil('motor')]) };
    expect(buildReport(pack('B-01'), run(ok, program, { ahead: [1] }))).toEqual({ state: 'passed', key: 'passed', scenes: 1, ahead: [1] });
    const double = { code: 'LD-W01', severity: 'warning', msg: '' };
    expect(stuck(buildReport(pack('G0-03'), run(ok, program, { diagnostics: [double] }))).hints[0]).toContain('寫了 2 次');
    const slip = { severity: 'error', msg: 'x', zh_msg: '缺少分號 `;`。', line: 4 };
    expect(buildReport(pack('B-01'), run([], program, { result: null, diagnostics: [slip] }))).toMatchObject({ state: 'broken', text: '缺少分號 `;`。', target: { line: 4 }, untestable: false });
  });

  it('測試跑不下去時說的是停下來的原因，不是剛好也在的提醒', () => {
    const program = { mode: 'ST' as const, st: '', ld: null };
    const keyword = { severity: 'warning', msg: 'dialect: variable step is an IEC 61131-3 keyword', zh_msg: 'dialect: variable step is an IEC 61131-3 keyword', line: 15 };
    const error = '你的程式裡沒有點位 `step_no`，測試要用到它。你宣告了 `step`；如果是同一個點位，把程式裡的 `step` 都改成 `step_no`。';
    const missing = { ok: false, passed: false, issues: [keyword], steps: [], error, missingPoint: 'step_no' };
    expect(buildReport(pack('L-13'), run([], program, { result: missing }))).toMatchObject({ state: 'broken', text: error, tip: '', target: null, untestable: true });
    // 其他執行時的錯誤一樣以 error 為準，但程式確實跑不了
    const loop = { ok: false, passed: false, issues: [keyword], steps: [], error: 'exceeded iteration limit' };
    expect(buildReport(pack('L-13'), run([], program, { result: loop }))).toMatchObject({ state: 'broken', text: 'exceeded iteration limit', untestable: false });
    // 編譯錯誤排在最前面
    const slip = { severity: 'error', msg: 'x', zh_msg: '缺少分號 `;`。', line: 4 };
    const broken = { ok: false, passed: false, issues: [keyword, slip], steps: [], error: '編譯錯誤，無法執行情境測試。' };
    expect(buildReport(pack('L-13'), run([], program, { result: broken }))).toMatchObject({ state: 'broken', text: '缺少分號 `;`。', target: { line: 4 }, untestable: false });
  });
});

describe('自己的 AI 金鑰', () => {
  const store = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m } as unknown as Storage & { m: Map<string, string> };
  };

  it('舊版金鑰依開頭歸到正確的服務，之後不再留下舊的那一份', () => {
    const s = store();
    s.setItem('plcedu.byok.key', 'sk-abc');
    expect(loadOwnKey(s)).toMatchObject({ provider: 'openai', keys: { openai: 'sk-abc', gemini: '' } });
    expect(s.m.has('plcedu.byok.key')).toBe(false);
    expect(loadOwnKey(s).keys.openai).toBe('sk-abc');
  });

  it('移除金鑰後什麼都不留；預設型號不寫死在使用者的瀏覽器', () => {
    const s = store();
    const cfg = loadOwnKey(s);
    saveOwnKey({ ...cfg, keys: { gemini: 'AIzaX', openai: '' } }, s);
    expect([...s.m.values()].join()).not.toContain(PROVIDERS.gemini.model);
    saveOwnKey({ ...cfg, keys: { gemini: '', openai: '' } }, s);
    expect(s.m.size).toBe(0);
  });

  it('金鑰只送往它自己的服務，而且不放在網址裡', () => {
    const cfg = { ...loadOwnKey(store()), keys: { gemini: 'AIzaX', openai: 'sk-abc' } };
    const turns = [
      { role: 'user' as const, text: '為什麼會停？' },
      { role: 'assistant' as const, text: '看接點。' },
      { role: 'user' as const, text: '哪一個？' },
    ];
    const g = buildRequest({ ...cfg, provider: 'gemini' }, turns, 'S');
    const o = buildRequest({ ...cfg, provider: 'openai' }, turns, 'S');
    expect(new URL(g.url).host).toBe('generativelanguage.googleapis.com');
    expect(g.url).not.toContain('AIzaX');
    expect(JSON.stringify(g.init)).not.toContain('sk-abc');
    expect(new URL(o.url).host).toBe('api.openai.com');
    expect(JSON.stringify(o.init)).not.toContain('AIzaX');
    expect(JSON.parse(o.init.body as string).messages.map((m: { role: string }) => m.role)).toEqual(['system', 'user', 'assistant', 'user']);
    expect(JSON.parse(g.init.body as string).contents[2].parts[0].text).toContain('目前狀況：\nS');
  });

  it('擋下完整解答，錯誤訊息說人話', () => {
    expect(leaksAnswer('PROGRAM P\nmotor := start;\nEND_PROGRAM')).toBe(true);
    expect(leaksAnswer('看 `motor := start;` 這一行')).toBe(false);
    expect(explainStatus(401, 'gemini')).toContain('不接受這把金鑰');
    expect(explainStatus(400, 'gemini', 'API key not valid')).toContain('不接受這把金鑰');
    expect(explainStatus(404, 'openai')).toContain('換一個模型名稱');
  });
});
