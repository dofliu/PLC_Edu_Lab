/** 泵浦與水路類題目：控制閥、加壓泵、大樓雙泵、集水井、加藥、流量控制 */
import { clamp, lighten, mix, type Vec3 } from '../engine';
import { C, T, basin, beacon, button, gauge, panel, pipe, pump, selector, spray, stage, station, stream, tree, valve, vessel } from '../parts';
import { blame, defineRig, rising, toward, wrap } from '../rig';
import { tr } from '../../i18n';

/* ---------- G0-02 控制閥 ---------- */

export const gateValve = defineRig({
  ...T.deep,
  aria: tr('安全允許條件與控制閥的 2.5D 動畫'),
  smooth: ['flow', 'lvl'],
  init: () => ({ flow: 0, lvl: 0.25 }),
  move(s, h, io) {
    s.flow = toward(s.flow, io.on('valve') ? 1 : 0, h * 3);
    s.lvl = clamp(s.lvl + (s.flow * 0.13 - 0.05) * h, 0.08, 0.8);
  },
  status(_, io) {
    const [req, stop, fault, v] = [io.on('run_req'), io.on('stop_btn'), io.on('fault'), io.on('valve')];
    if (v && fault) return ['warn', tr('有故障，控制閥卻還開著')];
    if (v && stop) return ['warn', tr('按下停止了，控制閥卻還開著')];
    if (v && !req) return ['warn', tr('沒有啟動要求，控制閥卻開了')];
    if (v) return ['on', tr('三個條件都成立，控制閥開啟')];
    if (fault) return ['off', tr('故障中，控制閥關閉')];
    if (stop) return ['off', tr('停止按鈕按著，控制閥關閉')];
    return req ? ['off', tr('條件都成立了，控制閥還沒開')] : ['off', tr('等待啟動要求')];
  },
  draw(s, io) {
    const g = stage(T.deep, 11.4, 6.8, 4.2);
    const [req, stop, fault, v] = [io.on('run_req'), io.on('stop_btn'), io.on('fault'), io.on('valve')];
    g.shade(0.8, 0.6, 3, 3, 4, 0.18);
    [[1.2, 1], [3.2, 1], [1.2, 3], [3.2, 3]].forEach(([x, y]) => g.box(x, y, 0, 0.25, 0.25, 1.3, C.steel));
    vessel(g, 2.3, 2.2, 1.3, 1.5, 3.2, 0.78);
    basin(g, 7.6, 1.2, 0, 3.2, 2.6, 1.5, s.lvl);
    const flowing = s.flow > 0.1;
    pipe(g, [[3.7, 2.4, 2], [6.1, 2.4, 2]], flowing, s.t, C.silver, 0.4);
    pipe(g, [[6.1, 2.4, 2], [9.1, 2.4, 2], [9.1, 2.4, 1.85]], flowing, s.t, C.silver, 0.4);
    if (flowing) stream(g, 9.1, 2.4, 1.7, 1.5 * s.lvl, s.t, C.foam, 0.3 * s.flow);
    valve(g, 6.1, 2.4, 2, v, 1.5);
    beacon(g, 5.6, 0.7, 0, C.red, fault, 0.34);
    const [p1, p2, p3] = station(g, 3.6, 4.9, [{ on: req, knob: true }, { on: stop, c: C.red }, { on: fault, c: '#FFB02E' }]);
    g.tag(...p1, -78, -12, 'run_req', req);
    g.tag(...p2, 70, 26, 'stop_btn', stop);
    g.tag(...p3, -56, 46, 'fault', fault, 'warn');
    g.tag(6.1, 2.4, 3.3, 50, -58, 'valve', v);
    return g;
  },
});

/* ---------- BM-09 加壓泵手自動 ---------- */

