"""Unified JSON RPC bridge for Pyodide Web Worker (and CPython unit tests)."""

from __future__ import annotations

import json
import sys
import traceback
from typing import Any

from .error_hints_zh import missing_point, translate_issue
from .ld_to_st import compile_ld_to_st
from .st_to_ld import st_to_ld_ir
from .i18n import set_lang, tr

# Single-slot live simulation session inside the worker
_SESSION: dict[str, Any] = {
    "plc": None,
    "pf_ids": [],
    "source": "",
    "scan_ms": 100,
    "inputs": [],
    "outputs": [],
    "locals": [],
    "fbs": [],
    "last_input_image": {},
    "last_output_image": {},
}


def _issue_to_dict(iss: Any, source: str, known_vars: list[str] | None = None) -> dict[str, Any]:
    raw = {
        "severity": getattr(iss, "severity", "error"),
        "line": int(getattr(iss, "line", 0) or 0),
        "msg": str(getattr(iss, "msg", iss)),
    }
    lines = source.splitlines()
    at = raw["line"]
    return translate_issue(raw, known_vars, lines[at - 1] if 0 < at <= len(lines) else "")


def _extract_var_names(source: str) -> list[str]:
    from plc_st.parser import parse as parse_st

    try:
        ast = parse_st(source)
        return [str(d["name"]) for d in (ast.get("decls") or []) if not str(d["name"]).lower().startswith("__")]
    except Exception:
        return []


def _declared_points(source: str) -> list[str]:
    """程式宣告成輸入或輸出的名稱。"""
    from plc_st.parser import parse as parse_st

    try:
        return [str(d["name"]) for d in (parse_st(source).get("decls") or []) if d.get("section") in ("input", "output", "inout")]
    except Exception:
        return []


def _read_plc_state(plc: Any, pf_ids: list[str]) -> dict[str, Any]:
    vars_out: dict[str, Any] = {}
    inputs: dict[str, Any] = {}
    outputs: dict[str, Any] = {}
    fbs_out: dict[str, dict[str, Any]] = {}
    pf_out: dict[str, bool] = {}

    pf_set = {p.lower() for p in pf_ids}
    for name, val in plc.vars.items():
        if name.lower() in pf_set or name.lower().startswith("__pf_"):
            pf_out[name] = bool(val)
            continue
        if name.lower().startswith("__"):
            continue
        vars_out[name] = val
        sec = plc.section.get(name, "local")
        if sec == "input":
            inputs[name] = val
        elif sec == "output":
            outputs[name] = val

    for fb_name, fb_obj in plc.fbs.items():
        if fb_name.lower().startswith("__"):
            continue
        meta = plc.meta.get(fb_name, {})
        ftype = str(meta.get("type", "")).upper()
        info: dict[str, Any] = {"type": ftype}
        # 引擎把功能塊的輸入與輸出都放在 v 字典裡，不是物件屬性
        vals = getattr(fb_obj, "v", None)
        if not isinstance(vals, dict):
            vals = {}
        if ftype in {"TON", "TOF", "TP"}:
            info["Q"] = bool(vals.get("Q", False))
            info["ET"] = int(vals.get("ET", 0))
            info["PT"] = int(vals.get("PT", 0))
            info["IN"] = bool(vals.get("IN", False))
        elif ftype in {"CTU", "CTD", "CTUD"}:
            info["Q"] = bool(vals.get("Q", vals.get("QU", False)))
            info["CV"] = int(vals.get("CV", 0))
            info["PV"] = int(vals.get("PV", 0))
        elif ftype in {"RS", "SR"}:
            info["Q1"] = bool(vals.get("Q1", False))
        elif ftype in {"R_TRIG", "F_TRIG"}:
            info["Q"] = bool(vals.get("Q", False))
        fbs_out[fb_name] = info

    return {
        "cycle": int(plc.cycles),
        "timeMs": int(plc.time_ms),
        "scanMs": int(plc.scan_ms),
        "vars": vars_out,
        "inputImage": inputs,
        "outputImage": outputs,
        "fbs": fbs_out,
        "pf": pf_out,
    }


def _handle_init(params: dict[str, Any]) -> dict[str, Any]:
    import plc_st

    return {
        "ok": True,
        "ready": True,
        "lang": set_lang(str(params.get("lang") or "zh")),
        "plcStVersion": getattr(plc_st, "__version__", "unknown"),
        "pythonVersion": sys.version.split()[0],
    }


def _handle_compile_st(params: dict[str, Any]) -> dict[str, Any]:
    from plc_st.checker import check as check_st
    from plc_st.parser import parse as parse_st

    source = str(params.get("source") or "")
    profile = str(params.get("profile") or "iec")
    want_ld = bool(params.get("wantLd", True))

    known_vars = _extract_var_names(source)
    raw_issues = check_st(source, profile=profile)
    issues = [_issue_to_dict(i, source, known_vars) for i in raw_issues]
    has_err = any(i["severity"] == "error" for i in issues)

    ld_res = None
    if want_ld:
        # Even when checker has semantic errors, try AST parse for live preview
        try:
            parse_st(source)
            ld_res = st_to_ld_ir(source)
        except Exception as exc:
            ld_res = {"ok": False, "error": str(exc), "ldIr": None, "stLineToRung": {}, "mode": "hybrid"}

    return {
        "ok": not has_err,
        "issues": issues,
        "variables": known_vars,
        "ldResult": ld_res,
    }


