/** 補充案例：搶答器、鐵捲門、三段輸送帶、行人穿越號誌、洗衣機 */
import { clamp, darken, lighten } from '../engine';
import { C, T, basin, beltX, bin, bulb, button, car, crate, panel, person, pipe, pump, stage, station, stream, tree, valve } from '../parts';
import { blame, defineRig, rising, toward } from '../rig';
import { tr } from '../../i18n';

/** 計時的判斷留兩次掃描的寬限 */
const SLACK = 0.25;

/* ---------- L-09 搶答器 ---------- */

const SEATS = [1, 2, 3] as const;
const SEAT_C = ['#E2694A', '#2E9BE6', '#19C37D'];

export const quizShow = defineRig({
  ...T.dusk,
  aria: tr('三人搶答器的 2.5D 動畫'),
  init: () => ({ winner: 0 }),
  scan(s, io) {
    // 題目要的結果：復歸優先，沒有人亮燈時最先按的贏，同時按由號碼小的贏
    if (io.on('host_reset')) s.winner = 0;
    else if (!s.winner) s.winner = SEATS.find((n) => io.on(`p${n}`)) ?? 0;
  },
  reload(s) {
    s.winner = 0;
  },
  status(s, io) {
    const lit = SEATS.filter((n) => io.on(`lamp${n}`));
    if (lit.length > 1) return ['warn', tr('兩盞燈同時亮了，分不出誰先按')];
    if (lit.length && io.on('host_reset')) return ['warn', tr('按著 host_reset，燈卻沒有熄')];
    if (lit.length && lit[0] !== s.winner) return ['warn', s.winner ? tr('{0} 號先按的，{1} 號的燈卻亮了', s.winner, lit[0]) : tr('沒有人搶答，{0} 號的燈卻亮了', lit[0])];
    if (s.winner && !lit.length) return ['off', io.on(`p${s.winner}`) ? tr('{0} 號按下了，燈還沒亮', s.winner) : tr('{0} 號放開之後，燈沒有保持住', s.winner)];
    if (s.winner) return ['on', tr('{0} 號搶到了，其他人再按也沒有用', s.winner)];
    return ['off', io.on('host_reset') ? tr('主持人復歸中，按了也不算') : tr('等待搶答')];
  },
  draw(s, io) {
    const g = stage(T.dusk, 10.8, 7.6, 4.2);
    g.box(3, 0.5, 0, 0.26, 0.26, 2.4, C.ink);
    g.box(7.6, 0.5, 0, 0.26, 0.26, 2.4, C.ink);
    panel(g, 2.6, 0.8, 2.3, 5.6, 1.25, [[s.winner ? tr('{0} 號搶到', s.winner) : tr('搶答開始'), s.winner ? '#FFC94D' : '#FFFFFF']], 0.6);
    SEATS.forEach((n, i) => {
      const x = 0.9 + i * 3.2;
      const on = io.on(`lamp${n}`);
      person(g, x + 0.8, 2.5, 0, SEAT_C[i]);
      g.shade(x, 3, 2, 1.1, 1.6, 0.18);
      g.box(x, 3, 0, 2, 1.1, 1.6, lighten(C.ink, 0.12), on ? lighten(SEAT_C[i], 0.2) : lighten(C.ink, 0.26));
      g.poly([[x + 0.15, 4.11, 0.18], [x + 1.85, 4.11, 0.18], [x + 1.85, 4.11, 0.95], [x + 0.15, 4.11, 0.95]], SEAT_C[i]);
      g.text('y', x + 1, 4.12, 0.34, String(n), 0.6, '#FFFFFF');
      g.cyl('y', x + 1, 4.1, 1.28, 0.3, 0.05, C.ink, { n: 8 });
      button(g, x + 1, 4.15, 1.28, C.red, io.on(`p${n}`), 0.22);
      g.cyl('z', x + 1.62, 3.4, 1.6, 0.06, 0.8, C.steel, { n: 4 });
      bulb(g, x + 1.62, 3.4, 2.72, 0.36, on, SEAT_C[i]);
      g.tag(x + 1.62, 3.4, 3.1, [-34, 0, 34][i], -44, `lamp${n}`, on);
      g.tag(x + 1, 4.3, 1.28, [-58, -44, 40][i], [34, 52, 50][i], `p${n}`, io.on(`p${n}`));
    });
    person(g, 8.9, 6.2, 0, C.yellow);
    const [p] = station(g, 7.4, 5.9, [{ on: io.on('host_reset'), c: C.blue }], C.white);
    g.tag(...p, 30, 46, 'host_reset', io.on('host_reset'));
    return g;
  },
});

/* ---------- L-10 鐵捲門 ---------- */

/** 全行程要幾秒、門洞多高 */
const TRAVEL = 4;
const DOOR_H = 3;

