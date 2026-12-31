import type {
  CompileLdResult,
  CompileStResult,
  Diagnostic,
  SimSchemaVar,
  SimState,
  TestRunResult,
  LdIr,
} from '../types/plc';
import { currentLang, tr } from '../i18n';

/** Worker 裡沒有字典，載入進度的文字由這邊顯示 */
const PHASE_TEXT: Record<string, string> = {
  loading_pyodide: tr('正在載入 Python 模擬核心 (Pyodide)...'),
  loading_runtime: tr('正在掛載 plc-st-auto 與 LD⇄ST 引擎...'),
  ready: tr('引擎就緒'),
};

type StatusListener = (phase: string, message: string) => void;

export class PlcWorkerClient {
  private worker: Worker | null = null;
  private nextId = 1;
  private pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void; timer: number }>();
  private onStatus: StatusListener;
  private runtimeUrl: string;
  private ready = false;

  constructor(onStatus: StatusListener) {
    this.onStatus = onStatus;
    this.runtimeUrl = new URL('./py_runtime/plc_edu_runtime.zip', window.location.href).href;
  }

  private spawn(): Worker {
    if (this.worker) {
      this.worker.terminate();
    }
    const w = new Worker(new URL('./plcWorker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (ev: MessageEvent) => {
      const msg = ev.data;
      if (msg?.event === 'status') {
        if (msg.phase === 'ready') this.ready = true;
        this.onStatus(msg.phase, PHASE_TEXT[msg.phase] ?? msg.message);
        return;
      }
      const p = this.pending.get(msg?.id);
      if (!p) return;
      window.clearTimeout(p.timer);
      this.pending.delete(msg.id);
      if (msg.ok) {
        p.resolve(msg.data);
      } else {
        p.reject(new Error(msg.error || 'Worker RPC failed'));
      }
    };
    w.onerror = (ev) => {
      this.onStatus('error', tr('Worker 錯誤：{0}', ev.message || tr('未知錯誤')));
    };
    this.worker = w;
    return w;
  }

  private call<T = any>(type: string, params: Record<string, unknown> = {}, timeoutMs = 8000): Promise<T> {
    if (!this.worker) this.spawn();
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        this.pending.delete(id);
        this.ready = false;
        this.spawn();
        this.onStatus('error', tr('程式執行逾時（可能陷入無窮迴圈），已安全重啟模擬引擎。'));
        reject(new Error(tr('執行逾時：已安全終止並重啟模擬引擎')));
      }, timeoutMs);

      this.pending.set(id, { resolve, reject, timer });
      this.worker!.postMessage({ id, type, params });
    });
  }

  init() {
    // Allow generous timeout on first Pyodide WASM download
    return this.call<{ ready: boolean; plcStVersion: string; pythonVersion: string }>(
      'init',
      { runtimeUrl: this.runtimeUrl, lang: currentLang() },
      90000
    );
  }

  /** 逾時或載入失敗後，換一個乾淨的 Worker 重新載入引擎 */
  restart() {
    this.ready = false;
    this.pending.forEach((p) => {
      window.clearTimeout(p.timer);
      p.reject(new Error(tr('引擎重新啟動中')));
    });
    this.pending.clear();
    this.spawn();
    return this.init();
  }

  isReady() {
    return this.ready;
  }

  compileSt(source: string, wantLd = true) {
    return this.call<CompileStResult>('compile.st', { source, profile: 'iec', wantLd }, 15000);
  }

  compileLd(ldIr: LdIr) {
    return this.call<CompileLdResult>('compile.ld', { ldIr, profile: 'iec' }, 15000);
  }

  simLoad(source: string, scanMs: number, pfIds: string[] = []) {
    return this.call<{ ok: boolean; issues: Diagnostic[]; schema?: SimSchemaVar[]; state?: SimState; error?: string }>(
      'sim.load',
      { source, scanMs, pfIds },
      15000
    );
  }

  simStep(cycles: number, setInputs: Record<string, unknown> = {}) {
    return this.call<{ ok: boolean; state?: SimState; error?: string }>('sim.step', { cycles, setInputs }, 5000);
  }

  simReset(restart: 'cold' | 'warm' = 'cold') {
    return this.call<{ ok: boolean; state?: SimState; error?: string }>('sim.reset', { restart }, 5000);
  }

  /** points 是題目點位的名稱：程式少了其中一個時，用來分辨哪個宣告可能是改過名字的點位 */
  runTest(source: string, scenario: Record<string, unknown>, points: string[]) {
    return this.call<TestRunResult>('test.run', { source, scenario, points, fast: true, budgetS: 3.0 }, 8000);
  }

  dispose() {
    this.pending.forEach((p) => {
      window.clearTimeout(p.timer);
      p.reject(new Error('Disposed'));
    });
    this.pending.clear();
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
  }
}
