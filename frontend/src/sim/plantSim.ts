/**
 * Lightweight closed-loop virtual plant physics engine for PLC_Edu_Lab Showcase Mode.
 * Feeds physical sensor signals into the student's OWN VirtualPLC outputs every scan cycle.
 */

export interface ConveyorItem {
  id: number;
  pos: number; // 0..100 along Conveyor 1 (entry at 18, divert at 68)
  metal: boolean;
  diverted: boolean;
  sidePos: number; // 0..100 along Conveyor 2 once pushed
  countedPass?: boolean;
}

export interface ConveyorPlant {
  kind: 'conveyor_sort';
  items: ConveyorItem[];
  nextId: number;
  spawnTimer: number;
  beltOffset: number; // 0..100 visual animation phase
  sideOffset: number;
  pusherPos: number; // 0 (retracted) .. 1 (extended)
  runCmd: boolean;
  resetPulse: number;
  lastError: string | null;
}

export interface PneumaticPlant {
  kind: 'pneumatic_seq';
  aPos: number; // 0 (a0) .. 1 (a1)
  bPos: number; // 0 (b0) .. 1 (b1)
  startPulse: number;
  resetPulse: number;
  contMode: boolean;
  cyclesCompleted: number;
  prevA0: boolean;
}

export interface TankPlant {
  kind: 'water_tank_ctrl';
  level: number; // 0..1000 (0.1%)
  autoOn: boolean;
  drainRate: number; // units per second (default 48)
  forceFault: boolean; // optional sensor-disconnect demo (> 1000)
  pumpAngle: number;
  wavePhase: number;
}

export interface ElevatorPlant {
  kind: 'elevator_3f';
  cabY: number; // 1.0 .. 3.0 continuous floor position
  doorPos: number; // 0 (closed) .. 1 (open)
  sheaveAngle: number;
  queuedCalls: { call1: number; call2: number; call3: number }; // remaining pulse ticks
}

export type PlantState = ConveyorPlant | PneumaticPlant | TankPlant | ElevatorPlant;

export const CLOSED_LOOP_EXERCISES = new Set(['BM-06', 'BM-16', 'BM-05', 'BM-13']);

export function createPlantForExercise(exerciseId: string | null | undefined): PlantState | null {
  switch (exerciseId) {
    case 'BM-06':
      return {
        kind: 'conveyor_sort',
        items: [
          { id: 1, pos: 2, metal: true, diverted: false, sidePos: 0 },
        ],
        nextId: 2,
        spawnTimer: 2.3,
        beltOffset: 0,
        sideOffset: 0,
        pusherPos: 0,
        runCmd: true,
        resetPulse: 0,
        lastError: null,
      };
    case 'BM-16':
      return {
        kind: 'pneumatic_seq',
        aPos: 0,
        bPos: 0,
        startPulse: 0.35, // auto-trigger first cycle so reward immediately moves!
        resetPulse: 0,
        contMode: true,
        cyclesCompleted: 0,
        prevA0: true,
      };
    case 'BM-05':
      return {
        kind: 'water_tank_ctrl',
        level: 240, // starts just below 300 so pump immediately kicks on!
        autoOn: true,
        drainRate: 48,
        forceFault: false,
        pumpAngle: 0,
        wavePhase: 0,
      };
    case 'BM-13':
      return {
        kind: 'elevator_3f',
        cabY: 1.0,
        doorPos: 0,
        sheaveAngle: 0,
        queuedCalls: { call1: 0, call2: 0, call3: 0.45 }, // demo call to 3F on entry
      };
    default:
      return null;
  }
}

export interface PlantStepResult {
  next: PlantState;
  inputs: Record<string, boolean | number>;
}

/**
 * Advance virtual plant physics by dtSec using the PLC's latest outputs,
 * returning the updated plant state and sensor inputs for the NEXT PLC scan.
 */
