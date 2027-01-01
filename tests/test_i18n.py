"""中英文雙語：執行環境的每一句訊息都要有英文，題庫的英文版只能換文字。"""

from __future__ import annotations

import ast
import json
import pathlib
import re
import sys
import unittest

REPO_ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT / "py_runtime"))
sys.path.insert(0, str(REPO_ROOT / "tools"))
sys.path.insert(0, str(REPO_ROOT.parent / "PLC_ST_Auto"))

from i18n_exercises import HAN, load_table, strip_comments, translate, units  # noqa: E402
from plc_edu import i18n  # noqa: E402
from plc_edu.bridge import dispatch_json  # noqa: E402
from plc_edu.messages_en import EN  # noqa: E402

from test_error_hints import HEAD, MISTAKES, POINTS, RENAMED_OUTPUT, SCENE  # noqa: E402

SLOT = re.compile(r"\{\d+\}")


def call(kind: str, **params: object) -> dict:
    return json.loads(dispatch_json(json.dumps({"id": 1, "type": kind, "params": params})))


def message_keys() -> dict[str, str]:
    """py_runtime 裡所有 tr("…") 的句子 → 所在的檔案。"""
    found: dict[str, str] = {}
    for path in sorted((REPO_ROOT / "py_runtime" / "plc_edu").glob("*.py")):
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
            if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id == "tr" and node.args:
                first = node.args[0]
                assert isinstance(first, ast.Constant) and isinstance(first.value, str), f"{path.name}:{node.lineno} tr() 的第一個參數要是固定的字串"
                assert len(set(SLOT.findall(first.value))) == len(node.args) - 1, f"{path.name}:{node.lineno} {{n}} 和參數數量對不上"
                found.setdefault(first.value, path.name)
    return found


class RuntimeMessages(unittest.TestCase):
    def tearDown(self) -> None:
        i18n.set_lang("zh")

    def test_every_message_has_english(self) -> None:
        keys = message_keys()
        self.assertEqual([k for k in keys if k not in EN], [])
        self.assertEqual([k for k in EN if k not in keys], [], "messages_en.py 有用不到的句子")

    def test_english_keeps_slots_and_has_no_chinese(self) -> None:
        for zh, en in EN.items():
            with self.subTest(zh):
                self.assertIsNone(HAN.search(en), en)
                self.assertEqual(sorted(SLOT.findall(zh)), sorted(SLOT.findall(en)))
                # 程式碼片段要原樣保留；片段裡的中文佔位字（`IF 條件 THEN`）可以翻，但片段的數量不能變
                spans_zh, spans_en = (re.findall(r"`[^`]*`", text) for text in (zh, en))
                self.assertEqual(len(spans_zh), len(spans_en))
                for span in spans_zh:
                    if not HAN.search(span):
                        self.assertIn(span, spans_en)

    def test_compiler_errors_are_explained_in_english(self) -> None:
        chinese = {name: call("compile.st", source=f"{HEAD}{body}\nEND_PROGRAM\n")["issues"][0] for name, (body, _, _) in MISTAKES.items()}
        self.assertEqual(call("init", lang="en")["lang"], "en")
        for name, (body, _, _) in MISTAKES.items():
            with self.subTest(name):
                issue = call("compile.st", source=f"{HEAD}{body}\nEND_PROGRAM\n")["issues"][0]
                for field in ("zh_msg", "zh_hint"):
                    self.assertTrue(issue[field].strip(), issue)
                    # 訊息會把學生打的那個字放在 ` ` 裡原樣引用（例如全形分號），那不算沒翻譯
                    self.assertIsNone(HAN.search(re.sub(r"`[^`]*`", "", issue[field])), issue[field])
                # 同一條規則：引擎的原文一樣，只有說明換了語言
                self.assertEqual(issue["msg"], chinese[name]["msg"])
                self.assertNotEqual(issue["zh_msg"], chinese[name]["zh_msg"])
        self.assertEqual(call("init", lang="zh")["lang"], "zh")
        again = call("compile.st", source=f"{HEAD}motor := start\nlamp := stop;\nEND_PROGRAM\n")["issues"][0]
        self.assertIn("少了分號", again["zh_msg"])

    def test_missing_point_is_explained_in_english(self) -> None:
        chinese = call("test.run", source=RENAMED_OUTPUT, scenario=SCENE, points=POINTS)
        call("init", lang="en")
        res = call("test.run", source=RENAMED_OUTPUT, scenario=SCENE, points=POINTS)
        self.assertEqual(res["missingPoint"], chinese["missingPoint"])
        self.assertIsNone(HAN.search(res["error"]), res["error"])
        self.assertIn("no I/O point `motor`", res["error"])
        self.assertIn("change every `motor_run` in the program to `motor`", res["error"])
        self.assertNotIn("unknown variable", res["error"])

    def test_ladder_checker_speaks_english(self) -> None:
        broken = {
            "schema_version": 1,
            "program": "P",
            "variables": [{"name": "a", "type": "BOOL", "dir": "VAR_INPUT"}, {"name": "q", "type": "BOOL", "dir": "VAR_OUTPUT"}],
            "rungs": [
                {"id": "r1", "logic": {"kind": "contact", "id": "c1", "op": "NO", "var": ""}, "outputs": [{"kind": "coil", "id": "o1", "op": "NORMAL", "var": "q"}]},
                {"id": "r2", "logic": {"kind": "contact", "id": "c2", "op": "NO", "var": "a"}, "outputs": [{"kind": "coil", "id": "o2", "op": "NORMAL", "var": "q"}]},
            ],
        }
        zh = call("compile.ld", ldIr=broken)["diagnostics"]
        self.assertEqual([d["code"] for d in zh], ["LD-E01", "LD-W01"])
        self.assertTrue(all(HAN.search(d["msg"]) for d in zh), zh)
        call("init", lang="en")
        en = call("compile.ld", ldIr=broken)["diagnostics"]
        self.assertEqual([d["code"] for d in en], [d["code"] for d in zh])
        for d in en:
            for field in ("msg", "zh_hint"):
                self.assertIsNone(HAN.search(str(d.get(field) or "")), d)
        self.assertIn("`q`", en[1]["msg"])


