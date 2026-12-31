/**
 * 閉迴路測試的共用工具：起一個 python3 行程，用瀏覽器裡的同一份 PLC 執行環境逐掃描執行，
 * 再照工作台的順序（讀感測器 → 掃描 → 機台前進）推動機台。
 * 執行前要先打包執行環境：python3 tools/pack_core.py --plc-st-root <PLC_ST_Auto 路徑>
 */
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { currentLang, inSource, isEnglish } from '../i18n';
import { RIGS } from '../iso/rigs';
import { pointsOf } from '../utils/points';

const at = (p) => fileURLToPath(new URL(`../../public/${p}`, import.meta.url));
const ZIP = at('py_runtime/plc_edu_runtime.zip');
const SERVER = `import sys
sys.path.insert(0, sys.argv[1])
from plc_edu.bridge import dispatch_json
for line in sys.stdin:
    sys.stdout.write(dispatch_json(line) + "\\n")
    sys.stdout.flush()`;

/** 機台用灰字指出「該動卻沒動」的說法；參考解跑的時候不應該出現 */
export const BLAME = /應該|追不上|沒有輪替|對不上|沒有跟上|沒有保持|沒有反應|沒有響|還是 0$|沒有放行|馬達沒有動作|(燈|閥|泵浦|風扇|柵欄|門|電梯|推桿|輸送帶|加熱器|主照明|空壓機|安全燈|警報|副機|風機|灑水|蜂鳴器|送風|出水|接觸器|線圈)還沒|還沒(有提示|有警報|動$|切換|啟動$)|沒有亮/;

/** 題目資料跟著語言走：英文版放在 exercises/en/ */
export const readPack = (id, lang = currentLang()) => JSON.parse(readFileSync(at(`exercises/${lang === 'en' ? 'en/' : ''}${id.toLowerCase().replace(/-/g, '_')}.json`), 'utf8'));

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
  // 執行環境的訊息也跟著語言走
  const ready = call('init', { lang: currentLang() });
  return { call: async (type, params) => (await ready, call(type, params)), stop: () => child.kill() };
}

/** 一座機台配一支程式。scan() 前進指定秒數，並把看到的狀態記下來 */
export async function closedLoop(plc, id, edit = (st) => st) {
  const { machine } = RIGS[id];
  const pack = readPack(id);
  const source = edit(pack.reference_st);
  const load = () => plc.call('sim.load', { source, scanMs: pack.scan_ms, pfIds: [] });
  const { schema } = await load();
  /** 照點位擺設備的實習台，每次換程式都要重新接線 */
  const wire = () => machine.wire?.(loop.s, pointsOf(schema, pack.variables));
  const tick = (machine.pace ? machine.pace.tickMs : pack.scan_ms) / 1000;
  const loop = {
    machine,
    /** 每次更新畫面代表幾秒 */
    tick,
    source,
    reference: pack.reference_st,
    inputs: schema.filter((v) => v.section === 'input'),
    outputs: schema.filter((v) => v.section === 'output'),
    s: machine.init(),
    given: { ...machine.presets },
    vars: {},
    texts: [],
    /** 開機到現在過了幾秒，和每段狀態文字開始的時間 */
    t: 0,
    log: [],
    warnings: new Set(),
    shown: new Set(),
    onScan: () => {},
    /** 學生改了程式重新載入：PLC 從頭開始，機台停在原地 */
    async reload() {
      await load();
      machine.reload?.(loop.s);
      wire();
    },
    async scan(seconds, patch = {}, manual = false) {
      Object.assign(loop.given, patch);
      if (manual) for (const [k, v] of Object.entries(machine.sense(loop.s))) if (!(k in loop.given)) loop.given[k] = v;
      for (let i = 0; i < Math.round(seconds / tick); i++) {
        const cycles = machine.pace ? machine.pace.cycles(loop.s) : 1;
        const setInputs = manual ? loop.given : { ...loop.given, ...machine.sense(loop.s) };
        const { state } = await plc.call('sim.step', { cycles, setInputs });
        const prev = structuredClone(loop.s);
        machine.advance(loop.s, (state.scanMs / 1000) * cycles, state.vars, !manual, state.fbs);
        loop.vars = state.vars;
        // 劇本和測試都用中文原文比對；畫面上顯示的那一句另外記在 shown
        const { text, tone } = inSource(() => machine.status(loop.s, state.vars));
        if (isEnglish()) loop.shown.add(machine.status(loop.s, state.vars).text);
        loop.t += tick;
        if (loop.texts.at(-1) !== text) {
          loop.texts.push(text);
          loop.log.push([+loop.t.toFixed(1), text]);
        }
        if (tone === 'warn') loop.warnings.add(text);
        loop.onScan(prev, text);
      }
    },
  };
  wire();
  return loop;
}
