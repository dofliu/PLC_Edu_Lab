/** 點位表：執行環境會把名稱轉成小寫，畫面上要用學生自己寫的名稱與說明 */
import type { Point } from '../iso/machine';
import type { PlcVariable, SimSchemaVar } from '../types/plc';

const SECTION: Record<string, string> = { VAR_INPUT: 'input', VAR_OUTPUT: 'output' };

/** 還沒編譯成功時先照點位表，成功後以執行環境回報的為準 */
export function pointsOf(schema: readonly SimSchemaVar[], variables: readonly PlcVariable[]): Point[] {
  if (schema.length === 0) {
    return variables.map((v) => ({ id: v.name.toLowerCase(), name: v.name, type: v.type, section: SECTION[v.dir] ?? 'local', comment: v.comment || '' }));
  }
  const known = new Map(variables.map((v) => [v.name.toLowerCase(), v]));
  return schema.map((v) => {
    const mine = known.get(v.name.toLowerCase());
    return { id: v.name, name: mine?.name ?? v.name, type: v.type, section: v.section, comment: mine?.comment || '' };
  });
}

/** 用學生寫的名稱或執行環境的小寫名稱都查得到說明 */
export const commentsOf = (variables: readonly PlcVariable[]) =>
  new Map(variables.flatMap((v) => [v.name, v.name.toLowerCase()].map((k): [string, string] => [k, v.comment || ''])));
