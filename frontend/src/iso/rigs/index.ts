/** 題號對應的機台。要加新題目：在這個資料夾寫好 defineRig，再登記到這裡 */
import type { Rig } from '../rig';
import { conveyor, conveyorMachine } from '../scenes/conveyor';
import { crossing, crossingMachine } from '../scenes/crossing';
import { elevator, elevatorMachine } from '../scenes/elevator';
import { motor, motorMachine } from '../scenes/motor';
import { tank, tankMachine } from '../scenes/tank';
import { bench } from './bench';
import * as building from './building';
import * as fluids from './fluids';
import * as lights from './lights';
import * as lines from './lines';
import * as motors from './motors';
import * as process from './process';

export const RIGS: Record<string, Rig> = {
  'G0-01': lights.circuitBoard,
  'G0-02': fluids.gateValve,
  'G0-03': motors.twoButtons,
  'G0-04': lights.jogLatch,
  'G0-05': motors.delayFan,
  'G0-06': lines.pulseCounter,
  'B-01': { view: motor, machine: motorMachine },
  'B-02': motors.fwdRev,
  'B-03': motors.safetyCell,
  'B-04': motors.starDelta,
  'B-05': building.parkingRetain,
  'B-06': lights.stairs,
  'L-01': lights.corridor,
  'L-02': building.vending,
  'L-03': lines.inspection,
  'L-04': { view: crossing, machine: crossingMachine },
  'L-05': fluids.twinPumps,
  'L-06': building.washroom,
  'L-07': building.fireFloor,
  'L-08': building.parkingFive,
  'BM-04': building.crossroads,
  'BM-05': { view: tank, machine: tankMachine },
  'BM-06': { view: conveyor, machine: conveyorMachine },
  'BM-08': building.alarmPanel,
  'BM-09': fluids.boosterPump,
  'BM-11': process.batchDosing,
  'BM-12': process.mixingTank,
  'BM-13': { view: elevator, machine: elevatorMachine },
  'BM-14': process.furnace,
  'BM-15': fluids.flowLoop,
  'BM-16': lines.pressStation,
  'BM-17': building.carWash,
  'BM-18': building.autoDoor,
  'BM-19': process.compressors,
  'BM-20': lines.packing,
  'BM-21': fluids.sumpPit,
  'BM-22': lines.grading,
  'BM-23': building.signalTower,
  'BM-24': lines.twoSpeed,
  'BM-25': motors.winder,
  'BM-26': fluids.dosing,
  'BM-27': process.cipSkid,
  'BM-28': motors.indexTable,
  'BM-29': lights.siteLighting,
  'BM-30': motors.hourMeter,
};

/** 沙盒和還沒有專屬機台的題目，用照點位表擺設備的實習台 */
export const rigFor = (exerciseId?: string): Rig => (exerciseId && RIGS[exerciseId]) || bench;
