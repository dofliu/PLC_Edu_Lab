/** BM-06 輸送帶金屬件分揀：入口判別材質、佇列追蹤、推桿分流。 */
import { Iso, clamp, darken, lighten, type IsoScene } from '../engine';

interface Item {
  id: number;
  /** 是否為金屬件 */
  m: boolean;
  x: number;
  y: number;
  z: number;
}

interface ConveyorState {
  t: number;
  items: Item[];
  id: number;
  sp: number;
  belt: number;
  /** 入口到分揀口之間的材質佇列（FIFO） */
  q: boolean[];
  pe: boolean;
  pd: boolean;
  md: boolean;
  e0: boolean;
  d0: boolean;
  tp: number;
  push: boolean;
  ext: number;
  metal: number;
  plain: number;
  binM: number;
  binP: number;
}

const METAL_PATTERN = [true, false, true, false, false, true, true, false];

function drawItem(g: Iso, i: Pick<Item, 'x' | 'y' | 'z' | 'm'>) {
  if (i.m) {
    g.cyl('z', i.x, i.y, i.z, 0.44, 0.86, '#9FB2BE', { n: 8, cap: '#D5DFE4' });
    g.disc('z', i.x, i.y, i.z + 0.87, 0.27, '#B4C4CD');
  } else {
    g.box(i.x - 0.42, i.y - 0.42, i.z, 0.84, 0.84, 0.78, '#C98B52');
    g.poly(
      [
        [i.x - 0.1, i.y - 0.42, i.z + 0.785],
        [i.x + 0.1, i.y - 0.42, i.z + 0.785],
        [i.x + 0.1, i.y + 0.42, i.z + 0.785],
        [i.x - 0.1, i.y + 0.42, i.z + 0.785],
      ],
      '#F0D9B5',
    );
  }
}
function drawBin(g: Iso, x: number, y: number, w: number, d: number, c: string, n: number, m: boolean) {
  const h = 1.25;
  g.shade(x, y, w, d, 1.2, 0.14);
  g.poly([[x, y, 0], [x + w, y, 0], [x + w, y, h], [x, y, h]], darken(c, 0.5));
  g.poly([[x, y, 0], [x, y + d, 0], [x, y + d, h], [x, y, h]], darken(c, 0.4));
  g.poly([[x, y, 0.1], [x + w, y, 0.1], [x + w, y + d, 0.1], [x, y + d, 0.1]], darken(c, 0.62));
  const s = [[0.55, 0.5], [1.4, 0.55], [0.6, 1.3], [1.45, 1.35]];
  for (let i = 0; i < n; i++) drawItem(g, { x: x + s[i][0], y: y + s[i][1], z: 0.2, m });
  g.poly([[x, y + d, 0], [x + w, y + d, 0], [x + w, y + d, h], [x, y + d, h]], darken(c, 0.08));
  g.poly([[x + w, y, 0], [x + w, y + d, 0], [x + w, y + d, h], [x + w, y, h]], darken(c, 0.34));
  g.line([[x, y + d, h], [x + w, y + d, h], [x + w, y, h]], lighten(c, 0.35), 0.09);
}

