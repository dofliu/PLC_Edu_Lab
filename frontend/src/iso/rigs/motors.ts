/** 馬達類題目：雙按鈕、延時風扇、正逆轉、急停安全門、星三角、收捲、分度台、運轉時數 */
import { TAU, clamp, lighten, mix, type Iso, type Vec3 } from '../engine';
import { C, T, bar, beacon, button, cabinet, crate, fan, gauge, motorX, panel, sound, spark, stage, station, wheelX, beltX } from '../parts';
import { blame, defineRig, rising, toward, wrap, type Io } from '../rig';
import { tr } from '../../i18n';

/* ---------- G0-03 兩顆按鈕控制一台馬達 ---------- */

export const twoButtons = defineRig({
  ...T.teal,
  aria: tr('現場與遠端按鈕共同控制馬達的 2.5D 動畫'),
  smooth: ['a'],
  init: () => ({ a: 0, w: 0 }),
  move(s, h, io) {
    s.w = toward(s.w, io.on('motor') ? 8 : 0, h * (io.on('motor') ? 14 : 7));
    s.a += s.w * h;
  },
  status(_, io) {
    const [a, b, m] = [io.on('btn_a'), io.on('btn_b'), io.on('motor')];
    if (m) return a || b ? ['on', tr('{0}，馬達運轉', a && b ? tr('兩顆按鈕都按著') : a ? tr('btn_a 按著') : tr('btn_b 按著'))] : ['warn', tr('沒有按鈕按下，馬達卻在轉')];
    if (a || b) return ['off', tr('按著 {0}，馬達沒有動：輸出可能被後面的階梯蓋掉', a ? 'btn_a' : 'btn_b')];
    return ['off', tr('馬達停止')];
  },
  draw(s, io) {
    const g = stage(T.teal, 11.4, 7.4, 3);
    const [a, b, m] = [io.on('btn_a'), io.on('btn_b'), io.on('motor')];
    g.line([[8.9, 1.6, 0.03], [8.9, 3.2, 0.03], [6.4, 3.2, 0.03]], b ? C.green : '#8FA29C', 0.12);
    g.line([[2, 5.6, 0.03], [2, 3.2, 0.03], [4, 3.2, 0.03]], a ? C.green : '#8FA29C', 0.12);
    // 遠端控制室
    g.shade(7.4, 0.5, 3.2, 1.6, 3, 0.16);
    g.box(7.4, 0.5, 0, 3.2, 1.6, 2.9, C.white);
    g.poly([[7.7, 2.12, 1.5], [9.1, 2.12, 1.5], [9.1, 2.12, 2.5], [7.7, 2.12, 2.5]], '#7FB2C4');
    g.text('y', 9.9, 2.12, 2.1, tr('遠端'), 0.42, C.ink);
    g.box(9.4, 2.1, 0.8, 0.95, 0.2, 0.9, C.yellow);
    button(g, 9.88, 2.3, 1.25, C.green, b, 0.26);
    g.shade(3, 2, 5.4, 2.4, 2.4, 0.16);
    const [x, y, z] = motorX(g, 2.8, 2, 1.02);
    wheelX(g, x, y, z, 1.15, s.a);
    const [p] = station(g, 1.4, 5.2, [{ on: a, c: C.green }]);
    g.text('z', 3.1, 6.3, 0.01, tr('現場'), 0.5, '#5C6B73');
    g.tag(...p, -62, 30, 'btn_a', a);
    g.tag(9.88, 2.5, 1.25, 40, 56, 'btn_b', b);
    g.tag(5.2, 2.6, 3.1, -70, -52, 'motor', m);
    return g;
  },
});

/* ---------- G0-05 延時啟動風扇 ---------- */

