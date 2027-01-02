/**
 * 快捷元件：階梯圖工具列和 ST 快捷列按下去之後，程式變成什麼樣子。
 * （步驟說明裡的按鈕圖示在 i18n.test.js 檢查）
 */
import { describe, expect, it } from 'vitest';
import type { LdIr, OutputNode, PlcVariable } from '../types/plc';
import { addCoil, addFb, contactOperands, duplicateRungAt, freeCoilVar, newCompare, numericOperands, outputLabel, removeOutput } from '../utils/ladderEdit';
import { insertName, insertSt, type StEdit, type StKey } from '../utils/stSnippets';

const v = (name: string, type = 'BOOL', dir: PlcVariable['dir'] = 'VAR_INPUT'): PlcVariable => ({ name, type, dir });
const coil = (id: string, name: string): OutputNode => ({ kind: 'coil', id, op: 'NORMAL', var: name });
const ir = (outputs: OutputNode[], more: PlcVariable[] = []): LdIr => ({
  schema_version: 1,
  program: 'P',
  variables: [v('start'), v('motor', 'BOOL', 'VAR_OUTPUT'), v('lamp', 'BOOL', 'VAR_OUTPUT'), ...more],
  rungs: [{ id: 'r1', logic: { kind: 'contact', id: 'n1', op: 'NO', var: 'start' }, outputs }],
});
const fbOf = (o: OutputNode) => {
  if (o.kind !== 'fb') throw new Error(`expected a block, got ${o.kind}`);
  return o;
};

