import React from 'react';
import type {
  ExercisePack,
  LdIr,
  LogicNode,
  OutputNode,
  Rung,
  SimFbState,
  SimSchemaVar,
  SimState,
} from '../types/plc';
import { TwinScene } from './TwinScenes';

interface Props {
  exercise: ExercisePack | null;
  ldIr: LdIr;
  authorMode: 'LD' | 'ST';
  simState: SimState | null;
  schema: SimSchemaVar[];
  running: boolean;
  pendingInputs: Record<string, boolean | number | string>;
  stVisibleDesktop?: boolean;
  onToggleRun: () => void;
  onStep: (cycles: number) => void;
  onReset: (restart: 'cold' | 'warm') => void;
  onSetInput: (name: string, val: boolean | number | string) => void;
  onOpenLdEditor: (rungId?: string) => void;
  onOpenStView: () => void;
  onToggleContact?: (rungId: string, nodeId: string) => void;
  onAddRung?: () => void;
  enginePhase?: string;
  engineMsg?: string;
  rewardUnlocked?: boolean;
  onOpenShowcase?: () => void;
  onOpenRefPreview?: () => void;
  lockedMode?: 'LD' | 'ST' | null;
}

function san(s: string) {
  return String(s || 'x').replace(/[^A-Za-z0-9_]/g, '_');
}

function parseVarValue(name: string, state: SimState | null): unknown {
  if (!state) return false;
  if (name in state.vars) return state.vars[name];
  const m = name.match(/^([A-Za-z_][A-Za-z0-9_]*)\.([A-Za-z0-9_]+)$/);
  if (m) {
    const fb = state.fbs[m[1]];
    if (fb) {
      const k = m[2].toUpperCase();
      if (k === 'Q') return Boolean(fb.Q ?? fb.Q1);
      if (k === 'Q1') return Boolean(fb.Q1 ?? fb.Q);
      if (k === 'ET') return fb.ET ?? 0;
      if (k === 'CV') return fb.CV ?? 0;
    }
  }
  const num = Number(name);
  if (name.trim() !== '' && !Number.isNaN(num)) return num;
  if (name.toUpperCase() === 'TRUE') return true;
  if (name.toUpperCase() === 'FALSE') return false;
  return false;
}

/**
 * Evaluate a LogicNode's live energized state:
 * - In LD authoring mode, trust exact pre-write `__pf_*` probes from VirtualPLC when present.
 * - In ST authoring mode (or when previewing ST->LD), evaluate cleanly from live vars/fbs.
 */
function evalLogicLive(
  node: LogicNode,
  rid: string,
  state: SimState | null,
  pf: Record<string, boolean>,
  usePf: boolean
): boolean {
  if (!state) return false;
  if (usePf && node.id) {
    const k = `__pf_${san(rid)}_${san(node.id)}`;
    if (k in pf) return Boolean(pf[k]);
  }
  if (node.kind === 'true') return true;
  if (node.kind === 'contact') {
    const v = Boolean(parseVarValue(node.var, state));
    if (node.op === 'NC' || node.op === 'N') return !v;
    return v;
  }
  if (node.kind === 'compare') {
    const l = Number(parseVarValue(node.left, state));
    const r = Number(parseVarValue(node.right, state));
    if (node.op === 'EQ') return l === r;
    if (node.op === 'NE') return l !== r;
    if (node.op === 'GT') return l > r;
    if (node.op === 'GE') return l >= r;
    if (node.op === 'LT') return l < r;
    if (node.op === 'LE') return l <= r;
  }
  if (node.kind === 'series') {
    return node.items.every((it) => evalLogicLive(it, rid, state, pf, usePf));
  }
  if (node.kind === 'parallel') {
    return node.branches.some((br) => evalLogicLive(br, rid, state, pf, usePf));
  }
  return false;
}

function parsePtMs(raw?: string): number {
  if (!raw) return 1000;
  const s = raw.trim().toLowerCase().replace(/^t#|^time#/, '');
  let total = 0;
  const re = /(\d+(?:\.\d+)?)(ms|d|h|m|s)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s)) !== null) {
    const n = Number(m[1]);
    if (m[2] === 'ms') total += n;
    else if (m[2] === 's') total += n * 1000;
    else if (m[2] === 'm') total += n * 60000;
    else if (m[2] === 'h') total += n * 3600000;
    else if (m[2] === 'd') total += n * 86400000;
  }
  return total > 0 ? total : 1000;
}

function isOutputActive(out: OutputNode, rungPwr: boolean, state: SimState | null): boolean {
  if (!state) return false;
  if (out.kind === 'coil') {
    if (out.op === 'NORMAL') return Boolean(state.vars[out.var] ?? rungPwr);
    if (out.op === 'NEG') return !rungPwr;
    if (out.op === 'SET' || out.op === 'RESET') return rungPwr;
  }
  if (out.kind === 'fb') {
    const fb = state.fbs[out.instance];
    return Boolean(fb?.Q ?? fb?.Q1 ?? false);
  }
  return rungPwr;
}

