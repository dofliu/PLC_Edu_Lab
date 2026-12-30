/** BM-06 輸送帶金屬件分揀：入口判別材質、佇列追蹤、推桿分流。 */
import { Iso, clamp, darken, lighten, type IsoScene } from '../engine';
import { isOn, num, substeps, type Machine, type Vars } from '../machine';
import { tr } from '../../i18n';

interface Item {
  id: number;
  /** 是否為金屬件 */
  m: boolean;
  x: number;
  y: number;
  z: number;
  /** 停機時正好在推桿前，錯過推出時機不能算程式分錯 */
  skip?: boolean;
}

interface ConveyorState {
  t: number;
  items: Item[];
  id: number;
  /** 距離上一個工件送進來，皮帶走了多遠 */
  feed: number;
  belt: number;
  pe: boolean;
  pd: boolean;
  md: boolean;
  /** 程式在運轉中已經讀到這個工件了 */
  seenE: boolean;
  seenD: boolean;
  /** 手動模式：停在入口與分揀口的工件，-1 表示沒有 */
  atE: number;
  atD: number;
  push: boolean;
  /** 氣缸通氣的時間；電磁閥動作後要一下子推桿才會走 */
  air: number;
  ext: number;
  metal: number;
  plain: number;
  binM: Item[];
  binP: Item[];
  miss: '' | 'pushed' | 'passed';
  missT: number;
  demo: { q: boolean[]; e: boolean; d: boolean; tp: number };
}

const METAL_PATTERN = [true, false, true, false, false, true, true, false];
const BELT_SPEED = 2.1;
const GAP = 3.3;
const ENTRY_X = 2.4;
const DIVERT_X = 6.75;
const REACH = 0.42;
const AIR_DELAY = 0.3;
const onBelt = (i: Item) => i.y < 4.3 && i.x < 11;
const covers = (i: Item, x: number) => onBelt(i) && Math.abs(i.x - x) < REACH;

function readSensors(s: ConveyorState) {
  s.pe = s.items.some((i) => covers(i, ENTRY_X));
  s.pd = s.items.some((i) => covers(i, DIVERT_X));
  s.md = s.items.some((i) => i.m && covers(i, ENTRY_X));
  if (!s.pe) s.seenE = false;
  if (!s.pd) s.seenD = false;
}

function newItem(s: ConveyorState, x: number, m: boolean): Item {
  const item = { id: s.id++, m, x, y: 3.35, z: 1.55 };
  s.items.push(item);
  return item;
}

/** 手動送訊號時，讓工件出現在感測器所說的位置 */
function placeByHand(s: ConveyorState, vars: Vars) {
  const held = (id: number) => s.items.find((i) => i.id === id);
  if (isOn(vars, 'pe_entry')) {
    if (s.atE < 0) {
      const waiting = s.items.filter((i) => i.x < ENTRY_X + REACH).sort((a, b) => b.x - a.x)[0];
      s.atE = (waiting ?? newItem(s, ENTRY_X, false)).id;
    }
    const item = held(s.atE);
    if (item) {
      item.x = ENTRY_X;
      item.m = isOn(vars, 'metal');
    }
  } else s.atE = -1;

  if (isOn(vars, 'pe_divert')) {
    if (s.atD < 0) {
      const next = s.items.filter((i) => onBelt(i) && i.id !== s.atE && i.x > ENTRY_X && i.x < 7.2).sort((a, b) => b.x - a.x)[0];
      s.atD = (next ?? newItem(s, 7.15, false)).id;
    }
    const item = held(s.atD);
    if (item && item.y < 3.4) item.x = 7.15;
  } else s.atD = -1;

  // 還沒登錄的工件等在入口前，其他工件在分揀口前排隊，等學生送出下一個訊號
  const free = s.items.filter((i) => onBelt(i) && i.id !== s.atE && i.id !== s.atD);
  const upstream = free.filter((i) => i.x < ENTRY_X);
  if (upstream.length === 0) newItem(s, 0.7, false);
  upstream.forEach((i) => (i.x = Math.min(i.x, 1.4)));
  const queue = free.filter((i) => i.x >= ENTRY_X && i.x < 6.3).sort((a, b) => b.x - a.x);
  const gap = Math.min(0.95, 3.1 / Math.max(1, queue.length));
  queue.forEach((i, k) => (i.x = Math.min(i.x, 6.2 - gap * k)));
}

