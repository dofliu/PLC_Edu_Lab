/** BM-13 三層樓電梯：呼叫登記、順向停靠、開關門與乘客。 */
import { Iso, clamp, darken, type IsoScene } from '../engine';

interface Person {
  id: number;
  f: number;
  to: number;
  st: 'wait' | 'in' | 'ride' | 'out' | 'bye';
  u: number;
  k: number;
  slot: number;
  c: string;
}

interface ElevatorState {
  t: number;
  pos: number;
  door: number;
  /** 0 待機、1 上行、2 下行、3 開門 */
  st: number;
  dt3: number;
  req: number[];
  ppl: Person[];
  id: number;
  sp: number;
  cur: number;
}

function spawn(s: ElevatorState, f: number) {
  const to = [1, 2, 3].filter((x) => x !== f)[s.id % 2];
  const n = s.ppl.filter((p) => p.st === 'wait' && p.f === f).length;
  if (n < 3 && s.ppl.length < 6)
    s.ppl.push({
      id: s.id,
      f,
      to,
      st: 'wait',
      u: 0,
      k: 0,
      slot: n,
      c: ['#E5432D', '#2E6FD9', '#F2B21B', '#17A667', '#7A4FB5'][s.id % 5],
    });
  s.id++;
}
function drawPerson(g: Iso, x: number, y: number, z: number, c: string, o: number) {
  g.cyl('z', x, y, z, 0.27, 1, c, { n: 6, o });
  g.dot(x, y, z + 1.32, 0.29, '#F0C9A4', o);
  g.dot(x, y, z + 1.42, 0.27, '#3A2C28', o * 0.9);
  g.dot(x + 0.1, y + 0.1, z + 1.34, 0.22, '#F0C9A4', o);
}