export const boosterPump = defineRig({
  ...T.sky,
  aria: tr('加壓泵浦手動與自動模式的 2.5D 動畫'),
  sensors: ['press_low'],
  smooth: ['a', 'p'],
  init: () => ({ a: 0, w: 0, p: 0.7, low: false, ran: 0, was: false, mode: false }),
  sense: (s) => ({ press_low: s.low }),
  scan(s, io, dt) {
    const on = io.on('pump');
    const auto = io.on('auto_mode');
    if (s.was && !on && auto && s.mode && !io.on('motor_fault') && s.ran < 2.75) blame(s, tr('自動模式運轉不到 3 秒就停了'));
    s.ran = on ? s.ran + dt : 0;
    s.was = on;
    s.mode = auto;
  },
  reload(s) {
    s.was = false;
  },
  move(s, h, io) {
    const on = io.on('pump');
    s.w = toward(s.w, on ? 10 : 0, h * 18);
    s.a += s.w * h;
    if (io.auto) {
      s.p = clamp(s.p + (on ? 0.3 : 0) * h - 0.09 * h, 0, 1);
      s.low = s.p < 0.35 || (s.low && s.p < 0.55);
    } else {
      s.low = io.on('press_low');
      s.p = toward(s.p, s.low ? 0.2 : 0.75, h);
    }
  },
  status(s, io) {
    const [on, auto] = [io.on('pump'), io.on('auto_mode')];
    if (on && io.on('motor_fault')) return ['warn', tr('馬達故障，泵浦卻還在運轉')];
    if (on && !auto && io.on('man_stop')) return ['warn', tr('按下 man_stop 了，泵浦卻還在運轉')];
    if (io.on('motor_fault')) return ['off', tr('馬達故障，泵浦停止')];
    if (io.on('auto_lamp') === io.on('man_lamp')) return ['off', tr('兩盞模式燈應該恰好亮一盞')];
    if (auto) {
      if (on) return ['on', io.on('press_low') ? tr('自動補壓中') : tr('壓力已恢復，至少運轉 3 秒')];
      return io.on('press_low') ? ['off', tr('壓力不足，泵浦還沒啟動')] : ['off', tr('自動模式，壓力足夠')];
    }
    return on ? ['on', tr('手動運轉中')] : ['off', tr('手動模式，泵浦停止')];
  },
  draw(s, io) {
    const g = stage(T.sky, 12, 7.4, 4.8);
    const [on, low, auto] = [io.on('pump'), io.on('press_low'), io.on('auto_mode')];
    // 控制箱
    g.shade(0.6, 0.6, 2.6, 0.9, 3.4, 0.15);
    g.box(0.6, 0.6, 0, 2.6, 0.9, 3.5, C.white);
    g.text('y', 1.25, 1.52, 2.35, tr('自動'), 0.36, C.ink);
    g.text('y', 2.55, 1.52, 2.35, tr('手動'), 0.36, C.ink);
    g.cyl('y', 1.25, 1.5, 3, 0.28, 0.14, io.on('auto_lamp') ? C.green : '#4B5A63', { n: 8 });
    g.cyl('y', 2.55, 1.5, 3, 0.28, 0.14, io.on('man_lamp') ? '#FFB02E' : '#4B5A63', { n: 8 });
    if (io.on('auto_lamp')) g.dot(1.25, 1.7, 3, 0.55, C.green, 0.3);
    if (io.on('man_lamp')) g.dot(2.55, 1.7, 3, 0.55, '#FFB02E', 0.3);
    selector(g, 1.9, 1.5, 1.6, auto, 0.34);
    // 壓力桶與管線
    g.shade(7.6, 0.8, 2.4, 2.4, 3.8, 0.16);
    pipe(g, [[5.1, 3.6, 1], [5.1, 2, 1], [7.8, 2, 1]], on, s.t, C.silver, 0.36);
    g.cyl('z', 8.8, 2, 0, 1.2, 0.25, C.ink, { n: 12 });
    g.cyl('z', 8.8, 2, 0.25, 1.1, 2.9, low ? '#C95A45' : C.teal, { n: 14 });
    g.disc('z', 8.8, 2, 3.2, 0.7, lighten(C.teal, 0.4));
    gauge(g, 8.8, 3.05, 1.9, 0.62, s.p);
    pipe(g, [[9.9, 2, 1], [11.2, 2, 1], [11.2, 4.4, 1], [11.2, 4.4, 1.6]], s.p > 0.05, s.t, C.silver, 0.32);
    g.box(10.6, 5, 0, 1.2, 1.1, 0.6, C.white, '#BFE3EE');
    pipe(g, [[11.2, 4.4, 1.6], [11.2, 5.4, 1.6]], s.p > 0.05, s.t, C.silver, 0.24);
    if (s.p > 0.05) stream(g, 11.2, 5.5, 1.5, 0.62, s.t, C.water, 0.16);
    g.shade(4.6, 3.2, 3.2, 1.8, 1.6, 0.16);
    pump(g, 4.6, 3.2, s.a, on, C.blue, 1.3);
    const [p1, p2, p3] = station(g, 1.6, 5, [{ on: io.on('man_start') }, { on: io.on('man_stop'), c: C.red }, { on: io.on('motor_fault'), c: '#FFB02E' }]);
    g.tag(1.9, 1.7, 1.6, -88, 6, 'auto_mode', auto);
    g.tag(1.25, 1.7, 3.2, -78, -30, 'auto_lamp', io.on('auto_lamp'));
    g.tag(2.55, 1.7, 3.2, 36, -58, 'man_lamp', io.on('man_lamp'));
    g.tag(...p1, -88, -10, 'man_start', io.on('man_start'));
    g.tag(...p2, 26, 74, 'man_stop', io.on('man_stop'));
    g.tag(...p3, -70, 34, 'motor_fault', io.on('motor_fault'), 'warn');
    g.tag(8.8, 3.2, 2.3, 74, -66, 'press_low', low, 'info');
    g.tag(6.6, 4.4, 1.9, 58, 76, 'pump', on);
    return g;
  },
});

