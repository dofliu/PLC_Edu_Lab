/** 建築與生活類題目：洗手台、自動門、停車場、紅綠燈、火警、販賣機、洗車機、警報盤與塔燈 */
import { clamp, darken, lighten, mix, type Iso, type Vec3 } from '../engine';
import { C, T, beacon, button, car, fan, flame, panel, person, pipe, smoke, sound, spray, stage, station, stream, tower, tree, walls } from '../parts';
import { blame, defineRig, rising, toward, wrap } from '../rig';
import { tr } from '../../i18n';

/* ---------- L-06 洗手台 ---------- */

export const washroom = defineRig({
  ...T.sky,
  aria: tr('感應洗手台與烘手機的 2.5D 動畫'),
  sensors: ['hand_wash', 'hand_dry'],
  smooth: ['hw', 'hd'],
  init: () => ({ hw: 0, hd: 0, wash: false, dry: false, sinceW: 9, sinceD: 9 }),
  sense: (s) => ({ hand_wash: s.wash, hand_dry: s.dry }),
  scan(s, io, dt) {
    s.sinceW = io.on('hand_wash') ? 0 : s.sinceW + dt;
    s.sinceD = io.on('hand_dry') ? 0 : s.sinceD + dt;
  },
  reload(s) {
    s.sinceW = 9;
    s.sinceD = 9;
  },
  move(s, h, io) {
    const u = wrap(s.t, 12);
    const w = io.auto ? u > 1 && u < 3.6 : io.on('hand_wash');
    const d = io.auto ? u > 5 && u < 7.6 : io.on('hand_dry');
    s.hw = toward(s.hw, w ? 1 : 0, h * 4);
    s.hd = toward(s.hd, d ? 1 : 0, h * 4);
    s.wash = io.auto ? s.hw > 0.7 : w;
    s.dry = io.auto ? s.hd > 0.7 : d;
  },
  status(s, io) {
    const [water, air, lock] = [io.on('water_valve'), io.on('dryer_fan'), io.on('maint_stop')];
    if (lock && (water || air)) return ['warn', tr('保養鎖定中，{0}卻還在動作', water ? tr('水閥') : tr('烘手機'))];
    if (lock) return ['off', tr('清潔保養鎖定，設備停用')];
    if (water && s.sinceW > 1.3) return ['warn', tr('手離開超過 1 秒，水還沒關')];
    if (air && s.sinceD > 2.3) return ['warn', tr('手離開超過 2 秒，烘手機還沒停')];
    if (io.on('hand_wash') && !water) return ['off', tr('手在水龍頭下，還沒出水')];
    if (io.on('hand_dry') && !air) return ['off', tr('手在烘手機下，還沒送風')];
    if (water) return ['on', io.on('hand_wash') ? tr('出水中') : tr('手已移開，延時 1 秒關水')];
    if (air) return ['on', io.on('hand_dry') ? tr('熱風烘手中') : tr('手已移開，延時 2 秒停機')];
    return ['off', tr('等待使用者伸手')];
  },
  draw(s, io) {
    const g = stage(T.sky, 10.6, 5, 5.2);
    const [water, air, lock] = [io.on('water_valve'), io.on('dryer_fan'), io.on('maint_stop')];
    walls(g, 10.6, 5, 5, '#CFE3EA');
    for (let i = 1; i < 5; i++) g.line([[0, 0.01, i], [10.6, 0.01, i]], '#B6CFD9', 0.03);
    for (let i = 1; i < 10; i++) g.line([[i * 1.06, 0.01, 0], [i * 1.06, 0.01, 5]], '#B6CFD9', 0.03);
    // 鏡子
    g.poly([[1.4, 0.05, 2.9], [5, 0.05, 2.9], [5, 0.05, 4.7], [1.4, 0.05, 4.7]], '#9CC6D6');
    g.poly([[1.8, 0.06, 2.9], [2.6, 0.06, 2.9], [3.6, 0.06, 4.7], [2.8, 0.06, 4.7]], '#C5E2EB');
    g.outline([[1.4, 0.07, 2.9], [5, 0.07, 2.9], [5, 0.07, 4.7], [1.4, 0.07, 4.7]], C.white, 3);
    // 檯面、洗手槽與水龍頭
    g.box(0.8, 0, 0, 4.8, 2.4, 1.7, C.teal);
    g.box(0.8, 0, 1.7, 4.8, 2.5, 0.2, C.white);
    g.poly(g.circle('z', 3.2, 1.35, 1.92, 0.95, 26), '#BFD0D6');
    g.poly(g.circle('z', 3.2, 1.35, 1.93, 0.75, 26), water ? '#7CCDF0' : '#9DB2BA');
    g.cyl('z', 3.2, 0.35, 1.9, 0.16, 0.95, C.silver, { n: 6 });
    g.line([[3.2, 0.35, 2.85], [3.2, 1.35, 2.85]], C.silver, 0.24);
    g.lamp(3.2, 1.45, 2.78, 0.09, C.green, io.on('hand_wash'));
    if (water) stream(g, 3.2, 1.35, 2.7, 1.95, s.t, '#4FB7E6', 0.18);
    const hands = (x: number, y: number, z: number, k: number) => {
      if (k < 0.03) return;
      const reach = (1 - k) * 2.2;
      [-0.24, 0.24].forEach((o) => {
        g.line([[x + o, y + reach + 1.5, z - 0.1], [x + o, y + reach + 0.4, z]], C.orange, 0.34, { so: k });
        g.line([[x + o, y + reach + 0.4, z], [x + o * 0.8, y + reach, z]], '#F0C9A4', 0.26, { so: k });
      });
    };
    hands(3.2, 1.3, 2.25, s.hw);
    // 烘手機
    g.box(7.4, 0, 2.6, 1.7, 0.9, 1.5, C.white);
    g.box(7.7, 0.9, 2.7, 1.1, 0.12, 0.4, C.ink);
    g.lamp(8.8, 0.95, 3.8, 0.12, C.green, io.on('hand_dry'));
    if (air) [-0.4, -0.13, 0.13, 0.4].forEach((o, i) => g.line([[8.25 + o, 0.8, 2.55], [8.25 + o * 1.5, 0.9, 1.3]], '#FF9A5C', 0.09, { da: [8, 7], df: -s.t * 90 - i * 4 }));
    hands(8.25, 0.9, 1.9, s.hd);
    // 保養立牌
    if (lock) {
      g.poly([[5.9, 3.6, 0], [7.1, 3.6, 0], [6.8, 3.4, 1.6], [6.2, 3.4, 1.6]], C.yellow);
      g.text('y', 6.5, 3.6, 0.55, tr('保養中'), 0.36, C.ink);
    }
    const [p] = station(g, 9.2, 3, [{ on: lock, knob: true }]);
    g.tag(...p, 26, 46, 'maint_stop', lock, 'warn');
    g.tag(3.2, 1.4, 2.75, -96, -34, 'hand_wash', io.on('hand_wash'), 'info');
    g.tag(3.3, 1.35, 2.4, -92, 52, 'water_valve', water);
    g.tag(8.8, 0.95, 3.8, 56, -40, 'hand_dry', io.on('hand_dry'), 'info');
    g.tag(8, 0.9, 2.7, -70, 86, 'dryer_fan', air);
    return g;
  },
});

/* ---------- BM-18 自動門 ---------- */

