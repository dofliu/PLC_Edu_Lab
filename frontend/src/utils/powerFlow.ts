import type { LogicNode, OutputNode, Rung, SimState } from '../types/plc';

const san = (s: string) => String(s || 'x').replace(/[^A-Za-z0-9_]/g, '_');

/** 讀取變數、功能塊輸出（t1.Q）或常數 */
export function readOperand(name: string, state: SimState | null): boolean | number | string {
  if (!state) return false;
  if (name in state.vars) return state.vars[name];
  const m = /^([A-Za-z_]\w*)\.(\w+)$/.exec(name);
  const fb = m && state.fbs[m[1]];
  if (m && fb) {
    const pin = m[2].toUpperCase();
    if (pin === 'Q' || pin === 'Q1') return Boolean(fb.Q ?? fb.Q1);
    if (pin === 'ET') return fb.ET ?? 0;
    if (pin === 'CV') return fb.CV ?? 0;
  }
  if (/^true$/i.test(name)) return true;
  if (/^false$/i.test(name)) return false;
  const n = Number(name);
  return name.trim() !== '' && !Number.isNaN(n) ? n : false;
}

/**
 * 每個節點「自己是否導通」。以 Ladder 作答時用引擎掃描當下的探針值；
 * 以 ST 作答時沒有探針，改由變數現值推算。
 */
export function conducts(node: LogicNode, rungId: string, state: SimState | null): boolean {
  if (!state) return false;
  const key = `__pf_${san(rungId)}_${san(node.id || '')}`;
  if (node.id && key in state.pf) return Boolean(state.pf[key]);
  switch (node.kind) {
    case 'true':
      return true;
    case 'contact': {
      const v = Boolean(readOperand(node.var, state));
      if (node.op === 'NC') return !v;
      // 邊緣接點只導通一個掃描週期，沒有探針時無法從現值得知
      return node.op === 'NO' ? v : false;
    }
    case 'compare': {
      const l = Number(readOperand(node.left, state));
      const r = Number(readOperand(node.right, state));
      const table: Record<string, boolean> = { EQ: l === r, NE: l !== r, GT: l > r, GE: l >= r, LT: l < r, LE: l <= r };
      return Boolean(table[node.op]);
    }
    case 'series':
      return node.items.every((it) => conducts(it, rungId, state));
    case 'parallel':
      return node.branches.some((br) => conducts(br, rungId, state));
  }
}

export function rungPower(rung: Rung, state: SimState | null): boolean {
  if (!state) return false;
  const key = `__pf_${san(rung.id)}_pwr`;
  return key in state.pf ? Boolean(state.pf[key]) : conducts(rung.logic, rung.id, state);
}

/** 功能塊的 Q 是否成立；線圈則看它有沒有被供電 */
export function outputActive(out: OutputNode, powered: boolean, state: SimState | null): boolean {
  if (out.kind !== 'fb') return powered;
  const fb = state?.fbs[out.instance];
  return Boolean(fb?.Q ?? fb?.Q1);
}
