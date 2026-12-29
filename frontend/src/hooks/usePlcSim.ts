import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import type { SimSchemaVar, SimState, WaveSample } from '../types/plc';
import type { PlcWorkerClient } from '../worker/plcClient';

export type InputValue = boolean | number | string;

/** 波形保留的掃描次數 */
export const WAVE_LENGTH = 80;
/** 彈回式按鈕至少按住這麼久，學生才看得到它被按下 */
const MIN_PRESS_MS = 180;
const MIN_LOOP_MS = 16;

function toSample(state: SimState): WaveSample {
  const vals: Record<string, number | boolean> = {};
  for (const [k, v] of Object.entries(state.vars)) {
    if (typeof v === 'boolean' || typeof v === 'number') vals[k] = v;
  }
  return { cycle: state.cycle, timeMs: state.timeMs, vals };
}

/**
 * 虛擬 PLC 的掃描迴圈與操作盒輸入。
 * 換程式時先 suspend() 再 load()：舊程式還在路上的掃描結果會被丟棄，不會混進新題目的畫面。
 */
export function usePlcSim(clientRef: MutableRefObject<PlcWorkerClient | null>, active: boolean) {
  const [schema, setSchema] = useState<SimSchemaVar[]>([]);
  const [state, setState] = useState<SimState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [inputs, setInputs] = useState<Record<string, InputValue>>({});
  const [running, setRunning] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [wave, setWave] = useState<WaveSample[]>([]);

  const inputsRef = useRef(inputs);
  const loadedRef = useRef(false);
  const generation = useRef(0);
  /** 已放開、等待至少一次掃描讀到 TRUE 後才彈回的按鈕 */
  const releasing = useRef(new Set<string>());
  const pressedAt = useRef(new Map<string, number>());

  const writeInputs = useCallback((patch: Record<string, InputValue>) => {
    inputsRef.current = { ...inputsRef.current, ...patch };
    setInputs(inputsRef.current);
  }, []);

  const accept = useCallback((next: SimState) => {
    setState(next);
    setWave((prev) => [...prev.slice(1 - WAVE_LENGTH), toSample(next)]);
  }, []);

  const suspend = useCallback(() => {
    generation.current += 1;
    loadedRef.current = false;
    setLoaded(false);
  }, []);

  /** 換題：連同操作盒、波形與執行狀態一起回到初始 */
  const clear = useCallback(() => {
    suspend();
    setSchema([]);
    setState(null);
    setError(null);
    setWave([]);
    releasing.current.clear();
    inputsRef.current = {};
    setInputs({});
    setRunning(true);
  }, [suspend]);

  const load = useCallback(
    async (code: string, scanMs: number, pfIds: string[]): Promise<boolean> => {
      const client = clientRef.current;
      if (!client) return false;
      const gen = ++generation.current;
      const res = await client.simLoad(code, scanMs, pfIds);
      if (gen !== generation.current) return false;
      if (!res.ok || !res.state) {
        setError(res.error || '程式還不能執行，請查看診斷。');
        return false;
      }
      setError(null);
      setSchema(res.schema || []);
      setState(res.state);
      setWave([toSample(res.state)]);
      loadedRef.current = true;
      setLoaded(true);
      return true;
    },
    [clientRef]
  );

  const step = useCallback(
    async (cycles = 1) => {
      const client = clientRef.current;
      if (!client || !loadedRef.current) return;
      const gen = generation.current;
      const sent = inputsRef.current;
      try {
        const res = await client.simStep(cycles, sent);
        if (gen !== generation.current) return;
        if (!res.ok || !res.state) {
          setError(res.error || '掃描時發生錯誤，機台已停下。');
          setRunning(false);
          return;
        }
        accept(res.state);
      } catch (err) {
        if (gen !== generation.current) return;
        setError(err instanceof Error ? err.message : String(err));
        setRunning(false);
        return;
      }
      const now = performance.now();
      const back: Record<string, InputValue> = {};
      releasing.current.forEach((name) => {
        if (sent[name] === true && now - (pressedAt.current.get(name) ?? 0) >= MIN_PRESS_MS) {
          back[name] = false;
          releasing.current.delete(name);
        }
      });
      if (Object.keys(back).length > 0) writeInputs(back);
    },
    [clientRef, accept, writeInputs]
  );

  const reset = useCallback(async () => {
    const client = clientRef.current;
    if (!client || !loadedRef.current) return;
    const gen = generation.current;
    releasing.current.clear();
    inputsRef.current = {};
    setInputs({});
    const res = await client.simReset('cold');
    if (gen !== generation.current || !res.ok || !res.state) return;
    setError(null);
    setState(res.state);
    setWave([toSample(res.state)]);
  }, [clientRef]);

  const setInput = useCallback(
    (name: string, value: InputValue) => {
      releasing.current.delete(name);
      writeInputs({ [name]: value });
    },
    [writeInputs]
  );

  const press = useCallback(
    (name: string) => {
      pressedAt.current.set(name, performance.now());
      setInput(name, true);
    },
    [setInput]
  );

  const release = useCallback((name: string) => {
    if (inputsRef.current[name] === true) releasing.current.add(name);
  }, []);

  // 依題目的掃描週期推進，讓模擬時間與真實時間一致
  const scanMs = state?.scanMs ?? 100;
  useEffect(() => {
    if (!active || !running || !loaded) return;
    let alive = true;
    let timer = 0;
    const loop = async () => {
      const t0 = performance.now();
      await step(1);
      if (alive) timer = window.setTimeout(loop, Math.max(MIN_LOOP_MS, scanMs - (performance.now() - t0)));
    };
    timer = window.setTimeout(loop, scanMs);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [active, running, loaded, scanMs, step]);

  return {
    schema,
    state,
    error,
    setError,
    inputs,
    running,
    setRunning,
    loaded,
    wave,
    suspend,
    clear,
    load,
    step,
    reset,
    setInput,
    press,
    release,
  };
}

export type PlcSim = ReturnType<typeof usePlcSim>;