export const delayFan = defineRig({
  ...T.sky,
  aria: tr('延時啟動風扇的 2.5D 動畫'),
  smooth: ['a', 'on'],
  init: () => ({ a: 0, w: 0, on: 0 }),
  scan(s, io, dt) {
    s.on = io.on('sw_start') ? s.on + dt : 0;
  },
  reload(s) {
    s.on = 0;
  },
  move(s, h, io) {
    s.w = toward(s.w, io.on('motor') ? 13 : 0, h * (io.on('motor') ? 12 : 8));
    s.a += s.w * h;
  },
  status(s, io) {
    const m = io.on('motor');
    if (!io.on('sw_start')) return m ? ['warn', tr('開關放開了，風扇卻還在運轉')] : ['off', tr('開關未開，風扇停止')];
    if (m) return s.on < 1.85 ? ['warn', tr('還沒滿 2 秒，風扇就啟動了')] : ['on', tr('延時到，風扇運轉中')];
    return s.on > 2.4 ? ['off', tr('超過 2 秒了，風扇還沒啟動')] : ['on', tr('計時中，滿 2 秒才啟動')];
  },
  draw(s, io) {
    const g = stage(T.sky, 10.6, 6.4, 4);
    const [sw, m] = [io.on('sw_start'), io.on('motor')];
    // 計時看板
    g.shade(0.6, 0.6, 3.6, 0.5, 3.4, 0.14);
    g.box(0.6, 0.6, 0, 3.6, 0.4, 3.5, C.teal);
    panel(g, 0.85, 1.16, 1.9, 3.1, 1.3, [['TON  2 s', '#FFC94D']], 0.62);
    bar(g, 1.05, 1.18, 1.25, 2.7, 0.36, s.on / 2, s.on >= 1.95 ? C.green : '#FFB02E');
    // 風扇
    g.shade(6.2, 1.3, 2.2, 4, 4, 0.16);
    g.box(6.1, 1.9, 0, 1.5, 2.8, 0.3, C.ink);
    g.box(6.6, 3.1, 0.3, 0.45, 0.4, 1.3, C.steel);
    g.cyl('x', 5.8, 3.3, 2.75, 0.55, 1.1, C.steel, { n: 10 });
    fan(g, 'x', 7.2, 3.3, 2.75, 1.95, s.a, C.teal, 5);
    if (s.w > 2) {
      for (let i = 0; i < 6; i++) {
        const y = 2 + (i % 3) * 1.25;
        const z = 1.9 + Math.floor(i / 3) * 1.5;
        g.line([[7.9, y, z], [10.9, y, z]], C.white, 0.08, { da: [14, 12], df: -s.a * 9 - i * 9, so: clamp(s.w / 13, 0, 1) * 0.85 });
      }
    }
    const [p] = station(g, 1.6, 4.6, [{ on: sw, knob: true }]);
    g.tag(...p, -64, 26, 'sw_start', sw);
    g.tag(6.2, 3.3, 3.3, 40, -92, 'motor', m);
    return g;
  },
});

/* ---------- 共用：會前後跑的輸送帶 ---------- */

/** 貨物位置只跟皮帶走過的距離有關，進出兩端的罩子時換成下一件 */
function cargo(g: Iso, travel: number, x0: number, len: number, y: number, z: number, gap = 2.6) {
  const n = Math.round(len / gap);
  Array.from({ length: n }, (_, i) => wrap(travel + i * (len / n), len))
    .sort((a, b) => a - b)
    .forEach((x) => crate(g, x0 + x, y, z, 0.95));
}

/* ---------- B-02 正逆轉 ---------- */

export const fwdRev = defineRig({
  ...T.coral,
  aria: tr('馬達正逆轉輸送帶的 2.5D 動畫'),
  smooth: ['pos', 'w'],
  init: () => ({ pos: 0, w: 0 }),
  // 新程式不記得上一次停止的時間，馬達也從靜止開始
  reload(s) {
    s.w = 0;
  },
  scan(s, io) {
    const [f, r] = [io.on('fwd'), io.on('rev')];
    if ((f && !r && s.w < -0.12) || (r && !f && s.w > 0.12)) blame(s, tr('馬達還沒停穩就換向了'));
  },
  move(s, h, io) {
    const want = Number(io.on('fwd')) - Number(io.on('rev'));
    s.w = toward(s.w, want, h * (want ? 1.8 : 0.62));
    s.pos += s.w * h * 1.9;
  },
  status(s, io) {
    const [f, r] = [io.on('fwd'), io.on('rev')];
    if (f && r) return ['warn', tr('正轉與逆轉同時吸合，主迴路短路')];
    if (io.on('stop') && (f || r)) return ['warn', tr('按下 stop 了，馬達卻還在運轉')];
    if (f) return ['on', tr('正轉中')];
    if (r) return ['on', tr('逆轉中')];
    if (io.on('wait_lamp')) return ['on', tr('停止後等待 2 秒才能換向')];
    return ['off', Math.abs(s.w) > 0.1 ? tr('馬達慣性減速中') : tr('馬達停止')];
  },
  draw(s, io) {
    const g = stage(T.coral, 13, 7.8, 4);
    const [f, r, wait] = [io.on('fwd'), io.on('rev'), io.on('wait_lamp')];
    g.shade(0.5, 0.4, 2.6, 1.2, 3.4, 0.15);
    const [kf, kr] = cabinet(g, 0.5, 0.4, [{ label: 'FWD', on: f }, { label: 'REV', on: r, c: '#2E9BE6' }], 3);
    if (f && r) spark(g, 1.7, 1.9, 2.2, s.t);
    beacon(g, 1.7, 1, 3.3, '#FFB02E', wait, 0.28);
    g.shade(3.6, 2.6, 8.6, 2, 1.6, 0.14);
    beltX(g, 3.6, 2.8, 8.4, 2, 1.4, s.pos, C.teal);
    cargo(g, s.pos, 3.8, 8, 3.8, 1.4);
    [3.2, 11].forEach((x) => {
      g.box(x, 2.6, 0, 1.4, 2.4, 2.9, C.white);
      g.poly([[x + 0.2, 5.01, 1.8], [x + 1.2, 5.01, 1.8], [x + 1.2, 5.01, 2.6], [x + 0.2, 5.01, 2.6]], '#C3CDC9');
    });
    // 方向指示
    const arrow = (dir: 1 | -1, on: boolean) => {
      const x = 7.7 + dir * 0.35;
      g.poly([[x, 6.4, 0.02], [x + dir * 1.3, 6.4, 0.02], [x + dir * 1.3, 6.05, 0.02], [x + dir * 2.1, 6.65, 0.02], [x + dir * 1.3, 7.25, 0.02], [x + dir * 1.3, 6.9, 0.02], [x, 6.9, 0.02]], on ? C.green : '#D9B5A6');
    };
    arrow(1, s.w > 0.05);
    arrow(-1, s.w < -0.05);
    const [pf, pr, ps] = station(g, 1.1, 5.4, [{ on: io.on('fwd_btn') }, { on: io.on('rev_btn'), c: '#2E9BE6' }, { on: io.on('stop'), c: C.red }]);
    g.tag(...pf, -84, -20, 'fwd_btn', io.on('fwd_btn'));
    g.tag(...pr, 50, 52, 'rev_btn', io.on('rev_btn'));
    g.tag(...ps, -60, 46, 'stop', io.on('stop'));
    g.tag(...kf, -92, 6, 'fwd', f);
    g.tag(...kr, 88, -58, 'rev', r);
    g.tag(1.7, 1, 3.7, -84, -20, 'wait_lamp', wait, 'info');
    return g;
  },
});