export const shutter = defineRig({
  ...T.sky,
  aria: tr('電動鐵捲門的 2.5D 動畫'),
  sensors: ['top_ls', 'bottom_ls'],
  smooth: ['pos'],
  init: () => ({ pos: 0, want: '', lag: 0, over: 0, e: {} as Record<string, boolean> }),
  sense: (s) => ({ top_ls: s.pos >= 0.999, bottom_ls: s.pos <= 0.001 }),
  scan(s, io, dt) {
    const [up, down, top, bottom] = [io.on('motor_up'), io.on('motor_down'), io.on('top_ls'), io.on('bottom_ls')];
    // 題目要的動作：停止優先，到位就結束，運轉中不接受反方向
    if (io.on('stop_pb') || (s.want === 'up' && top) || (s.want === 'down' && bottom)) s.want = '';
    if (!s.want && !io.on('stop_pb')) s.want = io.on('up_pb') && !top ? 'up' : io.on('down_pb') && !bottom ? 'down' : '';
    // 碰到極限開關停下來之後馬上反向不算，那是到位了
    const [wasUp, wasDown] = [s.e.up, s.e.down];
    if (rising(s.e, 'up', up) && wasDown && !bottom) blame(s, tr('下降中直接換成上升，要先按停止'));
    if (rising(s.e, 'down', down) && wasUp && !top) blame(s, tr('上升中直接換成下降，要先按停止'));
    s.over = (up && top) || (down && bottom) ? s.over + dt : 0;
    // 到位後換方向會空一次掃描，超過才算沒有動作
    s.lag = s.want && !up && !down ? s.lag + dt : 0;
  },
  reload(s) {
    s.want = '';
    s.over = s.lag = 0;
  },
  move(s, h, io) {
    const v = (io.on('motor_up') ? 1 : 0) - (io.on('motor_down') ? 1 : 0);
    const next = s.pos + (v * h) / TRAVEL;
    // 手動模式：照極限開關說的位置擺，兩個都沒亮就停在中段
    if (io.auto) s.pos = clamp(next, 0, 1);
    else s.pos = io.on('top_ls') ? 1 : io.on('bottom_ls') ? 0 : clamp(next, 0.04, 0.96);
  },
  status(s, io) {
    const [up, down] = [io.on('motor_up'), io.on('motor_down')];
    if (up && down) return ['warn', tr('上捲和下放同時吸合，馬達短路')];
    if ((up || down) && io.on('stop_pb')) return ['warn', tr('按著 stop_pb，馬達卻還在轉')];
    if (s.over > SLACK) return ['warn', up ? tr('已經到上限，馬達還在捲') : tr('已經到下限，馬達還在放')];
    if (up || down) return ['on', up ? tr('上升中，碰到上限會自己停') : tr('下降中，碰到下限會自己停')];
    if (s.want === 'up' && s.lag > SLACK) return ['off', io.on('up_pb') ? tr('up_pb 按著，門還沒往上捲') : tr('放開 up_pb 後，上升沒有保持住')];
    if (s.want === 'down' && s.lag > SLACK) return ['off', io.on('down_pb') ? tr('down_pb 按著，門還沒往下放') : tr('放開 down_pb 後，下降沒有保持住')];
    return ['off', io.on('top_ls') ? tr('門全開，停在上限') : io.on('bottom_ls') ? tr('門全關，停在下限') : tr('門停在半路')];
  },
  draw(s, io) {
    const g = stage(T.sky, 9.4, 6.8, 5);
    const [up, down] = [io.on('motor_up'), io.on('motor_down')];
    const [x0, x1, Y] = [1.5, 6.5, 2.8];
    const edge = s.pos * DOOR_H;
    // 店裡面
    g.poly([[x0, Y - 1.9, 0.01], [x1, Y - 1.9, 0.01], [x1, Y, 0.01], [x0, Y, 0.01]], '#CDB692');
    g.poly([[x0, Y - 1.9, 0], [x1, Y - 1.9, 0], [x1, Y - 1.9, DOOR_H], [x0, Y - 1.9, DOOR_H]], '#3A464D');
    g.box(x0 + 0.3, Y - 1.8, 0, 2, 0.5, 1.7, C.wood);
    crate(g, 4.6, Y - 1.3, 0, 0.8, C.teal);
    crate(g, 5.6, Y - 1.1, 0, 0.9);
    // 兩側的牆
    g.shade(0.4, Y - 0.5, 7.2, 0.5, 4.4, 0.16);
    g.box(0.4, Y - 0.5, 0, x0 - 0.4, 0.5, DOOR_H, C.cream);
    g.box(x1, Y - 0.5, 0, 1.1, 0.5, DOOR_H, C.cream);
    // 門片貼著牆面往下放；橫紋跟著下緣移動
    const slat = '#B4C4CD';
    g.poly([[x0, Y, edge], [x1, Y, edge], [x1, Y, DOOR_H], [x0, Y, DOOR_H]], slat);
    for (let z = edge + 0.13; z < DOOR_H - 0.02; z += 0.25) g.line([[x0, Y + 0.01, z], [x1, Y + 0.01, z]], darken(slat, 0.2), 0.05);
    g.line([[x0, Y + 0.01, edge + 0.04], [x1, Y + 0.01, edge + 0.04]], C.ink, 0.16);
    // 捲箱與招牌
    g.box(0.4, Y - 0.7, DOOR_H, 7.2, 0.8, 1.25, C.orange);
    g.text('y', (x0 + x1) / 2, Y + 0.11, DOOR_H + 0.38, tr('商店'), 0.6, '#FFFFFF');
    g.cyl('x', 7.6, Y - 0.3, DOOR_H + 0.62, 0.42, 0.95, C.teal, { n: 10, fin: true });
    // 極限開關
    [[DOOR_H - 0.2, io.on('top_ls')], [0.2, io.on('bottom_ls')]].forEach(([z, on]) => {
      g.box(x1 + 0.1, Y, (z as number) - 0.13, 0.34, 0.12, 0.26, C.ink);
      g.lamp(x1 + 0.27, Y + 0.13, z as number, 0.09, C.green, on as boolean);
    });
    // 動作方向
    if (up !== down) {
      const d = up ? 1 : -1;
      [0, 1, 2].forEach((k) => {
        const z = 1.1 + k * 0.42 + ((s.t * 1.2 * d) % 0.42);
        g.line([[x1 + 0.6, Y + 0.02, z - d * 0.14], [x1 + 0.82, Y + 0.02, z + d * 0.14], [x1 + 1.04, Y + 0.02, z - d * 0.14]], up ? '#19C37D' : C.blue, 0.09);
      });
    }
    person(g, 2.9, 5.4, 0, C.blue);
    const [p1, p2, p3] = station(g, 0.8, 4.7, [{ on: io.on('up_pb') }, { on: io.on('stop_pb'), c: C.red }, { on: io.on('down_pb'), c: C.blue }]);
    g.tag(8.1, Y - 0.3, DOOR_H + 1.05, 30, -44, up ? 'motor_up' : down ? 'motor_down' : 'motor_up / motor_down', up || down);
    g.tag(x1 + 0.27, Y + 0.13, DOOR_H - 0.2, 78, -4, 'top_ls', io.on('top_ls'), 'info');
    g.tag(x1 + 0.27, Y + 0.13, 0.2, 70, 40, 'bottom_ls', io.on('bottom_ls'), 'info');
    g.tag(...p1, -66, -34, 'up_pb', io.on('up_pb'));
    g.tag(...p2, 60, -38, 'stop_pb', io.on('stop_pb'));
    g.tag(...p3, -30, 52, 'down_pb', io.on('down_pb'));
    return g;
  },
});

