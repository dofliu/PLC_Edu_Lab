/**
 * 除錯練習（D-xx）的機台。起始程式能執行，但是藏了一個錯：
 * 機台要讓報修單上的現象看得出來，狀態文字只說現象，不說程式哪裡錯。
 */
import { clamp, mix } from '../engine';
import { C, T, basin, beacon, beltX, button, cabinet, car, crate, fan, gauge, panel, person, pipe, pump, smoke, sound, spark, stage, station } from '../parts';
import { blame, defineRig, rising, toward, wrap } from '../rig';
import { tr } from '../../i18n';

/** 計時的判斷留兩次掃描的寬限 */
const SLACK = 0.25;

/* ---------- D-01 除塵風機 ---------- */

export const dustFan = defineRig({
  ...T.sage,
  aria: tr('木工除塵風機的 2.5D 動畫'),
  smooth: ['a', 'puff', 'dust'],
  /** want：照操作的先後，風機現在該不該轉 */
  init: () => ({ a: 0, w: 0, puff: 0, dust: 0.3, want: false }),
  scan(s, io) {
    if (io.on('stop')) s.want = false;
    else if (io.on('start')) s.want = true;
  },
  reload(s) {
    s.want = false;
  },
  move(s, h, io) {
    const on = io.on('fan');
    s.w = toward(s.w, on ? 13 : 0, h * (on ? 20 : 9));
    s.a += s.w * h;
    s.puff = toward(s.puff, on ? 1 : 0, h * (on ? 1.4 : 0.8));
    s.dust = toward(s.dust, on ? 0 : 1, h * (on ? 0.7 : 0.16));
  },
  status(s, io) {
    const [start, stop, on] = [io.on('start'), io.on('stop'), io.on('fan')];
    if (on && stop) return ['warn', tr('按著 stop，風機卻還在轉')];
    if (on && !s.want) return ['warn', tr('沒有人按 start，風機自己轉起來了')];
    if (on) return ['on', start ? tr('按著 start，風機運轉中') : tr('放開 start 了，風機繼續轉')];
    if (s.want) return ['off', start ? tr('按著 start，風機沒有反應') : tr('放開 start，風機就停了，沒有保持住')];
    return ['off', stop ? tr('按著 stop，風機停止') : tr('風機停著，木屑到處飛')];
  },
  draw(s, io) {
    const g = stage(T.sage, 10, 7, 4.8);
    const on = io.on('fan');
    // 集塵桶與布袋：有風才鼓起來
    g.shade(0.9, 0.9, 5.2, 2.2, 1.4, 0.14);
    g.box(0.9, 0.9, 0, 5.2, 2.2, 0.25, C.dark);
    g.cyl('z', 2.1, 2, 0.25, 0.85, 1.05, C.steel, { n: 12 });
    g.cyl('z', 2.1, 2, 1.3, 0.92, 0.18, C.ink, { n: 12 });
    g.cyl('z', 2.1, 2, 1.48, 0.52 + s.puff * 0.32, 1.2 + s.puff * 1.3, C.cream, { n: 12 });
    pipe(g, [[2.8, 2, 1.1], [4.4, 2, 1.1]], on, s.t, C.silver, 0.4, '#D8B98A');
    g.box(4.25, 1.55, 0.25, 1.3, 0.8, 0.35, C.ink);
    fan(g, 'y', 4.9, 2.5, 1.5, 0.98, s.a, C.teal, 5);
    // 圓鋸桌
    g.shade(5.9, 3.3, 3.4, 2, 1.1, 0.14);
    g.box(6.1, 3.5, 0, 3, 1.6, 0.9, C.steel);
    g.box(5.9, 3.3, 0.9, 3.4, 2, 0.2, C.wood);
    g.disc('y', 7.6, 4.2, 1.12, 0.46, C.silver);
    g.box(6.1, 4.24, 1.1, 3, 0.7, 0.16, '#E0B27C');
    g.cyl('z', 7.6, 4.2, 2.35, 0.62, 0.45, C.silver, { n: 10 });
    // 吸塵管：桌面上的罩子一路接到風機正面
    pipe(g, [[7.6, 4.2, 2.8], [7.6, 4.2, 3.6], [4.9, 4.2, 3.6], [4.9, 4.2, 1.5], [4.9, 2.7, 1.5]], on, s.t, C.silver, 0.34, '#D8B98A');
    // 木屑：有風就往上吸，沒風就積在桌上、飄得到處都是
    for (let i = 0; i < 9; i++) {
      const u = wrap(s.t * (on ? 1.3 : 0.22) + i / 9, 1);
      const side = Math.sin(i * 2.4);
      if (s.puff > 0.3) g.dot(7.6 + side * 0.5 * (1 - u), 4.3, 1.3 + u * 1.1, 0.075, '#D8B98A', 0.95);
      if (s.dust > 0.05) g.dot(7.6 + side * (0.5 + u * 1.7), 4.4 + Math.cos(i * 1.7) * 0.8, 1.35 + u * 1.3, 0.1 + u * 0.1, '#C9A06A', s.dust * 0.8 * (1 - u));
    }
    const [p1, p2] = station(g, 2.2, 4.9, [{ on: io.on('start') }, { on: io.on('stop'), c: C.red }]);
    g.tag(4.9, 2.6, 2.3, -14, -92, 'fan', on);
    g.tag(...p1, -66, -14, 'start', io.on('start'));
    g.tag(...p2, 62, 18, 'stop', io.on('stop'));
    return g;
  },
});

