import React, { useEffect, useRef } from 'react';
import { clamp, type Iso, type Tag } from '../iso/engine';
import { blend, type MachineFrame } from '../iso/machine';
import { SCENES, rigSmooth, type SceneId } from '../iso/scenes';

interface Props {
  scene: SceneId;
  /** 給了就由外部訊號驅動機台；沒給則播放內建示範循環 */
  drive?: object;
  /** 閉迴路機台：狀態由掃描迴圈計算，這裡只負責把兩次掃描之間補成平滑動作 */
  frame?: MachineFrame | null;
  className?: string;
}

const BASE_W = 640;
const BASE_H = 420;
const FRAME_MS = 32;
const INK = '#14191D';

function drawFaces(ctx: CanvasRenderingContext2D, g: Iso) {
  ctx.lineJoin = 'round';
  for (const f of g.faces) {
    const path = new Path2D(f.d);
    if (f.fill) {
      ctx.globalAlpha = f.fillOpacity;
      ctx.fillStyle = f.fill;
      ctx.fill(path);
    }
    if (f.stroke) {
      ctx.globalAlpha = f.strokeOpacity;
      ctx.strokeStyle = f.stroke;
      ctx.lineWidth = f.width;
      ctx.lineCap = f.cap;
      ctx.setLineDash(f.dash);
      ctx.lineDashOffset = f.dashOffset;
      ctx.stroke(path);
    }
  }
  ctx.globalAlpha = 1;
  ctx.setLineDash([]);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  for (const t of g.texts) {
    ctx.save();
    ctx.transform(...t.m);
    ctx.fillStyle = t.fill;
    ctx.font = `700 ${t.size}px Barlow, 'Noto Sans TC', sans-serif`;
    ctx.fillText(t.text, 0, 0);
    ctx.restore();
  }
}

/** 標籤字級以實際螢幕像素計，畫面縮小時字不會跟著變得看不見 */
function drawTags(ctx: CanvasRenderingContext2D, tags: Tag[], leader: string, vw: number, vh: number, unit: number) {
  const fs = clamp(12 * unit, 11, 21);
  const spread = Math.max(1, fs / 15);
  ctx.font = `700 ${fs}px 'JetBrains Mono', 'Noto Sans TC', monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const cx = BASE_W / 2;
  const cy = BASE_H / 2;
  for (const t of tags) {
    const w = ctx.measureText(t.text).width + fs * 1.1;
    const h = fs * 1.75;
    const lx = clamp(t.ax + t.dx * spread, cx - vw / 2 + w / 2 + 6, cx + vw / 2 - w / 2 - 6);
    const ly = clamp(t.ay + t.dy * spread, cy - vh / 2 + h / 2 + 6, cy + vh / 2 - h / 2 - 6);
    const fill = !t.on ? '#FFFFFF' : t.tone === 'warn' ? '#D93A26' : t.tone === 'info' ? '#7CCDF0' : '#2BD98F';
    ctx.strokeStyle = leader;
    ctx.lineWidth = 1.5 * unit;
    ctx.beginPath();
    ctx.moveTo(t.ax, t.ay);
    ctx.lineTo(lx, ly);
    ctx.stroke();
    ctx.fillStyle = fill;
    ctx.strokeStyle = INK;
    ctx.beginPath();
    ctx.arc(t.ax, t.ay, 3.5 * unit, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(lx - w / 2, ly - h / 2, w, h, 3.5 * unit);
    else ctx.rect(lx - w / 2, ly - h / 2, w, h);
    ctx.fill();
    ctx.fillStyle = t.on && t.tone === 'warn' ? '#FFFFFF' : INK;
    ctx.fillText(t.text, lx, ly + fs * 0.05);
  }
}

/** 2.5D 機台舞台。大小由容器決定；離開畫面或使用者偏好減少動態時不會持續重繪。 */
export const IsoStage: React.FC<Props> = ({ scene, drive, frame, className = '' }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const driveRef = useRef(drive);
  driveRef.current = drive;
  const frameRef = useRef(frame);
  frameRef.current = frame;
  const closedLoop = frame !== undefined;
  const def = SCENES[scene];

  useEffect(() => {
    const canvas = canvasRef.current;
    const host = canvas?.parentElement;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !host || !ctx) return;

    const sim = def.init();
    if (!closedLoop) for (let i = 0; i < def.warm / 0.025; i++) def.step(sim, 0.025, driveRef.current);
    const smooth = rigSmooth(scene);

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let size = { w: 0, h: 0, dpr: 1 };
    let visible = true;
    let dirty = true;
    let last = 0;
    let drawn = 0;
    let seen: object | undefined;
    let settled = false;
    let signals = '';

    const render = () => {
      if (!size.w || !size.h) return;
      const ratio = size.w / size.h;
      const vw = ratio >= BASE_W / BASE_H ? BASE_H * ratio : BASE_W;
      const vh = vw / ratio;
      const scale = (size.w * size.dpr) / vw;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = def.bg;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(scale, 0, 0, scale, (vw - BASE_W) * 0.5 * scale, (vh - BASE_H) * 0.5 * scale);
      const f = frameRef.current;
      const u = f && f.span > 0 && !reduced.matches ? clamp((performance.now() - f.at) / f.span, 0, 1) : 1;
      settled = u >= 1;
      const g = def.draw(f ? blend(f.prev, f.next, u, smooth) : sim);
      drawFaces(ctx, g);
      drawTags(ctx, g.tags, def.leader, vw, vh, vw / size.w);
    };

    const measure = () => {
      const w = host.clientWidth;
      const h = host.clientHeight;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (w === size.w && h === size.h && dpr === size.dpr) return;
      size = { w, h, dpr };
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      render();
    };
    const ro = new ResizeObserver(measure);
    ro.observe(host);
    measure();
    // 標籤用到網頁字型，載入完成後補畫一次
    void document.fonts?.ready.then(() => (dirty = true));

    const io = new IntersectionObserver((entries) => {
      visible = entries[entries.length - 1].isIntersecting;
    });
    io.observe(host);

    let raf = requestAnimationFrame(function loop(now) {
      raf = requestAnimationFrame(loop);
      if (!visible) {
        last = now;
        return;
      }
      if (closedLoop) {
        const f = frameRef.current;
        if (!dirty && seen === f && settled) return;
        if (now - drawn < FRAME_MS) return;
        if (reduced.matches && !dirty) {
          // 減少動態：訊號有變化才換畫面，其餘每秒更新一次位置
          const sig = f ? Object.values(f.next).filter((v) => typeof (Array.isArray(v) ? v[0] : v) === 'boolean').join() : '';
          if (sig === signals && now - drawn < 1000) return;
          signals = sig;
        }
        drawn = now;
        dirty = false;
        seen = f ?? undefined;
        render();
        return;
      }
      if (reduced.matches) {
        // 減少動態：只在訊號改變時換到新狀態，不播放連續動畫
        if (!dirty && seen === driveRef.current) return;
        def.step(sim, 0, driveRef.current);
      } else {
        const dt = Math.min(0.06, (now - (last || now)) / 1000);
        last = now;
        def.step(sim, dt, driveRef.current);
        if (now - drawn < FRAME_MS) return;
      }
      drawn = now;
      dirty = false;
      seen = driveRef.current;
      render();
    });

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
    };
  }, [def, scene, closedLoop]);

  return (
    <div className={`iso-stage ${className}`} style={{ background: def.bg }}>
      <canvas ref={canvasRef} role="img" aria-label={def.aria} />
    </div>
  );
};
