/** 2.5D 工控零件庫：每個零件都以左後角或中心點定位，由各題場景組合。先畫後面的，再畫前面的。 */
import { Iso, TAU, clamp, darken, lighten, mix, type Vec3 } from './engine';

export const C = {
  ink: '#26343C',
  dark: '#3A464D',
  steel: '#5C6B73',
  silver: '#B4C4CD',
  white: '#EEF1EE',
  cream: '#F7F3E4',
  yellow: '#F2B21B',
  red: '#E5432D',
  green: '#19C37D',
  blue: '#2E6FD9',
  teal: '#2F7F95',
  wood: '#C98B52',
  water: '#2A9BD3',
  foam: '#7CCDF0',
  orange: '#E2694A',
} as const;

/** 依底板大小與物件高度，算出能完整放進舞台的比例與位置 */
export function fit(w: number, d: number, h: number): Iso {
  const half = (w + d) / 2;
  const k = Math.min(566 / ((w + d) * 0.866), 368 / (h + half + 0.6));
  return new Iso(k, 320 - ((w - d) / 2) * 0.866 * k, 214 - ((half + 0.55 - h) / 2) * k);
}

/** 舞台配色：背景、標籤引線、底板、格線 */
export const T = {
  teal: { bg: '#1B5660', leader: '#FFFFFF', floor: '#DCE4E1', grid: '#C6D1CD' },
  yellow: { bg: '#F4B720', leader: '#14191D', floor: '#FBE7B4', grid: '#F3D78F' },
  sky: { bg: '#A8C6D8', leader: '#14191D', floor: '#E6EFF3', grid: '#D3E0E7' },
  deep: { bg: '#14506B', leader: '#FFFFFF', floor: '#3B7E97', grid: '#4A8CA4' },
  dusk: { bg: '#3A3663', leader: '#FFFFFF', floor: '#5B568B', grid: '#686399' },
  coral: { bg: '#C9563C', leader: '#FFFFFF', floor: '#F6DCD0', grid: '#EBC6B6' },
  sage: { bg: '#7FA88F', leader: '#14191D', floor: '#E4EDE3', grid: '#CFDDCF' },
  slate: { bg: '#2C3B45', leader: '#FFFFFF', floor: '#5B6C76', grid: '#687A85' },
} as const;
export type Theme = Record<'bg' | 'leader' | 'floor' | 'grid', string>;

/** 依底板大小開一個舞台並鋪好底板 */
export function stage(theme: Theme, w: number, d: number, h: number): Iso {
  const g = fit(w, d, h);
  g.plate(w, d, theme.floor, theme.grid);
  return g;
}

const ring = (ax: 'x' | 'y', x: number, y: number, z: number, u: number, v: number): Vec3 =>
  ax === 'x' ? [x, y + u, z + v] : [x + u, y, z + v];

/* ---------- 操作元件與燈號 ---------- */

/** 朝左前方的按鈕 */
export function button(g: Iso, x: number, y: number, z: number, c: string, on: boolean, r = 0.2) {
  g.cyl('y', x, y, z, r, on ? 0.08 : 0.2, on ? lighten(c, 0.3) : c, { n: 6, cap: on ? lighten(c, 0.35) : c });
  if (on) g.dot(x, y + 0.1, z, r * 2.1, c, 0.35);
}

/** 旋轉開關 */
export function selector(g: Iso, x: number, y: number, z: number, on: boolean, r = 0.24) {
  g.cyl('y', x, y, z, r, 0.1, C.ink, { n: 6 });
  const a = on ? -0.7 : 0.7;
  const p = (k: number): Vec3 => [x + Math.sin(a) * r * k, y + 0.12, z + Math.cos(a) * r * k];
  g.line([p(-0.8), p(1)], on ? '#2BD98F' : C.cream, 0.1);
}

/** 立式操作盒；回傳每顆按鈕的位置，方便拉標籤 */
export function station(g: Iso, x: number, y: number, items: { c?: string; on: boolean; knob?: boolean }[], c: string = C.yellow): Vec3[] {
  const n = items.length;
  const w = n === 1 ? 0.8 : 1.3;
  const h = n > 2 ? 0.95 : 0.62;
  g.box(x + w / 2 - 0.3, y + 0.25, 0, 0.6, 0.5, 1.15, C.steel);
  g.box(x, y, 1.15, w, 1, h, c);
  return items.map((b, i) => {
    const alone = n === 1 || (n % 2 === 1 && i === n - 1);
    const p: Vec3 = [alone ? x + w / 2 : x + 0.32 + (i % 2) * 0.66, y + 1, 1.15 + h - 0.31 - Math.floor(i / 2) * 0.42];
    if (b.knob) selector(g, ...p, b.on);
    else button(g, ...p, b.c ?? C.green, b.on);
    return [p[0], p[1] + 0.2, p[2]];
  });
}