/* ---------- L-11 三段輸送帶 ---------- */

/** 三段皮帶各自的起點與終點 */
const BELTS = [[0.7, 4.3], [4.5, 8.1], [8.3, 11.9]] as const;
const BELT_SPEED = 1.8;

export const conveyorChain = defineRig({
  ...T.sage,
  aria: tr('三段輸送帶的 2.5D 動畫'),
  smooth: ['q', 'a1', 'a2', 'a3'],
  init: () => ({ id: 1, items: [] as { id: number; q: number }[], a1: 0, a2: 0, a3: 0, feed: 0, done: 0, run: false, since: 99, e: {} as Record<string, boolean> }),
  scan(s, io, dt) {
    const [c1, c2, c3] = [1, 2, 3].map((n) => io.on(`conv${n}`));
    const before = { ...s.e };
    const [up1, up2] = [rising(s.e, 'c1', c1), rising(s.e, 'c2', c2)];
    s.e.c3 = c3;
    // 題目要的運轉指令：自保持，停止與過載優先
    const run = (io.on('start') || s.run) && !io.on('stop') && !io.on('ol');
    if (run !== s.run) [s.run, s.since] = [run, 0];
    else s.since += dt;
    if (run) {
      if (up2 && s.since < 2 - SLACK) blame(s, tr('還沒滿 2 秒，2 號就啟動了'));
      if (up1 && s.since < 4 - SLACK) blame(s, tr('還沒滿 4 秒，1 號就啟動了'));
    } else if (!io.on('ol')) {
      if (up2 || (rising({ c3: Boolean(before.c3) }, 'c3', c3) && s.since > 0)) blame(s, tr('已經按了 stop，還沒啟動的那一段卻又轉了'));
      else if (before.c2 && !c2 && s.since < 2 - SLACK) blame(s, tr('2 號太早停，線上的料還沒送完'));
      else if (before.c3 && !c3 && s.since < 4 - SLACK) blame(s, tr('3 號太早停，線上的料還沒送完'));
    }
  },
  reload(s) {
    s.run = false;
    s.since = 99;
  },
  move(s, h, io) {
    const on = [1, 2, 3].map((n) => io.on(`conv${n}`));
    if (on[0]) s.a1 += h * BELT_SPEED;
    if (on[1]) s.a2 += h * BELT_SPEED;
    if (on[2]) s.a3 += h * BELT_SPEED;
    // 進料：1 號在轉、入口空著才放下一箱
    s.feed += h;
    if (on[0] && s.feed > 1.5 && !s.items.some((c) => c.q < 2)) {
      s.items.push({ id: s.id++, q: 1.1 });
      s.feed = 0;
    }
    const order = [...s.items].sort((a, b) => b.q - a.q);
    order.forEach((c, i) => {
      const k = Math.max(0, BELTS.findIndex(([, end]) => c.q <= end + 0.1));
      if (!on[k]) return;
      // 下一段沒在轉：箱子擠在交接的地方
      const wall = k < 2 && !on[k + 1] ? BELTS[k][1] - 0.4 : Infinity;
      const ahead = i > 0 ? order[i - 1].q - 0.95 : Infinity;
      c.q = Math.max(c.q, Math.min(c.q + h * BELT_SPEED, wall, ahead));
    });
    s.items = order.filter((c) => c.q < BELTS[2][1] + 0.1);
    s.done += order.length - s.items.length;
  },
  status(s, io) {
    const [c1, c2, c3] = [1, 2, 3].map((n) => io.on(`conv${n}`));
    if ((c1 || c2 || c3) && io.on('ol')) return ['warn', tr('過載了，輸送帶卻還在轉')];
    if ((c1 && !c2) || (c2 && !c3)) return ['warn', tr('下游還沒轉，上游就送料，會堆料')];
    if (s.run) {
      if (!c3) return ['off', tr('按了 start，3 號輸送帶還沒轉')];
      if (!c2) return s.since > 2 + SLACK ? ['off', tr('過了 2 秒，2 號輸送帶還沒轉')] : ['on', tr('3 號先轉，2 秒後換 2 號')];
      if (!c1) return s.since > 4 + SLACK ? ['off', tr('過了 4 秒，1 號輸送帶還沒轉')] : ['on', tr('2 號也轉了，再 2 秒換 1 號')];
      return ['on', tr('三段都在運轉')];
    }
    if (io.on('ol')) return ['off', tr('過載，全線停止')];
    if (c1) return ['warn', tr('按了 stop，1 號卻還在送料')];
    if (c2) return s.since > 2 + SLACK ? ['warn', tr('停止超過 2 秒，2 號還在轉')] : ['on', tr('1 號先停，2、3 號把料送完')];
    if (c3) return s.since > 4 + SLACK ? ['warn', tr('停止超過 4 秒，3 號還在轉')] : ['on', tr('2 號也停了，3 號把料送完')];
    return ['off', tr('全線停止')];
  },
  draw(s, io) {
    const g = stage(T.sage, 14.6, 7.6, 3.2);
    const on = [1, 2, 3].map((n) => io.on(`conv${n}`));
    const [Y, W, Z] = [2.3, 1.7, 1.3];
    const travel = [s.a1, s.a2, s.a3];
    // 驅動馬達在皮帶後面
    BELTS.forEach(([a], i) => {
      g.shade(a + 1, 1, 1.5, 1, 1, 0.14);
      g.box(a + 1, 1, 0, 1.5, 1, 1, '#386F9E');
      g.lamp(a + 1.75, 2.02, 0.62, 0.13, C.green, on[i]);
    });
    g.box(0, Y + 0.15, 0, 0.6, W - 0.3, Z - 0.1, C.steel);
    BELTS.forEach(([a, b], i) => {
      g.shade(a, Y, b - a, W, Z, 0.13);
      beltX(g, a, Y, b - a, W, Z, travel[i], on[i] ? C.teal : '#5B7C87');
      g.text('y', (a + b) / 2, Y + W + 0.01, Z - 0.41, String(i + 1), 0.34, '#FFFFFF');
    });
    [...s.items].sort((a, b) => a.q - b.q).forEach((c) => crate(g, c.q, Y + W / 2, Z, 0.85));
    bin(g, 12.3, Y + 0.05, 1.7, 1.6, 1, C.wood, () => {
      for (let i = 0; i < Math.min(2, s.done); i++) crate(g, 12.8 + i * 0.75, Y + 0.85, 0.06, 0.7, lighten(C.wood, 0.12));
    });
    const [p1, p2, p3] = station(g, 1.4, 5.5, [{ on: io.on('start') }, { on: io.on('stop'), c: C.red }, { on: io.on('ol'), knob: true }], C.white);
    BELTS.forEach(([a, b], i) => g.tag((a + b) / 2, Y + W / 2, Z + 0.9, [-30, 0, 30][i], -48, `conv${i + 1}`, on[i]));
    g.tag(...p1, -60, -30, 'start', io.on('start'));
    g.tag(...p2, 56, 16, 'stop', io.on('stop'));
    g.tag(...p3, 8, 52, 'ol', io.on('ol'), 'warn');
    return g;
  },
});

