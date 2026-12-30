/** 產線類題目：脈波計數、裝箱、檢料剔除、二段速、秤重分級、雙氣壓缸 */
import { clamp, darken, lighten, mix, type Iso } from '../engine';
import { C, T, beacon, beltX, bin, bulb, button, cabinet, crate, eye, gauge, motorX, panel, pusherX, pusherY, spark, stage, station } from '../parts';
import { blame, defineRig, rising, toward, wrap } from '../rig';
import { tr } from '../../i18n';

/* ---------- G0-06 脈波計數 ---------- */

export const pulseCounter = defineRig({
  ...T.coral,
  aria: tr('按一下掉一顆球的計數台 2.5D 動畫'),
  smooth: ['z', 'x'],
  init: () => ({ n: 0, id: 0, balls: [] as { id: number; x: number; z: number; to: number }[], e: {} as Record<string, boolean> }),
  scan(s, io) {
    if (rising(s.e, 'p', io.on('pulse_in'))) {
      s.n += 1;
      s.balls = [...s.balls.slice(-5), { id: s.id++, x: 2.6, z: 3.6, to: (s.n - 1) % 6 }];
    }
    if (io.on('rst')) {
      s.n = 0;
      s.balls = [];
    }
  },
  reload(s) {
    s.n = 0;
    s.balls = [];
  },
  move(s, h) {
    s.balls.forEach((b) => {
      const goal = 9 - b.to * 0.92;
      if (b.z > 1.75) b.z = Math.max(1.75, b.z - h * 7);
      else {
        b.x = Math.min(goal, b.x + h * 7);
        b.z = 1.75 - ((b.x - 2.6) / 7) * 0.55;
      }
    });
  },
  status(s, io) {
    const cnt = io.num('cnt');
    if (cnt > s.n) return ['warn', tr('按一次卻加了不只 1，沒有用上升緣')];
    if (io.on('done_lamp') && s.n < 3) return ['warn', tr('還沒滿 3 次，完成燈卻亮了')];
    if (cnt < s.n) return ['off', tr('按過 pulse_in 了，計數沒有跟上')];
    if (s.n >= 3) return io.on('done_lamp') ? ['on', tr('滿 3 次，完成燈亮')] : ['off', tr('已滿 3 次，完成燈還沒亮')];
    return s.n > 0 ? ['on', tr('計數中，滿 3 次亮燈')] : ['off', tr('等待計數脈波')];
  },
  draw(s, io) {
    const g = stage(T.coral, 11, 6.4, 4.8);
    const done = io.on('done_lamp');
    g.shade(0.8, 0.6, 5, 0.4, 4.2, 0.14);
    g.box(0.8, 0.5, 0, 9.4, 0.4, 4.4, C.white);
    panel(g, 4.6, 1.06, 2.2, 3, 1.8, [[String(io.num('cnt')), done ? '#2BD98F' : '#FFC94D']], 1.5);
    g.cyl('y', 9, 0.9, 3.1, 0.62, 0.14, C.ink, { n: 10 });
    bulb(g, 9, 1.15, 3.1, 0.42, done, '#2BD98F');
    // 落球管與斜槽
    g.cyl('z', 2.6, 2.2, 3.5, 0.55, 0.9, C.teal, { n: 10 });
    g.poly([[2, 1.7, 1.45], [9.6, 1.7, 0.85], [9.6, 2.7, 0.85], [2, 2.7, 1.45]], C.silver);
    [2.4, 8.8].forEach((x) => g.box(x, 2.1, 0, 0.25, 0.25, x < 5 ? 1.35 : 0.85, C.steel));
    s.balls.forEach((b) => {
      const c = b.to < 3 ? '#F2B21B' : '#8FA9B5';
      g.dot(b.x, 2.2, b.z, 0.42, darken(c, 0.2));
      g.dot(b.x - 0.05, 2.15, b.z + 0.08, 0.32, c);
      g.dot(b.x - 0.1, 2.1, b.z + 0.2, 0.1, '#FFFFFF', 0.8);
    });
    g.poly([[2, 2.7, 1.4], [9.6, 2.7, 0.8], [9.6, 2.7, 1.1], [2, 2.7, 1.7]], C.teal);
    g.poly([[9.6, 1.7, 0.8], [9.6, 2.7, 0.8], [9.6, 2.7, 1.5], [9.6, 1.7, 1.5]], darken(C.teal, 0.3));
    // 光電
    g.box(2.95, 1.55, 1.3, 0.16, 0.16, 1.3, C.ink);
    g.lamp(3.03, 1.75, 2.6, 0.12, C.green, io.on('pulse_in'));
    // 操作台
    g.shade(3, 4, 4.4, 1.5, 1.2, 0.14);
    g.box(3, 4, 0, 4.4, 1.5, 1.15, C.yellow);
    button(g, 4.2, 5.5, 0.6, C.green, io.on('pulse_in'), 0.38);
    button(g, 6.2, 5.5, 0.6, C.red, io.on('rst'), 0.38);
    g.tag(4.2, 5.7, 0.55, -62, 36, 'pulse_in', io.on('pulse_in'));
    g.tag(6.2, 5.7, 0.55, 26, 52, 'rst', io.on('rst'));
    g.tag(9, 1.2, 3.4, 52, -48, 'done_lamp', done);
    return g;
  },
});

