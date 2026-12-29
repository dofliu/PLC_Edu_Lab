import type { IsoScene } from '../engine';
import { conveyor } from './conveyor';
import { crossing } from './crossing';
import { elevator } from './elevator';
import { motor } from './motor';
import { tank } from './tank';

export type { MotorDrive } from './motor';
export type SceneId = 'motor' | 'conveyor' | 'elevator' | 'tank' | 'crossing';

// 各場景的狀態型別不同，對外一律以「不透明狀態」操作：init → step → draw。
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const SCENES: Record<SceneId, IsoScene<any, any>> = { motor, conveyor, elevator, tank, crossing };
