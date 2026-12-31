"""把 plc_st 編譯器的英文訊息翻成初學者看得懂的中文，並說明怎麼改。

規則要對著引擎真正輸出的文字寫；tests/test_error_hints.py 用真的編譯器驗證每一種常見錯誤。
"""

from __future__ import annotations

import difflib
import re
from collections.abc import Callable
from typing import Any
from .i18n import tr

Text = tuple[str, str]
IDENT = re.compile(r"[A-Za-z_][A-Za-z0-9_]*")

# 程式碼裡不能用的全形符號 → 半形
FULLWIDTH = {
    "；": ";", "：": ":", "，": ",", "（": "(", "）": ")", "＝": "=", "．": ".", "。": ".", "＃": "#",
    "＋": "+", "－": "-", "＊": "*", "／": "/", "＜": "<", "＞": ">", "‘": "'", "’": "'", "“": "'", "”": "'", "　": tr("空白"),
}
CLOSERS = {
    "END_PROGRAM": tr("前面有 `IF`、`CASE` 或迴圈還沒結束。"),
    "END_IF": tr("這個 `END_IF` 找不到對應的 `IF`。"),
    "END_CASE": tr("這個 `END_CASE` 找不到對應的 `CASE`。"),
    "ELSE": tr("這個 `ELSE` 找不到對應的 `IF`。"),
    "ELSIF": tr("這個 `ELSIF` 找不到對應的 `IF`。"),
    "THEN": tr("這個 `THEN` 前面沒有 `IF`。"),
}
COLON_TYPES = tr("BOOL 只有 TRUE 和 FALSE，數字用 INT，時間寫成 `T#2s`。兩邊的型別要一樣。")


def _shown(token: str) -> str:
    return tr("程式結尾") if token in ("", "eof", "None") else f"`{token}`"


def _undeclared(m: re.Match[str], known: list[str], _line: str) -> Text:
    name = m[1]
    close = difflib.get_close_matches(name, known, n=2, cutoff=0.6)
    if close:
        return tr("找不到變數 `{0}`。", name), tr("是不是想打 `{0}`？如果是新變數，先在 VAR 區宣告。", tr("` 或 `").join(close))
    return tr("找不到變數 `{0}`。", name), tr("檢查有沒有拼錯，或先在 VAR 區宣告這個變數。")


def _missing_semicolon(m: re.Match[str], _known: list[str], line: str) -> Text:
    token = m[1]
    if token == ")":
        return tr("多了一個右括號 `)`。"), tr("左括號和右括號的數量要一樣。")
    if token == "=":
        return tr("這裡不能用 `=`。"), tr("給值要寫 `:=`；`=` 只用在 IF 條件裡比較兩個值。")
    if IDENT.fullmatch(token) and not line.strip().upper().startswith(token.upper()):
        return tr("`{0}` 前面少了東西。", token), tr("兩個條件之間要寫 `AND` 或 `OR`；如果前一句已經寫完，補上分號 `;`。")
    return tr("{0} 前面那一句少了分號 `;`。", _shown(token)), tr("每一句的結尾都要有分號，通常是上一行漏打。")


def _bad_token(m: re.Match[str], _known: list[str], line: str) -> Text:
    token = m[1]
    if token == "AND" and "&" in line:
        return tr("「而且」不能寫成 `&&`。"), tr("ST 的「而且」是 `AND`，「或者」是 `OR`。")
    if token == "=" and "==" in line:
        return tr("比較不能寫成 `==`。"), tr("ST 比較是否相等只用一個等號，例如 `cnt = 3`。")
    if token in (";", ")", "THEN", "DO"):
        return tr("{0} 前面少了東西。", _shown(token)), tr("運算子後面要接變數或數值，例如 `start AND stop`。")
    return tr("這裡不應該出現 {0}。", _shown(token)), tr("看看前面是不是少了變數、括號或分號。")


def _bad_char(m: re.Match[str], _known: list[str], _line: str) -> Text:
    ch = m[1]
    if ch in FULLWIDTH:
        return tr("`{0}` 是全形符號，程式看不懂。", ch), tr("切換成英文輸入法，改打半形的 `{0}`。", FULLWIDTH[ch]) if ch != "　" else tr("把全形空白刪掉，改打一般空白。")
    if ch == "!":
        return tr("「相反」不能寫成 `!`。"), tr("ST 的「相反」是 `NOT`，例如 `NOT stop`；不等於是 `<>`。")
    if ch == "|":
        return tr("「或者」不能寫成 `||`。"), tr("ST 的「或者」是 `OR`，「而且」是 `AND`。")
    if ch in "{}":
        return tr("ST 不用大括號 `{0}`。", ch), tr("IF 用 `THEN` 開始、`END_IF;` 結束。")
    if ch == '"':
        return tr("文字不能用雙引號。"), tr("ST 的文字用單引號，例如 `'OK'`。")
    return tr("程式裡不能有 `{0}` 這個字。", ch), tr("中文只能寫在註解裡，註解用 `(* *)` 或 `//`。")


