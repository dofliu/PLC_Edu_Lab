"""Layer 1 offline Socratic rule-based AI coach (zero API key required).

Provides a 3-stage hint ladder without leaking full answers:
- Stage 1: Guide student to observe the exact failing cycle/signal or warning.
- Stage 2: Name the underlying PLC concept (double-coil, stop priority, unconditional FB call).
- Stage 3: Give directional next step (still no complete solution code).
"""

from __future__ import annotations

from typing import Any


def generate_offline_hint(ctx: dict[str, Any]) -> dict[str, Any]:
    """Return a structured Socratic hint based on static issues, failing test, and stage (1..3)."""
    stage = max(1, min(3, int(ctx.get("hint_stage") or 1)))
    mode = str(ctx.get("mode") or "LD").upper()
    static_issues = list(ctx.get("static_issues") or [])
    failing = ctx.get("failing_test") or None
    custom_hints = list(ctx.get("exercise_hints") or [])

    # Priority 1: Static / Double-coil / Safety Lint pitfalls
    if static_issues:
        first = static_issues[0]
        code = str(first.get("code") or "")
        msg = str(first.get("zh_msg") or first.get("msg") or "")
        if code == "LD-W01" or "雙線圈" in msg:
            replies = {
                1: "先看看右側警告區指出的那兩個 Rung：它們是不是都控制了同一個輸出變數？",
                2: "這就是經典的「雙線圈覆蓋」問題：PLC 由上往下掃描，最後一個寫入該線圈的 Rung 才會決定實際輸出。",
                3: "試著把兩個控制條件整合成「同一個 Rung 的並聯分支」，或改用成對的 SET / RESET 線圈。改完後再觀察警告是否消失！",
            }
            return {"stage": stage, "source": "rule-coach", "message": replies[stage], "question": "你想保留兩個 Rung 改用 SET/RESET，還是合併成一條並聯條件呢？"}
        if "TON" in msg or "TOF" in msg or "R_TRIG" in msg or "F_TRIG" in msg:
            replies = {
                1: f"編譯檢查提醒了一件很重要的事：「{msg}」請找到對應的那一行或那個功能塊。",
                2: "計時器與邊緣偵測需要**每個掃描週期都被呼叫**，才能正確累積時間、歸零，或比較前後週期的訊號變化。",
                3: "試著把功能塊呼叫移到 `IF` 外面，把原本的條件填進 `IN := ...`（或 `CLK := ...`）。改完再按一次測試看看！",
            }
            return {"stage": stage, "source": "rule-coach", "message": replies[stage], "question": "如果條件變成 FALSE 時沒有呼叫 TON，它的 `.Q` 會發生什麼事？"}
        return {
            "stage": stage,
            "source": "rule-coach",
            "message": f"程式目前還有檢查問題：{msg} {first.get('zh_hint', '')}".strip(),
            "question": "先把這個紅字/黃字修正後，再重新執行一次即時測試好嗎？",
        }

    # Priority 2: Failing scenario / invariant check
    if isinstance(failing, dict):
        step_name = str(failing.get("step_name") or "某個測試步驟")
        cycle = failing.get("cycle")
        inv = failing.get("violated_invariant")
        var = failing.get("var")
        exp = failing.get("expected")
        act = failing.get("actual")
        cycle_txt = f"（第 {cycle} 掃描週期）" if cycle is not None else ""

        if inv:
            replies = {
                1: f"在步驟「{step_name}」{cycle_txt}違反了安全條件：**{inv}**。請把模擬器切到該情境，觀察當下相關接點的能流是亮還是暗？",
                2: "安全/互鎖條件必須擁有最高優先權，也就是說不管前面是不是在啟動或自保持狀態，只要危險或停止條件成立就必須立刻切斷。",
                3: f"檢查輸出 `{var or '相關輸出'}` 的邏輯，確認抑制/停止條件是**串聯在整體並聯迴路之外**（而不是放在其中一個分支裡）。",
            }
            return {"stage": stage, "source": "rule-coach", "message": replies[stage], "question": "如果把該停止/互鎖條件放在並聯分支裡面，會不會被另一條通路繞過？"}

        if stage == 1:
            return {
                "stage": 1,
                "source": "rule-coach",
                "message": f"即時測試在「{step_name}」{cycle_txt}發現差異：`{var}` 預期是 `{exp}`，但實際得到 `{act}`。試著用「+1 掃描」一步步觀察輸入變化時能流怎麼走！",
                "question": "在這個步驟的當下，哪一個輸入訊號剛剛發生變化？",
            }
        if stage == 2 and len(custom_hints) >= 1:
            return {
                "stage": 2,
                "source": "rule-coach",
                "message": custom_hints[min(1, len(custom_hints) - 1)],
                "question": "对照目前畫面的接點/判斷式，你覺得哪一段最接近這個提示？",
            }
        if stage == 3 and len(custom_hints) >= 2:
            return {
                "stage": 3,
                "source": "rule-coach",
                "message": custom_hints[-1],
                "question": "調整完成後，再按一次「執行即時測試」，看看這一步是否變綠燈！",
            }

    # Priority 3: Exercise hints or general encouragement
    if custom_hints:
        idx = min(stage - 1, len(custom_hints) - 1)
        return {
            "stage": stage,
            "source": "rule-coach",
            "message": custom_hints[idx],
            "question": f"在目前的 {mode} 視圖中，你想先從哪個輸出變數開始驗證？",
        }

    return {
        "stage": stage,
        "source": "rule-coach",
        "message": "目前沒有發現明顯的編譯錯誤！建議試試「+1 掃描」或「執行即時測試」，主動去按看看極端組合（例如啟動與停止同時按、斷線/過載跳脫）。",
        "question": "如果兩個按鈕同時被按下，你的程式目前會怎麼反應？",
    }
