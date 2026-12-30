/**
 * 參考解在任何時間點被亂按、改設定值或重新載入，機台都不能把它判成異常；
 * 感測器改成手動亂切時，畫面和狀態文字也都要產生得出來。
 * 亂數有固定種子，結果可以重現；RIG_SEED 可以換一組，RIG_SECONDS 可以跑更久。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { blend } from '../iso/machine';
import { RIGS } from '../iso/rigs';
import { BLAME, closedLoop, startPlc } from './closedLoop';

/** 這些是參考解本身會報出的警報，不是機台判定程式寫錯 */
const ALARMS = {
  'BM-05': ['液位計故障，泵浦停止'],
  'BM-16': ['步驟逾時：到位開關沒有動作'],
  'BM-28': ['動作逾時故障，按 reset 解除'],
};
const LEVELS = { sp: { 'BM-14': [300, 500, 800], 'BM-15': [10, 40, 60, 95] }, man_out: { 'BM-15': [0, 30, 100] }, svc_interval: { 'BM-30': [10, 20] }, temp: { 'E-12': [20, 30, 31, 40] } };

const rng = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

let plc;
beforeAll(() => {
  plc = startPlc();
});
afterAll(() => plc?.stop());

describe('參考解不管怎麼按都不會被判成異常', () => {
  it.each(Object.keys(RIGS))('%s', async (id) => {
    const rand = rng(Number(process.env.RIG_SEED ?? 1));
    const loop = await closedLoop(plc, id);
    const operated = loop.inputs.filter((v) => !loop.machine.sensors.includes(v.name));
    const log = [];
    let t = 0;
    const found = [];
    const blamed = new Set();
    loop.onScan = (_, text) => {
      if (loop.warnings.size > found.length) found.push(`${text}（操作：${log.slice(-6).join('、')}）`);
      if (process.env.RIG_STRICT && BLAME.test(text) && !blamed.has(text)) blamed.add(text) && console.log(`${id} ${text}（操作：${log.slice(-6).join('、')}）`);
    };
    while (t < Number(process.env.RIG_SECONDS ?? 40)) {
      const v = operated[Math.floor(rand() * operated.length)];
      if (rand() < 0.04) {
        await loop.reload();
        log.push(`${t.toFixed(1)}s 重新載入`);
      } else if (v) {
        const next = v.type === 'BOOL' ? !loop.given[v.name] : LEVELS[v.name][id][Math.floor(rand() * LEVELS[v.name][id].length)];
        loop.given[v.name] = next;
        log.push(`${t.toFixed(1)}s ${v.name}=${next}`);
      }
      const hold = rand() < 0.5 ? 0.1 + rand() * 0.6 : rand() * 7;
      await loop.scan(hold);
      t += hold;
    }
    expect(found.filter((f) => !(ALARMS[id] ?? []).some((a) => f.startsWith(a)))).toEqual([]);
  }, 120000);
});

describe('手動亂切感測器，再交還給機台，畫面都不會壞', () => {
  it.each(Object.keys(RIGS))('%s', async (id) => {
    const rand = rng(Number(process.env.RIG_SEED ?? 1) + 1000);
    const loop = await closedLoop(plc, id);
    loop.onScan = (prev, text) => {
      expect(text).not.toBe('');
      expect(text).not.toMatch(/undefined|NaN|null/);
      const g = RIGS[id].view.draw(blend(prev, loop.s, 0.5, loop.machine.smooth));
      expect(g.faces.every((f) => !f.d.includes('NaN')), '畫面座標不能是 NaN').toBe(true);
      expect(g.tags.every((t) => Number.isFinite(t.ax + t.ay)), '標籤座標要是數字').toBe(true);
    };
    for (let n = 0; n < Number(process.env.RIG_SECONDS ?? 40) / 2; n++) {
      const manual = n % 8 > 2;
      const v = loop.inputs[Math.floor(rand() * loop.inputs.length)];
      const range = { TOD: 86_400_000, REAL: 120 }[v.type] ?? 1200;
      loop.given[v.name] = v.type === 'BOOL' ? rand() < 0.5 : Math.round(rand() * range * 1.1 - range * 0.05);
      if (v.type === 'TOD') loop.given[v.name] = Math.max(0, Math.min(86_399_000, loop.given[v.name]));
      await loop.scan(rand() * 2, {}, manual);
    }
  }, 120000);
});