/* ---------- D-02 冷卻水泵浦 ---------- */

export const coolingPump = defineRig({
  ...T.sky,
  aria: tr('冷卻水泵浦的 2.5D 動畫'),
  // 常閉接線：平常就是 TRUE
  presets: { stop_nc: true, ol_ok: true },
  smooth: ['a', 'heat'],
  init: () => ({ a: 0, w: 0, heat: 0.45, want: false }),
  scan(s, io) {
    if (!io.on('stop_nc') || !io.on('ol_ok')) s.want = false;
    else if (io.on('start')) s.want = true;
  },
  reload(s) {
    s.want = false;
  },
  move(s, h, io) {
    const on = io.on('pump');
    s.w = toward(s.w, on ? 10 : 0, h * 18);
    s.a += s.w * h;
    s.heat = toward(s.heat, on ? 0.08 : 1, h * (on ? 0.16 : 0.05));
  },
  status(s, io) {
    const [start, stopNc, ok, on] = [io.on('start'), io.on('stop_nc'), io.on('ol_ok'), io.on('pump')];
    if (on && !stopNc) return ['warn', tr('停止按下去了，泵浦卻在轉')];
    if (on && !ok) return ['warn', tr('過載了，泵浦卻還在轉')];
    if (on && !s.want) return ['warn', tr('沒有人按 start，泵浦自己轉起來了')];
    if (on) return ['on', tr('泵浦運轉中，冷卻水在循環')];
    if (!stopNc) return ['off', tr('停止按下去了（或是線斷了），泵浦停止')];
    if (!ok) return ['off', tr('過載，泵浦停止')];
    if (s.want) return ['off', start ? tr('按著 start，泵浦沒有反應') : tr('按過 start 了，泵浦沒有反應')];
    return ['off', tr('泵浦停著，模具慢慢變熱')];
  },
  draw(s, io) {
    const g = stage(T.sky, 11, 7, 4.4);
    const on = io.on('pump');
    // 冷卻水槽
    g.shade(0.6, 0.8, 2.6, 2.4, 1.8, 0.14);
    g.box(0.6, 0.8, 0, 2.6, 2.4, 0.3, C.steel);
    basin(g, 0.6, 0.8, 0.3, 2.6, 2.4, 1.6, 0.72);
    pipe(g, [[3.2, 1.9, 0.75], [4, 1.9, 0.75]], on, s.t);
    pump(g, 3.8, 1.2, s.a, on);
    pipe(g, [[4.15, 1.9, 1.4], [4.15, 1.9, 3.5], [7.4, 1.9, 3.5], [7.4, 1.9, 2.5]], on, s.t, C.blue);
    // 模具：沒有冷卻水就越來越紅
    const hot = mix('#8FA3AD', '#E2532D', s.heat);
    g.shade(6.8, 0.9, 2.8, 2.4, 2.4, 0.15);
    g.box(6.8, 0.9, 0, 2.8, 2.4, 0.35, C.ink);
    g.box(7, 1.1, 0.35, 2.4, 2, 0.95, hot);
    g.box(6.9, 1, 1.3, 2.6, 2.2, 0.12, C.dark);
    g.box(7, 1.1, 1.42, 2.4, 2, 0.95, hot);
    if (s.heat > 0.6) smoke(g, 8.4, 2, 2.4, s.t, 1.2, '#F2F5F4');
    gauge(g, 8.6, 3.1, 1.9, 0.42, s.heat);
    pipe(g, [[7.4, 3.1, 0.8], [7.4, 3.9, 0.8], [2.4, 3.9, 0.8], [2.4, 3.9, 2.3], [2.4, 2.9, 2.3], [2.4, 2.9, 2]], on, s.t, '#C9735C');
    const [p1, p2, p3] = station(g, 4.6, 5.1, [{ on: io.on('start') }, { on: !io.on('stop_nc'), c: C.red }, { on: io.on('ol_ok'), knob: true }]);
    g.tag(5.2, 1.9, 1.7, 12, -72, 'pump', on);
    g.tag(8.6, 3.2, 1.9, 46, 62, tr('{0} °C', Math.round(20 + s.heat * 80)), s.heat > 0.6, 'warn');
    g.tag(...p1, -66, -20, 'start', io.on('start'));
    g.tag(...p2, 74, -4, 'stop_nc', io.on('stop_nc'));
    g.tag(...p3, -44, 46, 'ol_ok', io.on('ol_ok'));
    return g;
  },
});