/* ---------- BM-20 裝箱 ---------- */

interface Box {
  id: number;
  bx: number;
  by: number;
  n: number;
}

const HOME: [number, number] = [8.9, 3.3];
const DROP_X = 8.1;

export const packing = defineRig({
  ...T.sky,
  aria: tr('產品裝箱與推箱的 2.5D 動畫'),
  sensors: ['product', 'box_ready'],
  smooth: ['belt', 'x', 'z', 'bx', 'by', 'ext'],
  init: () => ({
    belt: 0,
    feed: 0,
    id: 10,
    ext: 0,
    air: 0,
    items: [{ id: 0, x: 5.2, z: 2 }, { id: 1, x: 3.9, z: 2 }, { id: 2, x: 2.6, z: 2 }, { id: 3, x: 1.3, z: 2 }] as { id: number; x: number; z: number }[],
    boxes: [{ id: 5, bx: HOME[0], by: HOME[1], n: 0 }] as Box[],
    eye: false,
    hand: false,
    e: {} as Record<string, boolean>,
  }),
  sense: (s) => ({ product: s.eye, box_ready: s.boxes.some((b) => Math.hypot(b.bx - HOME[0], b.by - HOME[1]) < 0.06) }),
  scan(s, io) {
    if (io.on('reset')) {
      // 計數歸零時連同半空中那一件一起清掉，實際件數才會和計數一致
      s.boxes.forEach((b) => (b.n = 0));
      s.items = s.items.filter((i) => i.x < DROP_X);
    }
    // 推出的那一刻就判定，還在半空中的也算；推到一半才歸零不影響
    if (rising(s.e, 'push', io.on('pusher'))) {
      const b = s.boxes.find((v) => v.by < HOME[1] + 0.05 && v.bx < HOME[0] + 0.05);
      if (b && b.n + s.items.filter((i) => i.x >= DROP_X).length < 6) blame(s, tr('箱子還沒裝滿就被推走了'));
    }
    if (!io.auto) {
      // 手動：送一次產品訊號，就有一件掉進箱子
      if (io.on('product') && !s.hand) s.items = [...s.items, { id: s.id++, x: DROP_X + 0.3, z: 1.9 }];
      s.hand = io.on('product');
      s.eye = io.on('product');
      const here = s.boxes.find((b) => b.by < HOME[1] + 0.3);
      if (io.on('box_ready') && !here) s.boxes = [...s.boxes, { id: s.id++, bx: HOME[0], by: HOME[1], n: 0 }];
      if (!io.on('box_ready') && !io.on('pusher')) s.boxes = s.boxes.filter((b) => b.by > HOME[1] + 0.3);
    }
  },
  reload(s) {
    s.boxes.forEach((b) => (b.n = 0));
    s.items = s.items.filter((i) => i.x < DROP_X);
    s.eye = false;
  },
  move(s, h, io) {
    const run = io.on('conveyor');
    const push = io.on('pusher');
    const v = run ? 2 * h : 0;
    s.belt += v;
    s.feed += v;
    if (io.auto && s.feed >= 1.3) {
      s.feed -= 1.3;
      s.items = [...s.items, { id: s.id++, x: s.feed, z: 2 }];
    }
    s.air = push ? s.air + h : 0;
    s.ext = toward(s.ext, s.air > 0.3 ? 1 : 0, h * (push ? 2.2 : 2.8));
    const front = 2.05 + s.ext * 2.3;
    const boxAt = () => s.boxes.find((b) => Math.hypot(b.bx - HOME[0], b.by - HOME[1]) < 0.5);
    s.items.forEach((i) => {
      if (i.x < DROP_X) i.x += v;
      else {
        i.x = Math.min(HOME[0], i.x + h * 1.8);
        i.z -= h * 4.2;
      }
    });
    if (io.auto) s.eye = s.items.some((i) => i.x >= DROP_X && i.z > 0.9);
    s.items = s.items.filter((i) => {
      if (i.z > 0.6) return true;
      const b = boxAt();
      if (!b) blame(s, tr('沒有空箱，產品掉到地上了'));
      else if (++b.n > 6) blame(s, tr('箱子裝超過 6 件了'));
      return false;
    });
    s.boxes.forEach((b) => {
      if (b.bx > HOME[0]) b.bx = Math.max(HOME[0], b.bx - h * 3);
      else if (b.by - 0.85 < front && s.ext > 0.02) {
        b.by = front + 0.85;
      } else if (b.by > HOME[1] + 1) b.by += h * 2.4;
    });
    s.boxes = s.boxes.filter((b) => b.by < 8.6);
    if (io.auto && s.ext < 0.02 && !s.boxes.some((b) => b.by < HOME[1] + 1)) s.boxes = [...s.boxes, { id: s.id++, bx: 12.6, by: HOME[1], n: 0 }];
  },
  status(_, io) {
    const [run, push, ready] = [io.on('conveyor'), io.on('pusher'), io.on('box_ready')];
    if (run && push) return ['warn', tr('推桿動作中，輸送帶卻還在送')];
    if (run && !ready) return ['warn', tr('空箱還沒到位，輸送帶卻在送')];
    if (push) return ['on', tr('滿箱，推桿推出中')];
    if (run) return ['on', tr('輸送帶送料，裝箱中')];
    return ready ? ['off', tr('空箱已到位，輸送帶還沒動')] : ['on', tr('等待下一個空箱到位')];
  },
  draw(s, io) {
    const g = stage(T.sky, 13.2, 8.4, 2.6);
    const [run, push] = [io.on('conveyor'), io.on('pusher')];
    g.shade(8.2, 0.2, 1.4, 1.6, 1.4, 0.14);
    g.box(8.3, 0.2, 0, 1.2, 1.5, 0.75, C.ink);
    pusherY(g, HOME[0], 0.3, 1.1, s.ext, 2.3, push, 1.5);
    g.shade(0.2, 2.4, 7.9, 1.8, 2, 0.14);
    beltX(g, 0.2, 2.4, 7.9, 1.8, 2, s.belt);
    // 空箱滑道與出箱滾筒
    g.box(8.1, 2.4, 0, 4.9, 1.8, 0.35, '#9FB4BF');
    g.box(8, 4.2, 0, 1.8, 4, 0.35, '#9FB4BF');
    for (let y = 4.4; y < 8.1; y += 0.42) g.line([[8.1, y, 0.37], [9.7, y, 0.37]], '#738893', 0.14);
    const items = s.items.slice().sort((p, q) => p.x - q.x);
    const goods = (x: number, y: number, z: number) => {
      g.cyl('z', x, y, z, 0.34, 0.62, C.orange, { n: 8, cap: lighten(C.orange, 0.45) });
    };
    items.filter((i) => i.x < DROP_X).forEach((i) => goods(i.x, 3.3, i.z));
    s.boxes
      .slice()
      .sort((p, q) => p.bx + p.by - q.bx - q.by)
      .forEach((b) => {
        const falling = items.filter((i) => i.x >= DROP_X && b.bx === HOME[0] && b.by < 3.4);
        bin(g, b.bx - 0.8, b.by - 0.8, 1.6, 1.6, 1.1, C.wood, () => {
          for (let k = 0; k < Math.min(6, b.n); k++) goods(b.bx - 0.45 + (k % 3) * 0.45, b.by - 0.32 + Math.floor(k / 3) * 0.62, 0.45);
          falling.filter((i) => i.z < 1.3).forEach((i) => goods(i.x, 3.3, i.z));
        }, 0.36);
        falling.filter((i) => i.z >= 1.3).forEach((i) => goods(i.x, 3.3, i.z));
      });
    if (!s.boxes.some((b) => b.bx === HOME[0] && b.by < 3.4)) items.filter((i) => i.x >= DROP_X).forEach((i) => goods(i.x, 3.3, i.z));
    eye(g, 8.35, 2.3, 4.35, 1.75, io.on('product'), 'front');
    panel(g, 2.6, 5.9, 0.9, 3.2, 1.5, [[tr('{0} / 6 件', io.num('count')), '#FFC94D'], [tr('共 {0} 箱', io.num('boxes'))]], 0.56);
    g.box(4.1, 5.74, 0, 0.24, 0.16, 0.9, C.steel);
    g.lamp(10, 4.3, 0.5, 0.14, C.green, io.on('box_ready'));
    const [p] = station(g, 0.8, 5.8, [{ on: io.on('reset'), c: C.red }]);
    g.tag(...p, -36, 48, 'reset', io.on('reset'));
    g.tag(8.35, 4.35, 2.2, 74, -96, 'product', io.on('product'), 'info');
    g.tag(10, 4.3, 0.5, 82, 34, 'box_ready', io.on('box_ready'), 'info');
    g.tag(3, 2.5, 2.1, -72, -58, 'conveyor', run);
    g.tag(HOME[0], 0.7, 1.4, 62, -52, 'pusher', push);
    return g;
  },
});

