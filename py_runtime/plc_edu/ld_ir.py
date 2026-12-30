"""Canonical IEC 61131-3 Ladder JSON IR v1 validator & diagnostics."""

from __future__ import annotations

import re
from typing import Any
from .i18n import tr

IDENT_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")
TIME_RE = re.compile(r"^(?:T|TIME)#-?(?:\d+(?:\.\d+)?(?:d|h|m|s|ms))+?$", re.IGNORECASE)
# Simpler full IEC TIME matcher supporting T#1h30m5s200ms
TIME_FULL_RE = re.compile(r"^(?:T|TIME)#-?(?:\d+(?:d|h|ms|m|s))+_?$", re.IGNORECASE)

VALID_DIRS = {"VAR_INPUT", "VAR_OUTPUT", "VAR_IN_OUT", "VAR", "VAR_CONSTANT"}
VALID_FB_TYPES = {"TON", "TOF", "TP", "CTU", "CTD", "CTUD", "RS", "SR"}
VALID_CONTACT_OPS = {"NO", "NC", "P", "N"}
VALID_COIL_OPS = {"NORMAL", "NEG", "SET", "RESET"}
VALID_CMP_OPS = {"EQ", "NE", "GT", "GE", "LT", "LE"}
VALID_BOX_OPS = {"MOVE", "ADD", "SUB", "MUL", "DIV", "LIMIT"}

ST_KEYWORDS = {
    "PROGRAM", "END_PROGRAM", "FUNCTION", "END_FUNCTION", "FUNCTION_BLOCK",
    "END_FUNCTION_BLOCK", "VAR", "VAR_INPUT", "VAR_OUTPUT", "VAR_IN_OUT",
    "VAR_GLOBAL", "VAR_CONSTANT", "END_VAR", "RETAIN", "CONSTANT",
    "IF", "THEN", "ELSIF", "ELSE", "END_IF", "CASE", "OF", "END_CASE",
    "FOR", "TO", "BY", "DO", "END_FOR", "WHILE", "END_WHILE", "REPEAT",
    "UNTIL", "END_REPEAT", "AND", "OR", "XOR", "NOT", "MOD", "TRUE", "FALSE",
    "RETURN", "EXIT", "CONTINUE", "TYPE", "END_TYPE", "STRUCT", "END_STRUCT",
}

RESERVED_PREFIXES = ("__pf_", "__rtrig_", "__ftrig_", "__pwr_", "__eno_")


def _diag(
    code: str, severity: str, msg: str, rung_id: str | None = None, node_id: str | None = None, hint: str = ""
) -> dict[str, Any]:
    out: dict[str, Any] = {"code": code, "severity": severity, "msg": msg}
    if hint:
        out["zh_hint"] = hint
    if rung_id:
        out["rung_id"] = rung_id
    if node_id:
        out["node_id"] = node_id
    return out


def _is_time_literal(val: str) -> bool:
    s = str(val).strip()
    if not (s.upper().startswith("T#") or s.upper().startswith("TIME#")):
        return False
    body = s.split("#", 1)[1].lstrip("+-")
    return bool(re.fullmatch(r"(?:\d+(?:\.\d+)?(?:ms|d|h|m|s))_?", body, re.IGNORECASE) or
                re.fullmatch(r"(?:\d+(?:ms|d|h|m|s))+", body, re.IGNORECASE))


def _resolve_var_type(name: str, vmap: dict[str, dict[str, Any]]) -> tuple[str | None, str | None]:
    """Return (dtype_upper, dir) supporting simple FB member access like t1.Q."""
    if "." in name:
        base, member = name.split(".", 1)
        bv = vmap.get(base.lower())
        if not bv:
            return None, None
        bt = str(bv.get("type", "")).upper()
        ml = member.lower()
        if bt in {"TON", "TOF", "TP"}:
            if ml in {"q", "in"}:
                return "BOOL", "VAR_OUTPUT"
            if ml in {"et", "pt"}:
                return "TIME", "VAR_OUTPUT"
        elif bt in {"CTU", "CTD", "CTUD"}:
            if ml in {"q", "qu", "qd"}:
                return "BOOL", "VAR_OUTPUT"
            if ml in {"cv", "pv"}:
                return "INT", "VAR_OUTPUT"
        elif bt in {"RS", "SR"}:
            if ml in {"q1"}:
                return "BOOL", "VAR_OUTPUT"
        return "UNKNOWN", bv.get("dir")
    v = vmap.get(name.lower())
    if not v:
        return None, None
    return str(v.get("type", "")).upper(), str(v.get("dir", "VAR")).upper()


