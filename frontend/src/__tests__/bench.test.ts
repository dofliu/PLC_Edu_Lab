import { describe, expect, it } from 'vitest';
import type { Tag } from '../iso/engine';
import { blend, type Machine, type Point } from '../iso/machine';
import { placeTags } from '../iso/paint';
import { RIGS, rigFor } from '../iso/rigs';
import type { PlcVariable, SimFbState, SimSchemaVar } from '../types/plc';
import { describeDevice } from '../utils/ioDevice';
import { commentsOf, pointsOf } from '../utils/points';

/** 實習台的狀態，只列出測試會看的欄位 */
interface Bench {
  outs: { id: string; name: string; kind: string; on: boolean; text: string; a: number; pos: number; color: string }[];
  ins: { id: string; knob: boolean; on: boolean; text: string }[];
  blocks: { id: string; now: number; goal: number; busy: boolean; q: boolean }[];
}

const rig = rigFor();
const machine = rig.machine as Machine<Bench>;
const point = (name: string, section: string, type = 'BOOL', comment = ''): Point => ({ id: name.toLowerCase(), name, type, section, comment });
const SANDBOX = [
  point('start', 'input', 'BOOL', '啟動按鈕'),
  point('stop', 'input', 'BOOL', '停止按鈕'),
  point('motor', 'output', 'BOOL', '馬達輸出'),
  point('run_lamp', 'output', 'BOOL', '延時指示燈'),
  point('t1', 'local', 'TON', '延時計時器'),
];
const wired = (points: Point[]) => {
  const s = machine.init();
  machine.wire!(s, points);
  return s;
};
const texts = (s: Bench) => rig.view.draw(s).tags.map((t) => t.text);
const run = (s: Bench, seconds: number, vars: Record<string, unknown>, fbs: Record<string, SimFbState> = {}) => {
  for (let i = 0; i < Math.round(seconds / 0.1); i++) machine.advance(s, 0.1, vars, true, fbs);
  return machine.status(s, vars);
};

describe('輸出點位接的是哪一種設備', () => {
  const kind = (name: string, comment = '', type = 'BOOL') => describeDevice(name, type, comment).kind;

  it('看名稱', () => {
    const cases: Record<string, string> = {
      motor: 'motor',
      Motor2: 'motor',
      fwd: 'motor',
      pump1: 'pump',
      fan_run: 'fan',
      conv_run: 'conveyor',
      fill_valve: 'valve',
      heater: 'heater',
      cyl_ext: 'cylinder',
      door_open: 'door',
      gate: 'gate',
      buzzer: 'horn',
      run_lamp: 'lamp',
      RunLamp: 'lamp',
      green_light: 'lamp',
      alarm: 'beacon',
      alarm_lamp: 'beacon',
      motor_fault: 'beacon',
      y0: 'relay',
      out_3: 'relay',
    };
    for (const [name, want] of Object.entries(cases)) expect(kind(name), name).toBe(want);
  });

  it('名稱看不出來時看說明；兩種都提到時，擺比較具體的那一個', () => {
    expect(kind('q1', '進水閥')).toBe('valve');
    expect(kind('q2', '抽水泵浦')).toBe('pump');
    expect(kind('q3', '風扇馬達')).toBe('fan');
    expect(kind('q4', '馬達運轉燈')).toBe('lamp');
    expect(kind('q5', '過載警報燈')).toBe('beacon');
    expect(kind('q6', '蜂鳴器')).toBe('horn');
    expect(kind('q7')).toBe('relay');
  });

  it('不會把別的字裡面剛好出現的字母認成設備', () => {
    expect(kind('called')).toBe('relay');
    expect(kind('lightning')).toBe('relay');
    expect(kind('fanout')).toBe('relay');
  });

  it('數值輸出用顯示器；逆轉的輸出往反方向轉', () => {
    expect(kind('motor_speed', '', 'INT')).toBe('number');
    expect(kind('level', '水位', 'REAL')).toBe('number');
    expect(describeDevice('rev', 'BOOL').dir).toBe(-1);
    expect(describeDevice('m_fwd', 'BOOL').dir).toBe(1);
    expect(describeDevice('q', 'BOOL', '逆轉接觸器').dir).toBe(-1);
  });

  it('燈的顏色看名稱或說明，警報預設紅色', () => {
    expect(describeDevice('red_lamp', 'BOOL').color).toBe('#E5432D');
    expect(describeDevice('lamp1', 'BOOL', '黃燈').color).toBe('#F2B21B');
    expect(describeDevice('run_lamp', 'BOOL').color).toBe('#19C37D');
    expect(describeDevice('alarm', 'BOOL').color).toBe('#E5432D');
  });
});