/* ---------- B-03 急停與安全門 ---------- */

export const safetyCell = defineRig({
  ...T.yellow,
  aria: tr('急停與安全門加工機的 2.5D 動畫'),
  presets: { estop_ok: true, door_closed: true },
  smooth: ['a', 'door'],
  init: () => ({ a: 0, w: 0, door: 1, e: {} as Record<string, boolean> }),
  scan(s, io) {
    if (rising(s.e, 'm', io.on('motor')) && !io.on('start')) blame(s, tr('沒有按 start，主軸自己轉起來了'));
    if (rising(s.e, 's', io.on('safety_ok')) && !io.on('reset')) blame(s, tr('沒有按 reset，安全迴路自己恢復了'));
  },
  move(s, h, io) {
    s.door = toward(s.door, io.on('door_closed') ? 1 : 0, h * 3);
    s.w = toward(s.w, io.on('motor') ? 11 : 0, h * (io.on('motor') ? 12 : 22));
    s.a += s.w * h;
  },
  status(_, io) {
    const [estop, door, safe, m] = [io.on('estop_ok'), io.on('door_closed'), io.on('safety_ok'), io.on('motor')];
    if (m && !estop) return ['warn', tr('急停已觸發，主軸卻還在轉')];
    if (m && !door) return ['warn', tr('安全門開著，主軸卻還在轉')];
    if (m && !safe) return ['warn', tr('安全迴路還沒復歸，主軸卻在轉')];
    if (safe && !estop) return ['warn', tr('急停已觸發，安全迴路卻還是正常')];
    if (!estop) return ['off', tr('急停觸發，機台鎖定')];
    if (!safe) return ['off', tr('安全迴路未建立，按 reset 復歸')];
    if (!door) return ['off', tr('安全門開著，主軸不能啟動')];
    return m ? ['on', tr('主軸運轉中')] : ['off', tr('安全迴路正常，按 start 啟動')];
  },
  draw(s, io) {
    const g = stage(T.yellow, 11, 7.8, 5);
    const [estop, door, safe, m, lamp] = ['estop_ok', 'door_closed', 'safety_ok', 'motor', 'estop_lamp'].map(io.on);
    g.shade(1.6, 0.6, 6.4, 4.2, 4, 0.14);
    // 加工機
    g.box(2, 0.9, 0, 5.6, 0.5, 4, '#6F828C');
    g.box(2, 0.9, 0, 5.6, 3.6, 0.9, C.teal);
    g.box(3.6, 1.8, 0.9, 2.6, 1.8, 0.3, C.silver);
    g.box(4.3, 2.2, 1.2, 1.2, 1, 0.5, C.wood);
    g.box(4.2, 1.4, 2.7, 1.4, 1.2, 1.2, C.white);
    g.cyl('z', 4.9, 2.6, 2.2, 0.3, 0.6, C.steel, { n: 8 });
    g.line([[4.9, 2.6, 2.2], [4.9, 2.6, 1.72]], '#E9EEF0', 0.16);
    const c = Math.cos(s.a) * 0.34;
    const q = Math.sin(s.a) * 0.34;
    g.line([[4.9 - c, 2.6 - q, 1.95], [4.9 + c, 2.6 + q, 1.95]], C.yellow, 0.12);
    if (m) for (let i = 0; i < 4; i++) g.line([[4.9, 2.7, 1.7], [4.9 + Math.cos(s.a * 0.7 + i * 1.6) * 0.8, 2.7 + Math.sin(s.a * 0.7 + i * 1.6) * 0.8, 1.35]], '#FFD45C', 0.05);
    // 圍欄與滑門
    const post = (x: number, y: number) => g.box(x, y, 0, 0.16, 0.16, 3.3, C.ink);
    [[7.8, 0.8], [7.8, 4.7]].forEach(([x, y]) => post(x, y));
    g.poly([[7.9, 0.9, 0.9], [7.9, 4.8, 0.9], [7.9, 4.8, 3.2], [7.9, 0.9, 3.2]], '#BFE3EE', 0.22);
    post(1.6, 4.7);
    const slide = (1 - s.door) * 2.9;
    const pane = (x0: number, x1: number, tint: string, o: number) => {
      g.poly([[x0, 4.82, 0.1], [x1, 4.82, 0.1], [x1, 4.82, 3.1], [x0, 4.82, 3.1]], tint, o);
      g.outline([[x0, 4.84, 0.1], [x1, 4.84, 0.1], [x1, 4.84, 3.1], [x0, 4.84, 3.1]], C.ink, 2.6);
    };
    pane(1.75, 4.7, '#BFE3EE', 0.22);
    pane(4.75 - slide, 7.75 - slide, door ? '#A8E8C8' : '#F3A08E', 0.3);
    g.box(7.3 - slide, 4.84, 1.4, 0.14, 0.14, 0.7, C.ink);
    beacon(g, 7.88, 0.9, 3.3, C.red, lamp, 0.34);
    // 操作台與急停
    const [pr, ps, po] = station(g, 9.2, 5, [{ on: io.on('reset'), c: '#2E9BE6' }, { on: io.on('start') }, { on: io.on('stop'), c: '#9B2C1D' }], C.white);
    g.box(8.95, 3, 0, 1.1, 1, 1.5, C.yellow);
    g.cyl('z', 9.5, 3.5, 1.5, 0.2, estop ? 0.25 : 0.1, C.ink, { n: 6 });
    g.cyl('z', 9.5, 3.5, estop ? 1.75 : 1.6, 0.42, 0.2, C.red, { n: 10 });
    g.lamp(2.4, 1.5, 3.6, 0.17, C.green, safe);
    g.tag(9.5, 3.5, 1.9, 34, -58, 'estop_ok', estop);
    g.tag(5.6 - slide, 4.84, 1, -40, 56, 'door_closed', door);
    g.tag(2.4, 1.5, 3.6, -92, -20, 'safety_ok', safe);
    g.tag(4.9, 2.2, 3.6, -34, -78, 'motor', m);
    g.tag(7.88, 0.9, 3.8, 62, -40, 'estop_lamp', lamp, 'warn');
    g.tag(...pr, -58, 34, 'reset', io.on('reset'));
    g.tag(...ps, 48, -34, 'start', io.on('start'));
    g.tag(...po, 6, 50, 'stop', io.on('stop'));
    return g;
  },
});