/** 圓頂警示燈 */
export function beacon(g: Iso, x: number, y: number, z: number, c: string, on: boolean, r = 0.3) {
  g.cyl('z', x, y, z, r * 0.95, 0.14, C.ink, { n: 8 });
  g.cyl('z', x, y, z + 0.14, r, r * 1.3, on ? lighten(c, 0.12) : darken(c, 0.5), { n: 8 });
  if (on) {
    g.dot(x, y, z + 0.14 + r * 0.7, r * 3.1, c, 0.2);
    g.dot(x, y, z + 0.14 + r * 0.7, r * 1.9, c, 0.24);
  }
}

/** 塔燈，由下往上排 */
export function tower(g: Iso, x: number, y: number, z: number, segs: [string, boolean][], r = 0.26, pole = 0.4) {
  g.cyl('z', x, y, z, r * 0.4, pole, C.steel, { n: 4 });
  segs.forEach(([c, on], i) => {
    const b = z + pole + i * r * 1.8;
    g.cyl('z', x, y, b, r, r * 1.7, on ? lighten(c, 0.1) : darken(c, 0.55), { n: 7 });
    if (on) g.dot(x, y, b + r * 0.85, r * 2.6, c, 0.3);
  });
  return z + pole + segs.length * r * 1.8;
}

/** 燈泡：亮起時有光暈 */
export function bulb(g: Iso, x: number, y: number, z: number, r: number, on: boolean, c = '#FFC94D') {
  if (on) {
    g.dot(x, y, z, r * 4.2, c, 0.14);
    g.dot(x, y, z, r * 2.6, c, 0.24);
  }
  g.dot(x, y, z, r, on ? '#FFF0C2' : '#8FA0A8');
  g.dot(x, y, z, r * 0.55, on ? '#FFFFFF' : '#A9B7BD');
}

/** 顯示面板（朝左前方），每行 [文字, 顏色] */
export function panel(g: Iso, x: number, y: number, z: number, w: number, h: number, lines: [string, string?][], size = 0.4) {
  g.box(x, y - 0.16, z, w, 0.16, h, '#14191D');
  g.outline([[x + 0.06, y, z + 0.06], [x + w - 0.06, y, z + 0.06], [x + w - 0.06, y, z + h - 0.06], [x + 0.06, y, z + h - 0.06]], C.steel, 1);
  const row = h / lines.length;
  lines.forEach(([text, c], i) => g.text('y', x + w / 2, y + 0.01, z + h - row * (i + 0.5) - size * 0.36, text, size, c ?? '#FFFFFF'));
}

/** 指針錶，frac 0–1 */
export function gauge(g: Iso, x: number, y: number, z: number, r: number, frac: number, c: string = C.red) {
  g.cyl('y', x, y, z, r, 0.16, C.dark, { n: 10, cap: C.cream });
  const a = -2.2 + clamp(frac, 0, 1) * 4.4;
  g.line([[x, y + 0.18, z], [x + Math.sin(a) * r * 0.75, y + 0.18, z + Math.cos(a) * r * 0.75]], c, 0.08);
  g.dot(x, y + 0.18, z, r * 0.16, C.ink);
}

