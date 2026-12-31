import type { OutputNode, PlcVariable, Rung, SimState } from '../types/plc';
import { rungPower } from './powerFlow';

/**
 * 輸出點位的代表色。機台上的標籤、輸出燈號、階梯圖裡驅動它的那條迴路都用同一個顏色，
 * 「哪條迴路讓哪個東西動起來」一眼就對得上。顏色只是輔助：每個地方同時都有點位名稱。
 *
 * 選色的限制：綠色留給「通電」、紅色留給警示、淺藍是感測器標籤，這三種都不用；
 * 每個顏色都夠亮，上面放深色字看得清楚。前六個差異最大，題庫裡最多的一題有七個輸出。
 */
export const SIGNAL_COLORS = ['#6C9BFF', '#F472B6', '#FFB703', '#A78BFA', '#FB923C', '#D9B38C', '#E879F9', '#9FB0BD'] as const;

export type SignalColors = ReadonlyMap<string, string>;

const EMPTY: SignalColors = new Map();

/** 依宣告順序給每個 BOOL 輸出一個顏色；超過色票數量就從頭輪 */
export function outputColors(variables: readonly Pick<PlcVariable, 'name' | 'type' | 'dir'>[] | null | undefined): SignalColors {
  if (!variables) return EMPTY;
  const outs = variables.filter((v) => v.dir === 'VAR_OUTPUT' && v.type.toUpperCase() === 'BOOL');
  return new Map(outs.map((v, i) => [v.name, SIGNAL_COLORS[i % SIGNAL_COLORS.length]]));
}

export type Coil = Extract<OutputNode, { kind: 'coil' }>;

/** 迴路右邊所有的線圈，包含接在方塊 ENO 後面的 */
function coils(outputs: readonly OutputNode[], nested = false): { coil: Coil; nested: boolean }[] {
  return outputs.flatMap((o) => {
    if (o.kind === 'coil') return [{ coil: o, nested }];
    const sub = 'eno_outputs' in o && o.eno_outputs ? o.eno_outputs : [];
    return coils(sub, true);
  });
}

/**
 * 這個線圈是不是正讓它的輸出動作。powered 是線圈前面有沒有電。
 * 一般線圈：有電而且輸出是 TRUE；SET 線圈：輸出還保持著；反相線圈：沒電所以輸出是 TRUE。
 * RESET 線圈是讓輸出停下來的，不算。
 */
export function coilDrives(coil: Coil, powered: boolean, state: SimState | null): boolean {
  if (!state || !state.vars[coil.var] || coil.op === 'RESET') return false;
  if (coil.op === 'SET') return true;
  return coil.op === 'NEG' ? !powered : powered;
}

/** 這條迴路現在正讓哪一個輸出動作。沒有就回傳 null。 */
export function drivenOutput(rung: Rung, colors: SignalColors, state: SimState | null): string | null {
  if (!state || colors.size === 0) return null;
  const list = coils(rung.outputs).filter(({ coil }) => colors.has(coil.var) && Boolean(state.vars[coil.var]));
  if (list.length === 0) return null;
  const powered = rungPower(rung, state);
  // 接在功能塊後面的線圈由功能塊的輸出供電：輸出是 TRUE 就代表它有電
  const hit = list.find(({ coil, nested }) => coilDrives(coil, nested ? coil.op !== 'NEG' : powered, state));
  return hit ? hit.coil.var : null;
}

/** 哪幾條迴路會寫到這個輸出（不分一般、SET、RESET） */
export function rungsWriting(rungs: readonly Rung[], name: string): string[] {
  return rungs.filter((r) => coils(r.outputs).some(({ coil }) => coil.var === name)).map((r) => r.id);
}
