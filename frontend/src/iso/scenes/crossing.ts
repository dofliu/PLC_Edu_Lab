/** L-04 鐵路平交道：列車接近時閃燈、2 秒後放下柵欄，車輛自動停讓。 */
import { Iso, clamp, lighten, type IsoScene } from '../engine';
import { isOn, substeps, type Machine, type Vars } from '../machine';
import { tr } from '../../i18n';

interface Car {
  /** 繞回起點時會換新編號，畫面才不會從頭滑到尾 */
  id: number;
  y: number;
  dir: 1 | -1;
  c: string;
}

interface CrossingState {
  t: number;
  /** 車頭位置；null 代表目前沒有列車 */
  tr: number | null;
  /** 下一班列車還有幾秒 */
  next: number;
  near: boolean;
  /** 感測器亮起後過了幾秒 */
  warned: number;
  /** 預警不到 2 秒就放下柵欄 */
  early: boolean;
  /** 列車已經到平交道時才重新載入程式，這一班不計對錯 */
  excused: boolean;
  bell: boolean;
  fa: boolean;
  fb: boolean;
  down: boolean;
  gate: number;
  cars: Car[];
  id: number;
  demo: { bl: number; alt: boolean };
}

const TRAIN_SPEED = 5.2;
/** 車尾完全離開右側隧道口的位置 */
const TRAIN_GONE = 21.8;
const TRAIN_EVERY = 15;
const onRoad = (s: CrossingState) => s.tr !== null && s.tr > 4.5 && s.tr < 18.5;

function driveCars(s: CrossingState, h: number) {
  const warned = s.bell || s.fa || s.fb || s.down || s.gate > 0.3;
  // 沒有警示時，駕駛看到火車才煞車
  const seen = s.tr !== null && s.tr > -6 && s.tr < 18.5;
  s.cars.forEach((c) => {
    const stop = c.dir < 0 ? 7.3 : 1.1;
    let v = 2.6;
    if ((warned || seen) && (c.dir < 0 ? c.y >= stop - 0.05 : c.y <= stop + 0.05)) v = Math.min(v, Math.abs(c.y - stop) * 2.4);
    s.cars.forEach((o) => {
      if (o === c || o.dir !== c.dir) return;
      const gap = (o.y - c.y) * c.dir;
      if (gap > 0 && gap < 2.7) v = Math.min(v, Math.max(0, (gap - 2.1) * 2.4));
    });
    c.y += v * h * c.dir;
    if (c.dir < 0 && c.y < -2.2) {
      c.y = 12.4 + (c.c === '#F7F3E4' ? 2.6 : 0);
      c.id = s.id++;
    } else if (c.dir > 0 && c.y > 12.4) {
      c.y = -3;
      c.id = s.id++;
    }
  });
}

