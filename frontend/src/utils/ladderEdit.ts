import type { LdIr, LogicNode, OutputNode, PlcVariable, Rung } from '../types/plc';
import { tr } from '../i18n';

let seq = 100;
export const uid = (p: string) => `${p}${Date.now().toString(36).slice(-3)}${++seq}`;

export type FbNode = Extract<OutputNode, { kind: 'fb' }>;
export type FbType = 'TON' | 'TOF' | 'TP' | 'CTU' | 'CTD';
export type CmpOp = Extract<LogicNode, { kind: 'compare' }>['op'];
type CoilOp = Extract<OutputNode, { kind: 'coil' }>['op'];

export function insertSeriesAfter(root: LogicNode, targetId: string, newNode: LogicNode): LogicNode {
  if (targetId === 'ROOT' || root.kind === 'true') {
    if (root.kind === 'true') return newNode;
    if (root.kind === 'series') return { ...root, items: [...root.items, newNode] };
    return { kind: 'series', id: uid('s'), items: [root, newNode] };
  }
  if (root.id === targetId) {
    if (root.kind === 'series') return { ...root, items: [...root.items, newNode] };
    return { kind: 'series', id: uid('s'), items: [root, newNode] };
  }
  if (root.kind === 'series') {
    const idx = root.items.findIndex((it) => it.id === targetId);
    if (idx !== -1) {
      const next = [...root.items];
      next.splice(idx + 1, 0, newNode);
      return { ...root, items: next };
    }
    return { ...root, items: root.items.map((it) => insertSeriesAfter(it, targetId, newNode)) };
  }
  if (root.kind === 'parallel') {
    return { ...root, branches: root.branches.map((br) => insertSeriesAfter(br, targetId, newNode)) };
  }
  return root;
}

export function insertParallelAt(root: LogicNode, targetId: string, newNode: LogicNode): LogicNode {
  if (targetId === 'ROOT' || root.kind === 'true') {
    if (root.kind === 'true') return newNode;
    if (root.kind === 'parallel') return { ...root, branches: [...root.branches, newNode] };
    return { kind: 'parallel', id: uid('p'), branches: [root, newNode] };
  }
  if (root.id === targetId) {
    if (root.kind === 'parallel') return { ...root, branches: [...root.branches, newNode] };
    return { kind: 'parallel', id: uid('p'), branches: [root, newNode] };
  }
  if (root.kind === 'parallel') {
    // Clicking a direct branch inside a parallel block adds a sibling branch right inside it
    const directHit = root.branches.some((br) => br.id === targetId);
    if (directHit) {
      return { ...root, branches: [...root.branches, newNode] };
    }
    return { ...root, branches: root.branches.map((br) => insertParallelAt(br, targetId, newNode)) };
  }
  if (root.kind === 'series') {
    return { ...root, items: root.items.map((it) => insertParallelAt(it, targetId, newNode)) };
  }
  return root;
}


/** 找到指定的輸出改掉；接在計時器後面的線圈也找得到 */
export function mapOutputs(outputs: OutputNode[], id: string, fn: (o: OutputNode) => OutputNode[]): OutputNode[] {
  return outputs.flatMap((o) => {
    if (o.id === id) return fn(o);
    if ((o.kind === 'fb' || o.kind === 'box') && o.eno_outputs?.length) return [{ ...o, eno_outputs: mapOutputs(o.eno_outputs, id, fn) }];
    return [o];
  });
}

/** 選到的是輸出時，它叫什麼；不是這條迴路的輸出就回傳 null */
export function outputLabel(outputs: OutputNode[], id: string): string | null {
  for (const o of outputs) {
    if (o.id === id) return o.kind === 'coil' ? o.var : o.kind === 'fb' ? o.instance : o.kind === 'box' ? o.op : o.title;
    const inner = o.kind === 'fb' || o.kind === 'box' ? outputLabel(o.eno_outputs ?? [], id) : null;
    if (inner) return inner;
  }
  return null;
}

/** 刪掉計時器或計數器時，接在它後面的線圈留在迴路上 */
export const removeOutput = (outputs: OutputNode[], id: string): OutputNode[] =>
  mapOutputs(outputs, id, (o) => ((o.kind === 'fb' || o.kind === 'box') && o.eno_outputs ? o.eno_outputs : []));

