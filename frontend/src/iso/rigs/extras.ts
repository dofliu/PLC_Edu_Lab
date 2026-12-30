/** 補充案例：搶答器、鐵捲門、三段輸送帶、行人穿越號誌、洗衣機、跑馬燈、密碼鎖、雙手啟動沖床 */
import { clamp, darken, lighten } from '../engine';
import { C, T, basin, beacon, beltX, bin, bulb, button, car, crate, panel, person, pipe, pump, sound, stage, station, stream, tree, valve } from '../parts';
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
    const step = io.num('step_no');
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
    return ['off', tr('step_no 是 {0}，沒有輸出在動作', step)];
  },
  draw(s, io) {
    const g = stage(T.deep, 10, 7.4, 5.6);
    const [fill, cw, ccw, drain, spin, lid, done] = ['fill_valve', 'wash_cw', 'wash_ccw', 'drain_pump', 'spin', 'lid_closed', 'done_lamp'].map(io.on);
    const step = io.num('step_no');
    const [X, Y, W, D] = [2.7, 1.9, 3.4, 2.8];
    const [tubZ, tubH] = [0.9, 2.5];
    const [cx, cy] = [X + W / 2, Y + D / 2 - 0.1];
    const surface = tubZ + tubH * clamp(s.level, 0, 1);
    // 進水管與進水閥在後面
    pipe(g, [[0.9, Y + 1, 0], [0.9, Y + 1, 4.5], [X + 0.8, Y + 1, 4.5], [X + 0.8, Y + 1, 4]], fill, s.t);
    valve(g, 1.8, Y + 1, 4.5, fill, 0.85);
    // 控制面板
    g.box(X, Y - 0.05, 3.45, W, 0.3, 1.05, C.white);
    panel(g, X + 0.2, Y + 0.41, 3.62, W - 1.15, 0.72, [[STEP_NAME()[step] ?? `step_no ${step}`, '#7CCDF0']], 0.36);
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
    g.tag(X + 1, Y + 0.42, 4.3, -20, -52, `step_no ${step}`, step > 0, 'info');
    g.tag(X + W - 0.2, Y + D - 0.14, tubZ + tubH * HI, 84, -34, 'level_hi', io.on('level_hi'), 'info');
    g.tag(X + W - 0.2, Y + D - 0.14, tubZ + 0.1, -70, 64, 'level_empty', io.on('level_empty'), 'info');
    g.tag(...p1, 72, -4, 'start', io.on('start'));
    g.tag(...p2, 14, 54, 'lid_closed', lid);
    // 操作盒上的兩個輸入，畫面太擠時可以省略
    g.tags.slice(-2).forEach((t) => (t.minor = true));
    return g;
  },
});

/* ---------- L-14 跑馬燈 ---------- */

const LAMPS = [1, 2, 3, 4] as const;
const LAMP_C = ['#FFC94D', '#FF8A5B', '#5BD1FF', '#7CE38B'];
/** 每一盞要亮幾秒。換燈會多花一兩次掃描，所以超過 1.5 秒才算卡住 */
const DWELL = 1;