function intoBin(s: ConveyorState, bin: 'binM' | 'binP', i: Item) {
  s[bin] = s[bin].length >= 4 ? [i] : [...s[bin], i];
  const wrong = bin === 'binM' ? !i.m : i.m;
  if (wrong && !i.skip) {
    s.miss = bin === 'binM' ? 'pushed' : 'passed';
    s.missT = 4;
  }
}

export const conveyorMachine: Machine<ConveyorState> = {
  sensors: ['pe_entry', 'metal', 'pe_divert'],
  smooth: new Set(['t', 'x', 'y', 'z', 'belt', 'ext']),
  init: () => ({
    t: 0,
    items: [{ id: 0, m: METAL_PATTERN[0], x: 0.7, y: 3.35, z: 1.55 }],
    id: 1,
    feed: 0,
    belt: 0,
    pe: false,
    pd: false,
    md: false,
    seenE: false,
    seenD: false,
    atE: -1,
    atD: -1,
    push: false,
    air: 0,
    ext: 0,
    metal: 0,
    plain: 0,
    binM: [],
    binP: [],
    miss: '',
    missT: 0,
    demo: { q: [], e: false, d: false, tp: 0 },
  }),
  sense: (s) => ({ pe_entry: s.pe, metal: s.md, pe_divert: s.pd }),
  advance(s, dt, vars, auto) {
    const run = isOn(vars, 'conveyor');
    s.push = isOn(vars, 'pusher');
    s.metal = num(vars, 'metal_count');
    s.plain = num(vars, 'plain_count');
    s.missT = Math.max(0, s.missT - dt);
    if (isOn(vars, 'run')) {
      s.seenE = s.seenE || isOn(vars, 'pe_entry');
      s.seenD = s.seenD || isOn(vars, 'pe_divert');
    }
    if (isOn(vars, 'reset')) {
      // 復歸會清掉程式的佇列，帶上已登錄的工件也要一起清走，否則一定對不起來
      conveyorMachine.reload!(s);
      s.binM = [];
      s.binP = [];
      s.miss = '';
    }
    if (!auto) placeByHand(s, vars);

    substeps(dt, (h) => {
      s.t += h;
      // 皮帶有慣性：停機時已讀過的工件會滑離感測器，重新啟動才不會被算兩次
      const coast = auto && ((s.pe && s.seenE) || (s.pd && s.seenD));
      const move = run || coast ? BELT_SPEED * h : 0;
      s.belt += move;
      s.feed += move;
      if (auto && s.feed >= GAP) {
        s.feed -= GAP;
        newItem(s, 0.7 + s.feed, METAL_PATTERN[s.id % METAL_PATTERN.length]);
      }
      s.air = clamp(s.air + (s.push ? h : -h), 0, AIR_DELAY);
      const extend = s.push ? s.air >= AIR_DELAY : s.air > 0 && s.ext > 0;
      s.ext = clamp(s.ext + (extend ? h / 0.24 : -h / 0.35), 0, 1);
      const face = 2.25 + s.ext * 2.1 + 0.62;
      s.items.forEach((i) => {
        if (i.y >= 4.3) {
          i.y += h * 2.6;
          i.z = 1.55 - Math.max(0, i.y - 4.6) * 0.62;
        } else if (i.x >= 11.2) {
          i.x += h * 2.2;
          i.z -= h * 3;
        } else {
          const held = !auto && (i.id === s.atE || i.id === s.atD);
          if (!held) i.x += move;
          if (!run && i.x > DIVERT_X - REACH && i.x < 8.9) i.skip = true;
          if (s.ext > 0.02 && i.x > 6.9 && i.x < 8.9 && face > i.y) i.y = face;
        }
      });
      s.items = s.items.filter((i) => {
        const metal = i.y > 6.75;
        const plain = i.z < 0.5 && i.x > 11;
        if (metal) intoBin(s, 'binM', i);
        if (plain) intoBin(s, 'binP', i);
        return !metal && !plain;
      });
      readSensors(s);
    });
    if (!auto) {
      placeByHand(s, vars);
      s.pe = isOn(vars, 'pe_entry');
      s.pd = isOn(vars, 'pe_divert');
      s.md = isOn(vars, 'metal');
    }
  },
  reload(s) {
    s.items = s.items.filter((i) => !onBelt(i) || i.x <= ENTRY_X - REACH || i.x >= 8.9);
    s.atE = -1;
    s.atD = -1;
    readSensors(s);
  },
  status(s, vars) {
    const run = isOn(vars, 'run');
    const belt = isOn(vars, 'conveyor');
    if (!run && belt) return { text: tr('run 已關，輸送帶卻還在轉'), tone: 'warn' };
    if (!run && s.push) return { text: tr('run 已關，推桿卻還在動作'), tone: 'warn' };
    if (isOn(vars, 'overflow')) return { text: tr('追蹤異常：工件和登錄對不上'), tone: 'warn' };
    if (s.missT > 0 && s.miss) {
      return { text: s.miss === 'pushed' ? tr('一般件被推進金屬箱了') : tr('金屬件沒有被推下來'), tone: 'warn' };
    }
    if (run && !belt) return { text: tr('run 已開，輸送帶還沒動'), tone: 'off' };
    if (s.push) return { text: tr('推桿動作中'), tone: 'on' };
    return belt ? { text: tr('輸送帶運轉中'), tone: 'on' } : { text: tr('輸送帶停止'), tone: 'off' };
  },
};