/* ---------- B-04 星三角 ---------- */

export const starDelta = defineRig({
  ...T.teal,
  aria: tr('星三角降壓啟動的 2.5D 動畫'),
  smooth: ['a', 'w', 'amp'],
  init: () => ({ a: 0, w: 0, amp: 0, star: 0, off: 99, e: {} as Record<string, boolean> }),
  scan(s, io, dt) {
    const [m, y, d] = [io.on('km_main'), io.on('km_star'), io.on('km_delta')];
    s.star = y ? s.star + dt : 0;
    // 兩個同時吸合是短路，由 status 直接指出，不在這裡用較輕的說法蓋過去
    if (rising(s.e, 'd', d) && !y) {
      if (s.w < 0.55) blame(s, tr('轉速還沒上來就切三角形，啟動電流過大'));
      else if (s.off < 0.25) blame(s, tr('星形剛斷開就接三角形，沒有留切換空檔'));
    }
    s.off = y ? 0 : s.off + dt;
    if (m && (y || d) && (io.on('stop') || io.on('overload'))) blame(s, tr('應該立即斷開，接觸器卻還吸合著'));
  },
  reload(s) {
    s.star = 0;
  },
  move(s, h, io) {
    const power = io.on('km_main') && (io.on('km_star') || io.on('km_delta'));
    const top = io.on('km_delta') ? 1 : 0.8;
    s.w = toward(s.w, power ? top : 0, h * (power ? 0.24 : 0.3));
    s.a += s.w * h * 13;
    s.amp += ((power ? (io.on('km_delta') ? 0.3 + (1 - s.w) * 1.4 : 0.16 + (0.8 - s.w) * 0.5) : 0) - s.amp) * Math.min(1, h * 8);
  },
  status(s, io) {
    const [m, y, d] = [io.on('km_main'), io.on('km_star'), io.on('km_delta')];
    if (y && d) return ['warn', tr('星形與三角形同時吸合，電源短路')];
    if (d && !m) return ['warn', tr('主接觸器沒吸合，三角形卻先吸合了')];
    if (m && d) return ['on', tr('三角形全壓運轉中')];
    if (y && !m) return ['off', tr('星形吸合了，主接觸器還沒吸合')];
    if (m && y) return s.star > 5.6 ? ['off', tr('星形運轉超過 5 秒，還沒切換')] : ['on', tr('星形降壓啟動中')];
    if (m) return ['on', tr('切換空檔，等待三角形吸合')];
    if (io.on('overload')) return ['off', tr('過載跳脫，三個接觸器斷開')];
    return ['off', s.w > 0.05 ? tr('馬達慣性減速中') : tr('馬達停止')];
  },
  draw(s, io) {
    const g = stage(T.teal, 13, 7.6, 4.6);
    const [m, y, d, run] = ['km_main', 'km_star', 'km_delta', 'running'].map(io.on);
    g.shade(0.5, 0.4, 3.4, 1.2, 3.8, 0.16);
    const [km, ky, kd] = cabinet(g, 0.5, 0.4, [{ label: 'KM', on: m }, { label: 'Y', on: y, c: '#FFB02E' }, { label: 'Δ', on: d }], 3.5);
    if (y && d) spark(g, 2.6, 1.9, 2.4, s.t);
    // 繞組接線圖
    g.shade(5.4, 0.5, 4.2, 0.3, 3.6, 0.13);
    g.box(5.4, 0.5, 0, 0.2, 0.25, 1.2, C.steel);
    g.box(9.4, 0.5, 0, 0.2, 0.25, 1.2, C.steel);
    g.box(5.1, 0.45, 1.1, 4.8, 0.3, 2.9, C.ink);
    const Y = 0.78;
    const seg = (pts: [number, number][], on: boolean, c: string) => g.line(pts.map(([u, v]): Vec3 => [u, Y, v]), on ? c : '#4B5A63', 0.13);
    [[0, 0.95], [-0.82, -0.5], [0.82, -0.5]].forEach(([u, v]) => seg([[6.35, 2.5], [6.35 + u, 2.5 + v]], m && y, '#FFB02E'));
    seg([[8.65, 3.45], [7.8, 2], [9.5, 2], [8.65, 3.45]], m && d, '#2BD98F');
    g.text('y', 6.35, Y, 1.3, tr('星形'), 0.42, y ? '#FFC94D' : '#8A979E');
    g.text('y', 8.65, Y, 1.3, tr('三角形'), 0.42, d ? '#2BD98F' : '#8A979E');
    // 馬達與電流表
    g.shade(4.6, 3, 6.4, 2.6, 2.6, 0.16);
    const [x, my, mz] = motorX(g, 4.4, 3, 1.1, '#386F9E');
    wheelX(g, x, my, mz, 1.2, s.a);
    g.box(11, 1.4, 0, 0.8, 0.5, 1.7, C.steel);
    gauge(g, 11.4, 1.9, 2.4, 0.85, s.amp);
    g.text('y', 11.4, 1.92, 1.1, tr('電流'), 0.42, C.white);
    g.lamp(6.9, my, mz + 1.95, 0.16, C.green, run);
    const [p1, p2, p3] = station(g, 1, 5, [{ on: io.on('start') }, { on: io.on('stop'), c: C.red }, { on: io.on('overload'), c: '#FFB02E' }]);
    g.tag(...p1, -78, -22, 'start', io.on('start'));
    g.tag(...p2, 64, 40, 'stop', io.on('stop'));
    g.tag(...p3, -52, 48, 'overload', io.on('overload'), 'warn');
    g.tag(...km, -74, 24, 'km_main', m);
    g.tag(...ky, -14, -92, 'km_star', y);
    g.tag(...kd, 74, -84, 'km_delta', d);
    g.tag(6.9, my, mz + 2.1, -46, 128, 'running', run);
    return g;
  },
});

