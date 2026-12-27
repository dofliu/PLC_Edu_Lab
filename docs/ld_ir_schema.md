# IEC 61131-3 Ladder JSON IR v1 規格（`docs/ld_ir_schema.md`）

## 1. 設計目標

本文件定義 **PLC Edu Lab** 用於儲存、編輯、驗證與編譯階梯圖（Ladder Diagram, LD）的 JSON 中間表示法（IR v1）。

1. **貼合 IEC 61131-3 標準**：接點、線圈與功能塊（`TON`/`TOF`/`TP`/`CTU`/`CTD`/`CTUD`/`RS`/`SR`）命名與接腳皆遵循 IEC 61131-3。
2. **串並聯樹狀結構（Series-Parallel Tree）**：由左至右、有向無環，涵蓋 95% 以上大學部教學場景，避免不合法的反向能流或橋式迴路。
3. **確定性編譯至 ST**：每一份合法 LD JSON IR 都能唯一轉換為可讀的 IEC ST 程式碼，並額外產出含能流探針（`__pf_*`）的執行版 ST 與行號 Source Map。

---

## 2. 頂層結構

```json
{
  "schema_version": 1,
  "program": "MotorStartStop",
  "variables": [
    {
      "name": "start",
      "type": "BOOL",
      "dir": "VAR_INPUT",
      "init": null,
      "retain": false,
      "comment": "啟動按鈕 (NO)"
    }
  ],
  "rungs": [ ]
}
```

### 欄位約束
- `schema_version`：固定為整數 `1`。
- `program`：合法 IEC 識別字（`^[A-Za-z_][A-Za-z0-9_]*$`，且不可為 ST 保留字）。
- `variables[]`：
  - `dir`：`VAR_INPUT` | `VAR_OUTPUT` | `VAR_IN_OUT` | `VAR` | `VAR_CONSTANT`
  - `type`：`BOOL`、`INT`、`DINT`、`REAL`、`TIME`、`TON`、`TOF`、`TP`、`CTU`、`CTD`、`CTUD`、`RS`、`SR`（Phase 2 可擴充列舉/陣列）
  - `retain`：布林值，對應 `VAR RETAIN`（僅限 `VAR` / `VAR_OUTPUT`）。
  - `init`：選用初始值（`string | number | boolean | null`，如 `"T#3s"` 或 `0`）。
- `rungs[]`：有序陣列，依陣列順序由上而下執行；每個 Rung 必須有唯一 `id`（建議 `r1`, `r2`, ...）。

---

## 3. Rung 與節點型別定義

```ts
export interface Rung {
  id: string;
  comment?: string;
  logic: LogicNode;       // 左側能流邏輯樹 (若為常通電源軌，使用 { kind: "true" })
  outputs: OutputNode[];  // 右側一或多個並聯輸出動作
}

export type LogicNode =
  | { kind: "true" }
  | { kind: "series"; id?: string; items: LogicNode[] }
  | { kind: "parallel"; id?: string; branches: LogicNode[] }
  | { kind: "contact"; id: string; op: "NO" | "NC" | "P" | "N"; var: string }
  | {
      kind: "compare";    // Phase 2
      id: string;
      op: "EQ" | "NE" | "GT" | "GE" | "LT" | "LE";
      left: string;       // 變數名或字面值
      right: string;
    };

export type OutputNode =
  | { kind: "coil"; id: string; op: "NORMAL" | "NEG" | "SET" | "RESET"; var: string }
  | {
      kind: "fb";
      id: string;
      fb_type: "TON" | "TOF" | "TP" | "CTU" | "CTD" | "CTUD" | "RS" | "SR";
      instance: string;               // 必須在 variables[] 宣告為對應 FB 型別
      params: Record<string, string>; // 如 { "PT": "T#3s" } 或 { "PV": "10", "R": "rst" }
      eno_outputs?: OutputNode[];     // 接在 Q / ENO 右側的串聯輸出
      et_bind?: string;               // 選用：將 ET / CV 輸出綁定至變數
    }
  | {
      kind: "box";        // Phase 2: MOVE / ADD / SUB / MUL / DIV / LIMIT
      id: string;
      op: "MOVE" | "ADD" | "SUB" | "MUL" | "DIV" | "LIMIT";
      inputs: Record<string, string>;
      output: string;
      eno_outputs?: OutputNode[];
    };
```

