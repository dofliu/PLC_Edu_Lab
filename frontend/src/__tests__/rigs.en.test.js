/**
 * 英文版：每一份過關劇本用英文題庫和英文訊息再演一遍。
 * 劇本用機台狀態的中文原文判斷進度，所以兩種語言應該走同一條路；畫面上不能留下中文。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { useLang } from '../i18n';

await useLang('en'); // 要在機台模組載入之前：最上層的文字只會算一次
const { RIGS } = await import('../iso/rigs');
const { direct } = await import('../iso/show');
const { SHOWS } = await import('../iso/shows');
const { closedLoop, startPlc } = await import('./closedLoop');

const CJK = /[\u3000-\u303f\u3400-\u9fff\uff00-\uffef]/;

let plc;
beforeAll(() => {
  plc = startPlc();
});
afterAll(() => plc?.stop());

describe('英文版的過關劇本', () => {
  it.each(Object.entries(SHOWS))('%s', async (id, steps) => {
    expect(steps.map((s) => s.say).filter((say) => CJK.test(say)), '旁白還有中文').toEqual([]);
    const loop = await closedLoop(plc, id);
    const director = direct(steps);
    let texts = [];
    loop.onScan = (_, text) => texts.push(text);
    let felt = 0;
    while (!director.done && felt < 180) {
      // 機台照劇本排的倍率走（和中文版一樣）；觀眾感覺到的時間要算上讀英文旁白時放慢的部分
      const { rate, speed } = director;
      const dt = loop.tick * Math.max(1, rate);
      texts = [];
      await loop.scan(dt, director.cue() ?? {});
      director.advance(dt, texts);
      felt += dt / speed;
    }
    expect(director.missed.map((i) => steps[i].say), `等不到狀態：${loop.texts.join(' → ')}`).toEqual([]);
    expect([...loop.warnings]).toEqual([]);
    expect([...loop.shown].filter((x) => CJK.test(x)), '機台狀態還有中文').toEqual([]);
    expect(felt).toBeGreaterThan(9);
    expect(felt).toBeLessThan(60);
    expect(RIGS[id]).toBeTruthy();
  }, 60000);
});