export const autoDoor = defineRig({
  ...T.dusk,
  aria: tr('商店自動門的 2.5D 動畫'),
  sensors: ['sensor', 'open_lim', 'closed_lim'],
  smooth: ['d', 'py'],
  init: () => ({ d: 0.55, folks: [] as { id: number; py: number; wait: number; back: boolean }[], id: 0, gap: 2, n: 0, manual: false }),
  sense: (s) => ({ sensor: s.folks.some((p) => p.py > 1.2 && p.py < 5.6), open_lim: s.d > 0.995, closed_lim: s.d < 0.005 }),
  move(s, h, io) {
    const [o, c] = [io.on('open_motor'), io.on('close_motor')];
    if (io.auto) s.d = clamp(s.d + (Number(o) - Number(c)) * h * 0.85, 0, 1);
    else {
      const want = io.on('open_lim') ? 1 : io.on('closed_lim') ? 0 : 0.5;
      s.d = toward(s.d, want, h * 1.6);
    }
    if (!io.auto) {
      const here = s.folks[0];
      if (io.on('sensor')) s.folks = [here ?? { id: s.id++, py: 6.6, wait: 0, back: false }];
      else s.folks = here ? [here] : [];
      s.folks.forEach((p) => (p.py = io.on('sensor') ? toward(p.py, 4.6, h * 3) : p.py + h * 3));
      s.folks = s.folks.filter((p) => p.py < 7.4);
      return;
    }
    s.folks.forEach((p) => {
      if (p.back) p.py += h * 2;
      else if (p.py > 4 && p.py - h * 2 <= 4 && s.d < 0.8) {
        p.wait += h;
        if (p.wait > 3) p.back = true;
      } else p.py -= h * 2;
    });
    s.folks = s.folks.filter((p) => p.py > 0.2 && p.py < 7.6);
    s.gap -= h;
    if (s.gap <= 0) {
      s.folks = [...s.folks, { id: s.id++, py: 7.4, wait: 0, back: false }];
      s.n += 1;
      // 兩個人一組：第二個人剛好在門關到一半時走近，考驗防夾
      s.gap = s.n % 2 ? 6.6 : 11;
    }
  },
  status(s, io) {
    const [o, c, who] = [io.on('open_motor'), io.on('close_motor'), io.on('sensor')];
    if (o && c) return ['warn', tr('開門和關門馬達同時動作')];
    if (c && who) return ['warn', tr('有人在門口，門卻還在關')];
    if (o && io.on('open_lim')) return ['warn', tr('門已經全開，開門馬達還在推')];
    if (c && io.on('closed_lim')) return ['warn', tr('門已經全關，關門馬達還在推')];
    if (o) return ['on', tr('開門中')];
    if (c) return ['on', tr('關門中')];
    if (io.on('open_lim')) return ['on', who ? tr('門開著，有人通過') : tr('門開著，等 3 秒後關門')];
    if (io.on('closed_lim')) {
      if (who) return ['off', io.on('lock') ? tr('夜間上鎖，門不會開') : tr('有人靠近，門還沒開')];
      return ['off', io.on('lock') ? tr('夜間上鎖') : tr('門關著，等待客人')];
    }
    return ['off', tr('門停在半開位置，馬達沒有動作')];
  },
  draw(s, io) {
    const g = stage(T.dusk, 10.4, 7.6, 5);
    const [o, c, who, lock] = [io.on('open_motor'), io.on('close_motor'), io.on('sensor'), io.on('lock')];
    const Y = 2.6;
    const lit = !lock;
    // 店內
    g.poly([[0.6, 0.2, 0], [9.8, 0.2, 0], [9.8, 0.2, 3.8], [0.6, 0.2, 3.8]], lit ? '#F2D59B' : '#4A4672');
    g.poly([[0.6, 0.2, 0.01], [9.8, 0.2, 0.01], [9.8, Y, 0.01], [0.6, Y, 0.01]], lit ? '#E7C27E' : '#3E3A64');
    [1, 7.2].forEach((x) => {
      g.box(x, 0.4, 0, 2.2, 0.7, 2.6, lit ? C.white : '#5B568B');
      [0.7, 1.6].forEach((z) => [0.3, 0.9, 1.5].forEach((u, i) => g.box(x + u, 1.1, z, 0.36, 0.12, 0.5, [C.orange, C.teal, C.yellow][i])));
    });
    const inside = s.folks.filter((p) => p.py < Y + 0.1);
    const outside = s.folks.filter((p) => p.py >= Y + 0.1).sort((a, b) => a.py - b.py);
    const walk = (p: { id: number; py: number }) => person(g, 5.2, p.py, 0, [C.blue, C.orange, C.teal][p.id % 3], 1, 1.5);
    inside.forEach(walk);
    // 門面：兩側固定玻璃，中間兩扇滑門
    const pane = (x0: number, x1: number, y: number, tint: string, op: number) => {
      g.poly([[x0, y, 0], [x1, y, 0], [x1, y, 3], [x0, y, 3]], tint, op);
      g.outline([[x0, y, 0], [x1, y, 0], [x1, y, 3], [x0, y, 3]], C.white, 2.6);
    };
    const shift = s.d * 1.45;
    pane(3.7 - shift, 5.2 - shift, Y, '#A9DCEB', 0.42);
    pane(5.2 + shift, 6.7 + shift, Y, '#A9DCEB', 0.42);
    pane(0.6, 3.7, Y + 0.12, '#A9DCEB', 0.28);
    pane(6.7, 9.8, Y + 0.12, '#A9DCEB', 0.28);
    g.box(0.6, Y, 3, 9.2, 0.35, 0.9, C.orange);
    g.text('y', 5.2, Y + 0.36, 3.24, lock ? tr('已打烊') : tr('歡迎光臨'), 0.56, C.white);
    g.box(4.9, Y + 0.35, 2.85, 0.6, 0.2, 0.22, C.ink);
    g.lamp(5.2, Y + 0.56, 2.96, 0.09, C.green, who);
    g.poly([[3.6, 3.1, 0.02], [6.8, 3.1, 0.02], [6.8, 5.6, 0.02], [3.6, 5.6, 0.02]], who ? C.green : '#8F8AC2', 0.35);
    outside.forEach(walk);
    const lim = (x: number, n: string, dx: number, dy: number) => {
      g.lamp(x, Y + 0.38, 3.75, 0.13, C.green, io.on(n));
      g.tag(x, Y + 0.38, 3.75, dx, dy, n, io.on(n), 'info');
    };
    lim(2.2, 'open_lim', -86, -22);
    lim(8.2, 'closed_lim', 66, -46);
    const [p] = station(g, 8.6, 5.4, [{ on: lock, knob: true }]);
    g.tag(...p, 26, 44, 'lock', lock);
    g.tag(5.2, Y + 0.56, 2.9, 20, -108, 'sensor', who, 'info');
    g.tag(3.9 - shift, Y, 1.2, -96, 40, 'open_motor', o);
    g.tag(6.5 + shift, Y + 0.12, 0.8, 58, 60, 'close_motor', c);
    return g;
  },
});

/* ---------- 停車場 B-05、L-08 ---------- */

interface Car {
  id: number;
  x: number;
  y: number;
  slot: number;
  mode: 'wait' | 'in' | 'park' | 'out';
  c: string;
}

interface LotNames {
  capacity: number;
  carIn: string;
  carOut: string;
  request?: string;
  reset: string;
  free: string;
  full: string;
  open?: string;
  gate: string;
}

const PAINT = ['#E2694A', '#2E6FD9', '#F7F3E4', '#19A37D', '#F2B21B', '#7A5FC0', '#C9D2D4'];
const LANE = 4.5;
const slotAt = (i: number, cap: number): [number, number] => {
  const back = Math.ceil(cap / 2);
  return i < back ? [3.6 + i * 1.75, 1.6] : [3.6 + (i - back) * 1.75, 7.2];
};

