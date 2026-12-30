"""Unit tests for plc_edu LD IR validator, LD<->ST round-trip, power-flow, Chinese hints, and RPC bridge."""

from __future__ import annotations

import json
import pathlib
import sys
import unittest

REPO_ROOT = pathlib.Path(__file__).resolve().parent.parent
PLC_ST_ROOT = REPO_ROOT.parent / "PLC_ST_Auto"
sys.path.insert(0, str(REPO_ROOT / "py_runtime"))
sys.path.insert(0, str(PLC_ST_ROOT))

from plc_edu.bridge import dispatch_json
from plc_edu.error_hints_zh import translate_issue
from plc_edu.ld_ir import validate_ld_ir
from plc_edu.ld_to_st import compile_ld_to_st
from plc_edu.st_to_ld import st_to_ld_ir


def motor_latch_ld() -> dict:
    return {
        "schema_version": 1,
        "program": "MotorStartStop",
        "variables": [
            {"name": "start", "type": "BOOL", "dir": "VAR_INPUT"},
            {"name": "stop", "type": "BOOL", "dir": "VAR_INPUT"},
            {"name": "overload", "type": "BOOL", "dir": "VAR_INPUT"},
            {"name": "reset", "type": "BOOL", "dir": "VAR_INPUT"},
            {"name": "motor", "type": "BOOL", "dir": "VAR_OUTPUT"},
            {"name": "fault_lamp", "type": "BOOL", "dir": "VAR_OUTPUT"},
        ],
        "rungs": [
            {
                "id": "r1",
                "comment": "過載栓鎖 SET",
                "logic": {"kind": "contact", "id": "n1", "op": "NO", "var": "overload"},
                "outputs": [{"kind": "coil", "id": "c1", "op": "SET", "var": "fault_lamp"}],
            },
            {
                "id": "r2",
                "comment": "過載解除後可復歸",
                "logic": {
                    "kind": "series",
                    "id": "s2",
                    "items": [
                        {"kind": "contact", "id": "n2", "op": "NO", "var": "reset"},
                        {"kind": "contact", "id": "n3", "op": "NC", "var": "overload"},
                    ],
                },
                "outputs": [{"kind": "coil", "id": "c2", "op": "RESET", "var": "fault_lamp"}],
            },
            {
                "id": "r3",
                "comment": "停止與故障優先自保持",
                "logic": {
                    "kind": "series",
                    "id": "s3",
                    "items": [
                        {
                            "kind": "parallel",
                            "id": "p3",
                            "branches": [
                                {"kind": "contact", "id": "n4", "op": "NO", "var": "start"},
                                {"kind": "contact", "id": "n5", "op": "NO", "var": "motor"},
                            ],
                        },
                        {"kind": "contact", "id": "n6", "op": "NC", "var": "stop"},
                        {"kind": "contact", "id": "n7", "op": "NC", "var": "fault_lamp"},
                    ],
                },
                "outputs": [{"kind": "coil", "id": "c3", "op": "NORMAL", "var": "motor"}],
            },
        ],
    }