def _bad_keyword(m: re.Match[str], _known: list[str], _line: str) -> Text:
    word = m[1].upper()
    if word.startswith("VAR"):
        return tr("變數宣告要放在程式前面。"), tr("把 `{0}` 到 `END_VAR` 這一段，移到第一句程式之前。", word)
    if word == "END_PROGRAM":
        return CLOSERS[word], tr("每個 `IF` 都要有一個 `END_IF;`。「否則如果」寫成一個字 `ELSIF`，寫成 `ELSE IF` 會多一個 `IF`。")
    return CLOSERS.get(word, tr("`{0}` 不能放在這裡。", word)), tr("檢查前面的 `IF`、`THEN`、`END_IF;` 有沒有成對，或是上一句少了分號。")


def _expected(m: re.Match[str], _known: list[str], line: str) -> Text:
    want, token = m[1], m[2]
    if want == ")":
        return tr("少了右括號 `)`。"), tr("左括號和右括號的數量要一樣。")
    if want == "THEN":
        return tr("IF 的條件後面少了 `THEN`。"), tr("寫成 `IF 條件 THEN`，最後用 `END_IF;` 結束。")
    if want == "eof":
        return tr("`END_PROGRAM` 後面還有程式。"), tr("`END_PROGRAM` 要放在最後一行，把後面的程式移到它前面。")
    if want == "," and re.search(r":=\s*\d+\s*(ms|s|m|h)\b", line, re.I):
        return tr("時間要加上 `T#`。"), tr("例如 2 秒寫成 `T#2s`，500 毫秒寫成 `T#500ms`。")
    if want == "id" and token == "(":
        return tr("這裡的括號讀不懂。"), tr("如果是註解，檢查有沒有用 `*)` 結尾。")
    if want == "id":
        return tr("這裡要有一個名稱，卻看到 {0}。", _shown(token)), tr("變數名稱用英文字母開頭，不能和 `IF`、`TON` 這類保留字相同。")
    return tr("這裡少了 `{0}`，卻看到 {1}。", want, _shown(token)), tr("看看這一行和上一行有沒有漏打。")


def _mismatch(m: re.Match[str], _known: list[str], _line: str) -> Text:
    src, dst = m[1].upper(), m[2].upper()
    if src in {"TON", "TOF", "TP", "CTU", "CTD", "CTUD", "R_TRIG", "F_TRIG", "RS", "SR"}:
        pin = "Q1" if src in {"RS", "SR"} else "Q"
        return tr("功能塊 {0} 不能直接當成 {1} 使用。", src, dst), tr("要取它的輸出，例如 `名稱.{0}`。", pin)
    return tr("型別不同：{0} 不能放進 {1}。", src, dst), COLON_TYPES


Rule = tuple[str, Callable[[re.Match[str], list[str], str], Text] | Text]