/** 電控箱：每個接觸器吸合時滑塊縮進去並亮燈；回傳每個接觸器的位置 */
export function cabinet(g: Iso, x: number, y: number, items: { label: string; on: boolean; c?: string }[], h = 3.2): Vec3[] {
  const w = items.length * 0.95 + 0.5;
  g.box(x, y, 0, w, 1.2, 0.3, C.dark);
  g.box(x, y, 0.3, w, 1.2, h, C.white);
  const Y = y + 1.2;
  g.poly([[x + 0.18, Y, 0.6], [x + w - 0.18, Y, 0.6], [x + w - 0.18, Y, h + 0.1], [x + 0.18, Y, h + 0.1]], C.ink);
  const z = 0.3 + h * 0.45;
  g.line([[x + 0.25, Y + 0.02, z + 0.45], [x + w - 0.25, Y + 0.02, z + 0.45]], '#8A979E', 0.08);
  return items.map((it, i) => {
    const cx = x + 0.3 + i * 0.95;
    g.box(cx, Y, z, 0.75, 0.28, 0.95, '#D8DEDC');
    g.box(cx + 0.18, Y + 0.28, z + 0.28, 0.4, it.on ? 0.06 : 0.2, 0.4, it.on ? (it.c ?? C.green) : C.steel);
    if (it.on) g.dot(cx + 0.38, Y + 0.36, z + 0.48, 0.55, it.c ?? C.green, 0.3);
    g.text('y', cx + 0.38, Y + 0.02, z + 1.2, it.label, 0.3, C.white);
    return [cx + 0.38, Y + 0.35, z + 0.48];
  });
}

/** 朝左前方的大型圓燈 */
export function roundLamp(g: Iso, x: number, y: number, z: number, r: number, c: string, on: boolean) {
  g.cyl('y', x, y, z, r * 1.2, 0.12, C.ink, { n: 10 });
  g.cyl('y', x, y + 0.12, z, r, 0.16, on ? c : darken(c, 0.55), { n: 10, cap: on ? lighten(c, 0.35) : darken(c, 0.5) });
  if (on) {
    g.dot(x, y + 0.3, z, r * 2.3, c, 0.18);
    g.dot(x, y + 0.3, z, r * 1.5, c, 0.2);
  }
}

/** 朝左前方的橫條，frac 0–1 */
export function bar(g: Iso, x: number, y: number, z: number, w: number, h: number, frac: number, c: string) {
  const at = (k: number, col: string, off: number) => g.poly([[x, y + off, z], [x + w * k, y + off, z], [x + w * k, y + off, z + h], [x, y + off, z + h]], col);
  at(1, '#3A464D', 0.01);
  if (frac > 0.01) at(clamp(frac, 0, 1), c, 0.02);
}

/** 接觸器同時吸合時的火花 */
export function spark(g: Iso, x: number, y: number, z: number, t: number) {
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05 + Math.floor(t * 12);
    g.line([[x, y, z], [x + Math.cos(a) * 0.9, y + 0.1, z + Math.sin(a) * 0.9]], i % 2 ? '#FFC94D' : '#FF5A3C', 0.08);
  }
}

/* ---------- 旋轉機械 ---------- */

/** 臥式馬達，軸沿 x。回傳軸端位置 */
export function motorX(g: Iso, x: number, y: number, s: number, c: string = C.teal, z0 = 0): Vec3 {
  const Y = y + 1.15 * s;
  const Z = z0 + 1.85 * s;
  g.box(x + 1.05 * s, y, z0, 3 * s, 2.3 * s, 0.35 * s, '#4A5860');
  g.box(x + 1.25 * s, y + 0.35 * s, z0 + 0.35 * s, 2.6 * s, 1.6 * s, 0.35 * s, C.dark);
  g.cyl('x', x, Y, Z, 1.14 * s, 0.7 * s, C.dark, { n: 10 });
  g.cyl('x', x + 0.7 * s, Y, Z, 1.34 * s, 3.1 * s, c, { n: 18, fin: true });
  g.cyl('x', x + 3.8 * s, Y, Z, 1.2 * s, 0.4 * s, darken(c, 0.12), { n: 12 });
  g.box(x + 1.65 * s, Y - 0.48 * s, Z + 1.25 * s, 1.2 * s, 0.95 * s, 0.42 * s, lighten(c, 0.12));
  g.cyl('x', x + 4.2 * s, Y, Z, 0.24 * s, 0.9 * s, '#C9D2D4', { n: 6 });
  return [x + 5.1 * s, Y, Z];
}

/** 輪輻飛輪，面向右前方 */
export function wheelX(g: Iso, x: number, y: number, z: number, r: number, a: number, c: string = C.yellow, w = 0.4) {
  g.cyl('x', x, y, z, r, w, c, { n: 14, cap: lighten(c, 0.12) });
  const X = x + w + 0.01;
  g.disc('x', X, y, z, r * 0.8, darken(c, 0.2));
  for (let i = 0; i < 5; i++) {
    const t = -a + (i / 5) * TAU;
    g.line([ring('x', X, y, z, 0, 0), ring('x', X, y, z, Math.cos(t) * r * 0.8, Math.sin(t) * r * 0.8)], lighten(c, 0.15), r * 0.2);
  }
  g.disc('x', X + 0.01, y, z, r * 0.24, C.ink);
  g.dot(X, y + Math.cos(-a) * r * 0.9, z + Math.sin(-a) * r * 0.9, 0.07, C.ink);
}

