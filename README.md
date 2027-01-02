# PLC Edu Lab（IEC 61131-3 ST + Ladder 互動訓練與測試空間）

[![Core Engine](https://img.shields.io/badge/core-plc--st--auto-1f4fd1)](https://github.com/dofliu/PLC_ST_Auto)
[![Virtual Factory](https://img.shields.io/badge/assets-PLC__Virtual__Factory-0b6b78)](https://github.com/dofliu/PLC_Virtual_Factory)
[![Deploy](https://img.shields.io/badge/deploy-GitHub%20Pages%20%2B%20Pyodide-16703d)](#系統架構總覽)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

> **English:** PLC Edu Lab is a browser-only practice space for IEC 61131-3 Structured Text and ladder diagrams: 75 graded exercises, live ST ⇄ LD conversion, and 2.5D machines driven by the program you write. The app is available in Traditional Chinese and English: it follows your browser language, and you can switch with the **English / 中文** button on the home page (or the ⋯ menu). Try it at <https://dofliu.github.io/PLC_Edu_Lab/?lang=en>.

專為**大學部與工程學習者**打造的純網頁 **PLC Structured Text (ST) ＋ Ladder Diagram (LD)** 自由練習、即時編譯與測試訓練空間（不綁定學期週次）。  
免安裝軟體、免架設後端，打開瀏覽器即可：
- 在 **ST 與 Ladder 之間即時雙向轉換**（用 Ladder 開發可轉成 ST 繼續寫，用 ST 開發也能即時轉成 Ladder 檢視/編輯）
- 使用 **自由沙盒 / 導引式分步練習 / 挑戰測試**（涵蓋入門、基礎、進階與實戰題庫）
- 觀察**動態能流（Power-Flow）**、**掃描週期步進**與**即時編譯錯誤提示**
- 未來無縫銜接 **[`PLC_Virtual_Factory`](https://github.com/dofliu/PLC_Virtual_Factory)** 的現成工廠案例

> [!WARNING]
> **非安全等級（Non-Safety-Rated）教學模擬工具**：本平台僅供一般控制邏輯教學與練習使用。真實工業現場之急停與高風險安全保護，必須實作於通過認證的安全繼電器或安全 PLC（ISO 13849 / IEC 61508）。

---

## 目前狀態（v1.0.0 商業教學版）

線上立即體驗：**<https://dofliu.github.io/PLC_Edu_Lab/>**（純靜態 GitHub Pages + PWA，支援手機「加入主畫面」與離線快取）

- **75 道分級實作題庫**：涵蓋元件練習（`E-01`–`E-12`：常開、常閉、串聯、並聯、SET／RESET、正緣、TON、TOF、TP、CTU、CTD、比較，一題只練一個元件）、入門暖身（`G0-01`–`G0-07`）、基礎核心（`B-01`–`B-07`）、除錯練習（`D-01`–`D-05`：附一份有錯的程式和報修單，看機台的反應把錯找出來）、類比訊號（`A-01`–`A-03`：4–20 mA 換算、訊號線斷線、警報回差）、生活應用與台灣工配（`L-01`–`L-16`：感應走廊燈、自動販賣機、產線檢料剔除、鐵路平交道、雙抽水機交替運轉、自動洗手烘手機、大樓火警排煙灑水、停車場車位計數、搶答器、鐵捲門、三段輸送帶、行人穿越號誌、洗衣機行程、跑馬燈、密碼鎖、雙手啟動沖床）及 25 道工業實務題（`BM-04`–`BM-30`），共 **138 個分步引導步驟（Guided Steps）**，16 道實戰挑戰題也都有 3–4 步，每一步寫完就能驗證，參考解 100% 通過自動驗證。
- **75 題都有過關動畫**：測試通過後，機台從零件組裝起來，再由**學生自己寫的 PLC 程式**從頭跑一輪。每題有一份操作劇本（何時按哪個按鈕、何時製造故障）與逐步旁白，下方的時序圖即時記錄全部輸入與輸出；演完釘上一塊銘牌，寫著程式大小、測試結果與過關日期。可以暫停、2 倍速、重播；老師開放時，也能先看參考解示範。
- **題庫首頁與工作台**：75 題畫成一條條練習階梯，通過就通電；工作台把階梯圖／ST、2.5D 機台、操作盒與訊號波形放在同一個畫面，手機上機台與按鈕也不會被捲走；操作盒只占一排，按「機台」可以把機台收成一行，把畫面讓給程式。
- **圖示快捷元件**：階梯圖上方一排圖示，點一下就把接點、並聯、線圈、計時器、計數器、比較或新迴路加進目前這條迴路；用 ST 作答時換成 `IF`、`CASE`、`:=`、`AND`、`TON` 這些按鈕，計時器與計數器會連宣告一起加好。步驟說明直接畫出要按的那一顆，不用對文字找按鈕。
- **機台、輸出燈號、階梯圖三層同步**：每個輸出有固定的代表色。機台上的標籤、機台正下方的輸出燈號、階梯圖裡正在驅動它的那條迴路（外框與線圈名稱）用同一個顏色，一眼看出「哪條迴路讓哪個東西動」；點燈號會跳到那條迴路。計時器與計數器的方塊多一條進度條。過關動畫裡也看得到自己的階梯圖跟著機台亮，動作中的迴路會自動捲進畫面。
- **75 題都有由學生程式驅動的 2.5D 工作台機台**：從燈箱、星三角啟動、停車場到 CIP 清洗與分度台，每題都有自己的機台；元件練習用實習台，會說出「還沒滿 3 秒，燈就亮了」「按著不放，數字卻一直加」這類話。除了馬達（`B-01`）以外都是閉迴路：每次掃描都由機台送出感測器、再依程式輸出前進一格，並用文字指出「安全門開著，主軸卻還在轉」這類錯誤；感測器也可以改成手動操作。跨日的 `BM-29` 會自動快轉時間。
- **自由沙盒有自己的 2.5D 實習台**：前排是輸入點位的按鈕與旋鈕，中間是 PLC，後排依輸出點位的名稱或說明擺上馬達、泵浦、風扇、閥、輸送帶、燈、警報等十四種設備，計時器與計數器有看板顯示目前值與設定值。新增或改名點位，實習台就跟著重新擺；點位太多時自動排成兩排，放不下的收進燈號板。
- **中英文雙語**：介面、75 題的題目與步驟、機台狀態、過關動畫旁白、助教提示、編譯錯誤說明都有英文。沒選過語言的人跟著瀏覽器的語言；首頁的「English／中文」按鈕或「⋯」選單可以切換，選過就會記得。老師的課堂連結會帶著老師用的語言。
- **引導助教會先試跑學生的程式**：找出第一個做錯的地方，列出輸出「應該是／現在是」，再一次給一個提示（看哪裡 → 想觀念 → 怎麼改），並帶學生跳到那條迴路或那一行，不會給完整解答。免金鑰、不連外部服務；想用自然語言提問的人可以填自己的 Gemini 或 OpenAI 金鑰。
- **錯誤用中文說清楚**：漏分號、`=` 寫成 `:=`、全形符號、`ELSE IF`、時間沒寫 `T#` 等 30 種常見錯誤，都會說明錯在哪、怎麼改。
- **能動手的使用說明**：六條可以按的小迴路（常開、常閉、串聯、並聯、自保持、延時），按下去就看到電怎麼走。
- **完整雙向編輯器與工控手感**：即時 `LD ⇄ ST` 轉換、動態能流高亮、40 步 Undo/Redo、Rung 上下排序與複製、一鍵插入常用 IEC 範本（自保持 / TON / CTU）、點方塊上的名稱就能在 TON／TOF／TP 或 CTU／CTD 之間切換、比較接點可以直接改數字與比較方式、全域快捷鍵（`Ctrl+Enter` / `Ctrl+Z` / `Ctrl+Y` / `Ctrl+S` / `Esc`）、深淺色主題、使用說明、全域錯誤邊界與 `.st` / `.plcedu.json` 匯入匯出。
- **教師課堂管理與成績冊（零後端）**：獨立的教師管理頁（`#/teacher`：關卡開放｜班級名單｜學生紀錄｜本機資訊，手機也能操作），支援多組本機課堂範本、`?cfg=` 課堂開放連結（自動帶入課程名稱、作業說明與截止日橫幅）、班級 CSV 名單匯入、多檔拖放批改學生歷程、自動標註未繳名單與 Excel UTF-8 BOM 成績總表匯出（含防公式注入）。
- **極速載入與自動化測試閘門**：Vite Code Splitting、Python 單元測試（37/37）、Vitest 前端測試（768/768，含 75 座機台與參考解的閉迴路測試、75 份過關動畫劇本中英文各演一遍、126 個「寫錯會被指出來」的案例、沙盒實習台、雙語字典與英文題庫的完整性）、Playwright 桌面＋手機 `360px` 深淺色、中英文端對端迴歸測試與 GitHub Actions 自動部署。

### 本機快速啟動與測試
```bash
python3 tools/pack_core.py --plc-st-root ../PLC_ST_Auto
python3 tools/build_exercises.py --plc-st-root ../PLC_ST_Auto --verify
python3 -m unittest discover -s tests -p "test_*.py" -v
npm --prefix frontend install
npm --prefix frontend test && npm --prefix frontend run typecheck && npm --prefix frontend run build
npm --prefix frontend run dev
```
`npm test` 會用打包好的 PLC 執行環境實際跑參考解，所以要先執行第一行的 `pack_core.py`，並且系統要有 `python3`。

### 中英文雙語怎麼維護
原始碼裡只寫中文，英文另外放，用中文原文當鍵；漏翻或改了中文沒有跟著改英文，測試會失敗並列出是哪幾句。

| 內容 | 中文寫在 | 英文放在 | 誰把關 |
|---|---|---|---|
| 介面、機台、旁白、助教 | `frontend/src/**` 的 `tr('中文 {0}', 值)` | `frontend/src/i18n/en.json` | `npm test`（`i18n.test.js`）；`node frontend/scripts/i18n-keys.mjs` 會列出還沒翻的句子 |
| 編譯錯誤、階梯圖檢查 | `py_runtime/plc_edu/*.py` 的 `tr("中文 {0}", 值)` | `py_runtime/plc_edu/messages_en.py` | `tests/test_i18n.py` |
| 題庫（題目、步驟、點位說明、測試情境） | 引擎的 benchmark 與 `tools/exercises_extra.py` | `tools/i18n/exercises_en.json` | `build_exercises.py --verify`（另外產生 `exercises/en/`，程式碼只換註解） |

語言在頁面載入時決定，切換語言會重新載入頁面，所以模組最上層的文字也能直接用 `tr()`。過關劇本的 `until` 不翻譯：它用機台狀態的中文原文比對，兩種語言走同一條路（`rigs.en.test.js` 會用英文把每一份劇本再演一遍）。操作盒與實習台靠點位說明決定畫按鈕、開關還是馬達，所以 `utils/ioStation.ts` 與 `utils/ioDevice.ts` 同時認得中英文關鍵字，測試會逐題比對兩種語言畫出來的東西一樣。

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