/* ---------- BM-25 收捲張力 ---------- */

const SUPPLY = (t: number) => 560 + 130 * Math.sin(t * 0.35);

export const winder = defineRig({
  ...T.coral,
  aria: tr('線材收捲機的 2.5D 動畫'),
  sensors: ['tension'],
  smooth: ['a', 'b', 'ten'],
  init: () => ({ a: 0, b: 0, ten: 0, cut: false, low: 0 }),
  sense: (s) => ({ tension: Math.round(s.ten) }),
  scan(s, io, dt) {
    const low = io.on('run') && io.num('tension') < 50;
    s.low = low ? s.low + dt : 0;
    if (io.on('motor') && s.ten > 950) s.cut = true;
    // 停機並復歸後，操作員重新接線
    if (s.cut && !io.on('run') && io.on('reset')) s.cut = false;
  },
  reload(s) {
    s.low = 0;
    s.cut = false;
  },
  move(s, h, io) {
    const v = io.on('motor') ? io.num('speed') : 0;
    s.a += (v / 1000) * h * 9;
    if (!s.cut) s.b += (v / 1000) * h * 7;
    if (io.auto) {
      const want = v > 0 && !s.cut ? clamp(500 + 1.2 * (v - SUPPLY(s.t)), 60, 1200) : 0;
      s.ten += (want - s.ten) * Math.min(1, h / 0.25);
    } else s.ten = io.num('tension');
  },
  status(s, io) {
    const [m, speed] = [io.on('motor'), io.num('speed')];
    if (io.on('break_alarm')) return m ? ['warn', tr('斷線警報中，馬達卻還在轉')] : ['off', tr('斷線警報，關掉 run 再按 reset')];
    if (!io.on('run')) return m ? ['warn', tr('run 已關，收捲馬達卻還在轉')] : ['off', tr('收捲機停止')];
    if (s.low > 1.3) return ['warn', tr('線已經斷了超過 1 秒，馬達還在轉')];
    if (!m) return ['off', tr('run 已開，收捲馬達還沒動')];
    if (speed < 100 || speed > 1000) return ['warn', tr('速度命令超出 100 到 1000 的範圍')];
    if (io.num('tension') > 550) return ['on', tr('張力偏高，正在減速')];
    return io.num('tension') < 450 ? ['on', tr('張力偏低，正在加速')] : ['on', tr('張力在範圍內，速度不變')];
  },
  draw(s, io) {
    const g = stage(T.coral, 13, 6.8, 3.6);
    const [m, alarm] = [io.on('motor'), io.on('break_alarm')];
    const ten = s.ten;
    const broken = s.cut || (io.on('run') && ten < 50 && s.low > 0.4) || alarm;
    const reel = (x: number, r: number, a: number, c: string) => {
      g.box(x - 0.9, 1.7, 0, 1.8, 0.4, 0.3, C.ink);
      g.poly([[x - 0.7, 2, 0.3], [x + 0.7, 2, 0.3], [x + 0.2, 2, 2.4], [x - 0.2, 2, 2.4]], C.steel);
      g.cyl('y', x, 2.1, 2.3, 1.75, 0.16, c, { n: 14 });
      g.cyl('y', x, 2.26, 2.3, r, 1.3, C.orange, { n: 16, fin: true });
      g.cyl('y', x, 3.5, 2.3, 1.75, 0.16, c, { n: 14, cap: lighten(c, 0.1) });
      for (let i = 0; i < 3; i++) {
        const t = -a + (i * TAU) / 3;
        g.line([[x, 3.68, 2.3], [x + Math.cos(t) * 1.5, 3.68, 2.3 + Math.sin(t) * 1.5]], lighten(c, 0.5), 0.2);
      }
      g.dot(x, 3.7, 2.3, 0.26, C.ink);
    };
    g.shade(0.8, 1.6, 3, 2.2, 4, 0.14);
    g.shade(9, 1.6, 3, 2.2, 4, 0.14);
    reel(2.4, 1.35, s.b, '#7C8C95');
    reel(10.4, 1.1, s.a, C.teal);
    g.cyl('y', 10.4, 0.7, 2.3, 0.75, 1.3, C.steel, { n: 10, fin: true });
    // 張力擺臂與線
    const dz = clamp(ten / 1000, 0, 1) * 1.5;
    const y = 2.9;
    const roll = (x: number, z: number, c: string) => g.cyl('y', x, 2.3, z, 0.34, 1.1, c, { n: 8 });
    g.box(5, 2.1, 0, 0.3, 0.2, 3.3, C.steel);
    g.box(7.6, 2.1, 0, 0.3, 0.2, 3.3, C.steel);
    const wire = (pts: Vec3[]) => g.line(pts, '#5A2415', 0.09);
    const low: Vec3 = [6.45, y, 1.1 + dz];
    if (broken) {
      wire([[2.4, y, 3.65], [5.15, y, 3.4], [5.5, y, 2.4], [5.35, y, 1.5]]);
      wire([[10.4, y, 3.4], [7.75, y, 3.4], [7.6, y, 2.6]]);
    } else wire([[2.4, y, 3.65], [5.15, y, 3.45], low, [7.75, y, 3.45], [10.4, y, 3.4]]);
    roll(5.15, 3.2, C.white);
    roll(6.45, 1.1 + dz, C.yellow);
    roll(7.75, 3.2, C.white);
    panel(g, 4.6, 5.2, 0.5, 3.9, 1.5, [[tr('張力 {0} N', Math.round(ten)), ten > 550 || ten < 450 ? '#FFC94D' : '#2BD98F'], [tr('速度 {0} ‰', io.num('speed'))]], 0.5);
    beacon(g, 12.2, 1, 0, C.red, alarm, 0.32);
    g.tag(6.45, 3.4, 1.1 + dz, 24, -112, 'tension', !broken && ten > 0, 'info');
    g.tag(10.4, 1, 3, 56, -56, 'motor', m);
    g.tag(12.2, 1, 0.5, 22, 60, 'break_alarm', alarm, 'warn');
    return g;
  },
});

