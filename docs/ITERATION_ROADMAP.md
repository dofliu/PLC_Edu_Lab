# PLC Edu Lab 持續推進路線圖與迭代紀錄（`docs/ITERATION_ROADMAP.md`）

本文件為每日 4 次定期自動推進任務（`02:00 / 08:00 / 14:00 / 20:00 Asia/Taipei`）的唯一進度來源。每次執行請挑選 **1～2 項最明確且高價值的未完成項目**，完成開發、測試、截圖視覺檢查、部署驗證後，勾選並紀錄於下方 `Iteration Log`。

> **架構說明（純靜態優先）**：目前部署於 GitHub Pages（`https://dofliu.github.io/PLC_Edu_Lab/`），無後端伺服器。因此在尚未接入雲端資料庫（例如 Firebase / Google Cloud / 自架 FastAPI）前，學生紀錄與教師班級管理採 **Local-First（本機 `localStorage` + 檔案匯出／批次匯入 + `?cfg=` 網址設定）**，並先抽象出 `storageAdapter` 介面，方便未來無痛切換雲端帳戶與跨裝置同步。

---

## 硬性約束（每次迭代必守）
1. **禁止修改唯讀核心**：`/home/antigravity/dofliu/PLC_ST_Auto` 保持原狀。
2. **保留工控安全警語**：ISO 13849 / IEC 61508 非安全等級教學模擬警語須維持可見。
3. **禁止硬編碼金鑰**：前端靜態包不得包含任何 API key / token。
4. **手機優先相容**：每次改動 UI 須維持 `360×640`、`360×740`、`390×844` 無溢出（工作台的頂列 `ws-top`、機台 `ws-stage`、分頁列 `ws-bar`、操作盒 `ws-dock`、警語列 `ws-safety` 都要完整顯示；`.ws` 的 `position: fixed; inset: 0;` 不可遺失）。
5. **完整驗證才部署**：`npm --prefix frontend run typecheck && npm --prefix frontend run build` → `python3 tests/smoke_e2e.py`（若動到題庫則加跑 `python3 tools/build_exercises.py --verify`）→ 新功能 Playwright + 截圖視覺檢查 → `git push` → `gh run watch` 確認綠燈。
6. **單檔避免平行修改**：同一檔案不做多次平行編輯。

---

## 已完成里程碑（Baseline `7246f78`）
- [x] IEC 61131-3 ST ⇄ LD 雙向即時轉換與 Pyodide 純瀏覽器模擬引擎
- [x] 41 題分級題庫（含 `G0-01~06`、`B-01~06`、`L-01~04`、`BM-01~25`）與參考解 100% 驗證
- [x] 14 套 2.5D SVG 實景 + 8 套閉迴路 2.5D 過關獎勵舞台（`BM-04/05/06/13/16/17/18`、`B-05`）
- [x] 手機版單欄配置、返回實景按鈕、ST 快捷符號列、桌面版實景嵌入
- [x] `TeacherAdminDrawer`（分區／逐題開放、測驗鎖定、本機 PIN、`?cfg=` 分享連結、設定檔匯入匯出）
- [x] 程式匯入／匯出（`.st`、`.plcedu.json`、複製 ST）
- [x] 描述文字 `**粗體**` 渲染、桌面版 `ST 內嵌方塊` 防裁切

---

## 持續推進待辦清單（依優先序挑選）

### Track A — 學生練習、自動存檔與紀錄保存
- [x] **A1. 學生個人檔案與自動存檔草稿**：在頂欄或側欄新增輕量「學生身分卡」（學號／姓名／班級，存 `plcedu.profile.v1`），並為每題自動保存最新 `LD/ST` 草稿（`plcedu.drafts.v1`）與提供「還原預設範本」按鈕。（PR #1 `77410a1` 已合併部署）
- [x] **A2. 練習歷程與過關儀表板**：記錄每次「執行即時測試」時間、通過狀態、模式（LD/ST）、覆蓋率（`plcedu.history.v1`）；在 `ExerciseDrawer` 顯示完成進度條、`全部 / 未完成 / 已通過` 篩選與各題最佳紀錄徽章。（PR #2 `cade9ac` / Actions `52472501769` 已驗證通過並部署）
- [x] **A3. 學習歷程彙整匯出（Portfolio）**：一鍵匯出 `.plcedu-portfolio.json`（含學號姓名、所有過關題目、時間與最新程式）、個人 `.csv` 成績單（UTF-8 BOM）與可列印 HTML 學習摘要檢視。（`portfolio.ts` + `ExerciseDrawer` 匯出列）
- [x] **A4. 離線快取與安裝體驗（PWA）**：加入 `manifest.webmanifest`、圖示（`icon.svg`）與 Service Worker（`sw.js` 快取靜態資源與題庫 JSON），方便學生用手機「加入主畫面」當 App 開啟練習。