export const chaser = defineRig({
  ...T.dusk,
  aria: tr('四盞跑馬燈招牌的 2.5D 動畫'),
  init: () => ({ lit: 0, dwell: 0, lap: 1, dark: 0, started: false }),
  scan(s, io, dt) {
    const on = LAMPS.filter((n) => io.on(`lamp${n}`));
    if (!io.on('run')) {
      s.lit = s.dwell = s.dark = 0;
      s.lap = 1;
      s.started = false;
      return;
    }
    s.dark = on.length ? 0 : s.dark + dt;
    if (on.length !== 1) return;
    const [n] = on;
    if (n === s.lit) {
      s.dwell += dt;
      return;
    }
    // 題目要的順序：打開從 1 號開始，之後 1 → 2 → 3 → 4 → 1
    if (!s.started) {
      if (n !== 1) blame(s, tr('打開開關應該從 1 號開始，卻先亮了 {0} 號', n));
    } else if (n !== (s.lit % 4) + 1) blame(s, tr('{0} 號之後應該換 {1} 號，卻亮了 {2} 號', s.lit, (s.lit % 4) + 1, n));
    else if (s.dwell < DWELL - SLACK) blame(s, tr('{0} 號只亮了 {1} 秒就換了，每一盞要亮 1 秒', s.lit, s.dwell.toFixed(1)));
    else if (n === 1) s.lap += 1;
    s.started = true;
    s.lit = n;
    s.dwell = dt;
  },
  reload(s) {
    s.lit = s.dwell = s.dark = 0;
    s.lap = 1;
    s.started = false;
  },
  status(s, io) {
    const on = LAMPS.filter((n) => io.on(`lamp${n}`));
    if (on.length > 1) return ['warn', tr('{0} 號和 {1} 號同時亮了，一次只能亮一盞', on[0], on[1])];
    if (!io.on('run')) return on.length ? ['warn', tr('run 關著，{0} 號燈卻還亮著', on[0])] : ['off', tr('開關關著，燈全熄')];
    if (!on.length) return s.dark > SLACK ? ['off', tr('開關開著，四盞燈都沒有亮')] : ['on', tr('第 {0} 輪：{1} 號燈亮', s.lap, s.lit || 1)];
    if (s.dwell > DWELL + SLACK * 2) return ['warn', tr('{0} 號亮超過 1 秒了，一直沒有換下一盞', on[0])];
    return ['on', tr('第 {0} 輪：{1} 號燈亮', s.lap, on[0])];
  },
  draw(s, io) {
    const g = stage(T.dusk, 10.6, 5.2, 5);
    const Y = 1.5;
    // 招牌的兩根立柱與看板
    g.box(1.5, Y - 0.3, 0, 0.3, 0.3, 1.3, C.steel);
    g.box(8.8, Y - 0.3, 0, 0.3, 0.3, 1.3, C.steel);
    g.shade(0.7, Y - 0.3, 9.2, 0.3, 2.4, 0.16);
    g.box(0.7, Y - 0.3, 1.2, 9.2, 0.3, 3.5, '#1D2440');
    g.outline([[0.84, Y, 1.34], [9.76, Y, 1.34], [9.76, Y, 4.56], [0.84, Y, 4.56]], '#7C86C7', 1.4);
    g.text('y', 5.3, Y + 0.01, 1.52, tr('歡迎光臨'), 0.44, '#C9CFF5');
    // 四個箭頭，一個箭頭是一盞燈，輪流亮起來就像往入口跑
    const tips = LAMPS.map((n, i): [number, number, number] => {
      const on = io.on(`lamp${n}`);
      const c = LAMP_C[i];
      const [x, z, w, h, d] = [1.2 + i * 2.16, 3.25, 0.82, 0.92, 0.78];
      const y = Y + 0.02;
      if (on) g.poly([[x - 0.14, y, z - h - 0.14], [x + w + 0.1, y, z - h - 0.14], [x + w + d + 0.2, y, z], [x + w + 0.1, y, z + h + 0.14], [x - 0.14, y, z + h + 0.14], [x + d - 0.1, y, z]], c, 0.28);
      g.poly([[x, y, z - h], [x + w, y, z - h], [x + w + d, y, z], [x + w, y, z + h], [x, y, z + h], [x + d, y, z]], on ? c : darken(c, 0.62), 1, on ? '#FFFFFF' : '#5A659E', 1.2);
      bulb(g, x + w * 0.5 + d, y + 0.02, z, 0.12, on, c);
      g.text('y', x + 0.34, y + 0.01, z - h - 0.52, String(n), 0.3, on ? '#FFFFFF' : '#8E97CF');
      return [x + w * 0.5 + d * 0.5, y + 0.02, z + h * 0.62];
    });
    // 入口的地墊和路人
    g.poly([[7.6, 2.6, 0.01], [9.9, 2.6, 0.01], [9.9, 4.6, 0.01], [7.6, 4.6, 0.01]], '#7A2F4A');
    person(g, 8.7, 3.6, 0, C.yellow);
    const [p] = station(g, 2.6, 3.4, [{ on: io.on('run'), knob: true }], C.white);
    tips.forEach((t, i) => g.tag(...t, [-58, -22, 22, 58][i], -62, `lamp${i + 1}`, io.on(`lamp${i + 1}`)));
    g.tag(...p, -40, 44, 'run', io.on('run'));
    return g;
  },
});

