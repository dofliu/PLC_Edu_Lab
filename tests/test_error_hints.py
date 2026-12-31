"""學生常犯的錯，編譯器一定要用中文說清楚。訊息來自真正的 plc_st，不是手寫的樣本。"""

from __future__ import annotations

import json
import pathlib
import sys
import unittest

REPO_ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT / "py_runtime"))
sys.path.insert(0, str(REPO_ROOT.parent / "PLC_ST_Auto"))

from plc_edu.bridge import dispatch_json

HEAD = """PROGRAM P
VAR_INPUT
  start : BOOL;
  stop : BOOL;
  n : INT;
END_VAR
VAR_OUTPUT
  motor : BOOL;
  lamp : BOOL;
END_VAR
VAR
  t1 : TON;
  k : INT;
END_VAR
"""

# 名稱: (程式, 訊息裡要有, 說明裡要有)
MISTAKES = {
    "上一行少分號": ("motor := start\nlamp := stop;", "`lamp` 前面那一句少了分號", "上一行"),
    "最後一句少分號": ("motor := start;\nlamp := stop", "少了分號", "分號"),
    "少了 AND": ("motor := start stop;", "`stop` 前面少了東西", "`AND` 或 `OR`"),
    "用 = 給值": ("motor = start;", "`motor` 後面要接 `:=`", "IF 條件"),
    "少 THEN": ("IF start\n motor := TRUE;\nEND_IF;", "少了 `THEN`", "`IF 條件 THEN`"),
    "少 END_IF": ("IF start THEN\n motor := TRUE;", "還沒結束", "`END_IF;`"),
    "ELSE IF": ("IF start THEN motor := TRUE; ELSE IF stop THEN motor := FALSE; END_IF;", "還沒結束", "`ELSIF`"),
    "END_IF 少分號": ("IF start THEN motor := TRUE; END_IF\nlamp := stop;", "`END_IF` 後面少了分號", "`END_IF;`"),
    "少右括號": ("motor := (start OR stop;", "少了右括號", "數量要一樣"),
    "多右括號": ("motor := start OR stop);", "多了一個右括號", "數量要一樣"),
    "AND 後面沒東西": ("motor := start AND;", "`;` 前面少了東西", "變數或數值"),
    "&&": ("motor := start && stop;", "`&&`", "`AND`"),
    "||": ("motor := start || stop;", "`||`", "`OR`"),
    "!": ("motor := !start;", "`!`", "`NOT`"),
    "==": ("IF n == 3 THEN motor := TRUE; END_IF;", "`==`", "一個等號"),
    "全形分號": ("motor := start；", "全形符號", "`;`"),
    "全形括號": ("motor := （start）;", "全形符號", "`(`"),
    "中文字": ("馬達 := start;", "`馬` 這個字", "註解"),
    "時間沒寫 T#": ("t1(IN := start, PT := 2s);", "`T#`", "`T#2s`"),
    "拼錯變數": ("motor := sttart;", "找不到變數 `sttart`", "`start`"),
    "數字給 BOOL": ("motor := 3;", "INT 不能放進 BOOL", "TRUE 和 FALSE"),
    "計時器當 BOOL": ("motor := t1;", "TON 不能直接當成 BOOL", "`名稱.Q`"),
    "BOOL 相加": ("motor := start + stop;", "不能做加減乘除", "`AND`"),
    "接腳打錯": ("t1(INN := start, PT := T#2s);", "`INN`", "`IN` 和 `PT`"),
    "改寫輸入": ("start := TRUE;", "`start` 是輸入", "按鈕"),
    "計時器在 IF 裡": ("IF start THEN t1(IN := TRUE, PT := T#2s); END_IF;\nmotor := t1.Q;", "條件分支裡面", "移到 IF 外面"),
    "變數區放太後面": ("motor := start;\nVAR x : BOOL; END_VAR", "放在程式前面", "`END_VAR`"),
}


# 測試只設定 start、檢查 motor；規則另外用到 lamp
SCENE = {"scan_ms": 100, "steps": [{"name": "按下啟動", "set": {"start": True}, "expect": {"motor": True}}]}
POINTS = ["start", "stop", "n", "motor", "lamp"]
# 輸出點位 motor 被改名成 motor_run
RENAMED_OUTPUT = HEAD.replace("motor : BOOL", "motor_run : BOOL") + "motor_run := start;\nEND_PROGRAM\n"


def run_test(source: str, scenario: dict = SCENE, points: list[str] = POINTS) -> dict:
    return json.loads(dispatch_json(json.dumps({"id": 1, "type": "test.run", "params": {"source": source, "scenario": scenario, "points": points}})))


def first_issue(source: str) -> dict:
    out = json.loads(dispatch_json(json.dumps({"id": 1, "type": "compile.st", "params": {"source": source}})))
    return (out.get("issues") or [{}])[0]


