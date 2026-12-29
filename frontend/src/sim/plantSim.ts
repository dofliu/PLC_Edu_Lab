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

export interface MotorDolPlant {
  kind: 'motor_dol';
  rpm: number; // 0..1750
  rotorAngle: number;
  thermal: number; // 0..100
  startPulse: number;
  stopPulse: number;
  resetPulse: number;
  overloadLatched: boolean;
}

export interface VendingSimPlant {
  kind: 'vending_sim';
  coin10Pulse: number;
  coin50Pulse: number;
  buyPulse: number;
  refundPulse: number;
  coinDropY: number; // -1 idle, 0..100 dropping
  coinLabel: string;
  canDropY: number; // -1 idle, 0..100 dropping into chute
  canColor: string;
  cansDispensed: number;
  refundFlash: number;
  demoStep: number;
  demoTimer: number;
}

export interface CrossingSimPlant {
  kind: 'crossing_sim';
  trainX: number; // -25..125 (sensor active 5..82, crossing road 38..62)
  gateAngle: number; // -72 (open) .. 0 (closed)
  autoLoop: boolean;
  spawnTimer: number;
  bellPhase: number;
}

export interface InspectBox {
  id: number;
  pos: number; // 0..100 along belt (inspect zone 44..56)
  defect: 'ok' | 'height' | 'weight';
  rejected: boolean;
  sidePos: number; // 0..100 into NG reject chute
}

export interface InspectLinePlant {
  kind: 'inspect_line';
  items: InspectBox[];
  nextId: number;
  spawnTimer: number;
  beltOffset: number;
  pusherPos: number; // 0..1
  resetPulse: number;
}

export interface CorridorPirPlant {
  kind: 'corridor_pir';
  pedX: number; // -1 idle, 0..100 walking
  pedDir: 1 | -1;
  manualOn: boolean;
  autoTimer: number;
  lampGlow: number; // 0..1
}

export interface Stairs2WayPlant {
  kind: 'stairs_2way';
  swDown: boolean;
  swUp: boolean;
  walkerPos: number; // 0 (1F) .. 100 (2F)
  walkerDir: 1 | -1;
  autoWalk: boolean;
  lampGlow: number;
  pauseTimer: number;
}

export type PlantState =
  | ConveyorPlant
  | PneumaticPlant
  | TankPlant
  | ElevatorPlant
  | TrafficPlant
  | CarWashPlant
  | AutoDoorPlant
  | ParkingPlant
  | MotorDolPlant
  | VendingSimPlant
  | CrossingSimPlant
  | InspectLinePlant
  | CorridorPirPlant
  | Stairs2WayPlant;

export const CLOSED_LOOP_EXERCISES = new Set([
  'BM-06',
  'BM-16',
  'BM-05',
  'BM-13',
  'BM-04',
  'BM-17',
  'BM-18',
  'B-05',
  'B-01',
  'L-02',
  'L-04',
  'L-03',
  'L-01',
  'B-06',
]);

const CAR_COLORS = ['#ef4444', '#3b82f6', '#f59e0b', '#10b981', '#a855f7', '#0ea5e9'];

