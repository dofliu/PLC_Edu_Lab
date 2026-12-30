/**
 * 2.5D 等角投影繪圖引擎：把方塊、圓柱、管線等工控元件投影成 2D 面，再由 IsoStage 畫到 canvas。
 * 座標系：x 往右下、y 往左下、z 往上；所有場景都以 640×420 的虛擬畫面為基準。
 */
export const TAU = Math.PI * 2;
const COS30 = 0.8660254;

export type Vec3 = [number, number, number];
type Vec2 = [number, number];
type Axis = 'x' | 'y' | 'z';

const toRgb = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

export const mix = (a: string, b: string, t: number): string => {
  const p = toRgb(a);
  const q = toRgb(b);
  return '#' + p.map((v, i) => Math.round(v + (q[i] - v) * t).toString(16).padStart(2, '0')).join('');
};
export const darken = (c: string, t: number) => mix(c, '#0A1C2B', t);
export const lighten = (c: string, t: number) => mix(c, '#ffffff', t);
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** 凸包（用於投影陰影輪廓） */
function hull(pts: Vec2[]): Vec2[] {
  const sorted = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: Vec2, a: Vec2, b: Vec2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (arr: Vec2[]) => {
    const r: Vec2[] = [];
    arr.forEach((p) => {
      while (r.length > 1 && cross(r[r.length - 2], r[r.length - 1], p) <= 0) r.pop();
      r.push(p);
    });
    r.pop();
    return r;
  };
  return half(sorted).concat(half(sorted.reverse()));
}

export interface Stroke {
  /** 線條不透明度 */
  so?: number;
  /** 虛線樣式，例如 [6, 10] */
  da?: number[];
  /** 虛線位移（做出流動感） */
  df?: number;
  lc?: CanvasLineCap;
}

export interface Face {
  d: string;
  fill: string | null;
  fillOpacity: number;
  stroke: string | null;
  width: number;
  strokeOpacity: number;
  dash: number[];
  dashOffset: number;
  cap: CanvasLineCap;
}

export interface PlaneText {
  /** 在第幾個面之後畫，前面的物體才擋得住它 */
  after: number;
  m: [number, number, number, number, number, number];
  text: string;
  size: number;
  fill: string;
}

export type TagTone = 'ok' | 'warn' | 'info';

export interface Tag {
  ax: number;
  ay: number;
  dx: number;
  dy: number;
  text: string;
  on: boolean;
  tone: TagTone;
  /** 畫面太擠時可以省略，例如操作盒上已經有名稱的按鈕 */
  minor?: boolean;
}

interface CylOptions {
  n?: number;
  fin?: boolean;
  open?: boolean;
  o?: number;
  cap?: string;
}

export class Iso {
  readonly faces: Face[] = [];
  readonly texts: PlaneText[] = [];
  readonly tags: Tag[] = [];
  /** 天色會變的場景可以自己決定背景 */
  sky: string | null = null;

  constructor(readonly k: number, readonly ox: number, readonly oy: number) {}

  /** 3D → 畫面座標 */
  p(x: number, y: number, z: number): Vec2 {
    return [this.ox + (x - y) * COS30 * this.k, this.oy + ((x + y) * 0.5 - z) * this.k];
  }

  path(pts: Vec3[], open = false): string {
    return this.path2(pts.map((v) => this.p(...v)), open);
  }

  private path2(q: Vec2[], open = false): string {
    return 'M' + q.map((v) => v[0].toFixed(1) + ' ' + v[1].toFixed(1)).join('L') + (open ? '' : 'Z');
  }

  push(d: string, fill: string | null, fillOpacity = 1, stroke: string | null = null, width = 0, x: Stroke = {}) {
    this.faces.push({
      d,
      fill,
      fillOpacity,
      stroke,
      width,
      strokeOpacity: x.so ?? 1,
      dash: x.da ?? [],
      dashOffset: x.df ?? 0,
      cap: x.lc ?? 'butt',
    });
  }

  /** 多邊形面；不透明面會用同色細框蓋掉面與面之間的縫 */
  poly(pts: Vec3[], c: string, o?: number, stroke?: string, width?: number) {
    this.push(this.path(pts), c, o ?? 1, stroke ?? (o === undefined || o === 1 ? c : null), width ?? 0.6);
  }

  outline(pts: Vec3[], c: string, width: number, x?: Stroke) {
    this.push(this.path(pts), null, 1, c, width, x);
  }

  line(pts: Vec3[], c: string, w: number, x?: Stroke) {
    this.push(this.path(pts, true), null, 1, c, w * this.k, { lc: 'round', ...x });
  }

  dot(x: number, y: number, z: number, r: number, c: string, o = 1) {
    const [a, b] = this.p(x, y, z);
    const q = r * this.k;
    this.push(`M${(a - q).toFixed(1)} ${b.toFixed(1)}a${q} ${q} 0 1 0 ${2 * q} 0a${q} ${q} 0 1 0 ${-2 * q} 0Z`, c, o);
  }

  box(x: number, y: number, z: number, w: number, d: number, h: number, c: string, top?: string) {
    const X = x + w;
    const Y = y + d;
    const Z = z + h;
    this.poly([[x, Y, z], [X, Y, z], [X, Y, Z], [x, Y, Z]], darken(c, 0.1));
    this.poly([[X, y, z], [X, Y, z], [X, Y, Z], [X, y, Z]], darken(c, 0.34));
    this.poly([[x, y, Z], [X, y, Z], [X, Y, Z], [x, Y, Z]], top || lighten(c, 0.2));
  }

