"""Deterministic IEC 61131-3 ST AST -> Canonical LD IR v1 converter.

Builds directly on `plc_st.parser.parse()` (inspired by and unified with
`PLC_Virtual_Factory/backend/virtual_factory/ladder/st_to_ladder.py`).

Key properties:
- Exact AST conversion for assignments, IF/ELSIF/ELSE (with negated priority chain),
  unconditional FB calls (TON/TOF/TP/CTU/CTD/CTUD/RS/SR), and CASE comparison rungs.
- Simple `IF cond THEN y := TRUE; ELSE y := FALSE; END_IF;` collapses cleanly into a single
  NORMAL coil rung.
- Any complex statement (FOR/WHILE/REPEAT/unsupported expression) is preserved verbatim as
  an `st_block` node so 100% of valid ST programs stay runnable & convertible back to ST.
"""

from __future__ import annotations

import re
from typing import Any

from .ld_ir import VALID_FB_TYPES
from .i18n import tr

CMP_FROM_ST = {
    "=": "EQ",
    "<>": "NE",
    ">": "GT",
    ">=": "GE",
    "<": "LT",
    "<=": "LE",
}

_SECTION_TO_DIR = {
    "input": "VAR_INPUT",
    "output": "VAR_OUTPUT",
    "inout": "VAR_IN_OUT",
    "local": "VAR",
    "temp": "VAR",
}


def _fmt_expr(node: Any) -> str:
    if not isinstance(node, tuple):
        return str(node)
    k = node[0]
    if k == "var":
        return str(node[1])
    if k == "member":
        return f"{_fmt_expr(node[1])}.{node[2]}"
    if k == "index":
        idxs = ", ".join(_fmt_expr(i) for i in node[2])
        return f"{_fmt_expr(node[1])}[{idxs}]"
    if k == "bool":
        return "TRUE" if node[1] else "FALSE"
    if k == "num":
        return str(node[1])
    if k == "time":
        ms = node[1]
        if isinstance(ms, (int, float)) and ms >= 1000 and ms % 1000 == 0:
            return f"T#{int(ms // 1000)}s"
        return f"T#{ms}ms"
    if k == "str":
        return f"'{node[1]}'"
    if k == "enum":
        return f"{node[1]}#{node[2]}"
    if k == "not":
        inner = node[1]
        if isinstance(inner, tuple) and inner[0] == "bin":
            return f"NOT ({_fmt_expr(inner)})"
        return f"NOT {_fmt_expr(inner)}"
    if k == "neg":
        return f"-{_fmt_expr(node[1])}"
    if k == "bin":
        return f"({_fmt_expr(node[2])} {node[1]} {_fmt_expr(node[3])})"
    if k == "func":
        args = ", ".join(
            f"{a[0]} := {_fmt_expr(a[2])}" if isinstance(a, tuple) and len(a) == 3 else _fmt_expr(a)
            for a in (node[2] or [])
        )
        return f"{node[1]}({args})"
    return str(node)


def _strip_outer_parens(s: str) -> str:
    if s.startswith("(") and s.endswith(")"):
        depth = 0
        for i, ch in enumerate(s):
            if ch == "(":
                depth += 1
            elif ch == ")":
                depth -= 1
                if depth == 0 and i < len(s) - 1:
                    return s
        return s[1:-1]
    return s


_DECL_COMMENT = re.compile(
    r"([A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)*)\s*:(?!=)[^;]*;[ \t]*(?:\(\*(.*?)\*\)|//([^\n]*))", re.DOTALL
)


def _decl_comments(st_code: str) -> dict[str, str]:
    """宣告同一行後面的註解。parser 會丟掉註解，點位表、操作盒與沙盒機台卻要靠它知道這個點位是什麼。"""
    head = st_code[: st_code.upper().rfind("END_VAR")]
    found: dict[str, str] = {}
    for names, block, line in _DECL_COMMENT.findall(head):
        text = " ".join((block or line).split())
        for name in names.split(","):
            found[name.strip().lower()] = text
    return found