class ErrorHints(unittest.TestCase):
    def assert_says(self, name: str, source: str, msg: str, hint: str) -> None:
        with self.subTest(name):
            issue = first_issue(source)
            self.assertIn(msg, issue.get("zh_msg", ""), issue)
            self.assertIn(hint, issue.get("zh_hint", ""), issue)

    def test_common_mistakes_are_explained_in_chinese(self) -> None:
        for name, (body, msg, hint) in MISTAKES.items():
            self.assert_says(name, f"{HEAD}{body}\nEND_PROGRAM\n", msg, hint)

    def test_mistakes_around_the_program_frame(self) -> None:
        self.assert_says("沒有 END_PROGRAM", f"{HEAD}motor := start;\n", "找不到程式結尾", "最後一行")
        self.assert_says("END_PROGRAM 後面還有", f"{HEAD}motor := start;\nEND_PROGRAM\nlamp := stop;", "後面還有程式", "最後一行")
        self.assert_says("少 END_VAR", HEAD.replace("  n : INT;\nEND_VAR", "  n : INT;") + "motor := start;\nEND_PROGRAM", "少了 `END_VAR`", "下一段")

    def test_clean_program_has_nothing_to_say(self) -> None:
        self.assertEqual(first_issue(f"{HEAD}motor := start AND NOT stop; // 註解\nEND_PROGRAM\n"), {})


class MissingPoint(unittest.TestCase):
    """程式能跑，但少了測試要用的點位：要說出是哪一個、怎麼補，不能把引擎的原文丟給學生。"""

    def assert_missing(self, res: dict, name: str, says: str, never: tuple[str, ...] = ()) -> None:
        self.assertFalse(res["passed"], res)
        self.assertEqual(res.get("missingPoint"), name, res)
        self.assertIn(f"沒有點位 `{name}`", res["error"])
        self.assertIn(says, res["error"])
        for word in ("unknown variable", *never):
            self.assertNotIn(word, res["error"])

    def test_renamed_output_is_named_with_the_old_declaration(self) -> None:
        # 引擎原文：step 按下啟動: unknown variable motor
        self.assert_missing(run_test(RENAMED_OUTPUT), "motor", "把程式裡的 `motor_run` 都改成 `motor`", never=("按下啟動",))

    def test_missing_input_is_explained_too(self) -> None:
        # 設定輸入時引擎的原文沒有情境名稱：unknown variable start。`go` 和 `start` 不像，就請學生照點位表宣告
        source = HEAD.replace("start : BOOL", "go : BOOL") + "motor := go;\nEND_PROGRAM\n"
        self.assert_missing(run_test(source), "start", "照點位表在 VAR 區宣告它", never=("`go`",))

    def test_point_used_only_by_a_safety_rule(self) -> None:
        # 引擎原文：step 按下啟動: invariant '停止時指示燈要亮': unknown variable lamp
        scene = {**SCENE, "invariants": [{"name": "停止時指示燈要亮", "expr": "NOT stop OR lamp"}]}
        source = HEAD.replace("lamp : BOOL", "lamp_on : BOOL") + "motor := start;\nlamp_on := stop;\nEND_PROGRAM\n"
        self.assert_missing(run_test(source, scene), "lamp", "把程式裡的 `lamp_on` 都改成 `lamp`", never=("invariant",))

    def test_other_points_and_internal_variables_are_not_offered_as_the_renamed_one(self) -> None:
        source = (
            "PROGRAM P\nVAR_INPUT\n  start : BOOL;\nEND_VAR\nVAR_OUTPUT\n  wash_ccw : BOOL;\nEND_VAR\n"
            "VAR\n  wash_cw_t : TON;\nEND_VAR\nwash_ccw := start;\nEND_PROGRAM\n"
        )
        scene = {"scan_ms": 100, "steps": [{"name": "按下啟動", "set": {"start": True}, "expect": {"wash_cw": True}}]}
        res = run_test(source, scene, ["start", "wash_cw", "wash_ccw"])
        self.assert_missing(res, "wash_cw", "照點位表在 VAR 區宣告它", never=("`wash_ccw`", "`wash_cw_t`"))

    def test_other_test_errors_are_left_alone(self) -> None:
        res = run_test(f"{HEAD}motor := start;\nEND_PROGRAM\n", {"scan_ms": 100, "steps": [{"name": "按下啟動", "observe": {"motor": []}}]})
        self.assertIn("observe must map", res["error"])
        self.assertNotIn("missingPoint", res)
        self.assertTrue(run_test(f"{HEAD}motor := start;\nEND_PROGRAM\n")["passed"])


if __name__ == "__main__":
    unittest.main()
