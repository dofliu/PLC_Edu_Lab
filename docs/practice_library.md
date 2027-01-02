# 練習題庫、導引式實作與虛擬工廠案例（`docs/practice_library.md`）

## 1. 定位：不綁定週次的自由訓練與測試空間

本平台**不綁定 16/18 週課表**，而是設計成隨時都能打開練習、實驗與驗證想法的訓練空間，提供三種使用模式：

1. **自由沙盒（Sandbox）**：空白 LD 或 ST 編輯器，自行新增變數、即時編譯報錯、雙向 `LD ⇄ ST` 即時轉換、自由掛載按鈕/指示燈模擬。
2. **導引式分步練習（Guided Mode）**：把每個觀念練習拆成 3–6 個微步驟，每完成一步即時自動檢核並解鎖下一步，讓同學把階梯圖與 ST 的底層邏輯一步一步做懂。
3. **完整挑戰測試（Challenge Mode）**：不看逐步提示，直接依規格與 I/O 點位表完成程式，跑完整情境與逐週期安全不變式驗證。

---

## 2. 分級練習庫（按主題與難度瀏覽，非週次）

實務題目直接改編自 [`PLC_ST_Auto/plc_st/benchmark_tasks/`](https://github.com/dofliu/PLC_ST_Auto/tree/main/plc_st/benchmark_tasks)（`BM-01`–`BM-30`），並額外預留導入 [`PLC_Virtual_Factory`](https://github.com/dofliu/PLC_Virtual_Factory) 的 12 個現成工廠案例。

### 元件練習（一題只練一個元件，從這裡開始）
| 題號 | 標題 | 要改的地方 |
|---|---|---|
| `E-01` | 常開接點（NO）：按著才亮 | 從空白畫出第一條階梯 |
| `E-02` | 常閉接點（NC） | 把常開改成常閉 |
| `E-03` | 串聯（AND） | 串上第二個接點 |
| `E-04` | 並聯（OR） | 並聯第二個接點 |
| `E-05` | SET 與 RESET 線圈 | 線圈改成 SET，再加一條 RESET |
| `E-06` | 正緣接點（P） | 常開改成正緣，按一下只算一次 |
| `E-07` | 通電延遲（TON） | 改設定時間 |
| `E-08` | 斷電延遲（TOF） | 點方塊名稱，把 TON 換成 TOF |
| `E-09` | 脈波計時器（TP） | 把 TON 換成 TP |
| `E-10` | 上數計數器（CTU） | 填設定值與歸零訊號 |
| `E-11` | 下數計數器（CTD） | 填設定值與載入訊號 |
| `E-12` | 比較接點 | 改比較的數字 |

題目定義在 `tools/exercises_extra.py`。同一個檔案還有 `G0-07` 閃爍警示燈、`B-07` 交替開關、`L-09` 搶答器、`L-10` 鐵捲門、`L-11` 三段輸送帶、`L-12` 行人穿越號誌、`L-13` 洗衣機行程，以及後來加的三題：

| 題號 | 標題 | 預設模式 | 分步重點 | 機台會指出的錯 |
|---|---|---|---|---|
| `L-14` | 跑馬燈（四盞燈輪流亮） | LD | 四個 TON 同時計時、每盞燈夾在兩個計時器中間、跑完一輪一起歸零 | 兩盞同時亮、順序不對、亮不滿 1 秒、關掉再開沒有從 1 號開始 |
| `L-15` | 密碼鎖（照順序按對三碼才開） | ST | 用整數記進度、上升緣、開鎖 3 秒、錯 3 次警報與管理員復歸 | 密碼沒按對就開、警報中還能開、不到 3 秒就鎖回去、沒錯滿 3 次就響 |
| `L-16` | 雙手啟動沖床（同步、防連沖） | ST | 兩顆都按著才下壓、到下死點就停、兩手都放開才有下一次、0.5 秒內同步 | 只按一顆就下壓、相隔超過 0.5 秒還啟動、沒放開又壓第二次、到底還在壓 |

`L-16` 練的是雙手控制的邏輯。真實的沖床要用通過認證的雙手控制安全繼電器（ISO 13851），不能只靠一般的 PLC 程式；題目說明裡也寫了這一點。用滑鼠操作時，先勾選波形面板的「按鈕按下後不彈回（方便同時按兩顆）」，再在 0.5 秒內點兩顆；來不及就先按「暫停」，兩顆都點好再按「執行」。

### Tier 0：入門暖身（建立掃描週期與接點直覺）
| 題號 | 標題 | 預設模式 | 分步重點 | 2D 視圖 |
|---|---|---|---|---|
| `G0-01` | 串並聯燈控（AND / OR） | LD ⇄ ST | 常開接點、線圈、並聯、觀察左→右能流 | 燈箱/按鈕 |
| `G0-02` | 常閉接點與反相邏輯 | LD ⇄ ST | `NC` 接點、`NOT`、NC 停止鈕斷線保護概念 | 燈箱/按鈕 |
| `G0-03` | 踩雷體驗：雙線圈為何失靈？ | LD | 故意觀察後段 Rung 覆蓋前段，學習修復為並聯或 `S`/`R` | 馬達面板 |

### Tier 1：基礎核心（自保持、互鎖、計時、計數、邊緣）
| 題號 | 來源 | 標題 | 建議模式 | 關鍵觀念 |
|---|---|---|---|---|
| `B-01` | `BM-01` | 馬達啟停自保持 + 過載跳脫與復歸 | LD ⇄ ST（支援雙軌導引） | 自保持、停止優先、故障栓鎖 |
| `B-02` | `BM-02` | 馬達正逆轉互鎖 + 換向停頓時間 | LD ⇄ ST（支援雙軌導引） | 互鎖、`TOF`/停頓時間 |
| `B-03` | `BM-10` | 緊急停止、安全門與復歸 | LD ⇄ ST | 常閉安全接點、`R_TRIG` 復歸 |
| `B-04` | `BM-03` | 星-三角降壓啟動 | LD ⇄ ST | `TON` 順序切換、接觸器互鎖 |
| `B-05` | `BM-07` | 停車場車位計數 + 斷電保持 | ST（可預覽 LD） | `R_TRIG`、上下限、`RETAIN` |
| `BM-20` | `BM-20` | 包裝裝箱計數 | ST（可預覽 LD） | `R_TRIG`/`F_TRIG`、`TP`、`RETAIN` |

這 6 題都有 3–5 步的分步引導。`B-02`、`B-03`、`B-04` 一打開是階梯圖，已經畫好一兩條迴路，步驟說明寫的是「點哪裡、按哪顆」；切到 ST 時，同一步改給 ST 的寫法。`B-05` 和 `BM-20` 要做加減，階梯圖編輯器沒有這種方塊，所以用 ST 寫。

### 除錯練習（程式寫好了，但是有一個錯）
| 題號 | 報修單 | 藏的錯 | 要改的地方 | 機台會指出的現象 |
|---|---|---|---|---|
| `D-01` | 手一放開，風機就停 | 少了自保持 | 在 `start` 旁邊並聯 `fan` | 放開 start，風機就停了，沒有保持住 |
| `D-02` | 按啟動，泵浦沒有反應 | 停止按鈕已經是常閉接線，程式又用了常閉接點 | `stop_nc` 改成常開 | 按過 start 了，泵浦沒有反應 |
| `D-03` | 吊車的斷路器偶爾會跳脫 | 互鎖只做了一邊 | 下降迴路串上 `k_up` 的常閉接點 | 兩個接觸器同時吸合，相間短路 |
| `D-04` | 投一枚 50 元，餘額卻亂跳 | 投幣用了常開接點，每次掃描都加 | `coin_50` 改成正緣 | 總共投了 50 元，餘額卻是 150 元（數字依經過的時間而定） |
| `D-05` | 警鈴響個不停，輸送帶不動 | 計時器的輸入接在按鈕上 | 輸入改成會保持的 `run` | 警鈴響超過 3 秒了，輸送帶還沒轉 |

做法是先執行、照報修單操作一次、親眼看到問題，再找原因。五題都只要改一個地方。階梯圖和 ST 兩份起始程式錯在同一處，`tests/test_extra_exercises.py` 會比對；`build_exercises.py --verify` 會確認附的程式真的過不了測試，不會有「沒有東西可以修」的題目上線。

### 類比訊號（排在進階控制裡）
| 題號 | 標題 | 預設模式 | 分步重點 | 機台會指出的錯 |
|---|---|---|---|---|
| `A-01` | 4–20 mA 換算成壓力 | ST | 先扣起點再乘比例、超出範圍停在頭尾、用工程單位判斷 | 程式算出的數字和機械式壓力錶對不起來、出現負的壓力 |
| `A-02` | 秤重進料：訊號線斷了怎麼辦 | ST | 換算重量、低於 3.6 mA 滿 0.5 秒算斷線、訊號恢復後按復歸才解除 | 斷線了閥還開著、重量掉到負的、警報自己解除 |
| `A-03` | 水面一晃，警報就響個不停 | LD | 觸發和解除用不同的數字（SET／RESET） | 還沒降到解除點警報就停了，並數出響了幾次 |

`raw` 用 µA 表示：4000 是 4 mA、20000 是 20 mA。真正的類比模組數字範圍各家不同，題目說明裡有寫。階梯圖編輯器沒有減法和乘法的方塊，所以 `A-01`、`A-02` 用 ST 寫。

### Tier 2：進階控制（回差、警報、模式切換、狀態機）
| 題號 | 標題 | 建議模式 | 關鍵觀念 |
|---|---|---|---|
| `BM-08` | 警報確認與閃爍（簡化 ISA-18.2） | LD / ST | 閃爍脈波、栓鎖、確認邏輯 |
| `BM-23` | 三色塔燈 + 蜂鳴器 | ST（可預覽 LD） | 狀態優先權、10 秒自動靜音 |
| `BM-04` | 十字路口交通號誌 + 夜間閃黃 | ST | `CASE` 狀態機、`TON` 步進 |
| `BM-05` | 水塔液位回差控制 + 感測器故障 | ST | 類比比較、回差防抖、故障保護 |
| `BM-14` | 加熱爐溫控（回差 + 超溫栓鎖） | ST | 遲滯區間、安全栓鎖 |
| `BM-09` | 手動/自動模式切換（加壓泵） | ST | 模式無衝突、最短運轉保護 |
| `BM-16` | 氣壓缸 A+ B+ B- A-（SFC 風格步進） | ST | 逾時監視、單次/連續循環 |
| `BM-18` | 自動門（保持開啟與防夾反向） | ST | 極限開關、安全優先覆寫 |
| `BM-24` | 二段速輸送帶 | ST | 換速空檔、接觸器互鎖 |

這 9 題各有 3–4 步的分步引導，寫法和檢查方式與 Tier 3 相同。

### Tier 3：實戰挑戰（完整系統與演算法）
| 類別 | 來源 `BM` | 主題 |
|---|---|---|
| 順序與機構 | `BM-11` 批次配料、`BM-12` 混合槽、`BM-13` 三層電梯、`BM-17` 洗車機、`BM-27` CIP 清洗、`BM-28` 旋轉分度台 | 多步順序、暫停計時、`CASE` 100% 覆蓋 |
| 雙機輪替與長時程 | `BM-19` 雙空壓機、`BM-21` 集水井雙泵、`BM-30` 運轉時數累計 | Lead/Lag 交替、乾轉保護、快轉驗證 |
| 陣列與類比演算法 | `BM-06` FIFO 分揀、`BM-15` 流量 PI、`BM-22` 秤重分級、`BM-25` 收捲張力、`BM-26` 加藥定比、`BM-29` 照明時段 | `ARRAY`、抗積分飽和、`LIMIT`、`TOD` 跨午夜 |

Tier 1 的 `B-02`–`B-05`、`BM-20`，Tier 2 的 9 題和這 15 題，分步引導都寫在 `tools/exercises_guides.py`，每題 3–5 步。每一步的檢查大多從完整情境切一段出來，最後一步就是完整情境。

同一個檔案裡還有一份「逐步長大的程式」：每一行標著第幾步才加進來。它不會放進題庫，只用來自動檢查引導走得通：做到第 k 步的程式過得了第 1 到第 k 步，還過不了第 k+1 步。能用階梯圖做的三題再附一份「逐步長大的階梯圖」，用同樣的方法檢查；第 0 步就是學生打開題目看到的那一份。改題目或改步驟時兩份要一起改，`build_exercises.py --verify` 和 `tests/test_guides.py` 會擋住對不起來的。

自動檢查看不出「文字有沒有寫漏」。改完說明之後，最好找一個沒看過參考解的人，只照文字寫一次。

### Tier 4：導入 `PLC_Virtual_Factory` 現成工廠案例（Phase 2 / Phase 4）

直接銜接 **[`dofliu/PLC_Virtual_Factory`](https://github.com/dofliu/PLC_Virtual_Factory)** 內建產線與 12 套已驗證 `custom_scenes/`：

| 導入階段 | 優先推薦案例 | 導入內容 |
|---|---|---|
| **輕量導入（Phase 2）** | `automated_car_wash_gantry`（自動洗車龍門）、`heated_mixer_tank_1215c`（加熱攪拌槽）、`rotary_index_drill_station`（四工位分度鑽孔站） | 轉檔擷取 `wiring_map.json` 點位表 + `program.st` 參考解 + 關鍵互鎖情境（搭配 2D 視圖與 `feedback` 回授規則） |
| **擴充清單（Phase 2–4）** | `conveyor_sorting`、`tank_level_control`、`gantry_pick_place`、`asrs_stacker_crane_2x3`、`case_seal_label_reject_line`、`cip_cleaning_skid_station`、`dual_station_hydraulic_hot_press`、`geothermal_flash_steam_plant`、`hot_press_forming_workstation`、`hydraulic_hot_forming_press`、`water_dosing_clarifier_station` | Phase 4 於 Pyodide 掛載精簡 `DynamicCustomScene` + 動態載入 `cell_3d_plugin.js`（Three.js），讓同學**直接在純網頁寫 LD/ST 驅動 3D 工廠**！ |

---

## 3. 導引式分步練習格式（`exercise.json` 含 `guided_steps[]`）

步驟說明提到工具列按鈕時，寫 `[[NC]]` 這種記號，畫面上會換成同一顆按鈕的圖示，例如「點 `start` 接點，按 `[[OR]]`，新接點選成 `motor`。」可用的名稱是 `frontend/src/components/PaletteKeys.tsx` 的 `PALETTE`（`NO`、`NC`、`SWAP`、`OR`、`ORALL`、`RUNG`、`COPY`、`DEL`…）；寫了不存在的名稱，或中英文的按鈕對不上，測試會失敗。線圈要先點選，再點才會換成 SET、RESET、反相。

```json
{
  "exercise_id": "B-01",
  "source_task": "BM-01",
  "tier": "basic",
  "difficulty": 1,
  "title": "馬達啟停自保持 + 過載跳脫與復歸",
  "tags": ["自保持", "停止優先", "故障栓鎖"],
  "allowed_modes": ["LD", "ST"],
  "default_mode": "LD",
  "scan_ms": 100,
  "widget": "motor_panel",
  "starter": {
    "ld": "starter.ld.json",
    "st": "starter.st"
  },
  "guided_steps": [
    {
      "id": "s1",
      "title": "第 1 步：按下啟動讓馬達運轉",
      "concept": "先建立最基本的因果關係：輸入 start 導通輸出 motor。",
      "instruction_ld": "在 Rung 1 放上 start 常開接點（NO），右側接上 motor 一般線圈。",
      "instruction_st": "寫下 `motor := start;`（或對應的 IF 敘述）。",
      "check_scenario": {
        "steps": [
          { "name": "初始關閉", "cycles": 1, "expect": { "motor": false } },
          { "name": "按啟動", "set": { "start": true }, "expect": { "motor": true } }
        ]
      }
    },
    {
      "id": "s2",
      "title": "第 2 步：加入自保持迴路",
      "concept": "啟動按鈕放開後，靠馬達自身狀態並聯維持導通（Self-Latch）。",
      "instruction_ld": "對 start 接點建立並聯分支，放入 motor 常開接點（NO）。",
      "instruction_st": "將條件改成 `start OR motor`。",
      "check_scenario": {
        "steps": [
          { "name": "按啟動", "set": { "start": true }, "cycles": 1 },
          { "name": "放開啟動仍保持運轉", "set": { "start": false }, "cycles": 3, "expect": { "motor": true } }
        ]
      }
    },
    {
      "id": "s3",
      "title": "第 3 步：加入停止按鈕（停止優先）",
      "concept": "停止常閉接點必須串聯在自保持群組外側，同時按啟動與停止時馬達才能停下。",
      "instruction_ld": "在並聯群組右側串聯 stop 的常閉接點（NC）。",
      "instruction_st": "在 `(start OR motor)` 後面串接 `AND NOT stop`。",
      "check_scenario": {
        "invariants": [
          { "name": "停止按下時馬達不得運轉", "expr": "NOT (motor AND stop)" }
        ],
        "steps": [
          { "name": "啟動", "set": { "start": true }, "expect": { "motor": true } },
          { "name": "啟動停止同時按", "set": { "start": true, "stop": true }, "cycles": 2, "expect": { "motor": false } }
        ]
      }
    },
    {
      "id": "s4",
      "title": "第 4 步：補上過載栓鎖與復歸",
      "concept": "過載跳脫時立即切斷馬達並鎖定故障燈，且過載解除後才能按 reset 清除。",
      "instruction_ld": "新增 Rung 處理 fault_lamp（SET/RESET），並在馬達迴路串聯 fault_lamp 常閉接點。",
      "instruction_st": "先寫 `IF overload THEN fault_lamp := TRUE; ELSIF reset THEN fault_lamp := FALSE; END_IF;`，再於馬達條件補上 `AND NOT fault_lamp`。",
      "check_scenario": "scenario.json"
    }
  ],
  "full_scenario": "scenario.json",
  "checks": {
    "forbid_double_coil": true,
    "require_safety_lint_clean": true
  },
  "ai_tutor_enabled": true
}
```

---

## 4. 2D 虛擬機台互動元件清單（SVG）

> 這份清單是早期的規劃。現在題庫裡每一題都有自己的 2.5D 機台（`frontend/src/iso/rigs/`），自由沙盒用照點位表擺設備的實習台（`rigs/bench.ts`）；題庫資料裡的 `widget` 欄位還在，但畫面已經不使用。

| 元件 ID | 適用範例 | 互動輸入 | 動畫輸出 |
|---|---|---|---|
| `io_panel` | 所有題目與沙盒 | 瞬動按鈕(NO/NC)、切換開關、滑桿 | 指示燈 LED、數值錶 |
| `motor_panel` | `G0-03`, `B-01`, `B-02`, `B-03`, `B-04` | 啟動、停止、急停蘑菇頭(NC)、過載、復歸 | 馬達正/逆轉動畫、故障燈、接觸器閉合 |
| `traffic_light` | `BM-04` | 夜間模式開關 | 雙向紅/黃/綠燈號 |
| `water_tank` | `BM-05`, `BM-12`, `BM-19`, `BM-21` | 手動進放水滑桿、感測器故障 | 水位升降、進水閥/泵浦、高低警報 |
| `stack_light` | `BM-08`, `BM-23` | 警報觸發、確認/靜音 | 三色塔燈閃爍、蜂鳴器波紋 |
| `conveyor_box` | `B-06`, `BM-06`, `BM-22`, `BM-24` | 物件進入、金屬感測、卡料 | 輸送帶移動與箱子計數 |
| `cylinder_ab` | `BM-16`, `BM-28` | 啟動、單次/連續 | A/B 氣壓缸伸出/縮回與極限燈 |

---

## 5. 新手友善中文錯誤翻譯對照表（`errorHintsZh`）

| 底層訊息 / 情境 | 教學顯示訊息 | 排查建議 |
|---|---|---|
| `undeclared variable X` | 找不到變數 `X` | 自動比對拼字相似度（例：`motr` →「是不是想打 `motor`？」） |
| `TON/TOF/TP called inside IF` | 計時器被放進 `IF` 判斷內 | 解釋條件為假時不會歸零，並示範移出改寫 `IN := cond` |
| `R_TRIG/F_TRIG called inside IF` | 邊緣偵測被放進 `IF` 內 | 解釋漏掃描會無法偵測上升緣 |
| `LD-W01 Double coil` | 偵測到雙線圈輸出 | 同步高亮兩個衝突 Rung，說明覆蓋現象 |
| `invariant violated` | 違反安全條件（第 N 週期） | 引導使用「單步掃描」觀察該週期能流 |
| `WHILE/FOR exceeded limit` | 單一週期迴圈過多 | 說明 PLC 固定掃描週期概念，避免無窮迴圈 |