/* ==================== Compact High-Contrast Ladder ==================== */

const CompactLogic: React.FC<{
  node: LogicNode;
  rid: string;
  state: SimState | null;
  pf: Record<string, boolean>;
  usePf: boolean;
  onToggleContact?: (rungId: string, nodeId: string) => void;
}> = ({ node, rid, state, pf, usePf, onToggleContact }) => {
  if (node.kind === 'true') {
    return <div className="cl-wire on" style={{ flex: 1 }} />;
  }
  if (node.kind === 'series') {
    return (
      <div className="cl-series">
        {node.items.map((it, i) => {
          const prevOn = i === 0 ? true : evalLogicLive(node.items[i - 1], rid, state, pf, usePf);
          return (
            <React.Fragment key={it.id || i}>
              {i > 0 && <div className={`cl-wire ${prevOn ? 'on' : ''}`} />}
              <CompactLogic node={it} rid={rid} state={state} pf={pf} usePf={usePf} onToggleContact={onToggleContact} />
            </React.Fragment>
          );
        })}
      </div>
    );
  }
  if (node.kind === 'parallel') {
    const anyOn = node.branches.some((b) => evalLogicLive(b, rid, state, pf, usePf));
    return (
      <div className={`cl-parallel ${anyOn ? 'on' : ''}`}>
        {node.branches.map((br, i) => {
          const bOn = evalLogicLive(br, rid, state, pf, usePf);
          return (
            <div key={br.id || i} className={`cl-br ${bOn ? 'on' : ''}`}>
              <div className="cl-pad" />
              <CompactLogic node={br} rid={rid} state={state} pf={pf} usePf={usePf} onToggleContact={onToggleContact} />
              <div className="cl-pad" />
            </div>
          );
        })}
      </div>
    );
  }
  if (node.kind === 'contact') {
    const on = evalLogicLive(node, rid, state, pf, usePf);
    const sym = node.op === 'NC' ? '|/|' : node.op === 'P' ? '|P|' : node.op === 'N' ? '|N|' : '| |';
    if (onToggleContact && usePf) {
      return (
        <button
          type="button"
          className={`cl-contact editable ${on ? 'on' : ''}`}
          title={`點擊切換 ${node.var} 的 NO / NC / P / N`}
          onClick={() => onToggleContact(rid, node.id)}
        >
          <span className="cl-tag">{node.var}</span>
          <span className="cl-sym">{sym}</span>
        </button>
      );
    }
    return (
      <div className={`cl-contact ${on ? 'on' : ''}`}>
        <span className="cl-tag">{node.var}</span>
        <span className="cl-sym">{sym}</span>
      </div>
    );
  }
  if (node.kind === 'compare') {
    const on = evalLogicLive(node, rid, state, pf, usePf);
    const ops: Record<string, string> = { EQ: '=', NE: '≠', GT: '>', GE: '≥', LT: '<', LE: '≤' };
    return (
      <div className={`cl-contact ${on ? 'on' : ''}`}>
        <span className="cl-tag">{node.left}{ops[node.op] || '='}{node.right}</span>
        <span className="cl-sym">| |</span>
      </div>
    );
  }
  return null;
};