/* ---------- D-03 吊車 ---------- */

export const hoistCrane = defineRig({
  ...T.yellow,
  aria: tr('吊車升降與接觸器互鎖的 2.5D 動畫'),
  sensors: ['top_ls', 'bottom_ls'],
  smooth: ['q'],
  /** q：吊鉤高度 0–1；trip：斷路器跳脫後還要幾秒才合上 */
  init: () => ({ q: 0.1, trip: 0, trips: 0, over: 0, still: 0 }),
  sense: (s) => ({ top_ls: s.q >= 1, bottom_ls: s.q <= 0 }),
  scan(s, io, dt) {
    const [up, down] = [io.on('k_up'), io.on('k_down')];
    s.trip = Math.max(0, s.trip - dt);
    if (up && down) {
      if (s.trip === 0) s.trips += 1;
      s.trip = 2.5;
      blame(s, tr('兩個接觸器同時吸合，相間短路，斷路器跳脫（第 {0} 次）', s.trips));
    }
    // 換方向時，互鎖會讓兩個接觸器都先放開一次掃描，不算沒有反應
    s.still = !up && !down && (io.on('up_pb') || io.on('down_pb')) ? s.still + dt : 0;
    s.over = (up && io.on('top_ls')) || (down && io.on('bottom_ls')) ? s.over + dt : 0;
  },
  reload(s) {
    s.over = s.still = 0;
  },
  move(s, h, io) {
    // 手動模式：照極限開關說的位置擺
    if (!io.auto && io.on('top_ls')) s.q = 1;
    else if (!io.auto && io.on('bottom_ls')) s.q = 0;
    else if (s.trip === 0) s.q = clamp(s.q + (Number(io.on('k_up')) - Number(io.on('k_down'))) * h * 0.14, 0, 1);
    if (!io.auto && !io.on('top_ls') && !io.on('bottom_ls')) s.q = clamp(s.q, 0.02, 0.98);
  },
  status(s, io) {
    const [upPb, downPb, top, bottom, up, down] = ['up_pb', 'down_pb', 'top_ls', 'bottom_ls', 'k_up', 'k_down'].map(io.on);
    if (up && down) return ['warn', tr('兩個接觸器同時吸合，相間短路')];
    if (up && !upPb) return ['warn', tr('放開上升按鈕了，上升接觸器還吸合著')];
    if (down && !downPb) return ['warn', tr('放開下降按鈕了，下降接觸器還吸合著')];
    if (s.over > SLACK) return ['warn', up ? tr('已經到上極限，上升接觸器還吸合著') : tr('已經到下極限，下降接觸器還吸合著')];
    if (up) return ['on', downPb ? tr('上升中，這時候按下降沒有作用') : tr('吊鉤上升中')];
    if (down) return ['on', upPb ? tr('下降中，這時候按上升沒有作用') : tr('吊鉤下降中')];
    if (upPb && downPb) return ['off', tr('兩顆都按著，吊鉤不動')];
    if (upPb && top) return ['off', tr('吊鉤到頂了，不能再上升')];
    if (downPb && bottom) return ['off', tr('吊鉤到底了，不能再下降')];
    if (s.still > SLACK) return ['off', upPb ? tr('按著上升，吊鉤沒有反應') : tr('按著下降，吊鉤沒有反應')];
    return ['off', tr('吊鉤停著')];
  },
  draw(s, io) {
    const g = stage(T.yellow, 11, 7.2, 5.8);
    const [up, down] = [io.on('k_up'), io.on('k_down')];
    const short = s.trip > 0;
    // 門型架
    const [Y, Z] = [1.9, 4.9];
    g.shade(0.9, 1.5, 0.8, 0.9, 5, 0.12);
    g.box(0.9, 1.5, 0, 0.8, 0.9, 0.3, C.ink);
    g.box(1.1, 1.7, 0.3, 0.4, 0.45, Z - 0.3, C.orange);
    // 上極限裝在樑下，下極限裝在地上
    const hook = 1.75 + s.q * 2.35;
    g.shade(4.9, 1.2, 1.5, 1.5, 0.6 + (1 - s.q), 0.2);
    g.line([[5.5, Y, Z], [5.5, Y, hook + 0.2]], C.ink, 0.06);
    g.line([[5.8, Y, Z], [5.8, Y, hook + 0.2]], C.ink, 0.06);
    crate(g, 5.65, Y, hook - 1.75, 1.35);
    g.line([[5.05, Y - 0.6, hook - 0.4], [5.65, Y, hook], [6.25, Y + 0.6, hook - 0.4]], C.ink, 0.07);
    g.box(5.45, Y - 0.15, hook, 0.4, 0.3, 0.3, C.red);
    g.box(6.9, Y - 0.1, 0, 0.2, 0.2, 0.35, C.ink);
    g.lamp(7, Y + 0.12, 0.45, 0.13, C.green, io.on('bottom_ls'));
    g.box(0.8, Y - 0.35, Z, 8.9, 0.7, 0.45, C.orange);
    g.box(4.9, Y - 0.55, Z + 0.1, 1.5, 1.1, 0.5, C.teal);
    g.cyl('y', 5.65, Y + 0.55, Z + 0.35, 0.3, 0.12, C.ink, { n: 8 });
    g.lamp(6.75, Y + 0.36, Z + 0.2, 0.13, C.green, io.on('top_ls'));
    g.box(8.9, 1.5, 0, 0.8, 0.9, 0.3, C.ink);
    g.box(9.1, 1.7, 0.3, 0.4, 0.45, Z - 0.3, C.orange);
    // 電控箱：兩個接觸器並排，上面是斷路器
    const [c1, c2] = cabinet(g, 1.5, 4.1, [{ label: 'UP', on: up }, { label: 'DN', on: down, c: C.blue }], 2.5);
    g.box(2.45, 5.32, 2.25, 0.5, 0.16, 0.42, C.ink);
    g.box(2.58, 5.48, short ? 2.27 : 2.46, 0.24, 0.12, 0.18, short ? C.red : C.green);
    if (short) {
      spark(g, (c1[0] + c2[0]) / 2, c1[1] + 0.1, c1[2], s.t);
      smoke(g, c1[0] + 0.4, c1[1], c1[2] + 0.6, s.t, 1.6, '#4A5358');
    }
    const [p1, p2] = station(g, 7.4, 4.9, [{ on: io.on('up_pb') }, { on: io.on('down_pb'), c: C.blue }], C.white);
    g.tag(...c1, -52, -14, 'k_up', up);
    g.tag(...c2, 26, 66, 'k_down', down);
    if (short) g.tag(2.7, 5.6, 2.4, 78, -36, tr('斷路器跳脫'), true, 'warn');
    g.tag(...p1, -58, 34, 'up_pb', io.on('up_pb'));
    g.tag(...p2, 58, -24, 'down_pb', io.on('down_pb'));
    g.tag(6.75, Y + 0.36, Z + 0.2, 66, -26, 'top_ls', io.on('top_ls'), 'info');
    g.tag(7, Y + 0.12, 0.45, 56, 8, 'bottom_ls', io.on('bottom_ls'), 'info');
    return g;
  },
});