/** 首頁示範用的控制邏輯，等同參考解：入口登錄材質，分揀口依先進先出取出 */
function demoControl(s: ConveyorState, dt: number): Vars {
  const d = s.demo;
  if (s.pe && !d.e) d.q.push(s.md);
  if (s.pd && !d.d) {
    if (d.q.shift()) {
      d.tp = 0.5;
      s.metal++;
    } else s.plain++;
  }
  d.e = s.pe;
  d.d = s.pd;
  d.tp = Math.max(0, d.tp - dt);
  return { run: true, conveyor: true, pusher: d.tp > 0, metal_count: s.metal, plain_count: s.plain };
}

function drawItem(g: Iso, i: Pick<Item, 'x' | 'y' | 'z' | 'm'>) {
  if (i.m) {
    g.cyl('z', i.x, i.y, i.z, 0.44, 0.86, '#9FB2BE', { n: 8, cap: '#D5DFE4' });
    g.disc('z', i.x, i.y, i.z + 0.87, 0.27, '#B4C4CD');
  } else {
    g.box(i.x - 0.42, i.y - 0.42, i.z, 0.84, 0.84, 0.78, '#C98B52');
    g.poly(
      [
        [i.x - 0.1, i.y - 0.42, i.z + 0.785],
        [i.x + 0.1, i.y - 0.42, i.z + 0.785],
        [i.x + 0.1, i.y + 0.42, i.z + 0.785],
        [i.x - 0.1, i.y + 0.42, i.z + 0.785],
      ],
      '#F0D9B5',
    );
  }
}
function drawBin(g: Iso, x: number, y: number, w: number, d: number, c: string, items: Item[]) {
  const h = 1.25;
  g.shade(x, y, w, d, 1.2, 0.14);
  g.poly([[x, y, 0], [x + w, y, 0], [x + w, y, h], [x, y, h]], darken(c, 0.5));
  g.poly([[x, y, 0], [x, y + d, 0], [x, y + d, h], [x, y, h]], darken(c, 0.4));
  g.poly([[x, y, 0.1], [x + w, y, 0.1], [x + w, y + d, 0.1], [x, y + d, 0.1]], darken(c, 0.62));
  const s = [[0.55, 0.5], [1.4, 0.55], [0.6, 1.3], [1.45, 1.35]];
  items.forEach((it, i) => drawItem(g, { x: x + s[i][0], y: y + s[i][1], z: 0.2, m: it.m }));
  g.poly([[x, y + d, 0], [x + w, y + d, 0], [x + w, y + d, h], [x, y + d, h]], darken(c, 0.08));
  g.poly([[x + w, y, 0], [x + w, y + d, 0], [x + w, y + d, h], [x + w, y, h]], darken(c, 0.34));
  g.line([[x, y + d, h], [x + w, y + d, h], [x + w, y, h]], lighten(c, 0.35), 0.09);
}