const CompactOutput: React.FC<{
  out: OutputNode;
  rungPwr: boolean;
  state: SimState | null;
}> = ({ out, rungPwr, state }) => {
  if (out.kind === 'coil') {
    const on = isOutputActive(out, rungPwr, state);
    if (out.op === 'SET' || out.op === 'RESET') {
      return (
        <div className={`cl-dark-box ${on ? 'on' : ''}`}>
          <span>{out.op === 'SET' ? 'SET' : 'RST'} {out.var}</span>
        </div>
      );
    }
    return (
      <div className={`cl-coil ${on ? 'on' : ''}`}>
        <span className="cl-coil-name">{out.var}</span>
        <span className="cl-coil-sym">{out.op === 'NEG' ? '( / )' : on ? '( ● )' : '(   )'}</span>
      </div>
    );
  }
  if (out.kind === 'fb') {
    const fb: SimFbState | undefined = state?.fbs[out.instance];
    const qOn = Boolean(fb?.Q ?? fb?.Q1);
    const ptMs = parsePtMs(out.params?.PT);
    const etMs = fb?.ET ?? 0;
    const pct = ptMs > 0 ? Math.min(100, Math.round((etMs / ptMs) * 100)) : 0;
    return (
      <div className={`cl-dark-box ${qOn ? 'on' : ''}`}>
        <span>
          {out.instance} {out.fb_type}{' '}
          {out.fb_type === 'TON' || out.fb_type === 'TOF' || out.fb_type === 'TP'
            ? `${(etMs / 1000).toFixed(2)}/${(ptMs / 1000).toFixed(1)}s`
            : `CV ${fb?.CV ?? 0}/${out.params?.PV ?? '?'}`}
        </span>
        {(out.fb_type === 'TON' || out.fb_type === 'TOF' || out.fb_type === 'TP') && (
          <div className="cl-bar"><div style={{ width: `${pct}%` }} /></div>
        )}
      </div>
    );
  }
  if (out.kind === 'box') {
    return (
      <div className={`cl-dark-box ${rungPwr ? 'on' : ''}`}>
        <span>{out.op} → {out.output}</span>
      </div>
    );
  }
  if (out.kind === 'st_block') {
    const firstLine = (out.code || '').split('\n').map((l) => l.trim()).find((l) => l && !l.startsWith('(*')) || out.title;
    const label = firstLine.length > 26 ? `${firstLine.slice(0, 26)}…` : firstLine;
    return (
      <div className={`cl-dark-box ${rungPwr ? 'on' : ''}`} title={out.code}>
        <span>{label}</span>
      </div>
    );
  }
  return null;
};