/* ---------- L-03 檢料剔除 ---------- */

type Defect = 'ok' | 'tall' | 'light';
const PARTS: Defect[] = ['ok', 'tall', 'ok', 'ok', 'light', 'ok', 'tall', 'light'];
const GATE = 6;

export const inspection = defineRig({
  ...T.yellow,
  aria: tr('檢料口剔除不良品的 2.5D 動畫'),
  sensors: ['part_present', 'ng_height', 'ng_weight'],
  smooth: ['belt', 'x', 'y', 'z', 'ext'],
  init: () => ({
    belt: 0,
    hold: 0,
    feed: 0,
    id: 1,
    ext: 0,
    hand: -1,
    items: [{ id: 0, x: 2.6, y: 3.3, z: 1.5, kind: 'ok' as Defect, seen: false } as { id: number; x: number; y: number; z: number; kind: Defect; seen: boolean; skip?: boolean }],
  }),
  sense: (s) => {
    const at = s.items.find((i) => i.y < 3.6 && Math.abs(i.x - GATE) < 0.42);
    return { part_present: Boolean(at), ng_height: at?.kind === 'tall', ng_weight: at?.kind === 'light' };
  },
  scan(s, io) {
    if (io.auto) return;
    const kind: Defect = io.on('ng_height') ? 'tall' : io.on('ng_weight') ? 'light' : 'ok';
    if (io.on('part_present')) {
      let it = s.items.find((i) => i.id === s.hand);
      if (!it) {
        it = { id: s.id++, x: GATE, y: 3.3, z: 1.5, kind, seen: false };
        s.hand = it.id;
        s.items = [...s.items.filter((i) => i.x > GATE + 0.6 || i.y > 3.6), it];
      }
      if (it.y < 3.6) it.kind = kind;
    } else s.hand = -1;
  },
  move(s, h, io) {
    s.ext = toward(s.ext, io.on('pusher') ? 1 : 0, h * 4.5);
    const at = s.items.find((i) => i.y < 3.6 && !i.seen && Math.abs(i.x - GATE) < 0.06);
    const stop = io.auto && at !== undefined && s.hold < 0.9;
    s.hold = stop ? s.hold + h : 0;
    // 按著歸零鍵時推桿本來就不動，這一件不算漏掉
    if (at && io.on('reset')) at.skip = true;
    if (at && !stop) at.seen = true;
    const v = stop ? 0 : 2.3 * h;
    s.belt += v;
    s.feed += v;
    if (io.auto && s.feed > 3.1) {
      s.feed -= 3.1;
      s.items = [...s.items, { id: s.id, x: 0.6 + s.feed, y: 3.3, z: 1.5, kind: PARTS[s.id++ % PARTS.length], seen: false }];
    }
    const front = 2.1 + s.ext * 1.75;
    s.items.forEach((i) => {
      if (i.y > 4.15) {
        i.y += h * 3;
        i.z = Math.max(0.25, 1.5 - (i.y - 4.15) * 0.75);
        return;
      }
      if (i.x > 11.4) i.z -= h * 4;
      if (i.id !== s.hand || io.auto) i.x += v;
      if (s.ext > 0.05 && Math.abs(i.x - GATE) < 0.8 && front + 0.42 > i.y) {
        i.y = front + 0.42;
        if (i.kind === 'ok') blame(s, tr('良品被推掉了'));
        if (i.y > 4) i.y = 4.2;
      } else if (i.y > 3.35 && i.y < 4.15) i.y += h * 3;
      if (!i.seen) return;
      if (i.x > GATE + 0.9 && i.y < 3.6 && i.kind !== 'ok') {
        i.seen = false;
        if (!i.skip) blame(s, tr('不良品沒有被剔除'));
      }
    });
    s.items = s.items.filter((i) => i.y < 6.4 && i.z > -0.2 && i.x < 13);
  },
  status(_, io) {
    const bad = io.on('ng_height') || io.on('ng_weight');
    if (io.on('pusher') && !io.on('part_present')) return ['warn', tr('檢料口沒有工件，推桿卻動作了')];
    if (io.on('pusher')) return ['on', io.on('ng_height') ? tr('高度超標，剔除中') : tr('重量異常，剔除中')];
    if (io.on('part_present')) return bad ? ['off', tr('不良品到了，推桿還沒動作')] : ['on', tr('良品，放行')];
    return ['on', tr('等待下一個工件')];
  },
  draw(s, io) {
    const g = stage(T.yellow, 13.2, 7.8, 2.6);
    const [push, lamp] = [io.on('pusher'), io.on('ng_lamp')];
    g.shade(5.2, 0.2, 1.6, 1.8, 1.8, 0.13);
    g.box(5.4, 0.3, 0, 1.2, 1.4, 1.2, C.dark);
    pusherY(g, GATE, 0.4, 1.95, s.ext, 1.75, push, 1.2);
    g.shade(0.3, 2.4, 11.2, 1.8, 1.5, 0.13);
    beltX(g, 0.3, 2.4, 11.1, 1.8, 1.5, s.belt);
    const part = (i: { x: number; y: number; z: number; kind: Defect }) => {
      const tall = i.kind === 'tall';
      crate(g, i.x, i.y, i.z, 0.84, i.kind === 'light' ? '#D9B4A0' : C.wood, tall ? 1.45 : 0.8);
      if (i.kind === 'light') g.text('y', i.x, i.y + 0.43, i.z + 0.22, tr('輕'), 0.42, '#9B2C1D');
    };
    const onBelt = s.items.filter((i) => i.y < 4.15).sort((p, q) => p.x - q.x);
    onBelt.filter((i) => i.x <= GATE + 0.2).forEach(part);
    // 高度檢測門
    g.box(6.75, 2.2, 1.5, 0.2, 0.18, 1.7, C.cream);
    g.box(6.75, 2.2, 2.75, 0.2, 2.2, 0.22, C.cream);
    g.box(6.75, 4.24, 1.2, 0.2, 0.18, 1.75, C.cream);
    g.lamp(6.86, 4.45, 2.85, 0.13, C.red, io.on('ng_height'));
    onBelt.filter((i) => i.x > GATE + 0.2).forEach(part);
    eye(g, 5.3, 2.25, 4.45, 1.9, io.on('part_present'), 'front');
    g.box(5.2, 4.2, 0.7, 1.6, 0.12, 0.42, C.ink);
    g.lamp(6, 4.36, 0.9, 0.12, C.red, io.on('ng_weight'));
    // 滑槽與不良品箱
    g.poly([[5.1, 4.32, 1.45], [6.9, 4.32, 1.45], [6.9, 5.4, 0.8], [5.1, 5.4, 0.8]], C.silver);
    bin(g, 4.9, 5.4, 2.2, 1.9, 1, C.orange, () => s.items.filter((i) => i.y >= 4.15).forEach(part));
    g.text('y', 6, 7.32, 0.35, `NG ${io.num('ng_count')}`, 0.55, C.white);
    g.box(11.4, 2.2, 0, 1.6, 2.2, 1, '#5E9C7E');
    g.text('y', 12.2, 4.42, 0.32, `OK ${io.num('ok_count')}`, 0.5, C.white);
    beacon(g, 8.6, 1.2, 0, C.red, lamp, 0.38);
    const [p] = station(g, 1.2, 5.6, [{ on: io.on('reset'), c: C.red }]);
    g.tag(...p, -46, 44, 'reset', io.on('reset'));
    g.tag(5.3, 4.45, 2.4, -118, 34, 'part_present', io.on('part_present'), 'info');
    g.tag(6.86, 4.45, 3, 110, -30, 'ng_height', io.on('ng_height'), 'warn');
    g.tag(6, 4.4, 0.9, 118, 62, 'ng_weight', io.on('ng_weight'), 'warn');
    g.tag(GATE, 1.2, 2.4, -34, -60, 'pusher', push);
    g.tag(8.6, 1.2, 0.7, 48, -48, 'ng_lamp', lamp, 'warn');
    return g;
  },
});

