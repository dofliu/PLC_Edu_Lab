import React, { useEffect, useRef, useState } from 'react';
import type { Diagnostic, LdIr, LogicNode, OutputNode, PlcVariable, Rung, SimFbState, SimState } from '../types/plc';
import { conducts, outputActive, readOperand, rungPower } from '../utils/powerFlow';
import { coilDrives, drivenOutput, type SignalColors } from '../utils/signalColor';
import {
  addCoil,
  addFb,
  claimInstance,
  contactOperands,
  duplicateRungAt,
  fbParams,
  insertParallelAt,
  insertSeriesAfter,
  mapFbs,
  mapOutputs,
  newCompare,
  numericOperands,
  outputLabel,
  removeOutput,
  uid,
  type CmpOp,
  type FbNode,
  type FbType,
} from '../utils/ladderEdit';
import { PaletteButton, type PaletteKey } from './PaletteKeys';
import { tr } from '../i18n';

interface Props {
  ldIr: LdIr;
  readOnly?: boolean;
  /** 目前掃描結果；沒有時只畫迴路，不畫能流 */
  sim?: SimState | null;
  diagnostics?: Diagnostic[];
  highlightedRungId?: string | null;
  onHighlightRung?: (rungId: string | null) => void;
  onChange?: (next: LdIr) => void;
  /** 輸出點位的代表色：正在讓輸出動作的迴路會用它框起來 */
  colors?: SignalColors;
}

interface Selection {
  rungId: string;
  nodeId: string; // 'ROOT' or specific LogicNode.id
}

const CONTACT_NAME = { NO: tr('常開'), NC: tr('常閉'), P: tr('正緣'), N: tr('負緣') } as const;
const COIL_NAME = { NORMAL: tr('一般線圈'), NEG: tr('反相線圈'), SET: tr('置位線圈（SET）'), RESET: tr('復位線圈（RESET）') } as const;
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
const CMP_NAME: Record<CmpOp, string> = { GT: tr('大於'), GE: tr('大於等於'), LT: tr('小於'), LE: tr('小於等於'), EQ: tr('等於'), NE: tr('不等於') };
const NEXT_CMP_OP: Record<CmpOp, CmpOp> = { GT: 'GE', GE: 'LT', LT: 'LE', LE: 'EQ', EQ: 'NE', NE: 'GT' };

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
    if (node.kind === 'parallel') return tr('並聯群組');
    if (node.kind === 'series') return tr('串聯群組');
    if (node.kind === 'compare') return `${node.left}${CMP_SYM[node.op] || node.op}${node.right}`;
    return tr('節點');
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

/** 工具列的分組；沒有數字點位的題目不顯示比較 */
const GROUPS: { name: string; keys: PaletteKey[] }[] = [
  { name: tr('接點'), keys: ['NO', 'NC', 'P', 'N', 'SWAP'] },
  { name: tr('並聯'), keys: ['OR', 'ORALL'] },
  { name: tr('線圈'), keys: ['COIL', 'SET', 'RESET', 'NCOIL'] },
  { name: tr('計時與計數'), keys: ['TON', 'TOF', 'TP', 'CTU', 'CTD'] },
  { name: tr('比較'), keys: ['EQ', 'NE', 'GT', 'GE', 'LT', 'LE'] },
  { name: tr('迴路'), keys: ['RUNG', 'UP', 'DOWN', 'COPY', 'DEL'] },
];