/* ---------- L-05 大樓雙泵交替 ---------- */

export const twinPumps = defineRig({
  ...T.sage,
  aria: tr('大樓水塔雙泵交替供水的 2.5D 動畫'),
  sensors: ['run_req', 'hi_demand'],
  smooth: ['a1', 'a2', 'lvl'],
  init: () => ({ a1: 0, a2: 0, w1: 0, w2: 0, lvl: 0.45, req: false, hi: false, cycles: 0, last: 0, same: false, picked: false, trip: false, e: {} as Record<string, boolean> }),
  sense: (s) => ({ run_req: s.req, hi_demand: s.hi }),
  scan(s, io) {
    if (rising(s.e, 'req', io.on('run_req'))) {
      s.picked = false;
      s.trip = false;
    }
    s.trip ||= io.on('p1_fault') || io.on('p2_fault');
    const [a, b] = [io.on('pump1'), io.on('pump2')];
    if (io.on('run_req') && !s.picked && a !== b) {
      s.picked = true;
      const lead = a ? 1 : 2;
      s.same = !s.trip && s.last === lead;
      s.last = s.trip ? 0 : lead;
    }
    // 故障接手或兩台一起抽過之後，下一次從哪一台開始都合理
    if (s.trip || io.on('hi_demand')) s.last = 0;
  },
  reload(s) {
    s.last = 0;
    s.same = false;
  },
  move(s, h, io) {
    const [a, b] = [io.on('pump1'), io.on('pump2')];
    s.w1 = toward(s.w1, a ? 10 : 0, h * 20);
    s.w2 = toward(s.w2, b ? 10 : 0, h * 20);
    s.a1 += s.w1 * h;
    s.a2 += s.w2 * h;
    if (!io.auto) {
      s.req = io.on('run_req');
      s.hi = io.on('hi_demand');
      s.lvl = clamp(s.lvl + ((Number(a) + Number(b)) * 0.12 - 0.05) * h, 0.12, 0.92);
      return;
    }
    s.lvl = clamp(s.lvl + ((Number(a) + Number(b)) * 0.23 - (s.hi ? 0.3 : 0.1)) * h, 0.02, 1);
    const need = s.lvl < 0.3 || (s.req && s.lvl < 0.88);
    if (need && !s.req) s.cycles += 1;
    // 每三次抽水就有一次遇上用水尖峰
    s.hi = need && s.cycles % 3 === 0;
    s.req = need;
  },
  status(s, io) {
    const [a, b, f1, f2] = [io.on('pump1'), io.on('pump2'), io.on('p1_fault'), io.on('p2_fault')];
    if ((a && f1) || (b && f2)) return ['warn', tr('{0} 號泵故障，卻還在運轉', a && f1 ? 1 : 2)];
    if (!io.on('run_req')) return a || b ? ['warn', tr('沒有抽水需求，泵浦卻還在轉')] : ['off', tr('水位足夠，泵浦停止')];
    if (f1 && f2) return ['off', tr('兩台泵浦都故障，無法抽水')];
    if (!a && !b) return ['off', tr('水位過低，泵浦還沒啟動')];
    if (io.on('hi_demand') && !f1 && !f2) return a && b ? ['on', tr('用水尖峰，兩台並聯抽水')] : ['off', tr('用水尖峰，應該兩台一起抽')];
    if (a && b) return ['warn', tr('不是尖峰，兩台泵浦卻同時運轉')];
    if (s.same) return ['off', tr('連續兩次都用同一台泵浦，沒有輪替')];
    return ['on', f1 || f2 ? tr('{0} 號泵抽水中（備援接手）', a ? 1 : 2) : tr('{0} 號泵抽水中', a ? 1 : 2)];
  },
  draw(s, io) {
    const g = stage(T.sage, 12.4, 8, 4.8);
    const [a, b, duty] = [io.on('pump1'), io.on('pump2'), io.on('duty_sel')];
    // 大樓
    g.shade(5.8, 0.4, 5, 2.6, 5, 0.16);
    g.box(5.8, 0.4, 0, 5, 2.6, 3.4, '#E9D9BC');
    for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) {
      const [x, z] = [6.15 + c * 1.15, 0.6 + r * 1.4];
      g.poly([[x, 3.02, z], [x + 0.75, 3.02, z], [x + 0.75, 3.02, z + 0.8], [x, 3.02, z + 0.8]], s.hi ? '#FFD98A' : '#7FB2C4');
    }
    [0.7, 1.8].forEach((y) => [0.6, 2].forEach((z) => g.poly([[10.82, y, z], [10.82, y + 0.7, z], [10.82, y + 0.7, z + 0.8], [10.82, y, z + 0.8]], s.hi ? '#E9BE6B' : '#5F93A6')));
    vessel(g, 8.3, 1.7, 3.4, 1.15, 1.9, s.lvl);
    // 地面水池
    basin(g, 0.6, 0.8, 0, 3, 3, 1.5, 0.75);
    const run = a || b;
    const riser: Vec3[] = [[5.2, 5.9, 0.5], [5.2, 3.6, 0.5], [5.2, 1.7, 0.5], [5.2, 1.7, 5.7], [7.6, 1.7, 5.7], [7.6, 1.7, 5.3]];
    pipe(g, riser, run, s.t, C.silver, 0.3);
    if (run) stream(g, 7.6, 1.7, 5.2, 3.4 + 1.9 * s.lvl, s.t, C.foam, 0.2);
    const unit = (y: number, ang: number, on: boolean, fault: boolean, n: string, lead: boolean) => {
      pipe(g, [[2.1, y > 5 ? y + 0.75 : 3.8, 0.35], [2.1, y + 0.75, 0.35], [6, y + 0.75, 0.5]], on, s.t, C.silver, 0.26);
      g.shade(6, y, 2.8, 1.6, 1.4, 0.15);
      pump(g, 6, y, ang, on, fault ? '#8E3A2C' : C.blue, 1.15);
      g.text('z', 9.5, y + 1.1, 0.01, n, 0.7, '#5C7466');
      if (lead) g.poly([[10.2, y + 0.75, 0.02], [10.9, y + 0.4, 0.02], [10.9, y + 1.1, 0.02]], C.yellow);
    };
    unit(3.7, s.a1, a, io.on('p1_fault'), '1', !duty);
    unit(5.9, s.a2, b, io.on('p2_fault'), '2', duty);
    g.tag(8.3, 1.7, 4.1, -112, -20, 'run_req', io.on('run_req'), 'info');
    g.tag(10.8, 2.4, 2.4, 44, -52, 'hi_demand', io.on('hi_demand'), 'info');
    g.tag(8.2, 4.5, 1.9, 104, 6, 'pump1', a);
    g.tag(8.2, 6.7, 1.5, 78, 48, 'pump2', b);
    g.tag(10.5, duty ? 6.65 : 4.45, 0.1, 40, duty ? 6 : 42, 'duty_sel', duty);
    const [q1, q2] = station(g, 0.9, 5.6, [{ on: io.on('p1_fault'), c: '#FFB02E' }, { on: io.on('p2_fault'), c: '#FFB02E' }]);
    g.tag(...q1, -66, -44, 'p1_fault', io.on('p1_fault'), 'warn');
    g.tag(...q2, -34, 62, 'p2_fault', io.on('p2_fault'), 'warn');
    return g;
  },
});

