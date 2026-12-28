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

export interface TrafficCar {
  id: number;
  pos: number; // 0..100 (stop line at 28)
  color: string;
}

export interface TrafficPlant {
  kind: 'traffic_intersection';
  runCmd: boolean;
  nsCars: TrafficCar[];
  ewCars: TrafficCar[];
  nextId: number;
  spawnTimer: number;
}

export interface CarWashPlant {
  kind: 'car_wash_bay';
  carPresent: boolean;
  carX: number; // 0 (left outside), 50 (in bay), 100 (right exited)
  gantryX: number; // 0..100 sweep
  gantryDir: 1 | -1;
  brushAngle: number;
  startPulse: number;
  estopLatched: boolean;
  phaseTick: number;
}

export interface AutoDoorPlant {
  kind: 'auto_door_bay';
  doorPos: number; // 0 (closed) .. 1 (open)
  pedX: number; // 0..100 (-1 means idle/absent)
  pedDir: 1 | -1;
  pedHoldInZone: boolean; // anti-pinch demo
  lockOn: boolean;
  autoSpawnTimer: number;
}

export interface ParkingPlant {
  kind: 'parking_lot';
  gatePos: number; // 0 (down) .. 1 (up)
  inCarX: number; // -1 none, 0..38 approaching/requesting, 40..100 crossing car_in
  outCarX: number; // -1 none, 0..100 crossing car_out
  entryReq: boolean;
  inPulseDone: boolean;
  outPulseDone: boolean;
  resetPulse: number;
  autoSpawnTimer: number;
  carColor: string;
}

export type PlantState =
  | ConveyorPlant
  | PneumaticPlant
  | TankPlant
  | ElevatorPlant
  | TrafficPlant
  | CarWashPlant
  | AutoDoorPlant
  | ParkingPlant;

export const CLOSED_LOOP_EXERCISES = new Set([
  'BM-06',
  'BM-16',
  'BM-05',
  'BM-13',
  'BM-04',
  'BM-17',
  'BM-18',
  'B-05',
]);