def validate_ld_ir(ld_ir: dict[str, Any]) -> list[dict[str, Any]]:
    """Validate LD JSON IR v1 and emit structured error/warning diagnostics."""
    diags: list[dict[str, Any]] = []
    if not isinstance(ld_ir, dict):
        return [_diag("LD-E00", "error", tr("LD IR 格式錯誤：頂層必須是 JSON 物件。"))]

    prog = str(ld_ir.get("program", "")).strip()
    if not IDENT_RE.match(prog) or prog.upper() in ST_KEYWORDS:
        diags.append(_diag("LD-E00", "error", tr("程式名稱 `{0}` 不是合法的 IEC 識別字或與保留字衝突。", prog)))

    variables = ld_ir.get("variables")
    if not isinstance(variables, list):
        variables = []
        diags.append(_diag("LD-E00", "error", tr("variables 欄位必須是陣列。")))

    vmap: dict[str, dict[str, Any]] = {}
    for v in variables:
        name = str(v.get("name", "")).strip()
        vdir = str(v.get("dir", "VAR")).upper()
        vtype = str(v.get("type", "BOOL")).upper()
        if not IDENT_RE.match(name) or name.upper() in ST_KEYWORDS:
            diags.append(_diag("LD-E01", "error", tr("變數名稱 `{0}` 不合法或為 ST 保留字。", name)))
            continue
        if any(name.lower().startswith(p) for p in RESERVED_PREFIXES):
            diags.append(_diag("LD-E01", "error", tr("變數名稱 `{0}` 不可使用系統保留前綴（__pf_ / __rtrig_ 等）。", name)))
            continue
        if name.lower() in vmap:
            diags.append(_diag("LD-E01", "error", tr("變數 `{0}` 重複宣告。", name)))
            continue
        if vdir not in VALID_DIRS:
            diags.append(_diag("LD-E01", "error", tr("變數 `{0}` 的區段 `{1}` 不合法。", name, vdir)))
        if vtype == "TIME" and v.get("init") not in (None, "") and not _is_time_literal(str(v["init"])):
            diags.append(_diag("LD-E06", "error", tr("TIME 變數 `{0}` 初始值 `{1}` 格式不合法（請使用如 T#3s 或 T#500ms）。", name, v['init'])))
        vmap[name.lower()] = v

    rungs = ld_ir.get("rungs")
    if not isinstance(rungs, list):
        diags.append(_diag("LD-E00", "error", tr("rungs 欄位必須是陣列。")))
        return diags

    # 學生看到的是畫面上的順序，不是內部編號
    order = {str(rung.get("id", "")): i for i, rung in enumerate(rungs, 1) if isinstance(rung, dict)}

    def at(*rids: str) -> str:
        return tr("第 {0} 條迴路", tr("、").join(str(order.get(r, r)) for r in dict.fromkeys(rids)))

    normal_writes: dict[str, list[str]] = {}
    set_writes: dict[str, list[str]] = {}
    reset_writes: dict[str, list[str]] = {}

    def walk_logic(node: dict[str, Any] | None, rid: str) -> None:
        if not isinstance(node, dict):
            diags.append(_diag("LD-E05", "error", tr("{0} 缺少有效的邏輯節點。", at(rid)), rid))
            return
        kind = node.get("kind")
        nid = str(node.get("id", "")) or None
        if kind == "true":
            return
        if kind == "series":
            items = node.get("items") or []
            if not items:
                diags.append(_diag("LD-E05", "error", tr("{0} 有空的串聯群組。", at(rid)), rid, nid))
            for it in items:
                walk_logic(it, rid)
            return
        if kind == "parallel":
            branches = node.get("branches") or []
            if not branches:
                diags.append(_diag("LD-E05", "error", tr("{0} 有空的並聯群組。", at(rid)), rid, nid))
            for br in branches:
                walk_logic(br, rid)
            return
        if kind == "contact":
            op = str(node.get("op", "NO")).upper()
            vname = str(node.get("var", "")).strip()
            if op not in VALID_CONTACT_OPS:
                diags.append(_diag("LD-E01", "error", tr("不支援的接點類型 `{0}`。", op), rid, nid))
            if not vname:
                diags.append(_diag("LD-E01", "error", tr("{0} 有接點尚未選擇變數。", at(rid)), rid, nid))
                return
            vt, _ = _resolve_var_type(vname, vmap)
            if vt is None:
                diags.append(_diag("LD-E01", "error", tr("接點變數 `{0}` 尚未在變數表宣告。", vname), rid, nid))
            elif vt not in {"BOOL", "UNKNOWN"}:
                diags.append(_diag("LD-E02", "error", tr("接點 `{0}` 型別為 {1}，布林接點只能接 BOOL（數值請改用比較方塊）。", vname, vt), rid, nid))
            return
        if kind == "compare":
            op = str(node.get("op", "EQ")).upper()
            if op not in VALID_CMP_OPS:
                diags.append(_diag("LD-E01", "error", tr("不支援的比較運算子 `{0}`。", op), rid, nid))
            for side in ("left", "right"):
                val = str(node.get(side, "")).strip()
                if not val:
                    diags.append(_diag("LD-E05", "error", tr("{0} 比較方塊缺少 {1} 運算元。", at(rid), side), rid, nid))
            return
        diags.append(_diag("LD-E05", "error", tr("{0} 包含未知邏輯節點類型 `{1}`。", at(rid), kind), rid, nid))

    def walk_outputs(outputs: list[dict[str, Any]], rid: str, allow_empty: bool = False) -> None:
        if not outputs and not allow_empty:
            diags.append(_diag("LD-E05", "error", tr("{0} 尚未加入任何右側輸出（線圈或功能塊）。", at(rid)), rid))
            return
        for out in outputs:
            kind = out.get("kind")
            nid = str(out.get("id", "")) or None
            if kind == "coil":
                op = str(out.get("op", "NORMAL")).upper()
                vname = str(out.get("var", "")).strip()
                if op not in VALID_COIL_OPS:
                    diags.append(_diag("LD-E01", "error", tr("不支援的線圈類型 `{0}`。", op), rid, nid))
                if not vname:
                    diags.append(_diag("LD-E01", "error", tr("{0} 有線圈尚未指定輸出變數。", at(rid)), rid, nid))
                    continue
                vt, vdir = _resolve_var_type(vname, vmap)
                if vt is None:
                    diags.append(_diag("LD-E01", "error", tr("線圈變數 `{0}` 尚未在變數表宣告。", vname), rid, nid))
                else:
                    if vt not in {"BOOL", "UNKNOWN"}:
                        diags.append(_diag("LD-E02", "error", tr("線圈 `{0}` 型別為 {1}，線圈只能寫入 BOOL。", vname, vt), rid, nid))
                    if vdir in {"VAR_INPUT", "VAR_CONSTANT"}:
                        diags.append(_diag("LD-E04", "error", tr("線圈不可寫入 {0} 變數 `{1}`（輸入與常數只能讀取）。", vdir, vname), rid, nid))
                key = vname.lower()
                if op in {"NORMAL", "NEG"}:
                    normal_writes.setdefault(key, []).append(rid)
                elif op == "SET":
                    set_writes.setdefault(key, []).append(rid)
                elif op == "RESET":
                    reset_writes.setdefault(key, []).append(rid)
            elif kind == "fb":
                ftype = str(out.get("fb_type", "")).upper()
                inst = str(out.get("instance", "")).strip()
                if ftype not in VALID_FB_TYPES:
                    diags.append(_diag("LD-E03", "error", tr("不支援的功能塊類型 `{0}`。", ftype), rid, nid))
                if not inst:
                    diags.append(_diag("LD-E03", "error", tr("{0} 的 {1} 尚未指定實例名稱。", at(rid), ftype), rid, nid))
                else:
                    vt, _ = _resolve_var_type(inst, vmap)
                    if vt is None:
                        diags.append(_diag("LD-E03", "error", tr("功能塊實例 `{0}` 尚未在變數表宣告（型別需為 {1}）。", inst, ftype), rid, nid))
                    elif vt != ftype:
                        diags.append(_diag("LD-E03", "error", tr("功能塊實例 `{0}` 型別為 {1}，與方塊類型 {2} 不符。", inst, vt, ftype), rid, nid))
                params = out.get("params") or {}
                if ftype in {"TON", "TOF", "TP"}:
                    pt = str(params.get("PT", "")).strip()
                    if not pt:
                        diags.append(_diag("LD-E06", "error", tr("{0} `{1}` 缺少 PT 時間參數（例：T#3s）。", ftype, inst), rid, nid))
                    elif not _is_time_literal(pt) and _resolve_var_type(pt, vmap)[0] != "TIME":
                        diags.append(_diag("LD-E06", "error", tr("{0} `{1}` 的 PT=`{2}` 格式不合法（請使用如 T#3s 或 T#500ms）。", ftype, inst, pt), rid, nid))
                if out.get("eno_outputs"):
                    walk_outputs(out["eno_outputs"], rid, allow_empty=True)
            elif kind == "box":
                bop = str(out.get("op", "")).upper()
                if bop not in VALID_BOX_OPS:
                    diags.append(_diag("LD-E05", "error", tr("不支援的運算方塊 `{0}`。", bop), rid, nid))
                out_v = str(out.get("output", "")).strip()
                if out_v:
                    vt, vdir = _resolve_var_type(out_v, vmap)
                    if vt is None:
                        diags.append(_diag("LD-E01", "error", tr("方塊輸出變數 `{0}` 尚未宣告。", out_v), rid, nid))
                    elif vdir in {"VAR_INPUT", "VAR_CONSTANT"}:
                        diags.append(_diag("LD-E04", "error", tr("運算方塊不可寫入 {0} 變數 `{1}`。", vdir, out_v), rid, nid))
                if out.get("eno_outputs"):
                    walk_outputs(out["eno_outputs"], rid, allow_empty=True)
            elif kind == "st_block":
                if not str(out.get("code", "")).strip():
                    diags.append(_diag("LD-E05", "error", tr("{0} 的內嵌 ST 方塊內容是空的。", at(rid)), rid, nid))
            else:
                diags.append(_diag("LD-E05", "error", tr("{0} 包含未知輸出節點類型 `{1}`。", at(rid), kind), rid, nid))

    seen_rids: set[str] = set()
    for i, r in enumerate(rungs, start=1):
        rid = str(r.get("id") or f"r{i}")
        if rid in seen_rids:
            diags.append(_diag("LD-E00", "error", tr("Rung ID `{0}` 重複。", rid), rid))
        seen_rids.add(rid)
        walk_logic(r.get("logic"), rid)
        walk_outputs(r.get("outputs") or [], rid)

    # Double-coil and mixed coil checks
    for key, rids in normal_writes.items():
        if len(rids) > 1:
            diags.append(_diag(
                "LD-W01",
                "warning",
                tr("雙線圈：`{0}` 的線圈寫了 {1} 次，在{2}。", key, len(rids), at(*rids)),
                rids[-1],
                hint=tr("程式由上往下跑，只有最後一條算數。把條件並聯成一條，或改用成對的 SET 和 RESET。"),
            ))
    for key, rids in set_writes.items():
        if key in normal_writes:
            diags.append(_diag(
                "LD-W02",
                "warning",
                tr("`{0}` 在{1}用一般線圈，在{2}又用 SET。", key, at(*normal_writes[key]), at(*rids)),
                rids[0],
                hint=tr("一般線圈每次掃描都會改寫它，SET 就留不住。兩種寫法只留一種。"),
            ))
        if key not in reset_writes:
            diags.append(_diag(
                "LD-W03",
                "warning",
                tr("`{0}` 有 SET，沒有 RESET。", key),
                rids[0],
                hint=tr("設定一次之後就再也不會變回 FALSE。加一條 RESET，寫出什麼時候要清掉它。"),
            ))

    return diags
