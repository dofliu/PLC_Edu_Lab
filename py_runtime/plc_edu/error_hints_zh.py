"""Beginner-friendly Traditional Chinese error translator for PLC Edu Lab."""

from __future__ import annotations

import difflib
import re
from typing import Any


def translate_issue(issue: dict[str, Any], known_vars: list[str] | None = None) -> dict[str, Any]:
    """Attach zh_msg and zh_hint to a plc_st Issue dict without losing original text."""
    msg = str(issue.get("msg") or "")
    severity = str(issue.get("severity") or "error")
    zh_msg = msg
    zh_hint = ""

    m_undef = re.search(r"undeclared variable\s+([A-Za-z_][A-Za-z0-9_]*)", msg, re.I)
    if m_undef:
        name = m_undef.group(1)
        zh_msg = f"找不到變數 `{name}`（尚未宣告）。"
        if known_vars:
            close = difflib.get_close_matches(name, known_vars, n=2, cutoff=0.6)
            if close:
                zh_hint = f"你是不是想輸入 `{'` 或 `'.join(close)}`？或先在 VAR 區宣告 `{name}`。"
            else:
                zh_hint = "請檢查拼字大小寫，或先在 VAR_INPUT / VAR_OUTPUT / VAR 區宣告這個變數。"
        else:
            zh_hint = "請確認是否忘了在變數宣告區宣告這個名稱。"
    elif re.search(r"arithmetic\s+.+\s+on\s+BOOL", msg, re.I):
        zh_msg = "不能對布林（BOOL）變數做加減乘除算術運算。"
        zh_hint = "BOOL 只能使用 AND / OR / NOT；若要計數或比較數值，請改用 INT / DINT 或 CTU 計數器。"
    elif re.search(r"type mismatch|incompatible type", msg, re.I):
        zh_msg = f"資料型別不相容：{msg}"
        zh_hint = "確認左右兩邊是否為相同型別（例如 BOOL 不可直接指派給 INT，時間請寫 T#1s）。"
    elif re.search(r"(TON|TOF|TP).*inside\s+(IF|CASE|FOR|WHILE)|conditional.*(TON|TOF|TP)", msg, re.I):
        zh_msg = "計時器（TON/TOF/TP）被放在條件分支裡面！"
        zh_hint = "當條件變為 FALSE 時計時器不會被呼叫，無法正常歸零或計時。請把它移到 IF 外面，改把條件寫在 IN := ...。"
    elif re.search(r"(R_TRIG|F_TRIG).*inside\s+(IF|CASE|FOR|WHILE)|conditional.*(R_TRIG|F_TRIG)", msg, re.I):
        zh_msg = "邊緣偵測（R_TRIG/F_TRIG）被放在條件分支裡面！"
        zh_hint = "漏掃描會導致錯過上升緣或下降緣，請移到 IF 外面無條件呼叫，並把條件寫在 CLK := ...。"
    elif re.search(r"missing ';'|expected ';'|semicolon", msg, re.I):
        zh_msg = "缺少分號 `;`。"
        zh_hint = "在 IEC 61131-3 ST 中，每條敘述與 END_IF; / END_CASE; 結尾都要加上分號 `;`。"
    elif re.search(r"expected\s+END_PROGRAM", msg, re.I):
        zh_msg = "找不到程式結尾 `END_PROGRAM`。"
        zh_hint = "請檢查 IF/END_IF、CASE/END_CASE 是否成對關閉，以及最後是否有 `END_PROGRAM`。"
    elif re.search(r"exceeded iteration limit", msg, re.I):
        zh_msg = "單一掃描週期內的迴圈次數過多，已安全停止。"
        zh_hint = "PLC 必須在固定掃描週期內跑完程式，不要用 WHILE 等待外部按鈕變化。"
    elif re.search(r"division by zero", msg, re.I):
        zh_msg = "發生除以零錯誤。"
        zh_hint = "在除法運算前先用 IF divisor <> 0 THEN ... 保護。"
    elif re.search(r"assign.*input|read-only|constant", msg, re.I):
        zh_msg = "不可以修改輸入（VAR_INPUT）或常數（CONSTANT）。"
        zh_hint = "輸出結果請指派給 VAR_OUTPUT 或內部暫存變數 VAR。"
    elif re.search(r"dead branch|unreachable", msg, re.I):
        zh_msg = f"偵測到永遠不會執行的分支：{msg}"
        zh_hint = "檢查 CASE 或 IF 條件是否重複，或前面的條件已經涵蓋全部情況。"
    elif re.search(r"safety.*default|NC.*TRUE", msg, re.I):
        zh_msg = f"工控安全提醒：{msg}"
        zh_hint = "提醒：真實工廠的急停與高風險防護須由認證安全繼電器 / 安全 PLC 負責。"
    elif severity == "warning":
        zh_hint = "雖可模擬執行，但建議修正以符合 IEC 61131-3 標準與工控安全習慣。"

    return {
        **issue,
        "zh_msg": zh_msg,
        "zh_hint": zh_hint,
    }
