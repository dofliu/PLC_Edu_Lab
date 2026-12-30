"""題庫的英文版。

題目的文字（引擎的 benchmark 與 exercises_extra.py）都是中文；英文放在
tools/i18n/exercises_en.json，用中文原文當鍵。build_exercises.py 用它把每一題
另外產生一份放到 exercises/en/。程式碼只翻註解，其他一個字都不動。
"""

from __future__ import annotations

import json
import pathlib
import re
from typing import Any

TABLE_PATH = pathlib.Path(__file__).resolve().parent / "i18n" / "exercises_en.json"
# 中文字與全形標點
HAN = re.compile(r"[\u3000-\u303f\u3400-\u9fff\uff00-\uffef]")
COMMENT = re.compile(r"\(\*(.*?)\*\)", re.S)
CODE_KEYS = {"starter_st", "reference_st"}


def load_table() -> dict[str, str]:
    return json.loads(TABLE_PATH.read_text(encoding="utf-8")) if TABLE_PATH.exists() else {}


def strip_comments(code: str) -> str:
    """拿掉註解與多餘空白，用來確認翻譯沒有動到程式本身。"""
    return re.sub(r"\s+", " ", COMMENT.sub("", code)).strip()


def units(value: Any, key: str = "") -> list[tuple[str, str]]:
    """一份題目裡所有要翻譯的句子：(欄位, 中文)。程式碼欄位只取註解。"""
    out: list[tuple[str, str]] = []
    if isinstance(value, str):
        if not HAN.search(value):
            return out
        if key in CODE_KEYS:
            if HAN.search(COMMENT.sub("", value)):
                raise ValueError(f"{key} 的程式碼裡，註解以外的地方有中文：{value[:80]}")
            out += [(key + " 註解", m[1].strip()) for m in COMMENT.finditer(value) if HAN.search(m[1])]
        else:
            out.append((key, value))
    elif isinstance(value, list):
        for item in value:
            out += units(item, key)
    elif isinstance(value, dict):
        for k, item in value.items():
            if HAN.search(k):
                raise ValueError(f"欄位名稱不能是中文：{k}")
            out += units(item, k)
    return out


def translate(value: Any, table: dict[str, str], missing: list[str], key: str = "") -> Any:
    """回傳英文版；查不到的句子留著中文，並記在 missing。"""

    def look(zh: str) -> str:
        if zh in table:
            return table[zh]
        missing.append(zh)
        return zh

    if isinstance(value, str):
        if not HAN.search(value):
            return value
        if key in CODE_KEYS:
            return COMMENT.sub(lambda m: f"(* {look(m[1].strip())} *)" if HAN.search(m[1]) else m[0], value)
        return look(value)
    if isinstance(value, list):
        return [translate(item, table, missing, key) for item in value]
    if isinstance(value, dict):
        return {k: translate(item, table, missing, k) for k, item in value.items()}
    return value
