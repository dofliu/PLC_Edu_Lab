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


if __name__ == "__main__":
    unittest.main()
