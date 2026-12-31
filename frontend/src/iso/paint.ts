/** 把 Iso 產生的面、文字與訊號標籤畫到 canvas */
import { clamp, type Iso, type Tag } from './engine';

export const BASE_W = 640;
export const BASE_H = 420;
const INK = '#14191D';

/** 進場時一個面從多高的地方落下（畫面單位） */
const DROP = 60;

/**
 * built 小於 1 是組裝中：照繪製順序（地板、後面、前面）一片片落到定位。
 */
export function drawFaces(ctx: CanvasRenderingContext2D, g: Iso, built = 1) {
  ctx.lineJoin = 'round';
  const total = g.faces.length;
  /** 第 i 個面到定位的程度，0 還沒出現、1 已經就定位 */
  const landed = (i: number) => (built >= 1 ? 1 : clamp((built - (0.7 * i) / total) / 0.3, 0, 1));
  const place = (u: number, draw: () => void) => {
    if (u >= 1) return draw();
    if (u <= 0) return;
    ctx.save();
    ctx.translate(0, -DROP * (1 - u) ** 3);
    draw();
    ctx.restore();
  };
  let next = 0;
  const textsUpTo = (n: number) => {
    for (; next < g.texts.length && g.texts[next].after <= n; next++) {
      const t = g.texts[next];
      if (landed(t.after) < 1) continue;
      ctx.save();
      ctx.globalAlpha = 1;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.transform(...t.m);
      ctx.fillStyle = t.fill;
      ctx.font = `700 ${t.size}px Barlow, 'Noto Sans TC', sans-serif`;
      ctx.fillText(t.text, 0, 0);
      ctx.restore();
    }
  };
  g.faces.forEach((f, i) => {
    textsUpTo(i);
    const path = new Path2D(f.d);
    const u = landed(i);
    const fade = Math.min(1, u * 2.5);
    place(u, () => {
      if (f.fill) {
        ctx.globalAlpha = f.fillOpacity * fade;
        ctx.fillStyle = f.fill;
        ctx.fill(path);
      }
      if (f.stroke) {
        ctx.globalAlpha = f.strokeOpacity * fade;
        ctx.strokeStyle = f.stroke;
        ctx.lineWidth = f.width;
        ctx.lineCap = f.cap;
        ctx.setLineDash(f.dash);
        ctx.lineDashOffset = f.dashOffset;
        ctx.stroke(path);
      }
    });
  });
  textsUpTo(g.faces.length);
  ctx.globalAlpha = 1;
  ctx.setLineDash([]);
}

export interface TagBox {
  tag: Tag;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 標籤之間至少留的空隙 */
const GAP = 3;
/** 標籤最多可以佔畫面的比例 */
const CROWDED = 0.1;

/**
 * 決定標籤位置。字級以實際螢幕像素計，畫面縮小時字不會跟著變得看不見；unit 是一個螢幕像素等於幾個畫面單位。
 * 標籤會互相讓開，也會讓開左下角的狀態文字（corner 是它的寬高，單位為螢幕像素）。
 */
export function placeTags(ctx: CanvasRenderingContext2D, tags: Tag[], vw: number, vh: number, unit: number, corner?: [number, number]): TagBox[] {
  const fs = clamp(12 * unit, 11, 21);
  const spread = Math.max(1, fs / 15);
  ctx.font = `700 ${fs}px 'JetBrains Mono', 'Noto Sans TC', monospace`;
  const [left, right] = [(BASE_W - vw) / 2 + 6, (BASE_W + vw) / 2 - 6];
  const [top, bottom] = [(BASE_H - vh) / 2 + 6, (BASE_H + vh) / 2 - 6];
  const keep = (b: TagBox) => {
    b.x = clamp(b.x, left + b.w / 2, right - b.w / 2);
    b.y = clamp(b.y, top + b.h / 2, bottom - b.h / 2);
    if (!corner) return;
    const [w, h] = [corner[0] * unit, corner[1] * unit];
    if (b.x - b.w / 2 < left + w && b.y + b.h / 2 > bottom - h) b.y = bottom - h - b.h / 2;
  };
  let boxes = tags.map((tag): TagBox => {
    const w = ctx.measureText(tag.text).width + fs * 1.1;
    return { tag, w, h: fs * 1.75, x: tag.ax + tag.dx * spread, y: tag.ay + tag.dy * spread };
  });
  // 標籤蓋掉太多畫面時，先省略不重要的
  if (boxes.reduce((sum, b) => sum + b.w * b.h, 0) > vw * vh * CROWDED) boxes = boxes.filter((b) => !b.tag.minor);
  boxes.forEach(keep);
  for (let round = 0; round < 24; round++) {
    let moved = false;
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const [a, b] = [boxes[i], boxes[j]];
        const ox = (a.w + b.w) / 2 + GAP - Math.abs(a.x - b.x);
        const oy = (a.h + b.h) / 2 + GAP - Math.abs(a.y - b.y);
        if (ox <= 0.5 || oy <= 0.5) continue;
        moved = true;
        const axis = oy <= ox ? 'y' : 'x';
        const push = (axis === 'y' ? oy : ox) / 2 + 0.3;
        const dir = a[axis] <= b[axis] ? -1 : 1;
        a[axis] += dir * push;
        b[axis] -= dir * push;
        keep(a);
        keep(b);
      }
    }
    if (!moved) break;
  }
  return boxes;
}

export function drawTags(
  ctx: CanvasRenderingContext2D,
  tags: Tag[],
  leader: string,
  vw: number,
  vh: number,
  unit: number,
  corner?: [number, number],
  /** 點位名稱 → 代表色；動作中的標籤用這個顏色（警示標籤維持紅色） */
  tint?: ReadonlyMap<string, string>
) {
  const boxes = placeTags(ctx, tags, vw, vh, unit, corner);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const fillOf = (t: Tag) => (!t.on ? '#FFFFFF' : t.tone === 'warn' ? '#D93A26' : (tint?.get(t.text) ?? (t.tone === 'info' ? '#7CCDF0' : '#2BD98F')));
  // 引線和圓點先畫完，才不會壓到別的標籤
  for (const { tag: t, x, y } of boxes) {
    ctx.strokeStyle = leader;
    ctx.lineWidth = 1.5 * unit;
    ctx.beginPath();
    ctx.moveTo(t.ax, t.ay);
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.fillStyle = fillOf(t);
    ctx.strokeStyle = INK;
    ctx.beginPath();
    ctx.arc(t.ax, t.ay, 3.5 * unit, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  for (const { tag: t, x, y, w, h } of boxes) {
    ctx.fillStyle = fillOf(t);
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x - w / 2, y - h / 2, w, h, 3.5 * unit);
    else ctx.rect(x - w / 2, y - h / 2, w, h);
    ctx.fill();
    ctx.fillStyle = t.on && t.tone === 'warn' ? '#FFFFFF' : INK;
    ctx.fillText(t.text, x, y + h * 0.03);
  }
}
