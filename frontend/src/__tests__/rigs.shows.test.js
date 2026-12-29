/**
 * 過關動畫的劇本用真正的參考解演一遍：每一步都要等到指定的狀態，
 * 機台不能說程式有錯，全長要適合一口氣看完。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RIGS } from '../iso/rigs';
import { direct } from '../iso/show';
import { SHOWS } from '../iso/shows';
import { BLAME, closedLoop, startPlc } from './closedLoop';

/** 劇本裡刻意沒有動到的輸出 */
const IDLE = {
  'BM-05': ['alarm_high', 'alarm_low', 'sensor_fault'],
  'BM-06': ['overflow'],
  'BM-16': ['fault'],
  'BM-25': ['break_alarm'],
  'BM-28': ['fault'],
};

let plc;
beforeAll(() => {
  plc = startPlc();
});
afterAll(() => plc?.stop());

describe('每一份過關劇本都能用參考解演完', () => {
  it('每一座機台都有劇本', () => {
    expect(Object.keys(SHOWS).sort()).toEqual(Object.keys(RIGS).sort());
  });

  it.each(Object.entries(SHOWS))('%s', async (id, steps) => {
    const loop = await closedLoop(plc, id);
    const inputs = new Set(loop.inputs.map((v) => v.name));
    for (const s of steps) {
      const used = [...[s.press ?? []].flat(), ...Object.keys(s.set ?? {})];
      expect(used.filter((n) => !inputs.has(n) || loop.machine.sensors.includes(n)), `「${s.say}」只能操作不是感測器的輸入`).toEqual([]);
      const named = [...s.say.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
      expect(named.filter((n) => ![...loop.inputs, ...loop.outputs].some((v) => v.name === n)), `「${s.say}」提到的點位要存在`).toEqual([]);
    }

    const outputs = loop.outputs.filter((v) => v.type === 'BOOL').map((v) => v.name);
    const seen = new Map(outputs.map((n) => [n, new Set()]));
    let texts = [];
    loop.onScan = (_, text) => {
      texts.push(text);
      outputs.forEach((n) => seen.get(n).add(loop.vars[n]));
    };

    const director = direct(steps);
    const log = [];
    let felt = 0;
    while (!director.done && felt < 180) {
      const { step, index, rate } = director;
      const batch = Math.max(1, rate);
      const dt = loop.tick * batch;
      texts = [];
      await loop.scan(dt, director.cue() ?? {});
      director.advance(dt, texts);
      felt += dt / rate;
      if (director.done || director.index !== index) log.push(`${felt.toFixed(1)} ${step.say} [${texts.at(-1)}]`);
    }
    if (process.env.SHOW_LOG) console.log(`${id} ${felt.toFixed(0)}s\n  ${log.join('\n  ')}\n  # ${loop.log.map(([t, x]) => `${t} ${x}`).join(' | ')}`);

    expect(director.missed.map((i) => steps[i].say), `等不到狀態：${loop.texts.join(' → ')}`).toEqual([]);
    expect([...loop.warnings]).toEqual([]);
    expect(loop.texts.filter((x) => BLAME.test(x)), '參考解沒有錯，機台不能怪它').toEqual([]);
    expect(felt).toBeGreaterThan(9);
    expect(felt).toBeLessThan(60);
    expect(outputs.filter((n) => !(IDLE[id] ?? []).includes(n) && seen.get(n).size < 2), '這些輸出整場都沒有動過').toEqual([]);
  }, 60000);
});