/* ---------- L-15 密碼鎖 ---------- */

const KEYS = [1, 2, 3, 4] as const;
const CODE = [2, 4, 1];
/** 鎖要開幾秒 */
const OPEN_S = 3;

export const codeLock = defineRig({
  ...T.sage,
  aria: tr('四鍵密碼鎖的 2.5D 動畫'),
  smooth: ['swing'],
  init: () => ({ step: 0, fails: 0, open: false, openT: 0, alarm: false, was: false, stuck: false, lag: 0, quiet: 0, swing: 0, e: {} as Record<string, boolean> }),
  scan(s, io, dt) {
    const edges = KEYS.map((n) => rising(s.e, `k${n}`, io.on(`k${n}`)));
    const now = io.on('unlock');
    // 題目要的結果：管理員復歸優先；鎖開著或警報中不理會按鍵；按對往下一碼，按錯從頭來
    if (io.on('admin_reset')) {
      s.alarm = false;
      s.fails = s.step = 0;
    } else if (edges.some(Boolean) && !(s.was && now) && !s.alarm) {
      if (edges[CODE[s.step] - 1]) {
        s.step += 1;
        if (s.step >= CODE.length) {
          s.open = true;
          s.openT = s.step = s.fails = 0;
        }
      } else {
        s.step = 0;
        s.fails += 1;
        s.alarm = s.fails >= 3;
      }
    }
    if (s.open) {
      s.openT += dt;
      if (!now && s.was) {
        if (s.openT < OPEN_S - SLACK) blame(s, tr('還沒滿 3 秒，鎖就關回去了'));
        s.open = false;
      } else if (now && s.openT > OPEN_S + SLACK * 2) {
        s.open = false;
        s.stuck = true;
      } else if (!now && s.openT > OPEN_S + SLACK * 2) s.open = false;
    }
    if (!now) s.stuck = false;
    s.lag = s.open && !now ? s.lag + dt : 0;
    s.quiet = s.alarm && !io.on('alarm') ? s.quiet + dt : 0;
    s.was = now;
  },
  move(s, h, io) {
    s.swing = toward(s.swing, io.on('unlock') ? 1 : 0, h * 2.2);
  },
  reload(s) {
    s.step = s.fails = s.openT = s.lag = s.quiet = 0;
    s.open = s.alarm = s.was = s.stuck = false;
  },
  status(s, io) {
    const [open, alarm] = [io.on('unlock'), io.on('alarm')];
    if (open && s.alarm) return ['warn', tr('警報中，鎖卻開了')];
    if (open && s.stuck) return ['warn', tr('開鎖超過 3 秒了，一直沒有鎖回去')];
    if (open && !s.open) return ['warn', tr('密碼還沒按對，鎖卻開了')];
    if (alarm && !s.alarm) return ['warn', s.fails ? tr('只錯了 {0} 次，警報就響了', s.fails) : tr('沒有人按錯，警報卻響了')];
    if (s.quiet > SLACK) return ['off', tr('已經錯 3 次了，警報還沒響')];
    if (s.alarm) return ['on', io.on('admin_reset') ? tr('管理員復歸中') : tr('錯了 3 次，警報響，鍵盤鎖住，等管理員復歸')];
    if (s.lag > SLACK) return ['off', tr('三碼都按對了，鎖卻沒有打開')];
    if (s.open) return ['on', tr('密碼正確，開鎖 3 秒')];
    if (io.on('admin_reset')) return ['off', tr('管理員復歸中')];
    if (s.step) return ['off', tr('已經按對 {0} 碼，等下一碼', s.step)];
    return ['off', s.fails ? tr('按錯 {0} 次了，從第一碼重新輸入', s.fails) : tr('鎖著，等待輸入密碼')];
  },
  draw(s, io) {
    const g = stage(T.sage, 9.4, 5.4, 4.8);
    const [open, alarm] = [io.on('unlock'), io.on('alarm')];
    const [Y, x0, x1, H] = [1.6, 1.1, 3.3, 3.5];
    // 門洞裡面，和往裡面推開的門片
    g.poly([[x0, Y - 0.38, 0], [x1, Y - 0.38, 0], [x1, Y - 0.38, H], [x0, Y - 0.38, H]], '#2B3A33');
    const a = s.swing * 0.7;
    const [dx, dy] = [Math.cos(a) * (x1 - x0), Math.sin(a) * (x1 - x0)];
    const at = (k: number, z: number): [number, number, number] => [x0 + dx * k, Y - 0.38 - dy * k, z];
    g.poly([at(0, 0), at(1, 0), at(1, H), at(0, H)], C.wood, 1, darken(C.wood, 0.4), 1.2);
    g.poly([at(0.16, 1.9), at(0.84, 1.9), at(0.84, 3.1), at(0.16, 3.1)], lighten(C.wood, 0.14));
    g.dot(...at(0.86, 1.6), 0.12, C.yellow);
    // 牆
    g.shade(0.4, Y - 0.4, 8.6, 0.4, 4.2, 0.16);
    g.box(0.4, Y - 0.4, 0, x0 - 0.4, 0.4, 4.2, C.cream);
    g.box(x1, Y - 0.4, 0, 9 - x1, 0.4, 4.2, C.cream);
    g.box(x0, Y - 0.4, H, x1 - x0, 0.4, 4.2 - H, C.cream);
    // 電磁鎖和指示燈
    g.box(x1 + 0.1, Y, 1.42, 0.32, 0.14, 0.36, C.ink);
    g.lamp(x1 + 0.26, Y + 0.16, 1.6, 0.1, open ? C.green : C.red, true);
    // 顯示幕：按對幾碼、錯了幾次
    const dots = [0, 1, 2].map((i) => (i < s.step ? '●' : '○')).join(' ');
    panel(g, 4.4, Y + 0.16, 2.72, 2.8, 1.4, [[s.alarm ? tr('已鎖定') : s.open ? tr('請進') : dots, s.alarm ? '#FF8A7A' : s.open ? '#7CE38B' : '#FFFFFF'], [tr('錯 {0} / 3', s.fails), s.fails ? '#FFC94D' : '#8FA0A8']], 0.46);
    // 鍵盤
    g.box(4.7, Y, 0.85, 2.2, 0.16, 1.7, C.ink);
    const keys = KEYS.map((n, i): [number, number, number] => {
      const [x, z] = [5.25 + (i % 2) * 1.1, 2.1 - Math.floor(i / 2) * 0.78];
      button(g, x, Y + 0.16, z, C.silver, io.on(`k${n}`), 0.26);
      g.text('y', x, Y + 0.4, z - 0.14, String(n), 0.32, C.ink);
      return [x, Y + 0.42, z];
    });
    // 警報器
    g.box(7.7, Y, 3.1, 0.6, 0.2, 0.2, C.ink);
    beacon(g, 8, Y + 0.2, 3.3, C.red, alarm, 0.3);
    if (alarm) sound(g, 'y', 8, Y + 0.3, 3.55, 0.45, s.t, C.red);
    person(g, 3.9, 3.3, 0, C.blue);
    const [p] = station(g, 7.2, 3.6, [{ on: io.on('admin_reset'), c: C.blue }], C.white);
    g.tag(x1 + 0.26, Y + 0.16, 1.6, -52, -118, 'unlock', open);
    g.tag(8, Y + 0.2, 3.7, 36, -40, 'alarm', alarm, 'warn');
    keys.forEach((k, i) => g.tag(...k, [-104, 78, -84, 80][i], [10, -44, 58, 26][i], `k${i + 1}`, io.on(`k${i + 1}`)));
    g.tag(...p, 40, 44, 'admin_reset', io.on('admin_reset'));
    return g;
  },
});

