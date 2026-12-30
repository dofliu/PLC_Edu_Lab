/** 製程類題目：批次配料、加熱攪拌、CIP 清洗、加熱爐、雙空壓機 */
import { clamp, mix, type Vec3 } from '../engine';
import { C, T, agitator, beacon, bin, fan, gauge, panel, pipe, pump, smoke, spray, stage, station, stream, valve, vessel } from '../parts';
import { blame, defineRig, rising, toward, wrap } from '../rig';
import { tr } from '../../i18n';

/* ---------- BM-11 秤重配料 ---------- */

const RED_MIX = '#E58A3C';
const BLUE_MIX = '#4C9BD6';

export const batchDosing = defineRig({
  ...T.sage,
  aria: tr('秤重配料槽的 2.5D 動畫'),
  sensors: ['weight'],
  smooth: ['w', 'wa', 'a', 'cart'],
  init: () => ({ w: 0, wa: 0, a: 0, cart: 0 }),
  sense: (s) => ({ weight: Math.round(s.w) }),
  scan(s, io) {
    if (io.on('stop') && ['valve_a', 'valve_b', 'mixer', 'discharge'].some(io.on)) blame(s, tr('按下 stop 了，設備卻還在動作'));
  },
  move(s, h, io) {
    const [a, b, m, d] = ['valve_a', 'valve_b', 'mixer', 'discharge'].map(io.on);
    s.a += m ? h * 7 : 0;
    if (io.auto) {
      if (a) {
        s.w += h * 120;
        s.wa += h * 120;
      }
      if (b) s.w += h * 100;
      if (d) {
        const next = Math.max(0, s.w - h * 170);
        s.wa *= s.w > 0 ? next / s.w : 0;
        s.w = next;
        s.cart = Math.min(1, s.cart + h * 0.34);
      } else if (a) s.cart = Math.max(0, s.cart - h * 2);
      s.w = Math.min(s.w, 780);
    } else {
      const w = clamp(io.num('weight'), 0, 780);
      s.wa = w > s.w && !b ? s.wa + w - s.w : Math.min(s.wa, w);
      s.w = w;
    }
  },
  status(s, io) {
    const [a, b, m, d] = ['valve_a', 'valve_b', 'mixer', 'discharge'].map(io.on);
    if (a && b) return ['warn', tr('A、B 兩個進料閥同時開啟')];
    if (d && (a || b)) return ['warn', tr('正在排料，進料閥卻開著')];
    if (a && io.num('weight') > 330) return ['warn', tr('A 料已超過 30 kg，進料閥還沒關')];
    if (b && io.num('weight') > 530) return ['warn', tr('總重已超過 50 kg，進料閥還沒關')];
    if (a) return ['on', tr('加 A 料，到 30 kg 關閉')];
    if (b) return ['on', tr('加 B 料，到總重 50 kg 關閉')];
    if (m) return ['on', tr('攪拌中，共 5 秒')];
    if (d) return ['on', tr('排料中')];
    if (io.on('done_lamp')) return ['on', tr('這一批完成')];
    return ['off', s.w > 5 ? tr('槽內還有料，不能重新啟動') : tr('待機，按 start 開始配料')];
  },
  draw(s, io) {
    const g = stage(T.sage, 10.4, 7, 7);
    const [a, b, m, d, done] = ['valve_a', 'valve_b', 'mixer', 'discharge', 'done_lamp'].map(io.on);
    g.shade(1, 1, 6.6, 2.6, 6, 0.13);
    [[1.2, 1], [7, 1]].forEach(([x, y]) => g.box(x, y, 0, 0.3, 0.3, 6.2, C.steel));
    // 料筒
    const silo = (x: number, c: string, name: string, open: boolean) => {
      g.cyl('z', x, 2, 5.2, 0.35, 0.5, C.steel, { n: 8 });
      g.cyl('z', x, 2, 5.6, 1.05, 1.5, c, { n: 14 });
      g.text('y', x, 3.08, 6.05, name, 0.75, C.white);
      valve(g, x, 2.1, 5, open, 0.95);
    };
    // 秤重槽
    const [X, Y, Z, H] = [4.3, 2.4, 1.7, 2.2];
    [[2.9, 1.2], [5.5, 1.2]].forEach(([x, y]) => g.box(x, y, 0, 0.24, 0.24, 1.7, C.dark));
    vessel(g, X, Y, Z, 1.35, H, s.w / 640, mix(BLUE_MIX, RED_MIX, s.w > 1 ? s.wa / s.w : 1), () => agitator(g, X, Y, Z + 0.4, Z + H + 0.5, s.a, 0.9));
    [[2.9, 3.4], [5.5, 3.4]].forEach(([x, y]) => g.box(x, y, 0, 0.24, 0.24, 1.7, C.dark));
    g.box(X - 0.4, Y - 0.4, Z + H + 0.25, 0.8, 0.8, 0.6, m ? C.green : C.teal);
    if (a) stream(g, 3.3, 2.1, 4.7, Z + (H * s.w) / 640, s.t, RED_MIX, 0.24);
    if (b) stream(g, 5.4, 2.1, 4.7, Z + (H * s.w) / 640, s.t, BLUE_MIX, 0.24);
    pipe(g, [[2.4, 2.1, 4.8], [3.3, 2.1, 4.7]], a, s.t, C.silver, 0.24, RED_MIX);
    pipe(g, [[6.2, 2.1, 4.8], [5.4, 2.1, 4.7]], b, s.t, C.silver, 0.24, BLUE_MIX);
    silo(2.4, RED_MIX, 'A', a);
    silo(6.2, BLUE_MIX, 'B', b);
    // 排料與台車
    valve(g, X, Y + 1.1, 1.35, d, 0.9);
    if (d && s.w > 1) stream(g, X, Y + 1.5, 1.1, 0.4, s.t, mix(BLUE_MIX, RED_MIX, 0.6), 0.34);
    bin(g, 3.3, 3.5, 2, 1.7, 0.85, C.orange, () => {
      const z = 0.1 + s.cart * 0.6;
      if (s.cart > 0.03) g.poly([[3.35, 3.55, z], [5.25, 3.55, z], [5.25, 5.15, z], [3.35, 5.15, z]], mix(BLUE_MIX, RED_MIX, 0.6));
    });
    panel(g, 7.2, 4.4, 1.1, 2.9, 1.2, [[`${(s.w / 10).toFixed(1)} kg`, '#2BD98F']], 0.75);
    g.box(8.5, 4.24, 0, 0.24, 0.16, 1.1, C.steel);
    beacon(g, 9.4, 2, 0, C.green, done, 0.34);
    const [p1, p2] = station(g, 1, 5.2, [{ on: io.on('start') }, { on: io.on('stop'), c: C.red }]);
    g.tag(...p1, -58, -36, 'start', io.on('start'));
    g.tag(...p2, 20, 52, 'stop', io.on('stop'));
    g.tag(2.4, 2.3, 5.7, -88, 2, 'valve_a', a);
    g.tag(6.2, 2.3, 5.7, 104, -24, 'valve_b', b);
    g.tag(X, Y, Z + H + 0.8, 112, 10, 'mixer', m);
    g.tag(X, Y + 1.4, 1.5, -112, 10, 'discharge', d);
    g.tag(8.6, 4.4, 1.3, 26, 56, 'weight', s.w > 1, 'info');
    g.tag(9.4, 2, 0.7, 42, -40, 'done_lamp', done);
    return g;
  },
});