export const conveyor: IsoScene<ConveyorState> = {
  bg: '#F4B720',
  leader: '#14191D',
  warm: 9.3,
  aria: '輸送帶金屬件分揀站的 2.5D 動畫',
  init: () => ({
    t: 0,
    items: [],
    id: 0,
    sp: 0,
    belt: 0,
    q: [],
    pe: false,
    pd: false,
    md: false,
    push: false,
    e0: false,
    d0: false,
    tp: 0,
    ext: 0,
    metal: 0,
    plain: 0,
    binM: 0,
    binP: 0,
  }),
  step(s, dt) {
    s.t += dt;
    const v = 2.1;
    s.belt = (s.belt + v * dt) % 0.8;
    s.sp -= dt;
    if (s.sp <= 0) {
      s.items.push({ id: s.id, m: METAL_PATTERN[s.id % 8], x: 0.7, y: 3.35, z: 1.55 });
      s.id++;
      s.sp = 1.55;
    }
    const on = s.items.filter((i) => i.y < 4.3 && i.x < 11),
      hit = (x: number) => on.some((i) => Math.abs(i.x - x) < 0.42);
    s.pe = hit(2.4);
    s.pd = hit(7.35);
    s.md = s.pe && on.some((i) => Math.abs(i.x - 2.4) < 0.42 && i.m);
    if (s.pe && !s.e0 && s.q.length < 8) s.q.push(s.md);
    if (s.pd && !s.d0 && s.q.length) {
      if (s.q.shift()) {
        s.tp = 0.5;
        s.metal++;
      } else s.plain++;
    }
    s.e0 = s.pe;
    s.d0 = s.pd;
    s.tp = Math.max(0, s.tp - dt);
    s.push = s.tp > 0;
    s.ext = clamp(s.ext + (s.push ? dt / 0.24 : -dt / 0.35), 0, 1);
    const py = 2.25 + s.ext * 2.1;
    s.items.forEach((i) => {
      if (i.y >= 4.3) {
        i.y += dt * 2.6;
        i.z = 1.55 - Math.max(0, i.y - 4.6) * 0.62;
      } else if (i.x >= 11.2) {
        i.x += dt * 2.2;
        i.z -= dt * 3;
      } else {
        i.x += v * dt;
        if (s.ext > 0.02 && i.x > 6.9 && i.x < 8.9 && py + 0.62 > i.y) i.y = py + 0.62;
      }
    });
    s.items = s.items.filter((i) => {
      const m = i.y > 6.75,
        p = i.z < 0.5 && i.x > 11;
      if (m) s.binM = Math.min(4, s.binM + 1);
      if (p) s.binP = Math.min(4, s.binP + 1);
      return !m && !p;
    });
    if (s.binM >= 4 && s.t % 9 < dt) s.binM = 1;
    if (s.binP >= 4 && s.t % 9 < dt) s.binP = 1;
  },
  draw(s) {
    const g = new Iso(25, 252, 100);
    g.plate(14.2, 8.6, '#FBE7B4', '#F3D78F');
    g.shade(0.3, 2.4, 11.2, 2, 1.4, 0.13);
    g.shade(6.9, 0.3, 2, 1.5, 1.8, 0.13);
    // pusher body
    g.box(7.1, 0.3, 0, 1.6, 1.3, 1.35, '#3D4B54');
    g.box(7.3, 0.35, 1.35, 1.2, 1.5, 0.75, '#2F7F95');
    const py = 2.25 + s.ext * 2.1;
    // conveyor
    [0.8, 4, 7.4, 10.4].forEach((x) => {
      g.box(x, 2.55, 0, 0.3, 0.25, 1.1, '#5C6B73');
      g.box(x, 4.05, 0, 0.3, 0.25, 1.1, '#5C6B73');
    });
    g.box(0.3, 2.45, 1.05, 11, 1.9, 0.45, '#2F7F95', '#26343C');
    for (let x = 0.35 + s.belt; x < 11.2; x += 0.8)
      g.line([[x, 2.6, 1.51], [x, 4.2, 1.51]], '#3F505A', 0.09);
    g.line([[0.3, 2.5, 1.55], [11.3, 2.5, 1.55]], '#8FC1CE', 0.1);
    g.text('y', 5.2, 4.36, 1.14, 'BM-06', 0.32, '#DCEFF3');
    // chute and metal bin
    g.poly([[6.8, 4.4, 1.5], [9, 4.4, 1.5], [9, 6.7, 0.75], [6.8, 6.7, 0.75]], '#B4C4CD');
    g.line([[6.8, 4.4, 1.6], [6.8, 6.6, 0.88]], '#EEF1EE', 0.12);
    const post = (x: number, y: number, on: boolean) => {
      g.box(x - 0.1, y - 0.1, 0.9, 0.2, 0.2, 1.45, '#26343C');
      g.lamp(x, y, 2.45, 0.12, '#19C37D', on);
    };
    const beam = (x: number, on: boolean) =>
      g.line(
        [[x, 2.3, 2.05], [x, 4.55, 2.05]],
        on ? '#0FA968' : '#E5432D',
        0.07,
        { da: on ? [] : [4, 4] },
      );
    post(2.4, 2.25, s.pe);
    post(7.35 - 0.6, 2.25, s.pd);
    const up = s.items.filter((i) => i.y < 4.3 && i.x < 7).sort((a, b) => a.x - b.x),
      dn = s.items.filter((i) => i.y < 4.3 && i.x >= 7).sort((a, b) => a.x - b.x),
      out = s.items.filter((i) => i.y >= 4.3);
    up.forEach((i) => drawItem(g, i));
    beam(2.4, s.pe);
    beam(6.75, s.pd);
    // metal detector arch
    g.box(2.95, 2.2, 1.5, 0.22, 0.2, 1.35, '#F7F3E4');
    g.box(2.95, 2.2, 2.85, 0.22, 2.5, 0.25, '#F7F3E4');
    g.box(2.95, 4.5, 1.1, 0.22, 0.2, 1.75, '#F7F3E4');
    g.lamp(3.06, 3.4, 3.14, 0.14, '#2E6FD9', s.md);
    g.cyl('y', 7.9, 1.85, 1.95, 0.1, Math.max(0.1, py - 1.85), '#EEF1EE', { n: 5 });
    g.box(7.1, py, 1.55, 1.6, 0.18, 0.85, s.push ? '#19C37D' : '#E5432D');
    dn.forEach((i) => drawItem(g, i));
    post(2.4, 4.6, s.pe);
    post(6.75, 4.6, s.pd);
    if (!out.length) drawBin(g, 6.8, 6.3, 2.2, 2, '#2F7F95', s.binM, true);
    else {
      drawBin(g, 6.8, 6.3, 2.2, 2, '#2F7F95', s.binM, true);
      out.forEach((i) => drawItem(g, i));
    }
    drawBin(g, 11.7, 2.3, 2.1, 2.1, '#B96B2C', s.binP, false);
    g.text('y', 7.9, 8.32, 0.45, '金屬 ' + s.metal, 0.5, '#FFFFFF');
    g.text('y', 12.75, 4.42, 0.45, '一般 ' + s.plain, 0.5, '#FFFFFF');
    g.tag(2.4, 4.6, 2.5, -84, -22, 'pe_entry', s.pe);
    g.tag(3.06, 3.4, 3.2, 26, -62, 'metal', s.md);
    g.tag(7.9, 1.1, 2.2, 44, -62, 'pusher', s.push);
    g.tag(6.75, 4.6, 2.4, -128, 34, 'pe_divert', s.pd);
    return g;
  },
};