### Track B — 教師帳戶・學生紀錄・班級與關卡管理
- [x] **B1. 儲存層抽象 `storageAdapter.ts`**：抽離 `LocalStorageAdapter` 統一讀寫 `profile` / `drafts` / `history` / `unlocked` / `adminConfig` / `roster` / `teacherSubmissions`，預留 `RemoteStorageSyncAdapter` 介面（供未來選配 Firebase / 後端 API）。（PR #2 `cade9ac` / Actions `52472501769` 已驗證通過並部署）
- [x] **B2. `TeacherAdminDrawer` 分頁化＋學生繳交批次匯入**：將管理抽屜升級為「關卡開放｜班級名單｜學生紀錄｜帳戶與資訊」4 分頁，支援教師一次多選或拖放學生 `.plcedu.json` / `.plcedu-portfolio.json` 檔案，自動彙整成「學生 × 關卡」矩陣表格、查看個別學生程式碼與通過時間，並支援匯出矩陣 CSV（UTF-8 BOM）。
- [x] **B3. 本機班級名單與帳戶管理 + CSV 成績冊**：新增教師端班級名單（學號、姓名、組別、備註）匯入 CSV／手動增刪／範例 CSV 下載，自動比對「已繳交／未繳交／名單外」並一鍵匯出 Excel 可開的 UTF-8 BOM `.csv` 成績總表（含防公式注入跳脫）。
- [x] **B4. 課堂標籤與截止日期提醒**：在 `?cfg=` 網址設定擴充選填「課程／班級名稱（`cn`）」、「作業提示（`an`）」與「截止日期（`dd`）」（獨立於 `teacherConfig.ts` 且絕不外洩本機 PIN），學生開啟連結後頂部與題庫自動顯示課堂作業橫幅與剩餘天數徽章。
- [x] **B5. 教師本機多組「課堂範本」管理**：允許教師在本機儲存／套用／刪除多份具名開放設定檔（`plcedu.teacherPresets.v1`，例：第 1 週暖身、期中測驗、專題開放），並提供內建快速預設一鍵切換。

### Track C — 2.5D 閉迴路舞台與動畫質感升級
- [x] **C1. `B-01` 馬達啟停過載跳脫閉迴路 2.5D 獎勵舞台**：可按壓 3D 蘑菇頭按鈕、看到 K1/K2 接觸器吸合動畫、過載熱繼電器紅燈跳脫與復歸。
- [x] **C2. `L-02` 自動販賣機互動動畫舞台**：閉迴路物理（投 10/50 元硬幣掉落、LCD 金額跳動、飲料罐滑出取貨口、退幣動畫）。
- [x] **C3. `L-04` 鐵路平交道閉迴路動態舞台**：列車真實從遠方駛近→觸發警鈴與交替閃燈→延遲 2 秒放桿→列車通過後自動升桿。
- [x] **C4. `L-03` 產線檢料剔除閉迴路動態舞台**：不同高度／重量箱子流經感測器與電子秤、推桿即時剔除不良品、OK/NG 即時計數累加。
- [x] **C5. `L-01` 感應走廊燈 & `B-06` 雙控樓梯燈動態互動舞台**：人物走過觸發 PIR 感應波紋與 3 秒倒數進度環，以及 1F/2F 雙切開關即時切換燈光柔和漸變。

