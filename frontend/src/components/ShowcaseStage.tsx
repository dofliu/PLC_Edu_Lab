import React, { useEffect, useRef, useState } from 'react';
import type { ExercisePack, LdIr, LogicNode, OutputNode, Rung, SimSchemaVar, SimState } from '../types/plc';
import {
  CLOSED_LOOP_EXERCISES,
  createPlantForExercise,
  stepPlant,
  type PlantState,
} from '../sim/plantSim';
import {
  ConveyorSortIsoStage,
  ElevatorIsoStage,
  PneumaticSeqIsoStage,
  WaterTankIsoStage,
} from './IsometricStages';
import {
  AutoDoorIsoStage,
  CarWashIsoStage,
  ParkingLotIsoStage,
  TrafficIntersectionIsoStage,
} from './IsometricStagesBatch2';
import {
  CorridorPirIsoStage,
  CrossingIsoStage,
  InspectLineIsoStage,
  MotorDolIsoStage,
  Stairs2WayIsoStage,
  VendingIsoStage,
} from './IsometricStagesBatch3';
import { TwinScene } from './TwinScenes';

interface Props {
  exercise: ExercisePack | null;
  ldIr: LdIr;
  authorMode: 'LD' | 'ST';
  simState: SimState | null;
  schema: SimSchemaVar[];
  isPreviewRef: boolean;
  onStepWithInputs: (inputs: Record<string, boolean | number | string>) => Promise<SimState | null>;
  onResetSim: () => Promise<SimState | null>;
  onExit: () => void;
}

function san(s: string) {
  return String(s || 'x').replace(/[^A-Za-z0-9_]/g, '_');
}

function readVarVal(name: string, state: SimState | null): unknown {
  if (!state) return false;
  if (name in state.vars) return state.vars[name];
  const m = name.match(/^([A-Za-z_][A-Za-z0-9_]*)\.([A-Za-z0-9_]+)$/);
  if (m) {
    const fb = state.fbs[m[1]];
    if (fb) {
      const k = m[2].toUpperCase();
      if (k === 'Q' || k === 'Q1') return Boolean(fb.Q ?? fb.Q1);
      if (k === 'ET') return fb.ET ?? 0;
      if (k === 'CV') return fb.CV ?? 0;
    }
  }
  const n = Number(name);
  if (name.trim() !== '' && !Number.isNaN(n)) return n;
  if (name.toUpperCase() === 'TRUE') return true;
  if (name.toUpperCase() === 'FALSE') return false;
  return false;
}

function evalNode(node: LogicNode, rid: string, state: SimState | null, usePf: boolean): boolean {
  if (!state) return false;
  const pf = state.pf || {};
  if (usePf && node.id) {
    const k = `__pf_${san(rid)}_${san(node.id)}`;
    if (k in pf) return Boolean(pf[k]);
  }
  if (node.kind === 'true') return true;
  if (node.kind === 'contact') {
    const v = Boolean(readVarVal(node.var, state));
    return node.op === 'NC' || node.op === 'N' ? !v : v;
  }
  if (node.kind === 'compare') {
    const l = Number(readVarVal(node.left, state));
    const r = Number(readVarVal(node.right, state));
    if (node.op === 'EQ') return l === r;
    if (node.op === 'NE') return l !== r;
    if (node.op === 'GT') return l > r;
    if (node.op === 'GE') return l >= r;
    if (node.op === 'LT') return l < r;
    if (node.op === 'LE') return l <= r;
  }
  if (node.kind === 'series') return node.items.every((it) => evalNode(it, rid, state, usePf));
  if (node.kind === 'parallel') return node.branches.some((br) => evalNode(br, rid, state, usePf));
  return false;
}

function evalOutputOn(out: OutputNode, rungPwr: boolean, state: SimState | null): boolean {
  if (!state) return false;
  if (out.kind === 'coil') {
    if (out.op === 'NORMAL') return Boolean(state.vars[out.var] ?? rungPwr);
    if (out.op === 'NEG') return !rungPwr;
    return rungPwr;
  }
  if (out.kind === 'fb') {
    const fb = state.fbs[out.instance];
    return Boolean(fb?.Q ?? fb?.Q1);
  }
  return rungPwr;
}