/* ---------- D-04 投幣器 ---------- */

const PRICE = 60;
const COIN = { coin_10: { value: 10, c: '#C9D2D6', r: 0.2 }, coin_50: { value: 50, c: '#E8B53A', r: 0.27 } } as const;
type Coin = keyof typeof COIN;

export const coinBox = defineRig({
  ...T.dusk,
  aria: tr('自助吸塵機投幣器的 2.5D 動畫'),
  smooth: ['q'],
  init: () => ({ paid: 0, id: 0, falling: [] as { id: number; kind: Coin; q: number }[], pile: [] as Coin[], e: {} as Record<string, boolean> }),
  scan(s, io) {
    for (const kind of Object.keys(COIN) as Coin[]) {
      if (!rising(s.e, kind, io.on(kind))) continue;
      s.paid += COIN[kind].value;
      s.falling.push({ id: s.id++, kind, q: 0 });
    }
    if (io.on('refund')) {
      s.paid = 0;
      s.pile = [];
    }
  },
  reload(s) {
    s.paid = 0;
  },
  move(s, h) {
    s.falling.forEach((c) => (c.q += h * 2.2));
    s.pile.push(...s.falling.filter((c) => c.q >= 1).map((c) => c.kind));
    s.pile = s.pile.slice(-15);
    s.falling = s.falling.filter((c) => c.q < 1);
  },
  status(s, io) {
    const [now, lamp] = [io.num('balance'), io.on('ready_lamp')];
    if (now > s.paid) return ['warn', tr('總共投了 {0} 元，餘額卻是 {1} 元', s.paid, now)];
    if (now < s.paid) return ['off', tr('總共投了 {0} 元，餘額是 {1} 元，沒有跟上', s.paid, now)];
    if (lamp && now < PRICE) return ['warn', tr('還沒滿 60 元，指示燈就亮了')];
    if (!lamp && now >= PRICE) return ['off', tr('滿 60 元了，指示燈還沒亮')];
    if (io.on('refund')) return ['off', tr('已經退幣，餘額歸零')];
    if (now >= PRICE) return ['on', tr('餘額 {0} 元，可以開始吸塵', now)];
    return now > 0 ? ['on', tr('餘額 {0} 元，滿 60 元可以使用', now)] : ['off', tr('請投幣')];
  },
  draw(s, io) {
    const g = stage(T.dusk, 10, 7.2, 4.6);
    const [now, lamp] = [io.num('balance'), io.on('ready_lamp')];
    g.shade(6, 1, 2, 1.2, 1, 0.16);
    car(g, 7.6, 1.6, 'x', C.orange);
    // 機身
    const [X, Y, W] = [2.4, 3.1, 2.7];
    g.shade(X, 1.4, W, Y - 1.4, 3.9, 0.18);
    g.box(X, 1.4, 0, W, Y - 1.4, 3.9, C.blue);
    beacon(g, X + W / 2, 2.2, 3.9, C.green, lamp, 0.32);
    panel(g, X + 0.35, Y + 0.17, 2.75, 1.5, 0.85, [[`$${now}`, now > s.paid ? '#FF7A5C' : '#7CE38B']], 0.5);
    g.box(X + 2.05, Y, 2.85, 0.42, 0.1, 0.62, C.silver);
    g.box(X + 2.21, Y + 0.1, 2.95, 0.1, 0.02, 0.42, C.ink);
    button(g, X + 2.26, Y, 2.4, C.yellow, io.on('refund'), 0.16);
    // 錢箱：看得到真正投了幾枚
    g.poly([[X + 0.3, Y + 0.01, 0.45], [X + W - 0.3, Y + 0.01, 0.45], [X + W - 0.3, Y + 0.01, 1.95], [X + 0.3, Y + 0.01, 1.95]], '#1D3557');
    s.pile.forEach((kind, i) => {
      const [cx, cz] = [X + 0.62 + (i % 5) * 0.37, 0.72 + Math.floor(i / 5) * 0.42];
      g.disc('y', cx, Y + 0.03, cz, COIN[kind].r * 0.8, COIN[kind].c);
      g.disc('y', cx, Y + 0.04, cz, COIN[kind].r * 0.52, mix(COIN[kind].c, '#5A4A20', 0.25));
    });
    g.glass(X + 0.3, Y - 0.02, 0.45, W - 0.6, 0.06, 1.5, '#BFE3F2', 0.16);
    // 吸塵機
    g.shade(6.3, 3.6, 1.5, 1.5, 1.2, 0.16);
    g.line([[X + W, 2.6, 1], [5.9, 3.4, 0.9], [6.6, 4, 1.5]], C.ink, 0.2);
    g.cyl('z', 7, 4.3, 0.1, 0.72, 1.05, C.silver, { n: 12 });
    g.cyl('z', 7, 4.3, 1.15, 0.76, 0.35, lamp ? C.green : C.red, { n: 12 });
    g.line([[7.6, 4.5, 0.8], [8.6, 5, 0.7], [8.8, 3.4, 0.25], [8.4, 2.6, 0.9]], C.ink, 0.16);
    // 正在投進去的硬幣
    s.falling.forEach((c) => {
      const { r, c: paint } = COIN[c.kind];
      const u = clamp(c.q, 0, 1);
      g.cyl('x', X + 2.24, Y + 1.5 - u * 1.4, 3.75 - u * 0.62, r, 0.07, paint, { n: 10 });
    });
    const slot = [X + 2.3, Y + 0.15, 3.15] as const;
    g.tag(X + 1.1, Y + 0.2, 3.5, -96, -30, `balance ${now}`, now > 0, now > s.paid ? 'warn' : 'info');
    g.tag(X + W / 2, 2.2, 4.4, 40, -26, 'ready_lamp', lamp);
    g.tag(...slot, 74, 26, 'coin_10', io.on('coin_10'));
    g.tag(...slot, 90, 56, 'coin_50', io.on('coin_50'));
    g.tag(X + 2.26, Y + 0.2, 2.4, 40, 96, 'refund', io.on('refund'));
    return g;
  },
});

