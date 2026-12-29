/** BM-05 水塔液位：低於 30% 啟泵、高於 80% 停泵的回差控制。 */
import { Iso, clamp, type IsoScene, type Vec3 } from '../engine';

interface TankState {
  t: number;
  lv: number;
  pump: boolean;
  hi: boolean;
  lo: boolean;
  a: number;
  v: number;
}

function drawHouse(g: Iso, x: number, y: number, c: string, lit: boolean) {
  g.shade(x, y, 1.5, 1.4, 1.5, 0.2);
  g.box(x, y, 0, 1.5, 1.4, 1.15, '#F7F3E4');
  g.poly([[x + 0.3, y + 1.4, 0.35], [x + 0.75, y + 1.4, 0.35], [x + 0.75, y + 1.4, 0.85], [x + 0.3, y + 1.4, 0.85]], lit ? '#FFC94D' : '#7FA6B8');
  g.poly([[x - 0.12, y + 1.52, 1.1], [x + 1.62, y + 1.52, 1.1], [x + 1.62, y + 0.7, 1.95], [x - 0.12, y + 0.7, 1.95]], c);
  g.poly([[x + 1.5, y, 1.15], [x + 1.5, y + 1.4, 1.15], [x + 1.5, y + 0.7, 1.9]], '#D8D2BE');
}