function parkingLot(n: LotNames, title: string) {
  const enterAt = 1.4;
  const count = (s: { cars: Car[] }) => s.cars.filter((c) => c.mode === 'park' || c.mode === 'in').length;
  return defineRig({
    ...T.slate,
    aria: tr('{0}的 2.5D 動畫', title),
    sensors: [n.carIn, n.carOut, ...(n.request ? [n.request] : [])],
    smooth: ['x', 'y', 'arm'],
    init: () => ({ cars: [] as Car[], id: 0, gap: 0.6, leave: 9, arm: 0, n: 0, wait: 0, e: {} as Record<string, boolean> }),
    sense: (s) => ({
      [n.carIn]: s.cars.some((c) => c.mode === 'in' && c.x > enterAt + 0.5 && c.x < enterAt + 1.6 && Math.abs(c.y - LANE) < 0.1),
      [n.carOut]: s.cars.some((c) => c.mode === 'out' && c.x > 10.7 && c.x < 11.8),
      ...(n.request ? { [n.request]: s.cars.some((c) => c.mode === 'wait' && c.x > 0.1) } : {}),
    }),
    scan(s, io) {
      const cameIn = rising(s.e, 'in', io.on(n.carIn));
      const wentOut = rising(s.e, 'out', io.on(n.carOut));
      if (io.on(n.reset)) {
        // 盤點歸零時場內清空，實際車數才會和計數一致
        s.n = 0;
        s.cars = s.cars.filter((c) => c.mode === 'wait');
        s.leave = 6;
      } else {
        if (cameIn && !wentOut) s.n = Math.min(n.capacity, s.n + 1);
        if (wentOut && !cameIn) s.n = Math.max(0, s.n - 1);
      }
      if (io.auto) return;
      // 手動：進場訊號停進一台，出場訊號開走一台
      const spot = () => Array.from({ length: n.capacity }, (_, i) => i).find((i) => !s.cars.some((c) => c.slot === i && c.mode !== 'out')) ?? -1;
      if (cameIn && spot() >= 0) {
        const waiting = s.cars.find((c) => c.mode === 'wait');
        if (waiting) Object.assign(waiting, { mode: 'in', slot: spot() });
        else s.cars = [...s.cars, { id: s.id++, x: enterAt, y: LANE, slot: spot(), mode: 'in', c: PAINT[s.id % PAINT.length] }];
      }
      if (wentOut) {
        const parked = s.cars.find((c) => c.mode === 'park');
        if (parked) parked.mode = 'out';
      }
      if (n.request) {
        const w = s.cars.some((c) => c.mode === 'wait');
        if (io.on(n.request) && !w) s.cars = [...s.cars, { id: s.id++, x: -0.2, y: LANE, slot: -1, mode: 'wait', c: PAINT[s.id % PAINT.length] }];
        if (!io.on(n.request) && w) s.cars = s.cars.filter((c) => c.mode !== 'wait');
      }
    },
    reload(s) {
      s.n = 0;
      s.cars = s.cars.filter((c) => c.mode === 'wait');
    },
    move(s, h, io) {
      const open = io.on(n.gate);
      const entering = s.cars.some((c) => c.mode === 'in' && c.x < enterAt + 1.9 && Math.abs(c.y - LANE) < 0.1);
      s.arm = toward(s.arm, open || entering ? 1 : 0, h * 2.6);
      const v = 3 * h;
      s.cars.forEach((c) => {
        if (c.mode === 'wait') {
          c.x = Math.min(0.2, c.x + v);
          const free = Array.from({ length: n.capacity }, (_, i) => i).find((i) => !s.cars.some((q) => q.slot === i && q.mode !== 'wait'));
          const exiting = s.cars.some((q) => q.mode === 'out');
          if (io.auto && c.x >= 0.2 && open && s.arm > 0.9 && !entering && !exiting) {
            if (free === undefined) blame(s, tr('車位已滿，柵欄卻讓車子進場'));
            else {
              c.mode = 'in';
              c.slot = free;
            }
          }
          return;
        }
        const [sx, sy] = slotAt(Math.max(0, c.slot), n.capacity);
        if (c.mode === 'in') {
          if (c.x < sx - 0.01) c.x = Math.min(sx, c.x + v);
          else if (Math.abs(c.y - sy) > 0.01) c.y = toward(c.y, sy, v);
          else c.mode = 'park';
        } else if (c.mode === 'out') {
          if (Math.abs(c.y - LANE) > 0.01) c.y = toward(c.y, LANE, v);
          else {
            c.slot = -1;
            c.x += v;
          }
        }
      });
      s.cars = s.cars.filter((c) => c.x < 13.4);
      if (!io.auto) return;
      s.gap -= h;
      if (s.gap <= 0 && !s.cars.some((c) => c.mode === 'wait')) {
        s.cars = [...s.cars, { id: s.id++, x: -1.6, y: LANE, slot: -1, mode: 'wait', c: PAINT[s.id % PAINT.length] }];
        s.gap = 2.4;
      }
      s.leave -= h;
      const busy = s.cars.some((c) => c.mode === 'out' || c.mode === 'in');
      if (s.leave <= 0 && !busy && count(s) >= Math.ceil(n.capacity / 2)) {
        const parked = s.cars.filter((c) => c.mode === 'park').sort((a, b) => a.id - b.id)[0];
        if (parked) {
          parked.mode = 'out';
          s.leave = count(s) >= n.capacity - 1 ? 5 : 8;
        }
      }
    },
    status(s, io) {
      const free = io.num(n.free);
      const [gate, full] = [io.on(n.gate), io.on(n.full)];
      if (gate && s.n >= n.capacity) return ['warn', tr('車位已滿，柵欄卻打開了')];
      if (free !== n.capacity - s.n) return ['off', tr('剩餘車位和場內車輛數對不上')];
      if (full !== s.n >= n.capacity) return full ? ['warn', tr('還有車位，滿位燈卻亮了')] : ['off', tr('車位已滿，滿位燈還沒亮')];
      if (full) return ['on', tr('車位已滿，禁止進場')];
      if (n.request && io.on(n.request) && !gate) return ['off', tr('有車等待進場，柵欄還沒開')];
      if (!n.request && !gate) return ['off', tr('還有車位，柵欄沒有放行')];
      return ['on', n.request && !io.on(n.request) ? tr('尚有車位，等待車輛進場') : tr('尚有車位，放行進場')];
    },
    draw(s, io) {
      const g = stage(T.slate, 12.6, 9, 2.6);
      const [gate, full] = [io.on(n.gate), io.on(n.full)];
      const open = n.open ? io.on(n.open) : !full;
      g.poly([[-0.4, 3.5, 0.01], [13, 3.5, 0.01], [13, 5.5, 0.01], [-0.4, 5.5, 0.01]], '#47565F');
      for (let x = 0.4; x < 12.6; x += 1.4) g.line([[x, 4.5, 0.02], [x + 0.7, 4.5, 0.02]], '#E9DFC0', 0.08);
      const slots = Array.from({ length: n.capacity }, (_, i) => slotAt(i, n.capacity));
      slots.forEach(([x, y], i) => {
        const [y0, y1] = y < LANE ? [0.4, 2.9] : [6, 8.5];
        const used = s.cars.some((c) => c.slot === i && c.mode === 'park');
        g.poly([[x - 0.78, y0, 0.01], [x + 0.78, y0, 0.01], [x + 0.78, y1, 0.01], [x - 0.78, y1, 0.01]], used ? '#6A5F62' : '#4C7A6C');
        g.line([[x - 0.83, y0, 0.02], [x - 0.83, y1, 0.02]], C.white, 0.06);
        g.line([[x + 0.83, y0, 0.02], [x + 0.83, y1, 0.02]], C.white, 0.06);
      });
      tree(g, 11.6, 1.2, 1.2);
      const draw = (c: Car) => {
        const moving = Math.abs(c.y - LANE) < 0.05;
        car(g, c.x, c.y, moving ? 'x' : 'y', c.c, moving || c.y > LANE ? 1 : -1);
      };
      const order = s.cars.slice().sort((a, b) => a.x + a.y - b.x - b.y);
      order.filter((c) => c.y < 3.5).forEach(draw);
      // 看板
      g.box(0.8, 1.6, 0, 0.22, 0.16, 1.4, C.steel);
      g.box(2.4, 1.6, 0, 0.22, 0.16, 1.4, C.steel);
      panel(g, 0.4, 1.8, 1.3, 2.5, 1.7, [[tr('剩 {0} 位', io.num(n.free)), full ? '#FF8A75' : '#2BD98F']], 0.75);
      g.lamp(0.75, 1.82, 1.55, 0.13, C.red, full);
      g.lamp(2.55, 1.82, 1.55, 0.13, C.green, open);
      // 入口柵欄
      g.box(enterAt - 0.2, 3, 0, 0.4, 0.4, 1.1, C.yellow);
      order.filter((c) => c.y >= 3.5 && c.y < 5.6 && c.x < enterAt).forEach(draw);
      const a = s.arm * 1.35;
      const tip: Vec3 = [enterAt, 3.3 + Math.cos(a) * 2.3, 0.95 + Math.sin(a) * 2.3];
      g.line([[enterAt, 3.3, 0.95], tip], gate ? C.green : C.red, 0.17);
      g.line([[enterAt, 3.3, 0.95], tip], C.white, 0.07, { da: [8, 10] });
      order.filter((c) => c.y >= 3.5 && c.y < 5.6 && c.x >= enterAt).forEach(draw);
      order.filter((c) => c.y >= 5.6).forEach(draw);
      const loop = (x: number, on: boolean) => g.outline([[x - 0.4, 3.9, 0.02], [x + 0.4, 3.9, 0.02], [x + 0.4, 5.1, 0.02], [x - 0.4, 5.1, 0.02]], on ? C.green : '#A9B7BD', 2.4);
      loop(enterAt + 1, io.on(n.carIn));
      loop(11.2, io.on(n.carOut));
      const [p] = station(g, 1.2, 7, [{ on: io.on(n.reset), c: C.red }]);
      g.tag(...p, -34, 46, n.reset, io.on(n.reset));
      g.tag(enterAt + 1, 5.1, 0.05, -78, 58, n.carIn, io.on(n.carIn), 'info');
      g.tag(11.2, 5.1, 0.05, 34, 56, n.carOut, io.on(n.carOut), 'info');
      if (n.request) g.tag(0.2, LANE + 0.5, 0.6, -40, 62, n.request, io.on(n.request), 'info');
      g.tag(0.75, 1.82, 1.6, -78, -10, n.full, full, 'warn');
      if (n.open) g.tag(2.55, 1.82, 1.6, 66, -86, n.open, open);
      g.tag(enterAt, 3.3, 1.1, n.open ? -100 : 96, n.open ? 14 : -96, n.gate, gate);
      return g;
    },
  });
}

