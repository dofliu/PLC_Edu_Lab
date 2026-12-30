"""Deterministic Canonical LD IR v1 -> IEC 61131-3 ST Compiler.

Produces:
- displaySt: Clean, readable IEC 61131-3 ST for dual-view learning & export.
- instrumentedSt: Execution ST with __pf_* probes captured BEFORE coil writes
  (preserving accurate self-latch contact power-flow on the exact scan cycle).
- pfIds: Probe variable names mapped to node/branch/rung IDs.
- rungToStLines / stLineToRung: Bidirectional Source Map for highlight sync.
- diagnostics: LD validation errors/warnings (incl. double-coil LD-W01).
"""

from __future__ import annotations

import re
from typing import Any

from .ld_ir import validate_ld_ir

CMP_TO_ST = {
    "EQ": "=",
    "NE": "<>",
    "GT": ">",
    "GE": ">=",
    "LT": "<",
    "LE": "<=",
}

_SECTION_MAP = {
    "VAR_INPUT": ("VAR_INPUT", False, False),
    "VAR_OUTPUT": ("VAR_OUTPUT", False, False),
    "VAR_IN_OUT": ("VAR_IN_OUT", False, False),
    "VAR": ("VAR", False, False),
    "VAR_CONSTANT": ("VAR CONSTANT", True, False),
}


def _san(s: str) -> str:
    return re.sub(r"[^A-Za-z0-9_]", "_", str(s or "x"))


def _format_init(vtype: str, init: Any) -> str | None:
    if init is None or init == "":
        return None
    vt = vtype.upper()
    if vt == "BOOL":
        return "TRUE" if (init is True or str(init).upper() == "TRUE") else "FALSE"
    return str(init)


def _emit_decls(variables: list[dict[str, Any]], extra_vars: list[tuple[str, str]]) -> list[str]:
    buckets: dict[str, list[dict[str, Any]]] = {
        "VAR_INPUT": [],
        "VAR_OUTPUT": [],
        "VAR_IN_OUT": [],
        "VAR": [],
        "VAR RETAIN": [],
        "VAR CONSTANT": [],
    }
    for v in variables:
        vdir = str(v.get("dir", "VAR")).upper()
        retain = bool(v.get("retain", False))
        if vdir == "VAR_CONSTANT":
            buckets["VAR CONSTANT"].append(v)
        elif vdir == "VAR" and retain:
            buckets["VAR RETAIN"].append(v)
        elif vdir in {"VAR_INPUT", "VAR_OUTPUT", "VAR_IN_OUT"}:
            buckets[vdir].append(v)
        else:
            buckets["VAR"].append(v)

    lines: list[str] = []
    for sec in ("VAR_INPUT", "VAR_OUTPUT", "VAR_IN_OUT", "VAR", "VAR RETAIN", "VAR CONSTANT"):
        items = buckets[sec]
        extras = extra_vars if sec == "VAR" else []
        if not items and not extras:
            continue
        lines.append(sec)
        for v in items:
            name = str(v.get("name", "")).strip()
            vtype = str(v.get("type", "BOOL")).upper()
            init_s = _format_init(vtype, v.get("init"))
            decl = f"  {name} : {vtype}"
            if init_s is not None:
                decl += f" := {init_s}"
            decl += ";"
            # 說明是學生自己打的，不能讓裡面的 *) 提早結束註解
            cmt = " ".join(str(v.get("comment") or "").replace("(*", "( *").replace("*)", "* )").split())
            if cmt:
                decl += f"  (* {cmt} *)"
            lines.append(decl)
        for ename, etype in extras:
            lines.append(f"  {ename} : {etype};")
        lines.append("END_VAR")
    return lines