### Track D — 介面精美度與操作友善度
- [x] **D1. 手機版浮動 Toast 通知**：底部浮動 Toast 不遮擋 `mobile-tabs`，桌面與手機皆有一致回饋（並移除桌面版底欄重複顯示）。（PR #1 `77410a1` 已合併部署）
- [x] **D2. 快捷鍵與編輯器復原／重做（Undo/Redo）**：`LadderEditor` 加入 40 步 `Ctrl+Z` / `Ctrl+Y` 復原重做堆疊與手機可點的 `↶`/`↷` 按鈕；全域支援 `Ctrl/Cmd+Enter`（立即測試）、`Ctrl/Cmd+S`（下載 `.st`）、`Esc`（關閉面板／視窗），並新增頂欄 `?` 快速上手與快捷鍵視窗（`HelpModal.tsx`）與全域 `ErrorBoundary`。
- [x] **D3. 深淺色主題對比度全面體檢與視覺微調**：以 Playwright 10 張截圖（桌面 1440×900 / 手機 360×640 淺深色）檢視 `TeacherAdminDrawer`（桌面 4 欄單列／手機 2×2 對稱分頁）、`ExerciseDrawer`、`ShowcaseStage`、`TwinScenes`、`HelpModal` 與課堂作業橫幅，微調焦點外框、捲軸與對比度。
- [x] **D4. 程式碼拆分（Code Splitting）優化載入速度**：配置 Vite `manualChunks`（`vendor-react`、`vendor-codemirror`）並以 `React.lazy` 拆分 6 個重型抽屜／2.5D 舞台，主入口包由 `677.3 kB` 降至 `168.3 kB`（gzip `52.8 kB`），消除 Vite chunk 大小警告。
- [x] **D5. `LadderEditor` 觸控體驗與 Rung 排序／範本**：支援 Rung 上移（`↑`）／下移（`↓`）、複製 Rung（`⧉` 深拷貝新 ID）、快速插入常用 IEC 範本（`⚡ 自保持`、`⏱ TON 延時`、`🔢 CTU 計數`）。

### Track E — 題庫導引、生活應用擴充與測試防護
- [x] **E1. 補齊 `B-06` / `L-01`~`L-04` 多步驟引導教學（Guided Steps）**：升級為 2 步漸進式引導，全題庫共 31 組分步檢核情境 100% 通過驗證。
- [x] **E2. 新增台灣工配／生活常見題型（41 → 45 題）**：新增 `L-05` 雙抽水機交替運轉（防磨耗＋備援並聯）、`L-06` 感應式自動洗手烘手機（防抖延時＋清潔鎖定）、`L-07` 大樓火警煙霧排風與灑水連動（栓鎖＋消音復歸）、`L-08` 停車場剩餘車位 LED 顯示（加減計數＋滿位禁入），並補齊 4 題專屬即時實景視覺連動。
- [x] **E3. 導入 Vitest 單元測試並接入 GitHub Actions CI**：新增 `plantSim.test.ts`（14 座閉迴路物理）與 `teacherAndStorage.test.ts`（codec / storageAdapter / 班級名單 CSV / 成績冊比對 / 防公式注入 / XSS），15/15 測試通過並加入 `.github/workflows/deploy.yml` 品質閘門。
- [x] **E4. 擴充 Playwright 迴歸測試 (`tests/smoke_e2e.py`)**：納入 45 題題庫驗證、教師開題到收件核對的完整流程、深淺色主題切換、`HelpModal` + `Esc`、學生草稿還原與手機 `360×640` / `360×740` / `390×844` 無溢出檢查。

---

