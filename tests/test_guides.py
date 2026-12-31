"""實戰挑戰的分步引導：照著做到哪一步，就剛好通過到哪一步。

build_exercises.py --verify 直接用引擎檢查同一件事；這裡走瀏覽器用的那條路（plc_edu.bridge），
檢查的是真正會上線的題目檔，順便確認壞掉的引導真的會被抓到。
"""

from __future__ import annotations

import copy
import json
import pathlib
import sys
import unittest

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


class AdvancedGuides(unittest.TestCase):
    def test_every_advanced_exercise_has_steps(self) -> None:
        catalog = json.loads((PACKS / "catalog.json").read_text(encoding="utf-8"))
        bare = [x["exercise_id"] for x in catalog if x["tier"] == "advanced" and not x["guided_count"]]
        self.assertEqual(bare, [])

    def test_each_step_passes_exactly_when_it_is_written(self) -> None:
        for lang in ("", "en"):
            for eid in GUIDES:
                with self.subTest(eid, lang=lang or "zh"):
                    self.assertEqual(check_guide(published(eid, lang), passes, code_diagnostics), [])

    def test_a_broken_guide_is_reported(self) -> None:
        ex = published("BM-11")
        skipped = copy.deepcopy(ex)
        skipped["guided_steps"][1]["check_scenario"] = skipped["guided_steps"][0]["check_scenario"]
        self.assertIn("還沒做第 2 步就通過第 2 步的檢查了", check_guide(skipped, passes, code_diagnostics))
        early = copy.deepcopy(ex)
        early["guided_steps"][0]["check_scenario"] = early["scenario"]
        self.assertIn("照著做到第 1 步，過不了第 1 步的檢查", check_guide(early, passes, code_diagnostics))
        partial = copy.deepcopy(ex)
        partial["guided_steps"][-1]["check_scenario"] = partial["guided_steps"][0]["check_scenario"]
        self.assertIn("最後一步要檢查完整情境", check_guide(partial, passes, code_diagnostics))


if __name__ == "__main__":
    unittest.main()