/** 風扇，ax 為軸向 */
export function fan(g: Iso, ax: 'x' | 'y', x: number, y: number, z: number, r: number, a: number, c: string = C.teal, blades = 4) {
  g.cyl(ax, ax === 'x' ? x - 0.25 : x, ax === 'y' ? y - 0.25 : y, z, r, 0.25, C.dark, { n: 14, cap: C.ink });
  for (let i = 0; i < blades; i++) {
    const t = -a + (i / blades) * TAU;
    const p = (k: number, o: number): Vec3 => {
      const q = ring(ax, x, y, z, Math.cos(t + o) * r * k, Math.sin(t + o) * r * k);
      q[ax === 'x' ? 0 : 1] += 0.03;
      return q;
    };
    g.poly([p(0.12, 0), p(0.88, -0.28), p(0.92, 0.25), p(0.3, 0.5)], i % 2 ? c : lighten(c, 0.16));
  }
  g.outline(g.circle(ax, x, y, z, r * 0.97, 26).map((q): Vec3 => [q[0] + (ax === 'x' ? 0.04 : 0), q[1] + (ax === 'y' ? 0.04 : 0), q[2]]), C.silver, 2);
  g.dot(ax === 'x' ? x + 0.05 : x, ax === 'y' ? y + 0.05 : y, z, r * 0.15, C.cream);
}

/** 泵浦：底座、馬達與葉輪，出口在左後端 */
export function pump(g: Iso, x: number, y: number, a: number, on: boolean, c: string = C.teal, s = 1): Vec3 {
  g.box(x, y, 0, 2.5 * s, 1.4 * s, 0.32 * s, C.ink);
  g.cyl('x', x + 0.2 * s, y + 0.7 * s, 0.98 * s, 0.4 * s, 0.5 * s, C.steel, { n: 8 });
  g.cyl('x', x + 0.7 * s, y + 0.7 * s, 0.98 * s, 0.52 * s, 1.3 * s, c, { n: 12, fin: true });
  g.cyl('x', x + 2 * s, y + 0.7 * s, 0.98 * s, 0.58 * s, 0.3 * s, on ? C.green : C.yellow, { n: 10 });
  const X = x + 2.31 * s;
  g.disc('x', X, y + 0.7 * s, 0.98 * s, 0.44 * s, C.ink);
  for (let i = 0; i < 4; i++) {
    const t = -a + (i * Math.PI) / 2;
    g.line([[X, y + 0.7 * s, 0.98 * s], [X, y + 0.7 * s + Math.cos(t) * 0.38 * s, 0.98 * s + Math.sin(t) * 0.38 * s]], C.cream, 0.11 * s);
  }
  return [x + 0.35 * s, y + 0.7 * s, 0.98 * s];
}

/** 攪拌葉：馬達在上、葉片在下，z 為葉片高度 */
export function agitator(g: Iso, x: number, y: number, z: number, top: number, a: number, r = 0.7) {
  g.line([[x, y, z], [x, y, top]], C.silver, 0.1);
  for (let i = 0; i < 2; i++) {
    const t = a + (i * Math.PI) / 2;
    g.line([[x - Math.cos(t) * r, y - Math.sin(t) * r, z], [x + Math.cos(t) * r, y + Math.sin(t) * r, z]], C.cream, 0.13);
  }
}

/* ---------- 流體 ---------- */

/** 圓形透明水槽；frac 0–1 */
export function vessel(g: Iso, X: number, Y: number, z0: number, R: number, H: number, frac: number, c: string = C.water, inner?: () => void) {
  const W = H * clamp(frac, 0, 1);
  g.cyl('z', X, Y, z0, R, H, '#0D2C3D', { n: 12, o: 0.55, open: true });
  if (W > 0.03) {
    g.cyl('z', X, Y, z0, R * 0.96, W, c, { n: 12, open: true, o: 0.92 });
    g.disc('z', X, Y, z0 + W, R * 0.96, mix(c, '#FFFFFF', 0.4));
  }
  inner?.();
  g.poly([[X - R * 0.27, Y + R * 0.97, z0], [X - R * 0.07, Y + R, z0], [X - R * 0.07, Y + R, z0 + H], [X - R * 0.27, Y + R * 0.97, z0 + H]], '#FFFFFF', 0.16);
  g.outline(g.circle('z', X, Y, z0 + H, R, 30), C.white, 3.4);
}

