# PLC Edu Lab（IEC 61131-3 ST + Ladder 教學培訓平台）

[![Core Engine](https://img.shields.io/badge/core-plc--st--auto-1f4fd1)](https://github.com/dofliu/PLC_ST_Auto)
[![Standard](https://img.shields.io/badge/standard-IEC%2061131--3-0b6b78)](#核心設計決策)
[![Deploy](https://img.shields.io/badge/deploy-GitHub%20Pages%20%2B%20Pyodide-16703d)](#系統架構總覽)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

專為**大學部自動化與控制相關課程**設計的純網頁 **PLC Structured Text (ST) ＋ Ladder Diagram (LD)** 互動練習平台。  
學生免安裝軟體、免架設後端，打開瀏覽器即可編輯階梯圖與 ST、觀看動態能流（Power-Flow）、單步除錯掃描週期、執行公開情境即時測試，並接受護欄式蘇格拉底 AI 助教引導。

> [!WARNING]
> **非安全等級（Non-Safety-Rated）教學模擬工具**：本平台僅供一般控制邏輯教學與練習使用。真實工業現場之急停與高風險安全保護，必須實作於通過認證的安全繼電器或安全 PLC（ISO 13849 / IEC 61508）。

---

## 目前狀態

**Phase 0 規劃完成（文件定案中）** — 已完成系統架構、LD JSON IR v1 規格、16 週大學部課程映射、純靜態網站適配的引導式 AI 助教設計與開發路線圖，準備進入 Pyodide POC 與 MVP 實作。

## 核心設計決策

| 項目 | 決策 | 說明 |
|---|---|---|
| 1. 目標受眾 | **大學部修課學生** | 強調掃描週期觀念、自保持/互鎖/狀態機、除錯與工程安全意識 |
| 2. 評測優先序 | **先做即時測試，帳號管理後續加入** | 第一階段免登入即可完成練習、即時情境驗證與匯出 JSON 練習紀錄 |
| 3. 語言風格 | **IEC 61131-3 標準為主** | 統一使用 `TON`/`TOF`/`TP`/`CTU`/`R_TRIG`/`F_TRIG` 與標準 LD 接點/方塊符號 |
| 4. 專案架構 | **獨立 Repo，複用 `PLC_ST_Auto` 核心** | 將 [`dofliu/PLC_ST_Auto`](https://github.com/dofliu/PLC_ST_Auto) 作為唯讀核心引擎引入，不複製分叉解譯器 |
| 5. 部署方式 | **純靜態網頁（GitHub Pages + Pyodide）** | 零伺服器維運成本，核心 `plc_st` 完全無第三方相依（約 345 KB 純標準庫），可直接在瀏覽器 Web Worker 執行 |
| 6. 教學輔助 | **三層護欄式引導 AI 助教** | 預設離線規則式蘇格拉底引導（免費免金鑰）＋ 選用學生 BYOK API Key ＋ 預留選用 Cloudflare Worker 班級代理 |

## 系統架構總覽

```mermaid
flowchart LR
    subgraph Browser["學生瀏覽器 (純靜態站點 / GitHub Pages)"]
        UI["LD + ST 雙軌編輯器 / 2D 虛擬機台 / 掃描步進"]
        LDCORE["LD JSON IR / LD↔ST 轉換 / 能流插樁"]
        WORKER["Web Worker: Pyodide + plc-st-auto 核心"]
        COACH["引導式助教 (規則式離線教練 / 選用 BYOK)"]
    end

    UI <--> LDCORE
    LDCORE -->|"插樁後 ST + 測資"| WORKER
    WORKER -->|"I/O + __pf_* 能流 + 測試報告"| UI
    UI -->|"失敗步驟 + lint 警告"| COACH
    COACH -.->|"選用 API (無伺服器金鑰)"| LLM["學生自備 API Key / 未來選用 Worker"]
```

## 開發文件索引

| 文件 | 內容說明 |
|---|---|
| [`docs/architecture.md`](docs/architecture.md) | 純靜態架構、Pyodide 整合實測分析（含 `plc_st` 標準庫相依稽核）、Web Worker 通訊協定、掃描步進狀態機與未來後端演進介面 |
| [`docs/ld_ir_schema.md`](docs/ld_ir_schema.md) | IEC 61131-3 Ladder JSON IR v1 完整規格、雙線圈檢查、LD → ST 編譯規則、`__pf_*` 能流插樁語意與 ST 子集反編譯邊界 |
| [`docs/curriculum_guide.md`](docs/curriculum_guide.md) | 大學部 16 週課程規劃（W0 暖身 3 題 + `BM-01`–`BM-30` 改編映射）、`exercise.json` 作業包格式、2D 虛擬機台元件與友善中文錯誤表 |
| [`docs/ai_tutor_design.md`](docs/ai_tutor_design.md) | 純網頁環境下的三層護欄式蘇格拉底 AI 助教設計、防暴雷 Prompt 範本、離線規則教練與考試模式開關 |
| [`docs/roadmap.md`](docs/roadmap.md) | Phase 0–4 里程碑、任務清單、驗收標準與 GitHub Actions 自動部署 GitHub Pages 流程 |

## 與 `PLC_ST_Auto` 的關係

[`PLC_ST_Auto`](https://github.com/dofliu/PLC_ST_Auto) 是面向工程師的 AI 輔助 ST 開發工具（規格訪談、LLM+RAG 產生、多廠牌匯出與 S7-1200 機架）。本專案聚焦於**學生練習與教學視覺化**，並直接複用其已驗證的純 Python 核心：

- `interpreter.py`（`VirtualPLC`，含 `MAX_LOOP` / `MAX_DEPTH` / 執行時間預算保護）
- `checker.py` & `safety_lint.py`（語法、型別與工控常見陷阱檢查）
- `scenario.py` & `coverage.py` & `feedback.py`（即時情境驗證、逐週期安全不變式、CASE 覆蓋率與設備回授）
- `benchmark_tasks/`（30 道現成工控實務題目）

## 授權

採用 [MIT License](LICENSE)（Copyright © 2026 JuiHung Liu）。