/* ---------- L-12 行人穿越號誌 ---------- */

const STOP_X = 4.3;
const ZEBRA: [number, number] = [5, 6.5];
const ROAD: [number, number] = [3.4, 6];
const CAR_PAINT = ['#E2694A', '#2E9BE6', '#F2B21B', '#7E6BC9'];

export const pedCrossing = defineRig({
  ...T.sage,
  aria: tr('行人穿越號誌的 2.5D 動畫'),
  smooth: ['q', 'py'],
  init: () => ({
    id: 3,
    cars: [{ id: 0, q: 2.4 }, { id: 1, q: 8.8 }, { id: 2, q: -1.6 }],
    py: 7,
    waiting: false,
    walking: false,
    /** 有人按過按鈕、還沒輪到 */
    asked: false,
    green: 0,
    yellow: 0,
    walk: 0,
    flash: false,
    e: {} as Record<string, boolean>,
  }),
  scan(s, io, dt) {
    const [cg, cy, cr, wg, wr] = ['car_green', 'car_yellow', 'car_red', 'walk_green', 'walk_red'].map(io.on);
    // 行人綠燈恆亮的那 5 秒不必再登記；其他時候按著按鈕都算有人要過
    if (io.on('ped_btn') && !(wg && cr && !wr && !s.flash && s.walk < 5 - SLACK)) s.asked = true;
    if (rising(s.e, 'btn', io.on('ped_btn')) && !s.walking) s.waiting = true;
    if (s.e.cg && !cg) {
      if (!s.asked) blame(s, tr('沒有人按按鈕，號誌自己換燈了'));
      else if (s.green < 5 - SLACK) blame(s, tr('車道綠燈還沒滿 5 秒就換燈了'));
    }
    if (s.e.cy && !cy && s.yellow < 2 - SLACK) blame(s, tr('黃燈不到 2 秒就變紅燈'));
    s.green = cg ? s.green + dt : 0;
    s.yellow = cy ? s.yellow + dt : 0;
    if (wr || !cr) {
      if (s.walk > 0 && s.walk < 8 - SLACK * 2) blame(s, tr('行人通行不到 8 秒就變紅燈'));
      s.walk = 0;
      s.flash = false;
    } else {
      // 行人綠燈一開始恆亮，熄過一次之後就是在閃爍
      if (wg && s.walk === 0) s.asked = false;
      if (s.e.wg && !wg) s.flash = true;
      s.walk += dt;
    }
    Object.assign(s.e, { cg, cy, wg });
  },
  reload(s) {
    Object.assign(s, { asked: false, green: 0, yellow: 0, walk: 0, flash: false });
  },
  move(s, h, io) {
    const onRoad = s.walking && s.py > ROAD[0] - 0.4 && s.py < ROAD[1] + 0.4;
    const lane = [...s.cars].sort((a, b) => b.q - a.q);
    lane.forEach((c, i) => {
      const ahead = i > 0 ? lane[i - 1].q - 2.5 : Infinity;
      let next = c.q + h * 3;
      // 就算號誌錯了，車子也會讓行人
      if (c.q <= STOP_X && next > STOP_X && (!io.on('car_green') || onRoad)) next = STOP_X;
      c.q = Math.max(c.q, Math.min(next, ahead));
    });
    s.cars = lane.map((c) => (c.q > 13.2 ? { id: s.id++, q: Math.min(-1.6, Math.min(...lane.map((v) => v.q)) - 2.7) } : c));
    if (s.waiting && io.on('walk_green') && io.on('car_red') && !s.flash) [s.waiting, s.walking, s.py] = [false, true, 7];
    if (s.walking) {
      s.py -= h * 1.5;
      if (s.py < 2.3) [s.walking, s.py] = [false, 7];
    }
  },
  status(s, io) {
    const car = (['green', 'yellow', 'red'] as const).filter((c) => io.on(`car_${c}`));
    const [wg, wr] = [io.on('walk_green'), io.on('walk_red')];
    if (car.length > 1) return ['warn', tr('車道同時亮了兩盞燈')];
    if (wg && wr) return ['warn', tr('行人的紅燈和綠燈同時亮')];
    if (wg && car[0] !== 'red') return ['warn', tr('行人綠燈亮了，車道卻不是紅燈')];
    if (!car.length) return ['off', tr('車道的燈沒有亮')];
    if (io.on('ped_btn') && !io.on('wait_lamp') && (!wg || s.flash)) return ['off', tr('ped_btn 按著，請稍候燈還沒亮')];
    if (car[0] === 'green') return ['on', io.on('wait_lamp') ? tr('有人按了按鈕，等車道綠燈滿 5 秒') : tr('車道綠燈，沒有人要過馬路')];
    if (car[0] === 'yellow') return ['on', tr('車道黃燈，準備停車')];
    if (wr) return ['on', tr('全紅，清空穿越道')];
    if (s.flash) return ['on', tr('行人綠燈閃爍，快走')];
    return wg ? ['on', tr('行人綠燈，可以通行')] : ['off', tr('行人的燈沒有亮')];
  },
  draw(s, io) {
    const g = stage(T.sage, 12, 9.4, 2.8);
    g.poly([[-0.4, -0.4, 0.005], [12.4, -0.4, 0.005], [12.4, 9.8, 0.005], [-0.4, 9.8, 0.005]], '#9CC3A0');
    [[ROAD[0] - 1, ROAD[0]], [ROAD[1], ROAD[1] + 1]].forEach(([a, b]) => g.poly([[-0.4, a, 0.008], [12.4, a, 0.008], [12.4, b, 0.008], [-0.4, b, 0.008]], '#D9D2C0'));
    g.poly([[-0.4, ROAD[0], 0.01], [12.4, ROAD[0], 0.01], [12.4, ROAD[1], 0.01], [-0.4, ROAD[1], 0.01]], '#59666E');
    g.line([[STOP_X + 0.25, ROAD[0] + 0.15, 0.02], [STOP_X + 0.25, ROAD[1] - 0.15, 0.02]], '#F4F1E6', 0.12);
    for (let y = ROAD[0] + 0.28; y < ROAD[1]; y += 0.5) g.line([[ZEBRA[0], y, 0.02], [ZEBRA[1], y, 0.02]], '#F4F1E6', 0.22);
    g.shade(0.6, 0.3, 2.6, 1.6, 1.9, 0.14);
    g.box(0.6, 0.3, 0, 2.6, 1.6, 1.9, '#E8B08A');
    tree(g, 9.6, 1.2, 1.2);
    tree(g, 11, 1.6, 1);
    const lights = (x: number, y: number, z: number, rows: [string, boolean][]) => {
      g.cyl('z', x, y, 0, 0.07, z, C.ink, { n: 4 });
      g.box(x - 0.22, y - 0.2, z, 0.44, 0.4, rows.length * 0.43 + 0.06, C.ink);
      rows.forEach(([col, on], i) => {
        g.dot(x, y + 0.22, z + 0.24 + i * 0.43, 0.17, on ? col : darken(col, 0.68));
        if (on) g.dot(x, y + 0.22, z + 0.24 + i * 0.43, 0.46, col, 0.35);
      });
    };
    const walkRows: [string, boolean][] = [['#19C37D', io.on('walk_green')], ['#F0402A', io.on('walk_red')]];
    lights(STOP_X, ROAD[0] - 0.35, 1.3, [['#19C37D', io.on('car_green')], ['#FFC22E', io.on('car_yellow')], ['#F0402A', io.on('car_red')]]);
    lights(ZEBRA[1] + 0.5, ROAD[0] - 0.45, 1, walkRows);
    const ped = s.waiting || s.walking ? { x: 5.75, y: s.walking ? s.py : 6.75 } : null;
    if (ped && ped.y < 4.7) person(g, ped.x, ped.y, 0, C.blue);
    [...s.cars].sort((a, b) => a.q - b.q).forEach((c) => c.q > -0.6 && c.q < 13 && car(g, c.q - 0.95, 4.7, 'x', CAR_PAINT[c.id % CAR_PAINT.length]));
    if (ped && ped.y >= 4.7) person(g, ped.x, ped.y, 0, C.blue);
    // 近側的按鈕柱：上面是「請稍候」燈
    g.cyl('z', 6.9, 6.5, 0, 0.07, 1.5, C.ink, { n: 4 });
    g.box(6.7, 6.4, 0.85, 0.4, 0.2, 0.75, C.yellow);
    button(g, 6.9, 6.62, 1.08, C.green, io.on('ped_btn'), 0.11);
    g.lamp(6.9, 6.62, 1.4, 0.09, '#FFB02E', io.on('wait_lamp'));
    lights(ZEBRA[0] - 0.5, ROAD[1] + 0.55, 1, walkRows);
    tree(g, 1.4, 8.2, 1.2);
    tree(g, 10.6, 8.4, 1.1);
    const lit = ['red', 'yellow', 'green'].find((c) => io.on(`car_${c}`));
    const walk = io.on('walk_green') ? 'walk_green' : io.on('walk_red') ? 'walk_red' : tr('walk 全熄');
    g.tag(STOP_X, ROAD[0] - 0.15, 2.8, -60, -34, lit ? `car_${lit}` : tr('car 全熄'), Boolean(lit), 'info');
    g.tag(ZEBRA[1] + 0.5, ROAD[0] - 0.25, 2, 64, -40, walk, io.on('walk_green') || io.on('walk_red'), 'info');
    g.tag(6.9, 6.62, 1.4, 70, -6, 'wait_lamp', io.on('wait_lamp'), 'warn');
    g.tag(6.9, 6.62, 1.05, 50, 44, 'ped_btn', io.on('ped_btn'));
    return g;
  },
});