def compile_ld_to_st(ld_ir: dict[str, Any]) -> dict[str, Any]:
    """Compile Canonical LD IR v1 into clean display ST, instrumented ST, and Source Map."""
    diags = validate_ld_ir(ld_ir)
    has_err = any(d["severity"] == "error" for d in diags)
    prog_name = str(ld_ir.get("program") or "LadderMain").strip() or "LadderMain"
    variables = list(ld_ir.get("variables") or [])
    rungs = list(ld_ir.get("rungs") or [])

    if has_err:
        return {
            "ok": False,
            "displaySt": "",
            "instrumentedSt": "",
            "pfIds": [],
            "rungToStLines": {},
            "stLineToRung": {},
            "diagnostics": diags,
            "mode": "native",
        }

    # Pre-scan edge contacts (P/N) so they are ALWAYS declared & called unconditionally before logic
    edge_decls: list[tuple[str, str]] = []
    pf_vars: list[tuple[str, str]] = []
    pf_ids: list[str] = []
    internal_decls: list[tuple[str, str]] = []
    is_hybrid = False
    auto_seq = 0

    def next_id(prefix: str) -> str:
        nonlocal auto_seq
        auto_seq += 1
        return f"{prefix}_{auto_seq}"

    def reg_pf(pf_name: str) -> str:
        if pf_name not in pf_ids:
            pf_ids.append(pf_name)
            pf_vars.append((pf_name, "BOOL"))
        return pf_name

    def compile_logic_display(node: dict[str, Any], rid: str, pre_calls: list[str]) -> str:
        kind = node.get("kind")
        if kind == "true":
            return "TRUE"
        if kind == "contact":
            op = str(node.get("op", "NO")).upper()
            v = str(node.get("var", "")).strip()
            nid = _san(node.get("id") or next_id("n"))
            if op == "NO":
                return v
            if op == "NC":
                return f"NOT {v}"
            if op in {"P", "N"}:
                trig_type = "R_TRIG" if op == "P" else "F_TRIG"
                inst = f"__{'rtrig' if op == 'P' else 'ftrig'}_{_san(rid)}_{nid}"
                if (inst, trig_type) not in edge_decls:
                    edge_decls.append((inst, trig_type))
                pre_calls.append(f"{inst}(CLK := {v});")
                return f"{inst}.Q"
        if kind == "compare":
            op = CMP_TO_ST.get(str(node.get("op", "EQ")).upper(), "=")
            return f"({str(node.get('left', '')).strip()} {op} {str(node.get('right', '')).strip()})"
        if kind == "series":
            parts = [compile_logic_display(it, rid, pre_calls) for it in (node.get("items") or [])]
            if not parts:
                return "TRUE"
            if len(parts) == 1:
                return parts[0]
            return "(" + " AND ".join(parts) + ")"
        if kind == "parallel":
            parts = [compile_logic_display(br, rid, pre_calls) for br in (node.get("branches") or [])]
            if not parts:
                return "FALSE"
            if len(parts) == 1:
                return parts[0]
            return "(" + " OR ".join(parts) + ")"
        return "FALSE"

    def compile_logic_inst(node: dict[str, Any], rid: str, pre_lines: list[str], pre_calls: list[str]) -> str:
        """Emit __pf_* probes in evaluation order BEFORE any coil write."""
        kind = node.get("kind")
        nid = _san(node.get("id") or next_id("b"))
        pf_name = reg_pf(f"__pf_{_san(rid)}_{nid}")
        if kind == "true":
            pre_lines.append(f"{pf_name} := TRUE;")
            return pf_name
        if kind == "contact":
            op = str(node.get("op", "NO")).upper()
            v = str(node.get("var", "")).strip()
            if op == "NO":
                pre_lines.append(f"{pf_name} := {v};")
            elif op == "NC":
                pre_lines.append(f"{pf_name} := NOT {v};")
            elif op in {"P", "N"}:
                inst = f"__{'rtrig' if op == 'P' else 'ftrig'}_{_san(rid)}_{nid}"
                pre_lines.append(f"{pf_name} := {inst}.Q;")
            return pf_name
        if kind == "compare":
            op = CMP_TO_ST.get(str(node.get("op", "EQ")).upper(), "=")
            pre_lines.append(f"{pf_name} := ({str(node.get('left', '')).strip()} {op} {str(node.get('right', '')).strip()});")
            return pf_name
        if kind == "series":
            sub = [compile_logic_inst(it, rid, pre_lines, pre_calls) for it in (node.get("items") or [])]
            expr = " AND ".join(sub) if sub else "TRUE"
            pre_lines.append(f"{pf_name} := {expr};")
            return pf_name
        if kind == "parallel":
            sub = [compile_logic_inst(br, rid, pre_lines, pre_calls) for br in (node.get("branches") or [])]
            expr = " OR ".join(sub) if sub else "FALSE"
            pre_lines.append(f"{pf_name} := {expr};")
            return pf_name
        pre_lines.append(f"{pf_name} := FALSE;")
        return pf_name

    def emit_outputs(outputs: list[dict[str, Any]], pwr_expr: str, rid: str, instrumented: bool, out_lines: list[str]) -> None:
        nonlocal is_hybrid
        for out in outputs:
            kind = out.get("kind")
            oid = _san(out.get("id") or next_id("o"))
            if kind == "coil":
                op = str(out.get("op", "NORMAL")).upper()
                var = str(out.get("var", "")).strip()
                if instrumented:
                    pfn = reg_pf(f"__pf_{_san(rid)}_{oid}")
                    out_lines.append(f"{pfn} := {pwr_expr};")
                if op == "NORMAL":
                    out_lines.append(f"{var} := {pwr_expr};")
                elif op == "NEG":
                    out_lines.append(f"{var} := NOT ({pwr_expr});" if " " in pwr_expr else f"{var} := NOT {pwr_expr};")
                elif op == "SET":
                    out_lines.append(f"IF {pwr_expr} THEN")
                    out_lines.append(f"  {var} := TRUE;")
                    out_lines.append("END_IF;")
                elif op == "RESET":
                    out_lines.append(f"IF {pwr_expr} THEN")
                    out_lines.append(f"  {var} := FALSE;")
                    out_lines.append("END_IF;")
            elif kind == "fb":
                ftype = str(out.get("fb_type", "TON")).upper()
                inst = str(out.get("instance", "")).strip()
                params = dict(out.get("params") or {})
                args: list[str] = []
                if ftype in {"TON", "TOF", "TP"}:
                    args.append(f"IN := {pwr_expr}")
                    args.append(f"PT := {params.get('PT', 'T#1s')}")
                    q_ref = f"{inst}.Q"
                elif ftype == "CTU":
                    args.append(f"CU := {pwr_expr}")
                    if params.get("R"):
                        args.append(f"R := {params['R']}")
                    args.append(f"PV := {params.get('PV', '1')}")
                    q_ref = f"{inst}.Q"
                elif ftype == "CTD":
                    args.append(f"CD := {pwr_expr}")
                    if params.get("LD"):
                        args.append(f"LD := {params['LD']}")
                    args.append(f"PV := {params.get('PV', '1')}")
                    q_ref = f"{inst}.Q"
                elif ftype == "CTUD":
                    args.append(f"CU := {pwr_expr}")
                    if params.get("CD"):
                        args.append(f"CD := {params['CD']}")
                    if params.get("R"):
                        args.append(f"R := {params['R']}")
                    if params.get("LD"):
                        args.append(f"LD := {params['LD']}")
                    args.append(f"PV := {params.get('PV', '1')}")
                    q_ref = f"{inst}.QU"
                elif ftype == "RS":
                    args.append(f"S := {pwr_expr}")
                    args.append(f"R1 := {params.get('R1', params.get('R', 'FALSE'))}")
                    q_ref = f"{inst}.Q1"
                elif ftype == "SR":
                    args.append(f"S1 := {pwr_expr}")
                    args.append(f"R := {params.get('R', 'FALSE')}")
                    q_ref = f"{inst}.Q1"
                else:
                    q_ref = f"{inst}.Q"
                out_lines.append(f"{inst}({', '.join(args)});")
                if instrumented:
                    pfn = reg_pf(f"__pf_{_san(rid)}_{oid}")
                    out_lines.append(f"{pfn} := {q_ref};")
                et_bind = str(out.get("et_bind") or "").strip()
                if et_bind:
                    member = "ET" if ftype in {"TON", "TOF", "TP"} else "CV"
                    out_lines.append(f"{et_bind} := {inst}.{member};")
                if out.get("eno_outputs"):
                    emit_outputs(out["eno_outputs"], q_ref, rid, instrumented, out_lines)
            elif kind == "box":
                bop = str(out.get("op", "MOVE")).upper()
                ins = dict(out.get("inputs") or {})
                target = str(out.get("output") or "").strip()
                eno_var = f"__eno_{_san(rid)}_{oid}"
                if (eno_var, "BOOL") not in internal_decls:
                    internal_decls.append((eno_var, "BOOL"))
                if bop == "MOVE":
                    rhs = str(ins.get("IN", "0"))
                elif bop == "ADD":
                    rhs = f"{ins.get('IN1', '0')} + {ins.get('IN2', '0')}"
                elif bop == "SUB":
                    rhs = f"{ins.get('IN1', '0')} - {ins.get('IN2', '0')}"
                elif bop == "MUL":
                    rhs = f"{ins.get('IN1', '0')} * {ins.get('IN2', '0')}"
                elif bop == "DIV":
                    rhs = f"{ins.get('IN1', '0')} / {ins.get('IN2', '1')}"
                elif bop == "LIMIT":
                    rhs = f"LIMIT({ins.get('MN', '0')}, {ins.get('IN', '0')}, {ins.get('MX', '100')})"
                else:
                    rhs = "0"
                out_lines.append(f"IF {pwr_expr} THEN")
                if target:
                    out_lines.append(f"  {target} := {rhs};")
                if instrumented:
                    out_lines.append(f"  {eno_var} := TRUE;")
                    out_lines.append("ELSE")
                    out_lines.append(f"  {eno_var} := FALSE;")
                out_lines.append("END_IF;")
                if instrumented:
                    pfn = reg_pf(f"__pf_{_san(rid)}_{oid}")
                    out_lines.append(f"{pfn} := {eno_var};")
                if out.get("eno_outputs"):
                    emit_outputs(out["eno_outputs"], eno_var if instrumented else pwr_expr, rid, instrumented, out_lines)
            elif kind == "st_block":
                is_hybrid = True
                code_lines = [ln for ln in str(out.get("code") or "").splitlines()]
                if instrumented:
                    pfn = reg_pf(f"__pf_{_san(rid)}_{oid}")
                    out_lines.append(f"{pfn} := {pwr_expr};")
                if pwr_expr == "TRUE":
                    out_lines.extend(code_lines)
                else:
                    out_lines.append(f"IF {pwr_expr} THEN")
                    for cl in code_lines:
                        out_lines.append(f"  {cl}")
                    out_lines.append("END_IF;")

    # Build display ST body and instrumented ST body in two clean passes
    display_body: list[str] = []
    inst_body: list[str] = []
    rung_to_lines_rel: dict[str, tuple[int, int]] = {}
    st_line_to_rung_rel: dict[int, dict[str, str]] = {}

    for idx, rung in enumerate(rungs, start=1):
        rid = str(rung.get("id") or f"r{idx}")
        comment = str(rung.get("comment") or "").strip()
        logic = rung.get("logic") or {"kind": "true"}
        outputs = list(rung.get("outputs") or [])

        start_rel = len(display_body)
        if comment:
            display_body.append(f"(* Rung {idx}: {comment} *)")
        else:
            display_body.append(f"(* Rung {idx} *)")

        pre_calls: list[str] = []
        cond_expr = compile_logic_display(logic, rid, pre_calls)
        display_body.extend(pre_calls)
        # Strip outer parens cleanly for readability
        clean_cond = cond_expr
        if clean_cond.startswith("(") and clean_cond.endswith(")"):
            # Only strip if matched outer pair
            depth = 0
            matched = True
            for ci, ch in enumerate(clean_cond):
                if ch == "(":
                    depth += 1
                elif ch == ")":
                    depth -= 1
                    if depth == 0 and ci < len(clean_cond) - 1:
                        matched = False
                        break
            if matched:
                clean_cond = clean_cond[1:-1]
        emit_outputs(outputs, clean_cond, rid, False, display_body)
        end_rel = len(display_body) - 1
        rung_to_lines_rel[rid] = (start_rel, end_rel)
        for rel in range(start_rel, end_rel + 1):
            st_line_to_rung_rel[rel] = {"rungId": rid}
        display_body.append("")

        # Instrumented pass: edge calls -> ALL left logic probes -> rung power -> outputs
        inst_body.append(f"(* === Rung {idx} ({rid}) === *)")
        inst_body.extend(pre_calls)
        probe_lines: list[str] = []
        pwr_var = compile_logic_inst(logic, rid, probe_lines, pre_calls)
        inst_body.extend(probe_lines)
        rpwr = reg_pf(f"__pf_{_san(rid)}_pwr")
        inst_body.append(f"{rpwr} := {pwr_var};")
        emit_outputs(outputs, rpwr, rid, True, inst_body)

    display_header = [f"PROGRAM {prog_name}"] + _emit_decls(variables, edge_decls + internal_decls)
    body_offset = len(display_header) + 1  # 1-indexed line numbers
    display_lines = display_header + display_body + ["END_PROGRAM"]

    inst_header = [f"PROGRAM {prog_name}"] + _emit_decls(variables, edge_decls + internal_decls + pf_vars)
    inst_lines = inst_header + inst_body + ["END_PROGRAM"]

    rung_to_st_lines = {rid: [s + body_offset, e + body_offset] for rid, (s, e) in rung_to_lines_rel.items()}
    st_line_to_rung = {str(rel + body_offset): info for rel, info in st_line_to_rung_rel.items()}

    return {
        "ok": True,
        "displaySt": "\n".join(display_lines).strip() + "\n",
        "instrumentedSt": "\n".join(inst_lines).strip() + "\n",
        "pfIds": pf_ids,
        "rungToStLines": rung_to_st_lines,
        "stLineToRung": st_line_to_rung,
        "diagnostics": diags,
        "mode": "hybrid" if is_hybrid else "native",
    }
