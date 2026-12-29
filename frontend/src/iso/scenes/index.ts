import type { IsoScene } from '../engine';
import type { Machine } from '../machine';
import { conveyor, conveyorMachine } from './conveyor';
import { crossing, crossingMachine } from './crossing';
import { elevator, elevatorMachine } from './elevator';
import { motor } from './motor';
import { tank, tankMachine } from './tank';

export type { MotorDrive } from './motor';
export type SceneId = 'motor' | 'conveyor' | 'elevator' | 'tank' | 'crossing';

// 各場景的狀態型別不同，對外一律以「不透明狀態」操作：init → step → draw。
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const SCENES: Record<SceneId, IsoScene<any, any>> = { motor, conveyor, elevator, tank, crossing };

/** 題目對應的閉迴路機台：場景加上會跟學生程式互相傳訊號的機台 */
export interface Rig {
  scene: SceneId;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  machine: Machine<any>;
}

const RIGS: Record<string, Rig> = {
  'BM-05': { scene: 'tank', machine: tankMachine },
  'BM-06': { scene: 'conveyor', machine: conveyorMachine },
  'BM-13': { scene: 'elevator', machine: elevatorMachine },
  'L-04': { scene: 'crossing', machine: crossingMachine },
};

export const rigFor = (exerciseId: string | undefined): Rig | null => RIGS[exerciseId ?? ''] ?? null;

const NONE: ReadonlySet<string> = new Set();
/** 場景在兩次掃描之間要補間的欄位 */
export const rigSmooth = (scene: SceneId): ReadonlySet<string> =>
  Object.values(RIGS).find((r) => r.scene === scene)?.machine.smooth ?? NONE;
