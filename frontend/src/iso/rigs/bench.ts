/**
 * 實習台：沒有專屬機台的程式（自由沙盒）就用它。
 * 前排是輸入點位的按鈕與旋鈕，中間是 PLC，後排依輸出點位的名稱與說明擺上對應的設備。
 */
import { clamp, darken, lighten, mix, type Iso, type Vec3 } from '../engine';
import type { Machine, Point, StageStatus, Vars } from '../machine';
import { C, T, bar, beacon, beltX, bin, button, crate, fan, motorX, panel, pipe, pump, pusherX, roundLamp, selector, sound, stage, stream, wheelX } from '../parts';
import { toward, wrap, type Rig } from '../rig';
import type { SimFbState } from '../../types/plc';
import { DEVICE_VERB, describeDevice, type Device } from '../../utils/ioDevice';
import { clockText, describeControl, isClock } from '../../utils/ioStation';
import { tr } from '../../i18n';

interface Output extends Device {
  id: string;
  name: string;
  type: string;
  on: boolean;
  text: string;
  /** 轉過的角度或輸送帶走過的距離 */
  a: number;
  w: number;
  /** 行程 0–1：推桿、門、柵欄、加熱器的溫度 */
  pos: number;
}

interface Input {
  id: string;
  name: string;
  type: string;
  knob: boolean;
  color: string;
  on: boolean;
  text: string;
}

interface Block {
  id: string;
  name: string;
  type: string;
  /** 目前值與設定值。計時器以秒計，計數器以次計 */
  now: number;
  goal: number;
  /** 正在計時 */
  busy: boolean;
  q: boolean;
}

interface Bench {
  t: number;
  outs: Output[];
  ins: Input[];
  blocks: Block[];
}

const WIRE = '#A79A78';
const TIMERS = /^(TON|TOF|TP)$/;
const COUNTERS = /^(CTU|CTD|CTUD)$/;

/** 後排最多幾格；放不下的輸出收進燈號板 */
const MAX_CELLS = 8;
const PER_BOARD = 4;
/** 前排最多幾顆；再多的只出現在下方的操作盒 */
const MAX_INPUTS = 12;
const ON_BOARD = 8;

const TONE = { go: C.green, stop: C.red, reset: C.blue, trip: C.orange, plain: C.teal } as const;

