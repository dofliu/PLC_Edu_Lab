/**
 * 閉迴路測試的共用工具：起一個 python3 行程，用瀏覽器裡的同一份 PLC 執行環境逐掃描執行，
 * 再照工作台的順序（讀感測器 → 掃描 → 機台前進）推動機台。
 * 執行前要先打包執行環境：python3 tools/pack_core.py --plc-st-root <PLC_ST_Auto 路徑>
 */
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { RIGS } from '../iso/rigs';

const at = (p) => fileURLToPath(new URL(`../../public/${p}`, import.meta.url));
const ZIP = at('py_runtime/plc_edu_runtime.zip');
const SERVER = `import sys
sys.path.insert(0, sys.argv[1])
from plc_edu.bridge import dispatch_json
for line in sys.stdin:
    sys.stdout.write(dispatch_json(line) + "\\n")
    sys.stdout.flush()`;

export const readPack = (id) => JSON.parse(readFileSync(at(`exercises/${id.toLowerCase().replace(/-/g, '_')}.json`), 'utf8'));

export function startPlc() {
  if (!existsSync(ZIP)) throw new Error('找不到 plc_edu_runtime.zip，請先執行 tools/pack_core.py 打包執行環境');
  const child = spawn('python3', ['-c', SERVER, ZIP], { stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const call = async (type, params) => {
    child.stdin.write(`${JSON.stringify({ type, params })}\n`);
    const res = JSON.parse((await lines.next()).value);
    if (!res.ok) throw new Error(`${type}: ${res.error ?? JSON.stringify(res.issues)}`);
    return res;
  };
  return { call, stop: () => child.kill() };
}

/** 一座機台配一支程式。scan() 前進指定秒數，並把看到的狀態記下來 */
export async function closedLoop(plc, id, edit = (st) => st) {
  const { machine } = RIGS[id];
  const pack = readPack(id);
  const source = edit(pack.reference_st);
  const load = () => plc.call('sim.load', { source, scanMs: pack.scan_ms, pfIds: [] });
  const { schema } = await load();
  const tick = (machine.pace ? machine.pace.tickMs : pack.scan_ms) / 1000;
  const loop = {
    machine,
    source,
    reference: pack.reference_st,
    inputs: schema.filter((v) => v.section === 'input'),
    outputs: schema.filter((v) => v.section === 'output'),
    s: machine.init(),
    given: { ...machine.presets },
    vars: {},
    texts: [],
    warnings: new Set(),
    onScan: () => {},
    /** 學生改了程式重新載入：PLC 從頭開始，機台停在原地 */
    async reload() {
      await load();
      machine.reload?.(loop.s);
    },
    async scan(seconds, patch = {}, manual = false) {
      Object.assign(loop.given, patch);
      if (manual) for (const [k, v] of Object.entries(machine.sense(loop.s))) if (!(k in loop.given)) loop.given[k] = v;
      for (let i = 0; i < Math.round(seconds / tick); i++) {
        const cycles = machine.pace ? machine.pace.cycles(loop.s) : 1;
        const setInputs = manual ? loop.given : { ...loop.given, ...machine.sense(loop.s) };
        const { state } = await plc.call('sim.step', { cycles, setInputs });
        const prev = structuredClone(loop.s);
        machine.advance(loop.s, (state.scanMs / 1000) * cycles, state.vars, !manual);
        loop.vars = state.vars;
        const { text, tone } = machine.status(loop.s, state.vars);
        if (loop.texts.at(-1) !== text) loop.texts.push(text);
        if (tone === 'warn') loop.warnings.add(text);
        loop.onScan(prev, text);
      }
    },
  };
  return loop;
}