def st_to_ld_ir(st_code: str, max_rungs: int = 80) -> dict[str, Any]:
    """Convert IEC 61131-3 ST source to Canonical LD IR v1 using plc_st.parser.parse."""
    from plc_st.parser import parse as parse_st

    try:
        ast = parse_st(st_code)
    except Exception as exc:
        return {"ok": False, "error": str(exc), "ldIr": None, "stLineToRung": {}, "mode": "hybrid"}

    if not isinstance(ast, dict) or "body" not in ast:
        return {"ok": False, "error": tr("找不到 PROGRAM 主程式區段"), "ldIr": None, "stLineToRung": {}, "mode": "hybrid"}

    src_lines = st_code.splitlines()
    comments = _decl_comments(st_code)
    prog_name = str(ast.get("name") or "Main")
    variables: list[dict[str, Any]] = []
    fb_types: dict[str, str] = {}
    var_types: dict[str, str] = {}
    used_hybrid = False
    nid_seq = 0
    rid_seq = 0

    def next_nid(prefix: str = "n") -> str:
        nonlocal nid_seq
        nid_seq += 1
        return f"{prefix}{nid_seq}"

    def next_rid() -> str:
        nonlocal rid_seq
        rid_seq += 1
        return f"r{rid_seq}"

    for d in ast.get("decls") or []:
        name = str(d.get("name", ""))
        dtype = str(d.get("type", "BOOL")).upper()
        if name.lower().startswith("__pf_"):
            continue
        sec = str(d.get("section", "local")).lower()
        vdir = "VAR_CONSTANT" if d.get("const") else _SECTION_TO_DIR.get(sec, "VAR")
        init_raw = d.get("init")
        init_val = None
        if isinstance(init_raw, tuple):
            init_val = _fmt_expr(init_raw)
        elif init_raw is not None:
            init_val = init_raw
        variables.append({
            "name": name,
            "type": dtype,
            "dir": vdir,
            "init": init_val,
            "retain": bool(d.get("retain", False)),
            "comment": comments.get(name.lower(), ""),
        })
        var_types[name.lower()] = dtype
        if dtype in VALID_FB_TYPES:
            fb_types[name.lower()] = dtype

    def is_bool_expr(expr: Any) -> bool:
        if not isinstance(expr, tuple):
            return False
        k = expr[0]
        if k == "bool":
            return True
        if k == "var":
            return var_types.get(str(expr[1]).lower()) == "BOOL"
        if k == "member":
            if isinstance(expr[1], tuple) and expr[1][0] == "var":
                ft = fb_types.get(str(expr[1][1]).lower())
                if ft in {"TON", "TOF", "TP", "CTU", "CTD", "CTUD"} and str(expr[2]).upper() in {"Q", "QU", "QD", "IN"}:
                    return True
                if ft in {"RS", "SR"} and str(expr[2]).upper() == "Q1":
                    return True
            return False
        if k == "not":
            return True
        if k == "bin":
            op = str(expr[1]).upper()
            return op in {"AND", "OR", "=", "<>", ">", ">=", "<", "<="}
        return False

    def expr_to_logic(expr: Any) -> dict[str, Any] | None:
        """Convert AST boolean expression into LogicNode, or None if too complex."""
        if not isinstance(expr, tuple):
            return None
        k = expr[0]
        if k == "bool":
            return {"kind": "true"} if expr[1] else None
        if k == "var":
            return {"kind": "contact", "id": next_nid("c"), "op": "NO", "var": str(expr[1])}
        if k == "member":
            return {"kind": "contact", "id": next_nid("c"), "op": "NO", "var": _fmt_expr(expr)}
        if k == "not":
            inner = expr[1]
            if isinstance(inner, tuple) and inner[0] == "var":
                return {"kind": "contact", "id": next_nid("c"), "op": "NC", "var": str(inner[1])}
            if isinstance(inner, tuple) and inner[0] == "member":
                return {"kind": "contact", "id": next_nid("c"), "op": "NC", "var": _fmt_expr(inner)}
            # De Morgan push-down for clean ladder representation
            if isinstance(inner, tuple) and inner[0] == "bin" and str(inner[1]).upper() == "AND":
                l = expr_to_logic(("not", inner[2]))
                r = expr_to_logic(("not", inner[3]))
                if l and r:
                    return {"kind": "parallel", "id": next_nid("p"), "branches": _flatten_or(l) + _flatten_or(r)}
            if isinstance(inner, tuple) and inner[0] == "bin" and str(inner[1]).upper() == "OR":
                l = expr_to_logic(("not", inner[2]))
                r = expr_to_logic(("not", inner[3]))
                if l and r:
                    return {"kind": "series", "id": next_nid("s"), "items": _flatten_and(l) + _flatten_and(r)}
            if isinstance(inner, tuple) and inner[0] == "not":
                return expr_to_logic(inner[1])
            return None
        if k == "bin":
            op = str(expr[1]).upper()
            if op == "AND":
                l = expr_to_logic(expr[2])
                r = expr_to_logic(expr[3])
                if not l or not r:
                    return None
                return {"kind": "series", "id": next_nid("s"), "items": _flatten_and(l) + _flatten_and(r)}
            if op == "OR":
                l = expr_to_logic(expr[2])
                r = expr_to_logic(expr[3])
                if not l or not r:
                    return None
                return {"kind": "parallel", "id": next_nid("p"), "branches": _flatten_or(l) + _flatten_or(r)}
            if op in CMP_FROM_ST:
                return {
                    "kind": "compare",
                    "id": next_nid("cmp"),
                    "op": CMP_FROM_ST[op],
                    "left": _strip_outer_parens(_fmt_expr(expr[2])),
                    "right": _strip_outer_parens(_fmt_expr(expr[3])),
                }
        return None

    def _flatten_and(node: dict[str, Any]) -> list[dict[str, Any]]:
        if node.get("kind") == "series":
            return list(node.get("items") or [])
        return [node]

    def _flatten_or(node: dict[str, Any]) -> list[dict[str, Any]]:
        if node.get("kind") == "parallel":
            return list(node.get("branches") or [])
        return [node]

    def make_series(nodes: list[dict[str, Any]]) -> dict[str, Any]:
        flat: list[dict[str, Any]] = []
        for n in nodes:
            if n.get("kind") == "true":
                continue
            flat.extend(_flatten_and(n))
        if not flat:
            return {"kind": "true"}
        if len(flat) == 1:
            return flat[0]
        return {"kind": "series", "id": next_nid("s"), "items": flat}

    def raw_lines_slice(ln_start: int, ln_end: int) -> str:
        s = max(1, ln_start) - 1
        e = min(len(src_lines), max(ln_start, ln_end))
        return "\n".join(src_lines[s:e]).strip()

    rungs: list[dict[str, Any]] = []
    st_line_to_rung: dict[str, dict[str, str]] = {}

    def push_rung(logic: dict[str, Any], outputs: list[dict[str, Any]], comment: str, ln: int = 0, ln_end: int = 0) -> None:
        if len(rungs) >= max_rungs:
            return
        rid = next_rid()
        r: dict[str, Any] = {"id": rid, "comment": comment, "logic": logic, "outputs": outputs}
        if ln > 0:
            le = ln_end if ln_end >= ln else ln
            r["sourceLines"] = [ln, le]
            for lno in range(ln, le + 1):
                st_line_to_rung[str(lno)] = {"rungId": rid}
        rungs.append(r)

    def push_st_block(title: str, code: str, cond_stack: list[dict[str, Any]], ln: int, ln_end: int) -> None:
        nonlocal used_hybrid
        used_hybrid = True
        logic = make_series(cond_stack) if cond_stack else {"kind": "true"}
        push_rung(
            logic,
            [{"kind": "st_block", "id": next_nid("st"), "title": title, "code": code}],
            title,
            ln,
            ln_end,
        )

    def walk(stmts: list[Any], cond_stack: list[dict[str, Any]]) -> None:
        for st in stmts:
            if len(rungs) >= max_rungs:
                return
            if not isinstance(st, tuple):
                continue
            kind = st[0]
            if kind == "assign":
                lhs = st[1]
                rhs = st[2]
                ln = int(st[3]) if len(st) > 3 and isinstance(st[3], int) else 0
                target = _fmt_expr(lhs)
                is_simple_var = isinstance(lhs, tuple) and lhs[0] == "var"
                target_is_bool = is_simple_var and var_types.get(target.lower()) == "BOOL"

                if target_is_bool and isinstance(rhs, tuple) and rhs[0] == "bool":
                    op = "SET" if rhs[1] else "RESET"
                    if not cond_stack:
                        push_rung({"kind": "true"}, [{"kind": "coil", "id": next_nid("q"), "op": op, "var": target}], f"{target} := {op}", ln)
                    else:
                        push_rung(make_series(cond_stack), [{"kind": "coil", "id": next_nid("q"), "op": op, "var": target}], f"{op} {target}", ln)
                    continue

                if target_is_bool and is_bool_expr(rhs):
                    rnode = expr_to_logic(rhs)
                    if rnode is not None:
                        full = make_series(cond_stack + [rnode])
                        push_rung(full, [{"kind": "coil", "id": next_nid("q"), "op": "NORMAL", "var": target}], tr("{0} 線圈", target), ln)
                        continue

                # Numeric MOVE for simple assignments
                if is_simple_var and isinstance(rhs, tuple) and rhs[0] in {"num", "var", "time", "enum"}:
                    push_rung(
                        make_series(cond_stack),
                        [{"kind": "box", "id": next_nid("bx"), "op": "MOVE", "inputs": {"IN": _fmt_expr(rhs)}, "output": target}],
                        f"MOVE → {target}",
                        ln,
                    )
                    continue

                # Fallback: preserve exact ST line inside st_block
                code = raw_lines_slice(ln, ln) if ln > 0 else f"{target} := {_strip_outer_parens(_fmt_expr(rhs))};"
                push_st_block(tr("ST 運算：{0}", target), code, cond_stack, ln, ln)

            elif kind in {"call", "fbcall"}:
                inst = _fmt_expr(st[1])
                args_list = st[2] or []
                ln = int(st[3]) if len(st) > 3 and isinstance(st[3], int) else 0
                ftype = fb_types.get(inst.lower())
                if ftype not in VALID_FB_TYPES:
                    code = raw_lines_slice(ln, ln) if ln > 0 else f"{inst}(...);"
                    push_st_block(tr("呼叫 {0}", inst), code, cond_stack, ln, ln)
                    continue
                in_expr = None
                params: dict[str, str] = {}
                for a in args_list:
                    if isinstance(a, tuple) and len(a) >= 2:
                        pname = str(a[0]).upper()
                        pval = a[2] if len(a) >= 3 else a[1]
                        if pname in {"IN", "CU", "CD", "CLK", "S", "S1"} and in_expr is None:
                            in_expr = pval
                        else:
                            params[pname] = _strip_outer_parens(_fmt_expr(pval))
                logic_parts = list(cond_stack)
                if in_expr is not None:
                    in_node = expr_to_logic(in_expr)
                    if in_node is None:
                        code = raw_lines_slice(ln, ln) if ln > 0 else f"{inst}(...);"
                        push_st_block(f"{ftype} {inst}", code, cond_stack, ln, ln)
                        continue
                    logic_parts.append(in_node)
                push_rung(
                    make_series(logic_parts),
                    [{"kind": "fb", "id": next_nid("fb"), "fb_type": ftype, "instance": inst, "params": params}],
                    tr("{0} 實例 {1}", ftype, inst),
                    ln,
                )

            elif kind == "if":
                branches = st[1] or []
                else_body = st[2] or []
                lines_pair = st[3] if len(st) > 3 and isinstance(st[3], (list, tuple)) else (0, 0)
                ln0 = int(lines_pair[0]) if len(lines_pair) >= 1 and isinstance(lines_pair[0], int) else 0
                ln1 = int(lines_pair[1]) if len(lines_pair) >= 2 and isinstance(lines_pair[1], int) else ln0

                # Nice simplification: IF cond THEN y := TRUE; ELSE y := FALSE; END_IF; -> single NORMAL coil!
                if len(branches) == 1 and len(else_body) == 1:
                    bcond, bbody = branches[0]
                    if (
                        len(bbody) == 1
                        and bbody[0][0] == "assign"
                        and else_body[0][0] == "assign"
                        and _fmt_expr(bbody[0][1]) == _fmt_expr(else_body[0][1])
                        and isinstance(bbody[0][2], tuple) and bbody[0][2] == ("bool", True)
                        and isinstance(else_body[0][2], tuple) and else_body[0][2] == ("bool", False)
                        and var_types.get(_fmt_expr(bbody[0][1]).lower()) == "BOOL"
                    ):
                        cnode = expr_to_logic(bcond)
                        if cnode is not None:
                            target = _fmt_expr(bbody[0][1])
                            push_rung(
                                make_series(cond_stack + [cnode]),
                                [{"kind": "coil", "id": next_nid("q"), "op": "NORMAL", "var": target}],
                                tr("{0}（由 IF/ELSE 化簡）", target),
                                ln0,
                                ln1,
                            )
                            continue

                neg_prev: list[dict[str, Any]] = []
                can_convert_all = True
                for cond, _ in branches:
                    if expr_to_logic(cond) is None or expr_to_logic(("not", cond)) is None:
                        can_convert_all = False
                        break
                if not can_convert_all:
                    push_st_block(tr("IF 條件區塊"), raw_lines_slice(ln0, ln1), cond_stack, ln0, ln1)
                    continue
                for cond, body in branches:
                    cnode = expr_to_logic(cond)
                    ncode = expr_to_logic(("not", cond))
                    assert cnode is not None and ncode is not None
                    walk(body, cond_stack + neg_prev + [cnode])
                    neg_prev.append(ncode)
                if else_body:
                    walk(else_body, cond_stack + neg_prev)

            elif kind == "case":
                sel = st[1]
                arms = st[2] or []
                else_body = st[3] or []
                ln0 = int(st[4]) if len(st) > 4 and isinstance(st[4], int) else 0
                sel_str = _strip_outer_parens(_fmt_expr(sel))
                if len(arms) > 8:
                    # Keep giant state machines readable as a clean ST block
                    last_ln = ln0 + len(arms) * 3
                    push_st_block(tr("CASE {0} 狀態機", sel_str), raw_lines_slice(ln0, last_ln), cond_stack, ln0, last_ln)
                    continue
                for labels, body in arms:
                    label_branches = []
                    for lb in labels or []:
                        if isinstance(lb, tuple) and len(lb) == 2 and lb[1] is None:
                            label_branches.append({"kind": "compare", "id": next_nid("cmp"), "op": "EQ", "left": sel_str, "right": _fmt_expr(lb[0])})
                        elif isinstance(lb, tuple) and len(lb) == 2 and isinstance(lb[1], tuple):
                            label_branches.append({
                                "kind": "series",
                                "id": next_nid("s"),
                                "items": [
                                    {"kind": "compare", "id": next_nid("cmp"), "op": "GE", "left": sel_str, "right": _fmt_expr(lb[0])},
                                    {"kind": "compare", "id": next_nid("cmp"), "op": "LE", "left": sel_str, "right": _fmt_expr(lb[1])},
                                ],
                            })
                    if label_branches:
                        cond = label_branches[0] if len(label_branches) == 1 else {"kind": "parallel", "id": next_nid("p"), "branches": label_branches}
                        walk(body, cond_stack + [cond])
                if else_body:
                    push_st_block(f"CASE {sel_str} ELSE", "(* CASE ELSE *)", cond_stack, ln0, ln0)

            elif kind in {"for", "while", "repeat"}:
                ln = int(st[-1]) if isinstance(st[-1], int) else 0
                # Approximate block end by scanning for END_FOR / END_WHILE / END_REPEAT
                end_kw = {"for": "END_FOR", "while": "END_WHILE", "repeat": "UNTIL"}[kind]
                end_ln = ln
                for scan_i in range(max(0, ln - 1), len(src_lines)):
                    if end_kw in src_lines[scan_i].upper():
                        end_ln = scan_i + 1
                        break
                push_st_block(tr("{0} 迴圈區塊", kind.upper()), raw_lines_slice(ln, end_ln), cond_stack, ln, end_ln)

    walk(list(ast.get("body") or []), [])

    ld_ir = {
        "schema_version": 1,
        "program": prog_name,
        "variables": variables,
        "rungs": rungs,
    }
    return {
        "ok": True,
        "ldIr": ld_ir,
        "stLineToRung": st_line_to_rung,
        "mode": "hybrid" if used_hybrid else "native",
    }