/** 方形透明槽；frac 0–1，inner 畫在水與前玻璃之間 */
export function basin(g: Iso, x: number, y: number, z: number, w: number, d: number, h: number, frac: number, c: string = C.water, inner?: () => void) {
  const X = x + w;
  const Y = y + d;
  const Z = z + h * clamp(frac, 0, 1);
  g.poly([[x, y, z], [X, y, z], [X, y, z + h], [x, y, z + h]], '#294552');
  g.poly([[x, y, z], [x, Y, z], [x, Y, z + h], [x, y, z + h]], '#213A46');
  g.poly([[x, y, z], [X, y, z], [X, Y, z], [x, Y, z]], '#1A2F39');
  inner?.();
  if (frac > 0.01) {
    g.poly([[x, y, Z], [X, y, Z], [X, Y, Z], [x, Y, Z]], lighten(c, 0.3), 0.72);
    g.poly([[x, Y, z], [X, Y, z], [X, Y, Z], [x, Y, Z]], c, 0.62);
    g.poly([[X, y, z], [X, Y, z], [X, Y, Z], [X, y, Z]], darken(c, 0.25), 0.68);
  }
  g.outline([[x, y, z + h], [X, y, z + h], [X, Y, z + h], [x, Y, z + h]], C.white, 3);
  g.line([[X, Y, z], [X, Y, z + h]], C.white, 0.06, { so: 0.7 });
}

/** 管線；有流動時顯示流線 */
export function pipe(g: Iso, pts: Vec3[], flowing: boolean, t: number, c: string = C.silver, w = 0.28, fluid = '#EAF8FF') {
  g.line(pts, darken(c, 0.4), w * 1.35);
  g.line(pts, c, w);
  if (flowing) g.line(pts, fluid, w * 0.42, { da: [6, 9], df: -t * 70 });
}

/** 從高處落下的水流或物料 */
export function stream(g: Iso, x: number, y: number, z1: number, z0: number, t: number, c: string = C.foam, w = 0.2) {
  g.line([[x, y, z1], [x, y, z0]], c, w, { da: [9, 5], df: -t * 90 });
}

/** 噴灑：一排落下的虛線 */
export function spray(g: Iso, x0: number, x1: number, y: number, z1: number, z0: number, t: number, c: string = C.foam, n = 6) {
  for (let i = 0; i < n; i++) {
    const x = x0 + ((x1 - x0) * (i + 0.5)) / n;
    g.line([[x, y, z1], [x + (i % 2 ? 0.12 : -0.12), y, z0]], c, 0.08, { da: [5, 7], df: -t * 110 - i * 5, so: 0.9 });
  }
}

/** 控制閥；開啟時致動器變綠。ax 為管線方向 */
export function valve(g: Iso, x: number, y: number, z: number, open: boolean, s = 1, c: string = C.green) {
  g.box(x - 0.32 * s, y - 0.32 * s, z - 0.3 * s, 0.64 * s, 0.64 * s, 0.6 * s, C.steel);
  g.cyl('z', x, y, z + 0.3 * s, 0.1 * s, 0.25 * s, C.silver, { n: 4 });
  g.cyl('z', x, y, z + 0.55 * s, 0.38 * s, 0.4 * s, open ? c : C.red, { n: 8 });
  if (open) g.dot(x, y, z + 0.75 * s, 0.8 * s, c, 0.26);
}

/* ---------- 搬運 ---------- */