RULES: list[Rule] = [
    (r"undeclared variable\s+([A-Za-z_]\w*)", _undeclared),
    # 語法
    (r"expected ;, got '?([^']*)'?$", _missing_semicolon),
    (r"unexpected token '(.*)'$", _bad_token),
    (r"unexpected character '(.*)'$", _bad_char),
    (r"unexpected character \"(.*)\"$", (tr("單引號沒有成對。"), tr("文字的前後都要有單引號，例如 `'OK'`。"))),
    (r"unexpected keyword (\w+)", _bad_keyword),
    (r"expected := or \( after (\S+)", lambda m, _k, _l: (tr("`{0}` 後面要接 `:=`。", m[1]), tr("給值要寫成 `{0} := …;`；`=` 只用在 IF 條件裡比較兩個值。", m[1]))),
    (r"has no END_PROGRAM", (tr("找不到程式結尾 `END_PROGRAM`。"), tr("在最後一行補上 `END_PROGRAM`。"))),
    (r"END_PROGRAM without a PROGRAM", (tr("少了程式開頭。"), tr("第一行要寫 `PROGRAM 名稱`。"))),
    (r"expected a variable name or END_VAR", (tr("變數區少了 `END_VAR`。"), tr("每一段 `VAR` 都要用 `END_VAR` 結束，再開始下一段。"))),
    (r"expected (\S+), got '?([^']*)'?$", _expected),
    # 型別與用法
    (r"arithmetic\s+.+\s+on\s+BOOL", (tr("BOOL 不能做加減乘除。"), tr("BOOL 用 `AND`、`OR`、`NOT`；要計數就用 INT 或計數器 CTU。"))),
    (r"type mismatch:\s*(\w+).*\bto\s+(\w+)", _mismatch),
    (r"operator (\S+) mixes BOOL and (\w+)", lambda m, _k, _l: (tr("`{0}` 的一邊是 BOOL，另一邊是 {1}。", m[1], m[2]), tr("數字要先比較才會變成條件，例如 `cnt > 0`。"))),
    (r"operator (\S+) (?:applied to|compares|not allowed)", lambda m, _k, _l: (tr("`{0}` 兩邊的型別不能這樣運算。", m[1]), COLON_TYPES)),
    (r"(\w+) has no input (\w+)", lambda m, _k, _l: (tr("{0} 沒有叫做 `{1}` 的輸入。", m[1], m[2]), tr("計時器的輸入是 `IN` 和 `PT`，計數器是 `CU`、`R` 和 `PV`。"))),
    (r"(\w+) (?:is \w+, )?has no member (\w+)", lambda m, _k, _l: (tr("`{0}` 沒有 `{1}` 可以讀。", m[1], m[2]), tr("計時器的輸出是 `Q` 和 `ET`，計數器是 `Q` 和 `CV`。"))),
    (r"unknown function (\w+)", lambda m, _k, _l: (tr("沒有叫做 `{0}` 的函式。", m[1]), tr("如果它是計時器或計數器，先在 VAR 區宣告一個名稱，再用那個名稱呼叫。"))),
    (r"duplicate declaration (\w+)", lambda m, _k, _l: (tr("`{0}` 宣告了兩次。", m[1]), tr("同一個名稱只能宣告一次，刪掉其中一個。"))),
    (r"write to CONSTANT (\w+)", lambda m, _k, _l: (tr("`{0}` 是常數，不能改。", m[1]), tr("把結果放到輸出或 VAR 區的變數。"))),
    (r"write to input variable (\w+)", lambda m, _k, _l: (tr("`{0}` 是輸入，不應該由程式改它。", m[1]), tr("輸入由按鈕和感測器決定。把結果放到輸出或 VAR 區的變數。"))),
    # 寫法提醒
    (r"(\w+) without ';'", lambda m, _k, _l: (tr("`{0}` 後面少了分號 `;`。", m[1]), tr("寫成 `{0};`。這裡還能執行，換到別家的軟體可能就不行。", m[1]))),
    (r"(TON|TOF|TP)\b.*(?:inside|conditional)|conditional.*(TON|TOF|TP)", (tr("計時器放在條件分支裡面。"), tr("條件變成 FALSE 時計時器不會被呼叫，也就不會歸零。把它移到 IF 外面，條件寫在 `IN := …`。"))),
    (r"(R_TRIG|F_TRIG)\b.*(?:inside|conditional)|conditional.*(R_TRIG|F_TRIG)", (tr("邊緣偵測放在條件分支裡面。"), tr("少掃描一次就可能漏掉按下的瞬間。把它移到 IF 外面，條件寫在 `CLK := …`。"))),
    (r"dead branch|unreachable|can never run", (tr("有一段程式永遠不會執行。"), tr("檢查 IF 或 CASE 的條件有沒有重複，或前面的條件已經包含它。"))),
    # 執行時
    (r"exceeded iteration limit", (tr("一次掃描裡的迴圈跑太多次，已經停止。"), tr("PLC 要在一次掃描內跑完程式，不要用 WHILE 等按鈕。"))),
    (r"division by zero", (tr("除以零了。"), tr("先用 IF 確認除數不是 0，再做除法。"))),
]


def missing_point(error: str, declared: list[str], points: list[str]) -> tuple[str, str] | None:
    """情境測試要設定或檢查的點位不在程式裡：引擎只說 unknown variable，這裡說清楚少了哪一個、怎麼補。

    declared 是程式宣告成輸入或輸出的名稱，points 是題目的點位。
    宣告了、卻不在點位表裡的名稱，才可能是改過名字的點位；題目的其他點位和內部變數都不能拿來猜。
    回傳（點位名稱, 說明）；不是這種錯誤就回傳 None。
    """
    m = re.search(r"unknown variable\s+([A-Za-z_]\w*)", error)
    if not m:
        return None
    name = m[1]
    taken = {p.lower() for p in points}
    spare = {d.lower(): d for d in declared if d.lower() not in taken}
    close = difflib.get_close_matches(name.lower(), list(spare), n=1, cutoff=0.6)
    if close:
        return name, tr("你的程式裡沒有點位 `{0}`，測試要用到它。你宣告了 `{1}`；如果是同一個點位，把程式裡的 `{1}` 都改成 `{0}`。", name, spare[close[0]])
    return name, tr("你的程式裡沒有點位 `{0}`，測試要用到它。照點位表在 VAR 區宣告它，名稱要一模一樣。", name)


def translate_issue(issue: dict[str, Any], known_vars: list[str] | None = None, source_line: str = "") -> dict[str, Any]:
    """Attach zh_msg and zh_hint to a plc_st Issue dict without losing original text."""
    msg = str(issue.get("msg") or "")
    zh_msg, zh_hint = msg, ""
    for pattern, answer in RULES:
        m = re.search(pattern, msg, re.I)
        if m:
            zh_msg, zh_hint = answer(m, known_vars or [], source_line) if callable(answer) else answer
            break
    else:
        if str(issue.get("severity") or "error") == "warning":
            zh_hint = tr("程式還能執行，但換到真正的 PLC 可能會有問題。")
    return {**issue, "zh_msg": zh_msg, "zh_hint": zh_hint}