/* ---------- BM-28 分度台 ---------- */

export const indexTable = defineRig({
  ...T.sky,
  aria: tr('八工位旋轉分度台的 2.5D 動畫'),
  sensors: ['index_sw', 'clamped'],
  smooth: ['pos', 'cl', 'dz', 'a'],
  init: () => ({ pos: 0, cl: 0, dz: 0, a: 0, base: 0, rest: 9, holes: Array.from({ length: 8 }, () => false), e: {} as Record<string, boolean> }),
  sense: (s) => ({ index_sw: Math.abs(s.pos - Math.round(s.pos)) < 0.09, clamped: s.cl > 0.92 }),
  reload(s) {
    s.base = Math.round(s.pos);
  },
  move(s, h, io) {
    const [m, c, d] = [io.on('motor'), io.on('clamp'), io.on('drill')];
    if (io.auto) {
      if (m && s.cl < 0.6) s.pos += h * 0.85;
      else if (Math.abs(s.pos - Math.round(s.pos)) < 0.2) s.pos = toward(s.pos, Math.round(s.pos), h * 0.8);
      s.cl = toward(s.cl, c ? 1 : 0, h / 0.35);
    } else {
      const at = io.on('index_sw');
      if (at !== Boolean(s.e.at)) s.pos = at ? Math.ceil(s.pos - 0.01) : Math.floor(s.pos + 0.01) + 0.5;
      s.e.at = at;
      s.cl = io.on('clamped') ? 1 : c ? 0.6 : 0;
    }
    s.dz = toward(s.dz, d ? 1 : 0, h * 2.6);
    s.a += d ? h * 16 : 0;
    s.rest = m ? 0 : s.rest + h;
    const slot = wrap(-Math.round(s.pos), 8);
    if (s.dz > 0.9) s.holes[slot] = true;
    s.holes[wrap(slot + 3, 8)] = false;
  },
  status(s, io) {
    const [m, c, d] = [io.on('motor'), io.on('clamp'), io.on('drill')];
    if (m && c) return ['warn', tr('夾緊閥動作中，分度台卻在轉')];
    if (d && !io.on('clamped')) return ['warn', tr('還沒夾緊就下鑽了')];
    if (d && m) return ['warn', tr('分度台還在轉就下鑽了')];
    if (io.on('fault')) return ['warn', tr('動作逾時故障，按 reset 解除')];
    if (io.auto && !m && !c && io.on('index_sw') && io.num('station') !== wrap(Math.round(s.pos) - s.base, 8)) return ['off', tr('轉到新工位了，station 沒有跟上')];
    if (d) return ['on', tr('鑽孔中')];
    if (m) return ['on', tr('轉到下一個工位')];
    if (c) return ['on', io.on('clamped') ? tr('夾緊到位') : tr('夾緊中')];
    if (io.on('clamped')) return ['off', tr('鬆開中')];
    return s.rest < 0.3 && io.on('index_sw') ? ['on', tr('到達工位')] : ['off', tr('分度台待機')];
  },
  draw(s, io) {
    const g = stage(T.sky, 10.6, 8.4, 4.2);
    const [m, c, d, fault] = ['motor', 'clamp', 'drill', 'fault'].map(io.on);
    const [X, Y, R] = [4.8, 4.4, 3.1];
    g.shade(X - R, Y - R, R * 2, R * 2, 1.2, 0.14);
    // 鑽床立柱在後方
    g.box(X - 0.7, 0.2, 0, 1.4, 0.8, 4.6, C.teal);
    g.cyl('z', X, Y, 0, 1.5, 0.8, C.steel, { n: 12 });
    g.cyl('z', X, Y, 0.8, R, 0.35, C.silver, { n: 20, cap: '#D3DDE2' });
    // 工位：0 號在鑽頭下方（後側）
    const seats = Array.from({ length: 8 }, (_, i) => {
      const a = -Math.PI / 2 + ((i + s.pos) / 8) * TAU;
      return { i, x: X + Math.cos(a) * 2.25, y: Y + Math.sin(a) * 2.25 };
    }).sort((p, q) => p.x + p.y - q.x - q.y);
    g.line([[X, Y, 1.16], [X + Math.cos((s.pos / 8) * TAU) * 1.2, Y + Math.sin((s.pos / 8) * TAU) * 1.2, 1.16]], C.steel, 0.12);
    seats.forEach(({ i, x, y }) => {
      g.cyl('z', x, y, 1.15, 0.58, 0.12, C.steel, { n: 8 });
      g.cyl('z', x, y, 1.27, 0.44, 0.45, s.holes[i] ? '#E9B44C' : '#B9824A', { n: 8 });
      if (s.holes[i]) g.disc('z', x, y, 1.73, 0.17, C.ink);
    });
    g.cyl('z', X, Y, 1.15, 0.7, 0.4, C.ink, { n: 10 });
    g.text('z', X, Y + 0.25, 1.56, String(io.num('station')), 0.8, '#FFFFFF');
    // 夾爪與鑽頭
    const ty = Y - 2.25;
    const grip = 0.95 - s.cl * 0.42;
    [-1, 1].forEach((k) => g.box(X + k * grip - 0.12, ty - 0.2, 1.3, 0.24, 0.4, 0.55, c ? C.green : C.steel));
    const dz = 3 - s.dz * 0.95;
    g.box(X - 0.55, 0.8, dz + 0.5, 1.1, ty - 0.3, 0.95, C.yellow);
    g.cyl('z', X, ty, dz + 0.1, 0.32, 0.45, C.ink, { n: 8 });
    g.cyl('z', X, ty, dz - 0.75, 0.11, 0.85, C.white, { n: 4, fin: true });
    if (d && s.dz > 0.7) for (let i = 0; i < 4; i++) g.line([[X, ty, 1.78], [X + Math.cos(s.a + i * 1.6) * 0.6, ty + Math.sin(s.a + i * 1.6) * 0.6, 2]], '#FFD45C', 0.05);
    g.box(X + R - 0.1, Y - 0.3, 0, 0.5, 0.6, 1, C.ink);
    g.lamp(X + R + 0.15, Y + 0.32, 0.8, 0.12, C.green, io.on('index_sw'));
    beacon(g, 9.6, 1.2, 0, C.red, fault, 0.36);
    g.tag(X + R + 0.15, Y + 0.3, 1, 60, 24, 'index_sw', io.on('index_sw'));
    g.tag(X + grip, ty, 1.6, 104, -36, 'clamped', io.on('clamped'));
    g.tag(X - grip, ty, 1.7, -112, -18, 'clamp', c);
    g.tag(X + 0.3, ty, dz + 1, 62, -52, 'drill', d);
    g.tag(X - 0.8, Y + R - 0.3, 0.9, -66, 40, 'motor', m);
    g.tag(9.6, 1.2, 0.6, 36, 40, 'fault', fault, 'warn');
    return g;
  },
});