export const elevator: IsoScene<ElevatorState> = {
  bg: '#A8C6D8',
  leader: '#14191D',
  warm: 6.6,
  aria: '三層樓電梯呼叫與停靠的 2.5D 動畫',
  init: () => ({ t: 0, pos: 1, door: 0, st: 0, dt3: 0, req: [0, 0, 0], ppl: [], id: 0, sp: 0.4, cur: 1 }),
  step(s, dt) {
    s.t += dt;
    s.sp -= dt;
    if (s.sp <= 0) {
      spawn(s, [3, 1, 2, 3, 2, 1][s.id % 6]);
      s.sp = 4.6;
    }
    const f = Math.round(s.pos),
      at = Math.abs(s.pos - f) < 0.012 ? f : 0;
    if (at) s.cur = at;
    s.ppl.forEach((p) => {
      if (p.st === 'wait' && !(s.st === 3 && at === p.f)) s.req[p.f - 1] = 1;
      if (p.st === 'ride' && !(s.st === 3 && at === p.to)) s.req[p.to - 1] = 1;
    });
    const R = (n: number) => s.req[n - 1];
    if (s.st === 0) {
      if (at && R(at)) s.st = 3;
      else if ((s.cur === 1 && (R(2) || R(3))) || (s.cur === 2 && R(3))) s.st = 1;
      else if ((s.cur === 3 && (R(1) || R(2))) || (s.cur === 2 && R(1))) s.st = 2;
    } else if (s.st === 1 && s.door < 0.02 && (at === 3 || (at === 2 && R(2)))) {
      s.st = 3;
      s.pos = at;
    } else if (s.st === 2 && s.door < 0.02 && (at === 1 || (at === 2 && R(2)))) {
      s.st = 3;
      s.pos = at;
    }
    if (s.st === 3) {
      s.req[at - 1] = 0;
      s.dt3 += dt;
      if (s.dt3 >= 3) {
        s.st = 0;
        s.dt3 = 0;
      }
    } else s.dt3 = 0;
    s.door = clamp(s.door + (s.st === 3 ? dt / 0.6 : -dt / 0.6), 0, 1);
    if ((s.st === 1 || s.st === 2) && s.door < 0.02) {
      const n = s.pos + (s.st === 1 ? 1 : -1) * dt * 0.62;
      const c = Math.round(n);
      s.pos = Math.abs(n - c) < 0.62 * dt ? c : n;
      if (s.pos === 1 && s.st === 2 && !R(1)) s.req[0] = 1;
      if (s.pos === 3 && s.st === 1 && !R(3)) s.req[2] = 1;
    }
    s.ppl.forEach((p) => {
      if (p.st === 'wait' && at === p.f && s.door > 0.9) p.st = 'in';
      if (p.st === 'ride' && at === p.to && s.door > 0.9) {
        p.st = 'out';
        p.u = 1;
      }
      if (p.st === 'in') {
        p.u += dt / 0.8;
        if (p.u >= 1) {
          p.u = 1;
          p.st = 'ride';
        }
      }
      if (p.st === 'out') {
        p.u -= dt / 0.8;
        if (p.u <= 0) {
          p.u = 0;
          p.st = 'bye';
        }
      }
      if (p.st === 'bye') p.k += dt / 1.2;
    });
    s.ppl = s.ppl.filter((p) => p.k < 1);
  },
  draw(s) {
    const g = new Iso(19.8, 268, 212),
      H = 3.15,
      wall = '#E2694A';
    g.plate(12.5, 5.8, '#E6EFF3', '#D3E0E7');
    g.shade(0.2, 0.2, 11.2, 2.6, 4.5, 0.12);
    g.box(0.2, 0.2, 0, 11.2, 2.6, H * 3 + 0.3, wall, '#F0F4F3');
    // roof machine room
    g.box(3.8, 0.6, H * 3 + 0.3, 3.6, 2, 1, '#F7F3E4');
    g.disc('y', 5.6, 2.62, H * 3 + 0.85, 0.42, '#26343C');
    for (let i = 0; i < 4; i++) {
      const a = s.pos * 5 + (i * Math.PI) / 2;
      g.line([[5.6, 2.64, H * 3 + 0.85], [5.6 + Math.cos(a) * 0.36, 2.64, H * 3 + 0.85 + Math.sin(a) * 0.36]], '#F2B21B', 0.09);
    }
    // facade
    const Y = 2.8;
    for (let f = 0; f < 3; f++) {
      const z = f * H;
      [0.9, 2.3].forEach((x) => {
        g.poly([[x, Y, z + 0.95], [x + 1, Y, z + 0.95], [x + 1, Y, z + 2.45], [x, Y, z + 2.45]], '#F9D9A0');
        g.poly([[x + 0.45, Y, z + 0.95], [x + 0.55, Y, z + 0.95], [x + 0.55, Y, z + 2.45], [x + 0.45, Y, z + 2.45]], '#F7F3E4');
      });
      g.poly([[8.1, Y, z + 0.12], [9.3, Y, z + 0.12], [9.3, Y, z + 2.3], [8.1, Y, z + 2.3]], '#7C2F22');
      g.text('x', 11.42, 1.5, z + 1, f + 1 + 'F', 1.5, '#FFFFFF');
    }
    g.poly([[4.2, Y, 0], [7, Y, 0], [7, Y, H * 3 + 0.3], [4.2, Y, H * 3 + 0.3]], '#38505F');
    g.line([[4.6, Y + 0.05, 0.1], [4.6, Y + 0.05, H * 3 + 0.2]], '#8A9FAC', 0.12);
    g.line([[6.6, Y + 0.05, 0.1], [6.6, Y + 0.05, H * 3 + 0.2]], '#8A9FAC', 0.12);
    [1, 2].forEach((f) => {
      g.box(0.2, Y, f * H - 0.22, 3.8, 1.7, 0.22, '#F7F3E4');
      g.glass(0.2, Y, f * H, 3.8, 1.7, 0.75, '#FFFFFF', 0.4);
    });
    // cab
    const z = (s.pos - 1) * H + 0.08,
      x0 = 4.35,
      x1 = 6.95,
      y0 = Y + 0.1,
      y1 = Y + 1.75,
      h = 2.55;
    g.shade(x0, y0, x1 - x0, y1 - y0, 0.6, 0.18);
    g.line([[5.2, y0 + 0.3, z + h], [5.2, y0 + 0.3, H * 3 + 0.7]], '#26343C', 0.06);
    g.line([[6, y0 + 0.3, z + h], [6, y0 + 0.3, H * 3 + 0.7]], '#26343C', 0.06);
    g.box(x0, y0, z - 0.12, x1 - x0, y1 - y0, 0.12, '#26343C', '#F7E3AE');
    g.poly([[x0, y0, z], [x1, y0, z], [x1, y0, z + h], [x0, y0, z + h]], '#FFF3CF');
    g.poly([[x0, y0, z], [x0, y1, z], [x0, y1, z + h], [x0, y0, z + h]], '#F3DDA2');
    const px = (p: Person) => {
      const a = 8.6 + p.slot * 0.85,
        b = 5.1 + (p.id % 3) * 0.62;
      return a + (b - a) * p.u;
    };
    s.ppl
      .filter((p) => p.st === 'ride' || (p.u > 0.45 && p.st !== 'bye'))
      .sort((a, b) => px(a) - px(b))
      .forEach((p) => drawPerson(g, px(p), 3.75, z, p.c, 1));
    const mid = (y0 + y1) / 2,
      sl = s.door * (y1 - y0) * 0.44,
      dc = s.st === 3 ? '#8FE0BC' : '#C4D2DA';
    [[y0, mid - sl], [mid + sl, y1]].forEach(([a, b]) =>
      g.poly([[x1, a, z], [x1, b, z], [x1, b, z + h], [x1, a, z + h]], darken(dc, 0.12), 0.96, '#5C6B73', 0.8),
    );
    g.poly([[x0, y1, z], [x1, y1, z], [x1, y1, z + h], [x0, y1, z + h]], '#BFE3F2', 0.28);
    g.outline([[x0, y1, z], [x1, y1, z], [x1, y1, z + h], [x0, y1, z + h]], '#F2B21B', 3.4);
    g.line([[x0 + 0.5, y1, z + 0.4], [x0 + 1.2, y1, z + 2.1]], '#FFFFFF', 0.1, { so: 0.6 });
    g.box(x0 - 0.05, y0, z + h, x1 - x0 + 0.1, y1 - y0 + 0.05, 0.28, '#F2B21B');
    // right landings
    [0, 1, 2].forEach((f) => {
      const b = f * H;
      if (f) g.box(7.15, Y, b - 0.22, 4.25, 1.7, 0.22, '#F7F3E4');
      g.box(7.35, Y, b + 1.05, 0.42, 0.12, 0.7, '#26343C');
      g.lamp(7.56, Y + 0.14, b + 1.42, 0.13, '#FFB020', !!s.req[f]);
      s.ppl
        .filter((p) => (p.f === f + 1 && (p.st === 'wait' || p.st === 'in')) || (p.to === f + 1 && (p.st === 'out' || p.st === 'bye')))
        .filter((p) => p.u <= 0.45 || p.st === 'bye')
        .sort((a, c) => px(a) - px(c))
        .forEach((p) => drawPerson(g, px(p) + p.k * 1.4, 3.75, b, p.c, 1 - p.k * 0.9));
      if (f) g.glass(7.15, Y, b, 4.25, 1.7, 0.75, '#FFFFFF', 0.36);
    });
    [[1.2, 5.1], [2.6, 5.3]].forEach(([x, y]) => {
      g.shade(x - 0.4, y - 0.4, 0.8, 0.8, 1.6, 0.12);
      g.cyl('z', x, y, 0, 0.11, 0.6, '#7A5A3C', { n: 4 });
      g.cyl('z', x, y, 0.55, 0.55, 0.55, '#3E8F6B', { n: 8 });
      g.cyl('z', x, y, 1.1, 0.4, 0.5, '#4FA57E', { n: 8 });
    });
    g.tag(7.56, 2.95, 1.42 + H * 2, 150, -34, 'call3', !!s.req[2]);
    g.tag(7.56, 2.95, 1.42 + H, 172, -6, 'call2', !!s.req[1]);
    g.tag(7.56, 2.95, 1.42, 182, 34, 'call1', !!s.req[0]);
    g.tag(x0, y1, z + 1.3, -96, -8, s.st === 1 ? 'up' : s.st === 2 ? 'down' : 'door_open', s.st !== 0);
    return g;
  },
};