  glass(x: number, y: number, z: number, w: number, d: number, h: number, c: string, o: number) {
    const X = x + w;
    const Y = y + d;
    const Z = z + h;
    this.poly([[x, Y, z], [X, Y, z], [X, Y, Z], [x, Y, Z]], c, o);
    this.poly([[X, y, z], [X, Y, z], [X, Y, Z], [X, y, Z]], c, o * 0.8);
  }

  circle(ax: Axis, x: number, y: number, z: number, r: number, n: number, a0 = 0): Vec3[] {
    const q: Vec3[] = [];
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * TAU;
      const u = r * Math.cos(a);
      const v = r * Math.sin(a);
      q.push(ax === 'z' ? [x + u, y + v, z] : ax === 'x' ? [x, y + u, z + v] : [x + u, y, z + v]);
    }
    return q;
  }

  disc(ax: Axis, x: number, y: number, z: number, r: number, c: string, o?: number) {
    this.poly(this.circle(ax, x, y, z, r, 28), c, o);
  }

  cyl(ax: Axis, x: number, y: number, z: number, r: number, len: number, c: string, opt: CylOptions = {}) {
    const n = opt.n || 10;
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 4 + (i / n) * Math.PI;
      const b = a + Math.PI / n;
      const m = (a + b) / 2;
      const light =
        ax === 'z'
          ? 0.15 * Math.cos(m) + 0.95 * Math.sin(m)
          : ax === 'x'
            ? 0.6 * Math.cos(m) + 0.8 * Math.sin(m)
            : 0.25 * Math.cos(m) + 0.95 * Math.sin(m);
      let sh = 0.5 - 0.56 * Math.max(0, light);
      if (opt.fin && i % 2) sh += 0.2;
      const f = sh > 0 ? darken(c, sh) : lighten(c, -sh * 2.4);
      const at = (t: number, s: number): Vec3 => {
        const u = r * Math.cos(t);
        const v = r * Math.sin(t);
        return ax === 'z' ? [x + u, y + v, z + s] : ax === 'x' ? [x + s, y + u, z + v] : [x + u, y + s, z + v];
      };
      this.poly([at(a, 0), at(b, 0), at(b, len), at(a, len)], f, opt.o);
    }
    if (opt.open) return;
    if (ax === 'z') this.disc('z', x, y, z + len, r, opt.cap || lighten(c, 0.22), opt.o);
    else if (ax === 'x') this.disc('x', x + len, y, z, r, opt.cap || darken(c, 0.28), opt.o);
    else this.disc('y', x, y + len, z, r, opt.cap || darken(c, 0.08), opt.o);
  }

  shade(x: number, y: number, w: number, d: number, h: number, o = 0.18) {
    const a = -0.2 * h;
    const b = -0.62 * h;
    const q: Vec2[] = [];
    ([[x, y], [x + w, y], [x + w, y + d], [x, y + d]] as Vec2[]).forEach(([u, v]) => {
      q.push(this.p(u, v, 0));
      q.push(this.p(u + a, v + b, 0));
    });
    this.push(this.path2(hull(q)), '#071722', o);
  }

  /** 場景底板（可加格線） */
  plate(w: number, d: number, c: string, grid?: string) {
    this.box(-0.4, -0.4, -0.55, w + 0.8, d + 0.8, 0.55, c, c);
    if (!grid) return;
    let s = '';
    for (let i = 1; i < w; i += 1) s += this.path([[i, 0, 0], [i, d, 0]], true);
    for (let j = 1; j < d; j += 1) s += this.path([[0, j, 0], [w, j, 0]], true);
    this.push(s, null, 1, grid, 0.7);
  }

  /** 貼在指定平面上的字 */
  text(plane: Axis, x: number, y: number, z: number, text: string, size: number, fill: string) {
    const [a, b] = this.p(x, y, z);
    const m = plane === 'y' ? [COS30, 0.5, 0, 1] : plane === 'x' ? [COS30, -0.5, 0, 1] : [COS30, 0.5, -COS30, 0.5];
    this.texts.push({ after: this.faces.length, m: [m[0], m[1], m[2], m[3], a, b], text, size: size * this.k, fill });
  }

  /** 訊號標籤：從元件位置拉一條引線到標籤 */
  tag(x: number, y: number, z: number, dx: number, dy: number, text: string, on: boolean, tone: TagTone = 'ok') {
    const [ax, ay] = this.p(x, y, z);
    this.tags.push({ ax, ay, dx, dy, text, on, tone });
  }

  lamp(x: number, y: number, z: number, r: number, c: string, on: boolean) {
    if (on) {
      this.dot(x, y, z, r * 3.4, c, 0.16);
      this.dot(x, y, z, r * 2.1, c, 0.3);
    }
    this.dot(x, y, z, r, on ? lighten(c, 0.25) : darken(c, 0.55));
  }
}

/** 一座機台：狀態怎麼隨時間走、又怎麼畫出來。D 是外部（學生程式）給的驅動訊號。 */
export interface IsoScene<S, D = undefined> {
  bg: string;
  /** 標籤引線顏色 */
  leader: string;
  /** 先跑幾秒再顯示，讓第一個畫面就有內容 */
  warm: number;
  aria: string;
  init(): S;
  step(s: S, dt: number, drive?: D): void;
  draw(s: S): Iso;
}