## v1.1+ 進階演進候選清單（供後續定期排程選取）
- [x] **F1. 新增 `L-05`～`L-08` 閉迴路 2.5D 過關獎勵舞台**（雙抽水機輪替水塔、無接觸洗手烘乾站、大樓防災排煙灑水模型、5 格立體停車場 LED 閘門，推進至 18 座閉迴路舞台）。（隨 F9 完成：45 題都有過關動畫）
- [ ] **F2. PLCopen XML / TIA Portal 匯出預覽**：支援將 IEC ST / LD IR 匯出為標準 PLCopen XML（`.xml`）檔案，方便高年級銜接實機軟體。
- [ ] **F3. 實作 `RemoteStorageSyncAdapter`（選配雲端帳號／班級同步）**：在保留 Local-First 離線模式的前提下，提供選配 Firebase / 自架 REST API 設定介面，讓同班學生可跨手機與電腦同步進度。
- [x] **F4. 互動時序波形圖（Timing Diagram / Logic Analyzer）**：在模擬面板新增簡易波形檢視，即時繪製最近 30 個掃描週期的 `BOOL`/`INT` 訊號變化，強化邊緣觸發（`R_TRIG`/`F_TRIG`）與計時器教學直覺。（隨 UI 改版完成：`WavePanel` 顯示最近 80 次掃描）
- [x] **F6. 「工控盤面」UI 改版第一階段**：題庫首頁（`HomePage`，練習階梯＋5 座 2.5D 動畫）、實作工作台（`Workspace`）、`B-01` 可用自己程式驅動的 2.5D 馬達機台、按住才導通的操作盒、逐段能流階梯圖；桌面／平板／手機三種版面。
- [x] **F7. 四座閉迴路工作台機台**：`BM-05` 水塔、`BM-06` 輸送帶、`BM-13` 電梯、`L-04` 平交道的實景改成 `src/iso` 2.5D 場景，由學生程式驅動，感測器由機台送回程式，也可以改成手動。新增機台的做法：在 `src/iso/scenes/` 實作 `Machine`（`sense` / `advance` / `status`），再登記題號（登記處已在 F8 移到 `src/iso/rigs/index.ts`）。
- [x] **F8. 其餘 40 題的 2.5D 工作台機台**：45 題全部改成 `src/iso` 場景。新增機台的做法：在 `src/iso/rigs/` 用 `defineRig` 寫 `sense` / `scan` / `move` / `status` / `draw`（零件在 `src/iso/parts.ts`），到 `rigs/index.ts` 登記題號，再到 `rigs.reference.test.js` 補操作劇本、到 `rigs.wrong.test.js` 補一個寫錯的例子，最後在 `src/iso/shows.ts` 寫過關動畫的劇本；漏補會測試失敗。
- [x] **F9. 「工控盤面」UI 改版第三階段**：過關動畫改用工作台的 2.5D 機台與同一個掃描迴圈，45 題各有操作劇本、旁白與即時時序圖。
- [x] **F10. 「工控盤面」UI 改版第四階段**：教師管理從抽屜改成獨立頁面（`src/components/teacher/`，網址 `#/teacher`、`/roster`、`/records`、`/device`）。關卡開放畫成配電盤，每題一顆分路開關；名單與紀錄在手機改成逐人清單。
- [x] **F11. 「工控盤面」UI 改版第五階段**：學生身分卡（邊打字邊看到銘牌）、使用說明（六條可以操作的小迴路）、引導助教。助教改在瀏覽器端判斷（`src/coach/`）：`coach.ts` 讀測試結果和階梯圖，算出電卡在哪個接點；`hints.ts` 是每題每個輸出的觀念與方向，新增題目時要一起補，漏補會測試失敗。對話框共用 `Dialog.tsx`。
- [x] **F12. 自由沙盒的機台**：沙盒改用 2.5D 實習台（`src/iso/rigs/bench.ts`）。它不像 45 題有固定的機台，而是每次換程式都照點位表重新擺設備（`Machine.wire`）；設備種類由 `src/utils/ioDevice.ts` 依輸出的名稱與說明判斷，要多認一種設備就加在那裡。沒有登記在 `RIGS` 的題號也會用實習台。
- [x] **F13. 元件練習與補充案例（45 → 64 題）**：新增最前面的題組「元件練習」`E-01`–`E-12`（常開、常閉、串聯、並聯、SET／RESET、正緣、TON、TOF、TP、CTU、CTD、比較），一題只改一個地方；再補 `G0-07` 閃爍、`B-07` 交替開關、`L-09` 搶答器、`L-10` 鐵捲門、`L-11` 三段輸送帶、`L-12` 行人穿越號誌、`L-13` 洗衣機行程。這 19 題定義在 `tools/exercises_extra.py`（其餘題目仍取自引擎的 benchmark）。元件練習的機台是包了一層判斷的實習台（`src/iso/rigs/drills.ts`），五個新案例有專屬機台（`rigs/extras.ts`）。
- [x] **F14. 中英文雙語**：介面、題庫、機台狀態、過關旁白、助教提示、編譯錯誤都有英文版。原始碼寫中文，用 `tr('中文 {0}', 值)` 包起來，英文放在 `src/i18n/en.json`（Python 是 `messages_en.py`、題庫是 `tools/i18n/exercises_en.json`），都用中文原文當鍵。語言在頁面載入時決定（選過的 → 連結帶的 `?lang=` → 瀏覽器語言），切換會重新載入。新增文字時照常寫中文再補英文；漏了測試會失敗。
- [x] **F15. 再補三題生活與工業案例（64 → 67 題）**：`L-14` 跑馬燈（階梯圖，四個 TON 串出順序）、`L-15` 密碼鎖（ST，照順序按對三碼、錯三次警報）、`L-16` 雙手啟動沖床（ST，同步 0.5 秒與防連沖）。三題都定義在 `tools/exercises_extra.py`，機台在 `rigs/extras.ts`（`chaser`、`codeLock`、`twoHandPress`）。測試的鬆緊是對著別種合理寫法調的：跑馬燈每盞 1 秒，用四個計時器或「一個計時器加計數」來做都會過；雙手啟動在 0.25–0.75 秒之間不判對錯，照程式走。`L-16` 的題目說明寫明真實機台要用認證的雙手控制安全繼電器。順帶把 `L-12`、`L-13` 的變數 `step` 改名為 `step_no`：`step` 是 IEC 61131-3 的關鍵字，載入參考解會跳「換到真正的 PLC 可能不能用」的提醒。`L-13` 的 `step_no` 是輸出點位，之前存的草稿如果還用 `step`，要跟著改名或按「還原預設範本」；測試結果會直接說少了哪個點位、把哪個名稱改掉。新題目取變數名稱時避開 `step`、`action`、`transition` 這類 SFC 關鍵字；參考解或起始程式只要一載入就有診斷訊息（提醒也算），`build_exercises.py --verify` 就會停下來。
- [x] **F16. 機台、輸出燈號、階梯圖三層同步**：每個 BOOL 輸出照宣告順序拿一個代表色（`src/utils/signalColor.ts`，避開通電的綠、警示的紅與感測器標籤的淺藍）。機台標籤（`drawTags` 的 `tint`）、機台正下方的輸出燈號（`OutputStrip`）、階梯圖裡正在驅動它的迴路外框與線圈名稱共用這個顏色；點燈號跳到那條迴路。計時器／計數器方塊多一條進度條（`ET/PT`、`CV/PV`）。過關動畫（`ShowStage`）多了學生自己的即時階梯圖：寬螢幕站在機台右邊，窄螢幕和時序圖共用下半部、用按鈕切換，動作中的迴路自動捲進畫面；用階梯圖作答的人載入帶探針的程式，能流才準。老師開放的「參考解示範」不顯示階梯圖，免得把答案攤開。
- [x] **F17. 除錯練習與類比訊號（67 → 75 題）**：新題組「除錯練習」`D-01`–`D-05` 排在基礎核心後面，起始程式能執行但藏了一個現場常見的錯（少自保持、常閉接線用錯接點、互鎖只做一邊、沒用正緣、計時器接在按鈕上），學生照報修單操作、看機台反應再修。`A-01`–`A-03` 類比題排在進階控制：4–20 mA 換算、斷線偵測、警報回差。題目在 `tools/exercises_extra.py`（`_repairs`、`_analog`），機台在 `rigs/repairs.ts` 與 `rigs/analog.ts`。類比題的機台有一個不經過 PLC 的真實數值，程式算錯時會同時說出兩邊的數字。課堂連結升到第 3 版：舊連結沒有「除錯練習」的開關，跟著「基礎核心」一起開或關。
- [ ] **F5. Android TWA / Capacitor APK 打包範本**：依據已完成的 PWA 設定，補齊 `docs/android_apk_packaging.md` 與 Bubblewrap / Capacitor 建置腳本，方便教師產出校內發放用 `.apk`。