/* ---------- BM-12 加熱攪拌槽 ---------- */

export const mixingTank = defineRig({
  ...T.coral,
  aria: tr('加熱攪拌槽的 2.5D 動畫'),
  sensors: ['ls_low', 'ls_high', 'temp'],
  smooth: ['lvl', 'temp', 'a'],
  init: () => ({ lvl: 0, temp: 250, a: 0 }),
  sense: (s) => ({ ls_low: s.lvl > 0.14, ls_high: s.lvl > 0.86, temp: Math.round(s.temp) }),
  scan(s, io) {
    if (io.on('stop') && ['inlet', 'agitator', 'heater', 'drain'].some(io.on)) blame(s, tr('按下 stop 了，設備卻還在動作'));
  },
  move(s, h, io) {
    const [i, a, q, d] = ['inlet', 'agitator', 'heater', 'drain'].map(io.on);
    s.a += a ? h * 8 : 0;
    if (io.auto) {
      if (i) {
        s.temp += (250 - s.temp) * Math.min(1, (h * 0.35) / Math.max(0.05, s.lvl));
        s.lvl = Math.min(1, s.lvl + h * 0.3);
      }
      if (d) s.lvl = Math.max(0, s.lvl - h * 0.32);
      s.temp += (q ? 130 : 0) * h - (s.temp - 250) * 0.02 * h;
    } else {
      const want = io.on('ls_high') ? 0.92 : io.on('ls_low') ? 0.5 : 0.06;
      s.lvl = toward(s.lvl, want, h * 1.5);
      s.temp = io.num('temp');
    }
  },
  status(s, io) {
    const [i, a, q, d] = ['inlet', 'agitator', 'heater', 'drain'].map(io.on);
    if (q && !io.on('ls_low')) return ['warn', tr('液面低於低液位還在加熱，會乾燒')];
    if (q && !a) return ['warn', tr('加熱時攪拌機沒有運轉')];
    if (i && d) return ['warn', tr('進液閥和排液閥同時開啟')];
    if (i && s.lvl > 0.97) return ['warn', tr('已到高液位，進液閥還沒關')];
    if (q && io.num('temp') > 640) return ['warn', tr('溫度已超過 60 °C，加熱器還沒關')];
    if (i) return ['on', tr('進液中')];
    if (a) return ['on', q ? tr('加熱攪拌中') : tr('溫度到達，繼續攪拌')];
    if (d) return ['on', tr('排液中')];
    return io.on('busy') ? ['on', tr('批次進行中')] : ['off', tr('待機，按 start 開始')];
  },
  draw(s, io) {
    const g = stage(T.coral, 10.6, 7, 5.2);
    const [i, a, q, d, busy] = ['inlet', 'agitator', 'heater', 'drain', 'busy'].map(io.on);
    const [X, Y, Z, R, H] = [4.6, 2.8, 1.2, 1.85, 3];
    const hot = clamp((s.temp - 250) / 380, 0, 1);
    g.shade(X - R, Y - R, R * 2, R * 2, 4, 0.15);
    pipe(g, [[0.2, 1.2, 4.9], [3.8, 1.2, 4.9], [3.8, 2.4, 4.9], [3.8, 2.4, 4.5]], i, s.t, C.silver, 0.34);
    [[-1.3, -1], [1.3, -1]].forEach(([u, v]) => g.box(X + u - 0.12, Y + v - 0.12, 0, 0.24, 0.24, 1.2, C.steel));
    vessel(g, X, Y, Z, R, H, s.lvl, mix(C.water, '#E2694A', hot), () => {
      for (let k = 0; k < 4; k++) g.line([[X - 1.2, Y + 0.6, Z + 0.2 + k * 0.17], [X + 1.2, Y + 0.6, Z + 0.2 + k * 0.17]], q ? '#FFC94D' : '#5C6B73', 0.09);
      if (q) g.dot(X, Y + 0.6, Z + 0.45, 1.3, '#FF7A2E', 0.3);
      agitator(g, X, Y, Z + 0.9, Z + H + 0.6, s.a, 1.1);
    });
    if (i) stream(g, 3.8, 2.4, 4.4, Z + H * s.lvl, s.t, C.foam, 0.24);
    if (hot > 0.5 && s.lvl > 0.3) smoke(g, X + 0.8, Y - 0.6, Z + H + 0.1, s.t, 1.5, '#FFFFFF');
    g.box(X - 0.5, Y - 0.5, Z + H + 0.4, 1, 1, 0.8, a ? C.green : C.teal);
    [[-1.3, 1], [1.3, 1]].forEach(([u, v]) => g.box(X + u - 0.12, Y + v - 0.12, 0, 0.24, 0.24, 1.2, C.steel));
    valve(g, 1.6, 1.2, 4.9, i, 1.05);
    pipe(g, [[X, Y + 1.2, 0.9], [X, Y + 2.6, 0.9]], d, s.t, C.silver, 0.3);
    pipe(g, [[X, Y + 2.6, 0.9], [10.4, Y + 2.6, 0.9]], d && s.lvl > 0.01, s.t, C.silver, 0.3);
    valve(g, X + 0.1, Y + 2.6, 0.9, d, 1.1);
    // 液位開關與溫度
    const probe = (z: number, on: boolean) => {
      g.line([[X + R * 0.72, Y + R * 0.7, z], [X + R * 0.72 + 0.6, Y + R * 0.7, z]], C.ink, 0.12);
      g.lamp(X + R * 0.72 + 0.75, Y + R * 0.7, z, 0.15, C.green, on);
    };
    probe(Z + H * 0.14, io.on('ls_low'));
    probe(Z + H * 0.86, io.on('ls_high'));
    panel(g, 7.6, 2.3, 1.7, 2.7, 1.7, [[`${(s.temp / 10).toFixed(1)} °C`, hot > 0.9 ? '#FF8A75' : '#FFC94D'], [tr('完成 {0} 批', io.num('batch_count'))]], 0.58);
    g.box(8.8, 2.14, 0, 0.24, 0.16, 1.7, C.steel);
    beacon(g, 9.8, 0.9, 0, C.green, busy, 0.3);
    const [p1, p2] = station(g, 1, 4.9, [{ on: io.on('start') }, { on: io.on('stop'), c: C.red }]);
    g.tag(...p1, -58, -34, 'start', io.on('start'));
    g.tag(...p2, 10, 54, 'stop', io.on('stop'));
    g.tag(1.6, 1.2, 5.8, -72, -10, 'inlet', i);
    g.tag(X, Y, Z + H + 1.1, 78, -32, 'agitator', a);
    g.tag(X - 0.6, Y + 0.9, Z + 0.4, -104, -72, 'heater', q, 'info');
    g.tag(X + 0.1, Y + 2.6, 1.9, -8, 76, 'drain', d);
    g.tag(X + 2, Y + 1.3, Z + H * 0.14, 92, 34, 'ls_low', io.on('ls_low'), 'info');
    g.tag(X + 2, Y + 1.3, Z + H * 0.86, 104, -56, 'ls_high', io.on('ls_high'), 'info');
    g.tag(8.9, 2.3, 2, 62, 40, 'temp', true, 'info');
    g.tag(9.8, 0.9, 0.6, 36, -44, 'busy', busy);
    return g;
  },
});