/* ---------- BM-21 集水井 ---------- */

const FLOATS = [0.16, 0.58, 0.84];

export const sumpPit = defineRig({
  ...T.slate,
  aria: tr('集水井雙泵交替抽水的 2.5D 動畫'),
  sensors: ['ls_low', 'ls_high', 'ls_hh'],
  smooth: ['lvl', 'a1', 'a2'],
  init: () => ({ lvl: 0.4, a1: 0, a2: 0, storm: false }),
  sense: (s) => ({ ls_low: s.lvl > FLOATS[0], ls_high: s.lvl > FLOATS[1], ls_hh: s.lvl > FLOATS[2] }),
  move(s, h, io) {
    const [a, b] = [io.on('p1'), io.on('p2')];
    s.a1 += a ? h * 11 : 0;
    s.a2 += b ? h * 11 : 0;
    // 每半分鐘下一場大雨
    s.storm = wrap(s.t, 32) > 20 && wrap(s.t, 32) < 27;
    if (io.auto) s.lvl = clamp(s.lvl + ((s.storm ? 0.27 : 0.09) - (Number(a) + Number(b)) * 0.2) * h, 0.05, 1);
    else {
      const n = [io.on('ls_low'), io.on('ls_high'), io.on('ls_hh')].lastIndexOf(true);
      s.lvl = toward(s.lvl, [0.08, 0.37, 0.7, 0.92][n + 1], h * 0.8);
    }
  },
  status(s, io) {
    const [low, high, hh, a, b, o1, o2] = ['ls_low', 'ls_high', 'ls_hh', 'p1', 'p2', 'ol1', 'ol2'].map(io.on);
    if ((a && o1) || (b && o2)) return ['warn', tr('{0} 號泵過載，卻還在運轉', a && o1 ? 1 : 2)];
    if (!low && (a || b)) return ['warn', tr('液位低於低點，泵浦正在乾轉')];
    if (s.lvl > 0.985) return (a || o1) && (b || o2) ? ['off', tr('泵浦過載，抽水來不及，集水井滿出來了')] : ['warn', tr('集水井滿出來了')];
    if (hh && !(a || o1) && !(b || o2)) return ['off', tr('到達高高液位，泵浦還沒啟動')];
    if (hh && !((a || o1) && (b || o2))) return ['off', tr('到達高高液位，應該兩台一起抽')];
    if (hh && !io.on('hh_alarm')) return ['off', tr('到達高高液位，警報還沒響')];
    if (high && !a && !b) return o1 && o2 ? ['off', tr('兩台泵浦都過載，無法抽水')] : ['off', tr('到達高點，泵浦還沒啟動')];
    if (a && b) return ['on', tr('兩台泵浦同時抽水')];
    if (a || b) return ['on', tr('{0} 號泵抽水中', a ? 1 : 2)];
    return ['off', s.storm ? tr('大雨，液位快速上升') : tr('液位上升中，等待高點')];
  },
  draw(s, io) {
    const g = stage(T.slate, 11, 7.2, 5.2);
    const [a, b] = [io.on('p1'), io.on('p2')];
    const H = 3.6;
    const [x0, y0, w, d] = [2.6, 1, 6, 3.6];
    // 進水管
    pipe(g, [[0.2, 2.4, 3.9], [3.2, 2.4, 3.9], [3.2, 2.4, 3.6]], true, s.t * (s.storm ? 2 : 1), '#8A979E', s.storm ? 0.7 : 0.5);
    g.shade(x0, y0, w, d, 3, 0.16);
    const sub = (x: number, ang: number, on: boolean, trip: boolean, n: string) => {
      g.cyl('z', x, 2.6, 0.1, 0.62, 0.35, C.ink, { n: 10 });
      g.cyl('z', x, 2.6, 0.45, 0.5, 0.95, trip ? '#8E3A2C' : on ? C.green : C.yellow, { n: 12 });
      g.text('y', x, 3.12, 0.72, n, 0.55, C.ink);
      if (on) for (let i = 0; i < 3; i++) g.dot(x + Math.cos(ang + i * 2.1) * 0.7, 2.6 + Math.sin(ang + i * 2.1) * 0.5, 0.25, 0.1, C.white, 0.7);
      pipe(g, [[x, 2.6, 1.4], [x, 2.6, 4.3], [x, 0.6, 4.3], [10.2, 0.6, 4.3], [10.2, 0.6, 0.3]], on, s.t, C.silver, 0.24);
    };
    basin(g, x0, y0, 0, w, d, H, s.lvl, '#4E8FA0', () => {
      sub(5, s.a1, a, io.on('ol1'), '1');
      sub(7.2, s.a2, b, io.on('ol2'), '2');
    });
    stream(g, 3.2, 2.4, 3.6, H * s.lvl, s.t, '#8CC3D2', s.storm ? 0.5 : 0.24);
    // 浮球
    const names = ['ls_low', 'ls_high', 'ls_hh'];
    names.forEach((n, i) => {
      const on = io.on(n);
      const z = H * FLOATS[i];
      g.line([[8.62, 4.4, z], [9.3, 4.4, z]], C.white, 0.06);
      g.dot(9.45, 4.4, on ? z + 0.1 : z - 0.12, 0.23, on ? C.green : '#E9A23B');
      g.tag(9.45, 4.4, z, 72, [26, 2, -16][i], n, on, i === 2 ? 'warn' : 'info');
    });
    beacon(g, 1.3, 1, 0, C.red, io.on('hh_alarm'), 0.38);
    if (s.storm) spray(g, 0.4, 10, 0.2, 5.4, 4.4, s.t, '#9FC7DA', 12);
    const [q1, q2] = station(g, 1, 5.4, [{ on: io.on('ol1'), c: '#FFB02E' }, { on: io.on('ol2'), c: '#FFB02E' }]);
    panel(g, 5.6, 6.4, 0.2, 2.6, 0.9, [[tr('主泵 {0} 號', io.num('next_pump')), '#FFC94D']], 0.52);
    g.tag(5, 2.6, 4.3, -40, -48, 'p1', a);
    g.tag(7.2, 2.6, 4.3, 26, -54, 'p2', b);
    g.tag(1.3, 1, 0.7, -56, -34, 'hh_alarm', io.on('hh_alarm'), 'warn');
    g.tag(...q1, -54, -28, 'ol1', io.on('ol1'), 'warn');
    g.tag(...q2, 26, 58, 'ol2', io.on('ol2'), 'warn');
    return g;
  },
});

