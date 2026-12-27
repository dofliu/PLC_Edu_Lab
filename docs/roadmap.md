# 開發路線圖與部署規劃（`docs/roadmap.md`）

## 1. 階段總覽

```mermaid
flowchart LR
    P0["Phase 0\n核心打包 + Pyodide POC\n統一雙向 LD⇄ST 轉換"] --> P1["Phase 1\n訓練空間 MVP\n沙盒 + 雙向即時轉換 + 導引8題"]
    P1 --> P2["Phase 2\n完整題庫(30題) + 2D機台\nBYOK AI助教 + 工廠輕量案例"]
    P2 --> P3["Phase 3\n帳號與班級管理\n(視需求選用後端)"]
    P3 --> P4["Phase 4\n純網頁 3D 虛擬工廠整合\nPLCopen LD 匯出"]
```

---

## 2. 各階段工作清單與驗收標準

### Phase 0：編譯引擎 POC 與轉換器整合（預估 1 週）
- [x] 建立獨立 Repo `dofliu/PLC_Edu_Lab` 與核心開發文件
- [x] 完成 `PLC_ST_Auto` 核心標準庫相依稽核（100% 純 stdlib、約 345 KB）與 AST / `__pf_*` 實測
- [x] 盤點 `PLC_Virtual_Factory` 既有 `ladder/ld_to_st.py`、`st_to_ladder.py` 與 12 套 `custom_scenes/`
- [ ] 建立 `tools/pack_core.py`：打包鎖定版 `plc_st` 核心（含 `lexer`/`parser`/`checker`/`safety_lint`/`interpreter`/`scenario`/`coverage`/`feedback`）成 `plc_st_core.zip`
- [ ] 建立統一版 `core/ld_ir` 雙向模組（整併 `PLC_Virtual_Factory` 的 `ld_to_st.py` + `st_to_ladder.py`，加上 `__pf_*` 能流插樁、雙線圈檢查與 `st_block` 保底）
- [ ] Vite + TypeScript + React 18 最小骨架跑通 Pyodide Web Worker（即時 `compile.st`、`compile.ld`、`BM-01` 測試）
- **驗收標準**：離線瀏覽器可即時編譯 ST/LD、顯示行號錯誤，且 `BM-01` 在 ST 與 LD 間來回轉換後模擬結果 100% 一致。

### Phase 1：訓練空間 MVP — 純網頁公開上線（預估 3–4 週）
- [ ] **自由沙盒模式**：開空白 LD / ST 隨時實驗，可隨時一鍵「LD → 轉成 ST 繼續開發」或「ST → 轉成 LD 繼續開發」
- [ ] `LadderEditor`（網格 + SVG 疊層、即時能流高亮、雙線圈警告、參考 `PLC_Virtual_Factory` 元件）
- [ ] `StEditor`（CodeMirror 6、ST 語法著色、即時紅波浪線、與 LD 雙向高亮連動）
- [ ] `ScanStepper`（連續執行、+1 掃描、逐 Rung 快照回放）
- [ ] 通用 `io_panel` + `motor_panel` + 簡易波形追蹤
- [ ] **導引式分步模式（Guided Mode）＋ 完整測試模式**框架，首批上線 **8 題**（`G0-01`–`G0-03`、`B-01`–`B-05`）
- [ ] 友善中文錯誤翻譯 + **Layer 1 離線規則式蘇格拉底引導**
- [ ] 設定 GitHub Actions 自動部署至 **GitHub Pages**（免費公開網址）
- **驗收標準**：學生免登入打開網址即可雙向轉換開發、完成 8 題分步導引並匯出練習 JSON。

### Phase 2：完整分級題庫、2D 機台、BYOK AI 與工廠輕量案例（預估 4–5 週）
- [ ] 補齊 LD `P`/`N` 邊緣接點、`compare` 比較方塊、數學/搬移 `box` 與 `st_block` 檢視/編輯卡片
- [ ] 補齊 2D 虛擬機台元件：`traffic_light`、`water_tank`、`stack_light`、`conveyor_box`、`cylinder_ab`
- [ ] 完成 `BM-01`–`BM-30` 全數分級題包（Tier 1 基礎 / Tier 2 進階 / Tier 3 實戰），整合 `CASE` 覆蓋率與 `feedback`
- [ ] 寫轉檔腳本，**輕量導入首批 `PLC_Virtual_Factory` 案例**（`automated_car_wash_gantry`、`heated_mixer_tank_1215c`、`rotary_index_drill_station`）的點位表、`program.st` 與關鍵情境作為高階練習
- [ ] 實作 **Layer 2 BYOK 蘇格拉底 AI 助教**（`localStorage` 存 Key、防暴雷輸出護欄、練習/測驗開關）
- [ ] Service Worker 離線快取與鍵盤無障礙優化
- **驗收標準**：30+ 題與導入之工廠案例參考解在 Pyodide 端 100% 通過；AI 助教通過防暴雷測試。

### Phase 3：帳號管理與成績追蹤（未來視需求選配）
- [ ] 新增選用 `server/`（FastAPI + SQLite/PostgreSQL）與 `RemoteApiAdapter`
- [ ] 帳號登入 / 邀請碼 / 隱藏測資伺服器隔離重評 / CSV 成績匯出
- [ ] 選用 Layer 3 Cloudflare Worker 班級 AI 代理

### Phase 4：純網頁 3D 虛擬工廠整合與 PLCopen LD 匯出
- [ ] 評估將 `PLC_Virtual_Factory` 的精簡 `DynamicCustomScene` runtime 打包進 Pyodide，並按需動態載入 `cell_3d_plugin.js`（Three.js），實現**純網頁改 LD/ST 驅動 3D 虛擬工廠 12 大案例**
- [ ] PLCopen TC6 XML v2.01 `<LD>` 匯出與 XSD 驗證
- [ ] 預留 SFC / FBD 教學檢視視圖

---

## 3. GitHub Pages 持續部署（CI/CD）規劃

在 `.github/workflows/deploy.yml` 建立純靜態發布管線：
1. **驗證**：TypeScript 型別與轉換器單元測試 + 驗證所有 `exercises/` 參考解在鎖定版 `plc_st` 下 100% 通過 + Playwright 冒煙測試。
2. **打包與部署**：打包鎖定版 `plc_st_core.zip` → `vite build` → 上傳 GitHub Pages（`https://dofliu.github.io/PLC_Edu_Lab/`）。