export function createPlantForExercise(exerciseId: string | null | undefined): PlantState | null {
  switch (exerciseId) {
    case 'B-01':
      return {
        kind: 'motor_dol',
        rpm: 0,
        rotorAngle: 0,
        thermal: 22,
        startPulse: 0.35, // auto-press Start once so students see K1 latch & motor spin up!
        stopPulse: 0,
        resetPulse: 0,
        overloadLatched: false,
      };
    case 'L-02':
      return {
        kind: 'vending_sim',
        coin10Pulse: 0,
        coin50Pulse: 0,
        buyPulse: 0,
        refundPulse: 0,
        coinDropY: -1,
        coinLabel: '$50',
        canDropY: -1,
        canColor: '#38bdf8',
        cansDispensed: 0,
        refundFlash: 0,
        demoStep: 0,
        demoTimer: 0.6,
      };
    case 'L-04':
      return {
        kind: 'crossing_sim',
        trainX: 4, // immediately enters proximity sensor on start
        gateAngle: -72,
        autoLoop: true,
        spawnTimer: 0,
        bellPhase: 0,
      };
    case 'L-03':
      return {
        kind: 'inspect_line',
        items: [{ id: 1, pos: 8, defect: 'ok', rejected: false, sidePos: 0 }],
        nextId: 2,
        spawnTimer: 2.1,
        beltOffset: 0,
        pusherPos: 0,
        resetPulse: 0,
      };
    case 'L-01':
      return {
        kind: 'corridor_pir',
        pedX: 16,
        pedDir: 1,
        manualOn: false,
        autoTimer: 0,
        lampGlow: 0,
      };
    case 'B-06':
      return {
        kind: 'stairs_2way',
        swDown: false,
        swUp: false,
        walkerPos: 4,
        walkerDir: 1,
        autoWalk: true,
        lampGlow: 0,
        pauseTimer: 0.4,
      };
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

  if (plant.kind === 'motor_dol') {
    const motorOn = Boolean(plcVars.motor);
    const rpm = motorOn
      ? Math.min(1750, plant.rpm + dt * 1150)
      : Math.max(0, plant.rpm - dt * 920);
    const rotorAngle = (plant.rotorAngle + (rpm / 1750) * dt * 620) % 360;
    const targetThermal = plant.overloadLatched ? 98 : motorOn ? 62 : 24;
    const thermal =
      plant.thermal < targetThermal
        ? Math.min(targetThermal, plant.thermal + dt * (plant.overloadLatched ? 55 : 14))
        : Math.max(targetThermal, plant.thermal - dt * 18);
    const startPulse = Math.max(0, plant.startPulse - dt);
    const stopPulse = Math.max(0, plant.stopPulse - dt);
    const resetPulse = Math.max(0, plant.resetPulse - dt);

    return {
      next: {
        ...plant,
        rpm,
        rotorAngle,
        thermal,
        startPulse,
        stopPulse,
        resetPulse,
      },
      inputs: {
        start: startPulse > 0,
        stop: stopPulse > 0,
        overload: plant.overloadLatched,
        reset: resetPulse > 0,
      },
    };
  }

  if (plant.kind === 'vending_sim') {
    let coin10Pulse = Math.max(0, plant.coin10Pulse - dt);
    let coin50Pulse = Math.max(0, plant.coin50Pulse - dt);
    let buyPulse = Math.max(0, plant.buyPulse - dt);
    let refundPulse = Math.max(0, plant.refundPulse - dt);
    let coinDropY = plant.coinDropY >= 0 ? plant.coinDropY + dt * 155 : -1;
    if (coinDropY > 100) coinDropY = -1;
    let coinLabel = plant.coinLabel;
    let canDropY = plant.canDropY >= 0 ? plant.canDropY + dt * 125 : -1;
    let canColor = plant.canColor;
    let cansDispensed = plant.cansDispensed;
    if (canDropY > 115) canDropY = -1;
    let refundFlash = Math.max(0, plant.refundFlash - dt);
    let demoStep = plant.demoStep;
    let demoTimer = plant.demoTimer - dt;

    if (Boolean(plcVars.dispense)) {
      canDropY = 0;
      cansDispensed += 1;
      canColor = ['#38bdf8', '#facc15', '#22c55e', '#f472b6'][cansDispensed % 4];
    }

    // Friendly 3-step showcase demo on first open (insert $50 -> buy -> idle for user)
    if (demoStep === 0 && demoTimer <= 0) {
      coin50Pulse = 0.25;
      coinDropY = 0;
      coinLabel = '$50';
      demoStep = 1;
      demoTimer = 1.4;
    } else if (demoStep === 1 && demoTimer <= 0) {
      buyPulse = 0.25;
      demoStep = 2;
      demoTimer = 0;
    }

    return {
      next: {
        ...plant,
        coin10Pulse,
        coin50Pulse,
        buyPulse,
        refundPulse,
        coinDropY,
        coinLabel,
        canDropY,
        canColor,
        cansDispensed,
        refundFlash,
        demoStep,
        demoTimer,
      },
      inputs: {
        coin_10: coin10Pulse > 0,
        coin_50: coin50Pulse > 0,
        buy_btn: buyPulse > 0,
        refund: refundPulse > 0,
      },
    };
  }

  if (plant.kind === 'crossing_sim') {
    const gateDown = Boolean(plcVars.gate_down);
    const bell = Boolean(plcVars.bell);
    let trainX = plant.trainX;
    let spawnTimer = plant.spawnTimer;

    if (trainX > -25 && trainX < 126) {
      trainX += dt * 11.5; // ~2.8s from sensor (5) to road edge (37) so 2s gate closes first!
    } else if (plant.autoLoop) {
      spawnTimer -= dt;
      if (spawnTimer <= 0) {
        trainX = -24;
        spawnTimer = 3.2;
      }
    }
    if (trainX >= 126) {
      trainX = -25;
      spawnTimer = 2.8;
    }

    const gateAngle = gateDown
      ? Math.min(0, plant.gateAngle + dt * 120)
      : Math.max(-72, plant.gateAngle - dt * 110);
    const bellPhase = bell ? (plant.bellPhase + dt * 14) % (Math.PI * 2) : 0;
    const trainNear = trainX >= 5 && trainX <= 82;

    return {
      next: {
        ...plant,
        trainX,
        gateAngle,
        spawnTimer,
        bellPhase,
      },
      inputs: {
        train_near: trainNear,
      },
    };
  }

  if (plant.kind === 'inspect_line') {
    const pusherCmd = Boolean(plcVars.pusher);
    const pusherPos = pusherCmd
      ? Math.min(1, plant.pusherPos + dt * 6.5)
      : Math.max(0, plant.pusherPos - dt * 5.0);
    const beltOffset = (plant.beltOffset + dt * 24) % 24;
    let spawnTimer = plant.spawnTimer - dt;
    let nextId = plant.nextId;
    const nextItems: InspectBox[] = [];

    for (const it of plant.items) {
      if (it.rejected) {
        const sp = it.sidePos + dt * 42;
        if (sp < 105) nextItems.push({ ...it, sidePos: sp });
      } else {
        const np = it.pos + dt * 16;
        const inKick = np >= 45 && np <= 58;
        if (inKick && pusherCmd) {
          nextItems.push({ ...it, pos: 51, rejected: true, sidePos: 8 });
        } else if (np < 105) {
          nextItems.push({ ...it, pos: np });
        }
      }
    }

    if (spawnTimer <= 0 && nextItems.filter((x) => !x.rejected && x.pos < 22).length === 0) {
      const cycleDefects: ('ok' | 'height' | 'weight')[] = ['ok', 'height', 'ok', 'weight'];
      nextItems.push({
        id: nextId,
        pos: 0,
        defect: cycleDefects[nextId % cycleDefects.length],
        rejected: false,
        sidePos: 0,
      });
      nextId += 1;
      spawnTimer = 2.6;
    }

    const activeBox = nextItems.find((x) => !x.rejected && x.pos >= 44 && x.pos <= 56);
    const resetPulse = Math.max(0, plant.resetPulse - dt);

    return {
      next: {
        ...plant,
        items: nextItems,
        nextId,
        spawnTimer,
        beltOffset,
        pusherPos,
        resetPulse,
      },
      inputs: {
        part_present: Boolean(activeBox),
        ng_height: activeBox?.defect === 'height',
        ng_weight: activeBox?.defect === 'weight',
        reset: resetPulse > 0,
      },
    };
  }

  if (plant.kind === 'corridor_pir') {
    const lampOn = Boolean(plcVars.hall_lamp);
    const lampGlow = lampOn
      ? Math.min(1, plant.lampGlow + dt * 4.5)
      : Math.max(0, plant.lampGlow - dt * 2.8);
    let pedX = plant.pedX;
    let pedDir = plant.pedDir;
    let autoTimer = plant.autoTimer;

    if (pedX >= 0) {
      pedX += pedDir * dt * 21;
      if (pedX > 106 || pedX < -6) {
        pedX = -1;
        autoTimer = 4.5; // let student watch full 3s TOF countdown + turn off!
      }
    } else {
      autoTimer -= dt;
      if (autoTimer <= 0) {
        pedDir = pedDir === 1 ? -1 : 1;
        pedX = pedDir === 1 ? 0 : 100;
      }
    }
    const pir = pedX >= 28 && pedX <= 68;

    return {
      next: {
        ...plant,
        pedX,
        pedDir,
        autoTimer,
        lampGlow,
      },
      inputs: {
        pir,
        manual_on: plant.manualOn,
      },
    };
  }

  if (plant.kind === 'stairs_2way') {
    const lampOn = Boolean(plcVars.hall_lamp);
    const lampGlow = lampOn
      ? Math.min(1, plant.lampGlow + dt * 4.5)
      : Math.max(0, plant.lampGlow - dt * 3.2);
    let swDown = plant.swDown;
    let swUp = plant.swUp;
    let walkerPos = plant.walkerPos;
    let walkerDir = plant.walkerDir;
    let pauseTimer = plant.pauseTimer;

    if (plant.autoWalk) {
      if (pauseTimer > 0) {
        pauseTimer -= dt;
        if (pauseTimer <= 0) {
          // Flip switch at current floor before climbing/descending
          if (walkerDir === 1) swDown = !swDown;
          else swUp = !swUp;
        }
      } else {
        walkerPos += walkerDir * dt * 26;
        if (walkerPos >= 96) {
          walkerPos = 96;
          swUp = !swUp; // arrived at 2F -> toggle 2F switch off!
          walkerDir = -1;
          pauseTimer = 1.6;
        } else if (walkerPos <= 4) {
          walkerPos = 4;
          swDown = !swDown; // arrived at 1F -> toggle 1F switch off!
          walkerDir = 1;
          pauseTimer = 1.6;
        }
      }
    }

    return {
      next: {
        ...plant,
        swDown,
        swUp,
        walkerPos,
        walkerDir,
        lampGlow,
        pauseTimer,
      },
      inputs: {
        sw_down: swDown,
        sw_up: swUp,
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
