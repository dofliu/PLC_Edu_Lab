# 統一雙向 IEC 61131-3 Ladder JSON IR v1 規格（`docs/ld_ir_schema.md`）

## 1. 設計目標與既有模組整合

本規格將 **[`PLC_Virtual_Factory`](https://github.com/dofliu/PLC_Virtual_Factory)** 既有的兩支轉換器收斂為**單一規範 IR（Canonical LD IR v1）**：

| 既有檔案（參考來源） | 既有強項 | 整合進 `PLC_Edu_Lab` 的升級重點 |
|---|---|---|
| `backend/virtual_factory/ladder/ld_to_st.py` | 確定性 LD → ST 編譯，支援 NO/NC、AND/OR、TON/TOF/TP/CTU、OUT/S/R | 升級支援完整串並聯樹、雙線圈檢查、`P`/`N` 邊緣接點、`__pf_*` 能流插樁、Source Map |
| `backend/virtual_factory/ladder/st_to_ladder.py` | 直接呼叫 `plc_st.parser.parse()` AST，已正確處理 `IF`/`ELSIF`/`ELSE` 否定優先權與 `CASE` 分支 | 輸出與 `ld_to_st` **完全同一份 Schema v1**，並新增 **`st_block` 保底方塊**，實現 100% 不遺失語意的 `ST ⇄ LD` 雙向轉換 |

---

## 2. 頂層結構（Canonical LD IR v1）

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
  "rungs": []
}
```

### Rung 與節點型別

```ts
export interface Rung {
  id: string;
  comment?: string;
  sourceLines?: [number, number]; // ST → LD 時記錄原 ST 行號區間
  logic: LogicNode;               // 左側能流邏輯樹 (常通使用 { kind: "true" })
  outputs: OutputNode[];          // 右側一或多個並聯輸出
}

export type LogicNode =
  | { kind: "true" }
  | { kind: "series"; id?: string; items: LogicNode[] }
  | { kind: "parallel"; id?: string; branches: LogicNode[] }
  | { kind: "contact"; id: string; op: "NO" | "NC" | "P" | "N"; var: string }
  | {
      kind: "compare";
      id: string;
      op: "EQ" | "NE" | "GT" | "GE" | "LT" | "LE";
      left: string;
      right: string;
    };

export type OutputNode =
  | { kind: "coil"; id: string; op: "NORMAL" | "NEG" | "SET" | "RESET"; var: string }
  | {
      kind: "fb";
      id: string;
      fb_type: "TON" | "TOF" | "TP" | "CTU" | "CTD" | "CTUD" | "RS" | "SR";
      instance: string;
      params: Record<string, string>;
      eno_outputs?: OutputNode[];
      et_bind?: string;
    }
  | {
      kind: "box";
      id: string;
      op: "MOVE" | "ADD" | "SUB" | "MUL" | "DIV" | "LIMIT";
      inputs: Record<string, string>;
      output: string;
      eno_outputs?: OutputNode[];
    }
  | {
      // 保底節點：讓 ST 中的 FOR / WHILE / 複雜公式也能完整留在 Ladder 中並無損編回 ST
      kind: "st_block";
      id: string;
      title: string;
      code: string;
      reads?: string[];
      writes?: string[];
    };
```

> **關鍵價值（`st_block` 保底機制）**：這與西門子 **TIA Portal（LD + SCL Network）** 及 **CODESYS** 的實務概念相同——`LD ⇄ ST` 不會因為某一段用了 `FOR` 迴圈或 `REAL` 運算就轉換失敗或漏掉程式碼！

---

## 3. 驗證規則與教學警告（編譯前即時檢查）

| 代碼 | 嚴重度 | 規則 | 顯示方向 |
|---|---|---|---|
| `LD-E01` | error | 變數未宣告 | 提醒從點位表新增或改選既有變數 |
| `LD-E02` | error | 布林接點/線圈接了非 `BOOL` 變數 | 引導改用比較方塊（`compare`） |
| `LD-E03` | error | FB 實例未宣告或型別不符 | 引導於變數區宣告對應 `TON`/`CTU` |
| `LD-E04` | error | 線圈寫入 `VAR_INPUT` / `VAR_CONSTANT` | 說明輸入點位僅能讀取 |
| `LD-E05` | error | 空串並聯群組或無輸出動作 | 標註未完成的 Rung |
| `LD-E06` | error | `TIME` 格式錯誤（如把 `T#3s` 寫成 `3`） | 示範標準 IEC 格式 `T#500ms` / `T#3s` |
| `LD-W01` | warning | **雙線圈輸出（Double-Coil）**：同一變數被 ≥ 2 個 `NORMAL`/`NEG` 線圈寫入 | 同時高亮衝突的兩個 Rung，解釋覆蓋效應 |
| `LD-W02` | warning | 混用 `NORMAL` 與 `SET`/`RESET` 寫入同一變數 | 建議統一風格避免難以除錯 |
| `LD-W03` | warning | 有 `SET` 但全程式無對應 `RESET` | 提醒「置位後將無法解除」 |

---

## 4. `LD → ST` 編譯與能流插樁規則

