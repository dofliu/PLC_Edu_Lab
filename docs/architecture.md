# 系統架構設計（`docs/architecture.md`）

## 1. 架構目標與設計原則

1. **自由練習與測試訓練空間（不綁定學期週次）**：定位為隨時可開啟的 **IEC 61131-3 沙盒＋分級練習平台**（入門 / 基礎 / 進階 / 實戰專題），不與 16/18 週課表綁死。
2. **純靜態部署（Zero-Ops Public Hosting）**：最終產物僅含 HTML/CSS/JS/WASM/JSON，直接透過 GitHub Pages 公開給學生使用，無須自架後端。
3. **直接複用既有編譯引擎與轉換器**：
   - 複用 **[`PLC_ST_Auto`](https://github.com/dofliu/PLC_ST_Auto)** 的純標準庫編譯前端與執行核心（`lexer` → `parser` → `checker` → `safety_lint` → `VirtualPLC` → `scenario`）。
   - 參考並統一整合 **[`PLC_Virtual_Factory`](https://github.com/dofliu/PLC_Virtual_Factory)** 已實作的確定性雙向轉換器（`backend/virtual_factory/ladder/ld_to_st.py`、`st_to_ladder.py`）與相關前端元件（`LadderBuilderTab.tsx`、`LiveLadderView.tsx`）。
4. **真正即時的雙向 `LD ⇄ ST` 體驗**：用 Ladder 開發可即時編譯並匯出乾淨 ST；用 ST 開發也能即時透過 `plc_st.parser.parse` AST 轉成 Ladder（複雜迴圈則以 `st_block` 內嵌方塊保留，不遺失語意）。
5. **執行不卡頓、可強制中止**：`VirtualPLC` 運行於獨立的 **Web Worker（Pyodide）** 中；觸發極端迴圈可直接 `worker.terminate()` 重啟。

---

## 2. 既有可複用資產總覽（雙 Repo 盤點）

### 2.1 `dofliu/PLC_ST_Auto`（核心編譯與執行引擎）

已於 2026-12-27 實測確認：**核心模組 100% 僅依賴 Python 標準函式庫（約 345 KB，gzip 約 70–90 KB），無任何 C 擴充/執行緒/網路呼叫**，可直接打包至 Pyodide 執行。

| 模組 | 實測介面與輸出 | 本平台用途 |
|---|---|---|
| `plc_st.lexer` | `tokenize(src)` | 即時詞法分析、語法錯誤定位 |
| `plc_st.parser` | `parse(src)` → 回傳**純 Python `dict` / `tuple` AST**（`{'name', 'decls', 'body', ...}`） | **即時 ST → LD 轉換的唯一語法樹來源** |
| `plc_st.checker` | `check(src, profile="iec")` → 回傳 `list[Issue(severity, line, msg)]` | **即時編譯報錯**（未宣告變數、型別錯誤、位址重疊等） |
| `plc_st.safety_lint` | 內建於 `check()`（條件分支內呼叫 `TON`/`R_TRIG`、`CASE` 永假分支等） | 工控安全與新手踩雷警告 |
| `plc_st.interpreter` | `VirtualPLC`（支援 `TON`/`TOF`/`TP`/`CTU`/`CTD`/`CTUD`/`R_TRIG`/`F_TRIG`/`RS`/`SR`、`RETAIN`、列舉/陣列/結構/FB，內建 `MAX_LOOP=100000`、`MAX_DEPTH=32`） | **LD 與 ST 單一執行語意來源** |
| `plc_st.scenario` / `coverage` / `feedback` | `run_scenario_full`、`CASE` 覆蓋率、設備回授規則 | 分步導引檢查、即時測試報告與故障注入 |
| `plc_st/benchmark_tasks/` | 30 道已驗證工控實務題（`BM-01`–`BM-30`） | 轉化為「基礎 / 進階 / 實戰」自由練習題庫 |

### 2.2 `dofliu/PLC_Virtual_Factory`（現有 LD 轉換與 3D 工廠案例）

經盤點該 Repo（同為 Vite + React 18 + TypeScript + Three.js 技術棧），已具備兩大可直接銜接的寶藏：

1. **現成的確定性雙向轉換器（`backend/virtual_factory/ladder/`）**：
   - `ld_to_st.py`（~12.5 KB）：LD JSON → IEC ST 編譯器（支援 NO/NC、AND/OR 分支、`TON`/`TOF`/`TP`/`CTU`、OUT/S/R 線圈）。
   - `st_to_ladder.py`（~12.8 KB）：直接呼叫 **`plc_st.parser.parse()`** 擷取 AST，已實作 `assign`、`fbcall`/`call`、`if`/`elsif`/`else`（自動補齊 `NOT` 保持優先順序）、`case` 比較分支轉成階梯圖！
   - 前端元件參考：`LadderBuilderTab.tsx`（可編輯建構器）、`LiveLadderView.tsx`（即時能流檢視）、`WaveformMonitor.tsx`、`WatchTable.tsx`。
   - **需整合補齊的落差**：`PLC_Virtual_Factory` 中 `ld_to_st.py` 吃的扁平結構 `{ contacts, or_branches }` 與 `st_to_ladder.py` 輸出的樹狀結構 `{ condition, ... }` 格式尚未完全統一；本平台會將兩者**收斂為單一規範 LD IR v1**（詳見 [`docs/ld_ir_schema.md`](ld_ir_schema.md)），並補上雙線圈偵測、`__pf_*` 能流精確插樁與 `st_block` 內嵌方塊！
2. **12 套已驗證的虛擬工廠場景（`custom_scenes/` + 內建產線）**：
   - 內建產線：`conveyor_sorting`、`tank_level_control`、`gantry_pick_place`
   - 已驗證 `custom_scenes/`：`asrs_stacker_crane_2x3`、`automated_car_wash_gantry`、`case_seal_label_reject_line`、`cip_cleaning_skid_station`、`dual_station_hydraulic_hot_press`、`gantry_pick_place`、`geothermal_flash_steam_plant`、`heated_mixer_tank_1215c`、`hot_press_forming_workstation`、`hydraulic_hot_forming_press`、`rotary_index_drill_station`、`water_dosing_clarifier_station`
   - 每個場景皆為獨立資料夾，含 `manifest.json`、`physics.py`、`program.st`、`rack.json`、`spec.json`、`wiring_map.json`、`cell_3d_plugin.js`（Three.js 3D 外掛）。

---

## 3. 技術堆疊選型

| 層級 | 選型 | 選用理由 |
|---|---|---|
| 前端建置 | **Vite + TypeScript + React 18** | 與 `PLC_Virtual_Factory` 一致，方便共用/移植 LD 元件與未來的 Three.js 工廠外掛；打包後仍是純靜態網站 |
| ST 編輯器 | **CodeMirror 6** | 輕量、支援 ST 語法著色、即時紅波浪線（直接映射 `plc_st.checker` 行號）與 Rung 雙向同步高亮 |
| LD 編輯器 | **結構化 DOM Grid + SVG 導線疊層** | 清晰、支援鍵盤操作、無障礙、高 DPI 不失真，且易於即時高亮能流 |
| 編譯與模擬引擎 | **Pyodide Web Worker + `plc_st` 核心 + `ld_ir` 雙向引擎** | 零改寫直接引用 `PLC_ST_Auto` 編譯前端與解譯器，即時編譯報錯、免架後端 |
| 3D 擴充渲染（Phase 4） | **Three.js（動態載入 `cell_3d_plugin.js`）** | 預留直接掛載 `PLC_Virtual_Factory` 的 12 個現成 3D 工廠案例 |
| 持久化 | **`localStorage` / `IndexedDB` + JSON 匯出/匯入** | 免登入保存草稿與分步練習進度；支援匯出 `.plcedu.json` 或純 `.st` / `.ld.json` |

---

## 4. 系統資料流與雙向即時轉換架構

```mermaid
flowchart TD
    subgraph UI["瀏覽器教學與訓練空間 (GitHub Pages)"]
        MODE["模式切換: 自由沙盒 / 導引式練習 / 挑戰測試"]
        LDED["Ladder 編輯器 (可編輯 + 動態能流)"]
        STED["ST 編輯器 (CodeMirror 6 + 即時錯誤波浪線)"]
        GUIDE["分步導引面板 (Step 1..N 即時檢核)"]
        VIEW["視覺化: 掃描步進 / 波形 / 2D 機台 / (Phase 4) 3D 工廠"]
        COACH["引導式 AI 助教 (離線規則 / 選用 BYOK)"]
    end

    subgraph WORKER["Web Worker (Pyodide Runtime)"]
        ST_COMP["PLC_ST_Auto: lexer + parser (AST) + checker + safety_lint"]
        CONV["統一雙向轉換層 (整合自 PLC_Virtual_Factory): ld_to_st ⇄ st_to_ld"]
        VPLC["VirtualPLC + __pf_* 能流探針 + scenario / feedback"]
    end

    LDED -->|"編輯 LD IR (防抖 150ms)"| CONV
    CONV -->|"乾淨可讀 ST + Source Map"| STED
    CONV -->|"插樁 ST (__pf_*)"| ST_COMP

    STED -->|"編輯 ST (防抖 250ms)"| ST_COMP
    ST_COMP -->|"AST dict/tuple + Issues[]"| CONV
    CONV -->|"即時轉出的 LD IR (含 st_block 保底)"| LDED

    ST_COMP -->|"無 error 即可載入"| VPLC
    VPLC -->|"I/O + 能流 + 掃描快照 + 測試結果"| VIEW
    VPLC --> GUIDE
    GUIDE --> COACH
```

### 即時編譯與雙向轉換的互動原則

1. **使用者在 Ladder 模式編輯（LD → ST 即時同步）**：
   - 每次修改 LD 元件，防抖 ~150 ms 送給編譯器：即時更新 ST 檢視（顯示乾淨可讀 IEC ST），並立即呼叫 `plc_st.checker.check()` + 雙線圈檢查顯示警告。
   - 提供「**轉成 ST 繼續開發**」按鈕：一鍵將當前 LD 編譯結果鎖定為 ST 編輯器的原始碼（保留完整註解與點位宣告），適合「先用 Ladder 拉架構，最後轉 ST 細修/匯出」。
2. **使用者在 ST 模式編輯（ST → LD 即時同步）**：
   - 每次修改 ST，防抖 ~250 ms 呼叫 `plc_st.parser.parse()` + `plc_st.checker.check()`：即時在編輯器標記行內錯誤波浪線。
   - 只要語法可解析，立刻呼叫統一版 `st_to_ld` 更新右側/下方 Ladder 視圖！
   - 若遇到適合純 LD 編輯的結構（布林、自保持、`IF`/`ELSIF`、`TON`/`CTU`/`R_TRIG`、比較），轉成**原生可編輯 LD Rung**；若遇到 `FOR`/`WHILE`/複雜陣列運算，則包裹為 **`st_block` 內嵌方塊**，因此提供「**轉成 Ladder 繼續開發**」時也不會丟失邏輯。
3. **兩邊皆失敗時不閃爍**：ST 打字途中出現暫時語法錯誤（例如少了分號），右側 Ladder 保留「上一次成功轉換的畫面」並壓上柔和的「語法未完成，顯示上一版」標籤，不會整片空白。

---

## 5. Web Worker 通訊協定（JSON RPC）

| `type` | 參數 | 回應 |
|---|---|---|
| `init` | `{ runtimeUrl }` | `{ ready, plcStVersion, pythonVersion }` |
| `compile.st` | `{ source, profile: "iec", wantLd: true }` | `{ ok, issues, astSummary, ldIr, stLineToRung, lossless }` |
| `compile.ld` | `{ ldIr, profile: "iec" }` | `{ ok, displaySt, instrumentedSt, pfIds, diagnostics, issues, rungToStLines }` |
| `sim.load` | `{ source, scanMs, pfIds }` | `{ ok, vars, inputs, outputs, initialPf }` |
| `sim.step` | `{ cycles, setInputs, feedbackRules }` | `{ cycle, timeMs, vars, pf, inputImage, outputImage, rungSnapshots }` |
| `sim.reset` | `{ restart: "cold" \| "warm" }` | `{ cycle: 0, timeMs: 0, vars, pf }` |
| `test.run` | `{ source, scenario, fast, budgetS }` | `{ passed, steps, invariants, coverage, feedbackStats }` |
| `guide.check` | `{ source, ldIr, stepCheck }` | `{ passed, feedbackZh, matchedSignals }` |

> **安全護欄**：`interpreter.py` 內建 `MAX_LOOP=100000`、`MAX_DEPTH=32` 與 `budget_s`；Worker 外層加上 `timeoutMs=5000` 強制 `terminate()` + 自動重建保護。

---

## 6. 虛擬工廠（`PLC_Virtual_Factory`）整合路線

因為 `PLC_Virtual_Factory` 採用解耦的場景包結構（`manifest.json`、`physics.py`、`program.st`、`rack.json`、`wiring_map.json`、`cell_3d_plugin.js`），可分兩階段低成本導入：

1. **階段一（輕量實戰案例導入，Phase 2）**：
   - 挑選代表性案例（如 `automated_car_wash_gantry` 洗車龍門、`heated_mixer_tank_1215c` 加熱攪拌槽、`rotary_index_drill_station` 旋轉分度鑽孔站），透過轉檔腳本抽取其 `wiring_map.json` 點位表、`program.st` 參考解與關鍵安全需求，轉成 `PLC_Edu_Lab` 的高階練習題包（搭配 2D 視圖與 `feedback.py` 延遲回授）。
2. **階段二（純網頁 3D 數位孿生整合，Phase 4）**：
   - 檢查 `custom_scenes/*/physics.py` 相依（如 `automated_car_wash_gantry/physics.py` 僅使用 `math`、`typing` 與純 Python 的 `DynamicCustomScene`！），把精簡版 `DynamicCustomScene` runtime 一併打包進 Pyodide Worker。
   - 前端按需動態載入 Three.js 與對應的 `cell_3d_plugin.js`，實現**免後端、純網頁直接寫 LD/ST 驅動 3D 虛擬工廠**的極致訓練體驗！

---

## 7. 未來演進介面（帳號管理預留）

所有草稿、分步通關紀錄與練習匯出皆透過 `StorageAdapter` 抽象介面存取；目前預設實作 `LocalStorageAdapter`，未來需要帳號管理與隱藏測資自動批改時，新增 `RemoteApiAdapter` 與輕量後端即可，無須重構核心工作區。