const MiniReadonlyLogic: React.FC<{
  node: LogicNode;
  rid: string;
  state: SimState | null;
  usePf: boolean;
}> = ({ node, rid, state, usePf }) => {
  if (node.kind === 'true') return <span className="sc-ld-wire on" />;
  if (node.kind === 'series') {
    return (
      <span className="sc-ld-series">
        {node.items.map((it, i) => (
          <React.Fragment key={it.id || i}>
            {i > 0 && <span className={`sc-ld-wire ${evalNode(node.items[i - 1], rid, state, usePf) ? 'on' : ''}`} />}
            <MiniReadonlyLogic node={it} rid={rid} state={state} usePf={usePf} />
          </React.Fragment>
        ))}
      </span>
    );
  }
  if (node.kind === 'parallel') {
    const anyOn = node.branches.some((b) => evalNode(b, rid, state, usePf));
    return (
      <span className={`sc-ld-par ${anyOn ? 'on' : ''}`}>
        {node.branches.map((br, i) => (
          <span key={br.id || i} className="sc-ld-br">
            <MiniReadonlyLogic node={br} rid={rid} state={state} usePf={usePf} />
          </span>
        ))}
      </span>
    );
  }
  if (node.kind === 'contact') {
    const on = evalNode(node, rid, state, usePf);
    const sym = node.op === 'NC' ? '|/|' : node.op === 'P' ? '|P|' : node.op === 'N' ? '|N|' : '| |';
    return (
      <span className={`sc-ld-cell ${on ? 'on' : ''}`}>
        <em>{node.var}</em>
        <b>{sym}</b>
      </span>
    );
  }
  if (node.kind === 'compare') {
    const on = evalNode(node, rid, state, usePf);
    return (
      <span className={`sc-ld-cell ${on ? 'on' : ''}`}>
        <em>{node.left}{node.op === 'GT' ? '>' : node.op === 'LT' ? '<' : '='}{node.right}</em>
        <b>| |</b>
      </span>
    );
  }
  return null;
};

/* Physical mushroom Stop / Start SVG buttons (inspired by reference screenshot) */
const PushButton3D: React.FC<{ color: 'red' | 'green'; label: string; active?: boolean; onClick: () => void }> = ({
  color,
  label,
  active,
  onClick,
}) => (
  <button type="button" className="sc-pb-wrap" onClick={onClick} title={label}>
    <svg width="46" height="36" viewBox="0 0 46 36" aria-hidden="true">
      <rect x="8" y="25" width="30" height="8" rx="2" fill="#334155" stroke="#0f172a" strokeWidth="1.5" />
      <rect x="17" y={active ? 19 : 16} width="12" height="10" fill={color === 'red' ? '#b91c1c' : '#15803d'} />
      <ellipse cx="23" cy={active ? 15 : 12} rx="16" ry="7" fill={color === 'red' ? '#ef4444' : '#22c55e'} stroke="#0f172a" strokeWidth="1.6" />
      <ellipse cx="23" cy={active ? 13.5 : 10.5} rx="11" ry="3.5" fill="#ffffff" opacity="0.28" />
    </svg>
    <span>{label}</span>
  </button>
);