> **提示**：禁止在變數名稱與內部保留前綴 `__pf_`、`__rtrig_`、`__ftrig_`、`__pwr_` 衝突；驗證器會阻擋學生使用 `__` 開頭的變數名稱。

---

## 4. 驗證規則與教學警告

在編譯成 ST 之前，`ldValidator` 執行以下確定性檢查：

| 代碼 | 嚴重度 | 規則說明 | 教學訊息方向 |
|---|---|---|---|
| `LD-E01` | error | `contact.var` 或 `coil.var` 未在 `variables[]` 宣告 | 提示點選變數下拉選單或先在點位表新增 |
| `LD-E02` | error | 接點/線圈變數型別不是 `BOOL` | 說明布林接點只能接 `BOOL`；數值請用比較方塊 |
| `LD-E03` | error | `fb.instance` 未宣告或型別與 `fb_type` 不符 | 提醒 `TON` 實例必須先宣告為 `TON` 型別 |
| `LD-E04` | error | 寫入 `VAR_INPUT` 或 `VAR_CONSTANT` | 說明輸入按鈕與常數只能讀取，不能接線圈 |
| `LD-E05` | error | 空的 `series.items`、`parallel.branches` 或 `outputs` | 標記不完整的 Rung 位置 |
| `LD-E06` | error | `TIME` 參數格式不合法（例如把 `T#3s` 寫成 `3`） | 示範標準 IEC 時間格式 `T#500ms` / `T#3s` |
| `LD-W01` | warning | **雙線圈輸出（Double-Coil）**：同一變數被 ≥ 2 個 `NORMAL` / `NEG` 線圈寫入 | 高亮兩個 Rung，解說「後者會覆蓋前者」 |
| `LD-W02` | warning | 同一變數同時使用 `NORMAL` 線圈與 `SET`/`RESET` 線圈 | 提醒避免混用一般線圈與置位/復位 |
| `LD-W03` | warning | 使用 `SET` 但整個程式找不到對應的 `RESET` | 提醒「置位後可能永遠無法解除」 |
| `LD-W04` | warning | `P`/`N` 邊緣接點位於並聯分支中且共享同一訊號 | 說明編譯器會為每個 `P`/`N` 配置獨立觸發實例 |

---

## 5. LD → ST 編譯規則

### 5.1 基礎接點與線圈對照

| LD 元件 | 乾淨展示 ST | 說明 |
|---|---|---|
| `NO` 接點 `a` | `a` | 常開：`a = TRUE` 時導通 |
| `NC` 接點 `a` | `NOT a` | 常閉：`a = FALSE` 時導通 |
| 串聯 `A, B` | `(A AND B)` | 左到右依序串聯 |
| 並聯 `A, B` | `(A OR B)` | 上下分支並聯 |
| `NORMAL` 線圈 `y` | `y := pwr;` | 每次掃描都寫入 |
| `NEG` 線圈 `y` | `y := NOT pwr;` | 反相線圈 |
| `SET` 線圈 `y` | `IF pwr THEN y := TRUE; END_IF;` | 僅能流為 `TRUE` 時置位 |
| `RESET` 線圈 `y` | `IF pwr THEN y := FALSE; END_IF;` | 僅能流為 `TRUE` 時復位 |

### 5.2 正/負緣接點（`P` / `N`）的關鍵編譯規則

**絕對不能**把 `R_TRIG` 寫在 `IF` 裡面！編譯器會在該 Rung 最前端（宣告自動產生的隱藏變數 `__rtrig_<rungId>_<nodeId> : R_TRIG;`）**無條件呼叫**：

```st
(* Rung 3 偵測 start 上升緣 *)
__rtrig_r3_n1(CLK := start);
(* 再將 __rtrig_r3_n1.Q 作為該接點在邏輯樹中的布林值 *)
__pwr_r3 := (__rtrig_r3_n1.Q AND NOT stop);
IF __pwr_r3 THEN
  pulse_cnt := pulse_cnt + 1;
END_IF;
```