export function stepPlant(
  plant: PlantState,
  plcVars: Record<string, boolean | number | string>,
  dtSec: number
): PlantStepResult {
  const dt = Math.max(0.01, Math.min(0.25, dtSec));

  if (plant.kind === 'conveyor_sort') {
    const conveyorOn = Boolean(plcVars.conveyor);
    const pusherOn = Boolean(plcVars.pusher);
    const beltOffset = conveyorOn ? (plant.beltOffset + dt * 52) % 100 : plant.beltOffset;
    const sideOffset = conveyorOn ? (plant.sideOffset + dt * 62) % 100 : plant.sideOffset;
    const pusherPos = pusherOn
      ? Math.min(1, plant.pusherPos + dt * 5.2)
      : Math.max(0, plant.pusherPos - dt * 4.5);

    let spawnTimer = plant.spawnTimer;
    let nextId = plant.nextId;
    const items = plant.items.map((it) => ({ ...it }));

    if (conveyorOn) {
      spawnTimer -= dt;
      if (spawnTimer <= 0 && items.filter((i) => !i.diverted && i.pos < 22).length === 0) {
        items.push({
          id: nextId,
          pos: 0,
          metal: nextId % 2 === 1, // alternating metal (yellow) & plain (orange/silver)
          diverted: false,
          sidePos: 0,
        });
        nextId += 1;
        spawnTimer = 2.6;
      }
    }

    for (const it of items) {
      if (!it.diverted) {
        if (conveyorOn) it.pos += dt * 20;
        // Closed-loop physical diversion: piston strikes any drum in front of the gate!
        if (pusherPos > 0.35 && it.pos >= 60 && it.pos <= 80) {
          it.diverted = true;
          it.sidePos = 6;
        }
      } else {
        if (conveyorOn) it.sidePos += dt * 34;
      }
    }

    const alive = items.filter((i) => (!i.diverted && i.pos <= 108) || (i.diverted && i.sidePos <= 108));
    // Sensor windows sized generously so discrete 100ms PLC scans always catch rising edges!
    const entryItem = alive.find((i) => !i.diverted && i.pos >= 13 && i.pos <= 25);
    const divertItem = alive.find((i) => !i.diverted && i.pos >= 63 && i.pos <= 75);
    const resetPulse = Math.max(0, plant.resetPulse - dt);

    return {
      next: {
        ...plant,
        items: alive,
        nextId,
        spawnTimer,
        beltOffset,
        sideOffset,
        pusherPos,
        resetPulse,
      },
      inputs: {
        run: plant.runCmd,
        pe_entry: Boolean(entryItem),
        metal: Boolean(entryItem?.metal),
        pe_divert: Boolean(divertItem),
        reset: resetPulse > 0,
      },
    };
  }

  if (plant.kind === 'pneumatic_seq') {
    const ya = Boolean(plcVars.ya);
    const yb = Boolean(plcVars.yb);
    const speed = 0.85; // ~1.18s full stroke (safely inside BM-16 3s TON timeout)
    const aPos = ya ? Math.min(1, plant.aPos + dt * speed) : Math.max(0, plant.aPos - dt * speed);
    const bPos = yb ? Math.min(1, plant.bPos + dt * speed) : Math.max(0, plant.bPos - dt * speed);
    const a0 = aPos <= 0.04;
    const a1 = aPos >= 0.96;
    const b0 = bPos <= 0.04;
    const b1 = bPos >= 0.96;
    const cyclesCompleted =
      !plant.prevA0 && a0 && Number(plcVars.seq_step ?? 0) >= 4
        ? plant.cyclesCompleted + 1
        : plant.cyclesCompleted;
    const startPulse = Math.max(0, plant.startPulse - dt);
    const resetPulse = Math.max(0, plant.resetPulse - dt);

    return {
      next: {
        ...plant,
        aPos,
        bPos,
        startPulse,
        resetPulse,
        cyclesCompleted,
        prevA0: a0,
      },
      inputs: {
        start: startPulse > 0,
        cont: plant.contMode,
        reset: resetPulse > 0,
        a0,
        a1,
        b0,
        b1,
      },
    };
  }

  if (plant.kind === 'water_tank_ctrl') {
    const pumpOn = Boolean(plcVars.pump);
    const inflow = pumpOn ? 155 : 0;
    const nextLevel = plant.forceFault
      ? 1100
      : Math.max(0, Math.min(1000, plant.level + (inflow - plant.drainRate) * dt));
    return {
      next: {
        ...plant,
        level: nextLevel,
        pumpAngle: pumpOn ? (plant.pumpAngle + dt * 360) % 360 : plant.pumpAngle,
        wavePhase: (plant.wavePhase + dt * (pumpOn ? 7 : 2.5)) % (Math.PI * 2),
      },
      inputs: {
        level: Math.round(nextLevel),
        auto_on: plant.autoOn,
      },
    };
  }

  // elevator_3f
  const up = Boolean(plcVars.up);
  const down = Boolean(plcVars.down);
  const doorOpen = Boolean(plcVars.door_open);
  const speed = 0.65; // ~1.5s per floor
  let cabY = plant.cabY;
  if (up && !down) cabY = Math.min(3.0, cabY + dt * speed);
  else if (down && !up) cabY = Math.max(1.0, cabY - dt * speed);
  const doorPos = doorOpen
    ? Math.min(1, plant.doorPos + dt * 2.4)
    : Math.max(0, plant.doorPos - dt * 2.4);
  const sheaveAngle = up && !down ? (plant.sheaveAngle + dt * 190) % 360 : down && !up ? (plant.sheaveAngle - dt * 190) % 360 : plant.sheaveAngle;
  const q = {
    call1: Math.max(0, plant.queuedCalls.call1 - dt),
    call2: Math.max(0, plant.queuedCalls.call2 - dt),
    call3: Math.max(0, plant.queuedCalls.call3 - dt),
  };

  return {
    next: {
      ...plant,
      cabY,
      doorPos,
      sheaveAngle,
      queuedCalls: q,
    },
    inputs: {
      call1: q.call1 > 0,
      call2: q.call2 > 0,
      call3: q.call3 > 0,
      at1: cabY <= 1.07,
      at2: Math.abs(cabY - 2.0) <= 0.07,
      at3: cabY >= 2.93,
    },
  };
}
