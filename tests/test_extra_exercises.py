"""元件練習與補充案例：起始階梯圖編得過但還沒過關，照導引改完之後要過關。"""

from __future__ import annotations

import copy
import json
import pathlib
import re
import sys
import unittest

REPO_ROOT = pathlib.Path(__file__).resolve().parent.parent
PLC_ST_ROOT = REPO_ROOT.parent / "PLC_ST_Auto"
sys.path.insert(0, str(REPO_ROOT / "py_runtime"))
sys.path.insert(0, str(REPO_ROOT / "tools"))
sys.path.insert(0, str(PLC_ST_ROOT))

from build_exercises import opening_diagnostics  # noqa: E402
from exercises_extra import build_extra, coil, contact, parallel, rung, series  # noqa: E402
from plc_edu.bridge import dispatch_json  # noqa: E402

EXERCISES = {e["exercise_id"]: e for e in build_extra()}


def call(kind: str, **params):
    return json.loads(dispatch_json(json.dumps({"type": kind, "params": params})))


def run_ld(ld: dict, scenario: dict) -> tuple[dict, dict]:
    compiled = call("compile.ld", ldIr=ld)
    if not compiled["ok"]:
        return compiled, {"passed": False, "steps": []}
    return compiled, call("test.run", source=compiled["displaySt"], scenario=scenario)


def compare(i: int, op: str, left: str, right: str) -> dict:
    return {"kind": "compare", "id": f"cmp{i}", "op": op, "left": left, "right": right}


def first_fb(ld: dict) -> dict:
    return next(o for r in ld["rungs"] for o in r["outputs"] if o["kind"] == "fb")


def retype(ld: dict, name: str, typ: str) -> None:
    first_fb(ld)["fb_type"] = typ
    next(v for v in ld["variables"] if v["name"] == name)["type"] = typ


def latch(i: int, press: str, out: str, stop: str, *blocks: str) -> dict:
    """按鈕串上互鎖，並聯自保持，最後串停止"""
    start = series(i * 10, contact(i * 10 + 1, press), *[contact(i * 10 + 2 + k, b, "NC") for k, b in enumerate(blocks)])
    return rung(i, "", series(i * 10 + 8, parallel(i, start, contact(i * 10 + 6, out)), *[contact(i * 10 + 7 - k, s, "NC") for k, s in enumerate(stop.split())]), coil(i, out))


def solve(eid: str, ld: dict) -> None:
    """照導引的步驟把起始階梯圖改成答案"""
    r = ld["rungs"]
    if eid == "E-01":
        r.append(rung(1, "", contact(1, "pb"), coil(1, "lamp")))
    elif eid == "E-02":
        r[0]["logic"]["op"] = "NC"
    elif eid == "E-03":
        r[0]["logic"] = series(1, r[0]["logic"], contact(2, "guard_ok"))
    elif eid == "E-04":
        r[0]["logic"] = parallel(1, r[0]["logic"], contact(2, "pb_back"))
    elif eid == "E-05":
        r[0]["outputs"][0]["op"] = "SET"
        r.append(rung(2, "", contact(2, "ack"), coil(2, "alarm_lamp", "RESET")))
    elif eid == "E-06":
        r[0]["logic"]["op"] = "P"
    elif eid == "E-07":
        first_fb(ld)["params"]["PT"] = "T#3s"
    elif eid == "E-08":
        retype(ld, "t1", "TOF")
    elif eid == "E-09":
        retype(ld, "t1", "TP")
    elif eid == "E-10":
        first_fb(ld)["params"].update(PV="5", R="rst")
    elif eid == "E-11":
        first_fb(ld)["params"].update(PV="5", LD="refill")
    elif eid == "E-12":
        r[0]["logic"]["right"] = "30"
    elif eid == "G0-07":
        r[2]["logic"] = series(9, r[2]["logic"], contact(9, "m_on", "NC"))
    elif eid == "B-07":
        r[1]["logic"] = parallel(9, r[1]["logic"], series(8, contact(8, "lamp"), contact(9, "pulse", "NC")))
    elif eid == "L-09":
        ld["rungs"] = [latch(1, "p1", "lamp1", "host_reset", "lamp2", "lamp3"), latch(2, "p2", "lamp2", "host_reset", "lamp1", "lamp3"),
                       latch(3, "p3", "lamp3", "host_reset", "lamp1", "lamp2")]
    elif eid == "L-10":
        ld["rungs"] = [latch(1, "up_pb", "motor_up", "stop_pb top_ls motor_down"), latch(2, "down_pb", "motor_down", "stop_pb bottom_ls motor_up")]
    elif eid == "L-14":
        r[6]["logic"] = series(90, r[6]["logic"], contact(91, "m2", "NC"))
        r.append(rung(8, "", series(92, contact(93, "m2"), contact(94, "m3", "NC")), coil(8, "lamp3")))
        r.append(rung(9, "", contact(95, "m3"), coil(9, "lamp4")))
        r[0]["logic"] = series(96, r[0]["logic"], contact(97, "done", "NC"))
    elif eid == "D-01":
        r[0]["logic"]["items"][0] = parallel(9, contact(1, "start"), contact(9, "fan"))
    elif eid == "D-02":
        r[0]["logic"]["items"][1]["op"] = "NO"
    elif eid == "D-03":
        r[1]["logic"]["items"].append(contact(9, "k_up", "NC"))
    elif eid == "D-04":
        r[1]["logic"]["op"] = "P"
    elif eid == "D-05":
        r[1]["logic"]["var"] = "run"
    elif eid == "A-03":
        ld["rungs"] = [
            rung(1, "", compare(1, "GE", "level", "800"), coil(1, "hi_alarm", "SET")),
            rung(2, "", compare(2, "LE", "level", "750"), coil(2, "hi_alarm", "RESET")),
            rung(3, "", compare(3, "LE", "level", "200"), coil(3, "lo_alarm", "SET")),
            rung(4, "", compare(4, "GE", "level", "250"), coil(4, "lo_alarm", "RESET")),
        ]
    else:
        raise KeyError(eid)