/** 整條做好的迴路，用縮小的階梯圖當按鈕 */
const TEMPLATES: { key: 'latch' | 'ton' | 'ctu'; name: string; text: string; icon: React.ReactNode }[] = [
  {
    key: 'latch',
    name: tr('自保持'),
    text: tr('啟動並聯輸出，再串聯停止常閉'),
    icon: <path d="M3 2v30M81 2v30M3 10h12M21 10h17M44 10h16M15 5v10M21 5v10M38 5v10M44 5v10M36 15L46 5M9 10v16h6M21 26h8V10M15 21v10M21 21v10M62 5q-4 5 0 10M68 5q4 5 0 10M70 10h11" />,
  },
  {
    key: 'ton',
    name: tr('延時'),
    text: tr('接點成立 2 秒後才輸出'),
    icon: <path d="M3 2v30M81 2v30M3 10h10M19 10h9M13 5v10M19 5v10M28 4h24v24H28zM52 10h8M62 5q-4 5 0 10M68 5q4 5 0 10M70 10h11M40 10v6l4 3M40 9a8 8 0 1 0 .1 0" />,
  },
  {
    key: 'ctu',
    name: tr('計數'),
    text: tr('正緣計數，滿 3 次輸出'),
    icon: <path d="M3 2v30M81 2v30M3 10h10M19 10h9M13 5v10M19 5v10M28 4h24v24H28zM52 10h8M62 5q-4 5 0 10M68 5q4 5 0 10M70 10h11M33 23h4v-4h4v-4h4v-4h3" />,
  },
];

/** 計時器走了幾成、計數器數了幾成（0–100）；沒有設定值時不畫進度條 */
const meter = (fb: SimFbState): number | null => {
  if (fb.ET !== undefined && (fb.PT ?? 0) > 0) return Math.max(0, Math.min(100, (fb.ET / fb.PT!) * 100));
  if (fb.CV !== undefined && (fb.PV ?? 0) > 0) return Math.max(0, Math.min(100, (fb.CV / fb.PV!) * 100));
  return null;
};

