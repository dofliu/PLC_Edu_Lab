# 系統架構設計（`docs/architecture.md`）

## 1. 架構目標與設計原則

1. **純靜態部署（Zero-Ops Public Hosting）**：最終產物僅包含 HTML/CSS/JS/WASM/JSON，直接透過 GitHub Pages 公開給修課學生使用，教師無須租用或維運後端伺服器。
2. **單一執行語意來源（Single Source of Truth）**：Ladder（LD）不另寫獨立直譯器，一律編譯為 IEC 61131-3 ST，交由 [`PLC_ST_Auto`](https://github.com/dofliu/PLC_ST_Auto) 的 `VirtualPLC` 執行。
3. **執行不卡頓、可強制中止**：`VirtualPLC` 運行於獨立的 **Web Worker（Pyodide）** 中；即使學生寫出極端迴圈，主畫面也不凍結，且逾時可直接 `worker.terminate()` 重啟。
4. **演進友好（Account-Ready Boundary）**：第一階段不建置帳號系統，但前端所有「題庫讀取、測試執行、進度儲存、紀錄匯出」都封裝在明確的 Adapter 介面後方，未來加入帳號登入與隱藏測資後端（Phase 3）時不須重寫編輯器。

---

## 2. 技術堆疊選型

| 層級 | 選型 | 選用理由 |
|---|---|---|
| 前端建置 | **Vite + TypeScript + React** | 建置後仍是純靜態檔案；強型別保證 LD IR Schema 與 UI 狀態一致，易於長期維護網格編輯器與 2D 互動元件 |
| ST 編輯器 | **CodeMirror 6** | 體積輕量、行動裝置與無障礙支援佳，易於自訂 IEC ST 語法著色、錯誤波浪線與 Rung 雙向同步高亮 |
| LD 編輯器 | **結構化 DOM Grid + SVG 導線疊層** | 相比自由畫布（Canvas），鍵盤導覽、文字選取、無障礙屬性、Rung 縮放與列印截圖都更穩定清晰 |
| PLC 執行引擎 | **Pyodide + `plc-st-auto` 核心（純標準庫）** | 零改寫複用已通過 1,900+ 單元測試與 matiec 交叉驗證的 `VirtualPLC` 與 `scenario.py` |
| 樣式系統 | **原生 CSS Custom Properties（延續 `PLC_ST_Auto` 設計 Token）** | 內建深淺色主題與繁體中文等寬字體堆疊，不強綁重型 UI 框架 |
| 本機狀態持久化 | **`localStorage` / `IndexedDB` + JSON 匯出/匯入** | 學生重新整理頁面不遺失作答；可一鍵匯出 `.plcedu.json` 提交至學校 LMS（Moodle / TronClass / COOL） |
| 自動部署 | **GitHub Actions → GitHub Pages** | 每次推送 `main` 自動打包前端、抓取/鎖定 `plc-st-auto` 核心 wheel 與題包並部署靜態站點 |

---

## 3. `plc-st-auto` 核心 Pyodide 相容性稽核

已於 2026-12-27 對 `PLC_ST_Auto` 核心模組進行完整 `import` 稽核，結果顯示**所有核心執行與評測模組僅使用 Python 標準函式庫，無任何 C 擴充、執行緒、子行程或網路呼叫**，完全相容 Pyodide：

| 核心模組 | 外部標準庫相依 | 大小參考 |
|---|---|---|
| `lexer.py` / `parser.py` / `enumlower.py` | `re` | ~40 KB |
| `interpreter.py` / `memory.py` | `math`, `struct`, `re`, `time` | ~90 KB |
| `checker.py` / `safety_lint.py` / `dialect.py` / `profiles.py` | `math`, `re`, `dataclasses` | ~90 KB |
| `scenario.py` / `coverage.py` / `feedback.py` | `difflib`, `json`, `math`, `re`, `time` | ~40 KB |
| `analog.py` / `tags.py` / `textio.py` / `assumptions.py` | `csv`, `difflib`, `io`, `math`, `re` | ~85 KB |
| **核心合計（不含 Web / LLM / XSD）** | **零第三方套件** | **約 345 KB（gzip 後約 70–90 KB）** |

> [!NOTE]
> `plc_st/export.py` 的 XSD 驗證選用依賴 `lxml`（非核心），因此靜態站點建置時只打包核心 Python 檔案（或純 Python wheel），不包含 `lxml`、`web.py`、`llm.py` 與 Blender 圖檔，以確保瀏覽器載入極快。

### 核心打包與版本鎖定流程（Build-Time）

1. GitHub Actions 在建置階段拉取指定版本 tag / commit SHA 的 `dofliu/PLC_ST_Auto`（確保課堂學期內解譯器行為**版本鎖定、不會半學期突然改動**）。
2. 將上述核心 Python 模組壓縮為 `public/py_runtime/plc_st_core.zip`（或 `.whl`），並同步產出題庫 JSON index。
3. Pyodide Web Worker 初始化時（僅首次需要快取約 8–15 MB WASM Runtime），下載並掛載 `plc_st_core.zip` 至虛擬檔案系統 `/lib/python3.x/site-packages/`，即可直接 `import plc_st`。

### 效能與冷啟動優化策略

- **延遲非阻塞載入**：首頁與題目說明文字立即渲染，Pyodide 在背景 Web Worker 載入，狀態列顯示「模擬引擎準備中 → 就緒」。
- **HTTP 長期快取**：Pyodide WASM 與鎖定版 `plc_st_core.zip` 使用帶雜湊檔名，配合 Service Worker 快取後，二次開啟可在 1 秒內就緒（且斷網也能離線練習）。
- **輕量檢查先行**：前端 TypeScript 負責即時的 LD 結構驗證與雙線圈檢查（< 1 ms），無須每敲一個字就呼叫 Pyodide。

---

## 4. 模組分層與資料流

```mermaid
flowchart TD
    subgraph UI["frontend/src (React + TypeScript)"]
        WS["Workspace Page (三欄練習介面)"]
        LDED["LadderEditor (網格 + SVG 能流)"]
        STED["StEditor (CodeMirror 6)"]
        W2D["Widgets2D (馬達 / 水塔 / 紅綠燈 / 按鈕)"]
        STEP["ScanStepper (映像區 + 步進控制)"]
        GRADER_UI["TestPanel (即時測試 + 覆蓋率 + 紀錄匯出)"]
        AI_UI["TutorDrawer (三層引導式助教)"]
    end

    subgraph TSCORE["frontend/src/core (TypeScript)"]
        IRVAL["ldValidator (Schema + 雙線圈)"]
        LD2ST["ldToSt (乾淨 ST + __pf_* 插樁 + SourceMap)"]
        ST2LD["stToLd (布林/計時子集反編譯)"]
        ZH["errorHintsZh (友善中文錯誤翻譯)"]
        COACH["ruleCoach (離線蘇格拉底規則教練)"]
    end

    subgraph WORKER["frontend/src/worker/plcWorker.ts"]
        PY["Pyodide Runtime + plc_st core"]
        BRIDGE["edu_bridge.py (JSON RPC 分派)"]
    end

    subgraph STORAGE["Adapter 介面層"]
        LOCAL["LocalStorageAdapter (MVP 預設)"]
        REMOTE["RemoteApiAdapter (Phase 3 預留)"]
    end

    LDED --> IRVAL
    IRVAL --> LD2ST
    LD2ST -->|"乾淨 ST + SourceMap"| STED
    STED -->|"ST 子集"| ST2LD
    ST2LD --> LDED

    LD2ST -->|"插樁 ST"| BRIDGE
    STED -->|"原始 ST"| BRIDGE
    BRIDGE <--> PY
    PY -->|"結果 / 能流 / 錯誤"| BRIDGE
    BRIDGE --> ZH
    ZH --> GRADER_UI
    BRIDGE -->|"__pf_* + I/O"| LDED
    BRIDGE -->|"I/O"| W2D
    BRIDGE -->|"映像前後快照"| STEP

    GRADER_UI --> COACH
    COACH --> AI_UI
    WS --> LOCAL
    WS -.-> REMOTE
```

---

## 5. Web Worker 通訊協定（JSON RPC）

主執行緒與 `plcWorker.ts` 之間一律以可序列化 JSON 溝通，每筆請求附帶 `id` 與 `timeoutMs`：

| `type`（請求） | 主要參數 | 回應內容 |
|---|---|---|
| `init` | `{ runtimeUrl, version }` | `{ ready: true, plcStVersion, pythonVersion }` |
| `check` | `{ source, profile: "iec" }` | `{ ok, issues: [{ severity, line, col, code, msg }] }` |
| `sim.load` | `{ source, scanMs, mode, pfMap }` | `{ ok, variables, inputs, outputs, initialPf, issues }` |
| `sim.step` | `{ cycles, setInputs, feedbackRules }` | `{ cycle, timeMs, vars, pf, inputImage, outputImage, activeRung }` |
| `sim.reset` | `{ restart: "cold" \| "warm" }` | `{ cycle: 0, timeMs: 0, vars, pf }` |
| `sim.batch` | `{ cycles, events, feedbackRules, fast }` | `{ trace, totalCycles, skippedCycles, elapsedMs }` |
| `test.run` | `{ source, scenario, fast, budgetS }` | `{ passed, steps, invariants, coverage, feedbackStats, error }` |

### 無限迴圈與逾時保護

1. **引擎層保護**：`plc_st/interpreter.py` 內建 `MAX_LOOP = 100000`、`MAX_DEPTH = 32`、`MAX_SCAN_MS = 86_400_000`，以及 `scan()` / `run_scenario_full()` 的 `budget_s` 限制（預設單次測試 3 秒）。
2. **Worker 層硬保護**：主執行緒若超過 `timeoutMs`（例如 5 秒）未收到回應，自動呼叫 `worker.terminate()`，顯示「程式可能陷入無窮迴圈，已安全中斷模擬」，並自動重建乾淨的 Worker。

---

## 6. 掃描週期步進視覺化設計（Scan-Cycle Stepper）

教學上必須讓學生清楚看見 PLC 的**映像區（Process Image）機制**。`edu_bridge.py` 在教學步進模式中提供四個可視階段：

1. **`READ_INPUT`（輸入映像鎖定）**：將按鈕/感測器目前的 UI 狀態鎖定為本週期的 `inputImage`。即使學生在步進過程中點擊按鈕，也要等下一個掃描週期才會被讀取。
2. **`EVAL_RUNG`（逐 Rung 執行）**：在 **LD 單步模式**下，依序執行 Rung 1 → Rung 2 → ...，高亮當前正在執行的 Rung，並即時更新該 Rung 的 `__pf_*` 能流狀態。
   - **實作細節**：對於 Rung 步進，最精準且零誤差的做法是在插樁時依 Rung 切出單一 Rung 狀態機或 `edu_bridge.py` 保存前一步的 `inputImage`，用單週期暫存執行並截取第 `k` 個 Rung 完成當下的快照 `__pf_snapshot[k]`（避免影響 `TON`/`R_TRIG` 只在真正一個 Scan 結尾累加一次時間與邊緣！）。
3. **`UPDATE_OUTPUT`（寫回輸出映像）**：將程式算完的輸出變數更新至 `outputImage` 並反映在 2D 虛擬機台。
4. **`NEXT_SCAN`（更新時間戳與邊緣）**：遞增週期計數與模擬時間 `cycle * scanMs`。

> [!IMPORTANT]
> **關鍵語意保證**：逐 Rung 檢視時，**絕對不能**對同一個 `VirtualPLC` 呼叫多次 `scan(1)` 來假裝執行不同 Rung，否則 `TON` 計時器會多算時間、`R_TRIG` 會在中途失去上升緣。必須在單一次 `scan(1)` 內由 `__pf_*` 快照陣列記錄各 Rung 當下的值，再由前端依序回放呈現！

---

## 7. 雙視圖（LD ↔ ST）同步機制

- **Source Map 結構**：`ldToSt` 編譯時產生雙向對照表：
  - `rungToStLines: Record<string, [number, number]>`（例如 `"r1": [14, 17]`）
  - `stLineToRung: Record<number, { rungId: string; nodeId?: string }>`
- **互動行為**：
  - 在 LD 模式點擊或 hover 任一 Rung / 接點 → ST 預覽區自動捲動並反白對應行數。
  - 在 ST 模式將游標移至某行 → 若該行屬於某個轉換出的 Rung（或 ST→LD 可反編譯區塊），LD 視圖同步框選對應 Rung。
- **編輯權限清晰劃分**：
  - `LD 編輯模式`：LD 為唯一真實來源，ST 視窗顯示唯讀同步程式碼（附「複製並切換為 ST 自由編輯」按鈕，避免雙向覆蓋衝突）。
  - `ST 編輯模式`：ST 為唯一真實來源，LD 視窗顯示「子集反編譯即時預覽（唯讀）」，並誠實標出不可轉為階梯圖的高階語法區塊。

---

## 8. 未來演進介面（Phase 3 預留）

雖然目前採用純靜態網頁（無帳號管理），所有資料存取都透過介面隔離：

```ts
export interface StorageAdapter {
  loadProgress(exerciseId: string): Promise<StudentDraft | null>;
  saveDraft(exerciseId: string, draft: StudentDraft): Promise<void>;
  recordAttempt(exerciseId: string, result: TestSummary): Promise<void>;
  exportBundle(): Promise<SubmissionBundle>; // 匯出 JSON 交由 LMS 收作業
  // Phase 3 擴充：
  // submitForGrading?(exerciseId: string, draft: StudentDraft): Promise<GradeReport>;
}
```

如此在未來需要帳號登入、班級名單與隱藏測資伺服器重評時，只需新增 `RemoteApiAdapter` 與輕量 FastAPI 後端，核心前端零重構。