def _handle_compile_ld(params: dict[str, Any]) -> dict[str, Any]:
    from plc_st.checker import check as check_st

    ld_ir = params.get("ldIr") or {}
    profile = str(params.get("profile") or "iec")
    res = compile_ld_to_st(ld_ir)
    st_issues: list[dict[str, Any]] = []
    if res["ok"]:
        known = [str(v.get("name", "")) for v in (ld_ir.get("variables") or [])]
        raw = check_st(res["displaySt"], profile=profile)
        st_issues = [_issue_to_dict(i, res["displaySt"], known) for i in raw]
        if any(i["severity"] == "error" for i in st_issues):
            res["ok"] = False
    res["issues"] = st_issues
    return res


def _handle_sim_load(params: dict[str, Any]) -> dict[str, Any]:
    from plc_st import VirtualPLC
    from plc_st.checker import check as check_st

    source = str(params.get("source") or "")
    scan_ms = int(params.get("scanMs") or 100)
    pf_ids = list(params.get("pfIds") or [])

    issues = [_issue_to_dict(i, source) for i in check_st(source, profile="iec")]
    if any(i["severity"] == "error" for i in issues):
        return {"ok": False, "issues": issues, "error": tr("程式尚有編譯錯誤，請修正後再啟動模擬。")}

    plc = VirtualPLC(source, scan_ms=scan_ms)
    _SESSION["plc"] = plc
    _SESSION["pf_ids"] = pf_ids
    _SESSION["source"] = source
    _SESSION["scan_ms"] = scan_ms

    # Snapshot schema
    var_schema = []
    for name, meta in plc.meta.items():
        if name.lower().startswith("__"):
            continue
        var_schema.append({
            "name": name,
            "type": str(meta.get("type", "BOOL")).upper(),
            "section": str(meta.get("section", "local")),
            "retain": bool(meta.get("retain", False)),
            "const": bool(meta.get("const", False)),
        })

    state = _read_plc_state(plc, pf_ids)
    return {"ok": True, "issues": issues, "schema": var_schema, "state": state}


def _handle_sim_step(params: dict[str, Any]) -> dict[str, Any]:
    plc = _SESSION.get("plc")
    if plc is None:
        return {"ok": False, "error": tr("尚未載入模擬程式。")}
    cycles = max(0, min(10000, int(params.get("cycles", 1))))
    set_inputs = params.get("setInputs") or {}
    for k, v in set_inputs.items():
        try:
            plc.set_input(str(k), v)
        except Exception:
            pass
    if cycles > 0:
        plc.scan(cycles)
    state = _read_plc_state(plc, _SESSION.get("pf_ids") or [])
    return {"ok": True, "state": state}


def _handle_sim_reset(params: dict[str, Any]) -> dict[str, Any]:
    plc = _SESSION.get("plc")
    if plc is None:
        return {"ok": False, "error": tr("尚未載入模擬程式。")}
    warm = str(params.get("restart", "cold")).lower() == "warm"
    plc.restart(warm=warm)
    state = _read_plc_state(plc, _SESSION.get("pf_ids") or [])
    return {"ok": True, "state": state}


def _handle_run_test(params: dict[str, Any]) -> dict[str, Any]:
    from plc_st.checker import check as check_st
    from plc_st.scenario import run_scenario_full

    source = str(params.get("source") or "")
    scenario = params.get("scenario") or {}
    budget_s = float(params.get("budgetS") or 3.0)
    fast = bool(params.get("fast", True))

    issues = [_issue_to_dict(i, source) for i in check_st(source, profile="iec")]
    if any(i["severity"] == "error" for i in issues):
        return {"ok": False, "passed": False, "issues": issues, "steps": [], "error": tr("編譯錯誤，無法執行情境測試。")}

    try:
        res = run_scenario_full(source, scenario, profile="iec", fast=fast, budget_s=budget_s)
    except Exception as exc:
        failed = {"ok": False, "passed": False, "issues": issues, "steps": [], "error": str(exc)}
        # 程式能跑，只是少了題目的點位：說出是哪一個，不要把引擎的原文丟給學生
        missing = missing_point(str(exc), _declared_points(source), [str(p) for p in params.get("points") or []])
        return {**failed, "error": missing[1], "missingPoint": missing[0]} if missing else failed

    steps = list(res.get("steps") or [])
    passed = all(bool(s.get("passed")) for s in steps) and len(steps) > 0
    return {
        "ok": True,
        "passed": passed,
        "issues": issues,
        "steps": steps,
        "coverage": res.get("coverage"),
        "fastForward": res.get("fast_forward"),
        "feedback": res.get("feedback"),
    }


_HANDLERS = {
    "init": _handle_init,
    "compile.st": _handle_compile_st,
    "compile.ld": _handle_compile_ld,
    "sim.load": _handle_sim_load,
    "sim.step": _handle_sim_step,
    "sim.reset": _handle_sim_reset,
    "test.run": _handle_run_test,
}


def dispatch_json(req_json: str) -> str:
    """Entrypoint invoked by Pyodide Web Worker for every RPC message."""
    try:
        req = json.loads(req_json)
        rtype = str(req.get("type") or "")
        params = req.get("params") or {}
        handler = _HANDLERS.get(rtype)
        if handler is None:
            return json.dumps({"ok": False, "error": f"Unknown RPC type: {rtype}"}, ensure_ascii=False)
        result = handler(params)
        return json.dumps(result, ensure_ascii=False, default=str)
    except Exception as exc:
        return json.dumps({
            "ok": False,
            "error": str(exc),
            "traceback": traceback.format_exc(limit=4),
        }, ensure_ascii=False)
