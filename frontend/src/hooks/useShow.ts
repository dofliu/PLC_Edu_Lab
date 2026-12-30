import { useCallback, useEffect, useRef, useState } from 'react';
import { BUILD_MS } from '../components/IsoStage';
import { Trace, direct, type Director, type ShowStep } from '../iso/show';
import type { PlcSim } from './usePlcSim';
import { inSource } from '../i18n';

/** 組裝完成後停一下，讓人看清楚題名再開演 */
const TITLE_MS = 700;
const MIN_LOOP_MS = 16;

export type ShowPhase = 'enter' | 'play' | 'end';

/**
 * 過關動畫的播放器：用工作台同一個掃描迴圈執行學生的程式，由導演決定何時按哪個按鈕。
 * 開始前會把 PLC 和機台都重置，所以每次看到的都是從頭跑起。
 */
export function useShow(sim: PlcSim, steps: readonly ShowStep[]) {
  const [take, setTake] = useState(0);
  const [phase, setPhase] = useState<ShowPhase>('enter');
  const [buildAt, setBuildAt] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState<1 | 2>(1);
  const [index, setIndex] = useState(0);
  const [rate, setRate] = useState(1);

  const simRef = useRef(sim);
  simRef.current = sim;
  const directorRef = useRef<Director>(direct(steps));
  const traceRef = useRef(new Trace([]));

  // 每次開演：重置 PLC 與機台 → 組裝進場 → 開始操作
  useEffect(() => {
    let alive = true;
    let timer = 0;
    setPhase('enter');
    setPlaying(true);
    setIndex(0);
    setRate(1);
    simRef.current.setAutoSense(true);
    void simRef.current.reset().then(() => {
      if (!alive) return;
      directorRef.current = direct(steps);
      traceRef.current = new Trace(simRef.current.schema);
      setBuildAt(performance.now());
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      timer = window.setTimeout(() => setPhase('play'), still ? TITLE_MS : BUILD_MS + TITLE_MS);
    });
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [take, steps]);

  const failed = Boolean(sim.error);
  const { tickMs } = sim;
  useEffect(() => {
    if (phase !== 'play' || !playing || failed) return;
    let alive = true;
    let timer = 0;
    const loop = async () => {
      const t0 = performance.now();
      const director = directorRef.current;
      const trace = traceRef.current;
      const player = simRef.current;
      const pace = director.speed * speed;
      const scans = Math.max(1, Math.round(pace));
      for (const [name, value] of Object.entries(director.cue() ?? {})) player.setInput(name, value);
      const burst = player.paceNow();
      const states = await player.step(scans, { burst, live: true });
      if (states.length > 0) {
        const tick = tickMs / 1000;
        states.forEach((s) => trace.record(s, tick, burst));
        const now = director.index;
        const status = inSource(() => player.readStatus()); // 劇本的 until 用中文原文比對，兩種語言走同一條路
        director.advance(tick * states.length, status ? [status.text] : []);
        if (director.done || director.index !== now) trace.cut();
        setIndex(director.index);
        setRate(director.done ? 1 : director.rate);
        if (director.done) {
          setPhase('end');
          return;
        }
      }
      if (alive) timer = window.setTimeout(loop, Math.max(MIN_LOOP_MS, tickMs / Math.min(1, pace) - (performance.now() - t0)));
    };
    timer = window.setTimeout(loop, 0);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [phase, playing, speed, failed, tickMs]);

  return {
    phase,
    playing,
    setPlaying,
    speed,
    setSpeed,
    /** 正在演第幾步，從 0 開始 */
    index,
    /** 劇本要求的倍率，不含使用者選的 2 倍速 */
    rate,
    buildAt,
    trace: traceRef.current,
    replay: useCallback(() => setTake((n) => n + 1), []),
  };
}
