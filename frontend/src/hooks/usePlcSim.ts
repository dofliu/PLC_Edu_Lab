import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import type { PlcVariable, SimSchemaVar, SimState, WaveSample } from '../types/plc';
import type { PlcWorkerClient } from '../worker/plcClient';
import type { Rig } from '../iso/rig';
import type { MachineFrame, StageStatus } from '../iso/machine';
import { clamp } from '../iso/engine';
import { pointsOf } from '../utils/points';
import { tr } from '../i18n';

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

export interface StepOptions {
  /** 機台不動的情況下，一次連續掃描幾次（跨日的題目用來快轉） */
  burst?: number;
  /** 連續播放：畫面照實際間隔接續，不必把多次掃描的動作拉長 */
  live?: boolean;
}

function still(machine: object, state: object): MachineFrame {
  return { machine, prev: state, next: state, at: 0, span: 0 };
}

/**
 * 虛擬 PLC 的掃描迴圈與操作盒輸入。有機台（rig）時，感測器由機台送進程式、程式的輸出再推動機台。
 * 換程式時先 suspend() 再 load()：舊程式還在路上的掃描結果會被丟棄，不會混進新題目的畫面。
 */
export function usePlcSim(clientRef: MutableRefObject<PlcWorkerClient | null>, active: boolean, rig: Rig, variables: PlcVariable[]) {
  const [schema, setSchema] = useState<SimSchemaVar[]>([]);
  const [state, setState] = useState<SimState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [inputs, setInputs] = useState<Record<string, InputValue>>({});
  const [running, setRunning] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [wave, setWave] = useState<WaveSample[]>([]);
  const [frame, setFrame] = useState<MachineFrame | null>(null);
  /** 感測器由機台送出；false 時改由操作盒手動切換 */
  const [autoSense, setAutoSense] = useState(true);

  const inputsRef = useRef(inputs);
  const loadedRef = useRef(false);
  const generation = useRef(0);
  /** 已放開、等待至少一次掃描讀到 TRUE 後才彈回的按鈕 */
  const releasing = useRef(new Set<string>());
  const pressedAt = useRef(new Map<string, number>());
  const rigRef = useRef(rig);
  rigRef.current = rig;
  const variablesRef = useRef(variables);
  variablesRef.current = variables;
  const schemaRef = useRef<SimSchemaVar[]>([]);
  const machineRef = useRef<object>({});
  /** 上一格畫面的時間，用來估計兩次掃描實際隔了多久 */
  const framedAt = useRef(0);
  const autoRef = useRef(true);
  const inputNames = useRef(new Set<string>());

  /** 機台與操作盒一起回到初始；有些題目的設定值不是從 0 開始 */
  const resetMachine = useCallback(() => {
    const { machine } = rigRef.current;
    const fresh = machine.init();
    machine.wire?.(fresh, pointsOf(schemaRef.current, variablesRef.current));
    machineRef.current = fresh;
    setFrame(still(machine, fresh));
    inputsRef.current = { ...machine.presets };
    setInputs(inputsRef.current);
  }, []);
  useEffect(resetMachine, [rig, resetMachine]);
  // 點位表一變就重新擺設備：程式還沒編譯好也看得到，改了名稱或說明也會跟上
  useEffect(() => {
    const { machine } = rigRef.current;
    if (!machine.wire) return;
    const next = structuredClone(machineRef.current);
    machine.wire(next, pointsOf(schemaRef.current, variables));
    machineRef.current = next;
    setFrame(still(machine, next));
  }, [variables]);

  const writeInputs = useCallback((patch: Record<string, InputValue>) => {
    inputsRef.current = { ...inputsRef.current, ...patch };
    setInputs(inputsRef.current);
  }, []);

  const stateRef = useRef<SimState | null>(null);
  const accept = useCallback((scans: SimState[]) => {
    stateRef.current = scans[scans.length - 1];
    setState(stateRef.current);
    setWave((prev) => [...prev, ...scans.map(toSample)].slice(-WAVE_LENGTH));
  }, []);

  const suspend = useCallback(() => {
    generation.current += 1;
    loadedRef.current = false;
    setLoaded(false);
  }, []);

  /** 換題：連同操作盒、波形與執行狀態一起回到初始 */
  const clear = useCallback(() => {
    suspend();
    schemaRef.current = [];
    setSchema([]);
    stateRef.current = null;
    setState(null);
    setError(null);
    setWave([]);
    releasing.current.clear();
    setRunning(true);
    autoRef.current = true;
    setAutoSense(true);
    resetMachine();
  }, [suspend, resetMachine]);

  const load = useCallback(
    async (code: string, scanMs: number, pfIds: string[]): Promise<boolean> => {
      const client = clientRef.current;
      if (!client) return false;
      const gen = ++generation.current;
      const res = await client.simLoad(code, scanMs, pfIds);
      if (gen !== generation.current) return false;
      if (!res.ok || !res.state) {
        setError(res.error || tr('程式還不能執行，請查看診斷。'));
        return false;
      }
      setError(null);
      schemaRef.current = res.schema || [];
      setSchema(schemaRef.current);
      inputNames.current = new Set(schemaRef.current.filter((v) => v.section === 'input').map((v) => v.name));
      const { machine } = rigRef.current;
      if (machine.reload || machine.wire) {
        const next = structuredClone(machineRef.current);
        machine.reload?.(next);
        machine.wire?.(next, pointsOf(schemaRef.current, variablesRef.current));
        machineRef.current = next;
        setFrame(still(machine, next));
      }
      stateRef.current = res.state;
      setState(res.state);
      setWave([toSample(res.state)]);
      loadedRef.current = true;
      setLoaded(true);
      return true;
    },
    [clientRef]
  );

  /** 機台目前送出的感測值；程式沒有宣告的點位不送 */
  const sensed = useCallback((): Record<string, InputValue> => {
    const { machine } = rigRef.current;
    return Object.fromEntries(Object.entries(machine.sense(machineRef.current)).filter(([k]) => inputNames.current.has(k)));
  }, []);

  /** 掃描 cycles 次，回傳每一次的結果；中途換程式或出錯時回傳空的 */
  const step = useCallback(
    async (cycles = 1, { burst = 1, live = false }: StepOptions = {}): Promise<SimState[]> => {
      const client = clientRef.current;
      if (!client || !loadedRef.current) return [];
      const gen = generation.current;
      const { machine } = rigRef.current;
      const from = machineRef.current;
      const sent = inputsRef.current;
      // 預設值可能包含這支程式沒有宣告的點位
      const given = Object.fromEntries(Object.entries(sent).filter(([k]) => inputNames.current.has(k)));
      const scans: SimState[] = [];
      try {
        // 每次掃描都要讓機台前進一格，感測器才跟得上
        for (let i = 0; i < cycles; i++) {
          const res = await client.simStep(burst, autoRef.current ? { ...given, ...sensed() } : given);
          if (gen !== generation.current) return [];
          if (!res.ok || !res.state) {
            if (scans.length > 0) accept(scans);
            setError(res.error || tr('掃描時發生錯誤，機台已停下。'));
            setRunning(false);
            return [];
          }
          scans.push(res.state);
          const next = structuredClone(machineRef.current);
          machine.advance(next, (res.state.scanMs / 1000) * burst, res.state.vars, autoRef.current, res.state.fbs);
          machineRef.current = next;
        }
        accept(scans);
        const next = machineRef.current;
        if (next !== from) {
          const now = performance.now();
          const gap = framedAt.current ? now - framedAt.current : 100;
          const span = live ? clamp(gap, 40, 500) : clamp(gap, 40, 250) * cycles;
          framedAt.current = now;
          setFrame({ machine, prev: from, next, at: now, span });
        }
      } catch (err) {
        if (gen !== generation.current) return [];
        setError(err instanceof Error ? err.message : String(err));
        setRunning(false);
        return [];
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
      return scans;
    },
    [clientRef, accept, writeInputs, sensed]
  );

  /** 機台現在的狀態。用最新一次掃描算，不必等畫面更新 */
  const readStatus = useCallback((): StageStatus | null => {
    const { machine } = rigRef.current;
    return stateRef.current ? machine.status(machineRef.current, stateRef.current.vars) : null;
  }, []);

  const reset = useCallback(async () => {
    const client = clientRef.current;
    if (!client || !loadedRef.current) return;
    const gen = generation.current;
    releasing.current.clear();
    const res = await client.simReset('cold');
    if (gen !== generation.current || !res.ok || !res.state) return;
    setError(null);
    stateRef.current = res.state;
    setState(res.state);
    setWave([toSample(res.state)]);
    resetMachine();
    if (!autoRef.current) writeInputs(sensed());
  }, [clientRef, resetMachine, writeInputs, sensed]);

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

  /** 切換感測器由誰送出。改手動時從目前的值接手，交還機台時清掉手動值 */
  const setAuto = useCallback(
    (auto: boolean) => {
      autoRef.current = auto;
      setAutoSense(auto);
      if (!auto) {
        writeInputs(sensed());
        return;
      }
      const rest = { ...inputsRef.current };
      rigRef.current.machine.sensors.forEach((name) => delete rest[name]);
      inputsRef.current = rest;
      setInputs(rest);
    },
    [writeInputs, sensed]
  );

  // 依題目的掃描週期推進，讓模擬時間與真實時間一致；跨日的題目由機台決定快轉幾倍
  const pace = rig.machine.pace;
  const tickMs = pace?.tickMs ?? state?.scanMs ?? 100;
  /** 這一刻每次更新要掃描幾次 */
  const paceNow = useCallback(() => (pace ? pace.cycles(machineRef.current) : 1), [pace]);
  useEffect(() => {
    if (!active || !running || !loaded) return;
    let alive = true;
    let timer = 0;
    const loop = async () => {
      const t0 = performance.now();
      await step(1, { burst: paceNow() });
      if (alive) timer = window.setTimeout(loop, Math.max(MIN_LOOP_MS, tickMs - (performance.now() - t0)));
    };
    timer = window.setTimeout(loop, tickMs);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [active, running, loaded, tickMs, paceNow, step]);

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
    /** 機台與操作盒回到初始，程式不重來 */
    rewind: resetMachine,
    tickMs,
    paceNow,
    readStatus,
    setInput,
    press,
    release,
    frame: frame && frame.machine === rig.machine ? frame : null,
    sensors: rig.machine.sensors,
    autoSense,
    setAutoSense: setAuto,
  };
}

export type PlcSim = ReturnType<typeof usePlcSim>;