export const parkingRetain = parkingLot(
  { capacity: 8, carIn: 'car_in', carOut: 'car_out', request: 'entry_request', reset: 'reset_count', free: 'free_spaces', full: 'full_lamp', gate: 'gate_open' },
  tr('八格停車場車位計數')
);
export const parkingFive = parkingLot(
  { capacity: 5, carIn: 'car_enter', carOut: 'car_exit', reset: 'reset_lot', free: 'free_spots', full: 'full_lamp', open: 'open_lamp', gate: 'gate_allow' },
  tr('五格停車場剩餘車位顯示')
);

/* ---------- BM-04 十字路口 ---------- */

const STOP_AT = 3;
const LEN = 11;

export const crossroads = defineRig({
  ...T.sage,
  aria: tr('十字路口交通號誌的 2.5D 動畫'),
  smooth: ['q'],
  init: () => ({
    id: 6,
    ns: [{ id: 0, q: 1.8 }, { id: 1, q: 0 }, { id: 2, q: 7.4 }],
    ew: [{ id: 3, q: 2.6 }, { id: 4, q: 0.6 }, { id: 5, q: 8.6 }],
    turn: 0,
  }),
  move(s, h, io) {
    const night = !io.on('run');
    // 夜間閃黃：減速後輪流通過
    s.turn = Math.floor(s.t / 3) % 2;
    (['ns', 'ew'] as const).forEach((dir, k) => {
      const other = dir === 'ns' ? s.ew : s.ns;
      const clear = !other.some((c) => c.q > STOP_AT + 0.3 && c.q < STOP_AT + 4.3);
      const green = night ? io.on(`${dir}_yellow`) || s.turn === k : io.on(`${dir}_green`);
      const pass = night ? s.turn === k && clear : green && clear;
      const lane = s[dir].sort((a, b) => b.q - a.q);
      lane.forEach((c, i) => {
        const ahead = i > 0 ? lane[i - 1].q - 2.3 : Infinity;
        let next = c.q + h * (night ? 1.8 : 3.2);
        if (c.q <= STOP_AT && next > STOP_AT && !pass) next = STOP_AT;
        c.q = Math.max(c.q, Math.min(next, ahead));
      });
      s[dir] = lane.map((c) => (c.q > LEN + 1.5 ? { id: s.id++, q: Math.min(-1.5, Math.min(...lane.map((v) => v.q)) - 2.4) } : c));
    });
  },
  status(_, io) {
    const lit = (d: string) => ['red', 'yellow', 'green'].filter((c) => io.on(`${d}_${c}`));
    const [ns, ew] = [lit('ns'), lit('ew')];
    if (io.on('ns_green') && io.on('ew_green')) return ['warn', tr('兩個方向同時綠燈，車子會相撞')];
    if (ns.length > 1 || ew.length > 1) return ['warn', tr('{0}向同時亮了兩盞燈', ns.length > 1 ? tr('南北') : tr('東西'))];
    if (!io.on('run')) {
      if ([...ns, ...ew].some((c) => c !== 'yellow')) return ['off', tr('夜間模式，應該只有黃燈閃爍')];
      return io.num('phase') === 0 ? ['on', tr('夜間模式，黃燈閃爍')] : ['off', tr('夜間模式，phase 應該是 0')];
    }
    if ((ns[0] === 'green' || ns[0] === 'yellow') && ew[0] !== 'red') return ['warn', tr('南北向通行中，東西向卻不是紅燈')];
    if ((ew[0] === 'green' || ew[0] === 'yellow') && ns[0] !== 'red') return ['warn', tr('東西向通行中，南北向卻不是紅燈')];
    if (!ns.length || !ew.length) return ['off', tr('run 已開，還有方向沒有亮燈')];
    if (ns[0] === 'red' && ew[0] === 'red') return ['on', tr('全紅，清空路口')];
    const [d, c] = ns[0] === 'red' ? [tr('東西'), ew[0]] : [tr('南北'), ns[0]];
    return ['on', tr('{0}向{1}', d, c === 'green' ? tr('綠燈通行') : tr('黃燈，準備停車'))];
  },
  draw(s, io) {
    const night = !io.on('run');
    const g = stage(T.sage, 11, 11, 1.4);
    g.sky = night ? '#33414C' : null;
    const dim = (c: string) => (night ? darken(c, 0.45) : c);
    g.poly([[-0.4, -0.4, 0.005], [11.4, -0.4, 0.005], [11.4, 11.4, 0.005], [-0.4, 11.4, 0.005]], dim('#9CC3A0'));
    const [r0, r1] = [4, 7];
    g.poly([[r0, -0.4, 0.01], [r1, -0.4, 0.01], [r1, 11.4, 0.01], [r0, 11.4, 0.01]], dim('#59666E'));
    g.poly([[-0.4, r0, 0.012], [11.4, r0, 0.012], [11.4, r1, 0.012], [-0.4, r1, 0.012]], dim('#59666E'));
    for (let u = 0; u < 11; u += 1.2) {
      if (u > r0 - 1 && u < r1) continue;
      g.line([[5.5, u, 0.02], [5.5, u + 0.6, 0.02]], dim('#EDE3BE'), 0.07);
      g.line([[u, 5.5, 0.02], [u + 0.6, 5.5, 0.02]], dim('#EDE3BE'), 0.07);
    }
    for (let i = 0; i < 6; i++) {
      const u = r0 + 0.25 + i * 0.5;
      g.line([[u, 3.2, 0.02], [u, 3.75, 0.02]], dim('#F4F1E6'), 0.2);
      g.line([[3.2, u, 0.02], [3.75, u, 0.02]], dim('#F4F1E6'), 0.2);
      g.line([[u, 7.25, 0.02], [u, 7.8, 0.02]], dim('#F4F1E6'), 0.2);
      g.line([[7.25, u, 0.02], [7.8, u, 0.02]], dim('#F4F1E6'), 0.2);
    }
    const house = (x: number, y: number, w: number, d: number, h: number, c: string) => {
      g.shade(x, y, w, d, h, 0.14);
      g.box(x, y, 0, w, d, h, dim(c));
      for (let i = 0; i < 2; i++) g.poly([[x + 0.3 + i * 1, y + d + 0.01, h * 0.4], [x + 0.85 + i * 1, y + d + 0.01, h * 0.4], [x + 0.85 + i * 1, y + d + 0.01, h * 0.75], [x + 0.3 + i * 1, y + d + 0.01, h * 0.75]], night ? '#FFD98A' : '#8FC1D2');
    };
    house(0.5, 0.5, 2.4, 2.2, 1.9, '#E8B08A');
    tree(g, 9.4, 1.4, 1.2);
    house(7.9, 1.9, 2.3, 1.2, 1.2, '#D9D2C0');
    const signal = (d: 'ns' | 'ew', x: number, y: number) => {
      g.cyl('z', x, y, 0, 0.08, 1.3, C.ink, { n: 4 });
      g.box(x - 0.22, y - 0.2, 1.3, 0.44, 0.4, 1.35, C.ink);
      (['green', 'yellow', 'red'] as const).forEach((c, i) => {
        const col = { green: '#19C37D', yellow: '#FFC22E', red: '#F0402A' }[c];
        const on = io.on(`${d}_${c}`);
        const [lx, ly] = d === 'ns' ? [x, y + 0.22] : [x + 0.24, y];
        g.dot(lx, ly, 1.5 + i * 0.43, 0.17, on ? col : darken(col, 0.68));
        if (on) g.dot(lx, ly, 1.5 + i * 0.43, 0.46, col, 0.35);
      });
    };
    signal('ns', 7.5, 3.6);
    // 車子依遠近排序
    const all = [
      ...s.ns.map((c) => ({ id: c.id, ax: 'y' as const, x: 4.75, y: c.q - 0.6 })),
      ...s.ew.map((c) => ({ id: c.id, ax: 'x' as const, x: c.q - 0.6, y: 6.25 })),
    ].filter((c) => c.x > -0.3 && c.y > -0.3 && c.x < 11.3 && c.y < 11.3);
    all.sort((a, b) => a.x + a.y - b.x - b.y).forEach((c) => car(g, c.x, c.y, c.ax, PAINT[c.id % PAINT.length]));
    signal('ew', 3.5, 7.6);
    tree(g, 9.6, 9.4, 1.3);
    const [p] = station(g, 0.6, 7.6, [{ on: io.on('run'), knob: true }]);
    g.tag(...p, -56, -40, 'run', io.on('run'));
    const lamp = (d: string) => ['red', 'yellow', 'green'].find((c) => io.on(`${d}_${c}`));
    g.tag(7.5, 3.6, 2.6, 66, -44, lamp('ns') ? `ns_${lamp('ns')}` : tr('ns 全熄'), Boolean(lamp('ns')), 'info');
    g.tag(3.5, 7.8, 2.4, -84, 40, lamp('ew') ? `ew_${lamp('ew')}` : tr('ew 全熄'), Boolean(lamp('ew')), 'info');
    return g;
  },
});