export const crossingMachine: Machine<CrossingState> = {
  sensors: ['train_near'],
  smooth: new Set(['t', 'tr', 'gate', 'y']),
  init: () => ({
    t: 0,
    tr: null,
    next: 3,
    near: false,
    warned: 0,
    early: false,
    excused: false,
    bell: false,
    fa: false,
    fb: false,
    down: false,
    gate: 0,
    cars: [
      { id: 0, y: 9.6, dir: -1, c: '#F2B21B' },
      { id: 1, y: 0.4, dir: 1, c: '#7CCDF0' },
      { id: 2, y: 12.6, dir: -1, c: '#F7F3E4' },
    ],
    id: 3,
    demo: { bl: 0, alt: false },
  }),
  sense: (s) => ({ train_near: s.tr !== null && s.tr < TRAIN_GONE }),
  // 新程式的計時器從零開始：還沒到的列車退回起點重來
  reload(s) {
    s.warned = 0;
    s.early = false;
    s.excused = onRoad(s);
    if (s.tr !== null && s.tr <= 4.5) s.tr = -17;
  },
  advance(s, dt, vars, auto) {
    const near = isOn(vars, 'train_near');
    const down = isOn(vars, 'gate_down');
    s.near = near;
    s.bell = isOn(vars, 'bell');
    s.fa = isOn(vars, 'flash_a');
    s.fb = isOn(vars, 'flash_b');
    if (!near) s.early = s.excused = false;
    else if (down && !s.down) s.early = s.warned < 1.75;
    s.down = down;
    s.warned = near ? s.warned + dt : 0;

    substeps(dt, (h) => {
      s.t += h;
      if (auto) {
        s.next -= h;
        if (s.next <= 0 && s.tr === null) {
          s.tr = -17;
          s.next = TRAIN_EVERY;
        } else if (s.tr !== null) s.tr += h * TRAIN_SPEED;
      } else if (near) {
        // 手動送出 train_near：列車開進來，停在平交道上等訊號消失
        if (s.tr === null) s.tr = -6;
        else if (s.tr > 12) s.tr += h * TRAIN_SPEED * 2;
        else s.tr = Math.min(11.6, s.tr + h * TRAIN_SPEED);
      } else if (s.tr !== null) s.tr += h * TRAIN_SPEED * 2;
      if (s.tr !== null && s.tr > 24) s.tr = null;
      s.gate = clamp(s.gate + (s.down ? h : -h) / 0.9, 0, 1);
      driveCars(s, h);
    });
  },
  status(s) {
    const flash = s.fa || s.fb;
    if (!s.near) {
      if (s.down) return { text: tr('列車走了，柵欄卻沒有升起'), tone: 'warn' };
      if (s.bell || flash) return { text: tr('列車走了，警示還沒停'), tone: 'warn' };
      return s.gate > 0.05 ? { text: tr('柵欄升起中'), tone: 'off' } : { text: tr('沒有列車，車輛通行'), tone: 'off' };
    }
    if (s.excused && !s.down) return { text: tr('程式剛重新載入，這班列車先不計'), tone: 'off' };
    if (onRoad(s) && !s.down) return { text: tr('列車到了，柵欄還沒放下'), tone: 'warn' };
    if (s.early && s.down) return { text: tr('柵欄放得太快，行人來不及離開'), tone: 'warn' };
    if (s.fa && s.fb) return { text: tr('兩盞紅燈同時亮，沒有交替'), tone: 'warn' };
    if (!s.bell && !flash) return { text: tr('列車接近，警示還沒響'), tone: 'warn' };
    if (!s.bell) return { text: tr('紅燈在閃，警鈴還沒響'), tone: 'off' };
    if (!flash) return { text: tr('警鈴響了，紅燈還沒閃'), tone: 'off' };
    return s.down ? { text: tr('柵欄放下，等列車通過'), tone: 'on' } : { text: tr('警示中，準備放柵欄'), tone: 'on' };
  },
};

/** 首頁示範：閃燈每 0.5 秒交替，滿 2 秒放柵欄，等同參考解 */
function demoControl(s: CrossingState, dt: number): Vars {
  const near = Boolean(crossingMachine.sense(s).train_near);
  const d = s.demo;
  d.bl = near ? d.bl + dt : 0;
  if (!near) d.alt = false;
  else if (d.bl > 0.5) {
    d.bl = 0;
    d.alt = !d.alt;
  }
  return { train_near: near, bell: near, flash_a: near && d.alt, flash_b: near && !d.alt, gate_down: near && s.warned >= 2 };
}