/** 沿 x 的輸送帶，z 為皮帶面高度 */
export function beltX(g: Iso, x: number, y: number, len: number, w: number, z: number, travel: number, c: string = C.teal) {
  for (let i = 0; i < Math.max(2, Math.round(len / 3)); i++) {
    const lx = x + 0.4 + (i * (len - 1.1)) / Math.max(1, Math.round(len / 3) - 1);
    g.box(lx, y + 0.1, 0, 0.28, 0.24, z - 0.4, C.steel);
    g.box(lx, y + w - 0.34, 0, 0.28, 0.24, z - 0.4, C.steel);
  }
  g.box(x, y, z - 0.45, len, w, 0.45, c, C.ink);
  const off = ((travel % 0.8) + 0.8) % 0.8;
  for (let u = x + 0.05 + off; u < x + len; u += 0.8) g.line([[u, y + 0.14, z + 0.01], [u, y + w - 0.14, z + 0.01]], '#3F505A', 0.09);
  g.line([[x, y + 0.05, z + 0.04], [x + len, y + 0.05, z + 0.04]], lighten(c, 0.45), 0.08);
}

/** 紙箱，以底面中心定位 */
export function crate(g: Iso, x: number, y: number, z: number, s = 0.8, c: string = C.wood, h = s) {
  g.box(x - s / 2, y - s / 2, z, s, s, h, c);
  g.poly([[x - s * 0.1, y - s / 2, z + h + 0.005], [x + s * 0.1, y - s / 2, z + h + 0.005], [x + s * 0.1, y + s / 2, z + h + 0.005], [x - s * 0.1, y + s / 2, z + h + 0.005]], lighten(c, 0.55));
}

/** 開口的箱子；inner 畫在後壁與前壁之間 */
export function bin(g: Iso, x: number, y: number, w: number, d: number, h: number, c: string, inner?: () => void, z = 0) {
  const X = x + w;
  const Y = y + d;
  g.poly([[x, y, z], [X, y, z], [X, y, z + h], [x, y, z + h]], darken(c, 0.5));
  g.poly([[x, y, z], [x, Y, z], [x, Y, z + h], [x, y, z + h]], darken(c, 0.4));
  g.poly([[x, y, z + 0.06], [X, y, z + 0.06], [X, Y, z + 0.06], [x, Y, z + 0.06]], darken(c, 0.6));
  inner?.();
  g.poly([[x, Y, z], [X, Y, z], [X, Y, z + h], [x, Y, z + h]], darken(c, 0.08));
  g.poly([[X, y, z], [X, Y, z], [X, Y, z + h], [X, y, z + h]], darken(c, 0.34));
  g.line([[x, Y, z + h], [X, Y, z + h], [X, y, z + h]], lighten(c, 0.35), 0.08);
}

/** 光電感測柱與光束（光束沿 y） */
export function eye(g: Iso, x: number, y0: number, y1: number, z: number, on: boolean, part: 'back' | 'front') {
  const y = part === 'back' ? y0 : y1;
  g.box(x - 0.1, y - 0.1, z - 0.5, 0.2, 0.2, 1, C.ink);
  g.lamp(x, y, z + 0.58, 0.11, C.green, on);
  if (part === 'front') g.line([[x, y0, z + 0.25], [x, y1, z + 0.25]], on ? '#0FA968' : C.red, 0.06, { da: on ? [] : [4, 4] });
}

/** 氣壓缸，沿 +y 伸出；回傳推板前緣的 y */
export function pusherY(g: Iso, x: number, y: number, z: number, ext: number, stroke: number, on: boolean, w = 1.4): number {
  g.box(x - 0.5, y, z - 0.35, 1, 1.4, 0.7, C.teal);
  const head = y + 1.5 + ext * stroke;
  g.cyl('y', x, y + 1.4, z, 0.1, Math.max(0.05, head - y - 1.4), C.white, { n: 5 });
  g.box(x - w / 2, head, z - 0.4, w, 0.16, 0.8, on ? C.green : C.red);
  return head + 0.16;
}

/** 氣壓缸，沿 +x 伸出；回傳推板前緣的 x */
export function pusherX(g: Iso, x: number, y: number, z: number, ext: number, stroke: number, on: boolean, len = 1.8, w = 0.9): number {
  g.cyl('x', x, y, z, 0.42, len, C.teal, { n: 10 });
  g.cyl('x', x + len, y, z, 0.48, 0.2, C.ink, { n: 10 });
  const head = x + len + 0.3 + ext * stroke;
  g.cyl('x', x + len + 0.2, y, z, 0.12, Math.max(0.05, head - x - len - 0.2), C.white, { n: 5 });
  g.box(head, y - w / 2, z - 0.4, 0.18, w, 0.8, on ? C.green : C.red);
  return head + 0.18;
}