/* ---------- BM-24 二段速 ---------- */

export const twoSpeed = defineRig({
  ...T.sage,
  aria: tr('二段速輸送帶的 2.5D 動畫'),
  smooth: ['pos', 'w', 'a'],
  init: () => ({ pos: 0, w: 0, a: 0, offL: 9, offH: 9, e: {} as Record<string, boolean> }),
  scan(s, io, dt) {
    const [l, k] = [io.on('k_low'), io.on('k_high')];
    const both = l && k;
    if (rising(s.e, 'h', k) && !both) {
      if (s.offL > 60 || s.w < 0.2) blame(s, tr('沒有先用低速起動，直接切到高速了'));
      else if (s.offL < 0.24) blame(s, tr('低速剛斷開就接高速，沒有留換速空檔'));
    }
    if (rising(s.e, 'l', l) && !both && s.offH < 0.24) blame(s, tr('高速剛斷開就接低速，沒有留換速空檔'));
    s.offL = l ? 0 : s.offL + dt;
    s.offH = k ? 0 : s.offH + dt;
  },
  reload(s) {
    s.offL = s.offH = 99;
  },
  move(s, h, io) {
    const want = io.on('k_high') ? 1 : io.on('k_low') ? 0.42 : 0;
    s.w = toward(s.w, want, h * (want > s.w ? 0.9 : 0.55));
    s.pos += s.w * h * 3.6;
    s.a += s.w * h * 11;
  },
  status(_, io) {
    const [l, k] = [io.on('k_low'), io.on('k_high')];
    if (l && k) return ['warn', tr('高速與低速同時接通，繞組短路')];
    if ((l || k) && io.on('ol')) return ['warn', tr('過載了，接觸器卻還接通著')];
    if ((l || k) && io.on('stop')) return ['warn', tr('按下 stop 了，接觸器卻還接通著')];
    if (k) return ['on', io.on('high_sel') ? tr('高速運轉中') : tr('高速運轉，準備切回低速')];
    if (l) return ['on', io.on('high_sel') ? tr('低速運轉，滿 2 秒切高速') : tr('低速運轉中')];
    if (io.on('running')) return ['on', tr('換速空檔，兩個接觸器都斷開')];
    return ['off', io.on('ol') ? tr('過載，輸送帶停止') : tr('輸送帶停止')];
  },
  draw(s, io) {
    const g = stage(T.sage, 13, 7.6, 4.2);
    const [l, k, run] = [io.on('k_low'), io.on('k_high'), io.on('running')];
    g.shade(0.5, 0.4, 2.4, 1.2, 3.6, 0.15);
    const [kl, kh] = cabinet(g, 0.5, 0.4, [{ label: 'LOW', on: l, c: '#2E9BE6' }, { label: 'HIGH', on: k }], 3.2);
    if (l && k) spark(g, 1.7, 1.9, 2.2, s.t);
    g.box(4.6, 0.7, 0, 0.7, 0.5, 1.9, C.steel);
    gauge(g, 4.95, 1.2, 2.7, 0.9, s.w, C.orange);
    g.text('y', 4.95, 1.22, 1.2, tr('轉速'), 0.42, C.white);
    g.shade(3.2, 2.8, 9.4, 2, 1.6, 0.13);
    g.shade(9.2, 0.8, 3, 1.8, 1.8, 0.13);
    motorX(g, 8.6, 0.7, 0.78, '#386F9E');
    beltX(g, 3.2, 2.8, 9.2, 2, 1.5, s.pos);
    const n = 4;
    Array.from({ length: n }, (_, i) => wrap(s.pos + (i * 9.2) / n, 9.2))
      .sort((a, b) => a - b)
      .forEach((x) => {
        const o = clamp(Math.min(x, 9.2 - x) / 0.5, 0, 1);
        if (o > 0.3) crate(g, 3.2 + x, 3.8, 1.5, 0.95 * o);
      });
    if (s.w > 0.6) [3.2, 3.8, 4.4].forEach((y, i) => g.line([[4.4 + i, y, 2.9], [6 + i, y, 2.9]], C.white, 0.05, { so: 0.7 }));
    const [p1, p2, p3, p4] = station(g, 0.9, 5.4, [{ on: io.on('start') }, { on: io.on('stop'), c: C.red }, { on: io.on('high_sel'), knob: true }, { on: io.on('ol'), c: '#FFB02E' }], C.white);
    g.tag(...p1, -62, -46, 'start', io.on('start'));
    g.tag(...p2, 66, 6, 'stop', io.on('stop'));
    g.tag(...p3, -66, 26, 'high_sel', io.on('high_sel'));
    g.tag(...p4, 24, 50, 'ol', io.on('ol'), 'warn');
    g.tag(...kl, -78, -16, 'k_low', l);
    g.tag(...kh, 44, -92, 'k_high', k);
    g.tag(8.6, 4.8, 1.3, 20, 72, 'running', run);
    return g;
  },
});

