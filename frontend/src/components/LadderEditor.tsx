import React, { useEffect, useRef, useState } from 'react';
import type { Diagnostic, LdIr, LogicNode, OutputNode, PlcVariable, Rung, SimFbState } from '../types/plc';

interface Props {
  ldIr: LdIr;
  readOnly?: boolean;
  pf?: Record<string, boolean>;
  fbs?: Record<string, SimFbState>;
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

function san(s: string) {
  return String(s || 'x').replace(/[^A-Za-z0-9_]/g, '_');
}

const CONTACT_SYMBOL: Record<string, string> = {
  NO: '| |',
  NC: '|/|',
  P: '|P|',
  N: '|N|',
};
const NEXT_CONTACT_OP: Record<'NO' | 'NC' | 'P' | 'N', 'NO' | 'NC' | 'P' | 'N'> = {
  NO: 'NC',
  NC: 'P',
  P: 'N',
  N: 'NO',
};
const COIL_SYMBOL: Record<string, string> = {
  NORMAL: '( )',
  NEG: '(/)',
  SET: '(S)',
  RESET: '(R)',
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

function getPf(pf: Record<string, boolean>, rungId: string, nodeId?: string): boolean {
  if (!nodeId) return false;
  const k = `__pf_${san(rungId)}_${san(nodeId)}`;
  return Boolean(pf[k]);
}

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
  pf = {},
  fbs = {},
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
      const el = containerRef.current?.querySelector('.ld-node.selected, .ld-parallel.selected, .ld-fb-box.selected');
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

  const renderLogic = (node: LogicNode, rung: Rung, incomingOn: boolean): React.ReactNode => {
    const rid = rung.id;
    const isSel = !readOnly && selected?.rungId === rid && selected?.nodeId === node.id;

    if (node.kind === 'true') {
      return <div className={`ld-wire ld-wire-grow ${incomingOn ? 'on' : ''}`} />;
    }
    if (node.kind === 'series') {
      return (
        <div className="ld-series">
          {node.items.map((it, i) => (
            <React.Fragment key={it.id || i}>
              {i > 0 && <div className={`ld-wire ${getPf(pf, rid, node.items[i - 1].id) ? 'on' : ''}`} />}
              {renderLogic(it, rung, i === 0 ? incomingOn : getPf(pf, rid, node.items[i - 1].id))}
            </React.Fragment>
          ))}
        </div>
      );
    }
    if (node.kind === 'parallel') {
      const anyOn = node.branches.some((b) => getPf(pf, rid, b.id));
      return (
        <div
          className={`ld-parallel ${anyOn ? 'on' : ''} ${isSel ? 'selected' : ''}`}
          onClick={(e) => {
            if (readOnly || !node.id) return;
            e.stopPropagation();
            setSelected({ rungId: rid, nodeId: node.id });
          }}
        >
          {node.branches.map((br, i) => (
            <div key={br.id || i} className={`ld-branch-row ${getPf(pf, rid, br.id) ? 'on' : ''}`}>
              <div className="ld-wire-pad" />
              {renderLogic(br, rung, incomingOn)}
              <div className="ld-wire-pad" />
            </div>
          ))}
        </div>
      );
    }
    if (node.kind === 'contact') {
      const isOn = getPf(pf, rid, node.id);
      return (
        <div
          className={`ld-node ${isSel ? 'selected' : ''}`}
          onClick={(e) => {
            if (readOnly) return;
            e.stopPropagation();
            setSelected({ rungId: rid, nodeId: node.id });
          }}
          title={readOnly ? node.var : '點擊選取此接點，可指定串聯或並聯位置'}
        >
          {!readOnly && (
            <div className="ld-mini-actions">
              <button
                className="ld-mini-act"
                title={`與「${node.var}」並聯 (OR)`}
                onClick={(e) => {
                  e.stopPropagation();
                  addParallelBranch(rung, node.id);
                }}
              >
                ∥
              </button>
              <button
                className="ld-mini-act del"
                title="刪除此接點"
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
          {readOnly ? (
            <span className="ld-node-label">{node.var}</span>
          ) : (
            <select
              className="ld-node-sel"
              value={node.var}
              aria-label="接點變數"
              onClick={(e) => e.stopPropagation()}
              onChange={(e) =>
                updateRung(rid, (r) => ({
                  ...r,
                  logic: mapLogic(r.logic, (n) => (n.id === node.id && n.kind === 'contact' ? { ...n, var: e.target.value } : n)),
                }))
              }
            >
              {!boolVars.some((v) => v.name === node.var) && <option value={node.var}>{node.var}</option>}
              {boolVars.map((v) => (
                <option key={v.name} value={v.name}>
                  {v.name}
                </option>
              ))}
            </select>
          )}
          <button
            className="ld-sym-btn"
            disabled={readOnly}
            title={readOnly ? node.op : '點擊切換 NO / NC / P / N'}
            onClick={(e) => {
              e.stopPropagation();
              setSelected({ rungId: rid, nodeId: node.id });
              updateRung(rid, (r) => ({
                ...r,
                logic: mapLogic(r.logic, (n) =>
                  n.id === node.id && n.kind === 'contact' ? { ...n, op: NEXT_CONTACT_OP[n.op] } : n
                ),
              }));
            }}
          >
            <div className={`ld-sym-contact ${isOn ? 'on' : ''}`}>{CONTACT_SYMBOL[node.op]}</div>
          </button>
        </div>
      );
    }
    if (node.kind === 'compare') {
      const isOn = getPf(pf, rid, node.id);
      return (
        <div
          className={`ld-fb-box ${isOn ? 'on' : ''} ${isSel ? 'selected' : ''}`}
          onClick={(e) => {
            if (readOnly) return;
            e.stopPropagation();
            setSelected({ rungId: rid, nodeId: node.id });
          }}
        >
          <div className="ld-fb-title">CMP {CMP_SYM[node.op] || node.op}</div>
          <div className="ld-fb-row">
            <span>{node.left}</span>
            <span>{node.right}</span>
          </div>
        </div>
      );
    }
    return null;
  };

  const renderOutput = (out: OutputNode, rid: string, pwrOn: boolean): React.ReactNode => {
    if (out.kind === 'coil') {
      const isOn = getPf(pf, rid, out.id) || pwrOn;
      return (
        <div key={out.id} className="ld-node">
          {!readOnly && (
            <div className="ld-mini-actions">
              <button
                className="ld-mini-act del"
                title="刪除此輸出"
                onClick={() =>
                  updateRung(rid, (r) => ({ ...r, outputs: r.outputs.filter((o) => o.id !== out.id) }))
                }
              >
                ×
              </button>
            </div>
          )}
          {readOnly ? (
            <span className="ld-node-label">{out.var}</span>
          ) : (
            <select
              className="ld-node-sel"
              value={out.var}
              aria-label="線圈變數"
              onChange={(e) =>
                updateRung(rid, (r) => ({
                  ...r,
                  outputs: r.outputs.map((o) => (o.id === out.id && o.kind === 'coil' ? { ...o, var: e.target.value } : o)),
                }))
              }
            >
              {!writableBoolVars.some((v) => v.name === out.var) && <option value={out.var}>{out.var}</option>}
              {writableBoolVars.map((v) => (
                <option key={v.name} value={v.name}>
                  {v.name}
                </option>
              ))}
            </select>
          )}
          <button
            className="ld-sym-btn"
            disabled={readOnly}
            title={readOnly ? out.op : '點擊切換 一般( ) / SET(S) / RESET(R) / 反相(/)'}
            onClick={() =>
              updateRung(rid, (r) => ({
                ...r,
                outputs: r.outputs.map((o) =>
                  o.id === out.id && o.kind === 'coil' ? { ...o, op: NEXT_COIL_OP[o.op] } : o
                ),
              }))
            }
          >
            <div className={`ld-sym-coil ${isOn ? 'on' : ''}`}>{COIL_SYMBOL[out.op]}</div>
          </button>
        </div>
      );
    }

    if (out.kind === 'fb') {
      const fbState = fbs[out.instance];
      const qOn = Boolean(fbState?.Q ?? fbState?.Q1 ?? getPf(pf, rid, out.id));
      return (
        <div key={out.id} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <div className={`ld-fb-box ${qOn ? 'on' : ''}`}>
            <div className="ld-fb-title">
              <span>{out.fb_type}</span>
              <span>{out.instance}</span>
            </div>
            {Object.entries(out.params || {}).map(([k, v]) => (
              <div key={k} className="ld-fb-row">
                <span>{k}</span>
                {readOnly ? (
                  <span>{v}</span>
                ) : (
                  <input
                    style={{ width: 62, fontSize: 10, fontFamily: 'var(--font-code)', padding: '0 3px', border: '1px solid var(--bd)', borderRadius: 3 }}
                    value={v}
                    onChange={(e) =>
                      updateRung(rid, (r) => ({
                        ...r,
                        outputs: r.outputs.map((o) =>
                          o.id === out.id && o.kind === 'fb' ? { ...o, params: { ...o.params, [k]: e.target.value } } : o
                        ),
                      }))
                    }
                  />
                )}
              </div>
            ))}
            {fbState && (
              <div className="ld-fb-row" style={{ color: qOn ? 'var(--pf)' : 'var(--fg-muted)', fontWeight: 700 }}>
                <span>Q={qOn ? '1' : '0'}</span>
                {fbState.ET !== undefined && <span>ET={fbState.ET}ms</span>}
                {fbState.CV !== undefined && <span>CV={fbState.CV}</span>}
              </div>
            )}
          </div>
          {out.eno_outputs && out.eno_outputs.length > 0 && (
            <>
              <div className={`ld-wire ${qOn ? 'on' : ''}`} />
              {out.eno_outputs.map((sub) => renderOutput(sub, rid, qOn))}
            </>
          )}
        </div>
      );
    }

    if (out.kind === 'box') {
      return (
        <div key={out.id} className={`ld-fb-box ${pwrOn ? 'on' : ''}`}>
          <div className="ld-fb-title">
            <span>{out.op}</span>
            <span>→ {out.output}</span>
          </div>
          {Object.entries(out.inputs || {}).map(([k, v]) => (
            <div key={k} className="ld-fb-row">
              <span>{k}</span>
              <span>{v}</span>
            </div>
          ))}
        </div>
      );
    }

    if (out.kind === 'st_block') {
      return (
        <div key={out.id} className="ld-st-block">
          <div className="ld-st-block-title">ST 內嵌方塊：{out.title}</div>
          <pre>{out.code}</pre>
        </div>
      );
    }
    return null;
  };

  return (
    <div ref={containerRef} className="ld-scroll" onClick={() => setSelected(null)}>
      {ldIr.rungs.map((rung, idx) => {
        const rungPwr = getPf(pf, rung.id, 'pwr');
        const hasWarn = warnRungs.has(rung.id);
        const active = getActiveTarget(rung);
        const isNodeTarget = active.nodeId !== 'ROOT';
        return (
          <div
            key={rung.id}
            className={`ld-rung ${highlightedRungId === rung.id ? 'highlighted' : ''} ${hasWarn ? 'has-warn' : ''}`}
            onMouseEnter={() => onHighlightRung?.(rung.id)}
            onMouseLeave={() => onHighlightRung?.(null)}
            onClick={(e) => {
              e.stopPropagation();
              if (!readOnly) setSelected({ rungId: rung.id, nodeId: 'ROOT' });
            }}
          >
            <div className="ld-rung-head">
              <span className="ld-rung-num">R{String(idx + 1).padStart(2, '0')}</span>
              {readOnly ? (
                <span style={{ flex: 1, color: 'var(--fg-muted)' }}>{rung.comment || '(無註解)'}</span>
              ) : (
                <input
                  className="ld-rung-comment"
                  value={rung.comment || ''}
                  placeholder="輸入這個 Rung 的說明註解..."
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => updateRung(rung.id, (r) => ({ ...r, comment: e.target.value }))}
                />
              )}
              {hasWarn && <span className="pill wn">⚠ 警示</span>}
              {rungPwr && <span className="pill ok">● 通電</span>}
              {!readOnly && ldIr.rungs.length > 1 && (
                <button
                  className="btn btn-sm btn-ghost btn-danger"
                  onClick={(e) => {
                    e.stopPropagation();
                    onChange?.({ ...ldIr, rungs: ldIr.rungs.filter((r) => r.id !== rung.id) });
                  }}
                >
                  刪除
                </button>
              )}
            </div>
            <div className="ld-rung-grid">
              <div className="ld-rail-l" title="電源軌 L" />
              <div className="ld-logic-area">
                <div className="ld-wire on" />
                {renderLogic(rung.logic, rung, true)}
                <div className={`ld-wire ld-wire-grow ${rungPwr ? 'on' : ''}`} />
              </div>
              <div className="ld-outputs-area">
                {rung.outputs.map((out) => (
                  <div key={out.id} className="ld-output-item">
                    {renderOutput(out, rung.id, rungPwr)}
                    <div className={`ld-wire ${getPf(pf, rung.id, out.id) ? 'on' : ''}`} />
                  </div>
                ))}
              </div>
              <div className="ld-rail-r" title="中性軌 N" />
            </div>
            {!readOnly && (
              <div className="ld-rung-tools" onClick={(e) => e.stopPropagation()}>
                <span className="pill ac" style={{ fontSize: 10.5 }}>
                  目標：{active.label}
                  {isNodeTarget && (
                    <button
                      onClick={() => setSelected({ rungId: rung.id, nodeId: 'ROOT' })}
                      style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: '0 0 0 3px', color: 'inherit', fontWeight: 700 }}
                      title="切換回整條迴路"
                    >
                      ×
                    </button>
                  )}
                </span>
                <button className="btn btn-sm" onClick={() => addSeriesContact(rung, 'NO')}>
                  {isNodeTarget ? '＋後方串聯 NO' : '＋串聯 NO'}
                </button>
                <button className="btn btn-sm" onClick={() => addSeriesContact(rung, 'NC')}>
                  {isNodeTarget ? '＋後方串聯 NC' : '＋串聯 NC'}
                </button>
                <button className="btn btn-sm" onClick={() => addSeriesContact(rung, 'P')}>
                  ＋正緣 P
                </button>
                {isNodeTarget && (
                  <button
                    className="btn btn-sm btn-primary"
                    onClick={() => addParallelBranch(rung, active.nodeId)}
                    title={`只針對「${active.label}」建立並聯分支`}
                  >
                    ＋與「{active.label}」並聯
                  </button>
                )}
                <button
                  className={`btn btn-sm ${isNodeTarget ? '' : 'btn-primary'}`}
                  onClick={() => addParallelBranch(rung, 'ROOT')}
                  title="對這整條 Rung 的所有串並聯條件外層加上 OR 並聯分支"
                >
                  ＋並聯整條 (OR)
                </button>
                {isNodeTarget && (
                  <button
                    className="btn btn-sm btn-danger"
                    onClick={() => {
                      updateRung(rung.id, (r) => ({
                        ...r,
                        logic: mapLogic(r.logic, (n) => (n.id === active.nodeId ? null : n)),
                      }));
                      setSelected({ rungId: rung.id, nodeId: 'ROOT' });
                    }}
                  >
                    刪除「{active.label}」
                  </button>
                )}
                <button className="btn btn-sm" onClick={() => addTimerOutput(rung.id, 'TON')}>＋TON</button>
                <button className="btn btn-sm" onClick={() => addTimerOutput(rung.id, 'CTU')}>＋CTU</button>
                <button
                  className="btn btn-sm"
                  onClick={() =>
                    updateRung(rung.id, (r) => ({
                      ...r,
                      outputs: [
                        ...r.outputs,
                        { kind: 'coil', id: uid('c'), op: 'SET', var: writableBoolVars[0]?.name || 'motor' },
                      ],
                    }))
                  }
                >
                  ＋線圈
                </button>
              </div>
            )}
          </div>
        );
      })}
      {!readOnly && (
        <button className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }} onClick={addRung}>
          ＋ 新增階梯迴路（Rung）
        </button>
      )}
    </div>
  );
};