/* ---------- BM-27 CIP 清洗 ---------- */

// 寫成函式：狀態文字要在用到的時候才算，過關劇本才能拿到中文原文比對
const PHASES = () => [tr('待機'), tr('預沖洗中'), tr('鹼洗中'), tr('中間沖洗中'), tr('酸洗中'), tr('最終沖洗中'), tr('清洗完成')];
const LIQUIDS = { v_water: '#4FB7E6', v_caustic: '#B58AE0', v_acid: '#E8C33C' } as const;

export const cipSkid = defineRig({
  ...T.teal,
  aria: tr('CIP 原位清洗設備的 2.5D 動畫'),
  sensors: ['temp'],
  smooth: ['temp', 'a', 'pool'],
  init: () => ({ temp: 45, a: 0, pool: 0, tint: '#4FB7E6' as string }),
  sense: (s) => ({ temp: Math.round(s.temp) }),
  move(s, h, io) {
    const on = io.on('pump');
    s.a += on ? h * 10 : 0;
    const feed = (Object.keys(LIQUIDS) as (keyof typeof LIQUIDS)[]).find(io.on);
    if (feed) s.tint = LIQUIDS[feed];
    const wet = on && Boolean(feed);
    s.pool = clamp(s.pool + (wet ? 0.3 : 0) * h - (io.on('v_drain') || wet ? (io.on('v_drain') ? 0.4 : 0.22) : 0.12) * h, 0, 0.35);
    if (io.auto) s.temp = clamp(s.temp + (io.on('heater') ? 11 : io.on('v_caustic') ? -2.5 : -4) * h, 30, 95);
    else s.temp = io.num('temp');
  },
  status(_, io) {
    const [w, c, a, d, p, q] = ['v_water', 'v_caustic', 'v_acid', 'v_drain', 'pump', 'heater'].map(io.on);
    if (c && a) return ['warn', tr('鹼液閥和酸液閥同時開啟')];
    if (w && (c || a)) return ['warn', tr('清水閥和藥液閥同時開啟')];
    if ((c || a) && !p) return ['warn', tr('藥液閥開著，循環泵卻沒有運轉')];
    if (d && p) return ['warn', tr('正在排液，循環泵卻還在運轉')];
    if (q && !c) return ['warn', tr('不在鹼洗階段，加熱器卻開著')];
    const phase = io.num('phase');
    if (phase === 9 || d) return ['on', tr('中止排液中')];
    if (phase === 2 && io.num('temp') < 70) return ['on', tr('鹼洗溫度不足，暫停計時')];
    if (phase === 6) return ['on', tr('清洗完成')];
    return [phase >= 1 && phase <= 5 ? 'on' : 'off', phase >= 1 && phase <= 5 ? PHASES()[phase] : tr('待機，按 start 開始清洗')];
  },
  draw(s, io) {
    const g = stage(T.teal, 14.2, 7.6, 4);
    const [w, c, a, d, p, q, done] = ['v_water', 'v_caustic', 'v_acid', 'v_drain', 'pump', 'heater', 'done'].map(io.on);
    const header = 4.4;
    g.shade(0.6, 0.6, 7.8, 2.4, 3, 0.14);
    const list: [number, string, string, boolean, keyof typeof LIQUIDS][] = [[1.8, tr('清水'), '#4FB7E6', w, 'v_water'], [4.4, tr('鹼液'), '#B58AE0', c, 'v_caustic'], [7, tr('酸液'), '#E8C33C', a, 'v_acid']];
    list.forEach(([x, name, col]) => {
      g.cyl('z', x, 1.8, 0, 1.12, 0.5, C.steel, { n: 12 });
      g.cyl('z', x, 1.8, 0.5, 1.12, 2.4, col, { n: 14 });
      g.text('y', x, 2.96, 1.75, name, 0.62, C.ink);
    });
    if (q) {
      g.dot(4.4, 2.9, 0.7, 0.9, '#FF7A2E', 0.4);
      g.line([[3.7, 2.96, 0.7], [5.1, 2.96, 0.7]], '#FFC94D', 0.14);
    }
    list.forEach(([x, , col, open]) => pipe(g, [[x, 2.9, 0.4], [x, header, 0.4]], open && p, s.t, C.silver, 0.24, col));
    const feeding = p && (w || c || a);
    pipe(g, [[1.8, header, 0.4], [8.9, header, 0.4]], feeding, s.t, C.silver, 0.28, s.tint);
    list.forEach(([x, , col, open]) => valve(g, x, 3.6, 0.45, open, 0.85, col));
    pump(g, 8.7, 3.7, s.a, p, C.blue, 1.1);
    // 被清洗的產品槽
    const [X, Y] = [11.8, 2.6];
    pipe(g, [[9.1, 4.4, 1.6], [9.1, 4.4, 5], [9.1, Y, 5], [X, Y, 5], [X, Y, 4.6]], feeding, s.t, C.silver, 0.26, s.tint);
    [[-1, -0.9], [1, -0.9], [-1, 0.9]].forEach(([u, v]) => g.box(X + u - 0.12, Y + v - 0.12, 0, 0.24, 0.24, 1.3, C.steel));
    vessel(g, X, Y, 1.3, 1.5, 3, s.pool, s.tint, () => {
      if (feeding) [-1, -0.5, 0, 0.5, 1].forEach((u, i) => g.line([[X, Y, 4.3], [X + u * 1.2, Y + (i % 2 ? 0.5 : -0.2), 1.6 + Math.abs(u) * 0.8]], s.tint, 0.09, { da: [6, 6], df: -s.t * 100 - i * 4 }));
    });
    g.dot(X, Y, 4.35, 0.2, C.ink);
    pipe(g, [[X, Y + 1, 1], [X, 5.6, 1], [X, 5.6, 0.2]], d, s.t, C.silver, 0.26, s.tint);
    valve(g, X, 4.6, 1, d, 0.95);
    panel(g, 7.4, 6.8, 0.3, 3.4, 1.5, [[done ? tr('清洗完成') : `phase ${io.num('phase')}`, done ? '#2BD98F' : '#FFC94D'], [tr('回流 {0} °C', Math.round(s.temp)), s.temp < 70 ? '#FF8A75' : '#2BD98F']], 0.5);
    const [p1, p2] = station(g, 1.6, 5.8, [{ on: io.on('start') }, { on: io.on('abort'), c: C.red }]);
    g.tag(...p1, -66, -22, 'start', io.on('start'));
    g.tag(...p2, -34, 44, 'abort', io.on('abort'));
    g.tag(1.8, 3.6, 1.2, -90, -26, 'v_water', w, 'info');
    g.tag(4.4, 3.6, 1.2, -62, 60, 'v_caustic', c, 'info');
    g.tag(7, 3.6, 1.2, -88, 68, 'v_acid', a, 'info');
    g.tag(4.9, 2.96, 0.7, 62, -118, 'heater', q, 'info');
    g.tag(9.6, 4.4, 1.7, 22, -140, 'pump', p);
    g.tag(X, 4.6, 1.9, 54, 26, 'v_drain', d);
    g.tag(7.7, 6.8, 0.6, -64, 26, 'temp', true, 'info');
    return g;
  },
});