/* ---------- L-07 火警連動 ---------- */

export const fireFloor = defineRig({
  ...T.slate,
  aria: tr('大樓火警排煙與灑水連動的 2.5D 動畫'),
  sensors: ['smoke_det', 'temp_hi'],
  smooth: ['fire', 'fog', 'a'],
  init: () => ({ fire: 0, fog: 0, a: 0, burning: false, rest: 3, wet: false }),
  sense: (s) => ({ smoke_det: s.fog > 0.22, temp_hi: s.fire > 0.72 }),
  scan(s, io) {
    const wet = io.on('sprinkler');
    if (s.wet && !wet && !io.on('reset_btn')) blame(s, tr('灑水中途停掉了，只有復歸才能關'));
    if (s.wet && !wet && io.on('reset_btn') && (io.on('smoke_det') || io.on('temp_hi'))) blame(s, tr('火警還沒解除，復歸卻把灑水關了'));
    s.wet = wet;
  },
  reload(s) {
    s.wet = false;
  },
  move(s, h, io) {
    const [ex, sp] = [io.on('exhaust_fan'), io.on('sprinkler')];
    s.a += ex ? h * 10 : 0;
    if (!io.auto) {
      s.fire = toward(s.fire, io.on('temp_hi') ? 1 : io.on('smoke_det') ? 0.35 : 0, h);
      s.fog = toward(s.fog, io.on('smoke_det') ? 0.8 : 0, h);
      return;
    }
    // 復歸之後過幾秒，訓練場景會再次起火
    if (!s.burning && s.fire <= 0 && s.fog < 0.1) {
      s.rest = io.on('fire_latched') ? 6 : s.rest - h;
      if (s.rest <= 0) s.burning = true;
    }
    s.fire = clamp(s.fire + (s.burning ? (sp ? -0.28 : 0.17) : -0.5) * h, 0, 1);
    if (s.burning && sp && s.fire <= 0) {
      s.burning = false;
      s.rest = 6;
    }
    s.fog = clamp(s.fog + (s.fire * 0.55 + (s.burning ? 0.08 : 0) - (ex ? 0.3 : 0.03)) * h, s.burning ? Math.min(0.3, s.fire) : 0, 1);
  },
  status(_, io) {
    const [f, ex, sp, bell] = ['fire_latched', 'exhaust_fan', 'sprinkler', 'alarm_bell'].map(io.on);
    const [sm, hot] = [io.on('smoke_det'), io.on('temp_hi')];
    if (!f) {
      if (sm || hot) return ['off', tr('偵測到火警，系統還沒鎖存')];
      return ex || sp || bell ? ['warn', tr('沒有火警，設備卻動作了')] : ['off', tr('正常監視中')];
    }
    if (!ex) return ['off', tr('火警已鎖存，排煙風機還沒啟動')];
    if (hot && !sp) return ['off', tr('高溫觸發，灑水還沒啟動')];
    if (!sm && !hot) return ['on', tr('煙霧和高溫都解除，可以按 reset_btn 復歸')];
    return ['on', sp ? tr('灑水滅火與排煙中') : tr('火警，排煙中')];
  },
  draw(s, io) {
    const g = stage(T.slate, 10.8, 6, 5.8);
    const [f, ex, sp, bell] = ['fire_latched', 'exhaust_fan', 'sprinkler', 'alarm_bell'].map(io.on);
    walls(g, 10.8, 6, 5, mix('#D8D3C6', '#C98B6A', s.fire * 0.5));
    // 窗與排煙風機
    [1.2, 3.6].forEach((x) => g.poly([[x, 0.02, 2], [x + 1.6, 0.02, 2], [x + 1.6, 0.02, 3.8], [x, 0.02, 3.8]], '#8FB9C9'));
    fan(g, 'y', 9, 0.3, 3.7, 0.85, s.a, C.teal, 5);
    if (ex && s.fog > 0.05) [0, 1, 2].forEach((i) => g.line([[6.6, 1 + i * 0.5, 3.4 + i * 0.4], [8.4, 0.5, 3.6]], '#EEF1EE', 0.07, { da: [8, 10], df: -s.t * 80 - i * 6, so: 0.7 }));
    // 倉庫物品與火
    g.box(1.6, 1.2, 0, 1.6, 1.4, 1.2, C.wood);
    g.box(5.2, 1, 0, 1.4, 1.3, 0.9, C.wood);
    g.box(3.4, 1.6, 0, 1.6, 1.5, 0.7, mix(C.wood, '#33241C', s.fire));
    if (s.fire > 0.03) {
      g.dot(4.2, 2.4, 1.2, 1.9 * s.fire + 0.5, '#FF7A2E', 0.28);
      flame(g, 4.2, 2.6, 0.65, 0.5 + s.fire * 1.5, s.t);
      if (s.fire > 0.5) flame(g, 3.4, 2.9, 0.4, 0.3 + s.fire * 0.8, s.t + 2);
    }
    // 灑水管
    g.line([[0.6, 2.6, 4.75], [8.4, 2.6, 4.75]], C.red, 0.18);
    [2, 4.2, 6.4].forEach((x) => {
      g.cyl('z', x, 2.6, 4.45, 0.16, 0.25, C.silver, { n: 6 });
      if (sp) spray(g, x - 0.9, x + 0.9, 2.6, 4.4, 0.4, s.t, '#7CCDF0', 5);
    });
    if (s.fog > 0.03) for (let i = 0; i < 9; i++) g.dot(1.4 + ((i * 1.27 + s.t * 0.5) % 7.4), 1.4 + (i % 3) * 0.9, 3.5 + Math.sin(i * 1.7 + s.t) * 0.5, 0.7 + (i % 3) * 0.25, '#59636A', s.fog * 0.42);
    // 偵測器與警鈴
    g.cyl('z', 3, 2.2, 4.7, 0.36, 0.22, C.white, { n: 8 });
    g.lamp(3, 2.4, 4.7, 0.1, C.red, io.on('smoke_det'));
    g.cyl('z', 5.6, 2, 4.7, 0.3, 0.22, C.white, { n: 8 });
    g.lamp(5.6, 2.2, 4.7, 0.1, C.red, io.on('temp_hi'));
    g.cyl('x', 0.02, 4.6, 3.6, 0.5, 0.2, C.red, { n: 12 });
    g.disc('x', 0.24, 4.6, 3.6, 0.16, C.white);
    if (bell) sound(g, 'x', 0.3, 4.6, 3.6, 0.55, s.t);
    beacon(g, 9.8, 2.2, 0, C.red, f, 0.36);
    const [p1, p2] = station(g, 7.6, 4.4, [{ on: io.on('silence_btn'), c: '#FFB02E' }, { on: io.on('reset_btn'), c: '#2E9BE6' }]);
    g.tag(...p1, -86, 34, 'silence_btn', io.on('silence_btn'));
    g.tag(...p2, 24, 58, 'reset_btn', io.on('reset_btn'));
    g.tag(3, 2.4, 4.8, -40, -58, 'smoke_det', io.on('smoke_det'), 'warn');
    g.tag(5.6, 2.2, 4.8, 24, -62, 'temp_hi', io.on('temp_hi'), 'warn');
    g.tag(9, 0.4, 4.2, 66, -52, 'exhaust_fan', ex);
    g.tag(2, 2.6, 4.4, -112, -34, 'sprinkler', sp);
    g.tag(0.24, 4.6, 3.2, -40, 58, 'alarm_bell', bell, 'warn');
    g.tag(9.8, 2.2, 0.7, 40, -46, 'fire_latched', f, 'warn');
    return g;
  },
});

/* ---------- L-02 販賣機 ---------- */

