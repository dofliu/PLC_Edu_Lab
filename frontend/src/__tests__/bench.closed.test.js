/**
 * 實習台和真正的 PLC 執行環境跑閉迴路：沙盒的預設程式，以及學生自己宣告、大小寫混用的點位。
 * 執行前要先打包執行環境：python3 tools/pack_core.py --plc-st-root <PLC_ST_Auto 路徑>
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { rigFor } from '../iso/rigs';
import { pointsOf } from '../utils/points';
import { startPlc } from './closedLoop';

const { machine, view } = rigFor();
let plc;
beforeAll(() => {
  plc = startPlc();
});
afterAll(() => plc.stop());

/** 和工作台相同的順序：編譯 → 載入 → 照點位表擺設備 → 每次掃描後機台前進 */
async function bench(source) {
  const { ldResult } = await plc.call('compile.st', { source, wantLd: true });
  const variables = ldResult.ldIr.variables;
  const { schema, state } = await plc.call('sim.load', { source, scanMs: 100, pfIds: [] });
  const s = machine.init();
  machine.wire(s, pointsOf(schema, variables));
  const b = {
    s,
    variables,
    state,
    async scan(seconds, setInputs = {}) {
      for (let i = 0; i < Math.round(seconds * 10); i++) {
        b.state = (await plc.call('sim.step', { cycles: 1, setInputs })).state;
        machine.advance(s, 0.1, b.state.vars, true, b.state.fbs);
        expect(view.draw(s).faces.length).toBeGreaterThan(20);
      }
      return machine.status(s, b.state.vars).text;
    },
  };
  return b;
}

const SANDBOX = `PROGRAM SandboxMain
VAR_INPUT
  start : BOOL;  (* 啟動按鈕 *)
  stop : BOOL;  (* 停止按鈕 *)
END_VAR
VAR_OUTPUT
  motor : BOOL;  (* 馬達輸出 *)
  run_lamp : BOOL;  (* 延時指示燈 *)
END_VAR
VAR
  t1 : TON;  (* 延時計時器 *)
END_VAR
motor := (start OR motor) AND NOT stop;
t1(IN := motor, PT := T#2s);
run_lamp := t1.Q;
END_PROGRAM`;

describe('實習台接上真正的執行環境', () => {
  it('沙盒預設程式：按 start 馬達轉，2 秒後燈亮，按 stop 全部停下', async () => {
    const b = await bench(SANDBOX);
    expect(b.s.outs.map((o) => o.kind)).toEqual(['motor', 'lamp']);
    expect(await b.scan(0.3)).toBe('輸出都是 FALSE');
    expect(await b.scan(0.3, { start: true })).toBe('motor 運轉，t1 計時中');
    expect(await b.scan(1, { start: false })).toBe('motor 運轉，t1 計時中');
    expect(b.s.blocks[0]).toMatchObject({ goal: 2, busy: true });
    expect(b.s.blocks[0].now).toBeGreaterThan(1);
    expect(await b.scan(1.2)).toBe('motor 運轉，run_lamp 亮');
    expect(b.s.blocks[0]).toMatchObject({ now: 2, goal: 2, busy: false, q: true });
    expect(b.s.outs[0].a).toBeGreaterThan(10);
    expect(await b.scan(0.3, { stop: true })).toBe('輸出都是 FALSE');
  });

  it('大小寫混用、說明寫在註解：設備、名稱、計數與數值都對得起來', async () => {
    const b = await bench(`PROGRAM Mixed
VAR_INPUT
  Go : BOOL;  (* 啟動選擇開關 *)
  Coin : BOOL; // 投幣脈波
  SetPoint : INT := 4;
END_VAR
VAR_OUTPUT
  Q1 : BOOL;  (* 抽水泵浦 *)
  Q2 : BOOL;  (* 滿水警報燈 *)
  Total : INT;
END_VAR
VAR
  Cnt : CTU;
  Hold : TOF;
END_VAR
Q1 := Go;
Cnt(CU := Coin, PV := 2);
Hold(IN := Go, PT := T#500ms);
Q2 := Cnt.Q;
Total := SetPoint * 3 + Cnt.CV;
END_PROGRAM`);
    expect(b.variables.map((v) => v.comment)).toEqual(['啟動選擇開關', '投幣脈波', '', '抽水泵浦', '滿水警報燈', '', '', '']);
    expect(b.s.outs.map((o) => [o.name, o.kind])).toEqual([['Q1', 'pump'], ['Q2', 'beacon'], ['Total', 'number']]);
    expect(b.s.ins.map((i) => [i.name, i.knob])).toEqual([['Go', true], ['Coin', false], ['SetPoint', false]]);

    const io = b.state.inputImage;
    const [go, coin] = Object.keys(io);
    expect(await b.scan(0.3, { [go]: true })).toBe('Q1 運轉');
    expect(b.s.outs[2].text).toBe('12');
    for (let i = 0; i < 2; i++) {
      await b.scan(0.2, { [coin]: true });
      await b.scan(0.2, { [coin]: false });
    }
    expect(b.s.blocks[0]).toMatchObject({ name: 'Cnt', now: 2, goal: 2, q: true });
    expect(b.s.outs[1].on).toBe(true);
    expect(b.s.outs[2].text).toBe('14');
    expect(view.draw(b.s).tags.map((t) => t.text)).toEqual(expect.arrayContaining(['Q1', 'Q2', 'Total 14', 'Go', 'Coin', 'SetPoint 4', 'Cnt', 'Hold']));
    // 放開之後 TOF 還保持 0.5 秒
    expect(await b.scan(0.2, { [go]: false })).toBe('Q2 亮，Hold 計時中');
    expect(await b.scan(0.6)).toBe('Q2 亮');
  });
});