export const LiveTwinView: React.FC<Props> = ({
  exercise,
  ldIr,
  authorMode,
  simState,
  schema,
  running,
  pendingInputs,
  stVisibleDesktop = true,
  onToggleRun,
  onStep,
  onReset,
  onSetInput,
  onOpenLdEditor,
  onOpenStView,
  onToggleContact,
  onAddRung,
  enginePhase,
  engineMsg,
  rewardUnlocked = false,
  onOpenShowcase,
  onOpenRefPreview,
  lockedMode = null,
}) => {
  const usePf = authorMode === 'LD';
  const pf = simState?.pf || {};
  const inputs = schema.filter((v) => v.section === 'input');
  const outputs = schema.filter((v) => v.section === 'output');
  const ioList = [...inputs, ...outputs].slice(0, 8);

  return (
    <div className="lt-shell">
      {/* Top 2.5D Animated Scene (14 bespoke industrial & life scenes + fallback) */}
      <TwinScene
        exercise={exercise}
        ldIr={ldIr}
        simState={simState}
        schema={schema}
        pendingInputs={pendingInputs}
        onSetInput={onSetInput}
      />

      {/* Dark PLC / LADDER Header Strip */}
      <div className="lt-divider">
        <span className="lt-div-title">PLC / LADDER</span>
        <span className="lt-div-count">
          {ldIr.rungs.length > 0 ? `01–${String(ldIr.rungs.length).padStart(2, '0')} / ${ldIr.rungs.length}` : '0 Rungs'}
        </span>
        <div className="lt-div-ctrl">
          <button className={`lt-mini-btn ${running ? 'stop' : 'go'}`} onClick={onToggleRun}>
            {running ? '⏸' : '▶'}
          </button>
          <button className="lt-mini-btn" onClick={() => onStep(1)}>+1</button>
          <button className="lt-mini-btn" onClick={() => onReset('cold')}>↺</button>
          <span className={`lt-live-dot ${running ? 'on' : ''}`}>
            ● {running ? '模擬中' : `#${simState?.cycle ?? 0}`}
          </span>
        </div>
      </div>

      {/* Quick Action Bar: Edit LD / Add Rung / View ST / Reward Animation */}
      <div className="lt-action-bar">
        {lockedMode !== 'ST' && (
          <button className="lt-act-btn primary" onClick={() => onOpenLdEditor()}>
            ✎ 編輯 / 加元件
          </button>
        )}
        {authorMode === 'LD' && onAddRung && lockedMode !== 'ST' && (
          <button className="lt-act-btn" onClick={onAddRung}>
            ＋ Rung
          </button>
        )}
        {lockedMode !== 'LD' && (
          <button
            className={`lt-act-btn ${stVisibleDesktop ? 'active-st' : ''}`}
            onClick={onOpenStView}
            title="切換檢視或編輯 IEC ST 程式碼"
          >
            &lt;/&gt; {authorMode === 'ST' ? 'ST 碼（主檔）' : '看 ST 碼'}
          </button>
        )}
        {exercise && rewardUnlocked && onOpenShowcase && (
          <button
            className="lt-act-btn"
            style={{ background: '#16a34a', borderColor: '#4ade80', color: '#fff' }}
            onClick={onOpenShowcase}
          >
            🏆 動畫
          </button>
        )}
        {exercise && !rewardUnlocked && onOpenRefPreview && (
          <button className="lt-act-btn" onClick={onOpenRefPreview} title="過關可解鎖你的程式動畫；此按鈕預覽參考解示範">
            🎬 示範
          </button>
        )}
      </div>

      {/* Middle Compact High-Contrast Ladder Rungs */}
      <div className="lt-rungs">
        {ldIr.rungs.map((r: Rung, idx: number) => {
          const rungPwr = usePf && `__pf_${san(r.id)}_pwr` in pf
            ? Boolean(pf[`__pf_${san(r.id)}_pwr`])
            : evalLogicLive(r.logic, r.id, simState, pf, usePf);
          const qOn = r.outputs.some((o) => isOutputActive(o, rungPwr, simState));
          return (
            <div key={r.id} className={`cl-rung ${qOn ? 'active' : ''}`}>
              <div className="cl-head">
                <span className={`cl-num ${qOn ? 'on' : ''}`}>{String(idx + 1).padStart(2, '0')}</span>
                <span className="cl-title">{r.comment || `Rung ${idx + 1}`}</span>
                {lockedMode !== 'ST' && (
                  <button
                    type="button"
                    className="cl-edit-btn"
                    title="編輯此 Rung（加接點/並聯/計時器）"
                    onClick={() => onOpenLdEditor(r.id)}
                  >
                    ✎
                  </button>
                )}
                <span className={`cl-q ${qOn ? 'on' : ''}`}>{qOn ? 'Q ON' : 'Q OFF'}</span>
              </div>
              <div className="cl-body">
                <div className="cl-rail on" />
                <div className="cl-wire on" />
                <CompactLogic
                  node={r.logic}
                  rid={r.id}
                  state={simState}
                  pf={pf}
                  usePf={usePf}
                  onToggleContact={lockedMode === 'ST' ? undefined : onToggleContact}
                />
                <div className={`cl-wire ${rungPwr ? 'on' : ''}`} style={{ flex: 1, minWidth: 10 }} />
                <div className="cl-outs">
                  {r.outputs.map((o) => (
                    <CompactOutput key={o.id} out={o} rungPwr={rungPwr} state={simState} />
                  ))}
                </div>
                <div className={`cl-wire ${qOn ? 'on' : ''}`} style={{ width: 8 }} />
                <div className={`cl-rail ${qOn ? 'on' : ''}`} />
              </div>
            </div>
          );
        })}

        <button
          type="button"
          className="lt-add-btn"
          onClick={() => (lockedMode === 'ST' ? onOpenStView() : onOpenLdEditor())}
        >
          {lockedMode === 'ST'
            ? '✎ 教師限定 ST 模式：點此開啟 ST 編輯器'
            : usePf
              ? '💡 可直接點擊接點切換 NO/NC，或按此進入完整編輯器新增並聯 / TON / CTU'
              : '✎ 按此進入完整階梯圖編輯器，或點上方 </> ST 碼直接編輯程式'}
        </button>
      </div>

      {/* Bottom 2-Column Dark I/O Strip */}
      <div className="lt-io-strip">
        {ioList.length === 0 ? (
          <div className={`lt-io-status ${enginePhase === 'error' ? 'err' : ''}`}>
            {enginePhase === 'error'
              ? `⚠ 模擬引擎異常：${engineMsg || '請重新整理頁面'}`
              : `⏳ ${engineMsg || '模擬引擎載入中...'}（首次載入完成即可點擊 I/O 測試）`}
          </div>
        ) : (
          ioList.map((v) => {
            const isIn = v.section === 'input';
            const curVal = isIn && v.name in pendingInputs ? pendingInputs[v.name] : simState?.vars[v.name];
            const isPending = isIn && v.name in pendingInputs && pendingInputs[v.name] !== simState?.inputImage[v.name];
            const on = Boolean(curVal);
            if (isIn && v.type === 'BOOL') {
              return (
                <button
                  key={v.name}
                  className={`lt-io-cell interactive ${on ? 'on' : ''}`}
                  onClick={() => onSetInput(v.name, !on)}
                  title="點擊切換輸入（下個掃描週期讀入）"
                >
                  <span className={`lt-io-led ${on ? 'on' : ''}`} />
                  <span className="lt-io-name">{v.name}{isPending ? '*' : ''}</span>
                  <span className="lt-io-val">{on ? '1' : '0'}</span>
                </button>
              );
            }
            return (
              <div key={v.name} className={`lt-io-cell ${on ? 'on' : ''}`}>
                <span className={`lt-io-led ${v.name.includes('fault') || v.name.includes('alarm') ? 'err' : ''} ${on ? 'on' : ''}`} />
                <span className="lt-io-name">{v.name}</span>
                <span className="lt-io-val">{v.type === 'BOOL' ? (on ? '1' : '0') : String(curVal ?? 0)}</span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