export const vending = defineRig({
  ...T.coral,
  aria: tr('飲料自動販賣機的 2.5D 動畫'),
  smooth: ['cz', 'fz', 'back'],
  init: () => ({ cash: 0, cz: 0, coin: 0, fz: 0, drop: false, tray: 0, back: 0, e: {} as Record<string, boolean> }),
  scan(s, io) {
    if (rising(s.e, '10', io.on('coin_10')) && !io.on('refund')) {
      s.cash += 10;
      s.coin = 10;
      s.cz = 1;
    }
    if (rising(s.e, '50', io.on('coin_50')) && !io.on('refund')) {
      s.cash += 50;
      s.coin = 50;
      s.cz = 1;
    }
    if (io.on('refund')) {
      if (s.cash > 0) s.back = 1;
      s.cash = 0;
    }
    if (rising(s.e, 'out', io.on('dispense'))) {
      if (s.cash < 30) blame(s, tr('餘額不到 30 元卻出貨了'));
      s.cash = Math.max(0, s.cash - 30);
      if (s.drop) s.tray = Math.min(3, s.tray + 1);
      s.drop = true;
      s.fz = 1;
    }
  },
  reload(s) {
    s.cash = 0;
  },
  move(s, h) {
    s.cz = Math.max(0, s.cz - h * 2.4);
    s.back = Math.max(0, s.back - h * 0.8);
    if (s.drop) {
      s.fz -= h * 1.4;
      if (s.fz <= 0) {
        s.drop = false;
        s.fz = 0;
        s.tray = s.tray >= 3 ? 1 : s.tray + 1;
      }
    }
  },
  status(s, io) {
    const bal = io.num('balance');
    if (io.on('ready_lamp') && bal < 30) return ['warn', tr('餘額不到 30 元，可購買燈卻亮了')];
    if (bal !== s.cash) return ['off', bal > s.cash ? tr('餘額比投入的金額還多') : tr('餘額比投入的金額還少')];
    if (s.drop || io.on('dispense')) return ['on', tr('出貨中')];
    if (s.back > 0) return ['on', tr('已退幣')];
    if (bal >= 30) return io.on('ready_lamp') ? ['on', tr('餘額足夠，按 buy_btn 購買')] : ['off', tr('餘額足夠，可購買燈還沒亮')];
    return ['off', bal > 0 ? tr('餘額不足 30 元，繼續投幣') : tr('請投幣，每罐 30 元')];
  },
  draw(s, io) {
    const g = stage(T.coral, 9.6, 6.2, 5.4);
    const ready = io.on('ready_lamp');
    const [x, y, w, d, h] = [2, 1, 4.8, 2.2, 5.6];
    const F = y + d;
    g.shade(x, y, w, d, h, 0.16);
    g.box(x, y, 0, w, d, h, C.teal);
    g.poly([[x + 0.25, F + 0.01, 1.7], [x + 3.2, F + 0.01, 1.7], [x + 3.2, F + 0.01, 5], [x + 0.25, F + 0.01, 5]], '#12303A');
    const can = (cx: number, cy: number, cz: number, c: string) => {
      g.cyl('z', cx, cy, cz, 0.2, 0.62, c, { n: 7, cap: '#DDE4E7' });
    };
    const colors = ['#E5432D', '#F2B21B', '#2E9BE6', '#19A37D', '#B58AE0'];
    for (let r = 0; r < 3; r++) {
      const z = 1.95 + r * 1.02;
      for (let i = 0; i < 5; i++) if (!(s.drop && r === 0 && i === 2)) can(x + 0.55 + i * 0.58, F - 0.2, z, colors[(i + r) % 5]);
      g.line([[x + 0.25, F + 0.03, z - 0.05], [x + 3.2, F + 0.03, z - 0.05]], C.silver, 0.08);
    }
    if (s.drop) can(x + 1.7, F - 0.15, 0.6 + s.fz * 1.35, '#F2B21B');
    g.poly([[x + 0.25, F + 0.04, 1.7], [x + 3.2, F + 0.04, 1.7], [x + 3.2, F + 0.04, 5], [x + 0.25, F + 0.04, 5]], '#BFE3EE', 0.16);
    g.poly([[x + 0.25, F + 0.02, 5.08], [x + w - 0.2, F + 0.02, 5.08], [x + w - 0.2, F + 0.02, 5.5], [x + 0.25, F + 0.02, 5.5]], ready ? '#2BD98F' : '#F7F3E4');
    g.text('y', x + 2.4, F + 0.03, 5.14, tr('每罐 30 元'), 0.34, C.ink);
    // 取物口
    g.poly([[x + 0.6, F + 0.02, 0.4], [x + 2.9, F + 0.02, 0.4], [x + 2.9, F + 0.02, 1.2], [x + 0.6, F + 0.02, 1.2]], C.ink);
    for (let i = 0; i < s.tray; i++) g.cyl('x', x + 0.75 + i * 0.7, F + 0.05, 0.62, 0.18, 0.55, colors[(i + 1) % 5], { n: 6 });
    // 投幣與按鍵
    const px = x + 4;
    panel(g, x + 3.4, F + 0.14, 4.05, 1.25, 0.7, [[`${io.num('balance')}`, ready ? '#2BD98F' : '#FFC94D']], 0.52);
    g.box(px - 0.35, F, 3.2, 0.7, 0.1, 0.55, C.silver);
    g.line([[px, F + 0.12, 3.32], [px, F + 0.12, 3.62]], C.ink, 0.08);
    button(g, px, F, 2.6, C.green, io.on('buy_btn'), 0.3);
    button(g, px, F, 1.85, C.red, io.on('refund'), 0.24);
    const coin = (cy: number, cz: number, big: boolean) => {
      g.cyl('y', px, cy, cz, big ? 0.36 : 0.28, 0.08, big ? '#E9B44C' : '#C4CED3', { n: 12, cap: big ? '#FFD774' : '#E3EAED' });
      g.text('y', px, cy + 0.1, cz - 0.11, big ? '50' : '10', 0.3, C.ink);
    };
    if (s.cz > 0.02) coin(F + 0.2 + s.cz * 1.4, 3.45, s.coin === 50);
    g.poly([[px - 0.35, F + 0.02, 0.5], [px + 0.35, F + 0.02, 0.5], [px + 0.35, F + 0.02, 1], [px - 0.35, F + 0.02, 1]], C.ink);
    if (s.back > 0) coin(F + 0.1 + (1 - s.back) * 0.5, 0.65, true);
    person(g, 8, 4.4, 0, C.blue, 1, 1.7);
    // 硬幣說明
    g.cyl('z', 2.4, 4.9, 0, 0.42, 0.16, io.on('coin_10') ? '#FFFFFF' : '#C4CED3', { n: 10 });
    g.text('z', 2.4, 5.05, 0.17, '10', 0.42, C.ink);
    g.cyl('z', 3.8, 5.1, 0, 0.54, 0.2, io.on('coin_50') ? '#FFE9A8' : '#E9B44C', { n: 10 });
    g.text('z', 3.8, 5.28, 0.21, '50', 0.52, C.ink);
    g.tag(2.4, 4.9, 0.2, -92, 16, 'coin_10', io.on('coin_10'));
    g.tag(3.8, 5.1, 0.2, -54, 46, 'coin_50', io.on('coin_50'));
    g.tag(px, F + 0.2, 2.6, 112, 22, 'buy_btn', io.on('buy_btn'));
    g.tag(px, F + 0.2, 1.85, 92, 84, 'refund', io.on('refund'));
    g.tag(x + 4.5, F, 5.3, 82, -34, 'ready_lamp', ready);
    g.tag(x + 1.7, F + 0.05, 1, -122, 4, 'dispense', io.on('dispense') || s.drop);
    return g;
  },
});

/* ---------- BM-17 洗車機 ---------- */

// 寫成函式：狀態文字要在用到的時候才算，過關劇本才能拿到中文原文比對
const STAGES = () => [tr('待機'), tr('預洗中'), tr('泡沫中'), tr('刷洗中'), tr('沖洗中'), tr('吹乾中')];

