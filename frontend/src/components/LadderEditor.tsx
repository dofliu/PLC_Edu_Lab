import React, { useEffect, useRef, useState } from 'react';
import type { Diagnostic, LdIr, LogicNode, OutputNode, PlcVariable, Rung, SimState } from '../types/plc';
import { conducts, outputActive, readOperand, rungPower } from '../utils/powerFlow';

interface Props {
  ldIr: LdIr;
  readOnly?: boolean;
  /** 目前掃描結果；沒有時只畫迴路，不畫能流 */
  sim?: SimState | null;
  diagnostics?: Diagnostic[];
  highlightedRungId?: string | null;
  onHighlightRung?: (rungId: string | null) => void;
  onChange?: (next: LdIr) => void;
}

interface Selection {
  rungId: string;
  nodeId: string; // 'ROOT' or specific LogicNode.id
}

let seq = 100;
const uid = (p: string) => `${p}${Date.now().toString(36).slice(-3)}${++seq}`;

const CONTACT_NAME = { NO: '常開', NC: '常閉', P: '正緣', N: '負緣' } as const;
const COIL_NAME = { NORMAL: '一般線圈', NEG: '反相線圈', SET: '置位線圈（SET）', RESET: '復位線圈（RESET）' } as const;
const COIL_MARK = { NORMAL: '', NEG: '/', SET: 'S', RESET: 'R' } as const;

const NEXT_CONTACT_OP: Record<'NO' | 'NC' | 'P' | 'N', 'NO' | 'NC' | 'P' | 'N'> = {
  NO: 'NC',
  NC: 'P',
  P: 'N',
  N: 'NO',
};
const NEXT_COIL_OP: Record<'NORMAL' | 'NEG' | 'SET' | 'RESET', 'NORMAL' | 'NEG' | 'SET' | 'RESET'> = {
  NORMAL: 'SET',
  SET: 'RESET',
  RESET: 'NEG',
  NEG: 'NORMAL',
};
const CMP_SYM: Record<string, string> = {
  EQ: '=',
  NE: '≠',
  GT: '>',
  GE: '≥',
  LT: '<',
  LE: '≤',
};
type CmpOp = Extract<LogicNode, { kind: 'compare' }>['op'];
const CMP_NAME: Record<CmpOp, string> = { GT: '大於', GE: '大於等於', LT: '小於', LE: '小於等於', EQ: '等於', NE: '不等於' };
const NEXT_CMP_OP: Record<CmpOp, CmpOp> = { GT: 'GE', GE: 'LT', LT: 'LE', LE: 'EQ', EQ: 'NE', NE: 'GT' };

type FbNode = Extract<OutputNode, { kind: 'fb' }>;
/** 同一類的功能方塊可以直接換種類：計時器三種、計數器兩種 */
const NEXT_FB_TYPE: Partial<Record<FbNode['fb_type'], FbNode['fb_type']>> = { TON: 'TOF', TOF: 'TP', TP: 'TON', CTU: 'CTD', CTD: 'CTU' };
/** 上數的歸零腳和下數的載入腳位置相同，換種類時把填好的訊號帶過去 */
const FB_PIN_RENAME: Partial<Record<FbNode['fb_type'], Record<string, string>>> = { CTU: { R: 'LD' }, CTD: { LD: 'R' } };

function collectUsedVars(node: LogicNode, out = new Set<string>()): Set<string> {
  if (node.kind === 'contact') out.add(node.var);
  else if (node.kind === 'series') node.items.forEach((it) => collectUsedVars(it, out));
  else if (node.kind === 'parallel') node.branches.forEach((br) => collectUsedVars(br, out));
  return out;
}

function findNodeLabel(node: LogicNode, targetId: string): string | null {
  if (node.id === targetId) {
    if (node.kind === 'contact') return node.var;
    if (node.kind === 'parallel') return '並聯群組';
    if (node.kind === 'series') return '串聯群組';
    if (node.kind === 'compare') return `${node.left}${CMP_SYM[node.op] || node.op}${node.right}`;
    return '節點';
  }
  if (node.kind === 'series') {
    for (const it of node.items) {
      const hit = findNodeLabel(it, targetId);
      if (hit) return hit;
    }
  } else if (node.kind === 'parallel') {
    for (const br of node.branches) {
      const hit = findNodeLabel(br, targetId);
      if (hit) return hit;
    }
  }
  return null;
}