### 5.3 功能塊（`TON` / `TOF` / `TP` / `CTU` / `RS` / `SR`）編譯規則

一律無條件以能流變數呼叫對應 FB 接腳：

- **`TON` / `TOF` / `TP`**：
  ```st
  t_delay(IN := __pwr_r2, PT := T#3s);
  (* 若有 eno_outputs，以其 .Q 作為後續能流 *)
  run_lamp := t_delay.Q;
  ```
- **`CTU`**：
  ```st
  c_box(CU := __pwr_r4, R := rst_btn, PV := 10);
  full_lamp := c_box.Q;
  ```
- **`RS` / `SR`**：
  ```st
  latch1(S := __pwr_r5, R1 := rst_btn); (* RS: R1 優先 *)
  motor := latch1.Q1;
  ```

### 5.4 Phase 2 數學與搬移方塊（`ENO` 語意）

只有當能流為 `TRUE` 時才執行賦值與算術（與 IEC 61131-3 `EN`/`ENO` 規則一致，避免未使能時覆蓋數值或除以零）：

```st
IF __pwr_r6 THEN
  target := src_val;
  __eno_r6_b1 := TRUE;
ELSE
  __eno_r6_b1 := FALSE;
END_IF;
```

---

## 6. 能流（Power-Flow）插樁與自保持順序規則

為了在前端將**導通的線段與接點**精確畫成高亮能流，編譯器會另外產出一份**執行版 ST**（對學生隱藏），在宣告區自動補上內部 `BOOL` 變數 `__pf_<id>`：

> [!IMPORTANT]
> **關鍵順序規則**：所有左方邏輯樹的 `__pf_*` 取樣**必須在該 Rung 寫入右側線圈之前執行**！否則自保持迴路在按下停止的該掃描週期，會錯誤顯示成「左側自保持接點已斷開」。

### 完整範例：停止優先馬達自保持

**乾淨展示版 ST（給學生對照）**：
```st
(* Rung 1: 停止優先自保持迴路 *)
motor := (start OR motor) AND NOT stop AND NOT overload;
```

**插樁執行版 ST（送入 `VirtualPLC`）**：
```st
(* === Rung 1 (r1) === *)
__pf_r1_n1 := start;
__pf_r1_n2 := motor;
__pf_r1_b1 := __pf_r1_n1 OR __pf_r1_n2;
__pf_r1_n3 := NOT stop;
__pf_r1_n4 := NOT overload;
__pf_r1_pwr := __pf_r1_b1 AND __pf_r1_n3 AND __pf_r1_n4;
__pf_r1_c1 := __pf_r1_pwr;
motor := __pf_r1_pwr;
```

> **進階限制備註**：`plc_st` 的 `VirtualPLC` 透過 `plc.get(name)` 可直接讀取 `__pf_*`；且在逐 Rung 教學步進模式下，如果後面的 Rung 依賴前面 Rung 剛寫入的同一個線圈變數，編譯器會在每條 Rung 結尾將該當下的 `__pf_*` 值映射回前端，以確保「由上而下、逐 Rung 更新」的動畫完全忠實。

---

## 7. Source Map 規格

`ldToSt()` 回傳物件：

```ts
export interface CompileResult {
  displaySt: string;                        // 給學生閱讀與匯出的乾淨 ST
  instrumentedSt: string;                   // 含 __pf_* 探針的執行版 ST
  pfIds: string[];                          // 所有探針變數清單
  rungToStLines: Record<string, [number, number]>;
  stLineToRung: Record<number, { rungId: string; nodeId?: string }>;
  diagnostics: LdDiagnostic[];              // error / warning (含雙線圈)
}
```

---

## 8. 完整 IR 範例（自保持 + 延時 + 復歸）