export const carWash = defineRig({
  ...T.sky,
  aria: tr('門型自動洗車機的 2.5D 動畫'),
  sensors: ['car_present'],
  smooth: ['cx', 'gx', 'a', 'foam', 'dirt'],
  init: () => ({ cx: 1.4, gx: 4, dir: 1, a: 0, foam: 0, dirt: 1, clean: false, dry: 0, n: 0 }),
  sense: (s) => ({ car_present: Math.abs(s.cx - 6.2) < 0.15 }),
  move(s, h, io) {
    const [w, soap, brush, dry] = ['water', 'soap', 'brush', 'dryer'].map(io.on);
    const on = w || soap || brush || dry;
    if (on) {
      s.gx += s.dir * h * 1.9;
      if (s.gx > 7.9) s.dir = -1;
      if (s.gx < 4.3) s.dir = 1;
    } else s.gx = toward(s.gx, 4, h * 2);
    s.a += brush ? h * 9 : 0;
    s.foam = clamp(s.foam + (soap ? 0.4 : 0) * h - (w && !brush ? 0.45 : 0) * h, 0, 1);
    s.dirt = clamp(s.dirt - (brush ? 0.24 : 0) * h, 0, 1);
    s.dry = dry ? s.dry + h : s.dry;
    if (s.dry > 3.4 && !dry && s.dirt < 0.1) s.clean = true;
    if (io.auto) {
      if (s.clean) s.cx += h * 3.4;
      else s.cx = toward(s.cx, 6.2, h * 2.6);
    } else s.cx = io.on('car_present') ? toward(s.cx > 6.4 ? 1.4 : s.cx, 6.2, h * 8) : s.cx > 1.4 ? s.cx + h * 5 : s.cx;
    if (s.cx > 12.6) Object.assign(s, { cx: -0.8, clean: false, dry: 0, dirt: 1, foam: 0, n: s.n + 1 });
  },
  status(_, io) {
    const [w, soap, brush, dry] = ['water', 'soap', 'brush', 'dryer'].map(io.on);
    const any = w || soap || brush || dry;
    if (any && io.on('estop')) return ['warn', tr('緊急停止按下了，設備卻還在動作')];
    if (brush && !io.on('car_present')) return ['warn', tr('沒有車輛，刷子卻在轉')];
    if (dry && w) return ['warn', tr('吹乾和清水同時動作')];
    if (soap && w) return ['warn', tr('泡沫和清水同時動作')];
    if (io.on('abort_lamp')) return ['off', io.on('estop') ? tr('緊急停止，洗車中止') : tr('洗車已中止，按 start 重新開始')];
    if (io.on('busy')) return ['on', STAGES()[io.num('stage')] ?? tr('洗車中')];
    if (any) return ['on', tr('洗車中，busy 還沒亮')];
    return ['off', io.on('car_present') ? tr('車輛就位，按 start 開始洗車') : tr('等待車輛就位')];
  },
  draw(s, io) {
    const g = stage(T.sky, 12.6, 7.4, 3.6);
    const [w, soap, brush, dry, busy, abort] = ['water', 'soap', 'brush', 'dryer', 'busy', 'abort_lamp'].map(io.on);
    g.poly([[-0.4, 1.9, 0.01], [13, 1.9, 0.01], [13, 5.3, 0.01], [-0.4, 5.3, 0.01]], w ? '#9CC9DC' : '#BCCBD2');
    g.line([[0, 1.1, 0.1], [12.6, 1.1, 0.1]], C.steel, 0.14);
    const X = s.gx;
    // 龍門後半
    g.shade(X, 0.8, 1.3, 5.4, 4, 0.12);
    g.box(X, 0.8, 0, 1.3, 0.7, 3.9, C.teal);
    if (brush) g.cyl('z', X + 0.65, 1.95, 0.2, 0.5, 2.3, C.blue, { n: 9, fin: Math.floor(s.a * 3) % 2 === 0 });
    // 車
    const paint = mix(PAINT[s.n % PAINT.length], '#7C6A52', s.dirt * 0.6);
    const [cx, cy] = [s.cx, 3.5];
    if (cx > -0.6) {
      g.box(cx - 1.9, cy - 0.95, 0.35, 3.8, 1.9, 0.95, paint);
      g.box(cx - 1, cy - 0.8, 1.3, 2.1, 1.6, 0.75, C.ink, lighten(paint, 0.15));
      [-1.15, 1.15].forEach((o) => g.cyl('y', cx + o, cy + 0.85, 0.42, 0.42, 0.14, C.ink, { n: 9, cap: C.steel }));
      [-0.6, 0.6].forEach((o) => g.dot(cx + 1.91, cy + o, 0.85, 0.15, '#FFF3CF'));
      if (s.foam > 0.05)
        for (let i = 0; i < 12; i++) g.dot(cx - 1.6 + (i % 6) * 0.62, cy + (i < 6 ? 0.2 : 0.9), i < 6 ? 1.9 - Math.abs((i % 6) - 2.5) * 0.18 : 1, 0.36 * s.foam, C.white, 0.92);
    }
    // 噴嘴
    if (w) spray(g, X + 0.1, X + 1.2, 3.5, 3.7, 1.4, s.t, '#4FB7E6', 7);
    if (soap) spray(g, X + 0.1, X + 1.2, 3.5, 3.7, 1.5, s.t, '#FFFFFF', 7);
    if (dry) [0.2, 0.5, 0.8, 1.1].forEach((o, i) => g.line([[X + o, 3.5, 3.6], [X + o, 3.6, 2.2]], '#FF9A5C', 0.1, { da: [9, 8], df: -s.t * 120 - i * 5 }));
    // 龍門前半
    if (brush) g.cyl('z', X + 0.65, 5.05, 0.2, 0.42, 1.5, C.blue, { n: 9, o: 0.8, fin: Math.floor(s.a * 3) % 2 === 0 });
    [X, X + 1].forEach((x) => g.box(x, 5.6, 0, 0.3, 0.4, 3.9, C.teal));
    g.box(X, 0.8, 3.9, 1.3, 5.2, 0.6, lighten(C.teal, 0.1));
    g.lamp(X + 1.15, 6.02, 3.4, 0.16, C.green, busy);
    beacon(g, 11, 1.4, 0, C.red, abort, 0.36);
    g.box(10.4, 5.9, 0, 0.24, 0.16, 0.8, C.steel);
    panel(g, 9.4, 6.1, 0.7, 2.4, 0.95, [[STAGES()[io.num('stage')] ?? '—', '#FFC94D']], 0.54);
    const [p1, p2] = station(g, 1, 5.9, [{ on: io.on('start') }, { on: io.on('estop'), c: C.red }]);
    g.tag(...p1, -44, -44, 'start', io.on('start'));
    g.tag(...p2, 38, 46, 'estop', io.on('estop'), 'warn');
    g.tag(6.2, 5.1, 0.05, 30, 92, 'car_present', io.on('car_present'), 'info');
    g.tag(X + 0.3, 3, 3.6, -108, -40, 'water', w);
    g.tag(X + 1.2, 3, 3.6, 96, -62, 'soap', soap);
    g.tag(X + 0.65, 1.95, 2.2, -120, 4, 'brush', brush);
    g.tag(X + 1.3, 4.2, 4.1, 108, -14, 'dryer', dry);
    g.tag(X + 1.15, 6.02, 3.4, -112, 26, 'busy', busy);
    g.tag(11, 1.4, 0.7, 36, -52, 'abort_lamp', abort, 'warn');
    return g;
  },
});

/* ---------- BM-08 警報確認 ---------- */

export const alarmPanel = defineRig({
  ...T.dusk,
  aria: tr('警報確認盤的 2.5D 動畫'),
  init: () => ({ u1: false, u2: false, e: {} as Record<string, boolean> }),
  scan(s, io) {
    if (rising(s.e, 'a', io.on('alm1'))) s.u1 = true;
    if (rising(s.e, 'b', io.on('alm2'))) s.u2 = true;
    if (io.on('ack')) s.u1 = s.u2 = false;
  },
  reload(s) {
    s.u1 = s.u2 = false;
    s.e = {};
  },
  status(s, io) {
    const list: [string, boolean][] = [['unacked1', s.u1], ['unacked2', s.u2]];
    const late = list.find(([n, want]) => want && !io.on(n));
    const stuck = list.find(([n, want]) => !want && io.on(n));
    if (stuck) return ['warn', tr('{0} 應該是已確認，卻還標示未確認', stuck[0])];
    if (late) return ['off', tr('警報發生過，{0} 還沒有標示未確認', late[0])];
    const waiting = s.u1 || s.u2;
    if (io.on('horn') !== waiting) return waiting ? ['off', tr('有未確認警報，蜂鳴器還沒響')] : ['warn', tr('警報都確認了，蜂鳴器卻還在響')];
    if (waiting) return ['on', tr('有未確認警報，燈閃爍、蜂鳴器響')];
    if (io.on('alm1') || io.on('alm2')) return io.on('lamp') ? ['on', tr('警報已確認但異常還在，燈恆亮')] : ['off', tr('異常還在，警報燈應該恆亮')];
    if (io.on('lamp_test')) return io.on('lamp') ? ['on', tr('燈號測試')] : ['off', tr('燈號測試中，警報燈還沒亮')];
    return io.on('lamp') ? ['warn', tr('沒有任何異常，警報燈卻亮著')] : ['off', tr('沒有警報')];
  },
  draw(s, io) {
    const g = stage(T.dusk, 12, 7, 4.4);
    const [a1, a2, horn, lamp] = [io.on('alm1'), io.on('alm2'), io.on('horn'), io.on('lamp')];
    // 被監視的兩台設備
    const unit = (x: number, y: number, alm: boolean, n: string) => {
      g.shade(x, y, 2, 1.8, 2, 0.16);
      g.box(x, y, 0, 2, 1.8, 0.35, C.ink);
      g.cyl('z', x + 1, y + 0.9, 0.35, 0.8, 1.7, alm ? '#D9563C' : C.teal, { n: 12 });
      g.text('y', x + 1, y + 1.72, 0.9, n, 0.8, C.white);
      if (alm) smoke(g, x + 1, y + 0.9, 2.1, s.t, 2, '#C9C4DE');
    };
    unit(8.4, 0.7, a2, '2');
    unit(8.9, 3.9, a1, '1');
    g.line([[8.4, 1.9, 0.04], [6.8, 1.9, 0.04]], a2 ? C.red : '#8F8AC2', 0.12);
    g.line([[8.9, 4.9, 0.04], [5.6, 4.9, 0.04], [5.6, 3, 0.04]], a1 ? C.red : '#8F8AC2', 0.12);
    // 警報盤
    g.shade(1.2, 0.7, 5.6, 1, 4.6, 0.16);
    g.box(1.2, 0.7, 0, 5.6, 1, 4.6, C.white);
    const Y = 1.71;
    const tile = (x: number, on: boolean, unack: boolean, text: string) => {
      const flash = unack && Math.floor(s.t * 2) % 2 === 0;
      g.poly([[x, Y, 2.5], [x + 2.4, Y, 2.5], [x + 2.4, Y, 3.7], [x, Y, 3.7]], unack ? (flash ? '#FF5A3C' : '#8E2D1E') : on ? '#FFB02E' : '#3A464D');
      g.text('y', x + 1.2, Y + 0.01, 3.2, text, 0.42, C.white);
      g.text('y', x + 1.2, Y + 0.01, 2.68, unack ? tr('未確認') : on ? tr('已確認') : tr('正常'), 0.36, C.white);
    };
    tile(1.5, a1, io.on('unacked1'), tr('警報 1'));
    tile(4.1, a2, io.on('unacked2'), tr('警報 2'));
    g.cyl('y', 2.4, 1.7, 1.3, 0.55, 0.3, C.ink, { n: 12, cap: C.steel });
    g.disc('y', 2.4, 2.02, 1.3, 0.2, horn ? C.yellow : C.ink);
    if (horn) sound(g, 'y', 2.4, 2.05, 1.3, 0.6, s.t);
    beacon(g, 4, 1.2, 4.6, C.red, lamp, 0.42);
    const [p1, p2] = station(g, 1.8, 4.6, [{ on: io.on('ack'), c: '#2E9BE6' }, { on: io.on('lamp_test'), knob: true }]);
    g.tag(...p1, -66, 16, 'ack', io.on('ack'));
    g.tag(...p2, 22, 54, 'lamp_test', io.on('lamp_test'));
    g.tag(2, Y, 3.6, -92, -26, 'unacked1', io.on('unacked1'), 'warn');
    g.tag(6.2, Y, 3.6, 64, -72, 'unacked2', io.on('unacked2'), 'warn');
    g.tag(2.2, 2, 1.2, -96, 14, 'horn', horn, 'warn');
    g.tag(4, 1.2, 5.1, -48, -44, 'lamp', lamp, 'warn');
    g.tag(10.6, 5.6, 0.8, 26, 48, 'alm1', a1, 'warn');
    g.tag(10.2, 1.8, 1.2, 58, -14, 'alm2', a2, 'warn');
    return g;
  },
});

