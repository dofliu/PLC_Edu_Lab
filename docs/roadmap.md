# 開發路線圖與部署規劃（`docs/roadmap.md`）

## 1. 階段總覽

```mermaid
flowchart LR
    P0["Phase 0\nPyodide POC\n& 規格定案"] --> P1["Phase 1\n教學 MVP\n純靜態上線 (8題)"]
    P1 --> P2["Phase 2\n雙向對照 + 2D機台\n+ 引導式 AI (30題)"]
    P2 --> P3["Phase 3\n帳號與班級管理\n(選用輕量後端)"]
    P3 --> P4["Phase 4\nPLCopen LD 匯出\n& 進階視覺化"]
```

---

## 2. 各階段工作清單與驗收標準

### Phase 0：技術驗證 POC（預估 1 週）
- [x] 建立獨立 Repo `dofliu/PLC_Edu_Lab` 與核心開發文件
- [x] 完成 `plc_st` 核心標準庫相依稽核（確認 100% 純 stdlib、約 345 KB）
- [ ] 建立 `tools/pack_core.py`：由指定版本 `dofliu/PLC_ST_Auto` 打包 `plc_st_core.zip`
- [ ] 實作最小 Vite + TypeScript + React 骨架，驗證 Pyodide Web Worker 成功載入 `plc_st_core.zip` 並跑通 `BM-01` 的 `VirtualPLC` 與 `run_scenario_full`
- [ ] 測量首次冷啟動時間、二次快取啟動時間與 1000 次掃描耗時
- **驗收標準**：離線瀏覽器可透過 Web Worker 執行 `BM-01` 並回傳完整 JSON 測試結果；觸發無限迴圈可於 5 秒內強制終止並重建 Worker。

### Phase 1：教學 MVP — 純網頁上線（預估 3–4 週）
- [ ] 實作 `ldValidator`（Schema 驗證、型別檢查、雙線圈 `LD-W01` 偵測）
- [ ] 實作 `ldToSt`（`NO`/`NC`/`NORMAL`/`NEG`/`SET`/`RESET`/`TON`/`TOF`/`TP`/`CTU`/`RS`/`SR`、Source Map、`__pf_*` 能流插樁）
- [ ] 實作網格型 `LadderEditor`（新增/刪除/串並聯、變數下拉、即時綠色/加粗能流高亮）
- [ ] 實作 `StEditor`（CodeMirror 6 + ST 語法著色 + 錯誤行標記 + 與 LD 同步反白）
- [ ] 實作 `ScanStepper`（連續執行、+1 掃描、逐 Rung 映像區快照回放）
- [ ] 實作通用 `io_panel`（瞬動按鈕 NO/NC、切換開關、LED）與 `motor_panel`
- [ ] 實作 `TestPanel`（即時公開情境測試、安全不變式違反標記、`.plcedu.json` 匯出/匯入）
- [ ] 實作 `errorHintsZh` 與 **Layer 1 離線規則式蘇格拉底教練**
- [ ] 改編首批 **8 題**（`W0-01`–`W0-03`、`BM-01`、`02`、`03`、`07`、`10`）
- [ ] 設定 GitHub Actions 自動建置並發布至 **GitHub Pages**
- **驗收標準**：公開網址打開即用（無須登入、無須架設伺服器），所有 8 題的參考解與故意錯誤解皆通過自動化測試，學生可完成練習並匯出 JSON 紀錄。

### Phase 2：完整 16 週課程、雙向對照與 BYOK AI 助教（預估 4–6 週）
- [ ] LD 新增 `P`/`N` 邊緣接點、比較方塊（`EQ`/`NE`/`GT`/`GE`/`LT`/`LE`）、數學/搬移方塊（`MOVE`/`ADD`/`SUB`/`MUL`/`DIV`/`LIMIT`）
- [ ] 實作 **ST 子集 → LD 視覺反編譯器**（含無法轉換區塊的說明卡）
- [ ] 補齊 2D 虛擬機台元件：`traffic_light`、`water_tank`、`stack_light`、`conveyor_box`、`cylinder_ab`
- [ ] 擴充題庫涵蓋 `BM-01`–`BM-30` 全部 30 題，並完成 `CASE` 覆蓋率與 `feedback` 設備回授整合
- [ ] 實作 **Layer 2 BYOK 蘇格拉底 AI 助教**（`localStorage` 存 Key、防暴雷輸出護欄、考試模式開關）
- [ ] 實作 Service Worker 離線快取與鍵盤無障礙操作檢查
- **驗收標準**：全學期 16 週課程可完全靠此靜態站點授課；30 題參考解於瀏覽器 Pyodide 端 100% 通過；AI 助教通過防洩漏測試集。

### Phase 3：帳號管理與班級自動批改後端（未來視需求啟動）
- [ ] 新增選用 `server/`（FastAPI + SQLite/PostgreSQL）與前端 `RemoteApiAdapter`
- [ ] 課程邀請碼 / OAuth 登入與學生班級管理
- [ ] **公開測資 + 隱藏測資分離**，提交時於隔離子行程重評
- [ ] 教師儀表板與成績 CSV 匯出（相容 Moodle / TronClass / NTU COOL）
- [ ] 選用 Layer 3 Cloudflare Worker 班級 AI 代理
- [ ] 選用整合 `PLC_ST_Auto` 的 S7-1200 機架正面燈號視圖

### Phase 4：進階標準與分析工具
- [ ] PLCopen TC6 XML v2.01 `<LD>` 匯入/匯出（對接 `tc6_xml_v201.xsd` 驗證）
- [ ] 作答步驟歷程重播（協助教師了解學生解題卡關點）
- [ ] 預留 SFC / FBD 教學檢視介面

---

## 3. GitHub Pages 持續部署（CI/CD）規劃

在 `.github/workflows/deploy.yml` 建立純靜態部署管線：

1. **測試與驗證 Job**：
   - `npm run typecheck` 與 `npm test`（`ldValidator`、`ldToSt`、`stToLd` 單元測試）
   - Python 驗證所有 `exercises/` 參考解在鎖定版 `plc_st` 下 100% 通過
   - Playwright E2E 冒煙測試（確認 Pyodide 載入、編輯 LD、`BM-01` 能流高亮與測試 PASS）
2. **打包與發布 Job**：
   - 拉取鎖定版本 SHA 的 `dofliu/PLC_ST_Auto`，打包純標準庫核心 `plc_st_core.zip`
   - `npm run build` 產生 `frontend/dist/`
   - 上傳至 GitHub Pages（`actions/deploy-pages`）

> 由於是公開 Repo，GitHub Pages 可免費提供 HTTPS 公開網址（`https://dofliu.github.io/PLC_Edu_Lab/`），並支援學期期間鎖定 core 版本，避免影響學生考試或作業結果。