/** 小汽車，以車身中心定位 */
export function car(g: Iso, x: number, y: number, ax: 'x' | 'y', c: string, dir: 1 | -1 = 1, z = 0) {
  if (ax === 'x') {
    g.box(x - 0.95, y - 0.5, z + 0.2, 1.9, 1, 0.48, c);
    g.box(x - 0.5, y - 0.4, z + 0.68, 1.05, 0.8, 0.4, C.ink, lighten(c, 0.12));
  } else {
    g.box(x - 0.5, y - 0.95, z + 0.2, 1, 1.9, 0.48, c);
    g.box(x - 0.4, y - 0.5, z + 0.68, 0.8, 1.05, 0.4, C.ink, lighten(c, 0.12));
  }
  // 看得到的那一端：前進方向是車頭燈，反方向是尾燈
  const light = dir > 0 ? '#FFF3CF' : '#FF5A3C';
  [-0.3, 0.3].forEach((o) => (ax === 'x' ? g.dot(x + 0.96, y + o, z + 0.45, 0.09, light) : g.dot(x + o, y + 0.96, z + 0.45, 0.09, light)));
}

export function person(g: Iso, x: number, y: number, z = 0, c: string = C.blue, o = 1, s = 1) {
  g.cyl('z', x, y, z, 0.27 * s, s, c, { n: 6, o });
  g.dot(x, y, z + 1.32 * s, 0.29 * s, '#F0C9A4', o);
  g.dot(x, y, z + 1.42 * s, 0.27 * s, '#3A2C28', o * 0.9);
  g.dot(x + 0.1 * s, y + 0.1 * s, z + 1.34 * s, 0.22 * s, '#F0C9A4', o);
}

/* ---------- 環境 ---------- */

/** 兩面後牆 */
export function walls(g: Iso, w: number, d: number, h: number, c: string) {
  g.poly([[0, 0, 0], [w, 0, 0], [w, 0, h], [0, 0, h]], c);
  g.poly([[0, 0, 0], [0, d, 0], [0, d, h], [0, 0, h]], darken(c, 0.13));
  g.line([[0, d, h], [0, 0, h], [w, 0, h]], lighten(c, 0.35), 0.12);
}

export function tree(g: Iso, x: number, y: number, s = 1) {
  g.cyl('z', x, y, 0, 0.1 * s, 0.5 * s, '#7A5A3C', { n: 4 });
  g.cyl('z', x, y, 0.45 * s, 0.55 * s, 0.6 * s, '#3E8F6B', { n: 8 });
  g.cyl('z', x, y, 1.05 * s, 0.38 * s, 0.55 * s, '#4FA57E', { n: 8 });
}

/** 警鈴或蜂鳴器響起時的聲波 */
export function sound(g: Iso, ax: 'x' | 'y', x: number, y: number, z: number, r: number, t: number, c: string = C.yellow) {
  [0, 0.5].forEach((o) => {
    const u = (t * 1.8 + o) % 1;
    g.outline(g.circle(ax, x, y, z, r * (1 + u * 1.3), 22), c, 1.6, { so: 1 - u });
  });
}

/** 火焰 */
export function flame(g: Iso, x: number, y: number, z: number, s: number, t: number) {
  [[-0.35, 0.8, '#E5432D'], [0.3, 0.9, '#E5432D'], [0, 1.25, '#F2801B'], [-0.08, 0.75, '#FFC94D']].forEach(([o, h, c], i) => {
    const k = 1 + Math.sin(t * 9 + i * 2) * 0.14;
    const X = x + (o as number) * s;
    const H = (h as number) * s * k;
    g.poly([[X - 0.32 * s, y, z], [X + 0.32 * s, y, z], [X + 0.2 * s, y, z + H * 0.55], [X + Math.sin(t * 7 + i) * 0.1 * s, y, z + H], [X - 0.22 * s, y, z + H * 0.5]], c as string);
  });
}

/** 煙 */
export function smoke(g: Iso, x: number, y: number, z: number, t: number, h = 2.6, c = '#6B757B') {
  for (let i = 0; i < 6; i++) {
    const u = (t * 0.35 + i / 6) % 1;
    g.dot(x + Math.sin(i * 2.1 + t) * 0.3 + u * 0.4, y, z + u * h, 0.3 + u * 0.55, c, 0.5 * (1 - u));
  }
}