/* ---------- BM-23 塔燈 ---------- */

export const signalTower = defineRig({
  ...T.teal,
  aria: tr('機台三色塔燈與蜂鳴器的 2.5D 動畫'),
  smooth: ['a'],
  init: () => ({ a: 0, buzz: 0, quiet: 0 }),
  scan(s, io, dt) {
    s.buzz = io.on('buzzer') ? s.buzz + dt : 0;
    if (io.on('buzzer') && io.on('ack')) s.quiet += dt;
    else s.quiet = 0;
  },
  reload(s) {
    s.buzz = s.quiet = 0;
  },
  move(s, h, io) {
    s.a += io.on('running') && !io.on('fault') ? h * 7 : 0;
  },
  status(s, io) {
    const [run, warn, fault, ack, g, y, r, b] = ['running', 'warning', 'fault', 'ack', 'green', 'yellow', 'red', 'buzzer'].map(io.on);
    if (Number(g) + Number(y) + Number(r) > 1) return ['warn', tr('同時亮了兩盞以上的燈')];
    if (fault && (g || y)) return ['warn', tr('故障中，綠燈或黃燈卻亮著')];
    if (!fault && b) return ['warn', tr('沒有故障，蜂鳴器卻在響')];
    if (!fault && r) return ['warn', tr('沒有故障，紅燈卻亮著')];
    if (s.buzz > 10.4) return ['warn', tr('蜂鳴器響超過 10 秒，沒有自動靜音')];
    if (s.quiet > 0.3) return ['warn', tr('按下 ack 了，蜂鳴器還在響')];
    if (fault) return ['on', b ? tr('新故障，按 ack 確認') : ack ? tr('故障已確認') : tr('故障中，蜂鳴器靜音')];
    if (warn) return g ? ['warn', tr('警告優先於運轉，綠燈不該亮')] : ['on', tr('警告，黃燈閃爍')];
    if (run) return g ? ['on', tr('運轉中，綠燈亮')] : ['off', tr('設備運轉中，綠燈還沒亮')];
    return y ? ['on', tr('閒置，黃燈恆亮')] : ['off', tr('設備閒置，黃燈還沒亮')];
  },
  draw(s, io) {
    const g = stage(T.teal, 11, 7.4, 5);
    const [run, warn, fault, ack, gr, ye, re, bz] = ['running', 'warning', 'fault', 'ack', 'green', 'yellow', 'red', 'buzzer'].map(io.on);
    // 加工機
    g.shade(2, 0.8, 6.4, 3, 3.4, 0.16);
    g.box(2, 0.8, 0, 6.4, 3, 0.4, C.ink);
    g.box(2, 0.8, 0.4, 6.4, 3, 3, fault ? '#E8D3CC' : C.white);
    const Y = 3.81;
    g.poly([[2.5, Y, 1.1], [6, Y, 1.1], [6, Y, 2.9], [2.5, Y, 2.9]], '#1F3A46');
    // 觀察窗裡的主軸
    g.box(3.7, Y, 2.1, 1.1, 0.05, 0.75, C.silver);
    const c = Math.cos(s.a) * 0.28;
    g.line([[4.25, Y + 0.06, 2.1], [4.25, Y + 0.06, 1.75]], C.white, 0.13);
    g.line([[4.25 - c, Y + 0.07, 1.8], [4.25 + c, Y + 0.07, 1.8]], C.yellow, 0.12);
    g.box(3.4, Y, 1.12, 1.7, 0.05, 0.4, C.wood);
    if (run && !fault) [0, 1, 2].forEach((i) => g.line([[4.25, Y + 0.08, 1.6], [4.25 + Math.cos(s.a * 1.3 + i * 2) * 0.6, Y + 0.08, 1.6 + Math.abs(Math.sin(s.a + i)) * 0.5]], '#FFD45C', 0.05));
    g.poly([[2.7, Y + 0.09, 1.1], [3.5, Y + 0.09, 1.1], [4.5, Y + 0.09, 2.9], [3.7, Y + 0.09, 2.9]], '#BFE3EE', 0.18);
    g.outline([[2.5, Y + 0.1, 1.1], [6, Y + 0.1, 1.1], [6, Y + 0.1, 2.9], [2.5, Y + 0.1, 2.9]], C.teal, 3.4);
    g.box(6.5, Y, 1.2, 1.5, 0.12, 1.5, C.ink);
    g.text('y', 7.25, Y + 0.13, 1.8, fault ? tr('故障') : warn ? tr('警告') : run ? tr('運轉') : tr('閒置'), 0.5, fault ? '#FF8A75' : warn ? '#FFC94D' : run ? '#2BD98F' : C.white);
    if (fault) smoke(g, 3.2, 1.6, 3.4, s.t, 1.6, '#C2CCCF');
    // 塔燈與蜂鳴器
    const top = tower(g, 6.8, 1.6, 3.4, [['#19C37D', gr], ['#FFC22E', ye], ['#F0402A', re]], 0.4, 0.35);
    g.cyl('z', 6.8, 1.6, top, 0.32, 0.25, C.ink, { n: 7 });
    if (bz) sound(g, 'y', 6.8, 1.9, top + 0.15, 0.5, s.t);
    const [p1, p2, p3, p4] = station(g, 1.4, 5.2, [{ on: run, knob: true }, { on: warn, c: '#FFB02E' }, { on: fault, c: C.red }, { on: ack, c: '#2E9BE6' }]);
    g.tag(...p1, -64, -34, 'running', run);
    g.tag(...p2, 78, -2, 'warning', warn);
    g.tag(...p3, -56, 34, 'fault', fault, 'warn');
    g.tag(...p4, 36, 48, 'ack', ack);
    g.tag(6.8, 1.6, 4, 82, 40, 'green', gr);
    g.tag(6.8, 1.6, 4.75, 92, 6, 'yellow', ye);
    g.tag(6.8, 1.6, 5.45, 82, -26, 'red', re, 'warn');
    g.tag(6.6, 1.6, top + 0.15, -78, -6, 'buzzer', bz, 'warn');
    return g;
  },
});