describe('實習台', () => {
  it('沙盒和沒有專屬機台的題號都用實習台，題庫裡的題目仍用自己的機台', () => {
    expect(rigFor('SANDBOX')).toBe(rig);
    expect(rigFor('X-99')).toBe(rig);
    expect(Object.values(RIGS)).not.toContain(rig);
    expect(rigFor('B-01')).toBe(RIGS['B-01']);
  });

  it('預設範本：兩顆按鈕、一台馬達、一盞燈、一個計時器', () => {
    const s = wired(SANDBOX);
    expect(s.outs.map((o) => o.kind)).toEqual(['motor', 'lamp']);
    expect(s.ins.map((i) => i.knob)).toEqual([false, false]);
    expect(texts(s).sort()).toEqual(['motor', 'run_lamp', 'start', 'stop', 't1']);
    expect(machine.status(s, {})).toEqual({ tone: 'off', text: '輸出都是 FALSE' });

    const timing = { t1: { type: 'TON', Q: false, IN: true, ET: 500, PT: 2000 } };
    expect(run(s, 0.5, { start: true, motor: true, run_lamp: false }, timing)).toEqual({ tone: 'on', text: 'motor 運轉，t1 計時中' });
    expect(s.outs[0].a).toBeGreaterThan(0);
    expect(s.blocks[0]).toMatchObject({ now: 0.5, goal: 2, busy: true, q: false });

    const done = { t1: { type: 'TON', Q: true, IN: true, ET: 2000, PT: 2000 } };
    expect(run(s, 0.2, { motor: true, run_lamp: true }, done).text).toBe('motor 運轉，run_lamp 亮');
    expect(s.blocks[0]).toMatchObject({ busy: false, q: true });
    expect(rig.view.draw(s).faces.length).toBeGreaterThan(100);
  });

  it('TOF 與 TP 在輸出還保持的那段時間算計時中', () => {
    const s = wired([point('y', 'output'), point('off_delay', 'local', 'TOF'), point('pulse', 'local', 'TP'), point('c1', 'local', 'CTU')]);
    const fbs = (tof: Partial<SimFbState>, tp: Partial<SimFbState>) => ({
      off_delay: { type: 'TOF', ET: 0, PT: 3000, ...tof },
      pulse: { type: 'TP', ET: 0, PT: 1000, ...tp },
      c1: { type: 'CTU', Q: false, CV: 2, PV: 5 },
    });
    expect(run(s, 0.1, {}, fbs({ IN: true, Q: true }, { IN: false, Q: false })).text).toBe('輸出都是 FALSE');
    expect(run(s, 0.1, {}, fbs({ IN: false, Q: true, ET: 400 }, { IN: true, Q: true, ET: 400 })).text).toBe('2 個計時器計時中');
    expect(run(s, 0.1, {}, fbs({ IN: false, Q: false }, { IN: true, Q: false })).text).toBe('輸出都是 FALSE');
    expect(s.blocks[2]).toMatchObject({ now: 2, goal: 5, busy: false });
  });

  it('改程式時，名稱沒變的設備留在原地繼續轉；換了名稱就是新的設備', () => {
    const s = wired(SANDBOX);
    run(s, 1, { motor: true });
    const angle = s.outs[0].a;
    machine.wire!(s, [...SANDBOX, point('pump1', 'output')]);
    expect(s.outs.map((o) => [o.name, o.kind])).toEqual([['motor', 'motor'], ['run_lamp', 'lamp'], ['pump1', 'pump']]);
    expect(s.outs[0].a).toBe(angle);

    machine.wire!(s, SANDBOX.map((p) => (p.id === 'motor' ? point('fan1', 'output') : p)));
    expect(s.outs[0]).toMatchObject({ name: 'fan1', kind: 'fan', a: 0, on: false });
    // 同一個名稱改了說明，設備種類跟著換
    machine.wire!(s, [point('fan1', 'output', 'BOOL', '紅色警示燈')]);
    expect(s.outs[0]).toMatchObject({ kind: 'beacon', color: '#E5432D' });
  });

  it('狀態文字：沒有輸出、只有數值、同時很多個', () => {
    expect(machine.status(wired([point('a', 'input')]), {}).text).toBe('這支程式還沒有輸出點位');
    const numbers = wired([point('level', 'output', 'INT'), point('ratio', 'output', 'REAL')]);
    expect(run(numbers, 0.1, { level: 12, ratio: 0.5 })).toEqual({ tone: 'off', text: 'level 是 12' });
    const three = wired(['a', 'b', 'c'].map((n) => point(n, 'output')));
    expect(run(three, 0.1, { a: true, b: true }).text).toBe('a 吸合，b 吸合');
    expect(run(three, 0.1, { a: true, b: true, c: true }).text).toBe('3 個輸出動作中');
  });

  it('數值照型別顯示', () => {
    const s = wired([
      point('n', 'output', 'INT'),
      point('r', 'output', 'REAL'),
      point('wait', 'output', 'TIME'),
      point('clock', 'output', 'TOD'),
      point('msg', 'output', 'STRING'),
      point('sp', 'input', 'INT'),
    ]);
    run(s, 0.1, { n: 7, r: 1.2345600128173828, wait: 1500, clock: 27382000, msg: 'a very long message', sp: 60 });
    expect(s.outs.map((o) => o.text)).toEqual(['7', '1.23', '1.5 s', '07:36:22', 'a very lo…']);
    expect(s.ins[0].text).toBe('60');
    expect(texts(s)).toEqual(expect.arrayContaining(['n 7', 'sp 60']));
  });

  it('點位再多也畫得出來，放不下的收進燈號板', () => {
    const many = [
      ...Array.from({ length: 30 }, (_, i) => point(`out_${i}`, 'output', i % 7 === 6 ? 'INT' : 'BOOL')),
      ...Array.from({ length: 20 }, (_, i) => point(`in_${i}`, 'input', i % 5 === 4 ? 'REAL' : 'BOOL')),
      ...Array.from({ length: 11 }, (_, i) => point(`tm${i}`, 'local', i % 2 ? 'CTU' : 'TON')),
    ];
    const s = wired(many);
    const all = Object.fromEntries(many.map((p) => [p.id, p.type === 'BOOL' ? true : 3]));
    expect(run(s, 0.3, all).text).toBe('26 個輸出動作中');
    const g = rig.view.draw(s);
    expect(g.faces.length).toBeLessThan(2500);
    expect(g.texts.map((t) => t.text)).toContain('還有 18 個');
    // 8 個計時器、5 台設備、12 顆輸入
    expect(g.tags).toHaveLength(25);
    expect(g.tags.filter((t) => t.minor)).toHaveLength(20);
    for (const f of g.faces) expect(f.d).not.toMatch(/NaN|Infinity/);
    for (const t of g.tags) expect(Number.isFinite(t.ax + t.ay)).toBe(true);
  });

  it('一到八個輸出、有沒有計時器，每一種排法都不會把設備疊在一起', () => {
    for (let n = 0; n <= 9; n++) {
      for (const timers of [0, 1, 5]) {
        const s = wired([
          ...Array.from({ length: n }, (_, i) => point(`q${i}`, 'output')),
          ...Array.from({ length: timers }, (_, i) => point(`t${i}`, 'local', 'TON')),
          point('a', 'input'),
        ]);
        const g = rig.view.draw(s);
        const spots = g.tags.filter((t) => /^q\d$/.test(t.text)).map((t) => `${Math.round(t.ax)},${Math.round(t.ay)}`);
        expect(new Set(spots).size, `${n} 個輸出、${timers} 個計時器`).toBe(spots.length);
        for (const f of g.faces) expect(f.d).not.toMatch(/NaN|Infinity/);
      }
    }
  });

  it('兩次掃描之間，轉動和行程補成平滑動作；燈號直接換', () => {
    const s = wired([point('motor', 'output'), point('cyl', 'output')]);
    const prev = structuredClone(s);
    run(s, 0.1, { motor: true, cyl: true });
    const mid = blend(prev, s, 0.5, machine.smooth);
    expect(mid.outs[0].a).toBeCloseTo(s.outs[0].a / 2);
    expect(mid.outs[1].pos).toBeCloseTo(s.outs[1].pos / 2);
    expect(mid.outs[0].on).toBe(true);
  });

  it('減少動態時：訊號或數值變了才換畫面，馬達轉了多少不算', () => {
    const s = wired([...SANDBOX, point('n', 'output', 'INT')]);
    const sig = () => machine.signature!(s);
    run(s, 0.1, { motor: true, n: 1 }, { t1: { type: 'TON', Q: false, IN: true, ET: 100, PT: 2000 } });
    const first = sig();
    run(s, 0.3, { motor: true, n: 1 }, { t1: { type: 'TON', Q: false, IN: true, ET: 400, PT: 2000 } });
    expect(sig()).toBe(first);
    run(s, 0.1, { motor: true, n: 2 });
    expect(sig()).not.toBe(first);
    const second = sig();
    run(s, 0.1, { motor: true, n: 2, start: true });
    expect(sig()).not.toBe(second);
  });
});