/* ---------- BM-22 秤重分級 ---------- */

const WEIGHTS = [500, 468, 511, 541, 492, 505, 457, 517];
const SCALE: [number, number] = [4.3, 6.3];
const EXIT = 7.7;

export const grading = defineRig({
  ...T.dusk,
  aria: tr('秤重分級輸送線的 2.5D 動畫'),
  sensors: ['at_scale', 'weight'],
  smooth: ['belt', 'x', 'y', 'z', 'go', 'gr'],
  init: () => ({
    belt: 0,
    feed: 0,
    id: 1,
    on: 0,
    go: 0,
    gr: 0,
    read: 0,
    items: [{ id: 0, x: 1.6, y: 3.3, z: 1.5, g: WEIGHTS[0], cls: 0 }],
    bins: [0, 0],
  }),
  sense: (s) => ({ at_scale: s.on > 0, weight: s.read }),
  scan(s, io) {
    const at = s.items.find((i) => i.y < 3.5 && i.x > SCALE[0] - 0.2 && i.x < EXIT);
    if (!io.auto) {
      if (io.on('at_scale')) {
        const it = at ?? { id: s.id++, x: 5.3, y: 3.3, z: 1.5, g: 0, cls: 0 };
        if (!at) s.items = [...s.items.filter((i) => i.x > EXIT || i.y > 3.5), it];
        it.g = io.num('weight') || it.g;
      }
      s.on = Number(io.on('at_scale'));
      s.read = io.num('weight');
    }
    if (at) {
      if (io.on('gate_ok')) at.cls = 1;
      if (io.on('gate_reject')) at.cls = 2;
      const good = at.g >= 480 && at.g <= 520;
      if (at.cls === 1 && !good) blame(s, tr('重量不合格，卻放行到合格區'));
      if (at.cls === 2 && good) blame(s, tr('重量合格，卻被剔除了'));
    }
  },
  move(s, h, io) {
    const v = io.on('run') ? 1.75 * h : 0;
    s.belt += v;
    s.feed += v;
    s.go = toward(s.go, io.on('gate_ok') ? 1 : 0, h * 6);
    s.gr = toward(s.gr, io.on('gate_reject') ? 1 : 0, h * 6);
    if (io.auto && s.feed > 3.3) {
      s.feed -= 3.3;
      s.items = [...s.items, { id: s.id, x: 0.6 + s.feed, y: 3.3, z: 1.5, g: WEIGHTS[s.id++ % WEIGHTS.length], cls: 0 }];
    }
    const held = !io.auto && io.on('at_scale');
    s.items.forEach((i) => {
      if (i.cls === 2 && i.x >= EXIT) {
        i.y += h * 2.8;
        if (i.y > 4.3) i.z = Math.max(0.3, i.z - h * 2.6);
      } else if (i.x > 11.6) {
        i.x += h * 1.5;
        i.z -= h * 3;
      } else if (!(held && i.x < EXIT && i.x > 4)) i.x += v;
      if (i.x > EXIT + 1 && i.cls === 0 && i.y < 3.5) i.cls = -1;
    });
    s.items = s.items.filter((i) => {
      if (i.y > 6.2) s.bins[1] += 1;
      if (i.z < 0.3 && i.x > 11) s.bins[0] += 1;
      return i.y <= 6.2 && !(i.z < 0.3 && i.x > 11);
    });
    if (!io.auto) return;
    const w = s.items.find((i) => i.y < 3.5 && i.x > SCALE[0] && i.x < SCALE[1]);
    s.on = w ? s.on + h : 0;
    // 剛上秤台時讀值會晃動，約 0.3 秒後才穩定
    s.read = w ? Math.round(w.g + 90 * Math.exp(-s.on / 0.08) * Math.cos(s.on * 40)) : 0;
  },
  status(s, io) {
    if (io.on('gate_ok') && io.on('gate_reject')) return ['warn', tr('合格閘和剔除閘同時動作')];
    if (s.items.some((i) => i.cls === -1)) return ['off', tr('有產品沒有判定就流走了')];
    if (io.on('gate_ok')) return ['on', tr('重量合格，放行')];
    if (io.on('gate_reject')) return ['on', io.num('last_class') === 2 ? tr('重量過輕，剔除') : tr('重量過重，剔除')];
    if (!io.on('run')) return ['off', tr('線路停止')];
    return ['on', io.on('at_scale') ? tr('秤重中') : tr('等待下一件產品')];
  },
  draw(s, io) {
    const g = stage(T.dusk, 13.4, 7.8, 2.6);
    const [ok, rej] = [io.on('gate_ok'), io.on('gate_reject')];
    g.box(7.2, 0.4, 0, 1.2, 1.3, 1.2, C.ink);
    pusherY(g, 7.8, 0.4, 1.95, s.gr, 1.1, rej, 1.2);
    g.shade(0.2, 2.4, 11.4, 1.8, 1.5, 0.15);
    beltX(g, 0.2, 2.4, 4, 1.8, 1.5, s.belt);
    g.box(SCALE[0], 2.3, 0, 2, 2, 1, C.steel);
    g.box(SCALE[0], 2.3, 1.1, 2, 2, 0.38, io.on('at_scale') ? '#8EE0B9' : C.silver);
    beltX(g, 6.4, 2.4, 5.2, 1.8, 1.5, s.belt);
    const jar = (i: { x: number; y: number; z: number; g: number }) => {
      const k = clamp((i.g - 440) / 120, 0, 1);
      g.cyl('z', i.x, i.y, i.z, 0.42, 0.55 + k * 0.4, mix('#E9D3A1', '#C46A2B', k), { n: 8, cap: C.white });
    };
    const flat = s.items.filter((i) => i.y < 4.2).sort((p, q) => p.x - q.x);
    flat.filter((i) => i.x < 8.6).forEach(jar);
    // 合格閘：放行時抬起
    g.box(8.8, 2.1, 1.5, 0.22, 0.22, 1.5, C.white);
    const tip = 1.75 + s.go * 1.9;
    g.line([[8.9, 2.35, 2.05], [8.9, 2.35 + (1 - s.go) * 1.9, Math.max(2.05, tip)]], ok ? C.green : C.red, 0.16);
    flat.filter((i) => i.x >= 8.6).forEach(jar);
    g.poly([[7, 4.3, 1.45], [8.6, 4.3, 1.45], [8.6, 5.3, 0.9], [7, 5.3, 0.9]], C.silver);
    bin(g, 6.7, 5.3, 2.2, 1.9, 1, C.orange, () => s.items.filter((i) => i.y >= 4.2).forEach(jar));
    g.text('y', 7.8, 7.22, 0.35, tr('剔除 {0}', io.num('n_under') + io.num('n_over')), 0.5, C.white);
    g.box(11.6, 2.2, 0, 1.6, 2.2, 0.9, '#5E9C7E');
    g.text('y', 12.4, 4.42, 0.28, tr('合格 {0}', io.num('n_ok')), 0.44, C.white);
    const good = s.read >= 480 && s.read <= 520;
    panel(g, 3.4, 5.6, 0.9, 2.8, 1.1, [[`${s.read} g`, !s.read ? '#8A979E' : good ? '#2BD98F' : '#FFC94D']], 0.72);
    g.box(4.7, 5.44, 0, 0.24, 0.16, 0.9, C.steel);
    const [p1, p2] = station(g, 0.8, 5.6, [{ on: io.on('run'), knob: true }, { on: io.on('reset_cnt'), c: C.red }]);
    g.tag(...p1, -62, -26, 'run', io.on('run'));
    g.tag(...p2, 16, 54, 'reset_cnt', io.on('reset_cnt'));
    g.tag(4.4, 2.4, 1.5, -74, -78, 'at_scale', io.on('at_scale'), 'info');
    g.tag(6, 5.6, 1.9, 46, -106, 'weight', s.read > 0, 'info');
    g.tag(8.9, 2.3, 2.9, 66, -60, 'gate_ok', ok);
    g.tag(7.8, 1, 2.4, -20, -70, 'gate_reject', rej);
    return g;
  },
});