export const tank: IsoScene<TankState> = {
  bg: '#14506B',
  leader: '#FFFFFF',
  warm: 7,
  aria: '水塔液位回差控制的 2.5D 動畫',
  init: () => ({ t: 0, lv: 420, pump: true, hi: false, lo: false, a: 0, v: 0 }),
  step(s, dt) {
    s.t += dt;
    if (s.lv >= 950) s.hi = true;
    else if (s.lv < 900) s.hi = false;
    if (s.lv <= 100) s.lo = true;
    else if (s.lv > 150) s.lo = false;
    if (s.hi) s.pump = false;
    else if (s.lv < 300) s.pump = true;
    else if (s.lv > 800) s.pump = false;
    s.lv = clamp(s.lv + ((s.pump ? 128 : 0) - 56) * dt, 0, 1000);
    s.v += ((s.pump ? 1 : 0) - s.v) * Math.min(1, dt * 3);
    s.a += s.v * dt * 9;
  },
  draw(s) {
    const g = new Iso(27, 294, 122),
      X = 4.1,
      Y = 3.2,
      R = 2.25,
      z0 = 0.75,
      HH = 5,
      W = (HH * s.lv) / 1000;
    g.plate(10.8, 7.8, '#3B7E97', '#4A8CA4');
    g.shade(X - 2.2, Y - 1.8, 4.3, 3.8, 3.4, 0.22);
    g.shade(8, 2.2, 2.2, 1.4, 1.5, 0.22);
    // reservoir
    g.poly([[7.2, 0.3, 0.01], [10.5, 0.3, 0.01], [10.5, 1.8, 0.01], [7.2, 1.8, 0.01]], '#D7E3E6');
    g.poly([[7.45, 0.5, 0.02], [10.25, 0.5, 0.02], [10.25, 1.6, 0.02], [7.45, 1.6, 0.02]], '#37A5D8');
    [0, 1].forEach((i) => {
      const u = (s.t * 0.5 + i * 1.3) % 2.4;
      g.line([[7.6 + u, 0.8 + i * 0.4, 0.03], [8 + u, 0.8 + i * 0.4, 0.03]], '#B7E3F5', 0.06);
    });
    // feed pipe
    const up: Vec3[] = [[8.1, 2.5, 0.9], [7.4, 2.5, 0.9], [7.4, 2.5, 6.5], [4.6, 2.5, 6.5], [4.6, 2.5, 5.9]];
    g.cyl('z', 0.35, 4.3, 0, 0.09, 4.2, '#EEF1EE', { n: 4 });
    g.lamp(0.35, 4.3, 4.4, 0.2, '#FF5A3C', s.hi || s.lo);
    // tank
    g.cyl('z', X, Y, 0, R + 0.25, z0, '#C6D1CD', { n: 14 });
    g.cyl('z', X, Y, z0, R, HH, '#0D2C3D', { n: 14, o: 0.75, open: true });
    g.disc('z', X, Y, z0 + HH, R, '#1D4B62', 0.9);
    if (s.v > 0.1)
      g.line([[4.6, 2.5, 6.1], [4.6, 2.5, z0 + W]], '#8ED6F5', 0.2, { da: [9, 5], df: -s.t * 90, so: s.v });
    if (W > 0.05) g.cyl('z', X, Y, z0, R - 0.08, W, '#2A9BD3', { n: 14, open: true, o: 0.93 });
    g.disc('z', X, Y, z0 + W, R - 0.08, '#7CCDF0');
    const rp = (s.t * 0.8) % 1;
    if (s.v > 0.2) {
      g.outline(g.circle('z', 4.6, 2.5, z0 + W, 0.3 + rp * 0.9, 24), '#FFFFFF', 1.4, {
        so: (1 - rp) * 0.8,
      });
    }
    const arc = (z: number, r: number) => {
      const q: Vec3[] = [];
      for (let i = 0; i <= 18; i++) {
        const a = -Math.PI / 4 + (i / 18) * Math.PI;
        q.push([X + r * Math.cos(a), Y + r * Math.sin(a), z]);
      }
      return q;
    };
    g.line(arc(z0 + HH * 0.8, R), '#F2B21B', 0.09, { da: [6, 5] });
    g.line(arc(z0 + HH * 0.3, R), '#F2B21B', 0.09, { da: [6, 5] });
    g.poly([[X - 0.6, Y + 2.17, z0], [X - 0.15, Y + 2.24, z0], [X - 0.15, Y + 2.24, z0 + HH], [X - 0.6, Y + 2.17, z0 + HH]], '#FFFFFF', 0.16);
    g.outline(g.circle('z', X, Y, z0 + HH, R, 32), '#EEF1EE', 5);
    g.line(arc(z0, R + 0.02), '#EEF1EE', 0.14);
    g.line(up, '#C98B2B', 0.42);
    g.line(up, '#F2B21B', 0.3);
    if (s.v > 0.1) g.line(up, '#EAF8FF', 0.12, { da: [6, 10], df: -s.t * 80 });
    // pump
    g.box(7.9, 2, 0, 2.6, 1.5, 0.35, '#26343C');
    g.cyl('x', 8.7, 2.75, 1.05, 0.55, 1.5, '#2F7F95', { n: 12, fin: true });
    g.cyl('x', 10.2, 2.75, 1.05, 0.62, 0.3, '#F2B21B', { n: 10 });
    g.disc('x', 10.51, 2.75, 1.05, 0.46, '#26343C');
    for (let i = 0; i < 4; i++) {
      const a = -s.a + (i * Math.PI) / 2;
      g.line([[10.52, 2.75, 1.05], [10.52, 2.75 + Math.cos(a) * 0.4, 1.05 + Math.sin(a) * 0.4]], '#F7F3E4', 0.12);
    }
    // outlet and houses
    const outlets: Vec3[][] = [
      [[X - 0.4, Y + 2.3, 0.35], [X - 0.4, 6.4, 0.2], [2.2, 6.4, 0.2]],
      [[X - 0.4, 6.4, 0.2], [5.6, 6.4, 0.2]],
    ];
    outlets.forEach((q) => {
      g.line(q, '#1B4B5F', 0.34);
      g.line(q, '#8FC1CE', 0.22);
      g.line(q, '#EAF8FF', 0.09, { da: [4, 9], df: -s.t * 40 });
    });
    drawHouse(g, 0.6, 5.7, '#E2694A', true);
    drawHouse(g, 5.6, 5.7, '#D9960C', false);
    g.tag(X - 0.4, Y + 2.25, z0 + W, -104, -6, 'level ' + Math.round(s.lv), true, 'info');
    g.tag(9.5, 2.75, 1.6, 56, -48, 'pump', s.pump);
    g.tag(X + 1.9, Y + 1.2, z0 + HH * 0.8, 104, -18, '80% 停泵', false);
    g.tag(X + 1.9, Y + 1.2, z0 + HH * 0.3, 124, -34, '30% 啟動', false);
    return g;
  },
};