function drawCar(g: Iso, x: number, c: Car, D: number) {
  const a = Math.max(0, c.y - 0.95),
    b = Math.min(D, c.y + 0.95);
  if (b - a < 0.1) return;
  g.box(x, a, 0.22, 1.15, b - a, 0.5, c.c);
  const p = Math.max(0, c.y - 0.5),
    q = Math.min(D, c.y + 0.55);
  if (q > p) {
    g.box(x + 0.1, p, 0.72, 0.95, q - p, 0.42, '#26343C', lighten(c.c, 0.1));
  }
  const f = c.y + 0.96 * c.dir;
  if (f > 0 && f < D && c.dir > 0) {
    g.dot(x + 0.25, f, 0.5, 0.1, '#FFF3CF');
    g.dot(x + 0.9, f, 0.5, 0.1, '#FFF3CF');
  }
  if (c.dir < 0 && b < D) {
    g.dot(x + 0.22, b, 0.5, 0.09, '#FF5A3C');
    g.dot(x + 0.93, b, 0.5, 0.09, '#FF5A3C');
  }
}
function drawGateArm(g: Iso, x: number, y: number, dir: 1 | -1, s: CrossingState) {
  const th = (1 - s.gate) * 1.38,
    z = 1.05,
    L = 3.5;
  g.box(x - 0.22, y - 0.22, 0, 0.44, 0.44, 1.3, '#F2B21B');
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * L,
      b = ((i + 1) / 7) * L;
    g.line(
      [[x + dir * Math.cos(th) * a, y + 0.24, z + Math.sin(th) * a], [x + dir * Math.cos(th) * b, y + 0.24, z + Math.sin(th) * b]],
      i % 2 ? '#FFFFFF' : '#E5432D',
      0.2,
      { lc: 'butt' },
    );
  }
}
function drawSignal(g: Iso, x: number, y: number, s: CrossingState) {
  g.cyl('z', x, y, 0, 0.09, 3.2, '#C6D1CD', { n: 4 });
  g.line([[x - 0.6, y + 0.1, 3.75], [x + 0.6, y + 0.1, 2.95]], '#FFFFFF', 0.2, { lc: 'butt' });
  g.line([[x - 0.6, y + 0.1, 2.95], [x + 0.6, y + 0.1, 3.75]], '#FFFFFF', 0.2, { lc: 'butt' });
  g.box(x - 0.62, y + 0.05, 2.05, 1.24, 0.14, 0.5, '#14191D');
  g.lamp(x - 0.36, y + 0.22, 2.3, 0.17, '#FF3B24', s.fa);
  g.lamp(x + 0.36, y + 0.22, 2.3, 0.17, '#FF3B24', s.fb);
  // 警鈴
  g.dot(x, y + 0.12, 4.05, 0.24, s.bell ? '#F2B21B' : '#8A979E');
  if (s.bell) {
    const ring = (s.t * 2.4) % 1;
    g.outline(g.circle('y', x, y + 0.12, 4.05, 0.32 + ring * 0.5, 22), '#F2B21B', 1.6, { so: 1 - ring });
  }
}