const drivenCoils = (outputs: OutputNode[], out = new Set<string>()): Set<string> => {
  for (const o of outputs) {
    if (o.kind === 'coil') out.add(o.var);
    else if (o.kind === 'fb' || o.kind === 'box') drivenCoils(o.eno_outputs ?? [], out);
  }
  return out;
};

/** 新線圈預設的點位：優先挑還沒有線圈的輸出，免得一放上去就變成雙線圈 */
export function freeCoilVar(ir: LdIr): string {
  const writable = ir.variables.filter((v) => v.type.toUpperCase() === 'BOOL' && v.dir !== 'VAR_INPUT' && v.dir !== 'VAR_CONSTANT');
  const used = new Set(ir.rungs.flatMap((r) => [...drivenCoils(r.outputs)]));
  return (writable.find((v) => v.dir === 'VAR_OUTPUT' && !used.has(v.name)) ?? writable.find((v) => !used.has(v.name)) ?? writable[0])?.name ?? 'motor';
}

/** 加線圈：迴路最後是計時器或計數器就接在它後面，不然直接接在迴路上 */
export function addCoil(ir: LdIr, rungId: string, op: CoilOp): LdIr {
  const coil: OutputNode = { kind: 'coil', id: uid('c'), op, var: freeCoilVar(ir) };
  return {
    ...ir,
    rungs: ir.rungs.map((r) => {
      if (r.id !== rungId) return r;
      const last = r.outputs[r.outputs.length - 1];
      if (last?.kind !== 'fb') return { ...r, outputs: [...r.outputs, coil] };
      return { ...r, outputs: [...r.outputs.slice(0, -1), { ...last, eno_outputs: [...(last.eno_outputs ?? []), coil] }] };
    }),
  };
}

/** 每一個計時器和計數器都改一次，包含接在別的方塊後面的 */
export function mapFbs(outputs: OutputNode[], fn: (fb: FbNode) => FbNode): OutputNode[] {
  return outputs.map((o) => {
    const eno = (o.kind === 'fb' || o.kind === 'box') && o.eno_outputs ? { eno_outputs: mapFbs(o.eno_outputs, fn) } : {};
    if (o.kind === 'fb') return fn({ ...o, ...eno });
    return { ...o, ...eno } as OutputNode;
  });
}

const instances = (outputs: OutputNode[]): string[] =>
  outputs.flatMap((o) => (o.kind === 'fb' ? [o.instance, ...instances(o.eno_outputs ?? [])] : o.kind === 'box' ? instances(o.eno_outputs ?? []) : []));

/** t1、t2… 裡第一個沒有人用的名字（IEC 的名稱不分大小寫） */
export function freeName(taken: Iterable<string>, prefix: string): string {
  const used = new Set([...taken].map((n) => n.toLowerCase()));
  for (let i = 1; ; i++) if (!used.has(`${prefix}${i}`)) return `${prefix}${i}`;
}

/** 一個實例只能給一個方塊用：先拿宣告了還沒用的，沒有就宣告新的 */
export function claimInstance(ir: LdIr, type: FbType): { name: string; variables: PlcVariable[] } {
  const used = new Set(ir.rungs.flatMap((r) => instances(r.outputs)));
  const idle = ir.variables.find((v) => v.type.toUpperCase() === type && !used.has(v.name));
  if (idle) return { name: idle.name, variables: ir.variables };
  const name = freeName(ir.variables.map((v) => v.name), type.startsWith('T') ? 't' : 'c');
  return { name, variables: [...ir.variables, { name, type, dir: 'VAR', comment: tr('{0} 實例', type) }] };
}

export const fbParams = (type: FbType): Record<string, string> =>
  type === 'CTU' ? { PV: '3', R: '' } : type === 'CTD' ? { PV: '3', LD: '' } : { PT: 'T#2s' };

/** 加計時器或計數器：放在線圈的前面。迴路上已經有別的方塊時，另外並排一個 */
export function addFb(ir: LdIr, rungId: string, type: FbType): LdIr {
  const { name, variables } = claimInstance(ir, type);
  const fb = (eno: OutputNode[]): FbNode => ({ kind: 'fb', id: uid('fb'), fb_type: type, instance: name, params: fbParams(type), eno_outputs: eno });
  const place = (r: Rung): OutputNode[] => (r.outputs.every((o) => o.kind === 'coil') ? [fb(r.outputs)] : [...r.outputs, fb([])]);
  return { ...ir, variables, rungs: ir.rungs.map((r) => (r.id === rungId ? { ...r, outputs: place(r) } : r)) };
}