export const conveyor: IsoScene<ConveyorState> = {
  bg: '#F4B720',
  leader: '#14191D',
  warm: 9.3,
  aria: tr('輸送帶金屬件分揀站的 2.5D 動畫'),
  init: conveyorMachine.init,
  step(s, dt) {
    conveyorMachine.advance(s, dt, demoControl(s, dt), true);
  },
  draw(s) {
    const g = new Iso(25, 252, 100);
    g.plate(14.2, 8.6, '#FBE7B4', '#F3D78F');
    g.shade(0.3, 2.4, 11.2, 2, 1.4, 0.13);
    g.shade(6.9, 0.3, 2, 1.5, 1.8, 0.13);
    // pusher body
    g.box(7.1, 0.3, 0, 1.6, 1.3, 1.35, '#3D4B54');
    g.box(7.3, 0.35, 1.35, 1.2, 1.5, 0.75, '#2F7F95');
    const py = 2.25 + s.ext * 2.1;
    // conveyor
    [0.8, 4, 7.4, 10.4].forEach((x) => {
      g.box(x, 2.55, 0, 0.3, 0.25, 1.1, '#5C6B73');
      g.box(x, 4.05, 0, 0.3, 0.25, 1.1, '#5C6B73');
    });
    g.box(0.3, 2.45, 1.05, 11, 1.9, 0.45, '#2F7F95', '#26343C');
    for (let x = 0.35 + (s.belt % 0.8); x < 11.2; x += 0.8)
      g.line([[x, 2.6, 1.51], [x, 4.2, 1.51]], '#3F505A', 0.09);
    g.line([[0.3, 2.5, 1.55], [11.3, 2.5, 1.55]], '#8FC1CE', 0.1);
    g.text('y', 5.2, 4.36, 1.14, 'BM-06', 0.32, '#DCEFF3');
    // chute and metal bin
    g.poly([[6.8, 4.4, 1.5], [9, 4.4, 1.5], [9, 6.7, 0.75], [6.8, 6.7, 0.75]], '#B4C4CD');
    g.line([[6.8, 4.4, 1.6], [6.8, 6.6, 0.88]], '#EEF1EE', 0.12);
    const post = (x: number, y: number, on: boolean) => {
      g.box(x - 0.1, y - 0.1, 0.9, 0.2, 0.2, 1.45, '#26343C');
      g.lamp(x, y, 2.45, 0.12, '#19C37D', on);
    };
    const beam = (x: number, on: boolean) =>
      g.line(
        [[x, 2.3, 2.05], [x, 4.55, 2.05]],
        on ? '#0FA968' : '#E5432D',
        0.07,
        { da: on ? [] : [4, 4] },
      );
    post(ENTRY_X, 2.25, s.pe);
    post(DIVERT_X, 2.25, s.pd);
    const up = s.items.filter((i) => i.y < 4.3 && i.x < 7).sort((a, b) => a.x - b.x),
      dn = s.items.filter((i) => i.y < 4.3 && i.x >= 7).sort((a, b) => a.x - b.x),
      out = s.items.filter((i) => i.y >= 4.3);
    up.forEach((i) => drawItem(g, i));
    beam(ENTRY_X, s.pe);
    beam(DIVERT_X, s.pd);
    // metal detector arch
    g.box(2.95, 2.2, 1.5, 0.22, 0.2, 1.35, '#F7F3E4');
    g.box(2.95, 2.2, 2.85, 0.22, 2.5, 0.25, '#F7F3E4');
    g.box(2.95, 4.5, 1.1, 0.22, 0.2, 1.75, '#F7F3E4');
    g.lamp(3.06, 3.4, 3.14, 0.14, '#2E6FD9', s.md);
    g.cyl('y', 7.9, 1.85, 1.95, 0.1, Math.max(0.1, py - 1.85), '#EEF1EE', { n: 5 });
    g.box(7.1, py, 1.55, 1.6, 0.18, 0.85, s.push ? '#19C37D' : '#E5432D');
    dn.forEach((i) => drawItem(g, i));
    post(ENTRY_X, 4.6, s.pe);
    post(DIVERT_X, 4.6, s.pd);
    drawBin(g, 6.8, 6.3, 2.2, 2, '#2F7F95', s.binM);
    out.forEach((i) => drawItem(g, i));
    drawBin(g, 11.7, 2.3, 2.1, 2.1, '#B96B2C', s.binP);
    g.text('y', 7.9, 8.32, 0.45, tr('金屬 ') + s.metal, 0.5, '#FFFFFF');
    g.text('y', 12.75, 4.42, 0.45, tr('一般 ') + s.plain, 0.5, '#FFFFFF');
    g.tag(2.4, 4.6, 2.5, -84, -22, 'pe_entry', s.pe);
    g.tag(3.06, 3.4, 3.2, 26, -62, 'metal', s.md);
    g.tag(7.9, 1.1, 2.2, 44, -62, 'pusher', s.push);
    g.tag(6.75, 4.6, 2.4, -128, 34, 'pe_divert', s.pd);
    return g;
  },
};