class ExerciseTable(unittest.TestCase):
    def test_only_comments_change_in_code(self) -> None:
        pack = {
            "title": "馬達啟停",
            "tags": ["自保持"],
            "starter_st": "PROGRAM P\nVAR_INPUT\n  start : BOOL;  (* 啟動按鈕 *)\nEND_VAR\n(* 在此撰寫控制邏輯 *)\nEND_PROGRAM\n",
            "variables": [{"name": "start", "type": "BOOL", "comment": "啟動按鈕"}],
            "scenario": {"steps": [{"name": "按啟動", "set": {"start": True}, "expect": {"motor": True}}]},
        }
        table = {"馬達啟停": "Motor start/stop", "自保持": "seal-in", "啟動按鈕": "Start button", "在此撰寫控制邏輯": "Write the control logic here", "按啟動": "Press start"}
        self.assertEqual(sorted({zh for _, zh in units(pack)}), sorted(table))  # 啟動按鈕出現兩次：點位說明和程式註解
        missing: list[str] = []
        en = translate(pack, table, missing)
        self.assertEqual(missing, [])
        self.assertIsNone(HAN.search(json.dumps(en, ensure_ascii=False)))
        self.assertEqual(en["starter_st"].count("(* Start button *)"), 1)
        self.assertEqual(strip_comments(en["starter_st"]), strip_comments(pack["starter_st"]))
        self.assertEqual(en["scenario"]["steps"][0]["set"], {"start": True})

    def test_missing_sentences_are_reported_not_dropped(self) -> None:
        missing: list[str] = []
        self.assertEqual(translate({"title": "沒翻過的題目"}, {}, missing), {"title": "沒翻過的題目"})
        self.assertEqual(missing, ["沒翻過的題目"])

    def test_code_outside_comments_must_not_hold_chinese(self) -> None:
        with self.assertRaises(ValueError):
            units({"reference_st": "msg := '中文';"})

    def test_table_has_no_chinese_left_and_keeps_code_spans(self) -> None:
        for zh, en in load_table().items():
            with self.subTest(zh[:30]):
                self.assertIsNone(HAN.search(en), en)
                ascii_spans = lambda s: sorted(x for x in re.findall(r"`([^`]*)`", s) if not HAN.search(x))  # noqa: E731
                self.assertEqual(ascii_spans(zh), ascii_spans(en))
                self.assertEqual(zh.count("\n"), en.count("\n"))
                keys = lambda s: sorted(re.findall(r"\[\[\w+\]\]", s))  # noqa: E731
                self.assertEqual(keys(zh), keys(en), "步驟說明的按鈕圖示要一樣")


if __name__ == "__main__":
    unittest.main()