const NUMERIC = new Set(['SINT', 'INT', 'DINT', 'LINT', 'USINT', 'UINT', 'UDINT', 'ULINT', 'REAL', 'LREAL', 'TIME', 'TOD', 'TIME_OF_DAY']);

/** 可以拿來比大小的點位：數字、時間，還有計時器的 ET 和計數器的 CV */
export function numericOperands(vars: PlcVariable[]): PlcVariable[] {
  return [
    ...vars.filter((v) => NUMERIC.has(v.type.toUpperCase()) && v.dir !== 'VAR_CONSTANT'),
    ...vars.flatMap((v): PlcVariable[] => {
      const t = v.type.toUpperCase();
      if (t === 'TON' || t === 'TOF' || t === 'TP') return [{ name: `${v.name}.ET`, type: 'TIME', dir: 'VAR' }];
      if (t === 'CTU' || t === 'CTD') return [{ name: `${v.name}.CV`, type: 'INT', dir: 'VAR' }];
      return [];
    }),
  ];
}

/** 接點可以看的點位：BOOL，還有計時器、計數器的 Q */
export function contactOperands(vars: PlcVariable[]): PlcVariable[] {
  return [
    ...vars.filter((v) => v.type.toUpperCase() === 'BOOL'),
    ...vars.filter((v) => ['TON', 'TOF', 'TP', 'CTU', 'CTD'].includes(v.type.toUpperCase())).map((v): PlcVariable => ({ name: `${v.name}.Q`, type: 'BOOL', dir: 'VAR' })),
  ];
}

const FIRST_LIMIT: Record<string, string> = { REAL: '0.0', LREAL: '0.0', TIME: 'T#1s', TOD: 'TOD#08:00:00', TIME_OF_DAY: 'TOD#08:00:00' };

export function newCompare(vars: PlcVariable[], op: CmpOp): LogicNode | null {
  const list = numericOperands(vars);
  const left = list.find((v) => v.dir === 'VAR_INPUT') ?? list[0];
  if (!left) return null;
  return { kind: 'compare', id: uid('cmp'), op, left: left.name, right: FIRST_LIMIT[left.type.toUpperCase()] ?? '0' };
}

const freshLogic = (node: LogicNode): LogicNode => {
  if (node.kind === 'series') return { ...node, id: uid('s'), items: node.items.map(freshLogic) };
  if (node.kind === 'parallel') return { ...node, id: uid('p'), branches: node.branches.map(freshLogic) };
  return { ...node, id: uid('n') };
};

/** 複製一條迴路。計時器和計數器要換成自己的實例，不然兩條會搶同一個 */
export function duplicateRungAt(ir: LdIr, idx: number): LdIr {
  let variables = ir.variables;
  const fresh = (o: OutputNode): OutputNode => {
    const copy = { ...o, id: uid('o') } as OutputNode;
    if ((copy.kind === 'fb' || copy.kind === 'box') && copy.eno_outputs) copy.eno_outputs = copy.eno_outputs.map(fresh);
    if (copy.kind === 'fb') {
      const prefix = copy.fb_type.startsWith('T') ? 't' : copy.fb_type.startsWith('C') ? 'c' : 'f';
      const name = freeName(variables.map((v) => v.name), prefix);
      variables = [...variables, { name, type: copy.fb_type, dir: 'VAR', comment: tr('{0} 實例', copy.fb_type) }];
      copy.instance = name;
      copy.params = { ...copy.params };
    }
    return copy;
  };
  const src = ir.rungs[idx];
  const copy: Rung = {
    id: uid('r'),
    comment: src.comment ? tr('{0}（複本）', src.comment) : tr('複製的迴路'),
    logic: freshLogic(src.logic),
    outputs: src.outputs.map(fresh),
  };
  return { ...ir, variables, rungs: [...ir.rungs.slice(0, idx + 1), copy, ...ir.rungs.slice(idx + 1)] };
}
