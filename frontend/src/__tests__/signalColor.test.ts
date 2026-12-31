import { describe, expect, it } from 'vitest';
import type { ExercisePack, OutputNode, Rung, SimState } from '../types/plc';
import { SIGNAL_COLORS, drivenOutput, outputColors, rungsWriting } from '../utils/signalColor';

const files = import.meta.glob<unknown>('../../public/exercises/*.json', { eager: true, import: 'default' });
const packs = Object.entries(files)
  .filter(([path]) => !path.endsWith('catalog.json'))
  .map(([, pack]) => pack as ExercisePack)
  .filter((p) => Array.isArray(p.variables));

const vars = [
  { name: 'start', type: 'BOOL', dir: 'VAR_INPUT' as const },
  { name: 'water', type: 'BOOL', dir: 'VAR_OUTPUT' as const },
  { name: 'speed', type: 'INT', dir: 'VAR_OUTPUT' as const },
  { name: 'soap', type: 'bool', dir: 'VAR_OUTPUT' as const },
  { name: 'stage', type: 'INT', dir: 'VAR' as const },
];
const colors = outputColors(vars);

const state = (v: SimState['vars'], pf: SimState['pf'] = {}) => ({ vars: v, inputImage: {}, outputImage: {}, fbs: {}, pf }) as SimState;
const contact = (name: string) => ({ kind: 'contact' as const, id: `c_${name}`, op: 'NO' as const, var: name });
const coil = (name: string, op: 'NORMAL' | 'NEG' | 'SET' | 'RESET' = 'NORMAL'): OutputNode => ({ kind: 'coil', id: `o_${name}_${op}`, op, var: name });
const rung = (id: string, input: string, outputs: OutputNode[]): Rung => ({ id, logic: contact(input), outputs });

describe('輸出的代表色', () => {
  it('只有 BOOL 輸出有顏色，照宣告順序給', () => {
    expect([...colors.keys()]).toEqual(['water', 'soap']);
    expect(colors.get('water')).toBe(SIGNAL_COLORS[0]);
    expect(colors.get('soap')).toBe(SIGNAL_COLORS[1]);
    expect(outputColors(null).size).toBe(0);
  });

  it('色票彼此不同，而且避開通電綠、警示紅和感測器的淺藍', () => {
    expect(new Set(SIGNAL_COLORS).size).toBe(SIGNAL_COLORS.length);
    for (const hex of SIGNAL_COLORS) {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
      const greenish = g > r + 24 && g > b + 24;
      const reddish = r > 200 && g < 110 && b < 110;
      expect(greenish || reddish, hex).toBe(false);
      // 上面要放深色字（#14191d），亮度不能太低
      const lin = (c: number) => (c / 255 <= 0.03928 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);
      const lum = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
      expect((lum + 0.05) / (0.0091 + 0.05), hex).toBeGreaterThan(4.5);
    }
    expect(SIGNAL_COLORS).not.toContain('#7CCDF0');
    expect(SIGNAL_COLORS).not.toContain('#2BD98F');
  });

  it('題庫裡每一題的 BOOL 輸出都拿得到各自的顏色', () => {
    expect(packs.length).toBeGreaterThan(60);
    for (const p of packs) {
      const outs = p.variables.filter((v) => v.dir === 'VAR_OUTPUT' && v.type.toUpperCase() === 'BOOL');
      const map = outputColors(p.variables);
      expect(map.size, p.exercise_id).toBe(outs.length);
      if (outs.length <= SIGNAL_COLORS.length) expect(new Set(map.values()).size, p.exercise_id).toBe(outs.length);
    }
  });
});

describe('哪條迴路正在讓輸出動作', () => {
  const r = rung('r1', 'start', [coil('water')]);

  it('一般線圈：迴路通電而且輸出是 TRUE 才算', () => {
    expect(drivenOutput(r, colors, state({ start: true, water: true }))).toBe('water');
    expect(drivenOutput(r, colors, state({ start: false, water: false }))).toBe(null);
    // 輸出亮著，但不是這條迴路通電造成的（別條迴路在驅動）
    expect(drivenOutput(r, colors, state({ start: false, water: true }))).toBe(null);
    expect(drivenOutput(r, colors, null)).toBe(null);
  });

  it('探針值優先於變數現值', () => {
    expect(drivenOutput(r, colors, state({ start: false, water: true }, { __pf_r1_pwr: true }))).toBe('water');
    expect(drivenOutput(r, colors, state({ start: true, water: true }, { __pf_r1_pwr: false }))).toBe(null);
  });

  it('SET 線圈保持著就算；RESET 線圈不算', () => {
    const set = rung('r2', 'start', [coil('soap', 'SET')]);
    const reset = rung('r3', 'start', [coil('soap', 'RESET')]);
    expect(drivenOutput(set, colors, state({ start: false, soap: true }))).toBe('soap');
    expect(drivenOutput(set, colors, state({ start: true, soap: false }))).toBe(null);
    expect(drivenOutput(reset, colors, state({ start: true, soap: true }))).toBe(null);
  });

  it('反相線圈：迴路沒通電時輸出才是 TRUE', () => {
    const neg = rung('r4', 'start', [coil('water', 'NEG')]);
    expect(drivenOutput(neg, colors, state({ start: false, water: true }))).toBe('water');
    expect(drivenOutput(neg, colors, state({ start: true, water: false }))).toBe(null);
  });

  it('不是輸出點位的線圈（內部旗標）不框', () => {
    const flag = rung('r5', 'start', [coil('stage')]);
    expect(drivenOutput(flag, colors, state({ start: true, stage: true }))).toBe(null);
  });

  it('一條迴路有好幾個線圈時，回傳第一個正在動作的', () => {
    const both = rung('r6', 'start', [coil('water'), coil('soap')]);
    expect(drivenOutput(both, colors, state({ start: true, water: false, soap: true }))).toBe('soap');
    expect(drivenOutput(both, colors, state({ start: true, water: true, soap: true }))).toBe('water');
  });

  it('接在功能塊後面的線圈也找得到', () => {
    const timed: Rung = {
      id: 'r7',
      logic: contact('start'),
      outputs: [{ kind: 'fb', id: 'f1', fb_type: 'TON', instance: 't1', params: { PT: 'T#3s' }, eno_outputs: [coil('soap')] } as OutputNode],
    };
    expect(drivenOutput(timed, colors, state({ start: true, soap: true }))).toBe('soap');
    expect(drivenOutput(timed, colors, state({ start: true, soap: false }))).toBe(null);
    expect(rungsWriting([r, timed], 'soap')).toEqual(['r7']);
  });

  it('列出所有會寫到某個輸出的迴路', () => {
    const rungs = [r, rung('r2', 'start', [coil('soap', 'SET')]), rung('r3', 'start', [coil('soap', 'RESET')])];
    expect(rungsWriting(rungs, 'soap')).toEqual(['r2', 'r3']);
    expect(rungsWriting(rungs, 'water')).toEqual(['r1']);
    expect(rungsWriting(rungs, 'nobody')).toEqual([]);
  });
});