/* ---------- BM-14 加熱爐 ---------- */

export const furnace = defineRig({
  ...T.slate,
  aria: tr('加熱爐溫度控制的 2.5D 動畫'),
  sensors: ['temp'],
  presets: { sp: 800 },
  smooth: ['temp', 'q'],
  init: () => ({ temp: 250, q: 0 }),
  sense: (s) => ({ temp: Math.round(s.temp) }),
  move(s, h, io) {
    s.q = toward(s.q, io.on('heater') ? 1 : 0, h / 0.35);
    if (io.auto) s.temp = clamp(s.temp + (s.q * 95 - (s.temp - 250) * 0.055) * h, 200, 2300);
    else s.temp = io.num('temp');
  },
  status(_, io) {
    const [heat, over, ready] = [io.on('heater'), io.on('over_temp'), io.on('ready')];
    const [t, sp] = [io.num('temp'), io.num('sp')];
    if (heat && over) return ['warn', tr('超溫警報中，加熱器卻還開著')];
    if (heat && !io.on('enable')) return ['warn', tr('沒有致能，加熱器卻開著')];
    if (io.on('enable') && t >= sp + 50 && !over) return ['warn', tr('已經超溫，保護卻沒有動作')];
    if (over) return ['off', t < sp ? tr('超溫栓鎖中，可以按 reset 解除') : tr('超溫栓鎖中，等溫度低於設定值')];
    if (!io.on('enable')) return ['off', tr('控制未致能，加熱器關閉')];
    if (ready) return ['on', tr('溫度到達設定值附近')];
    if (heat) return ['on', tr('加熱中')];
    return t <= sp - 12 ? ['off', tr('溫度偏低，加熱器還沒開')] : ['on', tr('加熱器關閉，降溫中')];
  },
  draw(s, io) {
    const g = stage(T.slate, 10.8, 7, 5.6);
    const [heat, over, ready] = [io.on('heater'), io.on('over_temp'), io.on('ready')];
    const k = clamp((s.temp - 250) / 900, 0, 1);
    const glow = mix('#3B2A28', '#FF9A3C', clamp(k * 1.3, 0, 1));
    g.shade(1.2, 0.8, 5.4, 3.4, 4, 0.2);
    // 煙囪在後方
    g.box(1.6, 0.9, 3.4, 1, 1, 2, '#7F8E96');
    if (k > 0.15) smoke(g, 2.1, 1.4, 5.5, s.t, 1.4, '#AEB9BF');
    g.box(1.2, 0.8, 0, 5.4, 3.4, 0.5, C.ink);
    g.box(1.2, 0.8, 0.5, 5.4, 3.4, 3, '#C4553B');
    g.box(3.2, 1.2, 3.5, 2.6, 2.4, 0.25, '#8B3B2A');
    // 爐門與觀察窗
    const Y = 4.2;
    g.box(1.8, Y, 0.8, 4.2, 0.25, 2.4, '#8A979E');
    const W = Y + 0.26;
    g.poly([[2.3, W, 1.2], [5.5, W, 1.2], [5.5, W, 2.8], [2.3, W, 2.8]], glow);
    for (let i = 0; i < 4; i++) {
      const z = 1.4 + i * 0.38;
      g.line([[2.5, W + 0.01, z], [2.9, W + 0.01, z + 0.18], [3.3, W + 0.01, z], [3.7, W + 0.01, z + 0.18], [4.1, W + 0.01, z], [4.5, W + 0.01, z + 0.18], [4.9, W + 0.01, z], [5.3, W + 0.01, z + 0.18]], mix('#6B4A40', '#FFD45C', s.q), 0.08);
    }
    if (s.q > 0.05) g.dot(3.9, W, 2, 2, '#FF9A3C', 0.24 * s.q);
    g.outline([[2.3, W + 0.02, 1.2], [5.5, W + 0.02, 1.2], [5.5, W + 0.02, 2.8], [2.3, W + 0.02, 2.8]], C.ink, 3);
    // 溫度柱：黃線是設定值
    const [bx, by] = [7.6, 1.4];
    const span = 1200;
    g.box(bx, by, 0, 0.9, 0.5, 4.6, C.white);
    const f = by + 0.52;
    const zAt = (v: number) => 0.4 + 3.8 * clamp(v / span, 0, 1);
    g.poly([[bx + 0.25, f, 0.4], [bx + 0.65, f, 0.4], [bx + 0.65, f, 4.2], [bx + 0.25, f, 4.2]], C.ink);
    g.poly([[bx + 0.25, f + 0.01, 0.4], [bx + 0.65, f + 0.01, 0.4], [bx + 0.65, f + 0.01, zAt(s.temp)], [bx + 0.25, f + 0.01, zAt(s.temp)]], over ? C.red : '#FF9A3C');
    const sp = zAt(io.num('sp'));
    g.line([[bx + 0.05, f + 0.02, sp], [bx + 0.85, f + 0.02, sp]], C.yellow, 0.1);
    panel(g, 7.2, 4.9, 1.1, 3.1, 1.7, [[`${(s.temp / 10).toFixed(1)} °C`, over ? '#FF8A75' : '#FFC94D'], [tr('設定 {0}', (io.num('sp') / 10).toFixed(1))]], 0.6);
    g.box(8.6, 4.74, 0, 0.24, 0.16, 1.1, C.steel);
    beacon(g, 9.7, 1.6, 0, C.red, over, 0.36);
    g.lamp(6.2, Y + 0.1, 3.1, 0.15, C.green, ready);
    const [p1, p2] = station(g, 1.4, 5.3, [{ on: io.on('enable'), knob: true }, { on: io.on('reset'), c: '#2E9BE6' }]);
    g.tag(...p1, -66, -24, 'enable', io.on('enable'));
    g.tag(...p2, 30, 52, 'reset', io.on('reset'));
    g.tag(3.2, W, 2.6, -120, -44, 'heater', heat);
    g.tag(6.2, Y + 0.1, 3.2, 18, -78, 'ready', ready);
    g.tag(bx + 0.5, f, zAt(s.temp), 66, -26, 'temp', true, 'info');
    g.tag(9.7, 1.6, 0.6, 34, -50, 'over_temp', over, 'warn');
    return g;
  },
});