```json
{
  "schema_version": 1,
  "program": "MotorDelayDemo",
  "variables": [
    { "name": "start", "type": "BOOL", "dir": "VAR_INPUT", "comment": "啟動按鈕" },
    { "name": "stop", "type": "BOOL", "dir": "VAR_INPUT", "comment": "停止按鈕" },
    { "name": "overload", "type": "BOOL", "dir": "VAR_INPUT", "comment": "過載跳脫" },
    { "name": "reset", "type": "BOOL", "dir": "VAR_INPUT", "comment": "故障復歸" },
    { "name": "motor", "type": "BOOL", "dir": "VAR_OUTPUT", "comment": "馬達接觸器" },
    { "name": "fault_lamp", "type": "BOOL", "dir": "VAR_OUTPUT", "comment": "故障指示燈" },
    { "name": "run_ok_lamp", "type": "BOOL", "dir": "VAR_OUTPUT", "comment": "穩定運轉燈" },
    { "name": "t_stab", "type": "TON", "dir": "VAR", "comment": "運轉確認延時" }
  ],
  "rungs": [
    {
      "id": "r1",
      "comment": "過載栓鎖（SET 優先，過載解除後才可復歸）",
      "logic": { "kind": "contact", "id": "n1", "op": "NO", "var": "overload" },
      "outputs": [
        { "kind": "coil", "id": "c1", "op": "SET", "var": "fault_lamp" }
      ]
    },
    {
      "id": "r2",
      "comment": "過載解除後按下復歸清除故障",
      "logic": {
        "kind": "series",
        "items": [
          { "kind": "contact", "id": "n2", "op": "NO", "var": "reset" },
          { "kind": "contact", "id": "n3", "op": "NC", "var": "overload" }
        ]
      },
      "outputs": [
        { "kind": "coil", "id": "c2", "op": "RESET", "var": "fault_lamp" }
      ]
    },
    {
      "id": "r3",
      "comment": "停止與故障優先之自保持迴路",
      "logic": {
        "kind": "series",
        "items": [
          {
            "kind": "parallel",
            "branches": [
              { "kind": "contact", "id": "n4", "op": "NO", "var": "start" },
              { "kind": "contact", "id": "n5", "op": "NO", "var": "motor" }
            ]
          },
          { "kind": "contact", "id": "n6", "op": "NC", "var": "stop" },
          { "kind": "contact", "id": "n7", "op": "NC", "var": "fault_lamp" }
        ]
      },
      "outputs": [
        { "kind": "coil", "id": "c3", "op": "NORMAL", "var": "motor" }
      ]
    },
    {
      "id": "r4",
      "comment": "馬達運轉滿 2 秒點亮穩定運轉燈",
      "logic": { "kind": "contact", "id": "n8", "op": "NO", "var": "motor" },
      "outputs": [
        {
          "kind": "fb",
          "id": "fb1",
          "fb_type": "TON",
          "instance": "t_stab",
          "params": { "PT": "T#2s" },
          "eno_outputs": [
            { "kind": "coil", "id": "c4", "op": "NORMAL", "var": "run_ok_lamp" }
          ]
        }
      ]
    }
  ]
}
```

---

## 9. ST 子集 → LD 視覺反編譯邊界（Phase 2）

當學生切換至 **ST 編輯模式**並開啟「階梯圖預覽」時，僅針對安全明確的子集進行轉換：

| ST 語法型態 | 轉換結果 |
|---|---|
| `y := expr;`（純 `BOOL` 變數與 `AND` / `OR` / `NOT`） | 直接轉成 `logic` 樹 + `NORMAL` 線圈 |
| `IF cond THEN y := TRUE; ELSE y := FALSE; END_IF;` | 轉成 `cond` → `NORMAL` 線圈 `y` |
| `IF s THEN y := TRUE; ELSIF r THEN y := FALSE; END_IF;` | 拆解為兩條 Rung：`SET`（`s`）與 `RESET`（`r AND NOT s`，忠實保持 `IF`/`ELSIF` 優先順序！） |
| 無條件呼叫 `t1(IN := expr, PT := T#3s);` + `y := t1.Q;` | 轉成 `logic` + `TON` 功能塊 Rung |
| `CASE`、`FOR`、`WHILE`、`REPEAT`、複雜數學/陣列/結構 | **不硬轉**，顯示說明卡：「此區塊適合以結構化文字（ST）表達」 |

> [!TIP]
> 注意 `IF s THEN y := TRUE; ELSIF r THEN y := FALSE; END_IF;` 轉成 LD 時必須在第二條 Rung 補上 `NOT s`，才能精確對應 ST 中 `s` 優先於 `r` 的行為，這也是教學上非常棒的對照案例！