export const LadderEditor: React.FC<Props> = ({
  ldIr,
  readOnly = false,
  sim = null,
  diagnostics = [],
  highlightedRungId = null,
  onHighlightRung,
  onChange,
  colors,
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
  const contactVars = contactOperands(ldIr.variables);
  const numericVars = numericOperands(ldIr.variables);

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
    return { nodeId: 'ROOT', label: tr('整條迴路') };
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

  /** 換功能方塊的種類，點位表裡的實例型別要跟著改，不然編譯會對不上 */
  const switchFbType = (out: FbNode) => {
    const next = NEXT_FB_TYPE[out.fb_type];
    if (!onChange || readOnly || !next) return;
    const rename = FB_PIN_RENAME[out.fb_type] ?? {};
    const retype = (fb: FbNode): FbNode =>
      fb.instance === out.instance
        ? { ...fb, fb_type: next, params: Object.fromEntries(Object.entries(fb.params).map(([k, v]) => [rename[k] ?? k, v])) }
        : fb;
    onChange({
      ...ldIr,
      variables: ldIr.variables.map((v) => (v.name === out.instance ? { ...v, type: next } : v)),
      rungs: ldIr.rungs.map((r) => ({ ...r, outputs: mapFbs(r.outputs, retype) })),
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
          comment: tr('新增階梯迴路'),
          logic: { kind: 'contact', id: uid('n'), op: 'NO', var: inVar },
          outputs: [{ kind: 'coil', id: uid('c'), op: 'NORMAL', var: outVar }],
        },
      ],
    });
    setSelected({ rungId: rid, nodeId: 'ROOT' });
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
    const next = duplicateRungAt(ldIr, idx);
    onChange(next);
    setSelected({ rungId: next.rungs[idx + 1].id, nodeId: 'ROOT' });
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
        comment: tr('啟動、自保持、停止優先'),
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

    const ftype: FbType = tpl === 'ton' ? 'TON' : 'CTU';
    const { name: inst, variables: nextVars } = claimInstance(ldIr, ftype);
    const fbOut: OutputNode = {
      kind: 'fb',
      id: uid('fb'),
      fb_type: ftype,
      instance: inst,
      params: fbParams(ftype),
      eno_outputs: [{ kind: 'coil', id: uid('c'), op: 'NORMAL', var: out1 }],
    };
    const rung: Rung = {
      id: rid,
      comment: ftype === 'TON' ? tr('成立 2 秒後才輸出') : tr('計滿 3 次輸出'),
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
            <b>{tr('比較')}</b>
            {readOnly ? (
              <span>
                {node.left} {CMP_SYM[node.op] || node.op} {node.right}
              </span>
            ) : (
              <span className="ld-cmp">
                {renderVarPicker(node.left, numericVars, tr('要比較的點位'), (name) => change({ left: name }))}
                <button
                  type="button"
                  aria-label={tr('比較方式：{0}，點一下切換', CMP_NAME[node.op])}
                  title={tr('{0}，點一下切換', CMP_NAME[node.op])}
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
                  aria-label={tr('和 {0} 比較的數值', node.left)}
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
        {renderVarPicker(node.var, contactVars, tr('接點變數'), (name) =>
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
            aria-label={tr('{0} {1}接點', node.var, CONTACT_NAME[node.op])}
            title={readOnly ? tr('{0}接點', CONTACT_NAME[node.op]) : tr('{0}接點，先點選，再點一下切換常開／常閉／正緣／負緣', CONTACT_NAME[node.op])}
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
    edit: { change: (patch: Partial<typeof out>) => void; selected: boolean; select: () => void } | null
  ) => (
    <div
      className={`ld-node coil ${edit?.selected ? 'selected' : ''} ${colors?.has(out.var) ? 'out' : ''} ${colors?.has(out.var) && coilDrives(out, live, sim) ? 'sig' : ''}`}
      style={colors?.has(out.var) ? ({ '--sig': colors.get(out.var) } as React.CSSProperties) : undefined}
      onClick={(e) => {
        if (!edit) return;
        e.stopPropagation();
        edit.select();
      }}
    >
      {edit ? (
        renderVarPicker(out.var, writableBoolVars, tr('線圈變數'), (name) => edit.change({ var: name }))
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
          title={edit ? tr('{0}，先點選，再點一下切換一般／SET／RESET／反相', COIL_NAME[out.op]) : COIL_NAME[out.op]}
          onClick={(e) => {
            e.stopPropagation();
            // 和接點一樣：第一下選取，再點才換種類
            if (edit?.selected) edit.change({ op: NEXT_COIL_OP[out.op] });
            else edit?.select();
          }}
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

  const renderOutput = (out: OutputNode, rid: string, live: boolean): React.ReactNode => {
    const patch = (next: Partial<OutputNode>) =>
      updateRung(rid, (r) => ({
        ...r,
        outputs: mapOutputs(r.outputs, out.id, (o) => [{ ...o, ...next } as OutputNode]),
      }));
    const remove = () => updateRung(rid, (r) => ({ ...r, outputs: removeOutput(r.outputs, out.id) }));
    const editable = !readOnly;

    if (out.kind === 'coil') return renderCoil(
        out,
        live,
        editable ? { change: patch, selected: selected?.nodeId === out.id, select: () => setSelected({ rungId: rid, nodeId: out.id }) } : null
      );

    if (out.kind === 'st_block') {
      return (
        <div className="ld-st">
          <b>{tr('ST 內嵌方塊：')}{out.title}</b>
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
                aria-label={tr('{0} 的種類：{1}，點一下換成 {2}', out.instance, out.fb_type, NEXT_FB_TYPE[out.fb_type])}
                title={tr('點一下換成 {0}', NEXT_FB_TYPE[out.fb_type])}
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
              <button type="button" className="ld-box-del" aria-label={tr('刪除{0}', out.kind === 'fb' ? out.instance : out.op)} title={tr('刪除此輸出')} onClick={remove}>
                ×
              </button>
            )}
          </b>
          {pins.map(([k, v]) => (
            <label key={k}>
              {k}
              {out.kind === 'fb' && editable && (k === 'R' || k === 'LD') ? (
                <select
                  value={v}
                  aria-label={tr('{0} 的 {1}', out.instance, k)}
                  onChange={(e) => patch({ params: { ...out.params, [k]: e.target.value } })}
                >
                  <option value="">—</option>
                  {v && !boolVars.some((b) => b.name === v) && <option value={v}>{v}</option>}
                  {boolVars.map((b) => (
                    <option key={b.name} value={b.name}>
                      {b.name}
                    </option>
                  ))}
                </select>
              ) : out.kind === 'fb' && editable ? (
                <input
                  value={v}
                  aria-label={tr('{0} 的 {1}', out.instance, k)}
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
              {meter(fb) !== null && (
                <i className="ld-bar" aria-hidden="true">
                  <i style={{ width: `${meter(fb)}%` }} />
                </i>
              )}
            </label>
          )}
        </div>
        {out.eno_outputs && out.eno_outputs.length > 0 ? (
          <div className="ld-outputs">
            {out.eno_outputs.map((sub, i) => (
              <div key={sub.id || i} className={`ld-out ${active ? 'on' : ''}`}>
                {renderOutput(sub, rid, active)}
              </div>
            ))}
          </div>
        ) : (
          <i className={`ld-wire grow ${active ? 'on' : ''}`} />
        )}
      </div>
    );
  };

  // 工具列固定在階梯圖上方，永遠作用在「目前這條」迴路：選到的那條，沒選時是第一條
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
  const activeOutput = activeRung && selected ? outputLabel(activeRung.outputs, selected.nodeId) : null;
  const activeNo = activeRung ? `R${String(ldIr.rungs.indexOf(activeRung) + 1).padStart(2, '0')}` : '';

  const pick = (k: PaletteKey) => {
    if (k === 'RUNG') return addRung();
    if (!activeRung || !target) return;
    const idx = ldIr.rungs.indexOf(activeRung);
    switch (k) {
      case 'NO':
      case 'NC':
      case 'P':
      case 'N':
        return addSeriesContact(activeRung, k);
      case 'SWAP':
        if (!activeContact) return;
        return updateRung(activeRung.id, (r) => ({
          ...r,
          logic: mapLogic(r.logic, (n) => (n.id === activeContact.id && n.kind === 'contact' ? { ...n, op: n.op === 'NO' ? 'NC' : 'NO' } : n)),
        }));
      case 'OR':
        return addParallelBranch(activeRung, target.nodeId);
      case 'ORALL':
        return addParallelBranch(activeRung, 'ROOT');
      case 'COIL':
        return onChange?.(addCoil(ldIr, activeRung.id, 'NORMAL'));
      case 'NCOIL':
        return onChange?.(addCoil(ldIr, activeRung.id, 'NEG'));
      case 'SET':
      case 'RESET':
        return onChange?.(addCoil(ldIr, activeRung.id, k));
      case 'TON':
      case 'TOF':
      case 'TP':
      case 'CTU':
      case 'CTD':
        return onChange?.(addFb(ldIr, activeRung.id, k));
      case 'EQ':
      case 'NE':
      case 'GT':
      case 'GE':
      case 'LT':
      case 'LE': {
        const node = newCompare(ldIr.variables, k);
        if (!node) return;
        updateRung(activeRung.id, (r) => ({ ...r, logic: insertSeriesAfter(r.logic, target.nodeId, node) }));
        return setSelected({ rungId: activeRung.id, nodeId: node.id! });
      }
      case 'UP':
        return moveRung(idx, -1);
      case 'DOWN':
        return moveRung(idx, 1);
      case 'COPY':
        return duplicateRung(idx);
      case 'DEL':
        if (activeOutput && selected) {
          updateRung(activeRung.id, (r) => ({ ...r, outputs: removeOutput(r.outputs, selected.nodeId) }));
          return setSelected({ rungId: activeRung.id, nodeId: 'ROOT' });
        }
        if (isNodeTarget) {
          updateRung(activeRung.id, (r) => ({ ...r, logic: mapLogic(r.logic, (n) => (n.id === target.nodeId ? null : n)) }));
          return setSelected({ rungId: activeRung.id, nodeId: 'ROOT' });
        }
        onChange?.({ ...ldIr, rungs: ldIr.rungs.filter((r) => r !== activeRung) });
        return setSelected(ldIr.rungs[idx - 1] ? { rungId: ldIr.rungs[idx - 1].id, nodeId: 'ROOT' } : null);
    }
  };
  const activeIdx = activeRung ? ldIr.rungs.indexOf(activeRung) : -1;
  const blocked = (k: PaletteKey): boolean => {
    if (k === 'RUNG') return false;
    if (!activeRung) return true;
    if (k === 'SWAP') return !activeContact;
    if (k === 'OR') return !isNodeTarget;
    if (k === 'UP') return activeIdx <= 0;
    if (k === 'DOWN') return activeIdx >= ldIr.rungs.length - 1;
    // 還沒點過任何一條時不給刪整條，免得刪錯
    if (k === 'DEL') return !selected || (!isNodeTarget && !activeOutput && ldIr.rungs.length < 2);
    return false;
  };
  const groups = numericVars.length ? GROUPS : GROUPS.filter((g) => g.keys[0] !== 'EQ');

  return (
    <div className="ld-editor">
      {!readOnly && (
        <div
          className="ld-tools"
          role="toolbar"
          aria-label={activeRung && target ? tr('階梯圖快捷元件，會加在 {0} 的「{1}」', activeNo, target.label) : tr('階梯圖快捷元件')}
        >
          {groups.map((g) => (
            <div key={g.name} role="group" aria-label={g.name}>
              {g.keys.map((k) => (
                <PaletteButton
                  key={k}
                  k={k}
                  disabled={blocked(k)}
                  tone={k === 'DEL' ? 'del' : k === 'RUNG' && !activeRung ? 'hot' : undefined}
                  label={k === 'DEL' && target ? tr('刪除「{0}」', activeOutput ?? (isNodeTarget ? target.label : activeNo)) : undefined}
                  onPick={() => pick(k)}
                />
              ))}
            </div>
          ))}
        </div>
      )}
      <div ref={containerRef} className="ld-scroll" onClick={() => setSelected((s) => s && { ...s, nodeId: 'ROOT' })}>
        {ldIr.rungs.map((rung, idx) => {
          const power = rungPower(rung, sim);
          const isActive = activeRung?.id === rung.id;
          const driven = colors ? drivenOutput(rung, colors, sim) : null;
          return (
            <div
              key={rung.id}
              className={`ld-rung ${highlightedRungId === rung.id ? 'highlighted' : ''} ${warnRungs.has(rung.id) ? 'has-warn' : ''} ${
                isActive ? 'active' : ''
              } ${driven ? 'sig' : ''}`}
              style={driven ? ({ '--sig': colors?.get(driven) } as React.CSSProperties) : undefined}
              data-rung={rung.id}
              data-drives={driven ?? undefined}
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
                    placeholder={tr('這條迴路在做什麼？')}
                    aria-label={tr('R{0} 的說明', String(idx + 1).padStart(2, '0'))}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => updateRung(rung.id, (r) => ({ ...r, comment: e.target.value }))}
                  />
                )}
                {driven && (
                  <span className="ld-drives" role="note" aria-label={tr('這條迴路正在讓 {0} 動作', driven)} title={tr('這條迴路正在讓 {0} 動作', driven)}>
                    {driven}
                  </span>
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
          <p className="ld-empty">{tr('還沒有迴路。在 ST 寫下第一行邏輯，這裡就會畫出對應的階梯圖。')}</p>
        )}
        {!readOnly && (
          <div className="ld-add" role="group" aria-label={tr('常用迴路模板')} onClick={(e) => e.stopPropagation()}>
            {TEMPLATES.map((t) => (
              <button key={t.key} type="button" aria-label={tr('加一條「{0}」迴路：{1}', t.name, t.text)} title={t.text} onClick={() => addTemplateRung(t.key)}>
                <svg viewBox="0 0 84 34" aria-hidden="true">
                  {t.icon}
                </svg>
                <small>{t.name}</small>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