/* ---------- BM-26 定比加藥 ---------- */

export const dosing = defineRig({
  ...T.teal,
  aria: tr('自來水定比加藥的 2.5D 動畫'),
  sensors: ['flow_pulse', 'tank_low'],
  smooth: ['a', 'lvl', 'stroke'],
  init: () => ({ a: 0, lvl: 0.8, stroke: 0, low: 0, empty: 0, tint: 0, e: {} as Record<string, boolean> }),
  sense: (s) => ({ flow_pulse: wrap(s.t, 1) > 0.65, tank_low: s.lvl < 0.2 || (s.lvl < 0.3 && wrap(s.t, 5) < 0.8) }),
  scan(s, io, dt) {
    s.low = io.on('tank_low') ? s.low + dt : 0;
    if (io.on('low_alarm') && s.low < 1.8) blame(s, tr('藥槽低液位還不到 2 秒就警報了'));
    if (rising(s.e, 'dose', io.on('dose'))) {
      s.lvl = Math.max(0.04, s.lvl - 0.045);
      s.tint = 1;
    }
  },
  reload(s) {
    s.low = 0;
  },
  move(s, h, io) {
    s.a += h * 5;
    s.stroke = toward(s.stroke, io.on('dose') ? 1 : 0, h * 8);
    s.tint = Math.max(0, s.tint - h * 0.35);
    if (!io.auto) {
      s.lvl = toward(s.lvl, io.on('tank_low') ? 0.14 : 0.6, h);
      return;
    }
    // 藥槽見底幾秒後，操作員會補滿
    s.empty = s.lvl < 0.2 ? s.empty + h : 0;
    if (s.empty > 6 || (s.lvl > 0.2 && s.lvl < 0.8 && s.e.fill)) {
      s.e.fill = true;
      s.lvl = Math.min(0.85, s.lvl + h * 0.4);
      if (s.lvl >= 0.8) s.e.fill = false;
    }
  },
  status(s, io) {
    const [dose, alarm] = [io.on('dose'), io.on('low_alarm')];
    if (dose && !io.on('enable')) return ['warn', tr('加藥沒有致能，加藥泵卻動作了')];
    if (dose && alarm) return ['warn', tr('藥槽低液位警報中，加藥泵卻動作了')];
    if (io.num('strokes') * 40 > io.num('water_l')) return ['warn', tr('加藥次數超過流量比例')];
    if (alarm) return ['off', tr('藥槽低液位，暫停加藥')];
    if (s.low > 2.4) return ['off', tr('低液位已超過 2 秒，還沒有警報')];
    if (!io.on('enable')) return ['off', tr('加藥未致能，只累計水量')];
    return ['on', tr('依流量比例加藥中')];
  },
  draw(s, io) {
    const g = stage(T.teal, 12.4, 7, 3.4);
    const [pulse, low, dose, alarm] = [io.on('flow_pulse'), io.on('tank_low'), io.on('dose'), io.on('low_alarm')];
    // 主管與流量計
    const y = 4.6;
    [1.2, 5.2, 10.6].forEach((x) => g.box(x, y - 0.3, 0, 0.4, 0.6, 0.6, C.steel));
    g.shade(0.2, 4.2, 12, 0.9, 1, 0.14);
    pipe(g, [[0.1, y, 1], [7.4, y, 1]], true, s.t, C.blue, 0.7);
    pipe(g, [[7.4, y, 1], [12.3, y, 1]], true, s.t, mix(C.blue, '#3FBF8F', s.tint), 0.7);
    g.cyl('x', 2.6, y, 1, 0.68, 1.3, C.white, { n: 12 });
    g.box(2.85, y - 0.35, 1.6, 0.8, 0.7, 0.8, C.ink);
    g.lamp(3.25, y + 0.37, 2, 0.15, C.green, pulse);
    // 藥槽
    g.shade(5.4, 0.6, 2.8, 2.8, 3, 0.16);
    vessel(g, 6.8, 1.8, 0.3, 1.3, 2.7, s.lvl, '#37B98A');
    g.box(8, 1.7, 0.55, 0.35, 0.3, 0.45, C.white);
    g.lamp(8.4, 2, 0.8, 0.12, C.red, low);
    // 加藥泵
    g.shade(8.9, 1.4, 1.5, 1.6, 1.8, 0.15);
    g.box(8.9, 1.4, 0, 1.5, 1.6, 1.3, C.yellow);
    g.cyl('z', 9.65, 2.2, 1.3, 0.5, 0.35, dose ? C.green : C.steel, { n: 10 });
    g.cyl('z', 9.65, 2.2, 1.65 - s.stroke * 0.25, 0.3, 0.55, C.white, { n: 8 });
    pipe(g, [[8.1, 2.6, 0.5], [8.9, 2.6, 0.5]], dose, s.t, '#37B98A', 0.18);
    pipe(g, [[9.65, 3, 0.7], [9.65, 3.6, 0.7], [7.4, 3.6, 0.7], [7.4, 3.6, 2], [7.4, y, 2], [7.4, y, 1.4]], dose, s.t * 2, '#37B98A', 0.18);
    g.cyl('z', 7.4, y, 1.3, 0.24, 0.35, C.ink, { n: 6 });
    panel(g, 0.8, 1.3, 1, 3.6, 1.8, [[tr('水量 {0} L', io.num('water_l')), '#7CCDF0'], [tr('加藥 {0} 次', io.num('strokes')), '#2BD98F']], 0.52);
    g.box(1, 1.14, 0, 0.2, 0.16, 1, C.steel);
    g.box(4, 1.14, 0, 0.2, 0.16, 1, C.steel);
    beacon(g, 11.4, 1.4, 0, C.red, alarm, 0.34);
    const [p] = station(g, 10.6, 5.7, [{ on: io.on('enable'), knob: true }]);
    g.tag(3.25, y + 0.4, 2, -66, 66, 'flow_pulse', pulse, 'info');
    g.tag(8.3, 2, 0.8, -10, 112, 'tank_low', low, 'info');
    g.tag(9.65, 2.2, 2.2, 14, -72, 'dose', dose);
    g.tag(11.4, 1.4, 0.7, 40, -50, 'low_alarm', alarm, 'warn');
    g.tag(...p, -76, 30, 'enable', io.on('enable'));
    return g;
  },
});