export const ShowcaseStage: React.FC<Props> = ({
  exercise,
  ldIr,
  authorMode,
  simState,
  schema,
  isPreviewRef,
  onStepWithInputs,
  onResetSim,
  onExit,
}) => {
  const isClosedLoop = Boolean(exercise && CLOSED_LOOP_EXERCISES.has(exercise.exercise_id));
  const [plant, setPlant] = useState<PlantState | null>(() => createPlantForExercise(exercise?.exercise_id));
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState<1 | 2>(1);
  const [manualPending, setManualPending] = useState<Record<string, boolean | number | string>>({});

  const plantRef = useRef(plant);
  plantRef.current = plant;
  const simRef = useRef(simState);
  simRef.current = simState;
  const manualRef = useRef(manualPending);
  manualRef.current = manualPending;
  const inFlightRef = useRef(false);

  // Re-initialize plant when switching exercise
  useEffect(() => {
    const fresh = createPlantForExercise(exercise?.exercise_id);
    plantRef.current = fresh;
    setPlant(fresh);
    setManualPending({});
    manualRef.current = {};
    setPlaying(true);
  }, [exercise?.exercise_id]);

  // Closed-loop simulation tick (feeds Plant sensors -> Student's REAL VirtualPLC -> Plant actuators)
  useEffect(() => {
    if (!playing) return;
    const intervalMs = speed === 2 ? 55 : 100;
    const dtSec = 0.1; // keep 1:1 with PLC_ST scan_ms = 100ms per tick
    const id = window.setInterval(async () => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      try {
        const curPlant = plantRef.current;
        if (curPlant) {
          const { next, inputs } = stepPlant(curPlant, simRef.current?.vars || {}, dtSec);
          plantRef.current = next;
          setPlant(next);
          const st = await onStepWithInputs(inputs);
          if (st) simRef.current = st;
        } else {
          const st = await onStepWithInputs(manualRef.current);
          if (st) simRef.current = st;
        }
      } finally {
        inFlightRef.current = false;
      }
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [playing, speed, onStepWithInputs]);

  const handleReset = async () => {
    const fresh = createPlantForExercise(exercise?.exercise_id);
    plantRef.current = fresh;
    setPlant(fresh);
    setManualPending({});
    manualRef.current = {};
    const st = await onResetSim();
    if (st) simRef.current = st;
  };

  const mutatePlant = (fn: (p: PlantState) => PlantState) => {
    if (!plantRef.current) return;
    const next = fn(plantRef.current);
    plantRef.current = next;
    setPlant(next);
  };

  const inputs = schema.filter((v) => v.section === 'input');
  const outputs = schema.filter((v) => v.section === 'output');
  const rows = Math.max(inputs.length, outputs.length);
  const usePf = authorMode === 'LD' && !isPreviewRef;

  const renderControls = () => {
    if (!plant) {
      return (
        <div className="sc-ctrl-note">
          可於下方切換輸入觀察動畫（此題尚在擴充物理受控體中）。
        </div>
      );
    }
    if (plant.kind === 'conveyor_sort') {
      return (
        <div className="sc-pb-row">
          <PushButton3D color="red" label="Stop 停止" active={!plant.runCmd} onClick={() => mutatePlant((p) => (p.kind === 'conveyor_sort' ? { ...p, runCmd: false } : p))} />
          <PushButton3D color="green" label="Start 運轉" active={plant.runCmd} onClick={() => mutatePlant((p) => (p.kind === 'conveyor_sort' ? { ...p, runCmd: true } : p))} />
          <button
            className="btn btn-sm"
            onClick={() =>
              mutatePlant((p) =>
                p.kind === 'conveyor_sort'
                  ? { ...p, items: [...p.items, { id: p.nextId, pos: 0, metal: true, diverted: false, sidePos: 0 }], nextId: p.nextId + 1 }
                  : p
              )
            }
          >
            ＋ 金屬件
          </button>
          <button
            className="btn btn-sm"
            onClick={() =>
              mutatePlant((p) =>
                p.kind === 'conveyor_sort'
                  ? { ...p, items: [...p.items, { id: p.nextId, pos: 0, metal: false, diverted: false, sidePos: 0 }], nextId: p.nextId + 1 }
                  : p
              )
            }
          >
            ＋ 一般件
          </button>
          <button className="btn btn-sm" onClick={() => mutatePlant((p) => (p.kind === 'conveyor_sort' ? { ...p, resetPulse: 0.35 } : p))}>
            計數歸零
          </button>
        </div>
      );
    }
    if (plant.kind === 'pneumatic_seq') {
      return (
        <div className="sc-pb-row">
          <PushButton3D color="green" label="Start 啟動" onClick={() => mutatePlant((p) => (p.kind === 'pneumatic_seq' ? { ...p, startPulse: 0.35 } : p))} />
          <PushButton3D color="red" label="Reset 復歸" onClick={() => mutatePlant((p) => (p.kind === 'pneumatic_seq' ? { ...p, resetPulse: 0.35 } : p))} />
          <button
            className={`btn btn-sm ${plant.contMode ? 'btn-ok' : ''}`}
            onClick={() => mutatePlant((p) => (p.kind === 'pneumatic_seq' ? { ...p, contMode: !p.contMode } : p))}
          >
            {plant.contMode ? '● 連續循環 ON' : '○ 單次循環'}
          </button>
        </div>
      );
    }
    if (plant.kind === 'water_tank_ctrl') {
      return (
        <div className="sc-pb-row">
          <PushButton3D color="green" label="Auto 自動" active={plant.autoOn} onClick={() => mutatePlant((p) => (p.kind === 'water_tank_ctrl' ? { ...p, autoOn: true } : p))} />
          <PushButton3D color="red" label="Manual 停" active={!plant.autoOn} onClick={() => mutatePlant((p) => (p.kind === 'water_tank_ctrl' ? { ...p, autoOn: false } : p))} />
          <label className="sc-slider-lbl">
            <span>排水負荷 {plant.drainRate}</span>
            <input
              type="range"
              min={0}
              max={130}
              value={plant.drainRate}
              onChange={(e) => {
                const v = Number(e.target.value);
                mutatePlant((p) => (p.kind === 'water_tank_ctrl' ? { ...p, drainRate: v } : p));
              }}
            />
          </label>
          <button
            className={`btn btn-sm ${plant.forceFault ? 'btn-danger' : ''}`}
            onClick={() => mutatePlant((p) => (p.kind === 'water_tank_ctrl' ? { ...p, forceFault: !p.forceFault } : p))}
          >
            {plant.forceFault ? '修復感測器' : '模擬感測斷線'}
          </button>
        </div>
      );
    }
    if (plant.kind === 'traffic_intersection') {
      return (
        <div className="sc-pb-row">
          <PushButton3D color="green" label="Auto 號誌" active={plant.runCmd} onClick={() => mutatePlant((p) => (p.kind === 'traffic_intersection' ? { ...p, runCmd: true } : p))} />
          <PushButton3D color="red" label="夜間閃黃" active={!plant.runCmd} onClick={() => mutatePlant((p) => (p.kind === 'traffic_intersection' ? { ...p, runCmd: false } : p))} />
          <button
            className="btn btn-sm"
            onClick={() =>
              mutatePlant((p) =>
                p.kind === 'traffic_intersection'
                  ? {
                      ...p,
                      nsCars: [...p.nsCars, { id: p.nextId, pos: -4, color: '#0ea5e9' }],
                      ewCars: [...p.ewCars, { id: p.nextId + 1, pos: -4, color: '#f59e0b' }],
                      nextId: p.nextId + 2,
                    }
                  : p
              )
            }
          >
            ＋ 車流
          </button>
        </div>
      );
    }
    if (plant.kind === 'car_wash_bay') {
      return (
        <div className="sc-pb-row">
          <PushButton3D
            color="green"
            label="Start 洗車"
            onClick={() => mutatePlant((p) => (p.kind === 'car_wash_bay' ? { ...p, estopLatched: false, carPresent: true, startPulse: 0.35 } : p))}
          />
          <PushButton3D
            color="red"
            label={plant.estopLatched ? '解除急停' : 'E-Stop 急停'}
            active={plant.estopLatched}
            onClick={() => mutatePlant((p) => (p.kind === 'car_wash_bay' ? { ...p, estopLatched: !p.estopLatched } : p))}
          />
          <button
            className={`btn btn-sm ${plant.carPresent ? '' : 'btn-danger'}`}
            onClick={() => mutatePlant((p) => (p.kind === 'car_wash_bay' ? { ...p, carPresent: !p.carPresent } : p))}
          >
            {plant.carPresent ? '車輛開離中止' : '駛入車輛'}
          </button>
        </div>
      );
    }
    if (plant.kind === 'auto_door_bay') {
      return (
        <div className="sc-pb-row">
          <button
            className="btn btn-sm btn-primary"
            onClick={() => mutatePlant((p) => (p.kind === 'auto_door_bay' ? { ...p, pedHoldInZone: false, pedX: 0, pedDir: 1 } : p))}
          >
            🚶 行人通過
          </button>
          <button
            className={`btn btn-sm ${plant.pedHoldInZone ? 'btn-ok' : ''}`}
            onClick={() => mutatePlant((p) => (p.kind === 'auto_door_bay' ? { ...p, pedHoldInZone: !p.pedHoldInZone } : p))}
          >
            {plant.pedHoldInZone ? '● 站門口（防夾中）' : '防夾測試'}
          </button>
          <button
            className={`btn btn-sm ${plant.lockOn ? 'btn-danger' : ''}`}
            onClick={() => mutatePlant((p) => (p.kind === 'auto_door_bay' ? { ...p, lockOn: !p.lockOn } : p))}
          >
            {plant.lockOn ? '🔒 夜間已上鎖' : '🔓 解鎖'}
          </button>
        </div>
      );
    }
    if (plant.kind === 'parking_lot') {
      return (
        <div className="sc-pb-row">
          <button
            className="btn btn-sm btn-ok"
            onClick={() =>
              mutatePlant((p) =>
                p.kind === 'parking_lot'
                  ? { ...p, inCarX: 0, entryReq: true, inPulseDone: false, carColor: ['#ef4444', '#3b82f6', '#10b981', '#a855f7'][Math.floor(Math.random() * 4)] }
                  : p
              )
            }
          >
            🚗 車輛進場
          </button>
          <button
            className="btn btn-sm btn-primary"
            onClick={() => mutatePlant((p) => (p.kind === 'parking_lot' ? { ...p, outCarX: 0, outPulseDone: false } : p))}
          >
            🚙 車輛出場
          </button>
          <button
            className="btn btn-sm"
            onClick={() => mutatePlant((p) => (p.kind === 'parking_lot' ? { ...p, resetPulse: 0.35 } : p))}
          >
            計數歸零
          </button>
        </div>
      );
    }
    if (plant.kind === 'motor_dol') {
      return (
        <div className="sc-pb-row">
          <PushButton3D
            color="green"
            label="Start 啟動"
            active={Boolean(simState?.vars?.motor)}
            onClick={() => mutatePlant((p) => (p.kind === 'motor_dol' ? { ...p, startPulse: 0.35 } : p))}
          />
          <PushButton3D
            color="red"
            label="Stop 停止"
            onClick={() => mutatePlant((p) => (p.kind === 'motor_dol' ? { ...p, stopPulse: 0.35 } : p))}
          />
          <button
            className={`btn btn-sm ${plant.overloadLatched ? 'btn-danger' : ''}`}
            onClick={() => mutatePlant((p) => (p.kind === 'motor_dol' ? { ...p, overloadLatched: !p.overloadLatched } : p))}
          >
            {plant.overloadLatched ? '🔥 解除過載' : '⚠ 模擬過載跳脫'}
          </button>
          <button
            className="btn btn-sm btn-primary"
            onClick={() => mutatePlant((p) => (p.kind === 'motor_dol' ? { ...p, resetPulse: 0.35 } : p))}
          >
            ↺ 故障復歸 Reset
          </button>
        </div>
      );
    }
    if (plant.kind === 'vending_sim') {
      return (
        <div className="sc-pb-row">
          <button
            className="btn btn-sm"
            onClick={() =>
              mutatePlant((p) =>
                p.kind === 'vending_sim'
                  ? { ...p, coin10Pulse: 0.25, coinDropY: 0, coinLabel: '$10', demoStep: 2 }
                  : p
              )
            }
          >
            🪙 投 10 元
          </button>
          <button
            className="btn btn-sm"
            onClick={() =>
              mutatePlant((p) =>
                p.kind === 'vending_sim'
                  ? { ...p, coin50Pulse: 0.25, coinDropY: 0, coinLabel: '$50', demoStep: 2 }
                  : p
              )
            }
          >
            🪙 投 50 元
          </button>
          <PushButton3D
            color="green"
            label="購買 ($30)"
            active={Boolean(simState?.vars?.ready_lamp)}
            onClick={() => mutatePlant((p) => (p.kind === 'vending_sim' ? { ...p, buyPulse: 0.25, demoStep: 2 } : p))}
          />
          <PushButton3D
            color="red"
            label="退幣"
            onClick={() =>
              mutatePlant((p) =>
                p.kind === 'vending_sim' ? { ...p, refundPulse: 0.3, refundFlash: 0.9, demoStep: 2 } : p
              )
            }
          />
        </div>
      );
    }
    if (plant.kind === 'crossing_sim') {
      return (
        <div className="sc-pb-row">
          <PushButton3D
            color="green"
            label="發車通過"
            active={plant.trainX >= 0 && plant.trainX <= 95}
            onClick={() => mutatePlant((p) => (p.kind === 'crossing_sim' ? { ...p, trainX: 0 } : p))}
          />
          <button
            className={`btn btn-sm ${plant.autoLoop ? 'btn-ok' : ''}`}
            onClick={() => mutatePlant((p) => (p.kind === 'crossing_sim' ? { ...p, autoLoop: !p.autoLoop } : p))}
          >
            {plant.autoLoop ? '● 自動循環發車 ON' : '○ 手動發車'}
          </button>
        </div>
      );
    }
    if (plant.kind === 'inspect_line') {
      return (
        <div className="sc-pb-row">
          <button
            className="btn btn-sm btn-ok"
            onClick={() =>
              mutatePlant((p) =>
                p.kind === 'inspect_line'
                  ? { ...p, items: [...p.items, { id: p.nextId, pos: 0, defect: 'ok', rejected: false, sidePos: 0 }], nextId: p.nextId + 1 }
                  : p
              )
            }
          >
            ＋ 良品箱
          </button>
          <button
            className="btn btn-sm btn-danger"
            onClick={() =>
              mutatePlant((p) =>
                p.kind === 'inspect_line'
                  ? { ...p, items: [...p.items, { id: p.nextId, pos: 0, defect: 'height', rejected: false, sidePos: 0 }], nextId: p.nextId + 1 }
                  : p
              )
            }
          >
            ＋ 高度 NG
          </button>
          <button
            className="btn btn-sm btn-danger"
            onClick={() =>
              mutatePlant((p) =>
                p.kind === 'inspect_line'
                  ? { ...p, items: [...p.items, { id: p.nextId, pos: 0, defect: 'weight', rejected: false, sidePos: 0 }], nextId: p.nextId + 1 }
                  : p
              )
            }
          >
            ＋ 重量 NG
          </button>
          <button
            className="btn btn-sm"
            onClick={() => mutatePlant((p) => (p.kind === 'inspect_line' ? { ...p, resetPulse: 0.3 } : p))}
          >
            計數歸零
          </button>
        </div>
      );
    }
    if (plant.kind === 'corridor_pir') {
      return (
        <div className="sc-pb-row">
          <button
            className="btn btn-sm btn-primary"
            onClick={() => mutatePlant((p) => (p.kind === 'corridor_pir' ? { ...p, pedX: 0, pedDir: 1 } : p))}
          >
            🚶 行人經過走廊
          </button>
          <button
            className={`btn btn-sm ${plant.manualOn ? 'btn-ok' : ''}`}
            onClick={() => mutatePlant((p) => (p.kind === 'corridor_pir' ? { ...p, manualOn: !p.manualOn } : p))}
          >
            {plant.manualOn ? '💡 手動常亮 ON' : '○ 手動常亮 OFF'}
          </button>
        </div>
      );
    }
    if (plant.kind === 'stairs_2way') {
      return (
        <div className="sc-pb-row">
          <button
            className={`btn btn-sm ${plant.swDown ? 'btn-ok' : ''}`}
            onClick={() => mutatePlant((p) => (p.kind === 'stairs_2way' ? { ...p, swDown: !p.swDown, autoWalk: false } : p))}
          >
            1F 開關：{plant.swDown ? 'ON' : 'OFF'}
          </button>
          <button
            className={`btn btn-sm ${plant.swUp ? 'btn-ok' : ''}`}
            onClick={() => mutatePlant((p) => (p.kind === 'stairs_2way' ? { ...p, swUp: !p.swUp, autoWalk: false } : p))}
          >
            2F 開關：{plant.swUp ? 'ON' : 'OFF'}
          </button>
          <button
            className={`btn btn-sm ${plant.autoWalk ? 'btn-primary' : ''}`}
            onClick={() => mutatePlant((p) => (p.kind === 'stairs_2way' ? { ...p, autoWalk: !p.autoWalk } : p))}
          >
            {plant.autoWalk ? '🚶 自動上下樓示範 ON' : '○ 自動上下樓示範'}
          </button>
        </div>
      );
    }
    // elevator_3f
    return (
      <div className="sc-pb-row">
        {[1, 2, 3].map((f) => {
          const key = `call${f}` as 'call1' | 'call2' | 'call3';
          const lit = Boolean(simState?.vars?.[`lamp${f}`]);
          return (
            <button
              key={f}
              className={`btn ${lit ? 'btn-ok' : 'btn-primary'}`}
              style={{ fontWeight: 800, minWidth: 68, justifyContent: 'center' }}
              onClick={() =>
                mutatePlant((p) =>
                  p.kind === 'elevator_3f'
                    ? { ...p, queuedCalls: { ...p.queuedCalls, [key]: 0.45 } }
                    : p
                )
              }
            >
              {lit ? `● ${f}F` : `呼叫 ${f}F`}
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <div className="sc-backdrop" role="dialog" aria-modal="true" aria-label="2.5D 閉迴路過關動畫模式">
      <div className="sc-shell">
        {/* Top Locked Reward Bar */}
        <header className="sc-header">
          <div className="sc-title-group">
            <span className={`pill ${isPreviewRef ? 'wn' : 'ok'}`}>
              {isPreviewRef ? '🎬 教師示範預覽（參考解）' : '🏆 過關獎勵 · 2.5D 動畫模式'}
            </span>
            <strong className="sc-ex-title">
              {exercise ? `${exercise.exercise_id} · ${exercise.title}` : '自由沙盒'}
            </strong>
            <span className="pill desktop-only">{isClosedLoop ? '閉迴路實體感測' : '即時狀態連動'}</span>
          </div>

          <div className="sc-header-actions">
            <button className={`btn btn-sm ${playing ? 'btn-danger' : 'btn-ok'}`} onClick={() => setPlaying((v) => !v)}>
              {playing ? '⏸ 暫停' : '▶ 播放'}
            </button>
            <button className="btn btn-sm" onClick={() => setSpeed((s) => (s === 1 ? 2 : 1))}>
              {speed}×
            </button>
            <button className="btn btn-sm" onClick={handleReset}>↺ 重置</button>
            <button className="btn btn-sm btn-primary" onClick={onExit} title="關閉動畫並返回可編輯模式">
              ✎ 返回編輯
            </button>
          </div>
        </header>

        <div className="sc-scroll">
          {/* Tier 1: Physical Pushbuttons + Read-Only Live Glowing Ladder */}
          <section className="sc-tier-top">
            {renderControls()}
            {!isPreviewRef && ldIr.rungs.length > 0 && (
              <div className="sc-ld-board" aria-label="唯讀即時階梯圖">
                {ldIr.rungs.slice(0, 6).map((r: Rung, idx: number) => {
                  const pwr = usePf && `__pf_${san(r.id)}_pwr` in (simState?.pf || {})
                    ? Boolean(simState?.pf[`__pf_${san(r.id)}_pwr`])
                    : evalNode(r.logic, r.id, simState, usePf);
                  return (
                    <div key={r.id} className="sc-ld-rung">
                      <span className={`sc-ld-num ${pwr ? 'on' : ''}`}>{String(idx + 1).padStart(2, '0')}</span>
                      <span className="sc-ld-rail on" />
                      <MiniReadonlyLogic node={r.logic} rid={r.id} state={simState} usePf={usePf} />
                      <span className={`sc-ld-wire grow ${pwr ? 'on' : ''}`} />
                      <span className="sc-ld-outs">
                        {r.outputs.map((o) => {
                          const on = evalOutputOn(o, pwr, simState);
                          const lbl =
                            o.kind === 'coil'
                              ? `${o.op === 'SET' ? 'S' : o.op === 'RESET' ? 'R' : ''} ${o.var}`
                              : o.kind === 'fb'
                                ? `${o.instance}:${o.fb_type}`
                                : o.kind === 'box'
                                  ? o.output
                                  : 'ST';
                          return (
                            <span key={o.id} className={`sc-ld-coil ${on ? 'on' : ''}`}>
                              ({lbl.trim()})
                            </span>
                          );
                        })}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
            {isPreviewRef && (
              <div className="sc-ref-note">
                🔒 目前正在播放<strong>參考解示範</strong>（你的編輯區程式碼未被覆蓋，按「✎ 返回編輯」即可回到自己的程式）。
              </div>
            )}
          </section>

          {/* Tier 2: Flagship Isometric 2.5D Machinery Stage */}
          <section className="sc-tier-stage">
            {plant?.kind === 'conveyor_sort' ? (
              <ConveyorSortIsoStage plant={plant} simState={simState} />
            ) : plant?.kind === 'pneumatic_seq' ? (
              <PneumaticSeqIsoStage plant={plant} simState={simState} />
            ) : plant?.kind === 'water_tank_ctrl' ? (
              <WaterTankIsoStage plant={plant} simState={simState} />
            ) : plant?.kind === 'elevator_3f' ? (
              <ElevatorIsoStage plant={plant} simState={simState} />
            ) : plant?.kind === 'traffic_intersection' ? (
              <TrafficIntersectionIsoStage plant={plant} simState={simState} />
            ) : plant?.kind === 'car_wash_bay' ? (
              <CarWashIsoStage plant={plant} simState={simState} />
            ) : plant?.kind === 'auto_door_bay' ? (
              <AutoDoorIsoStage plant={plant} simState={simState} />
            ) : plant?.kind === 'parking_lot' ? (
              <ParkingLotIsoStage plant={plant} simState={simState} />
            ) : plant?.kind === 'motor_dol' ? (
              <MotorDolIsoStage plant={plant} simState={simState} />
            ) : plant?.kind === 'vending_sim' ? (
              <VendingIsoStage plant={plant} simState={simState} />
            ) : plant?.kind === 'crossing_sim' ? (
              <CrossingIsoStage plant={plant} simState={simState} />
            ) : plant?.kind === 'inspect_line' ? (
              <InspectLineIsoStage plant={plant} simState={simState} />
            ) : plant?.kind === 'corridor_pir' ? (
              <CorridorPirIsoStage plant={plant} simState={simState} />
            ) : plant?.kind === 'stairs_2way' ? (
              <Stairs2WayIsoStage plant={plant} simState={simState} />
            ) : (
              <TwinScene
                exercise={exercise}
                ldIr={ldIr}
                simState={simState}
                schema={schema}
                pendingInputs={manualPending}
                onSetInput={(n, v) => {
                  const next = { ...manualRef.current, [n]: v };
                  manualRef.current = next;
                  setManualPending(next);
                }}
              />
            )}
          </section>

          {/* Tier 3: Color-Coded Two-Column Live I/O Table (inspired by reference screenshot) */}
          <section className="sc-tier-table">
            <table className="sc-io-table">
              <thead>
                <tr>
                  <th>IN</th>
                  <th>輸入說明</th>
                  <th>值</th>
                  <th>OUT</th>
                  <th>輸出說明</th>
                  <th>值</th>
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: rows }).map((_, i) => {
                  const inp = inputs[i];
                  const out = outputs[i];
                  const inMeta = inp ? exercise?.variables.find((v) => v.name === inp.name) : undefined;
                  const outMeta = out ? exercise?.variables.find((v) => v.name === out.name) : undefined;
                  const inVal = inp ? simState?.inputImage[inp.name] : undefined;
                  const outVal = out ? simState?.outputImage[out.name] : undefined;
                  const inOn = Boolean(inVal);
                  const outOn = Boolean(outVal);
                  return (
                    <tr key={i}>
                      <td className={`mono ${inOn ? 'sc-hot' : ''}`}>{inp?.name || ''}</td>
                      <td>{inMeta?.comment || ''}</td>
                      <td className={`mono sc-val ${inOn ? 'on' : ''}`}>
                        {inp ? (inp.type === 'BOOL' ? (inOn ? '1' : '0') : String(inVal ?? 0)) : ''}
                      </td>
                      <td className={`mono ${outOn ? 'sc-hot' : ''}`}>{out?.name || ''}</td>
                      <td>{outMeta?.comment || ''}</td>
                      <td className={`mono sc-val ${outOn ? 'on' : ''}`}>
                        {out ? (out.type === 'BOOL' ? (outOn ? '1' : '0') : String(outVal ?? 0)) : ''}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="sc-lock-foot">
              <span>🔒 唯讀動畫展示模式（不允許編輯）· 掃描週期 #{simState?.cycle ?? 0} · {(Number(simState?.timeMs ?? 0) / 1000).toFixed(1)}s</span>
              <span className="desktop-only">非安全等級教學模擬</span>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};

export default ShowcaseStage;
