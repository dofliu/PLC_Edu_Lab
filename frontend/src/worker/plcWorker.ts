/// <reference lib="webworker" />

/* Pyodide Web Worker running pure-Python plc_st + plc_edu runtime. */
const PYODIDE_CDN = 'https://cdn.jsdelivr.net/pyodide/v0.27.5/full/';

interface WorkerReq {
  id: number;
  type: string;
  params?: Record<string, unknown>;
}

let pyodide: any = null;
let initPromise: Promise<any> | null = null;
let cachedRuntimeUrl = '';
// 這個檔案在 Worker 裡執行，拿不到主畫面的字典；語言由 init 帶進來
let lang = 'zh';

async function ensurePyodide(runtimeUrl: string) {
  if (pyodide) return pyodide;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    self.postMessage({ event: 'status', phase: 'loading_pyodide', message: '正在載入 Python 模擬核心 (Pyodide)...' });
    // Dynamic ES module import of Pyodide works inside module workers!
    const mod = await import(/* @vite-ignore */ `${PYODIDE_CDN}pyodide.mjs`);
    const py = await mod.loadPyodide({ indexURL: PYODIDE_CDN });

    self.postMessage({ event: 'status', phase: 'loading_runtime', message: '正在掛載 plc-st-auto 與 LD⇄ST 引擎...' });
    const resp = await fetch(runtimeUrl);
    if (!resp.ok) {
      throw new Error(`${lang === 'en' ? 'Could not load the simulation runtime' : '無法載入模擬核心檔案'} (${resp.status}): ${runtimeUrl}`);
    }
    const buf = new Uint8Array(await resp.arrayBuffer());
    py.FS.writeFile('/plc_edu_runtime.zip', buf);

    await py.runPythonAsync(`
import sys
if '/plc_edu_runtime.zip' not in sys.path:
    sys.path.insert(0, '/plc_edu_runtime.zip')
import plc_st
from plc_edu.bridge import dispatch_json
`);
    pyodide = py;
    self.postMessage({ event: 'status', phase: 'ready', message: '引擎就緒' });
    return py;
  })();

  return initPromise;
}

self.onmessage = async (ev: MessageEvent<WorkerReq>) => {
  const { id, type, params } = ev.data || {};
  try {
    if (type === 'init' && typeof params?.runtimeUrl === 'string') {
      cachedRuntimeUrl = params.runtimeUrl;
      if (params.lang === 'en') lang = 'en';
    }
    const runtimeUrl = cachedRuntimeUrl || new URL('./py_runtime/plc_edu_runtime.zip', self.location.href).href;

    const py = await ensurePyodide(runtimeUrl);
    const dispatch = py.globals.get('dispatch_json');
    const reqStr = JSON.stringify({ type, params: params ?? {} });
    const resStr: string = dispatch(reqStr);
    const resObj = JSON.parse(resStr);
    self.postMessage({ id, ok: true, data: resObj });
  } catch (err: any) {
    self.postMessage({
      id,
      ok: false,
      error: err?.message ? String(err.message) : String(err),
    });
  }
};