/* ---------- BM-19 雙空壓機 ---------- */

export const compressors = defineRig({
  ...T.yellow,
  aria: tr('雙空壓機主備輪替的 2.5D 動畫'),
  sensors: ['pressure'],
  smooth: ['p', 'a1', 'a2'],
  init: () => ({ p: 640, a1: 0, a2: 0, w1: 0, w2: 0, heavy: false }),
  sense: (s) => ({ pressure: Math.round(s.p) }),
  move(s, h, io) {
    const [a, b] = [io.on('c1'), io.on('c2')];
    s.w1 = toward(s.w1, a ? 12 : 0, h * 18);
    s.w2 = toward(s.w2, b ? 12 : 0, h * 18);
    s.a1 += s.w1 * h;
    s.a2 += s.w2 * h;
    // 每半分鐘有一段用氣尖峰，單台打不夠
    s.heavy = wrap(s.t, 30) > 16 && wrap(s.t, 30) < 26;
    if (io.auto) s.p = clamp(s.p + ((Number(a) + Number(b)) * 45 - (s.heavy ? 62 : 20)) * h, 300, 820);
    else s.p = io.num('pressure');
  },
  status(_, io) {
    const [a, b, f1, f2] = [io.on('c1'), io.on('c2'), io.on('fault1'), io.on('fault2')];
    const p = io.num('pressure');
    if ((a && f1) || (b && f2)) return ['warn', tr('{0} 號機故障，卻還在運轉', a && f1 ? 1 : 2)];
    if ((a || b) && !io.on('enable')) return ['warn', tr('沒有致能，空壓機卻在運轉')];
    if ((a || b) && p >= 700) return ['warn', tr('壓力已到上限，空壓機卻還在運轉')];
    if (f1 && f2) return ['off', tr('兩台都故障，無法供氣')];
    if (!io.on('enable')) return ['off', tr('系統未致能，空壓機停止')];
    if (a && b) return ['on', tr('主機和副機同時運轉')];
    if (a || b) return p <= 545 && !f1 && !f2 ? ['off', tr('壓力持續偏低，副機還沒加入')] : ['on', tr('{0} 號機打氣中', a ? 1 : 2)];
    return p <= 595 ? ['off', tr('壓力過低，空壓機還沒啟動')] : ['on', tr('壓力足夠，空壓機待命')];
  },
  draw(s, io) {
    const g = stage(T.yellow, 12.4, 7.8, 3.4);
    const [a, b, f1, f2, alarm] = [io.on('c1'), io.on('c2'), io.on('fault1'), io.on('fault2'), io.on('alarm')];
    const lead = io.num('lead');
    // 儲氣桶
    g.shade(8.2, 0.8, 2.6, 2.6, 4.2, 0.15);
    pipe(g, [[3.8, 1.2, 0.6], [3.8, 0.7, 0.6], [8.6, 0.7, 0.6], [8.6, 1.4, 0.6]], a || b, s.t, C.silver, 0.24);
    g.cyl('z', 9.5, 2.1, 0, 1.3, 0.3, C.ink, { n: 12 });
    g.cyl('z', 9.5, 2.1, 0.3, 1.2, 3.5, C.teal, { n: 16 });
    g.disc('z', 9.5, 2.1, 3.82, 0.8, '#7FB2C4');
    gauge(g, 9.5, 3.25, 2.5, 0.78, (s.p - 300) / 520);
    pipe(g, [[10.6, 2.6, 0.7], [12.2, 2.6, 0.7]], true, s.t * (s.heavy ? 2.4 : 1), C.silver, s.heavy ? 0.4 : 0.24);
    // 兩台空壓機
    const unit = (x: number, y: number, ang: number, on: boolean, fault: boolean, n: number) => {
      g.shade(x, y, 3.2, 1.9, 2.2, 0.15);
      g.box(x, y, 0, 3.2, 1.9, 0.3, C.ink);
      g.box(x, y, 0.3, 3.2, 1.9, 1.9, fault ? '#A6513F' : C.white);
      g.box(x + 0.3, y + 0.3, 2.2, 1, 1.2, 0.2, C.steel);
      fan(g, 'y', x + 0.95, y + 1.92, 1.25, 0.7, ang, C.teal, 5);
      g.text('y', x + 2.4, y + 1.92, 1.1, String(n), 0.9, C.ink);
      g.lamp(x + 2.4, y + 1.95, 0.75, 0.13, C.green, on);
      if (lead === n) g.poly([[x + 1.95, y + 1.93, 1.95], [x + 2.85, y + 1.93, 1.95], [x + 2.4, y + 1.93, 1.65]], C.orange);
    };
    unit(2.6, 0.9, s.a1, a, f1, 1);
    pipe(g, [[5.8, 4.2, 0.6], [7.4, 4.2, 0.6], [7.4, 0.7, 0.6]], b, s.t, C.silver, 0.24);
    unit(3.4, 3.5, s.a2, b, f2, 2);
    beacon(g, 11.6, 0.9, 0, C.red, alarm, 0.34);
    panel(g, 8.8, 6.6, 0.3, 3, 1.4, [[`${Math.round(s.p)} kPa`, '#2BD98F'], [tr('主機 {0} 號', lead), '#FFC94D']], 0.5);
    const [p1, p2, p3] = station(g, 0.7, 5.8, [{ on: io.on('enable'), knob: true }, { on: f1, c: '#FFB02E' }, { on: f2, c: '#FFB02E' }]);
    g.tag(...p1, -56, -40, 'enable', io.on('enable'));
    g.tag(...p2, 34, 70, 'fault1', f1, 'warn');
    g.tag(...p3, -52, 40, 'fault2', f2, 'warn');
    g.tag(3.6, 2.9, 1.8, -92, -44, 'c1', a);
    g.tag(4.4, 5.5, 1.3, 26, 88, 'c2', b);
    g.tag(9.5, 3.3, 3, 78, -44, 'pressure', true, 'info');
    g.tag(11.6, 0.9, 0.6, 26, 54, 'alarm', alarm, 'warn');
    return g;
  },
});
