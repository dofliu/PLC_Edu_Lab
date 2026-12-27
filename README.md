# PLC Edu Lab（IEC 61131-3 ST + Ladder 互動訓練與測試空間）

[![Core Engine](https://img.shields.io/badge/core-plc--st--auto-1f4fd1)](https://github.com/dofliu/PLC_ST_Auto)
[![Virtual Factory](https://img.shields.io/badge/assets-PLC__Virtual__Factory-0b6b78)](https://github.com/dofliu/PLC_Virtual_Factory)
[![Deploy](https://img.shields.io/badge/deploy-GitHub%20Pages%20%2B%20Pyodide-16703d)](#系統架構總覽)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

專為**大學部與工程學習者**打造的純網頁 **PLC Structured Text (ST) ＋ Ladder Diagram (LD)** 自由練習、即時編譯與測試訓練空間（不綁定學期週次）。  
免安裝軟體、免架設後端，打開瀏覽器即可：
- 在 **ST 與 Ladder 之間即時雙向轉換**（用 Ladder 開發可轉成 ST 繼續寫，用 ST 開發也能即時轉成 Ladder 檢視/編輯）
- 使用 **自由沙盒 / 導引式分步練習 / 挑戰測試**（涵蓋入門、基礎、進階與實戰題庫）
- 觀察**動態能流（Power-Flow）**、**掃描週期步進**與**即時編譯錯誤提示**
- 未來無縫銜接 **[`PLC_Virtual_Factory`](https://github.com/dofliu/PLC_Virtual_Factory)** 的現成工廠案例

> [!WARNING]
> **非安全等級（Non-Safety-Rated）教學模擬工具**：本平台僅供一般控制邏輯教學與練習使用。真實工業現場之急停與高風險安全保護，必須實作於通過認證的安全繼電器或安全 PLC（ISO 13849 / IEC 61508）。

---

## 目前狀態

**Phase 0 + Phase 1 MVP 已完成並通過端對端驗證（2026-12-27）** — 已實作純網頁 Pyodide 執行核心（`236.9 KB`）、統一雙向 `LD ⇄ ST` 編譯與反編譯引擎（含 `__pf_*` 能流插樁、雙線圈警告 `LD-W01`、`st_block` 保底）、33 題練習庫（3 題入門暖身 + 30 題 `PLC_ST_Auto` 實務題，含 `G0-01`–`G0-03` 與 `B-01` 分步導引）、2D 馬達/IO 互動面板、離線蘇格拉底引導助教與 BYOK 護欄介面，並附 GitHub Pages 自動部署工作流程。

- 單元測試：`python3 -m unittest discover -s tests -v`（7/7 通過，含全部 30 題 `ST → LD` 轉換與 `B-01` 往返模擬驗證）
- 題庫驗證：`python3 tools/build_exercises.py --verify`（33/33 參考解全數通過）
- 瀏覽器端對端測試：`python3 tests/smoke_e2e.py`（真實 Pyodide Web Worker + LD/ST 雙向轉換 + 互動馬達 + 分步檢核 + `B-01` 18 步全過 + 離線助教）

### 本機快速啟動
```bash
python3 tools/pack_core.py --plc-st-root ../PLC_ST_Auto
python3 tools/build_exercises.py --plc-st-root ../PLC_ST_Auto --verify
cd frontend && npm install && npm run dev
```

## 核心設計決策

| 項目 | 決策 | 說明 |
|---|---|---|
| 定位與節奏 | **自由訓練與測試空間** | 不綁定 16/18 週課程；採「入門 / 基礎 / 進階 / 實戰 / 工廠案例」分級自由練習 |
| 編譯引擎 | **直接引用 `PLC_ST_Auto`** | `lexer` → `parser`（純 `dict`/`tuple` AST）→ `checker` → `safety_lint` → `VirtualPLC`，純 stdlib（約 345 KB） |
| 雙向轉換 | **整合 `PLC_Virtual_Factory` 轉換器** | 統一既有 `ld_to_st.py` 與 `st_to_ladder.py` 為單一規範 **LD IR v1**（含 `st_block` 保底），支援真正即時 `LD ⇄ ST` |
| 練習模式 | **沙盒 ＋ 導引式分步 ＋ 挑戰測試** | 每一題可選擇自由挑戰，或跟著 Step 1 → Step N 即時檢核觀念 |
| 部署與評測 | **純靜態 GitHub Pages + Pyodide** | 免登入即時測試與匯出紀錄（帳號管理列為 Phase 3 選配） |
| 教學輔助 | **三層護欄式引導 AI 助教** | 預設離線規則式蘇格拉底引導（免費免金鑰）＋ 選用學生 BYOK ＋ 預留班級 Worker 代理 |
| 虛擬工廠連動 | **分階段導入現成案例** | 先輕量匯入 `wiring_map.json` + `program.st`；Phase 4 評估在純網頁跑 `DynamicCustomScene` + Three.js |

## 系統架構總覽

```mermaid
flowchart LR
    subgraph Browser["瀏覽器訓練空間 (純靜態 GitHub Pages)"]
        UI["LD + ST 雙軌編輯器 / 導引步驟 / 2D 機台"]
        WORKER["Web Worker: Pyodide + plc-st-auto 核心 + 統一 LD⇄ST 轉換層"]
        COACH["引導式助教 (離線規則 / 選用 BYOK)"]
    end

    UI <-->|"即時編譯 / AST / __pf_* 能流"| WORKER
    UI -->|"失敗步驟 + lint 警告"| COACH
    COACH -.->|"選用 API (無伺服器金鑰)"| LLM["學生自備 API Key"]
```

## 開發文件索引

| 文件 | 內容說明 |
|---|---|
| [`docs/architecture.md`](docs/architecture.md) | 雙 Repo 可複用資產盤點、純靜態 Pyodide 架構、即時雙向 `LD ⇄ ST` 資料流、Worker RPC 與 `PLC_Virtual_Factory` 整合路線 |
| [`docs/ld_ir_schema.md`](docs/ld_ir_schema.md) | 統一雙向 IEC 61131-3 Ladder JSON IR v1、雙線圈檢查、`__pf_*` 能流插樁、`st_block` 保底與 Round-Trip 規格 |
| [`docs/practice_library.md`](docs/practice_library.md) | 非週次綁定的分級練習庫（入門 / 基礎 / 進階 / 實戰 / 虛擬工廠 12 案例）、`guided_steps[]` 導引式格式與 2D 教具清單 |
| [`docs/ai_tutor_design.md`](docs/ai_tutor_design.md) | 純網頁三層護欄式蘇格拉底 AI 助教設計、防暴雷 Prompt 範本與離線規則教練 |
| [`docs/roadmap.md`](docs/roadmap.md) | Phase 0–4 里程碑、驗收標準與 GitHub Actions 自動部署規劃 |

## 關聯專案

- **[`dofliu/PLC_ST_Auto`](https://github.com/dofliu/PLC_ST_Auto)** — 提供純標準庫 IEC 61131-3 ST 編譯前端、`VirtualPLC` 執行引擎、情境測試與 30 道實務題庫（`BM-01`–`BM-30`）。
- **[`dofliu/PLC_Virtual_Factory`](https://github.com/dofliu/PLC_Virtual_Factory)** — 提供既有 `backend/virtual_factory/ladder/` 確定性雙向轉換器、React 階梯圖參考元件，以及 12 套已驗證 3D/2D 虛擬工廠案例（`custom_scenes/`）。

## 授權

採用 [MIT License](LICENSE)（Copyright © 2026 JuiHung Liu）。
