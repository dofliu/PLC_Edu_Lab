"""中英文訊息。原始碼裡寫中文，英文放在 messages_en.py，用中文原文當鍵。

    tr("找不到變數 `{0}`。", name)

沒有翻譯的句子會顯示中文；tests/test_i18n.py 會擋下漏翻的句子。
"""

from __future__ import annotations

import importlib
import re
import sys

LANG = "zh"
_EN: dict[str, str] = {}
_SLOT = re.compile(r"\{(\d+)\}")
# 這些模組在最上層就把文字算好了，換語言時要重新載入
_EAGER = ("plc_edu.error_hints_zh",)


def set_lang(lang: str) -> str:
    """切換訊息的語言，回傳實際採用的語言。"""
    global LANG, _EN
    LANG = "en" if lang == "en" else "zh"
    if LANG == "en" and not _EN:
        from .messages_en import EN

        _EN = EN
    for name in _EAGER:
        if name in sys.modules:
            importlib.reload(sys.modules[name])
    return LANG


def tr(zh: str, *args: object) -> str:
    text = _EN.get(zh, zh) if LANG == "en" else zh
    if not args:
        return text
    return _SLOT.sub(lambda m: str(args[int(m[1])]) if int(m[1]) < len(args) else m[0], text)
