import React, { useEffect, useRef } from 'react';
import { clamp, type IsoScene } from '../iso/engine';
import { BASE_H, BASE_W, drawFaces, drawTags } from '../iso/paint';
import { blend, type MachineFrame } from '../iso/machine';
import type { Rig } from '../iso/rig';
import { SCENES, type SceneId } from '../iso/scenes';

interface Props {
  /** 內建場景；和 rig 擇一 */
  scene?: SceneId;
  /** 給了就由外部訊號驅動機台；沒給則播放內建示範循環 */
  drive?: object;
  /** 閉迴路機台：狀態由掃描迴圈計算，這裡只負責把兩次掃描之間補成平滑動作 */
  rig?: Rig;
  frame?: MachineFrame | null;
  /** 組裝進場的開始時間（performance.now()）；0 表示機台直接就定位 */
  buildAt?: number;
  /** 是否標示點位名稱 */
  labels?: boolean;
  /** 點位名稱 → 代表色，動作中的標籤照這個顏色畫 */
  tint?: ReadonlyMap<string, string>;
  className?: string;
}

const FRAME_MS = 32;
/** 組裝進場的長度 */
export const BUILD_MS = 1500;
/** 工作台左下角的狀態文字大約佔的寬高（螢幕像素），標籤不要蓋到它 */
const STATUS_AREA: [number, number] = [220, 34];

/** 2.5D 機台舞台。大小由容器決定；離開畫面或使用者偏好減少動態時不會持續重繪。 */
export const IsoStage: React.FC<Props> = ({ scene = 'motor', drive, rig, frame, buildAt = 0, labels = true, tint, className = '' }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const driveRef = useRef(drive);
  driveRef.current = drive;
  const frameRef = useRef(frame);
  frameRef.current = frame;
  const buildRef = useRef(buildAt);
  buildRef.current = buildAt;
  const labelsRef = useRef(labels);
  labelsRef.current = labels;
  const tintRef = useRef(tint);
  tintRef.current = tint;
  const def = rig?.view ?? SCENES[scene];

  useEffect(() => {
    const canvas = canvasRef.current;
    const host = canvas?.parentElement;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !host || !ctx) return;

    const demo = rig ? null : (def as IsoScene<object, object>);
    const sim: object = rig ? rig.machine.init() : demo!.init();
    if (demo) for (let i = 0; i < demo.warm / 0.025; i++) demo.step(sim, 0.025, driveRef.current);

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let size = { w: 0, h: 0, dpr: 1 };
    let visible = true;
    let dirty = true;
    let last = 0;
    let drawn = 0;
    let seen: object | undefined;
    let settled = false;
    let signals = '';
    let builtFrom = 0;
    let labelled = labelsRef.current;

    const render = () => {
      if (!size.w || !size.h) return;
      const ratio = size.w / size.h;
      const vw = ratio >= BASE_W / BASE_H ? BASE_H * ratio : BASE_W;
      const vh = vw / ratio;
      const scale = (size.w * size.dpr) / vw;
      const f = frameRef.current;
      const u = f && f.span > 0 && !reduced.matches ? clamp((performance.now() - f.at) / f.span, 0, 1) : 1;
      const built = buildRef.current && !reduced.matches ? clamp((performance.now() - buildRef.current) / BUILD_MS, 0, 1) : 1;
      settled = u >= 1 && built >= 1;
      const g = def.draw(f ? blend(f.prev, f.next, u, rig!.machine.smooth) : sim);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = g.sky ?? def.bg;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(scale, 0, 0, scale, (vw - BASE_W) * 0.5 * scale, (vh - BASE_H) * 0.5 * scale);
      drawFaces(ctx, g, built);
      // 零件都到定位後才標上點位
      if (built >= 1 && labelsRef.current) drawTags(ctx, g.tags, def.leader, vw, vh, vw / size.w, rig && STATUS_AREA, tintRef.current);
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
      if (!demo) {
        const f = frameRef.current;
        if (builtFrom !== buildRef.current || labelled !== labelsRef.current) {
          builtFrom = buildRef.current;
          labelled = labelsRef.current;
          dirty = true;
        }
        if (!dirty && seen === f && settled) return;
        if (now - drawn < FRAME_MS) return;
        if (reduced.matches && !dirty) {
          // 減少動態：訊號有變化才換畫面，其餘每秒更新一次位置
          const booleans = (state: object) =>
            Object.values(state)
              .filter((v) => typeof (Array.isArray(v) ? v[0] : v) === 'boolean')
              .join();
          const sig = f ? (rig!.machine.signature?.(f.next) ?? booleans(f.next)) : '';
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
        demo.step(sim, 0, driveRef.current);
      } else {
        const dt = Math.min(0.06, (now - (last || now)) / 1000);
        last = now;
        demo.step(sim, dt, driveRef.current);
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
  }, [def, rig]);

  return (
    <div className={`iso-stage ${className}`} style={{ background: def.bg }}>
      <canvas ref={canvasRef} role="img" aria-label={def.aria} />
    </div>
  );
};