describe('階梯圖快捷元件', () => {
  it('線圈先挑還沒有人用的輸出', () => {
    const next = addCoil(ir([coil('c1', 'motor')]), 'r1', 'SET');
    expect(next.rungs[0].outputs.map((o) => o.kind === 'coil' && [o.op, o.var])).toEqual([['NORMAL', 'motor'], ['SET', 'lamp']]);
  });

  it('新迴路的線圈也先拿沒有人用的輸出，接在計時器後面的線圈也算用過', () => {
    expect(freeCoilVar(ir([coil('c1', 'motor')]))).toBe('lamp');
    expect(freeCoilVar(addFb(ir([coil('c1', 'motor')]), 'r1', 'TON'))).toBe('lamp');
    expect(freeCoilVar(ir([coil('c1', 'motor'), coil('c2', 'lamp')]))).toBe('motor');
  });

  it('計時器放在線圈前面；先放計時器再放線圈，結果一樣', () => {
    const a = fbOf(addFb(ir([coil('c1', 'motor')]), 'r1', 'TON').rungs[0].outputs[0]);
    const b = fbOf(addCoil(addFb(ir([]), 'r1', 'TON'), 'r1', 'NORMAL').rungs[0].outputs[0]);
    for (const fb of [a, b]) {
      expect([fb.fb_type, fb.instance, fb.params]).toEqual(['TON', 't1', { PT: 'T#2s' }]);
      expect(fb.eno_outputs?.map((o) => o.kind === 'coil' && o.var)).toEqual(['motor']);
    }
  });

  it('每個方塊都有自己的實例：先用宣告了還沒用的，再宣告新的', () => {
    const one = addFb(ir([], [v('delay', 'TON', 'VAR'), v('T1', 'TON', 'VAR')]), 'r1', 'TON');
    const two = addFb(one, 'r1', 'TON');
    const three = addFb(two, 'r1', 'TON');
    expect(three.rungs[0].outputs.map((o) => fbOf(o).instance)).toEqual(['delay', 'T1', 't2']);
    expect(three.variables.filter((x) => x.type === 'TON').map((x) => x.name)).toEqual(['delay', 'T1', 't2']);
  });

  it('複製的迴路換成新的實例，不會兩條搶同一個計時器', () => {
    const copy = duplicateRungAt(addFb(ir([coil('c1', 'motor')]), 'r1', 'CTU'), 0);
    expect(copy.rungs.map((r) => fbOf(r.outputs[0]).instance)).toEqual(['c1', 'c2']);
    expect(copy.variables.find((x) => x.name === 'c2')?.type).toBe('CTU');
    const ids = JSON.stringify(copy.rungs).match(/"id":"[^"]+"/g)!;
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('刪掉計時器時，後面的線圈留著；接在後面的線圈也刪得到', () => {
    const outs = addFb(ir([coil('c1', 'motor')]), 'r1', 'TOF').rungs[0].outputs;
    expect(removeOutput(outs, outs[0].id)).toEqual([coil('c1', 'motor')]);
    expect(fbOf(removeOutput(outs, 'c1')[0]).eno_outputs).toEqual([]);
    expect([outputLabel(outs, 'c1'), outputLabel(outs, outs[0].id), outputLabel(outs, 'n1')]).toEqual(['motor', 't1', null]);
  });

  it('比較只拿得到數字；接點看得到計時器的 Q', () => {
    const vars = [v('start'), v('level', 'INT'), v('t1', 'TON', 'VAR'), v('c1', 'CTU', 'VAR')];
    expect(numericOperands(vars).map((x) => x.name)).toEqual(['level', 't1.ET', 'c1.CV']);
    expect(contactOperands(vars).map((x) => x.name)).toEqual(['start', 't1.Q', 'c1.Q']);
    expect(newCompare(vars, 'GE')).toMatchObject({ kind: 'compare', op: 'GE', left: 'level', right: '0' });
    expect(newCompare([v('start')], 'GE')).toBeNull();
  });
});

const DOC = `PROGRAM P
VAR_INPUT
  start : BOOL;
END_VAR
VAR
  t1 : TON;
END_VAR
motor := start;
END_PROGRAM
`;
/** 套用編輯，游標用 | 標出來 */
const run = (doc: string, edit: StEdit): string => {
  const out = [...edit.changes].sort((a, b) => b.from - a.from).reduce((d, c) => d.slice(0, c.from) + c.insert + d.slice(c.to), doc);
  return `${out.slice(0, edit.caret)}|${out.slice(edit.caret)}`;
};
const press = (doc: string, key: StKey, mark = '|') => {
  const at = doc.indexOf(mark);
  const clean = doc.replace(mark, '');
  return run(clean, insertSt(clean, at, at, key));
};

describe('ST 快捷列', () => {
  it('還沒點過編輯器時，整段放到本體最後面，不會弄壞 PROGRAM 和宣告', () => {
    const at0 = run(DOC, insertSt(DOC, 0, 0, 'IF'));
    expect(at0).toBe(DOC.replace('motor := start;\n', 'motor := start;\nIF | THEN\n  \nEND_IF;\n'));
    const inVar = DOC.indexOf('t1 : TON');
    expect(run(DOC, insertSt(DOC, inVar, inVar, 'IF'))).toBe(at0);
  });

  it('計時器連宣告一起加，名稱不會重複', () => {
    const out = press(DOC.replace('motor := start;', 'motor := start;|'), 'TON');
    expect(out).toContain('  t1 : TON;\n  t2 : TON;\nEND_VAR');
    expect(out).toContain('motor := start;\nt2(IN := |, PT := T#2s);');
  });

  it('沒有 VAR 區塊就開一個；本體是空的也放得對', () => {
    const empty = 'PROGRAM P\nVAR_INPUT\n  a : BOOL;\nEND_VAR\nEND_PROGRAM\n';
    expect(run(empty, insertSt(empty, 0, 0, 'R_TRIG'))).toBe(
      'PROGRAM P\nVAR_INPUT\n  a : BOOL;\nEND_VAR\nVAR\n  r1 : R_TRIG;\nEND_VAR\nr1(CLK := |);\nEND_PROGRAM\n'
    );
  });

  it('空白行直接用，保留縮排；ELSIF 和 ELSE 往外退一層', () => {
    const inIf = DOC.replace('motor := start;', 'IF start THEN\n  |\nEND_IF;');
    expect(press(inIf, 'CASE')).toContain('IF start THEN\n  CASE | OF\n    0:\n');
    expect(press(inIf, 'ELSE')).toContain('IF start THEN\nELSE\n  |\nEND_IF;');
    expect(press(DOC.replace('motor := start;', 'IF start THEN\n  motor := TRUE;|\nEND_IF;'), 'ELSIF')).toContain('  motor := TRUE;\nELSIF | THEN\n  \nEND_IF;');
  });

  it('運算子前後自動補空白，括號把選到的包起來', () => {
    expect(press(DOC.replace('start;\nEND_PROGRAM', 'start|;\nEND_PROGRAM'), 'AND')).toContain('motor := start AND |;');
    expect(press(DOC.replace('motor := start;', 'motor|'), ':=')).toContain('motor := |\nEND_PROGRAM');
    const from = DOC.indexOf('start;\nEND_PROGRAM');
    expect(run(DOC, insertSt(DOC, from, from + 5, '( )'))).toContain('motor := (start|);');
    expect(run(DOC.replace('start;\nEND', 'NOT ;\nEND'), insertName(DOC.replace('start;\nEND', 'NOT ;\nEND'), from + 4, from + 4, 'stop'))).toContain('motor := NOT stop|;');
  });

  it('FOR 的 i 只宣告一次', () => {
    const once = press(DOC.replace('motor := start;', 'motor := start;|'), 'FOR');
    expect(once).toContain('  i : INT;');
    const clean = once.replace('|', '');
    const twice = run(clean, insertSt(clean, clean.indexOf('END_FOR;') + 8, clean.indexOf('END_FOR;') + 8, 'FOR'));
    expect(twice.match(/i : INT;/g)).toHaveLength(1);
    expect(twice.match(/FOR i := 0/g)).toHaveLength(2);
  });
});