function insertSeriesAfter(root: LogicNode, targetId: string, newNode: LogicNode): LogicNode {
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

function insertParallelAt(root: LogicNode, targetId: string, newNode: LogicNode): LogicNode {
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

export const LadderEditor: React.FC<Props> = ({
  ldIr,
  readOnly = false,
  sim = null,
  diagnostics = [],
  highlightedRungId = null,
  onHighlightRung,
  onChange,
}) => {
  const [selected, setSelected] = useState<Selection | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!selected || selected.nodeId === 'ROOT') return;
    const raf = window.requestAnimationFrame(() => {
      const el = containerRef.current?.querySelector('.ld-node.selected, .ld-parallel.selected, .ld-box.selected');
      el?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [selected, ldIr]);

  const boolVars = ldIr.variables.filter((v) => v.type.toUpperCase() === 'BOOL');
  const inputBoolVars = boolVars.filter((v) => v.dir === 'VAR_INPUT');
  const writableBoolVars = boolVars.filter((v) => v.dir !== 'VAR_INPUT' && v.dir !== 'VAR_CONSTANT');
  const fbVars = ldIr.variables.filter((v) => ['TON', 'TOF', 'TP', 'CTU', 'CTD', 'CTUD', 'RS', 'SR'].includes(v.type.toUpperCase()));

  const warnRungs = new Set(diagnostics.filter((d) => d.rung_id).map((d) => d.rung_id!));

  const updateRung = (rid: string, updater: (r: Rung) => Rung) => {
    if (!onChange || readOnly) return;
    onChange({
      ...ldIr,
      rungs: ldIr.rungs.map((r) => (r.id === rid ? updater(r) : r)),
    });
  };

  const mapLogic = (node: LogicNode, fn: (n: LogicNode) => LogicNode | null): LogicNode => {
    if (node.kind === 'series') {
      const items = node.items.map((it) => mapLogic(it, fn)).filter((x): x is LogicNode => x !== null && x.kind !== 'true');
      if (items.length === 0) return { kind: 'true' };
      if (items.length === 1) return items[0];
      return fn({ ...node, items }) ?? { kind: 'true' };
    }
    if (node.kind === 'parallel') {
      const branches = node.branches.map((br) => mapLogic(br, fn)).filter((x): x is LogicNode => x !== null && x.kind !== 'true');
      if (branches.length === 0) return { kind: 'true' };
      if (branches.length === 1) return branches[0];
      return fn({ ...node, branches }) ?? { kind: 'true' };
    }
    return fn(node) ?? { kind: 'true' };
  };

  const pickSmartVar = (rung: Rung, preferOutput = false): string => {
    const used = collectUsedVars(rung.logic);
    if (preferOutput) {
      const unusedOut = writableBoolVars.find((v) => !used.has(v.name));
      if (unusedOut) return unusedOut.name;
    }
    const unusedIn = inputBoolVars.find((v) => !used.has(v.name));
    if (unusedIn) return unusedIn.name;
    const unusedAny = boolVars.find((v) => !used.has(v.name));
    if (unusedAny) return unusedAny.name;
    return writableBoolVars[0]?.name || boolVars[0]?.name || 'start';
  };

  const getActiveTarget = (rung: Rung): { nodeId: string; label: string } => {
    if (selected && selected.rungId === rung.id && selected.nodeId !== 'ROOT') {
      const label = findNodeLabel(rung.logic, selected.nodeId);
      if (label) return { nodeId: selected.nodeId, label };
    }
    return { nodeId: 'ROOT', label: '整條迴路' };
  };

  const addSeriesContact = (rung: Rung, op: 'NO' | 'NC' | 'P' | 'N', targetId?: string) => {
    const tid = targetId ?? getActiveTarget(rung).nodeId;
    const vname = pickSmartVar(rung, false);
    const newNode: LogicNode = { kind: 'contact', id: uid('n'), op, var: vname };
    updateRung(rung.id, (r) => ({ ...r, logic: insertSeriesAfter(r.logic, tid, newNode) }));
    setSelected({ rungId: rung.id, nodeId: newNode.id });
  };

  const addParallelBranch = (rung: Rung, targetId: string) => {
    // When wrapping a specific contact on a latch rung (like 'start'), prefer unused input or output
    const vname = pickSmartVar(rung, targetId !== 'ROOT');
    const newBranch: LogicNode = { kind: 'contact', id: uid('n'), op: 'NO', var: vname };
    updateRung(rung.id, (r) => ({ ...r, logic: insertParallelAt(r.logic, targetId, newBranch) }));
    setSelected({ rungId: rung.id, nodeId: newBranch.id });
  };

  const addTimerOutput = (rid: string, ftype: 'TON' | 'CTU') => {
    if (!onChange || readOnly) return;
    let inst = fbVars.find((v) => v.type.toUpperCase() === ftype)?.name;
    let nextVars: PlcVariable[] = ldIr.variables;
    if (!inst) {
      inst = ftype === 'TON' ? `t_${uid('')}` : `c_${uid('')}`;
      nextVars = [...ldIr.variables, { name: inst, type: ftype, dir: 'VAR', comment: `${ftype} 實例` }];
    }
    const fbOut: OutputNode =
      ftype === 'TON'
        ? { kind: 'fb', id: uid('fb'), fb_type: 'TON', instance: inst, params: { PT: 'T#2s' }, eno_outputs: [] }
        : { kind: 'fb', id: uid('fb'), fb_type: 'CTU', instance: inst, params: { PV: '3' }, eno_outputs: [] };
    onChange({
      ...ldIr,
      variables: nextVars,
      rungs: ldIr.rungs.map((r) => (r.id === rid ? { ...r, outputs: [...r.outputs, fbOut] } : r)),
    });
  };

  /** 換功能方塊的種類，點位表裡的實例型別要跟著改，不然編譯會對不上 */
  const switchFbType = (out: FbNode) => {
    const next = NEXT_FB_TYPE[out.fb_type];
    if (!onChange || readOnly || !next) return;
    const rename = FB_PIN_RENAME[out.fb_type] ?? {};
    const retype = (o: OutputNode): OutputNode =>
      o.kind === 'fb' && o.instance === out.instance
        ? { ...o, fb_type: next, params: Object.fromEntries(Object.entries(o.params).map(([k, v]) => [rename[k] ?? k, v])) }
        : o;
    onChange({
      ...ldIr,
      variables: ldIr.variables.map((v) => (v.name === out.instance ? { ...v, type: next } : v)),
      rungs: ldIr.rungs.map((r) => ({ ...r, outputs: r.outputs.map(retype) })),
    });
  };

  const addRung = () => {
    if (!onChange || readOnly) return;
    const inVar = boolVars[0]?.name || 'start';
    const outVar = writableBoolVars[0]?.name || 'motor';
    const rid = uid('r');
    onChange({
      ...ldIr,
      rungs: [
        ...ldIr.rungs,
        {
          id: rid,
          comment: '新增階梯迴路',
          logic: { kind: 'contact', id: uid('n'), op: 'NO', var: inVar },
          outputs: [{ kind: 'coil', id: uid('c'), op: 'NORMAL', var: outVar }],
        },
      ],
    });
    setSelected({ rungId: rid, nodeId: 'ROOT' });
  };

  const cloneLogicFresh = (node: LogicNode): LogicNode => {
    if (node.kind === 'series') {
      return { ...node, id: uid('s'), items: node.items.map(cloneLogicFresh) };
    }
    if (node.kind === 'parallel') {
      return { ...node, id: uid('p'), branches: node.branches.map(cloneLogicFresh) };
    }
    if (node.kind === 'contact') return { ...node, id: uid('n') };
    if (node.kind === 'compare') return { ...node, id: uid('cmp') };
    return { kind: 'true', id: uid('t') };
  };

  const cloneOutputFresh = (out: OutputNode): OutputNode => {
    if (out.kind === 'coil') return { ...out, id: uid('c') };
    if (out.kind === 'fb') {
      return {
        ...out,
        id: uid('fb'),
        params: { ...out.params },
        eno_outputs: out.eno_outputs?.map(cloneOutputFresh),
      };
    }
    if (out.kind === 'box') {
      return {
        ...out,
        id: uid('bx'),
        inputs: { ...out.inputs },
        eno_outputs: out.eno_outputs?.map(cloneOutputFresh),
      };
    }
    return { ...out, id: uid('st') };
  };

  const moveRung = (idx: number, delta: -1 | 1) => {
    if (!onChange || readOnly) return;
    const target = idx + delta;
    if (target < 0 || target >= ldIr.rungs.length) return;
    const next = [...ldIr.rungs];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    onChange({ ...ldIr, rungs: next });
  };

  const duplicateRung = (idx: number) => {
    if (!onChange || readOnly) return;
    const src = ldIr.rungs[idx];
    const rid = uid('r');
    const copy: Rung = {
      id: rid,
      comment: src.comment ? `${src.comment}（複本）` : '複製的迴路',
      logic: cloneLogicFresh(src.logic),
      outputs: src.outputs.map(cloneOutputFresh),
    };
    const next = [...ldIr.rungs];
    next.splice(idx + 1, 0, copy);
    onChange({ ...ldIr, rungs: next });
    setSelected({ rungId: rid, nodeId: 'ROOT' });
  };

  const addTemplateRung = (tpl: 'latch' | 'ton' | 'ctu') => {
    if (!onChange || readOnly) return;
    const rid = uid('r');
    const in1 = inputBoolVars[0]?.name || boolVars[0]?.name || 'start';
    const in2 = inputBoolVars[1]?.name || inputBoolVars[0]?.name || 'stop';
    const out1 = writableBoolVars[0]?.name || 'motor';

    if (tpl === 'latch') {
      const rung: Rung = {
        id: rid,
        comment: '啟動、自保持、停止優先',
        logic: {
          kind: 'series',
          id: uid('s'),
          items: [
            {
              kind: 'parallel',
              id: uid('p'),
              branches: [
                { kind: 'contact', id: uid('n'), op: 'NO', var: in1 },
                { kind: 'contact', id: uid('n'), op: 'NO', var: out1 },
              ],
            },
            { kind: 'contact', id: uid('n'), op: 'NC', var: in2 },
          ],
        },
        outputs: [{ kind: 'coil', id: uid('c'), op: 'NORMAL', var: out1 }],
      };
      onChange({ ...ldIr, rungs: [...ldIr.rungs, rung] });
      setSelected({ rungId: rid, nodeId: 'ROOT' });
      return;
    }

    const ftype = tpl === 'ton' ? 'TON' : 'CTU';
    let inst = fbVars.find((v) => v.type.toUpperCase() === ftype)?.name;
    let nextVars: PlcVariable[] = ldIr.variables;
    if (!inst) {
      inst = ftype === 'TON' ? `t_${uid('')}` : `c_${uid('')}`;
      nextVars = [...ldIr.variables, { name: inst, type: ftype, dir: 'VAR', comment: `${ftype} 實例` }];
    }
    const fbOut: OutputNode =
      ftype === 'TON'
        ? {
            kind: 'fb',
            id: uid('fb'),
            fb_type: 'TON',
            instance: inst,
            params: { PT: 'T#2s' },
            eno_outputs: [{ kind: 'coil', id: uid('c'), op: 'NORMAL', var: out1 }],
          }
        : {
            kind: 'fb',
            id: uid('fb'),
            fb_type: 'CTU',
            instance: inst,
            params: { PV: '3' },
            eno_outputs: [{ kind: 'coil', id: uid('c'), op: 'NORMAL', var: out1 }],
          };
    const rung: Rung = {
      id: rid,
      comment: ftype === 'TON' ? '成立 2 秒後才輸出' : '計滿 3 次輸出',
      logic: { kind: 'contact', id: uid('n'), op: ftype === 'CTU' ? 'P' : 'NO', var: in1 },
      outputs: [fbOut],
    };
    onChange({ ...ldIr, variables: nextVars, rungs: [...ldIr.rungs, rung] });
    setSelected({ rungId: rid, nodeId: 'ROOT' });
  };

  /** 接點或線圈下方的現值；沒有掃描結果時留白，保持線路對齊 */
  const renderValue = (name: string) => {
    if (!sim) return <span className="ld-val" />;
    const v = readOperand(name, sim);
    const text = typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : String(v);
    return <span className={`ld-val ${v === true ? 'on' : ''}`}>{text}</span>;
  };

  const renderVarPicker = (value: string, options: PlcVariable[], label: string, onPick: (name: string) => void) =>
    readOnly ? (
      <span className="ld-name" title={value}>
        {value}
      </span>
    ) : (
      <select
        className="ld-name"
        value={value}
        aria-label={label}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => onPick(e.target.value)}
      >
        {!options.some((v) => v.name === value) && <option value={value}>{value}</option>}
        {options.map((v) => (
          <option key={v.name} value={v.name}>
            {v.name}
          </option>
        ))}
      </select>
    );

  /**
   * live 代表電流已經走到這個元件的左側。
   * 每個元件的接線高度都固定在 --ld-y，串聯、並聯與方塊才會對齊在同一條線上。
   */
  const renderLogic = (node: LogicNode, rung: Rung, live: boolean): React.ReactNode => {
    const rid = rung.id;
    const isSel = !readOnly && selected?.rungId === rid && selected?.nodeId === node.id;
    const select = (e: React.MouseEvent) => {
      if (readOnly || !node.id) return;
      e.stopPropagation();
      setSelected({ rungId: rid, nodeId: node.id });
    };

    if (node.kind === 'true') return <i className={`ld-wire grow ${live ? 'on' : ''}`} />;

    if (node.kind === 'series') {
      let on = live;
      return (
        <div className="ld-series">
          {node.items.map((it, i) => {
            const cell = renderLogic(it, rung, on);
            on = on && conducts(it, rid, sim);
            return <React.Fragment key={it.id || i}>{cell}</React.Fragment>;
          })}
          <i className={`ld-wire grow ${on ? 'on' : ''}`} />
        </div>
      );
    }

    if (node.kind === 'parallel') {
      const out = live && conducts(node, rid, sim);
      return (
        <div className={`ld-parallel ${live ? 'in-on' : ''} ${out ? 'out-on' : ''} ${isSel ? 'selected' : ''}`} onClick={select}>
          {node.branches.map((br, i) => (
            <div key={br.id || i} className="ld-branch">
              <i className={`ld-wire ${live ? 'on' : ''}`} />
              {renderLogic(br, rung, live)}
              <i className={`ld-wire grow ${live && conducts(br, rid, sim) ? 'on' : ''}`} />
            </div>
          ))}
        </div>
      );
    }

    const closed = conducts(node, rid, sim);
    const out = live && closed;

    if (node.kind === 'compare') {
      const change = (next: Partial<Extract<LogicNode, { kind: 'compare' }>>) =>
        updateRung(rid, (r) => ({ ...r, logic: mapLogic(r.logic, (n) => (n.id === node.id && n.kind === 'compare' ? { ...n, ...next } : n)) }));
      return (
        <div className={`ld-cell ${isSel ? 'selected' : ''}`} onClick={select}>
          <i className={`ld-wire ${live ? 'on' : ''}`} />
          <div className={`ld-box ${closed ? 'on' : ''} ${isSel ? 'selected' : ''}`}>
            <b>比較</b>
            {readOnly ? (
              <span>
                {node.left} {CMP_SYM[node.op] || node.op} {node.right}
              </span>
            ) : (
              <span className="ld-cmp">
                {node.left}
                <button
                  type="button"
                  aria-label={`比較方式：${CMP_NAME[node.op]}，點一下切換`}
                  title={`${CMP_NAME[node.op]}，點一下切換`}
                  onClick={(e) => {
                    e.stopPropagation();
                    change({ op: NEXT_CMP_OP[node.op] });
                  }}
                >
                  {CMP_SYM[node.op]}
                </button>
                <input
                  value={node.right}
                  size={Math.max(3, node.right.length)}
                  aria-label={`和 ${node.left} 比較的數值`}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => change({ right: e.target.value })}
                />
              </span>
            )}
          </div>
          <i className={`ld-wire ${out ? 'on' : ''}`} />
        </div>
      );
    }

    return (
      <div className={`ld-node ${isSel ? 'selected' : ''}`} onClick={select}>
        {!readOnly && (
          <div className="ld-mini">
            <button
              type="button"
              title={`與「${node.var}」並聯（OR）`}
              aria-label={`與「${node.var}」並聯`}
              onClick={(e) => {
                e.stopPropagation();
                addParallelBranch(rung, node.id);
              }}
            >
              ∥
            </button>
            <button
              type="button"
              className="del"
              title="刪除此接點"
              aria-label={`刪除接點「${node.var}」`}
              onClick={(e) => {
                e.stopPropagation();
                updateRung(rid, (r) => ({ ...r, logic: mapLogic(r.logic, (n) => (n.id === node.id ? null : n)) }));
                if (selected?.nodeId === node.id) setSelected({ rungId: rid, nodeId: 'ROOT' });
              }}
            >
              ×
            </button>
          </div>
        )}
        {renderVarPicker(node.var, boolVars, '接點變數', (name) =>
          updateRung(rid, (r) => ({
            ...r,
            logic: mapLogic(r.logic, (n) => (n.id === node.id && n.kind === 'contact' ? { ...n, var: name } : n)),
          }))
        )}
        <div className="ld-line">
          <i className={`ld-wire grow ${live ? 'on' : ''}`} />
          <button
            type="button"
            className={`ld-sym ${closed ? 'on' : ''}`}
            disabled={readOnly}
            aria-label={`${node.var} ${CONTACT_NAME[node.op]}接點`}
            title={readOnly ? `${CONTACT_NAME[node.op]}接點` : `${CONTACT_NAME[node.op]}接點，先點選，再點一下切換常開／常閉／正緣／負緣`}
            onClick={(e) => {
              e.stopPropagation();
              // 第一下只選取；已經選到的接點再點才換型式，照步驟點接點時才不會誤改成常閉
              if (selected?.nodeId !== node.id) {
                setSelected({ rungId: rid, nodeId: node.id });
                return;
              }
              updateRung(rid, (r) => ({
                ...r,
                logic: mapLogic(r.logic, (n) =>
                  n.id === node.id && n.kind === 'contact' ? { ...n, op: NEXT_CONTACT_OP[n.op] } : n
                ),
              }));
            }}
          >
            <svg width="32" height="34" viewBox="0 0 32 34" aria-hidden="true">
              <rect x="7" y="0" width="18" height="34" />
              <path d="M7 0v34M25 0v34" />
              {node.op === 'NC' && <path d="M2 30L30 4" />}
              {(node.op === 'P' || node.op === 'N') && (
                <text x="16" y="22.5" textAnchor="middle">
                  {node.op}
                </text>
              )}
            </svg>
          </button>
          <i className={`ld-wire grow ${out ? 'on' : ''}`} />
        </div>
        {renderValue(node.var)}
      </div>
    );
  };

  const renderCoil = (
    out: Extract<OutputNode, { kind: 'coil' }>,
    live: boolean,
    edit: { change: (patch: Partial<typeof out>) => void; remove: () => void } | null
  ) => (
    <div className="ld-node coil">
      {edit && (
        <div className="ld-mini">
          <button type="button" className="del" title="刪除此輸出" aria-label={`刪除線圈「${out.var}」`} onClick={edit.remove}>
            ×
          </button>
        </div>
      )}
      {edit ? (
        renderVarPicker(out.var, writableBoolVars, '線圈變數', (name) => edit.change({ var: name }))
      ) : (
        <span className="ld-name" title={out.var}>
          {out.var}
        </span>
      )}
      <div className="ld-line">
        <i className={`ld-wire grow ${live ? 'on' : ''}`} />
        <button
          type="button"
          className={`ld-sym coil ${live ? 'on' : ''}`}
          disabled={!edit}
          aria-label={`${out.var} ${COIL_NAME[out.op]}`}
          title={edit ? `${COIL_NAME[out.op]}，點一下切換一般／SET／RESET／反相` : COIL_NAME[out.op]}
          onClick={() => edit?.change({ op: NEXT_COIL_OP[out.op] })}
        >
          <svg width="40" height="34" viewBox="0 0 40 34" aria-hidden="true">
            <path d="M11 1a20 20 0 0 0 0 32M29 1a20 20 0 0 1 0 32" />
            <text x="20" y="22.5" textAnchor="middle">
              {COIL_MARK[out.op]}
            </text>
          </svg>
        </button>
        <i className={`ld-wire grow ${live ? 'on' : ''}`} />
      </div>
      {renderValue(out.var)}
    </div>
  );

  const renderOutput = (out: OutputNode, rid: string, live: boolean, nested = false): React.ReactNode => {
    const patch = (next: Partial<OutputNode>) =>
      updateRung(rid, (r) => ({
        ...r,
        outputs: r.outputs.map((o) => (o.id === out.id ? ({ ...o, ...next } as OutputNode) : o)),
      }));
    const remove = () => updateRung(rid, (r) => ({ ...r, outputs: r.outputs.filter((o) => o.id !== out.id) }));
    const editable = !readOnly && !nested;

    if (out.kind === 'coil') return renderCoil(out, live, editable ? { change: patch, remove } : null);

    if (out.kind === 'st_block') {
      return (
        <div className="ld-st">
          <b>ST 內嵌方塊：{out.title}</b>
          <pre>{out.code}</pre>
        </div>
      );
    }

    const active = outputActive(out, live, sim);
    const fb = out.kind === 'fb' ? sim?.fbs[out.instance] : undefined;
    const pins = Object.entries(out.kind === 'fb' ? out.params || {} : out.inputs || {});
    return (
      <div className="ld-series">
        <i className={`ld-wire ${live ? 'on' : ''}`} />
        <div className={`ld-box ${active ? 'on' : ''}`}>
          <b>
            {out.kind === 'fb' && editable && NEXT_FB_TYPE[out.fb_type] ? (
              <button
                type="button"
                className="ld-fb-type"
                aria-label={`${out.instance} 的種類：${out.fb_type}，點一下換成 ${NEXT_FB_TYPE[out.fb_type]}`}
                title={`點一下換成 ${NEXT_FB_TYPE[out.fb_type]}`}
                onClick={() => switchFbType(out)}
              >
                {out.fb_type}
              </button>
            ) : out.kind === 'fb' ? (
              out.fb_type
            ) : (
              out.op
            )}
            <em>{out.kind === 'fb' ? out.instance : `→ ${out.output}`}</em>
            {editable && (
              <button type="button" className="ld-box-del" aria-label={`刪除${out.kind === 'fb' ? out.instance : out.op}`} title="刪除此輸出" onClick={remove}>
                ×
              </button>
            )}
          </b>
          {pins.map(([k, v]) => (
            <label key={k}>
              {k}
              {out.kind === 'fb' && editable ? (
                <input
                  value={v}
                  aria-label={`${out.instance} 的 ${k}`}
                  onChange={(e) => patch({ params: { ...out.params, [k]: e.target.value } })}
                />
              ) : (
                <span>{v}</span>
              )}
            </label>
          ))}
          {fb && (
            <label className="live">
              Q {active ? 'TRUE' : 'FALSE'}
              {fb.ET !== undefined && <span>ET {fb.ET} ms</span>}
              {fb.CV !== undefined && <span>CV {fb.CV}</span>}
            </label>
          )}
        </div>
        {out.eno_outputs && out.eno_outputs.length > 0 ? (
          <div className="ld-outputs">
            {out.eno_outputs.map((sub, i) => (
              <div key={sub.id || i} className={`ld-out ${active ? 'on' : ''}`}>
                {renderOutput(sub, rid, active, true)}
              </div>
            ))}
          </div>
        ) : (
          <i className={`ld-wire grow ${active ? 'on' : ''}`} />
        )}
      </div>
    );
  };

  // 工具列固定在面板底部，永遠作用在「目前這條」迴路：選到的那條，沒選時是第一條
  const activeRung = readOnly ? null : ldIr.rungs.find((r) => r.id === selected?.rungId) || ldIr.rungs[0] || null;
  const target = activeRung ? getActiveTarget(activeRung) : null;
  const isNodeTarget = Boolean(target && target.nodeId !== 'ROOT');
  const findContact = (n: LogicNode): Extract<LogicNode, { kind: 'contact' }> | null => {
    if (n.kind === 'contact') return n.id === target?.nodeId ? n : null;
    const kids = n.kind === 'series' ? n.items : n.kind === 'parallel' ? n.branches : [];
    for (const k of kids) {
      const hit = findContact(k);
      if (hit) return hit;
    }
    return null;
  };
  const activeContact = isNodeTarget && activeRung ? findContact(activeRung.logic) : null;
  const activeNo = activeRung ? `R${String(ldIr.rungs.indexOf(activeRung) + 1).padStart(2, '0')}` : '';

  return (
    <div className="ld-editor">
      <div ref={containerRef} className="ld-scroll" onClick={() => setSelected(null)}>
        {ldIr.rungs.map((rung, idx) => {
          const power = rungPower(rung, sim);
          const isActive = activeRung?.id === rung.id;
          return (
            <div
              key={rung.id}
              className={`ld-rung ${highlightedRungId === rung.id ? 'highlighted' : ''} ${warnRungs.has(rung.id) ? 'has-warn' : ''} ${
                isActive && selected ? 'active' : ''
              }`}
              data-rung={rung.id}
              onMouseEnter={() => onHighlightRung?.(rung.id)}
              onMouseLeave={() => onHighlightRung?.(null)}
              onClick={(e) => {
                e.stopPropagation();
                if (!readOnly) setSelected({ rungId: rung.id, nodeId: 'ROOT' });
              }}
            >
              <div className="ld-head">
                <strong className="ld-no">R{String(idx + 1).padStart(2, '0')}</strong>
                {readOnly ? (
                  <span className="ld-note">{rung.comment}</span>
                ) : (
                  <input
                    className="ld-note"
                    value={rung.comment || ''}
                    placeholder="這條迴路在做什麼？"
                    aria-label={`R${String(idx + 1).padStart(2, '0')} 的說明`}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => updateRung(rung.id, (r) => ({ ...r, comment: e.target.value }))}
                  />
                )}
                {!readOnly && (
                  <div className="ld-head-acts" onClick={(e) => e.stopPropagation()}>
                    {ldIr.rungs.length > 1 && (
                      <>
                        <button type="button" disabled={idx === 0} title="上移此迴路" aria-label="上移此迴路" onClick={() => moveRung(idx, -1)}>
                          ↑
                        </button>
                        <button
                          type="button"
                          disabled={idx === ldIr.rungs.length - 1}
                          title="下移此迴路"
                          aria-label="下移此迴路"
                          onClick={() => moveRung(idx, 1)}
                        >
                          ↓
                        </button>
                      </>
                    )}
                    <button type="button" className="txt" onClick={() => duplicateRung(idx)}>
                      複製
                    </button>
                    {ldIr.rungs.length > 1 && (
                      <button
                        type="button"
                        className="txt del"
                        onClick={() => onChange?.({ ...ldIr, rungs: ldIr.rungs.filter((r) => r.id !== rung.id) })}
                      >
                        刪除
                      </button>
                    )}
                  </div>
                )}
              </div>
              <div className="ld-grid">
                <div className="ld-body">
                  <i className={`ld-wire ${sim ? 'on' : ''}`} />
                  {renderLogic(rung.logic, rung, Boolean(sim))}
                  <i className={`ld-wire grow ${power ? 'on' : ''}`} />
                  <div className="ld-outputs">
                    {rung.outputs.map((out) => (
                      <div key={out.id} className={`ld-out ${power ? 'on' : ''}`}>
                        {renderOutput(out, rung.id, power)}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
        {readOnly && ldIr.rungs.length === 0 && (
          <p className="ld-empty">還沒有迴路。在 ST 寫下第一行邏輯，這裡就會畫出對應的階梯圖。</p>
        )}
        {!readOnly && (
          <div className="ld-add" onClick={(e) => e.stopPropagation()}>
            <button type="button" onClick={addRung}>
              ＋ 新增階梯迴路
            </button>
            <div role="group" aria-label="常用迴路模板">
              <span>套用模板</span>
              <button type="button" onClick={() => addTemplateRung('latch')} title="啟動並聯輸出，再串聯停止常閉">
                自保持
              </button>
              <button type="button" onClick={() => addTemplateRung('ton')} title="接點成立 2 秒後才輸出">
                TON 延時
              </button>
              <button type="button" onClick={() => addTemplateRung('ctu')} title="正緣計數，滿 3 次輸出">
                CTU 計數
              </button>
            </div>
          </div>
        )}
      </div>

      {activeRung && target && (
        <div className="ld-tools" role="toolbar" aria-label="階梯圖元件工具列">
          <span className="ld-target">
            {activeNo}　目標：{target.label}
            {isNodeTarget && (
              <button
                type="button"
                aria-label="改回整條迴路"
                title="改回整條迴路"
                onClick={() => setSelected({ rungId: activeRung.id, nodeId: 'ROOT' })}
              >
                ×
              </button>
            )}
          </span>
          {isNodeTarget && (
            <button
              type="button"
              className="hot"
              onClick={() => addParallelBranch(activeRung, target.nodeId)}
              title={`只針對「${target.label}」建立並聯分支`}
            >
              ＋與「{target.label}」並聯
            </button>
          )}
          {activeContact && (activeContact.op === 'NO' || activeContact.op === 'NC') && (
            <button
              type="button"
              onClick={() => {
                const op = activeContact.op === 'NO' ? 'NC' : 'NO';
                updateRung(activeRung.id, (r) => ({
                  ...r,
                  logic: mapLogic(r.logic, (n) => (n.id === activeContact.id && n.kind === 'contact' ? { ...n, op } : n)),
                }));
              }}
            >
              改成{activeContact.op === 'NO' ? '常閉 NC' : '常開 NO'}
            </button>
          )}
          <button type="button" onClick={() => addSeriesContact(activeRung, 'NO')}>
            ＋串聯 NO
          </button>
          <button type="button" onClick={() => addSeriesContact(activeRung, 'NC')}>
            ＋串聯 NC
          </button>
          <button
            type="button"
            className={isNodeTarget ? '' : 'hot'}
            onClick={() => addParallelBranch(activeRung, 'ROOT')}
            title="在整條迴路的條件外層加上 OR 分支"
          >
            ＋並聯整條 (OR)
          </button>
          <button type="button" onClick={() => addSeriesContact(activeRung, 'P')}>
            ＋正緣 P
          </button>
          <button type="button" onClick={() => addTimerOutput(activeRung.id, 'TON')}>
            ＋TON
          </button>
          <button type="button" onClick={() => addTimerOutput(activeRung.id, 'CTU')}>
            ＋CTU
          </button>
          <button
            type="button"
            onClick={() =>
              updateRung(activeRung.id, (r) => ({
                ...r,
                outputs: [...r.outputs, { kind: 'coil', id: uid('c'), op: 'SET', var: writableBoolVars[0]?.name || 'motor' }],
              }))
            }
          >
            ＋線圈
          </button>
          {isNodeTarget && (
            <button
              type="button"
              className="del"
              onClick={() => {
                updateRung(activeRung.id, (r) => ({
                  ...r,
                  logic: mapLogic(r.logic, (n) => (n.id === target.nodeId ? null : n)),
                }));
                setSelected({ rungId: activeRung.id, nodeId: 'ROOT' });
              }}
            >
              刪除「{target.label}」
            </button>
          )}
        </div>
      )}
    </div>
  );
};