/* ---------- BM-15 流量 PI ---------- */

const PLOT = 48;

export const flowLoop = defineRig({
  ...T.deep,
  aria: tr('流量控制迴路與趨勢圖的 2.5D 動畫'),
  sensors: ['pv'],
  presets: { sp: 60, man_out: 30 },
  smooth: ['pv', 'pos'],
  init: () => ({ pv: 0, pos: 0, tick: 0, sp: 0, far: 0, gain: 1, trend: [] as number[][] }),
  sense: (s) => ({ pv: Math.round(s.pv * 10) / 10 }),
  scan(s, io, dt) {
    // 設定值一改就重新計時
    if (io.num('sp') !== s.sp) s.far = 0;
    s.sp = io.num('sp');
    s.far = io.on('auto') && Math.abs(io.num('sp') - io.num('pv')) > 4 ? s.far + dt : 0;
    s.tick += dt;
    if (s.tick >= 0.29) {
      s.tick = 0;
      s.trend = [...s.trend, [io.num('sp'), io.num('pv')]].slice(-PLOT);
    }
  },
  move(s, h, io) {
    s.pos = toward(s.pos, clamp(io.num('out'), 0, 100), h * 160);
    // 供水壓力每隔一陣子會掉下來，考驗控制器能不能補回來
    s.gain = wrap(s.t, 28) > 14 ? 0.8 : 1;
    if (io.auto) s.pv += (s.pos * s.gain - s.pv) * Math.min(1, h / 1.2);
    else s.pv = io.num('pv');
  },
  status(s, io) {
    const out = io.num('out');
    if (out < -0.01 || out > 100.01) return ['warn', tr('閥開度超出 0 到 100 %')];
    if (!io.on('auto')) {
      const want = clamp(io.num('man_out'), 0, 100);
      return Math.abs(out - want) > 0.6 ? ['off', tr('手動模式，開度沒有跟著 man_out')] : ['on', tr('手動模式，開度跟著 man_out')];
    }
    if (io.on('at_limit') && s.far > 3) return ['off', tr('輸出已到極限，流量仍達不到設定值')];
    if (s.far > 22) return ['off', tr('自動模式，流量一直追不上設定值')];
    return ['on', s.far > 0 ? tr('自動模式，流量正在追設定值') : tr('自動模式，流量穩定在設定值')];
  },
  draw(s, io) {
    const g = stage(T.deep, 12.6, 7, 5);
    const auto = io.on('auto');
    // 趨勢圖看板
    g.shade(0.8, 0.6, 6.4, 0.4, 4.4, 0.16);
    g.box(0.8, 0.6, 0, 6.4, 0.4, 4.6, C.white);
    const [bx, bz, bw, bh, Y] = [1.1, 0.9, 5.8, 3, 1.02];
    g.poly([[bx, Y, bz], [bx + bw, Y, bz], [bx + bw, Y, bz + bh], [bx, Y, bz + bh]], C.ink);
    [0.25, 0.5, 0.75].forEach((k) => g.line([[bx, Y, bz + bh * k], [bx + bw, Y, bz + bh * k]], '#33424B', 0.03));
    const curve = (i: number, c: string, dash: number[] = []) => {
      const pts = s.trend.map((v, k): Vec3 => [bx + (bw * k) / (PLOT - 1), Y, bz + bh * clamp(v[i] / 110, 0, 1)]);
      if (pts.length > 1) g.line(pts, c, 0.09, { da: dash });
    };
    curve(0, '#FFC94D', [6, 5]);
    curve(1, '#2BD98F');
    g.text('y', 2.4, Y, 4.06, tr('設定 sp'), 0.4, '#A66F00');
    g.text('y', 5.2, Y, 4.06, tr('流量 pv'), 0.4, '#0B7A4E');
    // 管線、控制閥、流量計
    const y = 4.6;
    [1.2, 5.4, 11].forEach((x) => g.box(x, y - 0.3, 0, 0.4, 0.6, 0.6, C.steel));
    g.shade(0.2, 4.2, 12, 0.9, 1, 0.14);
    const flow = s.pv > 2;
    pipe(g, [[0.1, y, 1], [12.4, y, 1]], flow, s.t * (0.3 + s.pv / 45), s.gain < 1 ? '#7D97A3' : C.silver, 0.66);
    valve(g, 3.6, y, 1, s.pos > 1, 1.5);
    g.line([[3.6, y + 0.7, 1.2], [3.6, y + 0.7, 2.5]], C.ink, 0.16);
    g.line([[3.6, y + 0.72, 1.2], [3.6, y + 0.72, 1.2 + 1.3 * (s.pos / 100)]], '#2BD98F', 0.12);
    g.cyl('x', 7.8, y, 1, 0.68, 1.3, C.white, { n: 12 });
    g.box(8, y - 0.35, 1.6, 0.9, 0.7, 0.9, C.ink);
    g.text('y', 8.45, y + 0.36, 1.85, s.pv.toFixed(0), 0.5, '#2BD98F');
    panel(g, 8.6, 1.4, 1, 3.4, 1.7, [[auto ? tr('自動 AUTO') : tr('手動 MAN'), auto ? '#2BD98F' : '#FFC94D'], [tr('開度 {0} %', Math.round(io.num('out')))]], 0.52);
    g.box(8.8, 1.24, 0, 0.2, 0.16, 1, C.steel);
    g.box(11.6, 1.24, 0, 0.2, 0.16, 1, C.steel);
    const [p] = station(g, 10.6, 5.7, [{ on: auto, knob: true }]);
    g.tag(...p, 16, 46, 'auto', auto);
    g.tag(8.45, y, 2.6, 56, -28, 'pv', flow, 'info');
    g.tag(3.6, y, 2.6, -92, 30, 'out', s.pos > 1);
    g.tag(3.6, y + 0.7, 1.2, -20, 66, 'at_limit', io.on('at_limit'), 'warn');
    return g;
  },
});