export const crossing: IsoScene<CrossingState> = {
  bg: '#3A3663',
  leader: '#FFFFFF',
  warm: 6.1,
  aria: tr('鐵路平交道警示與柵欄的 2.5D 動畫'),
  init: () => ({ ...crossingMachine.init(), next: 1.2 }),
  step(s, dt) {
    crossingMachine.advance(s, dt, demoControl(s, dt), true);
  },
  draw(s) {
    const D = 9.4,
      g = new Iso(23.5, 262, 106);
    g.plate(14, D, '#4E6E68', '#5A7A73');
    g.poly([[5.6, 0, 0.01], [8.8, 0, 0.01], [8.8, D, 0.01], [5.6, D, 0.01]], '#4A4B63');
    for (let y = 0.3; y < D; y += 1.1)
      if (y < 2.4 || y > 5.9)
        g.poly([[7.13, y, 0.02], [7.27, y, 0.02], [7.27, y + 0.55, 0.02], [7.13, y + 0.55, 0.02]], '#F2E6C4');
    [[5.7, 6.3], [7.3, 1.9]].forEach(([x, y]) =>
      g.poly([[x, y, 0.02], [x + 1.4, y, 0.02], [x + 1.4, y + 0.18, 0.02], [x, y + 0.18, 0.02]], '#FFFFFF', ));
    g.poly([[0, 2.9, 0.03], [14, 2.9, 0.03], [14, 5.3, 0.03], [0, 5.3, 0.03]], '#6B6480');
    for (let x = 0.3; x < 14; x += 0.7)
      g.poly([[x, 3.15, 0.05], [x + 0.28, 3.15, 0.05], [x + 0.28, 5.05, 0.05], [x, 5.05, 0.05]], '#43354A');
    g.line([[0, 3.55, 0.14], [14, 3.55, 0.14]], '#C9D2D4', 0.1);
    g.line([[0, 4.65, 0.14], [14, 4.65, 0.14]], '#C9D2D4', 0.1);
    // left tunnel
    g.box(0, 2.1, 0, 1.9, 4, 3.3, '#5E8A7C', '#7BA896');
    g.poly([[1.92, 2.85, 0], [1.92, 5.35, 0], [1.92, 5.35, 2], [1.92, 4.9, 2.6], [1.92, 3.3, 2.6], [1.92, 2.85, 2]], '#16142B');
    const cs = s.cars.slice().sort((a, b) => a.y - b.y);
    cs.filter((c) => c.y < 2.3).forEach((c) => drawCar(g, c.dir < 0 ? 7.5 : 5.85, c, D));
    drawSignal(g, 9.6, 1.7, s);
    drawGateArm(g, 5.1, 2.3, 1, s);
    cs.filter((c) => c.y >= 2.3 && c.y < 6.2).forEach((c) => drawCar(g, c.dir < 0 ? 7.5 : 5.85, c, D));
    // train
    if (s.tr != null)
      for (let i = 2; i >= 0; i--) {
        const b = Math.min(12.3, s.tr - i * 3.15),
          a = Math.max(1.93, s.tr - i * 3.15 - 3);
        if (b - a < 0.05) continue;
        const c = i === 0 ? '#E5432D' : '#F7F3E4';
        g.box(a, 3.3, 0.35, b - a, 1.6, 0.35, '#26343C');
        g.box(a, 3.2, 0.7, b - a, 1.8, 1.55, c);
        g.poly([[a, 5.01, 0.95], [b, 5.01, 0.95], [b, 5.01, 1.15], [a, 5.01, 1.15]], i === 0 ? '#F2B21B' : '#E5432D');
        const s0 = s.tr - i * 3.15 - 3;
        for (let k = 0; k < 4; k++) {
          const u = s0 + 0.35 + k * 0.62,
            v = u + 0.42;
          if (u > a && v < b)
            g.poly([[u, 5.02, 1.4], [v, 5.02, 1.4], [v, 5.02, 1.95], [u, 5.02, 1.95]], '#FFE9A8');
        }
        if (i === 0 && s.tr < 12.3) {
          g.poly([[b + 0.01, 3.4, 1.35], [b + 0.01, 4.8, 1.35], [b + 0.01, 4.8, 2.05], [b + 0.01, 3.4, 2.05]], '#26343C');
          g.dot(b, 3.6, 1, 0.13, '#FFF3CF');
          g.dot(b, 4.6, 1, 0.13, '#FFF3CF');
          g.dot(b, 4.1, 1, 0.9, '#FFF3CF', 0.18);
        }
      }
    g.box(12.2, 2.1, 0, 1.8, 4, 3.3, '#5E8A7C', '#7BA896');
    drawSignal(g, 4.7, 6.1, s);
    drawGateArm(g, 9.3, 5.9, -1, s);
    cs.filter((c) => c.y >= 6.2).forEach((c) => drawCar(g, c.dir < 0 ? 7.5 : 5.85, c, D));
    [[1.2, 7.6], [2.7, 8.5], [12.4, 7.9], [11, 0.9], [2.6, 0.8]].forEach(([x, y]) => {
      g.cyl('z', x, y, 0, 0.1, 0.5, '#5B4438', { n: 4 });
      g.cyl('z', x, y, 0.45, 0.55, 0.6, '#3E7F6B', { n: 8 });
      g.cyl('z', x, y, 1.05, 0.38, 0.55, '#4F957F', { n: 8 });
    });
    g.tag(1.95, 4.1, 2.7, -72, -64, 'train_near', s.near);
    g.tag(9.96, 1.92, 2.3, 96, 4, s.fa && s.fb ? 'flash_a + flash_b' : s.fa ? 'flash_a' : 'flash_b', s.fa || s.fb, 'warn');
    g.tag(9.6, 1.82, 4.05, 74, -38, 'bell', s.bell);
    g.tag(9.3, 6.1, 1.2, 92, 54, 'gate_down', s.down);
    return g;
  },
};
