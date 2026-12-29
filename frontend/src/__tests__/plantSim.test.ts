import { describe, expect, it } from 'vitest';
import {
  CLOSED_LOOP_EXERCISES,
  createPlantForExercise,
  stepPlant,
  type PlantState,
} from '../sim/plantSim';

describe('plantSim closed-loop virtual plant physics', () => {
  it('registers all 14 closed-loop 2.5D exercises', () => {
    expect(CLOSED_LOOP_EXERCISES.size).toBe(14);
    for (const eid of CLOSED_LOOP_EXERCISES) {
      const plant = createPlantForExercise(eid);
      expect(plant, `Expected plant for ${eid}`).not.toBeNull();
    }
    expect(createPlantForExercise('NON_EXISTENT')).toBeNull();
  });

  it('B-01 motor_dol ramps RPM up when motor=TRUE and coasts down on overload/stop', () => {
    let plant = createPlantForExercise('B-01')!;
    expect(plant.kind).toBe('motor_dol');

    // Step with motor ON for 2 seconds
    for (let i = 0; i < 20; i++) {
      const res = stepPlant(plant, { motor: true, fault_lamp: false }, 0.1);
      plant = res.next;
    }
    expect(plant.kind === 'motor_dol' && plant.rpm).toBeGreaterThan(1500);

    // Trigger overload and turn motor OFF for 1.0s (10 ticks of 0.1s)
    if (plant.kind === 'motor_dol') plant = { ...plant, overloadLatched: true };
    let lastInputs: Record<string, unknown> = {};
    for (let i = 0; i < 10; i++) {
      const r = stepPlant(plant, { motor: false, fault_lamp: true }, 0.1);
      plant = r.next;
      lastInputs = r.inputs;
    }
    expect(lastInputs.overload).toBe(true);
    expect(plant.kind === 'motor_dol' && plant.rpm).toBeLessThan(1000);
  });

  it('L-02 vending_sim increments cansDispensed when PLC pulses dispense=TRUE', () => {
    let plant = createPlantForExercise('L-02')!;
    expect(plant.kind).toBe('vending_sim');
    const r1 = stepPlant(plant, { balance: 30, ready_lamp: true, dispense: true }, 0.1);
    expect(r1.next.kind === 'vending_sim' && r1.next.cansDispensed).toBe(1);
    expect(r1.next.kind === 'vending_sim' && r1.next.canDropY).toBe(0);
  });

  it('L-04 crossing_sim asserts train_near during approach and lowers gate when gate_down=TRUE', () => {
    let plant = createPlantForExercise('L-04')!;
    const r1 = stepPlant(plant, { bell: true, flash_a: true, flash_b: false, gate_down: false }, 0.2);
    expect(r1.inputs.train_near).toBe(true);
    const r2 = stepPlant(r1.next, { bell: true, flash_a: false, flash_b: true, gate_down: true }, 0.2);
    expect(r2.next.kind === 'crossing_sim' && r2.next.gateAngle).toBeGreaterThan(-72);
  });

  it('L-03 inspect_line detects NG height box at inspection zone and kicks it when pusher=TRUE', () => {
    let plant = createPlantForExercise('L-03')!;
    if (plant.kind === 'inspect_line') {
      plant = {
        ...plant,
        items: [{ id: 9, pos: 48, defect: 'height', rejected: false, sidePos: 0 }],
      };
    }
    const r1 = stepPlant(plant, { pusher: false, ng_lamp: false }, 0.1);
    expect(r1.inputs.part_present).toBe(true);
    expect(r1.inputs.ng_height).toBe(true);
    expect(r1.inputs.ng_weight).toBe(false);

    const r2 = stepPlant(r1.next, { pusher: true, ng_lamp: true }, 0.1);
    expect(r2.next.kind === 'inspect_line' && r2.next.items[0].rejected).toBe(true);
  });

  it('L-01 corridor_pir triggers pir when pedestrian enters zone and warms lampGlow', () => {
    let plant = createPlantForExercise('L-01')!;
    let sawPir = false;
    for (let i = 0; i < 20; i++) {
      const r = stepPlant(plant, { hall_lamp: sawPir }, 0.1);
      if (r.inputs.pir) sawPir = true;
      plant = r.next;
    }
    expect(sawPir).toBe(true);
    expect(plant.kind === 'corridor_pir' && plant.lampGlow).toBeGreaterThan(0.5);
  });

  it('B-06 stairs_2way outputs sw_down/sw_up cleanly and animates autoWalk', () => {
    let plant = createPlantForExercise('B-06')!;
    let lastInputs: Record<string, unknown> = {};
    for (let i = 0; i < 5; i++) {
      const r = stepPlant(plant, { hall_lamp: false }, 0.1);
      plant = r.next;
      lastInputs = r.inputs;
    }
    expect(lastInputs.sw_down).toBe(true);
    expect(lastInputs.sw_up).toBe(false);
    const r1 = stepPlant(plant, { hall_lamp: true }, 0.2);
    expect(r1.next.kind === 'stairs_2way' && r1.next.walkerPos).toBeGreaterThan(4);
  });

  it('steps every single one of the 14 plants without throwing', () => {
    for (const eid of CLOSED_LOOP_EXERCISES) {
      let plant: PlantState = createPlantForExercise(eid)!;
      for (let i = 0; i < 10; i++) {
        const res = stepPlant(plant, {}, 0.1);
        expect(res.next.kind).toBe(plant.kind);
        expect(res.inputs).toBeTypeOf('object');
        plant = res.next;
      }
    }
  });
});