class ExtraExercises(unittest.TestCase):
    def test_reference_declares_every_point(self) -> None:
        for eid, ex in EXERCISES.items():
            for v in ex["variables"]:
                self.assertIn(f"  {v['name']} : {v['type']};", ex["reference_st"], f"{eid} {v['name']}")

    def test_guided_checks_pass_with_the_reference(self) -> None:
        for eid, ex in EXERCISES.items():
            self.assertTrue(ex["guided_steps"], eid)
            for gs in ex["guided_steps"]:
                check = ex["scenario"] if gs["check_scenario"] == "full" else gs["check_scenario"]
                res = call("test.run", source=ex["reference_st"], scenario=check)
                self.assertTrue(res["passed"], f"{eid} {gs['id']}: {[s for s in res['steps'] if not s['passed']] or res.get('error')}")
            self.assertEqual(ex["guided_steps"][-1]["check_scenario"], "full", f"{eid} 最後一步要檢查完整情境")

    def test_starter_ladder_compiles_but_does_not_pass_yet(self) -> None:
        for eid, ex in EXERCISES.items():
            if "starter_ld" not in ex:
                continue
            compiled, res = run_ld(ex["starter_ld"], ex["scenario"])
            self.assertTrue(compiled["ok"], f"{eid}: {compiled.get('diagnostics')} {compiled.get('issues')}")
            self.assertFalse(res["passed"], f"{eid} 的起始階梯圖不應該直接過關")

    def test_following_the_guide_in_ladder_passes(self) -> None:
        for eid, ex in EXERCISES.items():
            if "starter_ld" not in ex:
                continue
            ld = copy.deepcopy(ex["starter_ld"])
            solve(eid, ld)
            compiled, res = run_ld(ld, ex["scenario"])
            self.assertTrue(compiled["ok"], f"{eid}: {compiled.get('diagnostics')} {compiled.get('issues')}")
            self.assertEqual([d for d in compiled.get("diagnostics", []) if d.get("severity") == "error"], [], eid)
            self.assertTrue(res["passed"], f"{eid}: {[s for s in res['steps'] if not s['passed']][:2] or res.get('error')}")

    def test_repair_exercises_ship_the_same_bug_in_both_languages(self) -> None:
        # 除錯練習附的程式要真的有錯，而且階梯圖和 ST 錯在同一個地方
        repairs = {eid: ex for eid, ex in EXERCISES.items() if ex["tier"] == "debug"}
        self.assertEqual(sorted(repairs), ["D-01", "D-02", "D-03", "D-04", "D-05"])
        failing = lambda res: [(i, [c["actual"] for c in s["checks"]]) for i, s in enumerate(res["steps"]) if not s["passed"]]
        for eid, ex in repairs.items():
            st = call("test.run", source=ex["starter_st"], scenario=ex["scenario"])
            _, ld = run_ld(ex["starter_ld"], ex["scenario"])
            self.assertTrue(failing(st), f"{eid} 附的 ST 沒有錯")
            self.assertEqual(failing(st), failing(ld), eid)

    def test_typical_mistakes_fail(self) -> None:
        wrong = {
            "E-02": ("NOT door_closed", "door_closed"),
            "E-03": ("run_sw AND guard_ok", "run_sw OR guard_ok"),
            "E-06": ("IF edge.Q THEN", "IF pb THEN"),
            "E-07": ("T#3s", "T#2s"),
            "E-12": ("temp > 30", "temp >= 30"),
            "G0-07": ("lamp := run AND NOT m_on", "lamp := run"),
            "B-07": ("IF pulse THEN", "IF pb THEN"),
            "L-09": (" AND NOT lamp1 AND NOT lamp3", ""),
            "L-10": (" AND NOT motor_down", ""),
            "L-11": ("(conv2 AND t_off2.Q)", "(NOT run AND t_off2.Q)"),
            "L-12": ("step_t.Q AND (step_no <> 0 OR req)", "step_t.Q"),
            "L-13": ("wash_ccw := step_no = 2 AND lid_closed AND phase = 2", "wash_ccw := step_no = 2 AND phase = 2"),
            "L-14": ("lamp2 := m1 AND NOT m2", "lamp2 := m1"),
            "L-15": ("    pos := 0;\n    fails := fails + 1;", "    fails := fails + 1;"),
            "D-01": ("(start OR fan) AND NOT stop", "start OR (fan AND NOT stop)"),
            "D-02": (" AND ol_ok", ""),
            "D-03": (" AND NOT k_down", ""),
            "D-04": ("IF e10.Q THEN", "IF coin_10 THEN"),
            "D-05": ("horn := run AND NOT t1.Q", "horn := run"),
            "A-01": ("LIMIT(0.0, kpa, 1000.0)", "kpa"),
            "A-02": ("IF raw >= 3600 THEN\n  weight", "IF TRUE THEN\n  weight"),
            "A-03": ("level <= 750", "level < 800"),
            "L-16": ("ELSIF t_sync.Q THEN\n  ready := FALSE;\nEND_IF;", "END_IF;"),
        }
        for eid, (old, new) in wrong.items():
            ex = EXERCISES[eid]
            self.assertIn(old, ex["reference_st"], eid)
            res = call("test.run", source=ex["reference_st"].replace(old, new), scenario=ex["scenario"])
            self.assertFalse(res["passed"], f"{eid}：把「{old}」改成「{new}」應該要被測出來")

    def test_references_open_without_diagnostics(self) -> None:
        # build_exercises.py --verify 會對整個題庫（含起始程式）再查一次
        for eid, ex in EXERCISES.items():
            self.assertEqual(opening_diagnostics(ex), [], eid)

    def test_a_variable_named_after_a_keyword_is_reported(self) -> None:
        # L-12 原本的寫法：`step` 是 IEC 61131-3 的關鍵字，只是提醒、程式照樣過關，所以要另外擋
        ex = copy.deepcopy(EXERCISES["L-12"])
        ex["reference_st"] = re.sub(r"\bstep_no\b", "step", ex["reference_st"])
        self.assertTrue(call("test.run", source=ex["reference_st"], scenario=ex["scenario"])["passed"])
        found = opening_diagnostics(ex)
        self.assertEqual(len(found), 1, found)
        for word in ("參考解第 14 行", "warning", "variable step is an IEC 61131-3 keyword"):
            self.assertIn(word, found[0])
        # 起始程式也一樣要查
        ex["starter_st"] = "PROGRAM P\nVAR_OUTPUT\n  step : INT;\nEND_VAR\nEND_PROGRAM\n"
        self.assertIn("起始程式第 3 行", " ".join(opening_diagnostics(ex)))


if __name__ == "__main__":
    unittest.main()