### 4.1 乾淨展示版 ST（用於對照與「轉成 ST 開發」）

| LD 元件 | 編譯後 IEC ST |
|---|---|
| `NO` / `NC` | `a` / `NOT a` |
| `series` / `parallel` | `(A AND B)` / `(A OR B)` |
| `NORMAL` / `NEG` 線圈 | `y := pwr;` / `y := NOT pwr;` |
| `SET` / `RESET` 線圈 | `IF pwr THEN y := TRUE; END_IF;` / `IF pwr THEN y := FALSE; END_IF;` |
| `P` / `N` 邊緣接點 | 自動於宣告區補 `__rtrig_<rung>_<node> : R_TRIG;` 並在該 Rung 最前段**無條件呼叫** |
| `TON` / `TOF` / `TP` | `t1(IN := pwr, PT := T#3s);`（無條件呼叫，避免 `safety_lint` 警報） |
| `CTU` / `RS` / `SR` | 對應標準接腳呼叫，並將 `.Q` / `.Q1` 串給 `eno_outputs` |
| `st_block` | 直接輸出原 ST 區塊（若 `logic` 非 `true`，包覆於 `IF pwr THEN ... END_IF;`） |

### 4.2 插樁執行版 ST（`__pf_*` 能流追蹤）

已於 `PLC_ST_Auto` 實測驗證：`__pf_*` 與 `__rtrig_*` 命名完全通過 `checker.check(..., profile="iec")`（0 error / 0 warning）。

> [!IMPORTANT]
> **自保持取樣順序規則**：所有左側接點與分支的 `__pf_*` 探針**必須在該 Rung 寫入右側線圈前取樣**，否則按下停止鈕的那一個掃描週期會錯誤畫成「自保持接點已斷開」。

```st
(* 乾淨展示版 *)
motor := (start OR motor) AND NOT stop AND NOT overload;

(* 插樁執行版 *)
__pf_r1_n1 := start;
__pf_r1_n2 := motor;
__pf_r1_b1 := __pf_r1_n1 OR __pf_r1_n2;
__pf_r1_n3 := NOT stop;
__pf_r1_n4 := NOT overload;
__pf_r1_pwr := __pf_r1_b1 AND __pf_r1_n3 AND __pf_r1_n4;
__pf_r1_c1 := __pf_r1_pwr;
motor := __pf_r1_pwr;
```

---

## 5. `ST → LD` 即時反編譯規則（基於 `plc_st.parser.parse` AST）

直接遍歷 `PLC_ST_Auto` 產生的 JSON-friendly AST dict/tuple（`ast["body"]`）：

| ST AST 節點型態 | 轉換為 LD IR v1 策略 | 無損度 |
|---|---|---|
| `("assign", lhs, ("bool", True/False))` | 條件 → `SET` / `RESET` 線圈 | ✅ 原生可編輯 |
| `("assign", lhs, bool_expr)` | `bool_expr` → `NORMAL` 線圈 | ✅ 原生可編輯 |
| `("assign", lhs, num_expr)` | 條件 → `MOVE` / 算術 `box`（過複雜則 `st_block`） | ✅ 可編輯 / 保底 |
| `("call", fb_inst, args)` | `TON`/`TOF`/`TP`/`CTU`/`CTD`/`CTUD`/`RS`/`SR` 功能塊 Rung | ✅ 原生可編輯 |
| `("if", branches, else_body)` | 沿用 `st_to_ladder.py` 做法：每分支自動串聯前面所有條件之 `NOT`，完整保留 `IF`/`ELSIF`/`ELSE` 優先順序！ | ✅ 原生可編輯 |
| `("if", ...)` 寫入同一布林變數且具 `ELSE FALSE` | 簡化合併成單條 `NORMAL` 線圈 Rung（提升可讀性，標註為等價化簡） | ✅ 原生可編輯 |
| `("case", sel, cases, else_body)` | 每一個狀態標籤轉成 `compare(sel = label)` 作為前置條件 Rung（簡易狀態機可視化） | ⚠ 可檢視；若區塊過長可折疊為 `st_block` |
| `("for", ...)` / `("while", ...)` / `("repeat", ...)` | 轉成 `st_block` 內嵌方塊（保留原文與讀寫變數清單） | ✅ 語意 100% 保留（不可圖形化展開） |

### 雙向轉換 Round-Trip 指標（`lossless`）
`compile.st` 回傳值會清楚告訴前端目前的 ST 轉換屬於哪一級：
- `native`：100% 由標準 LD 接點/線圈/功能塊組成，適合「轉成 Ladder 繼續圖形開發」。
- `hybrid`：部分 Rung 含有 `st_block`（仍可完整執行與轉回 ST！）。

---

## 6. Source Map 規格

```ts
export interface CompileResult {
  displaySt: string;
  instrumentedSt: string;
  pfIds: string[];
  rungToStLines: Record<string, [number, number]>;
  stLineToRung: Record<number, { rungId: string; nodeId?: string }>;
  diagnostics: LdDiagnostic[];
  mode: "native" | "hybrid";
}
```

點選任一 LD Rung 即高亮對應 ST 行區間；ST 游標移至任一行亦同步框選對應的 LD Rung。
