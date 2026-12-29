/** L-04 鐵路平交道：列車接近時閃燈、2 秒後放下柵欄，車輛自動停讓。 */
import { Iso, clamp, lighten, type IsoScene } from '../engine';

interface Car {
  y: number;
  dir: 1 | -1;
  c: string;
}

interface CrossingState {
  t: number;
  /** 車頭位置；null 代表目前沒有列車 */
  tr: number | null;
  sp: number;
  near: boolean;
  down: boolean;
  d: number;
  bl: number;
  alt: boolean;
  gate: number;
  cars: Car[];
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
  g.lamp(x - 0.36, y + 0.22, 2.3, 0.17, '#FF3B24', s.near && s.alt);
  g.lamp(x + 0.36, y + 0.22, 2.3, 0.17, '#FF3B24', s.near && !s.alt);
}

export const crossing: IsoScene<CrossingState> = {
  bg: '#3A3663',
  leader: '#FFFFFF',
  warm: 6.1,
  aria: '鐵路平交道警示與柵欄的 2.5D 動畫',
  init: () => ({
    t: 0,
    tr: null,
    sp: 1.2,
    near: false,
    down: false,
    d: 0,
    bl: 0,
    alt: false,
    gate: 0,
    cars: [
      { y: 9.6, dir: -1, c: '#F2B21B' },
      { y: 0.4, dir: 1, c: '#7CCDF0' },
      { y: 12.6, dir: -1, c: '#F7F3E4' },
    ],
  }),
  step(s, dt) {
    s.t += dt;
    s.sp -= dt;
    if (s.sp <= 0 && s.tr == null) {
      s.tr = -17;
      s.sp = 15;
    }
    if (s.tr != null) {
      s.tr += dt * 5.2;
      if (s.tr > 13 + 11) s.tr = null;
    }
    s.near = s.tr != null && s.tr < 12.4 + 9.4;
    if (s.near) {
      s.d += dt;
      s.bl += dt;
      if (s.bl > 0.5) {
        s.bl = 0;
        s.alt = !s.alt;
      }
    } else {
      s.d = 0;
      s.bl = 0;
      s.alt = false;
    }
    s.down = s.near && s.d >= 2;
    s.gate = clamp(s.gate + (s.down ? dt / 0.9 : -dt / 0.9), 0, 1);
    s.cars.forEach((c) => {
      const stop = c.dir < 0 ? 7.3 : 1.1,
        clear = !s.near && s.gate < 0.3;
      let v = 2.6;
      if (!clear && (c.dir < 0 ? c.y >= stop - 0.05 : c.y <= stop + 0.05)) v = Math.min(v, Math.abs(c.y - stop) * 2.4);
      s.cars.forEach((o) => {
        if (o !== c && o.dir === c.dir) {
          const g = (o.y - c.y) * c.dir;
          if (g > 0 && g < 2.7) v = Math.min(v, Math.max(0, (g - 2.1) * 2.4));
        }
      });
      c.y += v * dt * c.dir;
      if (c.dir < 0 && c.y < -2.2) c.y = 12.4 + (c.c === '#F7F3E4' ? 2.6 : 0);
      if (c.dir > 0 && c.y > 12.4) c.y = -3;
    });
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
    g.tag(9.6, 1.9, 2.4, 84, -34, s.alt ? 'flash_a' : 'flash_b', s.near, 'warn');
    g.tag(9.3, 6.1, 1.2, 92, 54, 'gate_down', s.down);
    return g;
  },
};