---

## Iteration Log（執行紀錄）
| 時間 (Asia/Taipei) | Commit | 完成項目 | 驗證結果 | 下次建議項目 |
| --- | --- | --- | --- | --- |
| 2026-12-28 17:18 | `7246f78` | Baseline：教師管理抽屜、`.st`/JSON 匯入匯出、`G0-04~06`/`B-06`/`L-01~04`、3 套生活 2.5D 場景 | `typecheck` + `build` + `smoke_e2e.py` + 新功能測試全綠；Actions `52264548058` success；線上 41 題 | A1 + D1（學生檔案自動存檔 + 手機浮動 Toast） |
| 2026-12-29 13:45 | `77410a1` | A1 + D1（PR #1）：學生身分卡、草稿自動存檔與還原範本、手機底部浮動 Toast | Actions `52458933183` success（已部署至 GitHub Pages）；已於本輪補勾選 | B1 + A2（`storageAdapter.ts` + 練習歷程與過關儀表板） |
| 2026-12-29 14:06 | `cade9ac` | B1 + A2（PR #2）：統一 `storageAdapter.ts`（含 `RemoteStorageSyncAdapter` 預留介面）、`plcedu.history.v1` 練習歷程、`ExerciseDrawer` 完成進度儀表板與篩選、`SimPanel` 最近 4 筆測試紀錄 | 已合併並通過 Actions `52472501769`（unittest / pack_core / build_exercises / npm ci / typecheck / build / deploy-pages 全綠） | A3 + B2（Portfolio 彙整匯出、`TeacherAdminDrawer` 分頁化＋批次匯入） |
| 2026-12-29 20:08 | `1c75e7f` | A3 + B2（PR #3）：`portfolio.ts`（Portfolio JSON / UTF-8 BOM CSV / 可列印 HTML）、`TeacherAdminDrawer` 分頁化＋多檔拖放批次匯入與學生×關卡矩陣 | 已合併至 `main` 並通過 Actions CI 部署 | B3 + A4 |
| 2026-12-29 21:25 | `v1.0.0` | **商業級 v1.0 一次到位（A4, B3–B5, C1–C5, D2–D5, E1–E4 全數完成）**：題庫擴充至 45 題（`L-05`～`L-08`＋31 組分步導引）、閉迴路 2.5D 舞台增至 14 座（`B-01`/`L-01`～`L-04`/`B-06`）、教師 4 分頁班級名單與未繳比對成績冊＋多組課堂範本＋`?cfg=` 作業橫幅截止提醒、編輯器 40 步 Undo/Redo＋Rung 排序複製＋IEC 範本＋全域快捷鍵＋`HelpModal`＋`ErrorBoundary`、PWA 離線快取、Code Splitting（主包 677 kB → 168 kB）、Vitest CI（15/15）與深淺色／360px 視覺體檢修正 | `unittest` 7/7、`build_exercises --verify` 45/45（31 分步全過）、`vitest` 15/15、`typecheck` + `build` 0 錯誤 0 警告、`smoke_e2e.py` + 10 張商業級截圖全過 | F4（即時波形圖）或 F1（`L-05`～`L-08` 閉迴路 2.5D 舞台） |
| 2026-12-29 22:54 | （本次 PR） | F6 + F4：UI 改版第一階段。新增網址路由（`#/`、`#/x/<題號>`、`#/sandbox`）、題庫首頁、工作台、2.5D 場景引擎 `src/iso`、波形面板；移除 `ExerciseDrawer` / `GuidedPanel` / `SimPanel` / `LiveTwinView`。順帶修正：未編輯就存草稿、沙盒還原後不重新執行、測試沿用尚未更新的 ST、點選接點誤切成常閉 | `unittest` 7/7、`vitest` 30/30、45 題參考解驗證、`typecheck` + `build` + 新版 `smoke_e2e.py` 全綠 | F7 |
| 2026-12-29 23:15 | （本次 PR） | F7：`BM-05` / `BM-06` / `BM-13` / `L-04` 工作台改成閉迴路 2.5D 機台；操作盒新增感測器列（機台自動／手動）。順帶修正：`bridge.py` 讀錯功能塊欄位，所有題目的計時器與計數器在畫面上一直顯示 0／FALSE | `unittest` 8/8、`vitest` 46/46、45 題參考解驗證、`typecheck` + `build` + 新增四座機台的 `smoke_e2e.py` 全綠 | F8 |
| 2026-12-30 00:10 | （本次 PR） | F8：其餘 40 題的 2.5D 工作台機台；標籤會自動互相讓開；`BM-29` 快轉時間並以時分顯示。順帶修正：`L-02` 購買鍵被畫成旋鈕。測試新增：44 座機台都用真正的執行環境跑參考解、亂按與重新載入、故意寫錯的程式三種閉迴路測試；`smoke_e2e.py` 可分成 `workspace` 與 `machines` 兩段平行跑 | `unittest` 8/8、`vitest` 236/236、45 題參考解驗證、`typecheck` + `build` + `smoke_e2e.py` 全綠 | F9 |
| 2026-12-30 01:40 | （本次 PR） | F9 + F1：45 題的過關動畫。劇本在 `src/iso/shows.ts`，由 `src/iso/show.ts` 的導演執行；`B-01` 也改用共用的機台架構。移除 `ShowcaseStage`、`IsometricStages*` 與獨立的 `plantSim` 物理（含其測試）。順帶修正：`L-01`、`L-05`、`BM-13`、`BM-15`、`BM-29` 在程式正確時偶爾仍顯示責怪學生的文字 | `unittest` 8/8、`vitest` 278/278、45 題參考解驗證、45 份劇本在桌面與 360px 手機瀏覽器全部演完、`typecheck` + `build` + `smoke_e2e.py` 全綠 | F10 |
| 2026-12-30 08:55 | （本次 PR） | F10：教師管理改成獨立頁面，功能全部保留。名單可直接跳到該生的紀錄；刪除、移除、清空都要按兩下。順帶修正：套用「全題庫開放」會洗掉課程名稱、截止日與提醒；匯入學生繳交檔當設定檔會變成全部開放。移除 `TeacherAdminDrawer` 與約 520 行舊樣式 | `unittest` 8/8、`vitest` 280/280、45 題參考解驗證、`typecheck` + `build` + `smoke_e2e.py`（新增 `teacher` 段）全綠 | F11 |
| 2026-12-30 10:25 | （本次 PR） | F11：學生身分卡、使用說明、引導助教重做。助教先試跑程式再給提示，測試沒過時可以直接從結果要提示。順帶修正：編譯錯誤的中文規則和引擎實際輸出對不上，漏分號等語法錯誤一直顯示英文；階梯圖警告顯示內部編號而不是第幾條；測試結果露出引擎內部標記。移除 `TutorDrawer`、`rule_coach.py`、題庫裡的舊 `hints` 與約 290 行舊樣式 | `unittest` 11/11、`vitest` 298/298、45 題參考解驗證、`typecheck` + `build` + `smoke_e2e.py` 三段全綠 | F12 |
| 2026-12-30 13:54 | （本次 PR） | F12：自由沙盒的 2.5D 實習台，十四種設備、計時器與計數器看板，點位多時自動排兩排。新增點位可以填說明；ST 宣告後面的註解會保留成說明（原本轉成階梯圖就不見）；執行環境多回傳計時器的設定時間與計數器的設定次數。順帶修正：ST 模式下數值輸出還沒寫時，助教問的是「什麼時候成立」；點位名稱有大寫時操作盒查不到說明。移除 `TwinScenes.tsx`、`LifeScenes.tsx` 與約 165 行舊樣式 | `unittest` 12/12、`vitest` 319/319、45 題參考解驗證、`typecheck` + `build` + `smoke_e2e.py`（新增 `sandbox` 段，共四段）全綠 | F5 |
| 2026-12-30 15:10 | （本次 PR） | F13：題庫 45 → 64 題，新增題組「元件練習」。階梯圖編輯器可以點方塊名稱換計時器／計數器種類、比較接點可以改數字與比較方式。教師設定多一個題組開關，舊的課堂連結沒有這個開關時跟著「入門暖身」 | `unittest` 17/17、`vitest` 431/431、64 題參考解驗證、`typecheck` + `build` + `smoke_e2e.py`（新增 `drills` 段，共五段）全綠 | 中英文雙語、F5 |
| 2026-12-30 15:55 | （本次 PR） | F14：中英文雙語。介面 2,190 句、執行環境訊息 160 句、題庫 1,967 句都有英文；首頁與「⋯」選單可以切換，沒選過的人跟著瀏覽器語言，課堂連結會帶語言。過關劇本的節奏照中文旁白排，英文讀旁白時把機台放慢，兩種語言機台走同一條路。順帶修正：「紅外線」被當成紅色設備、「Start button (…)」的按鈕標籤沒去掉 button、使用說明還寫四個難度、過關銘牌的標籤欄寬度寫死 | `unittest` 25/25、`vitest` 629/629、64 題中英文參考解驗證、`typecheck` + `build` + `smoke_e2e.py`（新增 `english` 段，共六段）全綠 | F5 |
| 2026-12-30 18:50 | （本次 PR） | F15：題庫 64 → 67 題（跑馬燈、密碼鎖、雙手啟動沖床），各有 2.5D 機台、過關劇本、助教提示、中英文，以及 11 個「寫錯會被指出來」的案例。順帶修正：`L-12`、`L-13` 的變數 `step` 是 IEC 關鍵字，載入參考解會跳提醒，改名為 `step_no`。 |
| 2026-12-31 13:18 | （本次 PR） | F16：輸出的代表色（機台標籤、輸出燈號、迴路外框三處同色）、點燈號跳到迴路、計時器／計數器進度條、過關動畫裡的即時階梯圖。順帶修正：手機上機台高度讓出 19px 給燈號列；給讀屏用的隱藏文字放進階梯圖後會把整頁撐出捲動範圍，改用 `aria-label` | `vitest` 672/672（新增 `signalColor.test.ts` 11 個）、`typecheck` + `build`、`smoke_e2e.py` 六段全綠（新增代表色一致、手機點燈號不推走頁面、手機動畫切換階梯圖／時序圖的檢查）；Python 端沒有改動，這次沒有重跑 `unittest` | — |
| 2026-12-31 16:55 | （本次 PR） | 兩個小修正。(1) 程式少了題目的點位時，測試結果、步驟驗證與引導助教都用中英文說出是哪一個點位、怎麼補；程式裡有宣告成輸入或輸出、名稱相近又不在點位表裡的變數時，會說「把 `step` 都改成 `step_no`」。原本顯示引擎的原文 `unknown variable step_no`，改名前存的 `L-13` 草稿就會遇到。助教原本會把剛好也在的提醒當成原因，改成以測試停下來的原因為準。(2) `build_exercises.py --verify` 多檢查一件事：參考解和起始程式載入時不能有任何診斷訊息，`step` 這類關鍵字不會再跟著新題目上線 | `unittest` 33/33（新增缺少點位 6 個、診斷檢查 2 個）、`build_exercises.py --verify` 67 題（把 `L-12`、`L-13` 改回 `step` 會停下來，已還原）、`vitest` 674/674、`typecheck` + `build`、`smoke_e2e.py` 六段全綠（新增：少了點位的說明與改名後過關） | — |
| 2026-12-31 22:30 | （本次 PR） | F17：題庫 67 → 75 題（5 題除錯、3 題類比），各有 2.5D 機台、過關劇本、助教提示、中英文，以及 23 個「寫錯會被指出來」的案例。`build_exercises.py --verify` 多檢查除錯題附的程式真的過不了測試。順帶修正：`docs/practice_library.md` 的進階控制表用 `A-01`–`A-09` 當題號，題庫裡從來沒有這些題號，也和新題撞號，改成實際的 `BM` 題號；教師頁英文版的「展開／收起／放開就匯入」寫在樣式裡，沒有翻到 | `unittest` 34/34、`vitest` 755/755、75 題中英文參考解驗證、`typecheck` + `build` + `smoke_e2e.py`（新增 `repairs` 段，共七段）全綠 | 困難題的分步引導、第一故障記錄、自訂功能塊 |