const CAR_COLORS = ['#ef4444', '#3b82f6', '#f59e0b', '#10b981', '#a855f7', '#0ea5e9'];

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
    case 'BM-04':
      return {
        kind: 'traffic_intersection',
        runCmd: true,
        nsCars: [{ id: 1, pos: 14, color: '#3b82f6' }],
        ewCars: [{ id: 2, pos: 16, color: '#ef4444' }],
        nextId: 3,
        spawnTimer: 2.0,
      };
    case 'BM-17':
      return {
        kind: 'car_wash_bay',
        carPresent: true,
        carX: 50,
        gantryX: 18,
        gantryDir: 1,
        brushAngle: 0,
        startPulse: 0.35, // auto-starts wash cycle right upon entering reward!
        estopLatched: false,
        phaseTick: 0,
      };
    case 'BM-18':
      return {
        kind: 'auto_door_bay',
        doorPos: 0,
        pedX: 14,
        pedDir: 1,
        pedHoldInZone: false,
        lockOn: false,
        autoSpawnTimer: 0,
      };
    case 'B-05':
      return {
        kind: 'parking_lot',
        gatePos: 0,
        inCarX: 14,
        outCarX: -1,
        entryReq: true,
        inPulseDone: false,
        outPulseDone: false,
        resetPulse: 0,
        autoSpawnTimer: 0,
        carColor: '#3b82f6',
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

  if (plant.kind === 'traffic_intersection') {
    const nsGreen = Boolean(plcVars.ns_green);
    const ewGreen = Boolean(plcVars.ew_green);
    const blinking = Number(plcVars.phase ?? 0) === 0;
    const stopLine = 27;

    const advanceLane = (cars: TrafficCar[], go: boolean) => {
      const sorted = [...cars].sort((a, b) => b.pos - a.pos); // frontmost car first
      const out: TrafficCar[] = [];
      for (const c of sorted) {
        const ahead = out.length > 0 ? out[out.length - 1].pos : 999;
        const speed = blinking ? 18 : go ? 36 : 26;
        let nextPos = c.pos + dt * speed;
        // Stop cleanly behind stop line if light is NOT green (and not in night-blink caution)
        if (!go && !blinking && c.pos <= stopLine + 2 && nextPos > stopLine) {
          nextPos = stopLine;
        }
        // Maintain safe headway gap behind car ahead
        if (ahead - nextPos < 18) {
          nextPos = Math.max(c.pos, ahead - 18);
        }
        if (nextPos <= 108) out.push({ ...c, pos: nextPos });
      }
      return out;
    };

    const nsCars = advanceLane(plant.nsCars, nsGreen);
    const ewCars = advanceLane(plant.ewCars, ewGreen);
    let spawnTimer = plant.spawnTimer - dt;
    let nextId = plant.nextId;
    if (spawnTimer <= 0) {
      if (nsCars.length < 3 && nsCars.every((c) => c.pos > 18)) {
        nsCars.push({ id: nextId, pos: -4, color: CAR_COLORS[nextId % CAR_COLORS.length] });
        nextId += 1;
      }
      if (ewCars.length < 3 && ewCars.every((c) => c.pos > 18)) {
        ewCars.push({ id: nextId, pos: -4, color: CAR_COLORS[(nextId + 2) % CAR_COLORS.length] });
        nextId += 1;
      }
      spawnTimer = 2.6;
    }

    return {
      next: { ...plant, nsCars, ewCars, nextId, spawnTimer },
      inputs: { run: plant.runCmd },
    };
  }

  if (plant.kind === 'car_wash_bay') {
    const busy = Boolean(plcVars.busy);
    const brush = Boolean(plcVars.brush);
    const targetCarX = plant.carPresent ? 50 : 108;
    const carX =
      plant.carX < targetCarX
        ? Math.min(targetCarX, plant.carX + dt * 42)
        : plant.carX > targetCarX
          ? Math.max(targetCarX, plant.carX - dt * 42)
          : plant.carX;
    let gantryX = plant.gantryX;
    let gantryDir = plant.gantryDir;
    if (busy) {
      gantryX += gantryDir * dt * 28;
      if (gantryX >= 82) {
        gantryX = 82;
        gantryDir = -1;
      } else if (gantryX <= 18) {
        gantryX = 18;
        gantryDir = 1;
      }
    } else {
      gantryX = Math.max(18, gantryX - dt * 32);
      gantryDir = 1;
    }
    const startPulse = Math.max(0, plant.startPulse - dt);
    return {
      next: {
        ...plant,
        carX,
        gantryX,
        gantryDir,
        brushAngle: brush ? (plant.brushAngle + dt * 320) % 360 : plant.brushAngle,
        startPulse,
        phaseTick: (plant.phaseTick + dt * 10) % 100,
      },
      inputs: {
        start: startPulse > 0,
        car_present: plant.carPresent,
        estop: plant.estopLatched,
      },
    };
  }

  if (plant.kind === 'auto_door_bay') {
    const openMotor = Boolean(plcVars.open_motor);
    const closeMotor = Boolean(plcVars.close_motor);
    let doorPos = plant.doorPos;
    if (openMotor && !closeMotor) doorPos = Math.min(1, doorPos + dt * 0.72);
    else if (closeMotor && !openMotor) doorPos = Math.max(0, doorPos - dt * 0.72);

    let pedX = plant.pedX;
    let pedDir = plant.pedDir;
    let autoSpawnTimer = plant.autoSpawnTimer;
    if (plant.pedHoldInZone) {
      pedX = 50;
    } else if (pedX >= 0) {
      pedX += pedDir * dt * 19;
      if (pedX > 106 || pedX < -6) {
        pedX = -1;
        autoSpawnTimer = 4.2;
      }
    } else {
      autoSpawnTimer -= dt;
      if (autoSpawnTimer <= 0) {
        pedDir = Math.random() > 0.5 ? 1 : -1;
        pedX = pedDir === 1 ? 0 : 100;
      }
    }
    const sensor = pedX >= 32 && pedX <= 68;

    return {
      next: { ...plant, doorPos, pedX, pedDir, autoSpawnTimer },
      inputs: {
        sensor,
        open_lim: doorPos >= 0.96,
        closed_lim: doorPos <= 0.04,
        lock: plant.lockOn,
      },
    };
  }

  if (plant.kind === 'parking_lot') {
    const gateOpen = Boolean(plcVars.gate_open);
    const gatePos = gateOpen
      ? Math.min(1, plant.gatePos + dt * 2.4)
      : Math.max(0, plant.gatePos - dt * 2.4);

    let inCarX = plant.inCarX;
    let entryReq = plant.entryReq;
    let inPulseDone = plant.inPulseDone;
    let carInSensor = false;

    if (inCarX >= 0) {
      if (inCarX < 28) {
        inCarX = Math.min(28, inCarX + dt * 36);
      } else if (gatePos >= 0.65 || inCarX > 32) {
        // Gate lifted (or already past boom) — drive over car_in induction loop!
        inCarX += dt * 36;
        if (inCarX >= 44 && inCarX <= 64 && !inPulseDone) {
          carInSensor = true;
          inPulseDone = true;
        }
        if (inCarX > 66) entryReq = false;
        if (inCarX > 104) {
          inCarX = -1;
          inPulseDone = false;
        }
      }
    }

    let outCarX = plant.outCarX;
    let outPulseDone = plant.outPulseDone;
    let carOutSensor = false;
    if (outCarX >= 0) {
      outCarX += dt * 36;
      if (outCarX >= 38 && outCarX <= 58 && !outPulseDone) {
        carOutSensor = true;
        outPulseDone = true;
      }
      if (outCarX > 104) {
        outCarX = -1;
        outPulseDone = false;
      }
    }

    const resetPulse = Math.max(0, plant.resetPulse - dt);
    return {
      next: {
        ...plant,
        gatePos,
        inCarX,
        outCarX,
        entryReq,
        inPulseDone,
        outPulseDone,
        resetPulse,
      },
      inputs: {
        car_in: carInSensor,
        car_out: carOutSensor,
        entry_request: entryReq,
        reset_count: resetPulse > 0,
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