/* ---------- L-13 洗衣機 ---------- */

/** 高水位在槽的幾成高 */
const HI = 0.72;
const STEP_NAME = () => [tr('待機'), tr('進水'), tr('洗滌'), tr('排水'), tr('脫水'), tr('完成')];
const CLOTHES = ['#E2694A', '#F2B21B', '#F7F3E4'];

export const washer = defineRig({
  ...T.deep,
  aria: tr('洗衣機行程的 2.5D 動畫'),
  sensors: ['level_hi', 'level_empty'],
  presets: { lid_closed: true },
  smooth: ['level', 'a'],
  init: () => ({ level: 0, a: 0, w: 0, over: 0, asked: false, e: {} as Record<string, boolean> }),
  sense: (s) => ({ level_hi: s.level >= HI, level_empty: s.level <= 0.015 }),
  scan(s, io, dt) {
    s.over = io.on('fill_valve') && io.on('level_hi') ? s.over + dt : 0;
    // 按下 start 的那一瞬間上蓋關著，行程就該啟動；一直按著不算再按一次
    if (rising(s.e, 'start', io.on('start'))) s.asked = io.on('lid_closed');
    else if (!io.on('start')) s.asked = false;
  },
  reload(s) {
    s.asked = false;
  },
  move(s, h, io) {
    const flow = (io.on('fill_valve') ? h / 4 : 0) - (io.on('drain_pump') ? h / 3.2 : 0);
    // 手動模式：照水位感測器說的位置擺
    if (io.auto) s.level = clamp(s.level + flow, 0, 1);
    else s.level = io.on('level_hi') ? Math.max(s.level, HI) : io.on('level_empty') ? 0 : clamp(s.level + flow, 0.05, HI - 0.04);
    const want = io.on('spin') ? 16 : io.on('wash_cw') ? 3.4 : io.on('wash_ccw') ? -3.4 : 0;
    s.w = toward(s.w, want, h * 14);
    s.a += s.w * h;
  },
  status(s, io) {
    const [fill, cw, ccw, drain, spin, lid] = ['fill_valve', 'wash_cw', 'wash_ccw', 'drain_pump', 'spin', 'lid_closed'].map(io.on);
    const step = io.num('step');
    if (cw && ccw) return ['warn', tr('正轉和逆轉同時吸合，馬達短路')];
    if (fill && drain) return ['warn', tr('進水和排水同時開，水一直流掉')];
    if (!lid && (fill || cw || ccw || drain || spin)) return ['warn', tr('上蓋開著，機器卻還在動')];
    if (s.over > SLACK * 2) return ['warn', tr('已經到高水位，進水閥還開著')];
    if (spin && s.level > 0.08) return ['warn', tr('水還沒排完就開始脫水')];
    if ((cw || ccw) && s.level < HI - 0.1) return ['warn', tr('水位還不夠就開始洗')];
    if (io.on('done_lamp')) return ['on', tr('洗好了，打開上蓋取衣')];
    if (step > 0 && step < 5 && !lid) return ['off', tr('上蓋打開，行程暫停')];
    if (fill) return ['on', tr('進水中，到高水位就停')];
    if (cw || ccw) return ['on', cw ? tr('洗滌：正轉') : tr('洗滌：逆轉')];
    if (spin) return ['on', tr('脫水中')];
    if (drain) return ['on', tr('排水中，排空就脫水')];
    if (step === 2) return ['on', tr('洗滌：停 1 秒再換方向')];
    if (step === 1 && !io.on('level_hi')) return ['off', tr('在進水的步驟，進水閥還沒開')];
    if (step === 3 && !io.on('level_empty')) return ['off', tr('在排水的步驟，排水泵浦還沒轉')];
    if (step === 0 && s.asked) return ['off', tr('start 按下了，行程還沒啟動')];
    if (step === 0) return ['off', lid ? tr('待機，按 start 開始') : tr('待機，上蓋開著不能啟動')];
    return ['off', tr('step 是 {0}，沒有輸出在動作', step)];
  },
  draw(s, io) {
    const g = stage(T.deep, 10, 7.4, 5.6);
    const [fill, cw, ccw, drain, spin, lid, done] = ['fill_valve', 'wash_cw', 'wash_ccw', 'drain_pump', 'spin', 'lid_closed', 'done_lamp'].map(io.on);
    const step = io.num('step');
    const [X, Y, W, D] = [2.7, 1.9, 3.4, 2.8];
    const [tubZ, tubH] = [0.9, 2.5];
    const [cx, cy] = [X + W / 2, Y + D / 2 - 0.1];
    const surface = tubZ + tubH * clamp(s.level, 0, 1);
    // 進水管與進水閥在後面
    pipe(g, [[0.9, Y + 1, 0], [0.9, Y + 1, 4.5], [X + 0.8, Y + 1, 4.5], [X + 0.8, Y + 1, 4]], fill, s.t);
    valve(g, 1.8, Y + 1, 4.5, fill, 0.85);
    // 控制面板
    g.box(X, Y - 0.05, 3.45, W, 0.3, 1.05, C.white);
    panel(g, X + 0.2, Y + 0.41, 3.62, W - 1.15, 0.72, [[STEP_NAME()[step] ?? `step ${step}`, '#7CCDF0']], 0.36);
    g.cyl('y', X + W - 0.5, Y + 0.25, 3.98, 0.2, 0.06, C.ink, { n: 8 });
    g.lamp(X + W - 0.5, Y + 0.32, 3.98, 0.14, C.green, done);
    // 機身與透明的洗衣槽
    g.shade(X, Y, W, D, 3.4, 0.2);
    g.box(X, Y, 0, W, D, tubZ, C.white);
    g.cyl('y', X + 0.55, Y + D, 0.45, 0.2, 0.05, C.ink, { n: 8 });
    basin(g, X + 0.15, Y + 0.3, tubZ, W - 0.3, D - 0.45, tubH, s.level, C.water, () => {
      g.cyl('z', cx, cy, tubZ + 0.02, 1.05, 0.14, C.silver, { n: 14 });
      for (let i = 0; i < 3; i++) {
        const t = s.a + (i * Math.PI * 2) / 3;
        g.line([[cx, cy, tubZ + 0.2], [cx + Math.cos(t) * 0.95, cy + Math.sin(t) * 0.8, tubZ + 0.2]], C.ink, 0.1);
        // 衣物跟著水流轉，脫水時甩到槽壁
        const r = Math.abs(s.w) > 8 ? 1.15 : 0.7;
        const z = Math.max(tubZ + 0.45, surface - 0.3 - i * 0.22);
        g.dot(cx + Math.cos(t * 0.9 + i) * r, cy + Math.sin(t * 0.9 + i) * r * 0.8, z, 0.3, CLOTHES[i]);
      }
      if (fill) stream(g, X + 0.8, Y + 1, 3.95, surface, s.t);
    });
    // 機殼的立柱，看得出這是一台機器，不是水槽
    [[X, Y + D - 0.16], [X + W - 0.16, Y + D - 0.16], [X + W - 0.16, Y]].forEach(([px, py]) => g.box(px, py, tubZ, 0.16, 0.16, tubH + 0.04, C.white));
    // 水位感測器
    g.lamp(X + W - 0.2, Y + D - 0.14, tubZ + tubH * HI, 0.1, C.green, io.on('level_hi'));
    g.lamp(X + W - 0.2, Y + D - 0.14, tubZ + 0.1, 0.1, '#FFB02E', io.on('level_empty'));
    // 上蓋
    const [lx0, lx1] = [X + 0.08, X + W - 0.08];
    if (lid) g.glass(lx0, Y + 0.25, tubZ + tubH + 0.02, W - 0.16, D - 0.35, 0.1, '#D7F0F7', 0.4);
    else {
      const up = [[lx0, Y + 0.3, 3.5], [lx1, Y + 0.3, 3.5], [lx1, Y + 0.12, 5.5], [lx0, Y + 0.12, 5.5]] as [number, number, number][];
      g.poly(up, '#D7F0F7', 0.4);
      g.outline(up, C.white, 2.4);
    }
    // 排水泵與排水口
    pipe(g, [[X + W, Y + 1.3, 0.55], [X + W + 0.7, Y + 1.3, 0.55]], drain, s.t);
    pump(g, X + W + 0.6, Y + 0.75, drain ? s.t * 9 : 0, drain, C.teal, 0.72);
    pipe(g, [[X + W + 2.2, Y + 1.25, 0.72], [9.3, Y + 1.25, 0.72], [9.3, Y + 1.25, 0.3]], drain, s.t);
    g.poly([[8.9, Y + 0.9, 0.01], [9.7, Y + 0.9, 0.01], [9.7, Y + 1.6, 0.01], [8.9, Y + 1.6, 0.01]], C.ink);
    if (drain && s.level > 0.01) stream(g, 9.3, Y + 1.25, 0.3, 0.02, s.t);
    const [p1, p2] = station(g, 7.3, 5.2, [{ on: io.on('start') }, { on: lid, knob: true }]);
    const drum = cw ? 'wash_cw' : ccw ? 'wash_ccw' : spin ? 'spin' : 'wash_cw / wash_ccw';
    g.tag(1.8, Y + 1, 5.2, -40, -30, 'fill_valve', fill);
    g.tag(X + 0.2, Y + D, tubZ + 1.1, -92, 6, drum, cw || ccw || spin);
    g.tag(X + W + 1.4, Y + 1.25, 1.2, 66, -30, 'drain_pump', drain);
    g.tag(X + W - 0.5, Y + 0.32, 4.1, 60, -46, 'done_lamp', done);
    g.tag(X + 1, Y + 0.42, 4.3, -20, -52, `step ${step}`, step > 0, 'info');
    g.tag(X + W - 0.2, Y + D - 0.14, tubZ + tubH * HI, 84, -34, 'level_hi', io.on('level_hi'), 'info');
    g.tag(X + W - 0.2, Y + D - 0.14, tubZ + 0.1, -70, 64, 'level_empty', io.on('level_empty'), 'info');
    g.tag(...p1, 72, -4, 'start', io.on('start'));
    g.tag(...p2, 14, 54, 'lid_closed', lid);
    // 操作盒上的兩個輸入，畫面太擠時可以省略
    g.tags.slice(-2).forEach((t) => (t.minor = true));
    return g;
  },
});