/* ---------- L-16 雙手啟動沖床 ---------- */

/** 兩顆按鈕最多可以相隔幾秒；下壓和回升各要幾秒 */
const SYNC_S = 0.5;
const [DOWN_S, UP_S] = [1.2, 0.7];

export const twoHandPress = defineRig({
  ...T.slate,
  aria: tr('雙手啟動沖床的 2.5D 動畫'),
  sensors: ['bottom_ls'],
  smooth: ['pos'],
  init: () => ({ pos: 0, count: 0, hit: false, armed: false, lone: 0, want: false, why: '', solo: 0, over: 0, lag: 0, e: {} as Record<string, boolean> }),
  sense: (s) => ({ bottom_ls: s.pos >= 0.999 }),
  scan(s, io, dt) {
    const [l, r, out, bottom] = [io.on('pb_left'), io.on('pb_right'), io.on('press_down'), io.on('bottom_ls')];
    const [both, none] = [l && r, !l && !r];
    const together = rising(s.e, 'both', both);
    // 題目要的動作：兩手都放開才能有下一次；只按一顆超過 0.5 秒就作廢
    if (none) {
      s.armed = true;
      s.lone = 0;
      s.want = false;
      s.why = '';
    } else if (!both) {
      s.lone += dt;
      if (s.want) {
        s.want = false;
        s.why = 'used';
      }
      if (s.armed && s.lone >= SYNC_S + SLACK) {
        s.armed = false;
        s.why = 'late';
      }
    }
    if (together && s.armed) {
      // 剛好在 0.5 秒邊緣時，差一次掃描都有可能，跟著程式走
      const inTime = s.lone <= SYNC_S - SLACK || (s.lone < SYNC_S + SLACK && out);
      s.want = inTime;
      s.why = inTime ? '' : 'late';
      s.armed = false;
    }
    if (s.want && bottom) {
      s.want = false;
      s.why = 'done';
    }
    if (rising(s.e, 'out', out) && both && !s.want && !bottom)
      blame(s, s.why === 'late' ? tr('兩顆按鈕相隔超過 0.5 秒，滑塊卻下壓了') : tr('兩手沒有先放開，滑塊又壓了一次'));
    s.solo = out && !both ? s.solo + dt : 0;
    s.over = out && bottom ? s.over + dt : 0;
    s.lag = s.want && !out ? s.lag + dt : 0;
  },
  reload(s) {
    // 程式重新開始，要先看到兩手都放開
    s.armed = s.want = false;
    s.why = '';
    s.lone = s.solo = s.over = s.lag = 0;
  },
  move(s, h, io) {
    const next = s.pos + (io.on('press_down') ? h / DOWN_S : -h / UP_S);
    if (io.auto) s.pos = clamp(next, 0, 1);
    else s.pos = io.on('bottom_ls') ? 1 : clamp(next, 0, 0.96);
    if (s.pos >= 0.999 && !s.hit) {
      s.hit = true;
      s.count += 1;
    } else if (s.pos < 0.6) s.hit = false;
  },
  status(s, io) {
    const [l, r, out] = [io.on('pb_left'), io.on('pb_right'), io.on('press_down')];
    const both = l && r;
    if (s.solo > SLACK) return ['warn', l || r ? tr('只按著一顆，滑塊卻在下壓') : tr('兩手都放開了，滑塊卻在下壓')];
    if (s.over > SLACK) return ['warn', tr('已經到下死點，還在往下壓')];
    if (out) return ['on', tr('雙手按著，滑塊下壓中')];
    if (s.lag > SLACK) return ['off', tr('兩手都按著，滑塊卻沒有動作')];
    if (!l && !r) return ['off', s.pos > 0.02 ? tr('滑塊回升中') : tr('等待雙手啟動')];
    if (s.why === 'done') return ['off', tr('沖壓完成，滑塊回升；兩手都放開才有下一次')];
    if (both) return ['off', s.why === 'late' ? tr('兩顆相隔超過 0.5 秒，不啟動；兩手都放開再來') : tr('這一次不算，兩手都放開再來')];
    if (s.why === 'used' || (!s.armed && s.why !== 'late')) return ['off', tr('這一次不算，兩手都放開再來')];
    return ['off', s.lone > SYNC_S + 0.05 ? tr('只按著一顆超過 0.5 秒，這一次不算') : tr('只按了一顆，另一顆要在 0.5 秒內按下')];
  },
  draw(s, io) {
    const g = stage(T.slate, 9.6, 6.6, 5.4);
    const [l, r, out, bottom] = [io.on('pb_left'), io.on('pb_right'), io.on('press_down'), io.on('bottom_ls')];
    const frame = '#3F8F86';
    const ram = 3.2 - s.pos * 1.25;
    // C 型機架：後面的立柱、床台、滑塊、上樑
    g.shade(3, 0.9, 3.2, 2.9, 1.2, 0.18);
    g.box(3.2, 0.9, 0, 2.8, 1, 4.1, darken(frame, 0.12));
    g.box(3, 1.9, 0, 3.2, 1.9, 1.25, frame);
    g.box(3.7, 2.2, 1.25, 1.8, 1.3, 0.3, C.steel);
    // 料片：壓到底的那一下變成成品
    g.box(4.05, 2.5, 1.55, 1.1, 0.7, s.hit ? 0.05 : 0.1, s.hit ? C.yellow : C.silver);
    if (s.hit && s.pos > 0.9) g.dot(4.6, 2.9, 1.7, 0.9, '#FFF0C2', 0.5);
    // 滑塊與上模
    g.box(4.25, 2.45, ram - 0.42, 0.7, 0.8, 0.42, C.dark);
    g.box(3.6, 2.1, ram, 2, 1.5, 0.75, C.yellow);
    g.line([[3.6, 3.61, ram + 0.38], [5.6, 3.61, ram + 0.38]], C.ink, 0.1);
    g.box(3, 0.9, 4.1, 3.2, 2.9, 0.8, frame);
    g.text('y', 4.6, 3.81, 4.28, tr('沖床'), 0.5, '#FFFFFF');
    // 下死點極限開關
    g.box(3.05, 3.8, 1.3, 0.3, 0.16, 0.3, C.ink);
    g.lamp(3.2, 3.98, 1.45, 0.09, C.green, bottom);
    // 成品箱與計數
    bin(g, 7.1, 2.3, 1.5, 1.2, 0.7, C.teal, () => {
      for (let i = 0; i < Math.min(s.count, 6); i++) g.box(7.25 + (i % 3) * 0.4, 2.5 + Math.floor(i / 3) * 0.45, 0.08 + 0.02 * i, 0.34, 0.34, 0.06, C.yellow);
    });
    panel(g, 7, 1.5, 1.7, 1.9, 0.8, [[tr('已沖 {0} 件', s.count), '#FFC94D']], 0.3);
    g.box(7.85, 1.3, 0, 0.2, 0.2, 1.7, C.steel);
    // 雙手操作台：兩顆按鈕分開在兩邊，一隻手按不到兩顆
    g.shade(2.6, 4.7, 4, 0.7, 1.1, 0.16);
    g.box(2.6, 4.7, 0, 4, 0.7, 1.1, C.white, lighten(C.steel, 0.5));
    button(g, 3.15, 5.4, 0.72, C.green, l, 0.26);
    button(g, 6.05, 5.4, 0.72, C.green, r, 0.26);
    person(g, 4.6, 6, 0, C.blue);
    g.tag(4.6, 3.6, ram + 0.5, -70, -40, 'press_down', out);
    g.tag(3.2, 3.98, 1.45, -84, 4, 'bottom_ls', bottom, 'info');
    g.tag(3.15, 5.6, 0.72, -60, 36, 'pb_left', l);
    g.tag(6.05, 5.6, 0.72, 56, 44, 'pb_right', r);
    return g;
  },
});