describe('點位表', () => {
  const variables: PlcVariable[] = [
    { name: 'Start', type: 'BOOL', dir: 'VAR_INPUT', comment: '啟動按鈕' },
    { name: 'Pump1', type: 'BOOL', dir: 'VAR_OUTPUT', comment: '抽水' },
    { name: 't1', type: 'TON', dir: 'VAR' },
  ];
  const schema = (name: string, type: string, section: string): SimSchemaVar => ({ name, type, section, retain: false, const: false });

  it('程式還沒跑起來時照宣告，跑起來之後以執行環境為準，名稱和說明用學生寫的', () => {
    expect(pointsOf([], variables)).toEqual([
      { id: 'start', name: 'Start', type: 'BOOL', section: 'input', comment: '啟動按鈕' },
      { id: 'pump1', name: 'Pump1', type: 'BOOL', section: 'output', comment: '抽水' },
      { id: 't1', name: 't1', type: 'TON', section: 'local', comment: '' },
    ]);
    const live = pointsOf([schema('pump1', 'BOOL', 'output'), schema('extra', 'INT', 'output')], variables);
    expect(live).toEqual([
      { id: 'pump1', name: 'Pump1', type: 'BOOL', section: 'output', comment: '抽水' },
      { id: 'extra', name: 'extra', type: 'INT', section: 'output', comment: '' },
    ]);
  });

  it('說明用原本的名稱或小寫名稱都查得到', () => {
    const comments = commentsOf(variables);
    expect([comments.get('Start'), comments.get('start'), comments.get('t1'), comments.get('none')]).toEqual(['啟動按鈕', '啟動按鈕', '', undefined]);
  });
});

describe('標籤太擠時', () => {
  // 等寬字：每個字大約是字級的 0.6 倍寬
  const ctx = {
    font: '',
    measureText(this: { font: string }, t: string) {
      return { width: t.length * parseFloat(/([\d.]+)px/.exec(this.font)![1]) * 0.6 };
    },
  } as unknown as CanvasRenderingContext2D;
  const tag = (i: number, minor: boolean): Tag => ({ ax: 100 + i * 30, ay: 200, dx: 0, dy: -30, text: `point_${i}`, on: false, tone: 'ok', minor });
  const tags = (n: number) => Array.from({ length: n }, (_, i) => tag(i, i % 2 === 1));

  it('小畫面先省略不重要的；畫面夠大或標籤不多就全部留著', () => {
    // 手機：360 px 寬的舞台，一個螢幕像素是 2.33 個畫面單位
    expect(placeTags(ctx, tags(14), 840, 420, 840 / 360).map((b) => b.tag.minor)).toEqual(Array(7).fill(false));
    expect(placeTags(ctx, tags(4), 840, 420, 840 / 360)).toHaveLength(4);
    expect(placeTags(ctx, tags(14), 640, 420, 640 / 560)).toHaveLength(14);
  });
});