class TestPlcEduRuntime(unittest.TestCase):
    def test_bm01_ld_passes_official_scenario(self) -> None:
        ld = motor_latch_ld()
        comp = compile_ld_to_st(ld)
        self.assertTrue(comp["ok"], comp["diagnostics"])
        scen = json.loads((PLC_ST_ROOT / "plc_st/benchmark_tasks/01_motor_start_stop/scenario.json").read_text(encoding="utf-8"))
        # Run scenario on displaySt AND instrumentedSt
        for key in ("displaySt", "instrumentedSt"):
            res = json.loads(dispatch_json(json.dumps({
                "type": "test.run",
                "params": {"source": comp[key], "scenario": scen},
            })))
            self.assertTrue(res["ok"], res)
            self.assertTrue(res["passed"], f"{key} failed: {[s for s in res['steps'] if not s['passed']]}")

    def test_power_flow_captures_prewrite_self_latch(self) -> None:
        comp = compile_ld_to_st(motor_latch_ld())
        self.assertTrue(comp["ok"])
        load = json.loads(dispatch_json(json.dumps({
            "type": "sim.load",
            "params": {"source": comp["instrumentedSt"], "scanMs": 100, "pfIds": comp["pfIds"]},
        })))
        self.assertTrue(load["ok"], load)
        step1 = json.loads(dispatch_json(json.dumps({
            "type": "sim.step",
            "params": {"cycles": 1, "setInputs": {"start": True}},
        })))
        self.assertTrue(step1["state"]["outputImage"]["motor"])
        self.assertTrue(step1["state"]["pf"]["__pf_r3_n4"])
        self.assertFalse(step1["state"]["pf"]["__pf_r3_n5"])  # was FALSE before write!
        step2 = json.loads(dispatch_json(json.dumps({
            "type": "sim.step",
            "params": {"cycles": 1, "setInputs": {"start": False, "stop": True}},
        })))
        self.assertFalse(step2["state"]["outputImage"]["motor"])
        self.assertTrue(step2["state"]["pf"]["__pf_r3_n5"])  # self-latch was TRUE before stop killed coil!
        self.assertFalse(step2["state"]["pf"]["__pf_r3_n6"])  # NC stop blocked

    def test_double_coil_warning(self) -> None:
        ld = {
            "schema_version": 1,
            "program": "DoubleCoilDemo",
            "variables": [
                {"name": "a", "type": "BOOL", "dir": "VAR_INPUT"},
                {"name": "b", "type": "BOOL", "dir": "VAR_INPUT"},
                {"name": "y", "type": "BOOL", "dir": "VAR_OUTPUT"},
            ],
            "rungs": [
                {"id": "r1", "logic": {"kind": "contact", "id": "n1", "op": "NO", "var": "a"}, "outputs": [{"kind": "coil", "id": "c1", "op": "NORMAL", "var": "y"}]},
                {"id": "r2", "logic": {"kind": "contact", "id": "n2", "op": "NO", "var": "b"}, "outputs": [{"kind": "coil", "id": "c2", "op": "NORMAL", "var": "y"}]},
            ],
        }
        diags = validate_ld_ir(ld)
        codes = [d["code"] for d in diags]
        self.assertIn("LD-W01", codes)
        double = next(d for d in diags if d["code"] == "LD-W01")
        self.assertIn("在第 1、2 條迴路", double["msg"])
        self.assertIn("SET 和 RESET", double["zh_hint"])

    def test_edge_contact_p_compiles_unconditionally(self) -> None:
        ld = {
            "schema_version": 1,
            "program": "EdgeDemo",
            "variables": [
                {"name": "btn", "type": "BOOL", "dir": "VAR_INPUT"},
                {"name": "cnt", "type": "CTU", "dir": "VAR"},
                {"name": "done", "type": "BOOL", "dir": "VAR_OUTPUT"},
            ],
            "rungs": [
                {
                    "id": "r1",
                    "logic": {"kind": "contact", "id": "e1", "op": "P", "var": "btn"},
                    "outputs": [
                        {
                            "kind": "fb",
                            "id": "fb1",
                            "fb_type": "CTU",
                            "instance": "cnt",
                            "params": {"PV": "2"},
                            "eno_outputs": [{"kind": "coil", "id": "c1", "op": "NORMAL", "var": "done"}],
                        }
                    ],
                }
            ],
        }
        res = json.loads(dispatch_json(json.dumps({"type": "compile.ld", "params": {"ldIr": ld}})))
        self.assertTrue(res["ok"], res)
        self.assertEqual(res["issues"], [])

    def test_st_to_ld_roundtrip_bm01(self) -> None:
        bm01_dir = PLC_ST_ROOT / "plc_st/benchmark_tasks/01_motor_start_stop"
        st_src = (bm01_dir / "reference.st").read_text(encoding="utf-8")
        scen = json.loads((bm01_dir / "scenario.json").read_text(encoding="utf-8"))

        conv = st_to_ld_ir(st_src)
        self.assertTrue(conv["ok"], conv)
        self.assertEqual(conv["mode"], "native")
        back = compile_ld_to_st(conv["ldIr"])
        self.assertTrue(back["ok"], back["diagnostics"])

        res = json.loads(dispatch_json(json.dumps({
            "type": "test.run",
            "params": {"source": back["displaySt"], "scenario": scen},
        })))
        self.assertTrue(res["passed"], res)

    def test_st_to_ld_roundtrip_all_30_benchmarks_compile(self) -> None:
        tasks_dir = PLC_ST_ROOT / "plc_st/benchmark_tasks"
        ok_count = 0
        for d in sorted(tasks_dir.iterdir()):
            if not (d / "reference.st").exists():
                continue
            st_src = (d / "reference.st").read_text(encoding="utf-8")
            conv = st_to_ld_ir(st_src)
            self.assertTrue(conv["ok"], f"{d.name} st_to_ld failed: {conv}")
            self.assertGreater(len(conv["ldIr"]["rungs"]), 0, f"{d.name} produced empty rungs")
            ok_count += 1
        self.assertEqual(ok_count, 30)

    def test_sim_state_reports_live_function_block_values(self) -> None:
        source = """PROGRAM T
VAR_INPUT a : BOOL; END_VAR
VAR_OUTPUT q : BOOL; END_VAR
VAR t1 : TON; t2 : TOF; c1 : CTU; c2 : CTUD; r1 : R_TRIG; s1 : SR; END_VAR
t1(IN := a, PT := T#300ms);
t2(IN := a, PT := T#300ms);
c1(CU := a, PV := 1);
c2(CU := a, PV := 5);
r1(CLK := a);
s1(S1 := a);
q := t1.Q;
END_PROGRAM"""

        def call(kind: str, **params) -> dict:
            res = json.loads(dispatch_json(json.dumps({"type": kind, "params": params})))
            self.assertTrue(res.get("ok"), res)
            return res["state"]["fbs"]

        call("sim.load", source=source, scanMs=100)
        first = call("sim.step", cycles=1, setInputs={"a": True})
        self.assertEqual(first["t1"], {"type": "TON", "Q": False, "ET": 0, "PT": 300, "IN": True})
        self.assertTrue(first["r1"]["Q"])
        later = call("sim.step", cycles=2)
        self.assertEqual((later["t1"]["ET"], later["t1"]["Q"]), (200, False))
        self.assertFalse(later["r1"]["Q"])
        done = call("sim.step", cycles=1)
        self.assertEqual((done["t1"]["ET"], done["t1"]["Q"]), (300, True))
        self.assertTrue(done["t2"]["Q"] and done["s1"]["Q1"] and done["c1"]["Q"])
        self.assertEqual((done["c1"]["CV"], done["c2"]["CV"]), (1, 1))
        self.assertEqual((done["c1"]["PV"], done["c2"]["PV"]), (1, 5))

    def test_declaration_comments_survive_both_directions(self) -> None:
        source = """PROGRAM T
VAR_INPUT go : BOOL; (* 啟動按鈕 *) END_VAR
VAR_OUTPUT
  Pump1, pump2 : BOOL;  // 抽水
  lamp : BOOL := FALSE;   (* 紅色
                             警示燈 *)
  plain : BOOL;
  level : INT;  (* 水位 *)
END_VAR
Pump1 := go;
END_PROGRAM"""
        ld = st_to_ld_ir(source)["ldIr"]
        self.assertEqual(
            {v["name"].lower(): v["comment"] for v in ld["variables"]},
            {"go": "啟動按鈕", "pump1": "抽水", "pump2": "抽水", "lamp": "紅色 警示燈", "plain": "", "level": "水位"},
        )
        # 說明裡有註解結尾符號時，轉出來的 ST 仍要能編譯
        ld["variables"][0]["comment"] = "啟動 *) 按鈕 (* 左邊"
        out = compile_ld_to_st(ld)
        self.assertTrue(out["ok"], out)
        again = st_to_ld_ir(out["displaySt"])
        self.assertTrue(again["ok"], again)
        self.assertEqual(again["ldIr"]["variables"][0]["comment"], "啟動 * ) 按鈕 ( * 左邊")

    def test_zh_error_fuzzy_match(self) -> None:
        out = translate_issue({"severity": "error", "line": 4, "msg": "undeclared variable motr"}, ["motor", "start", "stop"])
        self.assertIn("motor", out["zh_hint"])


if __name__ == "__main__":
    unittest.main()