/* ---------- BM-30 運轉時數與保養 ---------- */

const dueSoon = (s: { svc: number }, io: Io) => io.num('svc_interval') > 0 && s.svc >= io.num('svc_interval');

export const hourMeter = defineRig({
  ...T.sage,
  aria: tr('設備運轉時數與保養提醒的 2.5D 動畫'),
  presets: { svc_interval: 20 },
  smooth: ['a', 'svc'],
  init: () => ({ a: 0, w: 0, svc: 0, wrench: 0, e: {} as Record<string, boolean> }),
  scan(s, io, dt) {
    if (io.on('running')) s.svc += dt;
    if (rising(s.e, 'ack', io.on('svc_ack'))) {
      s.svc = 0;
      s.wrench = 1.2;
    }
  },
  reload(s) {
    s.svc = 0;
  },
  move(s, h, io) {
    s.w = toward(s.w, io.on('running') ? 9 : 0, h * 9);
    s.a += s.w * h;
    s.wrench = Math.max(0, s.wrench - h);
  },
  status(s, io) {
    const [due, limit] = [io.on('svc_due'), io.num('svc_interval')];
    if (due && !dueSoon({ svc: s.svc + 1.5 }, io)) return ['warn', tr('還沒到保養間隔，就提示保養了')];
    if (!due && dueSoon({ svc: s.svc - 1.5 }, io)) return ['off', tr('已到保養間隔，還沒有提示')];
    if (due) return ['on', tr('保養到期，按 svc_ack 確認保養完成')];
    if (io.on('running')) return ['on', limit > 0 ? tr('設備運轉，累計時間中') : tr('設備運轉，尚未設定保養間隔')];
    return ['off', tr('設備停止，累計時間保留')];
  },
  draw(s, io) {
    const g = stage(T.sage, 11.6, 7, 4.6);
    const [run, due] = [io.on('running'), io.on('svc_due')];
    const left = io.num('svc_left');
    const total = Math.max(1, io.num('svc_interval'));
    g.shade(0.8, 0.6, 5.2, 0.4, 4, 0.14);
    g.box(0.8, 0.6, 0, 5.2, 0.4, 4.2, C.teal);
    panel(g, 1.05, 1.16, 2, 4.7, 2, [[tr('運轉 {0} 小時', io.num('run_h')), '#FFC94D'], [tr('保養剩 {0} 秒', left), due ? '#FF8A75' : '#FFFFFF']], 0.56);
    bar(g, 1.15, 1.18, 1.35, 4.5, 0.36, 1 - left / total, due ? C.red : C.green);
    g.shade(4.6, 2.6, 5.6, 2.6, 2.6, 0.16);
    const [x, y, z] = motorX(g, 4.6, 2.6, 1.08, '#C7743A');
    wheelX(g, x, y, z, 1.2, s.a);
    beacon(g, 10.4, 1.2, 0, '#FFB02E', due, 0.4);
    if (s.wrench > 0) {
      const a = Math.sin(s.wrench * 12) * 0.35 - 0.5;
      g.line([[7.4, 5.1, 2.6], [7.4 + Math.cos(a) * 1.5, 5.1, 2.6 + Math.sin(a) * 1.5]], C.ink, 0.24);
      g.dot(7.4, 5.1, 2.6, 0.34, C.ink);
      g.dot(7.4, 5.1, 2.6, 0.17, C.yellow);
    }
    const [p1, p2] = station(g, 1.6, 4.9, [{ on: run, knob: true }, { on: io.on('svc_ack'), c: '#2E9BE6' }]);
    g.tag(...p1, -78, -6, 'running', run);
    g.tag(...p2, 40, 58, 'svc_ack', io.on('svc_ack'));
    g.tag(10.4, 1.2, 0.8, 26, -66, 'svc_due', due, 'warn');
    return g;
  },
});