/* ---------- D-05 啟動前的警鈴 ---------- */

const WARN = 3;

export const warnConveyor = defineRig({
  ...T.coral,
  aria: tr('輸送帶啟動前先響警鈴的 2.5D 動畫'),
  smooth: ['a', 'away'],
  /** since：按下 start 之後過了幾秒；away：旁邊的人走開了多遠 0–1 */
  init: () => ({ a: 0, w: 0, want: false, since: 0, away: 0 }),
  scan(s, io, dt) {
    if (io.on('stop')) s.want = false;
    else if (io.on('start') && !s.want) [s.want, s.since] = [true, -dt];
    if (s.want) s.since += dt;
  },
  reload(s) {
    s.want = false;
  },
  move(s, h, io) {
    s.w = toward(s.w, io.on('conveyor') ? 1.6 : 0, h * 3);
    s.a += s.w * h;
    s.away = toward(s.away, io.on('horn') || io.on('conveyor') ? 1 : 0, h * 0.55);
  },
  status(s, io) {
    const [horn, belt] = [io.on('horn'), io.on('conveyor')];
    if (!s.want) {
      if (belt || horn) return ['warn', io.on('stop') ? tr('按著 stop，設備卻還在動作') : tr('沒有人按 start，設備自己動起來了')];
      return ['off', tr('全線停止，按 start 啟動')];
    }
    if (belt && horn) return ['warn', tr('輸送帶已經在轉，警鈴還在響')];
    if (belt) return s.since < WARN - SLACK ? ['warn', tr('警鈴還沒響滿 3 秒，輸送帶就轉了')] : ['on', tr('輸送帶運轉中')];
    if (s.since > WARN + SLACK) return horn ? ['warn', tr('警鈴響超過 3 秒了，輸送帶還沒轉')] : ['off', tr('按過 start 超過 3 秒了，輸送帶還沒轉')];
    return horn ? ['on', tr('警鈴響，提醒旁邊的人離開')] : ['off', tr('按過 start 了，警鈴還沒響')];
  },
  draw(s, io) {
    const g = stage(T.coral, 12, 7.4, 3.8);
    const [horn, belt] = [io.on('horn'), io.on('conveyor')];
    // 警鈴柱在後面
    g.box(2.1, 0.7, 0, 0.3, 0.3, 2.5, C.steel);
    g.box(1.7, 0.5, 2.5, 1.1, 0.6, 0.95, C.red);
    g.cyl('y', 2.25, 1.1, 2.97, 0.38, 0.3, C.cream, { n: 10, cap: C.ink });
    if (horn) sound(g, 'y', 2.25, 1.45, 2.97, 0.55, s.t, C.yellow);
    const secs = s.want && !belt ? s.since : 0;
    panel(g, 4.2, 1, 1.9, 2.1, 0.9, [[`${secs.toFixed(1)} s`, secs > WARN + SLACK ? '#FF7A5C' : horn ? '#FFC94D' : '#8FA0A8']], 0.5);
    g.box(5.1, 0.75, 0, 0.3, 0.2, 1.9, C.steel);
    g.shade(1, 2.3, 9.6, 1.8, 1.3, 0.14);
    beltX(g, 1, 2.3, 9.6, 1.8, 1.3, s.a, belt ? C.teal : '#5B7C87');
    [0, 1, 2, 3]
      .map((k) => wrap(s.a + k * 2.5, 10))
      .sort((a, b) => a - b)
      .forEach((q) => q > 0.45 && q < 9.2 && crate(g, 1 + q, 3.2, 1.3, 0.95));
    g.box(10.2, 2.1, 0, 0.9, 2.2, 1.6, C.dark);
    g.lamp(10.65, 4.32, 1.2, 0.14, C.green, belt);
    // 旁邊的人：聽到警鈴才走開
    person(g, 6 + s.away * 3.4, 4.9 + s.away * 1.5, 0, C.blue);
    const [p1, p2] = station(g, 2, 5.2, [{ on: io.on('start') }, { on: io.on('stop'), c: C.red }]);
    g.tag(2.25, 1, 3.45, 40, -26, 'horn', horn);
    g.tag(8, 3.2, 1.9, 96, -44, 'conveyor', belt);
    g.tag(...p1, -62, -16, 'start', io.on('start'));
    g.tag(...p2, 62, 20, 'stop', io.on('stop'));
    return g;
  },
});
