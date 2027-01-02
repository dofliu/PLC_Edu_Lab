"""benchmark 題目的分步引導：照著做到哪一步，就剛好通過到哪一步。能用階梯圖做的題目，兩種寫法都檢查。

build_exercises.py --verify 直接用引擎檢查同一件事；這裡走瀏覽器用的那條路（plc_edu.bridge），
檢查的是真正會上線的題目檔，順便確認壞掉的引導真的會被抓到。
"""

from __future__ import annotations

import copy
import json
import pathlib
import sys
import unittest
from unittest import mock

REPO_ROOT = pathlib.Path(__file__).resolve().parent.parent
PLC_ST_ROOT = REPO_ROOT.parent / "PLC_ST_Auto"
sys.path.insert(0, str(REPO_ROOT / "py_runtime"))
sys.path.insert(0, str(REPO_ROOT / "tools"))
sys.path.insert(0, str(PLC_ST_ROOT))

from build_exercises import code_diagnostics  # noqa: E402
from exercises_guides import GUIDES, check_guide  # noqa: E402
from plc_edu.bridge import dispatch_json  # noqa: E402

PACKS = REPO_ROOT / "frontend" / "public" / "exercises"


def published(eid: str, lang: str = "") -> dict:
    return json.loads((PACKS / lang / f"{eid.lower().replace('-', '_')}.json").read_text(encoding="utf-8"))


def passes(code: str, scenario: dict) -> bool:
    return bool(json.loads(dispatch_json(json.dumps({"type": "test.run", "params": {"source": code, "scenario": scenario}})))["passed"])


class BenchmarkGuides(unittest.TestCase):
    def test_every_exercise_has_steps(self) -> None:
        catalog = json.loads((PACKS / "catalog.json").read_text(encoding="utf-8"))
        self.assertEqual([x["exercise_id"] for x in catalog if not x["guided_count"]], [])

    def test_exercises_that_open_in_ladder_bring_a_starter_ladder(self) -> None:
        """預設用階梯圖的題目要附起始階梯圖，不然打開會是 ST；反過來，沒有階梯圖做法的引導預設就是 ST。"""
        for x in json.loads((PACKS / "catalog.json").read_text(encoding="utf-8")):
            ex = published(x["exercise_id"])
            with self.subTest(x["exercise_id"]):
                if ex["default_mode"] == "LD":
                    self.assertTrue(ex.get("starter_ld"))
                if ex["exercise_id"] in GUIDES:
                    self.assertEqual(ex["default_mode"], "LD" if GUIDES[ex["exercise_id"]].ladder else "ST")

    def test_each_step_passes_exactly_when_it_is_written(self) -> None:
        for lang in ("", "en"):
            for eid in GUIDES:
                with self.subTest(eid, lang=lang or "zh"):
                    self.assertEqual(check_guide(published(eid, lang), passes, code_diagnostics), [])

    def test_bm09_pump_really_stops_when_the_mode_changes(self) -> None:
        """題目要求切換模式時泵浦先停。壓力剛好不足時最容易漏掉，完整情境也沒有測到這個情況。"""
        ex = published("BM-09")
        switch = {
            "scan_ms": 100,
            "steps": [
                {"name": "手動運轉中，壓力不足", "set": {"man_start": True, "press_low": True}, "cycles": 1, "expect": {"pump": True}},
                {"name": "切到自動的那次掃描", "set": {"auto_mode": True, "man_start": False}, "cycles": 1, "expect": {"pump": False}},
                {"name": "下一次掃描，依壓力再啟動", "cycles": 1, "expect": {"pump": True}},
            ],
        }
        self.assertFalse(passes(GUIDES["BM-09"].stage(ex["starter_st"], 2), switch))
        self.assertTrue(passes(GUIDES["BM-09"].stage(ex["starter_st"], 3), switch))

    def test_a_broken_guide_is_reported(self) -> None:
        ex = published("BM-11")
        skipped = copy.deepcopy(ex)
        skipped["guided_steps"][1]["check_scenario"] = skipped["guided_steps"][0]["check_scenario"]
        self.assertIn("程式還沒做第 2 步就通過第 2 步的檢查了", check_guide(skipped, passes, code_diagnostics))
        early = copy.deepcopy(ex)
        early["guided_steps"][0]["check_scenario"] = early["scenario"]
        self.assertIn("程式照著做到第 1 步，過不了第 1 步的檢查", check_guide(early, passes, code_diagnostics))
        partial = copy.deepcopy(ex)
        partial["guided_steps"][-1]["check_scenario"] = partial["guided_steps"][0]["check_scenario"]
        self.assertIn("最後一步要檢查完整情境", check_guide(partial, passes, code_diagnostics))

    def test_a_broken_ladder_is_reported(self) -> None:
        ex = published("B-04")
        draw = GUIDES["B-04"].ladder
        with mock.patch.object(GUIDES["B-04"], "ladder", lambda n: draw(min(n, 2))):
            self.assertEqual(check_guide(ex, passes, code_diagnostics), ["階梯圖照著做到第 3 步，過不了第 3 步的檢查"])


if __name__ == "__main__":
    unittest.main()