/* ---------- BM-16 雙氣壓缸 ---------- */

export const pressStation = defineRig({
  ...T.teal,
  aria: tr('兩支氣壓缸送料沖壓的 2.5D 動畫'),
  sensors: ['a0', 'a1', 'b0', 'b1'],
  smooth: ['a', 'b', 'x', 'z'],
  init: () => ({ a: 0, b: 0, id: 1, parts: [{ id: 0, x: 4.15, z: 1.2, hit: false }] }),
  sense: (s) => ({ a0: s.a < 0.02, a1: s.a > 0.98, b0: s.b < 0.02, b1: s.b > 0.98 }),
  move(s, h, io) {
    const speed = h / 0.75;
    if (io.auto) {
      s.a = toward(s.a, io.on('ya') ? 1 : 0, speed);
      s.b = toward(s.b, io.on('yb') ? 1 : 0, speed);
    } else {
      const at = (lo: string, hi: string) => (io.on(lo) === io.on(hi) ? 0.5 : io.on(hi) ? 1 : 0);
      s.a = toward(s.a, at('a0', 'a1'), speed * 1.6);
      s.b = toward(s.b, at('b0', 'b1'), speed * 1.6);
    }
    const front = 3.7 + s.a * 2.6;
    s.parts.forEach((p) => {
      if (p.x > 9.3) p.z -= h * 3.5;
      if (p.x > 7.4) p.x += h * 2.2;
      else if (p.x - 0.45 < front) {
        const step = front + 0.45 - p.x;
        p.x += step;
        // 新工件把已沖好的工件往出口推
        s.parts.forEach((q) => {
          if (q !== p && q.x > p.x - 0.2 && q.x - p.x < 0.95) q.x = p.x + 0.95;
        });
      }
      if (s.b > 0.95 && Math.abs(p.x - 6.75) < 0.3) p.hit = true;
    });
    s.parts = s.parts.filter((p) => p.z > -0.4);
    if (s.a < 0.03 && !s.parts.some((p) => p.x < 5.2)) s.parts = [...s.parts, { id: s.id++, x: 4.15, z: 1.2, hit: false }];
  },
  status(_, io) {
    const [ya, yb] = [io.on('ya'), io.on('yb')];
    if (yb && !ya) return ['warn', tr('A 缸沒有伸出，B 缸卻動作了')];
    if (io.on('fault')) return ['warn', tr('步驟逾時：到位開關沒有動作')];
    const step = io.num('seq_step');
    if (ya && yb) return ['on', tr('B 缸下壓')];
    if (ya) return ['on', step === 3 ? tr('B 缸縮回') : tr('A 缸伸出送料')];
    if (step === 4) return ['on', tr('A 缸縮回')];
    return ['off', io.on('a0') && io.on('b0') ? tr('兩缸在原點，按 start 開始') : tr('兩缸縮回中')];
  },
  draw(s, io) {
    const g = stage(T.teal, 11.4, 6.6, 4.2);
    const [ya, yb, fault] = [io.on('ya'), io.on('yb'), io.on('fault')];
    // 沖壓機架
    g.shade(5.8, 1, 1.9, 2.6, 5, 0.17);
    g.box(6, 1, 0, 1.5, 0.5, 5.2, C.steel);
    g.shade(0.6, 1.8, 9, 1.6, 1.2, 0.15);
    g.box(0.6, 1.7, 0, 9, 1.8, 0.8, C.dark);
    g.box(3.6, 1.9, 0.8, 6, 1.4, 0.4, C.silver);
    pusherX(g, 0.8, 2.6, 1.55, s.a, 2.6, ya, 2.4, 0.9);
    const sorted = s.parts.slice().sort((p, q) => p.x - q.x);
    const die = 3.35 - s.b * 1.2;
    const work = (p: { x: number; z: number; hit: boolean }) => {
      g.box(p.x - 0.45, 2.15, p.z, 0.9, 0.9, p.hit ? 0.4 : 0.6, p.hit ? C.yellow : C.wood);
      if (p.hit) g.disc('z', p.x, 2.6, p.z + 0.41, 0.24, C.ink);
    };
    sorted.filter((p) => p.x < 7.4).forEach(work);
    // B 缸
    g.cyl('z', 6.75, 2.6, die, 0.42, 0.35, yb ? C.green : C.red, { n: 10 });
    g.cyl('z', 6.75, 2.6, die + 0.35, 0.13, Math.max(0.05, 3.9 - die - 0.35), C.white, { n: 5 });
    g.cyl('z', 6.75, 2.6, 3.9, 0.52, 1.4, C.teal, { n: 12 });
    g.box(6.1, 1.4, 4.4, 1.3, 0.9, 0.3, C.steel);
    sorted.filter((p) => p.x >= 7.4).forEach(work);
    bin(g, 9.7, 1.7, 1.6, 1.8, 0.7, C.orange);
    // 到位開關
    const lim = (x: number, y: number, z: number, n: string, dx: number, dy: number) => {
      g.box(x - 0.12, y - 0.12, z - 0.12, 0.24, 0.24, 0.24, C.ink);
      g.lamp(x, y + 0.13, z + 0.05, 0.1, C.green, io.on(n));
      g.tag(x, y + 0.13, z, dx, dy, n, io.on(n), 'info');
    };
    lim(1.3, 3.1, 1.95, 'a0', -56, 14);
    lim(3, 3.1, 1.95, 'a1', -112, 34);
    lim(7.4, 2.8, 5, 'b0', 62, -22);
    lim(7.4, 2.8, 4.1, 'b1', 82, 6);
    beacon(g, 9.8, 0.7, 0, C.red, fault, 0.34);
    panel(g, 2.6, 5.6, 0.7, 2.6, 1, [[tr('步驟 {0}', io.num('seq_step')), '#FFC94D']], 0.6);
    g.box(3.8, 5.44, 0, 0.24, 0.16, 0.7, C.steel);
    const [p1, p2, p3] = station(g, 7.4, 4.7, [{ on: io.on('start') }, { on: io.on('reset'), c: '#2E9BE6' }, { on: io.on('cont'), knob: true }]);
    g.tag(...p1, -74, 12, 'start', io.on('start'));
    g.tag(...p2, 66, 24, 'reset', io.on('reset'));
    g.tag(...p3, -30, 52, 'cont', io.on('cont'));
    g.tag(2, 2.6, 2.1, -70, -66, 'ya', ya);
    g.tag(6.4, 2.6, 5.1, -80, -14, 'yb', yb);
    g.tag(9.8, 0.7, 0.6, 44, -44, 'fault', fault, 'warn');
    return g;
  },
});