function show(value: unknown, type: string): string {
  if (typeof value === 'string') return value.length > 10 ? `${value.slice(0, 9)}…` : value || '—';
  if (Array.isArray(value)) return show(`[${value.join(',')}]`, type);
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (typeof value !== 'number') return '0';
  if (isClock(type)) return clockText(value);
  if (/^L?TIME$/i.test(type)) return `${(value / 1000).toFixed(1)} s`;
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

function wire(s: Bench, points: readonly Point[]) {
  // 同一個點位沿用原本的設備，改程式時馬達不會從頭開始轉
  const old = new Map(s.outs.map((o) => [o.id, o]));
  s.outs = points
    .filter((p) => p.section === 'output')
    .map((p) => {
      const d = describeDevice(p.name, p.type, p.comment);
      const was = old.get(p.id);
      const kept = was?.kind === d.kind ? was : { on: false, text: show(undefined, p.type), a: 0, w: 0, pos: 0 };
      return { ...kept, ...d, id: p.id, name: p.name, type: p.type };
    });
  s.ins = points
    .filter((p) => p.section === 'input')
    .map((p) => {
      const c = describeControl(p.name, p.comment);
      return { id: p.id, name: p.name, type: p.type, knob: p.type === 'BOOL' && c.kind === 'switch' && c.tone !== 'trip', color: TONE[c.tone], on: false, text: show(undefined, p.type) };
    });
  s.blocks = points
    .filter((p) => TIMERS.test(p.type) || COUNTERS.test(p.type))
    .map((p) => ({ id: p.id, name: p.name, type: p.type, now: 0, goal: 0, busy: false, q: false }));
}

const SPEED: Partial<Record<Device['kind'], number>> = { motor: 8, fan: 12, pump: 9, conveyor: 1.1 };

function advance(s: Bench, dt: number, vars: Vars, _auto: boolean, fbs: Record<string, SimFbState> = {}) {
  s.t += dt;
  for (const o of s.outs) {
    o.on = vars[o.id] === true;
    o.text = show(vars[o.id], o.type);
    const top = SPEED[o.kind];
    if (top) {
      o.w = toward(o.w, o.on ? top * o.dir : 0, dt * top * (o.on ? 2.2 : 1.1));
      o.a += o.w * dt;
    }
    o.pos = toward(o.pos, o.on ? 1 : 0, dt / (o.kind === 'heater' ? 1.6 : o.kind === 'cylinder' ? 0.4 : 0.8));
  }
  for (const i of s.ins) {
    i.on = vars[i.id] === true;
    i.text = show(vars[i.id], i.type);
  }
  for (const b of s.blocks) {
    const fb = fbs[b.id];
    if (!fb) continue;
    b.q = Boolean(fb.Q);
    if (TIMERS.test(b.type)) {
      b.now = (fb.ET ?? 0) / 1000;
      b.goal = (fb.PT ?? 0) / 1000;
      b.busy = b.type === 'TON' ? Boolean(fb.IN) && !b.q : b.type === 'TOF' ? !fb.IN && b.q : b.q;
    } else {
      b.now = fb.CV ?? 0;
      b.goal = fb.PV ?? 0;
    }
  }
}

function status(s: Bench): StageStatus {
  if (s.outs.length === 0) return { tone: 'off', text: tr('這支程式還沒有輸出點位') };
  const parts: string[] = [];
  const active = s.outs.filter((o) => o.on);
  if (active.length > 2) parts.push(tr('{0} 個輸出動作中', active.length));
  else for (const o of active) if (o.kind !== 'number') parts.push(`${o.name} ${DEVICE_VERB[o.kind]}`);
  const timing = s.blocks.filter((b) => b.busy);
  if (timing.length) parts.push(timing.length > 1 ? tr('{0} 個計時器計時中', timing.length) : tr('{0} 計時中', timing[0].name));
  if (parts.length) return { tone: 'on', text: parts.join(tr('，')) };
  const digital = s.outs.some((o) => o.kind !== 'number');
  return { tone: 'off', text: digital ? tr('輸出都是 FALSE') : tr('{0} 是 {1}', s.outs[0].name, s.outs[0].text) };
}

/* ---------- 畫面 ---------- */

/** 每一格的寬與深，以及設備底座 */
const CW = 3.4;
const CD = 2.8;
const PAD_W = 3;
const PAD_D = 1.9;

function pad(g: Iso, x: number, y: number, on: boolean) {
  g.shade(x, y, PAD_W, PAD_D, 1.2, 0.12);
  g.box(x, y, 0, PAD_W, PAD_D, 0.16, C.dark, '#51606A');
  g.poly([[x, y + PAD_D + 0.01, 0.02], [x + PAD_W, y + PAD_D + 0.01, 0.02], [x + PAD_W, y + PAD_D + 0.01, 0.14], [x, y + PAD_D + 0.01, 0.14]], on ? '#2BD98F' : '#2A353B');
}

/** 畫一台設備，回傳標籤要指的位置。x、y 是底座的左後角 */
function device(g: Iso, o: Output, x: number, y: number, t: number): Vec3 {
  const cx = x + PAD_W / 2;
  switch (o.kind) {
    case 'motor': {
      const [ax, ay, az] = motorX(g, x + 0.1, y + 0.35, 0.5, C.teal, 0.16);
      wheelX(g, ax - 0.12, ay, az, 0.78, o.a, C.yellow, 0.22);
      return [x + 1.2, y + 0.9, 1.9];
    }
    case 'fan':
      g.box(cx - 0.55, y + 0.5, 0.16, 1.1, 0.9, 0.18, C.ink);
      g.box(cx - 0.13, y + 0.75, 0.34, 0.26, 0.26, 1, C.steel);
      fan(g, 'y', cx, y + 1.1, 1.75, 1.05, o.a, C.teal, 5);
      return [cx, y + 1.1, 2.75];
    case 'pump':
      pipe(g, [[x + 0.6, y + 0.95, 1.2], [x + 0.6, y + 0.95, 2.3], [x + 2.7, y + 0.95, 2.3]], o.on, t);
      pump(g, x + 0.2, y + 0.3, o.a, o.on, C.teal, 0.98);
      return [x + 1.5, y + 0.95, 2.4];
    case 'conveyor': {
      beltX(g, x + 0.05, y + 0.35, 2.9, 1.2, 1.05, o.a);
      [0, 1.4]
        .map((k) => wrap(o.a + k, 2.8))
        .sort((a, b) => a - b)
        .forEach((k) => k > 0.3 && k < 2.6 && crate(g, x + 0.05 + k, y + 0.95, 1.05, 0.6));
      return [cx, y + 0.95, 1.5];
    }
    case 'valve': {
      g.box(x + 0.35, y + 0.85, 0.16, 0.2, 0.2, 1.4, C.steel);
      bin(g, x + 1.95, y + 0.5, 0.95, 0.95, 0.6, C.blue, undefined, 0.16);
      if (o.on) stream(g, x + 2.42, y + 0.95, 1.55, 0.35, t);
      pipe(g, [[x, y + 0.95, 1.7], [x + 2.42, y + 0.95, 1.7], [x + 2.42, y + 0.95, 1.4]], o.on, t);
      g.box(x + 0.95, y + 0.65, 1.42, 0.6, 0.6, 0.56, C.steel);
      g.cyl('z', x + 1.25, y + 0.95, 1.98, 0.36, 0.42, o.on ? C.green : C.red, { n: 8 });
      if (o.on) g.dot(x + 1.25, y + 0.95, 2.2, 0.8, C.green, 0.24);
      return [x + 1.25, y + 0.95, 2.4];
    }
    case 'heater': {
      const glow = mix('#5B3A34', '#FF8A3C', o.pos);
      g.box(x + 0.45, y + 0.3, 0.16, 2.1, 1.2, 1.8, C.silver);
      const Y = y + 1.51;
      g.poly([[x + 0.68, Y, 0.45], [x + 2.32, Y, 0.45], [x + 2.32, Y, 1.7], [x + 0.68, Y, 1.7]], C.ink);
      [0.7, 1.07, 1.44].forEach((z) => g.line([[x + 0.85, Y + 0.01, z], [x + 2.15, Y + 0.01, z]], glow, 0.13));
      if (o.pos > 0.05) g.dot(cx, Y, 1.07, 1.25, '#FF8A3C', 0.26 * o.pos);
      return [cx, y + 0.9, 1.96];
    }
    case 'cylinder':
      g.box(x + 0.1, y + 0.55, 0.16, 1.5, 0.8, 0.5, C.steel);
      pusherX(g, x + 0.1, y + 0.95, 1.1, clamp(o.pos, 0, 1), 0.85, o.on, 1.35, 0.9);
      return [x + 0.8, y + 0.95, 1.55];
    case 'door': {
      const Y = y + 0.9;
      g.box(x + 0.2, Y - 0.12, 0.16, 0.2, 0.24, 2.5, C.steel);
      g.poly([[x + 0.4, Y, 0.16], [x + 2.6, Y, 0.16], [x + 2.6, Y, 2.5], [x + 0.4, Y, 2.5]], '#2A353B');
      const w = 1.1 * (1 - 0.86 * o.pos);
      const leaf = (a: number, b: number) => {
        g.poly([[a, Y + 0.05, 0.2], [b, Y + 0.05, 0.2], [b, Y + 0.05, 2.5], [a, Y + 0.05, 2.5]], '#8FC1CE');
        g.outline([[a, Y + 0.05, 0.2], [b, Y + 0.05, 0.2], [b, Y + 0.05, 2.5], [a, Y + 0.05, 2.5]], C.white, 2);
      };
      leaf(x + 0.4, x + 0.4 + w);
      leaf(x + 2.6 - w, x + 2.6);
      g.box(x + 2.6, Y - 0.12, 0.16, 0.2, 0.24, 2.5, C.steel);
      g.box(x + 0.2, Y - 0.14, 2.5, 2.6, 0.32, 0.3, C.yellow);
      return [cx, Y, 2.8];
    }
    case 'gate': {
      const a = o.pos * 1.25;
      const from: Vec3 = [x + 0.5, y + 1.05, 1.15];
      const tip: Vec3 = [from[0] + Math.cos(a) * 2.35, from[1], from[2] + Math.sin(a) * 2.35];
      g.box(x + 0.2, y + 0.6, 0.16, 0.6, 0.5, 1.25, C.yellow);
      g.line([from, tip], C.red, 0.2);
      g.line([from, tip], C.white, 0.09, { da: [8, 10] });
      return [from[0], from[1], 1.5];
    }
    case 'horn':
      g.box(cx - 0.12, y + 0.7, 0.16, 0.24, 0.24, 1.2, C.steel);
      g.box(cx - 0.5, y + 0.5, 1.3, 1, 0.55, 0.9, C.red);
      g.cyl('y', cx, y + 1.05, 1.75, 0.36, 0.3, C.cream, { n: 10, cap: C.ink });
      if (o.on) sound(g, 'y', cx, y + 1.4, 1.75, 0.5, t, C.red);
      return [cx, y + 0.8, 2.25];
    case 'beacon':
      g.box(cx - 0.5, y + 0.45, 0.16, 1, 1, 1.1, C.ink);
      beacon(g, cx, y + 0.95, 1.26, o.color, o.on, 0.46);
      return [cx, y + 0.95, 2.05];
    case 'lamp':
      g.box(cx - 0.12, y + 0.7, 0.16, 0.24, 0.24, 0.9, C.steel);
      g.box(cx - 0.78, y + 0.5, 0.95, 1.56, 0.5, 1.5, C.white);
      roundLamp(g, cx, y + 1, 1.7, 0.52, o.color, o.on);
      return [cx, y + 0.75, 2.45];
    case 'relay': {
      g.box(cx - 0.75, y + 0.5, 0.16, 1.5, 0.8, 1.6, C.white);
      const Y = y + 1.3;
      g.poly([[cx - 0.6, Y + 0.01, 0.35], [cx + 0.6, Y + 0.01, 0.35], [cx + 0.6, Y + 0.01, 1.62], [cx - 0.6, Y + 0.01, 1.62]], C.ink);
      const z = o.on ? 0.72 : 0.92;
      g.box(cx - 0.42, Y + 0.02, z, 0.84, 0.16, 0.3, o.on ? C.green : C.steel);
      g.line([[cx - 0.42, Y + 0.05, 0.55], [cx + 0.42, Y + 0.05, 0.55]], C.silver, 0.1);
      g.lamp(cx, Y + 0.05, 1.42, 0.1, C.green, o.on);
      return [cx, y + 0.9, 1.76];
    }
    case 'number': {
      g.box(x + 0.5, y + 0.8, 0.16, 0.2, 0.2, 0.9, C.steel);
      g.box(x + 2.3, y + 0.8, 0.16, 0.2, 0.2, 0.9, C.steel);
      const size = o.text.length > 5 ? 0.46 : 0.72;
      panel(g, x + 0.15, y + 1.05, 1, 2.7, 1.15, [[o.text, '#FFC94D']], size);
      return [cx, y + 0.95, 2.15];
    }
  }
}

/** 計時器與計數器的看板，一張最多四個 */
function board(g: Iso, blocks: Block[], x: number, y: number): Vec3[] {
  const rows = Math.max(2, blocks.length);
  const h = rows * 0.62 + 0.15;
  g.box(x + 0.4, y + 0.75, 0.16, 0.2, 0.2, 1, C.steel);
  g.box(x + 2.4, y + 0.75, 0.16, 0.2, 0.2, 1, C.steel);
  panel(g, x, y + 1.05, 0.7, PAD_W, h, [], 0.4);
  const step = (h - 0.15) / blocks.length;
  return blocks.map((b, i) => {
    const top = 0.7 + h - 0.08 - i * step;
    const mid = top - step / 2;
    const timer = TIMERS.test(b.type);
    const value = timer ? `${b.now.toFixed(1)}/${b.goal.toFixed(1)} s` : `${b.now}/${b.goal}`;
    const name = b.name.length > 7 ? `${b.name.slice(0, 6)}…` : b.name;
    g.text('y', x + PAD_W / 2, y + 1.07, mid + 0.02, `${name}  ${value}`, 0.29, b.q ? '#2BD98F' : '#FFFFFF');
    bar(g, x + 0.25, y + 1.06, mid - 0.18, PAD_W - 0.5, 0.12, b.goal > 0 ? b.now / b.goal : 0, b.q ? C.green : '#FFB02E');
    return [x + 0.12, y + 1.06, mid];
  });
}

/** 放不下的輸出收成一張燈號板 */
function lampBoard(g: Iso, outs: Output[], x: number, y: number) {
  g.box(x + 0.4, y + 0.75, 0.16, 0.2, 0.2, 0.8, C.steel);
  g.box(x + 2.4, y + 0.75, 0.16, 0.2, 0.2, 0.8, C.steel);
  panel(g, x, y + 1.05, 0.6, PAD_W, 2, [], 0.4);
  const more = outs.length - ON_BOARD;
  outs.slice(0, more > 0 ? ON_BOARD - 1 : ON_BOARD).forEach((o, i) => {
    const px = x + 0.25 + Math.floor(i / 4) * 1.45;
    const z = 2.3 - (i % 4) * 0.45;
    g.lamp(px, y + 1.08, z, 0.09, C.green, o.on);
    const label = o.kind === 'number' ? `${o.name} ${o.text}` : o.name;
    g.text('y', px + 0.68, y + 1.07, z - 0.08, label.length > 8 ? `${label.slice(0, 7)}…` : label, 0.23, '#FFFFFF');
  });
  if (more > 0) g.text('y', x + 0.25 + 1.45 + 0.6, y + 1.07, 2.3 - 3 * 0.45 - 0.08, tr('還有 {0} 個', more + 1), 0.23, '#FFC94D');
}

function stand(g: Iso, i: Input, x: number, y: number): Vec3 {
  const num = i.type !== 'BOOL';
  g.shade(x - 0.4, y, 0.8, 0.6, 1.2, 0.12);
  g.box(x - 0.18, y + 0.12, 0, 0.36, 0.36, 0.7, C.steel);
  if (num) {
    panel(g, x - 0.7, y + 0.62, 0.7, 1.4, 0.62, [[i.text, '#7CCDF0']], i.text.length > 5 ? 0.26 : 0.38);
  } else {
    g.box(x - 0.46, y, 0.7, 0.92, 0.62, 0.78, C.ink, lighten(C.ink, 0.14));
    if (i.knob) selector(g, x, y + 0.62, 1.09, i.on, 0.27);
    else button(g, x, y + 0.62, 1.09, i.color, i.on, 0.26);
  }
  return [x, y + 0.63, 0.72];
}

function draw(s: Bench): Iso {
  const boards = Math.min(2, Math.ceil(s.blocks.length / PER_BOARD));
  const room = MAX_CELLS - boards;
  const shown = s.outs.length > room ? s.outs.slice(0, room - 1) : s.outs;
  const rest = s.outs.slice(shown.length);
  const n = boards + shown.length + (rest.length ? 1 : 0);
  const rows = n > 4 ? 2 : 1;
  const cols = Math.ceil(n / rows);
  const ins = s.ins.slice(0, MAX_INPUTS);
  const W = Math.max(cols * CW + 0.3, ins.length * 1.15 + 0.6, 7);
  const yPlc = rows * CD + 0.55;
  const yIn = yPlc + 1.95;
  const D = yIn + 1;
  const g = stage(T.yellow, W, D, rows === 2 ? 2 : 2.3);

  const x0 = (W - cols * CW) / 2;
  const cell = (k: number) => {
    // 兩排時後排先排滿；前排少一格就置中
    const row = rows === 2 && k >= cols ? 1 : 0;
    const inRow = row ? n - cols : cols;
    const lead = row ? ((cols - inRow) * CW) / 2 : 0;
    return { row, x: x0 + lead + (k - row * cols) * CW + (CW - PAD_W) / 2, y: row * CD + 0.35 };
  };
  const cells = Array.from({ length: n }, (_, k) => cell(k));
  const outAt = shown.map((o, k) => ({ o, ...cells[boards + k] }));
  const inX = ins.map((_, k) => W / 2 + (k - (ins.length - 1) / 2) * Math.min(1.9, (W - 1.2) / Math.max(1, ins.length)));

  /* 線路畫在地上，訊號成立時亮起來 */
  const cable = (pts: Vec3[], on: boolean) => {
    g.line(pts, on ? darken(C.green, 0.25) : darken(WIRE, 0.25), 0.15);
    g.line(pts, on ? '#2BD98F' : WIRE, 0.08);
  };
  const ports: { x: number; on: boolean }[] = [];
  outAt.forEach(({ o, row, x, y }) => {
    const cx = x + PAD_W / 2;
    const on = o.kind === 'number' ? false : o.on;
    if (rows === 2 && row === 0) {
      const lane = x - (CW - PAD_W) / 2 + (cells.some((c) => c.row === 1 && c.x < x && c.x + PAD_W > x - 0.2) ? CW / 2 : 0);
      cable([[lane, yPlc, 0.02], [lane, y + PAD_D + 0.42, 0.02], [cx, y + PAD_D + 0.42, 0.02], [cx, y + PAD_D, 0.02]], on);
      ports.push({ x: lane, on });
    } else {
      cable([[cx, yPlc, 0.02], [cx, y + PAD_D, 0.02]], on);
      ports.push({ x: cx, on });
    }
  });
  ins.forEach((i, k) => cable([[inX[k], yPlc + 0.9, 0.02], [inX[k], yIn + 0.1, 0.02]], i.on));

  /* 後排設備，由後往前畫 */
  cells.forEach(({ x, y, row }, k) => {
    const o = shown[k - boards];
    pad(g, x, y, Boolean(o?.on));
    if (k < boards) {
      const mine = s.blocks.slice(k * PER_BOARD, (k + 1) * PER_BOARD);
      board(g, mine, x, y).forEach((p, i) => {
        g.tag(...p, -58, -26 + i * 8, mine[i].name, mine[i].q, 'info');
        // 看板上已經寫了名稱，計時器一多就不必每個都拉標籤
        g.tags[g.tags.length - 1].minor = s.blocks.length > 2;
      });
    } else if (o) {
      const p = device(g, o, x, y, s.t);
      const label = o.kind === 'number' ? `${o.name} ${o.text}` : o.name;
      const tone = o.kind === 'beacon' || o.kind === 'horn' ? 'warn' : 'ok';
      // 兩排時前排的標籤貼在底座前緣，才不會蓋住後排
      if (rows === 2 && row === 1) g.tag(x + PAD_W / 2, y + PAD_D, 0.1, 0, 6, label, o.on, tone);
      else g.tag(...p, 12, -42, label, o.on, tone);
    } else lampBoard(g, rest, x, y);
  });

  /* PLC 本體：後緣接輸出、前緣接輸入 */
  g.shade(0.5, yPlc, W - 1, 0.9, 0.6, 0.16);
  g.box(0.5, yPlc, 0, W - 1, 0.9, 0.55, C.white);
  const Y = yPlc + 0.91;
  for (let x = 2.3; x < W - 0.7; x += 1.2) g.line([[x, Y, 0.04], [x, Y, 0.55], [x, yPlc, 0.56]], '#B9C3C4', 0.04);
  g.poly([[0.5, Y, 0], [2.3, Y, 0], [2.3, Y, 0.55], [0.5, Y, 0.55]], C.ink);
  g.poly([[0.5, yPlc, 0.555], [2.3, yPlc, 0.555], [2.3, yPlc + 0.9, 0.555], [0.5, yPlc + 0.9, 0.555]], '#3A4A53');
  g.text('y', 1.3, Y + 0.01, 0.16, 'PLC', 0.36, C.yellow);
  ports.forEach((p) => g.lamp(p.x, yPlc + 0.2, 0.57, 0.09, C.green, p.on));
  ins.forEach((i, k) => g.lamp(inX[k], yPlc + 0.7, 0.57, 0.09, C.green, i.on));

  ins.forEach((i, k) => {
    const p = stand(g, i, inX[k], yIn);
    g.tag(...p, -14, 30, i.type === 'BOOL' ? i.name : `${i.name} ${i.text}`, i.on, 'ok');
    g.tags[g.tags.length - 1].minor = true;
  });
  return g;
}

const machine: Machine<Bench> = {
  sensors: [],
  smooth: new Set(['t', 'a', 'pos']),
  init: () => ({ t: 0, outs: [], ins: [], blocks: [] }),
  sense: () => ({}),
  wire,
  advance,
  status,
  signature: (s) =>
    [...s.outs, ...s.ins].map((p) => `${p.id}${p.on ? 1 : 0}${p.text}`).join() +
    s.blocks.map((b) => `${b.id}${b.q ? 1 : 0}${TIMERS.test(b.type) ? Math.floor(b.now) : b.now}`).join(),
};

export const bench: Rig = {
  machine,
  view: { bg: T.yellow.bg, leader: T.yellow.leader, aria: tr('實習台的 2.5D 動畫：前排是輸入，中間是 PLC，後排是輸出接的設備'), draw: (s) => draw(s as Bench) },
};
