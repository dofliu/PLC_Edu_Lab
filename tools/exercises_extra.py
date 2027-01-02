"""元件練習、除錯練習、類比訊號與補充案例。build_exercises.py 會把這裡的題目併進題庫。

元件練習（E-xx）一題只練一個元件，起始階梯圖故意留一個地方讓學生改。
除錯練習（D-xx）的起始程式能執行，但是藏了一個現場常見的錯；--verify 會確認它真的過不了測試。
"""

from __future__ import annotations

from typing import Any

IN, OUT, VAR = "VAR_INPUT", "VAR_OUTPUT", "VAR"
T, F = True, False


def var(name: str, comment: str, typ: str = "BOOL", d: str = IN) -> dict[str, Any]:
    return {"name": name, "type": typ, "dir": d, "comment": comment}


def contact(i: int, name: str, op: str = "NO") -> dict[str, Any]:
    return {"kind": "contact", "id": f"n{i}", "op": op, "var": name}


def coil(i: int, name: str, op: str = "NORMAL") -> dict[str, Any]:
    return {"kind": "coil", "id": f"c{i}", "op": op, "var": name}


def compare(i: int, left: str, op: str, right: str) -> dict[str, Any]:
    return {"kind": "compare", "id": f"cmp{i}", "op": op, "left": left, "right": right}


def series(i: int, *items: dict[str, Any]) -> dict[str, Any]:
    return {"kind": "series", "id": f"s{i}", "items": list(items)}


def parallel(i: int, *branches: dict[str, Any]) -> dict[str, Any]:
    return {"kind": "parallel", "id": f"p{i}", "branches": list(branches)}


def fb(i: int, typ: str, inst: str, params: dict[str, str], *outs: dict[str, Any]) -> dict[str, Any]:
    return {"kind": "fb", "id": f"fb{i}", "fb_type": typ, "instance": inst, "params": params, "eno_outputs": list(outs)}


def move(i: int, source: str, target: str) -> dict[str, Any]:
    return {"kind": "box", "id": f"b{i}", "op": "MOVE", "inputs": {"IN": source}, "output": target}


def rung(i: int, comment: str, logic: dict[str, Any], *outs: dict[str, Any]) -> dict[str, Any]:
    return {"id": f"r{i}", "comment": comment, "logic": logic, "outputs": list(outs)}


ALWAYS = {"kind": "true", "id": "t0"}


def st(name: str, sets: dict[str, Any] | None, expect: dict[str, Any], cycles: int | None = None, **more: Any) -> dict[str, Any]:
    """一個測試步驟。more 可以給 ms（改用毫秒）、observe（這段時間內出現過的值）、invariants（這段時間內一直成立的條件）"""
    out: dict[str, Any] = {"name": name, "set": sets or {}}
    if cycles is not None:
        out["cycles"] = cycles
    out.update(more)
    out["expect"] = expect
    return out


def rule(name: str, expr: str) -> dict[str, str]:
    return {"name": name, "expr": expr}


def scen(*steps: dict[str, Any], invariants: list[dict[str, str]] | None = None) -> dict[str, Any]:
    out: dict[str, Any] = {"scan_ms": 100}
    if invariants:
        out["invariants"] = invariants
    out["steps"] = list(steps)
    return out


def guide(i: int, title: str, concept: str, ld: str, st_text: str, check: Any = "full") -> dict[str, Any]:
    return {"id": f"s{i}", "title": f"第 {i} 步：{title}", "concept": concept, "instruction_ld": ld, "instruction_st": st_text, "check_scenario": check}


def program(name: str, variables: list[dict[str, Any]], body: str, extra: str = "") -> str:
    """參考解：宣告照點位表產生，extra 是點位表以外要另外宣告的變數"""
    lines = [f"PROGRAM {name}"]
    for sec in (IN, OUT, VAR):
        items = [v for v in variables if v["dir"] == sec]
        if not items and not (sec == VAR and extra):
            continue
        lines.append(sec)
        lines += [f"  {v['name']} : {v['type']};" for v in items]
        if sec == VAR and extra:
            lines += [f"  {x.strip()}" for x in extra.strip().splitlines()]
        lines.append("END_VAR")
    return "\n".join(lines) + "\n\n" + body.strip() + "\nEND_PROGRAM\n"


def exercise(
    eid: str,
    tier: str,
    difficulty: int,
    title: str,
    tags: list[str],
    description: str,
    variables: list[dict[str, Any]],
    reference: str,
    steps: list[dict[str, Any]],
    scenario: dict[str, Any],
    rungs: list[dict[str, Any]] | None = None,
    ld_types: dict[str, str] | None = None,
    mode: str = "LD",
    starter_st: str | None = None,
) -> dict[str, Any]:
    labels = {"element": "元件練習", "warmup": "入門暖身", "basic": "基礎核心", "debug": "除錯練習", "intermediate": "進階控制", "advanced": "實戰挑戰"}
    ex: dict[str, Any] = {
        "exercise_id": eid,
        "tier": tier,
        "tier_label": labels[tier],
        "difficulty": difficulty,
        "title": title,
        "tags": tags,
        "allowed_modes": ["LD", "ST"],
        "default_mode": mode,
        "scan_ms": 100,
        "widget": "io_panel",
        "description": description,
        "variables": variables,
        "reference_st": reference,
        "guided_steps": steps,
        "scenario": scenario,
    }
    if rungs is not None:
        # 起始階梯圖可以故意把方塊放成另一種（例如該用 TOF 的地方先放 TON）
        ld_vars = [{**v, "type": (ld_types or {}).get(v["name"], v["type"])} for v in variables]
        ex["starter_ld"] = {"schema_version": 1, "program": f"P_{eid.replace('-', '_')}", "variables": ld_vars, "rungs": rungs}
    if starter_st is not None:
        # 沒有給的話，build_exercises.py 會產生只有宣告的空白程式
        ex["starter_st"] = starter_st
    return ex


def _elements() -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []

    # ---------- E-01 常開接點 ----------
    v = [var("pb", "按鈕"), var("lamp", "指示燈", d=OUT)]
    out.append(exercise(
        "E-01", "element", 1, "常開接點（NO）：按著才亮", ["常開接點", "線圈", "第一條階梯"],
        "畫出你的第一條階梯：按鈕 `pb` 按著的時候，指示燈 `lamp` 亮；一放開就熄。\n\n"
        "常開接點（NO）平常是斷開的，它看的訊號變成 TRUE 才接通。線圈畫在最右邊，左邊的路通了它就動作。",
        v, program("NoContact", v, "lamp := pb;"),
        [guide(1, "畫一條階梯：接點在左，線圈在右",
               "一條階梯由左往右讀：左邊的接點是條件，右邊的線圈是結果。常開接點看的訊號是 TRUE 的時候才讓電通過。",
               "按 [[RUNG]]，會放好一個常開接點和一個線圈。確認接點是 `pb`、線圈是 `lamp`，再按住操作盒上的 `pb` 看看。",
               "寫成 `lamp := pb;`。")],
        scen(st("還沒按，燈是熄的", {"pb": F}, {"lamp": F}), st("按住按鈕，燈亮", {"pb": T}, {"lamp": T}), st("放開按鈕，燈熄", {"pb": F}, {"lamp": F})),
        rungs=[],
    ))

    # ---------- E-02 常閉接點 ----------
    v = [var("door_closed", "門關好感應開關（關著是 TRUE）"), var("lamp", "冰箱燈", d=OUT)]
    out.append(exercise(
        "E-02", "element", 1, "常閉接點（NC）：門一開燈就亮", ["常閉接點", "NOT", "反相"],
        "冰箱門上有一個感應開關 `door_closed`：門關著的時候是 TRUE。門一打開，冰箱燈 `lamp` 要亮；門關上就熄。\n\n"
        "常閉接點（NC）和常開相反：平常是通的，它看的訊號變成 TRUE 反而斷開。",
        v, program("NcContact", v, "lamp := NOT door_closed;"),
        [guide(1, "把常開接點改成常閉",
               "常閉接點在訊號是 FALSE 的時候導通。`door_closed` 是 FALSE 代表門開著，這時候燈要亮，所以用常閉。",
               "點 `door_closed` 接點，按 [[SWAP]]，接點中間會多一條斜線。",
               "寫成 `lamp := NOT door_closed;`。")],
        scen(st("門關著，燈熄", {"door_closed": T}, {"lamp": F}), st("門打開，燈亮", {"door_closed": F}, {"lamp": T}), st("門關上，燈熄", {"door_closed": T}, {"lamp": F})),
        rungs=[rung(1, "接點的種類放反了：現在是門關著燈才亮", contact(1, "door_closed"), coil(1, "lamp"))],
    ))

    # ---------- E-03 串聯 ----------
    v = [var("run_sw", "運轉開關"), var("guard_ok", "護罩關好感應開關"), var("motor", "馬達", d=OUT)]
    out.append(exercise(
        "E-03", "element", 1, "串聯（AND）：兩個條件都成立才動", ["串聯", "AND", "安全條件"],
        "機器有一片安全護罩。運轉開關 `run_sw` 打開，而且護罩關好（`guard_ok` 是 TRUE），馬達 `motor` 才能轉；少一個就停。\n\n"
        "兩個接點串在同一條線上，就是「而且」（AND）：兩個都通，電才過得去。",
        v, program("SeriesAnd", v, "motor := run_sw AND guard_ok;"),
        [guide(1, "串上第二個接點",
               "串聯的接點一個接一個排在同一條線上，其中一個斷開，後面就沒有電。",
               "按 [[NO]]，新接點選成 `guard_ok`。",
               "寫成 `motor := run_sw AND guard_ok;`。")],
        scen(st("只打開運轉開關，不轉", {"run_sw": T, "guard_ok": F}, {"motor": F}), st("只關好護罩，不轉", {"run_sw": F, "guard_ok": T}, {"motor": F}),
             st("兩個都成立，馬達轉", {"run_sw": T, "guard_ok": T}, {"motor": T}), st("護罩打開，馬上停", {"guard_ok": F}, {"motor": F})),
        rungs=[rung(1, "只看運轉開關：護罩沒關也會轉", contact(1, "run_sw"), coil(1, "motor"))],
    ))

    # ---------- E-04 並聯 ----------
    v = [var("pb_front", "前門按鈕"), var("pb_back", "後門按鈕"), var("bell", "門鈴", d=OUT)]
    out.append(exercise(
        "E-04", "element", 1, "並聯（OR）：任何一個成立就動", ["並聯", "OR"],
        "前門和後門各有一個按鈕 `pb_front`、`pb_back`，按哪一個，門鈴 `bell` 都要響。\n\n"
        "兩個接點上下並排，就是「或者」（OR）：電有兩條路可以走，通一條就夠了。",
        v, program("ParallelOr", v, "bell := pb_front OR pb_back;"),
        [guide(1, "並聯第二個接點",
               "並聯是多開一條路。任何一條路通了，右邊的線圈就動作。",
               "按 [[ORALL]]，新接點選成 `pb_back`。",
               "寫成 `bell := pb_front OR pb_back;`。")],
        scen(st("都沒按，不響", {"pb_front": F, "pb_back": F}, {"bell": F}), st("按前門，門鈴響", {"pb_front": T}, {"bell": T}),
             st("改按後門，一樣會響", {"pb_front": F, "pb_back": T}, {"bell": T}), st("兩個一起按，還是響", {"pb_front": T}, {"bell": T}),
             st("都放開，停止", {"pb_front": F, "pb_back": F}, {"bell": F})),
        rungs=[rung(1, "後門的按鈕還沒有接上", contact(1, "pb_front"), coil(1, "bell"))],
    ))

    # ---------- E-05 SET / RESET ----------
    v = [var("sensor", "入侵感測器"), var("ack", "確認鍵"), var("alarm_lamp", "警報燈", d=OUT)]
    hold = [st("還沒觸發，燈熄", {"sensor": F, "ack": F}, {"alarm_lamp": F}), st("感測器觸發，燈亮", {"sensor": T}, {"alarm_lamp": T}),
            st("感測器恢復，燈還亮著", {"sensor": F}, {"alarm_lamp": T})]
    out.append(exercise(
        "E-05", "element", 1, "SET 與 RESET 線圈：記住發生過的事", ["SET", "RESET", "栓鎖"],
        "感測器 `sensor` 只要被觸發過一次，警報燈 `alarm_lamp` 就要一直亮著，感測器恢復了也不熄，等人按確認鍵 `ack` 才熄。\n\n"
        "一般線圈每次掃描都跟著條件變。SET 線圈只負責把訊號設成 TRUE，RESET 線圈只負責清成 FALSE，兩個搭配起來就能「記住」。",
        v, program("SetReset", v, "IF sensor THEN\n  alarm_lamp := TRUE;\nEND_IF;\nIF ack THEN\n  alarm_lamp := FALSE;\nEND_IF;"),
        [guide(1, "把線圈改成 SET",
               "SET 線圈在條件成立時把訊號設成 TRUE，條件不成立時什麼都不做，所以訊號會留著。",
               "點 `alarm_lamp` 線圈兩下：第一下選取，第二下換成 SET，中間出現 S。",
               "寫成 `IF sensor THEN alarm_lamp := TRUE; END_IF;`。", scen(*hold)),
         guide(2, "加一條 RESET 把它清掉",
               "有 SET 就要有 RESET，不然設定之後永遠不會熄。",
               "按 [[RUNG]]，接點選成 `ack`，線圈選成 `alarm_lamp`，線圈點到出現 R（RESET）。",
               "再加一段 `IF ack THEN alarm_lamp := FALSE; END_IF;`。")],
        scen(*hold, st("按確認鍵，燈熄", {"ack": T}, {"alarm_lamp": F}), st("放開確認鍵，燈維持熄", {"ack": F}, {"alarm_lamp": F})),
        rungs=[rung(1, "一般線圈：感測器一恢復，燈就熄了", contact(1, "sensor"), coil(1, "alarm_lamp"))],
    ))

    # ---------- E-06 正緣接點 ----------
    v = [var("pb", "計數按鈕"), var("count", "按了幾次", "INT", OUT)]
    out.append(exercise(
        "E-06", "element", 1, "正緣接點（P）：按一下只算一次", ["正緣", "R_TRIG", "掃描"],
        "每按一次 `pb`，`count` 加 1。按著不放不能一直加。\n\n"
        "PLC 每秒掃描很多次。用常開接點，按住的每一次掃描都會加 1；正緣接點（P）只在訊號從 FALSE 變 TRUE 的那一次掃描導通。",
        v, program("EdgeCount", v, "edge(CLK := pb);\nIF edge.Q THEN\n  count := count + 1;\nEND_IF;", "edge : R_TRIG;"),
        [guide(1, "把常開接點換成正緣接點",
               "正緣是「剛按下去的那一瞬間」。接點中間有 P 的，只在訊號由斷變通的那一次掃描讓電通過。",
               "先按住 `pb`，看 `count` 一直往上衝。接著點 `pb` 接點，點到中間出現 P（正緣）。",
               "宣告一個 `R_TRIG`，例如 `edge`。先呼叫 `edge(CLK := pb);`，再用 `edge.Q` 當作加 1 的條件。")],
        scen(st("按住不放（5 次掃描），只加 1", {"pb": T}, {"count": 1}, 5), st("放開", {"pb": F}, {"count": 1}),
             st("再按一次，變成 2", {"pb": T}, {"count": 2}, 3), st("放開", {"pb": F}, {"count": 2}), st("第三次", {"pb": T}, {"count": 3})),
        rungs=[rung(1, "常開接點：按住的每一次掃描都會加 1", contact(1, "pb"),
                    {"kind": "box", "id": "b1", "op": "ADD", "inputs": {"IN1": "count", "IN2": "1"}, "output": "count"})],
    ))

    # ---------- E-07 TON ----------
    v = [var("pb", "啟動按鈕（要按住）"), var("lamp", "運轉指示燈", d=OUT), var("t1", "延遲計時器", "TON", VAR)]
    out.append(exercise(
        "E-07", "element", 1, "通電延遲（TON）：按住滿 3 秒才亮", ["TON", "計時器", "通電延遲"],
        "按住 `pb` 滿 **3 秒**，指示燈 `lamp` 才亮；中途放開就重新計算，放開的時候燈也馬上熄。\n\n"
        "TON 是通電延遲：輸入 IN 持續接通，經過的時間 ET 一路累加，到達設定時間 PT，輸出 Q 才變成 TRUE。IN 一斷，ET 立刻歸零。",
        v, program("TonDrill", v, "t1(IN := pb, PT := T#3s);\nlamp := t1.Q;"),
        [guide(1, "把設定時間改成 3 秒",
               "時間的寫法是 `T#` 加上數字和單位，例如 `T#3s`、`T#500ms`。執行時方塊上會顯示目前的 ET。",
               "在 TON 方塊的 PT 欄位把 `T#1s` 改成 `T#3s`。執行後按住 `pb`，看 ET 一路加到 3000 ms。",
               "寫成 `t1(IN := pb, PT := T#3s);` 和 `lamp := t1.Q;`。")],
        scen(st("按住 2 秒，還沒亮", {"pb": T}, {"lamp": F}, 20), st("再按 1.5 秒，燈亮", {"pb": T}, {"lamp": T}, 15), st("放開，馬上熄", {"pb": F}, {"lamp": F}),
             st("只按 1 秒", {"pb": T}, {"lamp": F}, 10), st("放開", {"pb": F}, {"lamp": F}), st("重新按 2.5 秒，時間有歸零，還是沒亮", {"pb": T}, {"lamp": F}, 25)),
        rungs=[rung(1, "計時器的設定時間 PT 還不對", contact(1, "pb"), fb(1, "TON", "t1", {"PT": "T#1s"}, coil(1, "lamp")))],
    ))

    # ---------- E-08 TOF ----------
    v = [var("sw", "浴室電燈開關"), var("fan", "排風扇", d=OUT), var("t1", "延遲計時器", "TOF", VAR)]
    out.append(exercise(
        "E-08", "element", 1, "斷電延遲（TOF）：關掉後多轉 3 秒", ["TOF", "計時器", "斷電延遲"],
        "浴室的電燈開關 `sw` 一打開，排風扇 `fan` 馬上轉；關掉開關之後，風扇要多轉 **3 秒**才停，把濕氣抽完。\n\n"
        "TOF 是斷電延遲：IN 接通時 Q 立刻是 TRUE；IN 斷開後開始計時，滿了設定時間 Q 才變 FALSE。",
        v, program("TofDrill", v, "t1(IN := sw, PT := T#3s);\nfan := t1.Q;"),
        [guide(1, "把 TON 換成 TOF",
               "TON 延後的是「開始」，TOF 延後的是「結束」。兩種方塊的接腳一樣，只是計時的時機不同。",
               "點一下方塊上的 `TON`，換成 `TOF`。執行後打開再關掉 `sw`，看 ET 在關掉之後才開始加。",
               "把 `t1` 宣告成 `TOF`，寫成 `t1(IN := sw, PT := T#3s);` 和 `fan := t1.Q;`。")],
        scen(st("打開開關，風扇馬上轉", {"sw": T}, {"fan": T}), st("關掉 2 秒，風扇還在轉", {"sw": F}, {"fan": T}, 20), st("再過 1.5 秒，風扇停", {"sw": F}, {"fan": F}, 15),
             st("再打開，馬上轉", {"sw": T}, {"fan": T}), st("關掉 1 秒，還在轉", {"sw": F}, {"fan": T}, 10), st("這時候又打開，風扇沒有停過", {"sw": T}, {"fan": T}, 30)),
        rungs=[rung(1, "現在是通電延遲：開了 3 秒才轉、一關就停，剛好相反", contact(1, "sw"), fb(1, "TON", "t1", {"PT": "T#3s"}, coil(1, "fan")))],
        ld_types={"t1": "TON"},
    ))

    # ---------- E-09 TP ----------
    v = [var("pb", "噴霧按鈕"), var("valve", "噴霧電磁閥", d=OUT), var("t1", "脈波計時器", "TP", VAR)]
    out.append(exercise(
        "E-09", "element", 1, "脈波計時器（TP）：按一下固定噴 2 秒", ["TP", "計時器", "單擊"],
        "按一下 `pb`，噴霧電磁閥 `valve` 固定打開 **2 秒**就關。按得再久也只噴 2 秒。\n\n"
        "TP 是脈波計時器：IN 一接通，Q 立刻變 TRUE 並且維持設定時間 PT，時間到就變 FALSE，和 IN 按多久沒有關係。",
        v, program("TpDrill", v, "t1(IN := pb, PT := T#2s);\nvalve := t1.Q;"),
        [guide(1, "把 TON 換成 TP",
               "TP 輸出的是固定長度的一段時間。要等 IN 斷開、這一段也結束了，才能觸發下一次。",
               "點方塊上的 `TON` 兩下，經過 `TOF` 換成 `TP`。",
               "把 `t1` 宣告成 `TP`，寫成 `t1(IN := pb, PT := T#2s);` 和 `valve := t1.Q;`。")],
        scen(st("按一下，開始噴", {"pb": T}, {"valve": T}, 2), st("放開 1 秒，還在噴", {"pb": F}, {"valve": T}, 10), st("滿 2 秒，自己停", {"pb": F}, {"valve": F}, 12),
             st("按住不放 1 秒，噴霧中", {"pb": T}, {"valve": T}, 10), st("繼續按住 2 秒，早就停了", {"pb": T}, {"valve": F}, 20), st("放開", {"pb": F}, {"valve": F})),
        rungs=[rung(1, "現在要按住 2 秒才噴，而且一放開就停", contact(1, "pb"), fb(1, "TON", "t1", {"PT": "T#2s"}, coil(1, "valve")))],
        ld_types={"t1": "TON"},
    ))

    # ---------- E-10 CTU ----------
    v = [var("sensor", "物件感測器"), var("rst", "歸零鍵"), var("full_lamp", "滿箱燈", d=OUT), var("count", "目前數量", "INT", OUT), var("c1", "上數計數器", "CTU", VAR)]
    counting: list[dict[str, Any]] = []
    for n in range(1, 6):
        counting.append(st(f"第 {n} 個經過", {"sensor": T, "rst": F}, {"count": n, "full_lamp": n >= 5}))
        counting.append(st("物件離開", {"sensor": F}, {"count": n}))
    out.append(exercise(
        "E-10", "element", 1, "上數計數器（CTU）：數到 5 個", ["CTU", "計數器"],
        "輸送帶上每經過一個物件，感測器 `sensor` 就接通一次。數到 **5 個**時滿箱燈 `full_lamp` 亮，`count` 顯示目前數到幾。按歸零鍵 `rst`，數量回到 0、燈熄。\n\n"
        "CTU 是上數計數器：CU 每次由斷變通，目前值 CV 加 1；CV 到達設定值 PV，輸出 Q 變成 TRUE。R 接通時 CV 歸零。",
        v, program("CtuDrill", v, "c1(CU := sensor, R := rst, PV := 5);\ncount := c1.CV;\nfull_lamp := c1.Q;"),
        [guide(1, "設定要數到幾",
               "PV 是目標值。CV 數到 PV 的時候 Q 變成 TRUE。",
               "把 CTU 方塊的 PV 從 `3` 改成 `5`。",
               "寫成 `c1(CU := sensor, R := rst, PV := 5);`，再把 `c1.CV` 交給 `count`、`c1.Q` 交給 `full_lamp`。", scen(*counting)),
         guide(2, "接上歸零",
               "R 接通的那段時間，CV 會被壓在 0，也不會計數。",
               "在 CTU 方塊的 R 欄位填入 `rst`。",
               "確認呼叫裡有 `R := rst`。")],
        scen(*counting, st("按歸零鍵，回到 0", {"rst": T}, {"count": 0, "full_lamp": F}), st("放開歸零鍵，再來一個", {"rst": F, "sensor": T}, {"count": 1, "full_lamp": F})),
        rungs=[rung(1, "設定值和歸零都還沒接好", contact(1, "sensor"), fb(1, "CTU", "c1", {"R": "", "PV": "3"}, coil(1, "full_lamp"))),
               rung(2, "把計數器的目前值送到 count", ALWAYS, move(2, "c1.CV", "count"))],
    ))

    # ---------- E-11 CTD ----------
    v = [var("take", "取料感測器"), var("refill", "補料鍵"), var("empty_lamp", "缺料警示燈", d=OUT), var("remain", "剩餘數量", "INT", OUT), var("c1", "下數計數器", "CTD", VAR)]
    taking: list[dict[str, Any]] = []
    for n in range(4, -1, -1):
        taking.append(st(f"拿走一個，剩 {n} 個", {"take": T}, {"remain": n, "empty_lamp": n == 0}))
        taking.append(st("手離開", {"take": F}, {"remain": n}))
    out.append(exercise(
        "E-11", "element", 1, "下數計數器（CTD）：還剩幾個", ["CTD", "計數器", "倒數"],
        "料架補滿是 **5 個**。每拿走一個，取料感測器 `take` 接通一次，`remain` 減 1；拿到 0 個，缺料燈 `empty_lamp` 亮。按補料鍵 `refill` 回到 5 個。\n\n"
        "CTD 是下數計數器：LD 接通時把設定值 PV 載入 CV；CD 每次由斷變通，CV 減 1；CV 減到 0，輸出 Q 變成 TRUE。剛開機時 CV 是 0，所以要先補料。",
        v, program("CtdDrill", v, "c1(CD := take, LD := refill, PV := 5);\nremain := c1.CV;\nempty_lamp := c1.Q;"),
        [guide(1, "載入滿架的數量",
               "CTD 要先有東西才能往下數。LD 是「載入」：接通時 CV 直接變成 PV。",
               "把 CTD 方塊的 PV 改成 `5`，在 LD 欄位填入 `refill`。",
               "寫成 `c1(CD := take, LD := refill, PV := 5);`，再把 `c1.CV` 交給 `remain`、`c1.Q` 交給 `empty_lamp`。")],
        scen(st("剛開機，架上是空的", {"take": F, "refill": F}, {"remain": 0, "empty_lamp": T}), st("按補料鍵，回到 5 個", {"refill": T}, {"remain": 5, "empty_lamp": F}),
             st("放開補料鍵", {"refill": F}, {"remain": 5, "empty_lamp": F}), *taking),
        rungs=[rung(1, "還沒有載入數量，設定值也不對", contact(1, "take"), fb(1, "CTD", "c1", {"LD": "", "PV": "3"}, coil(1, "empty_lamp"))),
               rung(2, "把計數器的目前值送到 remain", ALWAYS, move(2, "c1.CV", "remain"))],
    ))

    # ---------- E-12 比較 ----------
    v = [var("temp", "機箱溫度（°C）", "INT"), var("fan", "散熱風扇", d=OUT)]
    out.append(exercise(
        "E-12", "element", 1, "比較接點：超過 30 度就開風扇", ["比較", "大於", "邊界值"],
        "機箱溫度 `temp` **高於 30 度**，散熱風扇 `fan` 就轉；30 度以下（包含 30）就停。\n\n"
        "比較接點拿兩個數字來比，結果成立才導通。常用的有大於 `>`、大於等於 `>=`、小於 `<`、等於 `=`。",
        v, program("CompareDrill", v, "fan := temp > 30;"),
        [guide(1, "把比較的數字改成 30",
               "「高於 30」不包含 30，用大於 `>`。包含 30 才用大於等於 `>=`，邊界值最容易寫錯。",
               "把比較方塊右邊的數字改成 `30`。執行後在操作盒輸入不同的溫度試試看。",
               "寫成 `fan := temp > 30;`。")],
        scen(st("25 度，風扇停", {"temp": 25}, {"fan": F}), st("剛好 30 度，還不轉", {"temp": 30}, {"fan": F}), st("31 度，風扇轉", {"temp": 31}, {"fan": T}), st("降到 28 度，風扇停", {"temp": 28}, {"fan": F})),
        rungs=[rung(1, "比較的數字還不對", {"kind": "compare", "id": "cmp1", "op": "GT", "left": "temp", "right": "0"}, coil(1, "fan"))],
    ))
    return out


def _cases() -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []

    # ---------- G0-07 閃爍 ----------
    v = [var("run", "閃爍開關"), var("lamp", "警示燈", d=OUT), var("t_on", "亮的時間", "TON", VAR), var("t_off", "熄的時間", "TON", VAR),
         var("m_on", "亮滿 1 秒", d=VAR), var("m_off", "熄滿 1 秒", d=VAR)]
    out.append(exercise(
        "G0-07", "warmup", 1, "閃爍警示燈（兩個計時器輪流計時）", ["閃爍", "TON", "振盪電路"],
        "打開 `run`，警示燈 `lamp` 以 **亮 1 秒、熄 1 秒** 的節奏一直閃；關掉 `run` 就熄。\n\n"
        "閃爍是兩個計時器互相接力：第一個計「亮多久」，時間到了換第二個計「熄多久」；第二個也到了，就把第一個歸零，從頭再來。警報燈和方向燈都是這樣做的。",
        v, program("BlinkLamp", v, "t_on(IN := run AND NOT m_off, PT := T#1s);\nm_on := t_on.Q;\nt_off(IN := m_on, PT := T#1s);\nm_off := t_off.Q;\nlamp := run AND NOT m_on;"),
        [guide(1, "讓燈在後半段熄掉",
               "`m_on` 在亮滿 1 秒之後變成 TRUE，一直到整個循環結束。燈只要在它還是 FALSE 的那一半亮著就行。",
               "先看兩個計時器怎麼接力。然後點 R03 的空白處，按 [[NC]]，新接點選成 `m_on`。",
               "第一個計時器在 `run` 成立、而且 `m_off` 還沒成立時計時，第二個計時器在 `m_on` 成立時計時；`lamp` 在 `run` 成立、而且 `m_on` 還沒成立時亮。")],
        scen(st("還沒打開，燈熄", {"run": F}, {"lamp": F}), st("打開 0.5 秒，燈亮著", {"run": T}, {"lamp": T}, 5), st("到 1.5 秒，燈熄了", {"run": T}, {"lamp": F}, 10),
             st("到 2.6 秒，又亮了", {"run": T}, {"lamp": T}, 11), st("到 3.6 秒，又熄了", {"run": T}, {"lamp": F}, 10), st("再看 3 秒，一直在閃", {"run": T}, {}, ms=3000, observe={"lamp": [T, F]}),
             st("關掉開關，燈熄", {"run": F}, {"lamp": F})),
        rungs=[rung(1, "亮的時間：熄的時間到了就重新開始", series(1, contact(1, "run"), contact(2, "m_off", "NC")), fb(1, "TON", "t_on", {"PT": "T#1s"}, coil(1, "m_on"))),
               rung(2, "熄的時間：亮滿之後才開始計", contact(3, "m_on"), fb(2, "TON", "t_off", {"PT": "T#1s"}, coil(2, "m_off"))),
               rung(3, "燈現在只會一直亮，還不會閃", contact(4, "run"), coil(3, "lamp"))],
    ))

    # ---------- B-07 交替開關 ----------
    v = [var("pb", "電燈按鈕"), var("lamp", "電燈", d=OUT), var("pulse", "按下瞬間的脈波", d=VAR)]
    out.append(exercise(
        "B-07", "basic", 2, "交替開關（按一下開、再按一下關）", ["上升緣", "交替", "單鍵啟停"],
        "只有一顆按鈕 `pb`：按一下電燈 `lamp` 亮，再按一下熄。按著不放不能一直切換。\n\n"
        "這個電路要回答兩個問題：「剛按下去的那一瞬間」怎麼抓（上升緣），以及「亮著就改成熄、熄著就改成亮」怎麼寫。",
        v, program("ToggleLamp", v, "edge(CLK := pb);\npulse := edge.Q;\nIF pulse THEN\n  lamp := NOT lamp;\nEND_IF;", "edge : R_TRIG;"),
        [guide(1, "補上「亮著、而且沒有按」的那條路",
               "燈要亮有兩種情形：原本熄著、剛好按了一下；或是原本亮著、這次沒有按。兩種情形並聯起來，就是「按一下就換成相反的狀態」。",
               "點 R02 的空白處，按 [[ORALL]]，新接點選成 `lamp`。接著按 [[NC]]，選成 `pulse`。",
               "宣告一個 `R_TRIG` 抓 `pb` 的上升緣。上升緣成立的那一次掃描，把 `lamp` 改成 `NOT lamp`。")],
        scen(st("按一下，燈亮", {"pb": T}, {"lamp": T}), st("按著不放，燈維持亮", {"pb": T}, {"lamp": T}, 5), st("放開，燈還亮著", {"pb": F}, {"lamp": T}, 2),
             st("再按一下，燈熄", {"pb": T}, {"lamp": F}, 3), st("放開，燈維持熄", {"pb": F}, {"lamp": F}, 2), st("第三次按，又亮了", {"pb": T}, {"lamp": T})),
        rungs=[rung(1, "抓出按下去的那一次掃描", contact(1, "pb", "P"), coil(1, "pulse")),
               rung(2, "熄著的時候按一下會亮，可是下一次掃描就熄了", series(1, contact(2, "pulse"), contact(3, "lamp", "NC")), coil(2, "lamp"))],
    ))

    # ---------- L-09 搶答器 ----------
    v = [var("p1", "1 號搶答按鈕"), var("p2", "2 號搶答按鈕"), var("p3", "3 號搶答按鈕"), var("host_reset", "主持人復歸鍵"),
         var("lamp1", "1 號台燈", d=OUT), var("lamp2", "2 號台燈", d=OUT), var("lamp3", "3 號台燈", d=OUT)]
    off = {"lamp1": F, "lamp2": F, "lamp3": F}
    only = lambda n: {**off, f"lamp{n}": T}  # noqa: E731
    out.append(exercise(
        "L-09", "basic", 2, "搶答器（先按先贏＋主持人復歸）", ["生活應用", "自保持", "互鎖"],
        "三位參賽者各有一顆按鈕 `p1`、`p2`、`p3` 和一盞燈。最先按下的人，他的燈亮起來並且保持；之後其他人再按都沒有用。主持人按 `host_reset`，三盞燈全熄，才能搶下一題。\n\n"
        "- 燈要自保持：手放開還亮著。\n- 三盞燈互鎖：已經有人亮了，其他兩盞就不能亮。\n- 復歸優先：按著 `host_reset` 的時候誰按都不亮。\n- 同一次掃描有兩個人一起按，號碼小的贏。",
        v, program("QuizBuzzer", v,
                   "lamp1 := ((p1 AND NOT lamp2 AND NOT lamp3) OR lamp1) AND NOT host_reset;\n"
                   "lamp2 := ((p2 AND NOT lamp1 AND NOT lamp3) OR lamp2) AND NOT host_reset;\n"
                   "lamp3 := ((p3 AND NOT lamp1 AND NOT lamp2) OR lamp3) AND NOT host_reset;"),
        [guide(1, "幫 1 號加上互鎖",
               "互鎖是把別人的輸出的常閉接點串進自己的啟動條件：別人亮了，自己的按鈕就送不出電。互鎖只擋按鈕，不能擋住自保持的那條路，不然自己亮了之後會被擋掉。",
               "點 `p1` 接點，按兩次 [[NC]]，新接點分別選成 `lamp2` 和 `lamp3`。它們要和 `p1` 在同一條分支裡。",
               "讓 `lamp1` 在「`p1` 按下，而且 `lamp2`、`lamp3` 都沒亮」或「`lamp1` 已經亮著」時成立，最後再用 `host_reset` 擋掉。",
               scen(st("1 號按下，燈亮", {"p1": T}, {"lamp1": T}), st("放開，燈保持", {"p1": F}, {"lamp1": T}), st("主持人復歸，燈熄", {"host_reset": T}, {"lamp1": F}))),
         guide(2, "照樣做出 2 號和 3 號",
               "三條迴路長得一樣，只是換了名字。PLC 由上往下掃描，同一瞬間兩個人一起按的時候，寫在上面的那一條先算，所以號碼小的贏。",
               "點 R01 的空白處，按兩次 [[COPY]]。一條換成 `p2` 和 `lamp2`，另一條換成 `p3` 和 `lamp3`，常閉接點放另外兩盞燈。",
               "照 `lamp1` 的寫法完成 `lamp2`、`lamp3`。")],
        scen(st("都沒按，全熄", {"p1": F, "p2": F, "p3": F, "host_reset": F}, off), st("2 號先按，2 號燈亮", {"p2": T}, only(2)), st("2 號放開，燈保持", {"p2": F}, only(2)),
             st("1 號慢了一步，沒有用", {"p1": T}, only(2)), st("3 號也按，沒有用", {"p1": F, "p3": T}, only(2)), st("主持人復歸，全熄", {"p3": F, "host_reset": T}, off),
             st("復歸鍵還按著，搶答無效", {"p1": T}, off), st("放開復歸，3 號搶到", {"host_reset": F, "p1": F, "p3": T}, only(3)),
             st("再復歸一次", {"p3": F, "host_reset": T}, off), st("1 號和 2 號同時按，1 號贏", {"host_reset": F, "p1": T, "p2": T}, only(1))),
        rungs=[rung(1, "1 號：有自保持，還沒有互鎖", series(1, parallel(1, contact(1, "p1"), contact(2, "lamp1")), contact(3, "host_reset", "NC")), coil(1, "lamp1"))],
    ))

    # ---------- L-10 鐵捲門 ----------
    v = [var("up_pb", "上升按鈕"), var("down_pb", "下降按鈕"), var("stop_pb", "停止按鈕"), var("top_ls", "上限極限開關（捲到頂是 TRUE）"), var("bottom_ls", "下限極限開關（降到底是 TRUE）"),
         var("motor_up", "馬達上捲", d=OUT), var("motor_down", "馬達下放", d=OUT)]
    rise = [st("門在最下面，按上升", {"bottom_ls": T, "top_ls": F, "up_pb": T}, {"motor_up": T}), st("放開按鈕，繼續上升", {"up_pb": F, "bottom_ls": F}, {"motor_up": T}),
            st("碰到上限，自己停", {"top_ls": T}, {"motor_up": F})]
    out.append(exercise(
        "L-10", "basic", 2, "鐵捲門（上升、下降、停止與上下限）", ["生活應用", "互鎖", "極限開關", "自保持"],
        "店門口的電動鐵捲門有三顆按鈕。\n\n"
        "- 按一下 `up_pb`，門一路往上捲，碰到上限開關 `top_ls` 自己停。\n- 按一下 `down_pb`，門一路往下放，碰到下限開關 `bottom_ls` 自己停。\n"
        "- 任何時候按 `stop_pb`，門馬上停在原地。\n- `motor_up` 和 `motor_down` 絕對不能同時動作；門在動的時候按反方向的按鈕沒有用，要先按停止。",
        v, program("RollingShutter", v,
                   "motor_up := (up_pb OR motor_up) AND NOT stop_pb AND NOT top_ls AND NOT motor_down;\n"
                   "motor_down := (down_pb OR motor_down) AND NOT stop_pb AND NOT bottom_ls AND NOT motor_up;"),
        [guide(1, "碰到上限就停",
               "極限開關是門自己踩到的感測器。把它的常閉接點串進迴路，門一到位，電就斷了。",
               "點 R01 的空白處，按 [[NC]]，新接點選成 `top_ls`。",
               "讓 `motor_up` 在「按了 `up_pb` 或已經在上升」，而且沒有按停止、也還沒碰到 `top_ls` 時成立。", scen(*rise)),
         guide(2, "做出下降的迴路",
               "下降和上升是對稱的：換成 `down_pb`、`motor_down` 和 `bottom_ls`。",
               "點 R01 的空白處，按 [[COPY]]，把複本的點位換成往下的：`down_pb`、`motor_down`、`bottom_ls`。",
               "照同樣的寫法完成 `motor_down`。",
               scen(st("門在最上面，按下降", {"top_ls": T, "bottom_ls": F, "down_pb": T}, {"motor_down": T}), st("放開按鈕，繼續下降", {"down_pb": F, "top_ls": F}, {"motor_down": T}),
                    st("按停止，停在半路", {"stop_pb": T}, {"motor_down": F}), st("再按下降", {"stop_pb": F, "down_pb": T}, {"motor_down": T}),
                    st("碰到下限，自己停", {"down_pb": F, "bottom_ls": T}, {"motor_down": F}))),
         guide(3, "兩個方向互鎖",
               "上捲和下放的接觸器同時吸合會短路。把對方輸出的常閉接點串進自己的迴路，兩邊就不可能同時成立。",
               "點 R01 的空白處，按 [[NC]]，新接點選成 `motor_down`。R02 也一樣，選成 `motor_up`。",
               "兩個輸出的條件各自再加上「對方沒有動作」。")],
        scen(*[{**s, "expect": {**s["expect"], "motor_down": F}} for s in rise[:2]],
             st("上升中按下降，沒有反應", {"down_pb": T}, {"motor_up": T, "motor_down": F}), st("放開", {"down_pb": F}, {"motor_up": T, "motor_down": F}),
             st("碰到上限，自己停", {"top_ls": T}, {"motor_up": F, "motor_down": F}), st("在最上面再按上升，不動", {"up_pb": T}, {"motor_up": F, "motor_down": F}),
             st("按下降，門往下放", {"up_pb": F, "down_pb": T}, {"motor_up": F, "motor_down": T}), st("離開上限，繼續下降", {"down_pb": F, "top_ls": F}, {"motor_up": F, "motor_down": T}),
             st("下降中按上升，沒有反應", {"up_pb": T}, {"motor_up": F, "motor_down": T}), st("中途按停止，停在半路", {"up_pb": F, "stop_pb": T}, {"motor_up": F, "motor_down": F}),
             st("放開停止，門不會自己動", {"stop_pb": F}, {"motor_up": F, "motor_down": F}), st("再按下降", {"down_pb": T}, {"motor_up": F, "motor_down": T}),
             st("碰到下限，自己停", {"down_pb": F, "bottom_ls": T}, {"motor_up": F, "motor_down": F})),
        rungs=[rung(1, "上升：有自保持和停止，還不會自己停", series(1, parallel(1, contact(1, "up_pb"), contact(2, "motor_up")), contact(3, "stop_pb", "NC")), coil(1, "motor_up"))],
    ))

    # ---------- L-11 三段輸送帶 ----------
    v = [var("start", "啟動按鈕"), var("stop", "停止按鈕"), var("ol", "過載跳脫（任何一台過載）"),
         var("conv1", "1 號輸送帶（進料端）", d=OUT), var("conv2", "2 號輸送帶", d=OUT), var("conv3", "3 號輸送帶（出料端）", d=OUT)]
    c = lambda a, b, d: {"conv1": a, "conv2": b, "conv3": d}  # noqa: E731
    up = [st("按啟動，3 號先轉", {"start": T}, c(F, F, T)), st("1 秒後，還是只有 3 號", {"start": F}, c(F, F, T), 10),
          st("過了 2 秒，2 號加入", {}, c(F, T, T), 15), st("過了 4 秒，三段都在轉", {}, c(T, T, T), 20)]
    out.append(exercise(
        "L-11", "intermediate", 3, "三段輸送帶（順序啟動、逆序停止）", ["生活應用", "順序控制", "TON", "TOF", "過載保護"],
        "三段輸送帶接成一條線，料從 1 號進、3 號出。為了不讓料堆在還沒轉的那一段：\n\n"
        "- **啟動從出料端開始**：按 `start`，`conv3` 先轉；2 秒後 `conv2`；再 2 秒後 `conv1`。\n"
        "- **停止從進料端開始**：按 `stop`，`conv1` 先停；2 秒後 `conv2`；再 2 秒後 `conv3`，讓線上的料走完。\n"
        "- 還沒全部啟動就按 `stop`：還沒轉的那幾段不可以再啟動。\n- `ol` 過載：三段同時立刻停，排除後要重新按 `start`。",
        v, program("ConveyorChain", v,
                   "run := (start OR run) AND NOT stop AND NOT ol;\n\n"
                   "t_on2(IN := run, PT := T#2s);\nt_on1(IN := run, PT := T#4s);\nt_off2(IN := run, PT := T#2s);\nt_off3(IN := run, PT := T#4s);\n\n"
                   "conv3 := (run OR (conv3 AND t_off3.Q)) AND NOT ol;\nconv2 := (t_on2.Q OR (conv2 AND t_off2.Q)) AND NOT ol;\nconv1 := t_on1.Q AND NOT ol;",
                   "run : BOOL;\nt_on2 : TON;\nt_on1 : TON;\nt_off2 : TOF;\nt_off3 : TOF;"),
        [guide(1, "記住運轉指令，再依序啟動",
               "先用自保持記住「正在運轉」。同一個運轉指令推動兩個 TON：2 秒的給 2 號，4 秒的給 1 號，3 號不必等。",
               "先做一條自保持迴路記住運轉指令，再讓它各推動一個 TON 去啟動 2 號和 1 號。",
               "宣告一個 `run` 記住運轉指令，再宣告兩個 TON。`conv3` 跟著 `run`，`conv2`、`conv1` 跟著各自計時器的 `Q`。", scen(*up)),
         guide(2, "逆序停止與過載",
               "停止時 `run` 一消失，TON 的 `Q` 會馬上變 FALSE，所以要另外用 TOF 把 2 號、3 號多留幾秒。TOF 在 `run` 成立時 `Q` 也是 TRUE，要加上「自己本來就在轉」的條件，才不會把還沒啟動的那一段帶起來。",
               "停止的延遲用 TOF；用輸出自己的接點串上 TOF 的 Q，做成「原本在轉才繼續轉」。",
               "再宣告兩個 TOF（2 秒與 4 秒）。`conv2` 多一條路：「自己正在轉，而且 2 秒的 TOF 還沒結束」；`conv3` 同理用 4 秒的。過載時三個輸出都要擋掉。")],
        scen(*up, st("按停止，1 號先停", {"stop": T}, c(F, T, T)), st("1 秒後，2、3 號還在送料", {"stop": F}, c(F, T, T), 10),
             st("過了 2 秒，2 號停", {}, c(F, F, T), 15), st("過了 4 秒，全部停止", {}, c(F, F, F), 20),
             st("重新啟動 1 秒", {"start": T}, c(F, F, T), 10), st("這時候按停止", {"start": F, "stop": T}, c(F, F, T)),
             st("2 號不可以再啟動", {"stop": F}, c(F, F, T), 20), st("3 號轉滿 4 秒後停", {}, c(F, F, F), 25),
             st("再啟動到三段都在轉", {"start": T}, c(T, T, T), 50), st("過載，三段同時停", {"start": F, "ol": T}, c(F, F, F)),
             st("過載排除，不會自己啟動", {"ol": F}, c(F, F, F), 50)),
        mode="ST",
    ))

    # ---------- L-12 行人穿越號誌 ----------
    v = [var("ped_btn", "行人按鈕"), var("car_green", "車道綠燈", d=OUT), var("car_yellow", "車道黃燈", d=OUT), var("car_red", "車道紅燈", d=OUT),
         var("walk_green", "行人綠燈", d=OUT), var("walk_red", "行人紅燈", d=OUT), var("wait_lamp", "「請稍候」指示燈", d=OUT)]
    lights = lambda g, y, r, wg, wr, w=None: {"car_green": g, "car_yellow": y, "car_red": r, "walk_green": wg, "walk_red": wr, **({} if w is None else {"wait_lamp": w})}  # noqa: E731
    safe = [rule("行人綠燈亮的時候，車道一定是紅燈", "NOT walk_green OR car_red"),
            rule("車道的燈只亮一個", "(car_green AND NOT car_yellow AND NOT car_red) OR (NOT car_green AND car_yellow AND NOT car_red) OR (NOT car_green AND NOT car_yellow AND car_red)"),
            rule("行人的紅燈和綠燈不同時亮", "NOT (walk_green AND walk_red)")]
    first = [st("沒有人按，車道一直是綠燈", {"ped_btn": F}, lights(T, F, F, F, T, F), 80, invariants=[rule("沒有請求就不換燈", "car_green")]),
             st("有人按了按鈕：請稍候燈亮，綠燈早就超過 5 秒，馬上換黃燈", {"ped_btn": T}, lights(F, T, F, F, T, T), 2),
             st("黃燈 2 秒、全紅 1 秒之後，行人綠燈亮，請稍候燈熄", {"ped_btn": F}, lights(F, F, T, T, F, F), ms=4000)]
    out.append(exercise(
        "L-12", "intermediate", 3, "行人穿越號誌（按鈕請求＋最短綠燈時間）", ["生活應用", "狀態機", "CASE", "TON", "閃爍"],
        "路段中間的行人穿越道。平常車道綠燈、行人紅燈，有人按了按鈕才換燈。\n\n"
        "1. 按下 `ped_btn`，`wait_lamp` 亮，表示已經收到。\n2. 車道綠燈從變綠算起，至少要亮滿 **5 秒**才可以換燈。\n3. 車道黃燈 **2 秒**，接著車道紅燈。\n"
        "4. 全紅 **1 秒**後，行人綠燈亮 **5 秒**，同時 `wait_lamp` 熄。\n5. 行人綠燈再閃 **3 秒**（亮 0.5 秒、熄 0.5 秒），提醒快走。閃爍時行人紅燈不亮。\n6. 行人紅燈，全紅 **1 秒**後，車道恢復綠燈。\n\n"
        "行人綠燈亮著的 5 秒內再按按鈕不算；開始閃爍之後才按的，要記到下一輪。車道的三個燈任何時候都只亮一個，行人綠燈亮的時候車道一定是紅燈。",
        v, program("PedCrossing", v,
                   "IF ped_btn AND step_no <> 3 THEN\n  req := TRUE;\nEND_IF;\n\n"
                   "CASE step_no OF\n  0, 3: dur := T#5s;\n  1: dur := T#2s;\n  4: dur := T#3s;\nELSE\n  dur := T#1s;\nEND_CASE;\n\n"
                   "step_t(IN := TRUE, PT := dur);\n"
                   "IF step_t.Q AND (step_no <> 0 OR req) THEN\n  step_no := step_no + 1;\n  IF step_no > 5 THEN\n    step_no := 0;\n  END_IF;\n  IF step_no = 3 THEN\n    req := FALSE;\n  END_IF;\n  step_t(IN := FALSE);\nEND_IF;\n\n"
                   "IF step_no = 4 THEN\n  blink_t(IN := TRUE, PT := T#500ms);\n  IF blink_t.Q THEN\n    blink := NOT blink;\n    blink_t(IN := FALSE);\n  END_IF;\nELSE\n  blink := TRUE;\n  blink_t(IN := FALSE);\nEND_IF;\n\n"
                   "car_green := step_no = 0;\ncar_yellow := step_no = 1;\ncar_red := step_no >= 2;\nwalk_green := step_no = 3 OR (step_no = 4 AND blink);\nwalk_red := step_no <= 2 OR step_no = 5;\nwait_lamp := req;",
                   "step_no : INT;\nreq : BOOL;\nstep_t : TON;\ndur : TIME;\nblink_t : TON;\nblink : BOOL;"),
        [guide(1, "記住請求，照順序換燈",
               "把一輪分成六個步驟，用一個整數記住現在在第幾步，再用一個計時器數每一步的時間。第 0 步（車道綠燈）比較特別：時間到了，還要有人按過按鈕才往下走。",
               "這一題的步驟比較多，建議切換到 ST 來寫。",
               "用 `step_no` 記步驟、`req` 記有沒有人按過。每一步的時間到了就加 1，回到 0 的時候重新計時。每個燈在哪幾步亮，直接用 `step_no` 比較。", scen(*first, invariants=safe)),
         guide(2, "行人綠燈閃爍，再回到車道綠燈",
               "閃爍用另一個 0.5 秒的計時器，每滿一次就把一個旗標反相。進到閃爍那一步之前，旗標要先設成 TRUE，才會從「亮」開始閃。",
               "同上，建議用 ST。",
               "再宣告一個 0.5 秒的計時器和一個 `blink` 旗標。`walk_green` 在第 3 步恆亮，在第 4 步跟著 `blink`。")],
        scen(*first, st("行人綠燈第 4 秒，還亮著", {}, lights(F, F, T, T, F, F), ms=3000, invariants=[rule("這段時間行人綠燈一直亮著", "walk_green")]),
             st("開始閃爍，行人紅燈不亮", {}, {"car_red": T, "walk_red": F}, ms=2500, observe={"walk_green": [T, F]}),
             st("閃爍的時候又有人按", {"ped_btn": T}, {"car_red": T, "wait_lamp": T}, 2),
             st("閃完換行人紅燈，全紅 1 秒後車道恢復綠燈，請求還記著", {"ped_btn": F}, lights(T, F, F, F, T, T), ms=4000),
             st("綠燈滿 5 秒，再換一輪", {}, lights(F, T, F, F, T, T), ms=4500), invariants=safe),
        mode="ST",
    ))

    # ---------- L-13 洗衣機 ----------
    v = [var("start", "啟動按鈕"), var("lid_closed", "上蓋關好感應開關"), var("level_hi", "高水位感測器"), var("level_empty", "排空感測器（沒有水是 TRUE）"),
         var("fill_valve", "進水閥", d=OUT), var("wash_cw", "洗滌正轉", d=OUT), var("wash_ccw", "洗滌逆轉", d=OUT), var("drain_pump", "排水泵", d=OUT),
         var("spin", "高速脫水", d=OUT), var("done_lamp", "完成指示燈", d=OUT), var("step_no", "目前步驟", "INT", OUT)]
    quiet = {"fill_valve": F, "wash_cw": F, "wash_ccw": F, "drain_pump": F, "spin": F}
    fill = [st("上蓋開著按啟動，不會開始", {"lid_closed": F, "level_hi": F, "level_empty": T, "start": T}, {"step_no": 0, **quiet}, 2),
            st("放開按鈕，蓋好上蓋", {"start": F, "lid_closed": T}, {"step_no": 0, **quiet}),
            st("按啟動，開始進水", {"start": T}, {"step_no": 1, **quiet, "fill_valve": T}, 2),
            st("水位上升", {"start": F, "level_empty": F}, {"step_no": 1, "fill_valve": T}, 5),
            st("到高水位，關進水，開始正轉", {"level_hi": T}, {"step_no": 2, **quiet, "wash_cw": T}, 2)]
    out.append(exercise(
        "L-13", "advanced", 4, "洗衣機行程（進水、正逆轉洗滌、排水、脫水）", ["生活應用", "順序控制", "CASE", "TON", "安全連鎖", "迴圈計數"],
        "單槽洗衣機的一次完整行程。蓋好上蓋、按一下 `start` 開始：\n\n"
        "1. **進水**：開 `fill_valve`，到高水位 `level_hi` 關閉。\n2. **洗滌**：正轉 3 秒 → 停 1 秒 → 逆轉 3 秒 → 停 1 秒，一共做 **3 輪**。\n"
        "3. **排水**：開 `drain_pump`，到 `level_empty` 為止。\n4. **脫水**：`spin` 和 `drain_pump` 一起開 **5 秒**。\n5. **完成**：`done_lamp` 亮，打開上蓋取衣後熄滅，回到待機。\n\n"
        "安全與例外：\n- 上蓋沒關好，按 `start` 不會開始。\n- 行程中打開上蓋：所有輸出立刻關閉；蓋回去之後從同一個動作繼續，這個動作的時間重新計。\n"
        "- `wash_cw` 和 `wash_ccw` 不能同時動作；`fill_valve` 和 `drain_pump` 不能同時開。\n- `step_no` 輸出目前步驟：0 待機、1 進水、2 洗滌、3 排水、4 脫水、5 完成。",
        v, program("WashingMachine", v,
                   "start_edge(CLK := start);\n\n"
                   "IF phase = 0 OR phase = 2 THEN\n  phase_len := T#3s;\nELSE\n  phase_len := T#1s;\nEND_IF;\n"
                   "t_phase(IN := step_no = 2 AND lid_closed, PT := phase_len);\nt_spin(IN := step_no = 4 AND lid_closed, PT := T#5s);\n\n"
                   "CASE step_no OF\n"
                   "  0:\n    IF start_edge.Q AND lid_closed THEN\n      step_no := 1;\n    END_IF;\n"
                   "  1:\n    IF lid_closed AND level_hi THEN\n      step_no := 2;\n      phase := 0;\n      rounds := 0;\n    END_IF;\n"
                   "  2:\n    IF t_phase.Q THEN\n      t_phase(IN := FALSE);\n      phase := phase + 1;\n      IF phase > 3 THEN\n        phase := 0;\n        rounds := rounds + 1;\n      END_IF;\n"
                   "      IF rounds >= 3 THEN\n        step_no := 3;\n      END_IF;\n    END_IF;\n"
                   "  3:\n    IF lid_closed AND level_empty THEN\n      step_no := 4;\n    END_IF;\n"
                   "  4:\n    IF t_spin.Q THEN\n      step_no := 5;\n    END_IF;\n"
                   "  5:\n    IF NOT lid_closed THEN\n      step_no := 0;\n    END_IF;\nEND_CASE;\n\n"
                   "fill_valve := step_no = 1 AND lid_closed AND NOT level_hi;\nwash_cw := step_no = 2 AND lid_closed AND phase = 0;\nwash_ccw := step_no = 2 AND lid_closed AND phase = 2;\n"
                   "drain_pump := (step_no = 3 OR step_no = 4) AND lid_closed;\nspin := step_no = 4 AND lid_closed;\ndone_lamp := step_no = 5;",
                   "start_edge : R_TRIG;\nphase : INT;\nrounds : INT;\nt_phase : TON;\nt_spin : TON;\nphase_len : TIME;"),
        [guide(1, "從待機到進水，再到開始洗滌",
               "整個行程是一個步驟接一個步驟，每一步有自己的結束條件：進水看水位，洗滌看時間。用 `step_no` 記住現在在哪一步，輸出只看 `step_no` 決定。",
               "這一題的步驟很多，建議切換到 ST 來寫。",
               "用 `CASE step_no OF` 寫每一步的結束條件。啟動要抓 `start` 的上升緣，而且上蓋要關著。`fill_valve` 只在第 1 步、而且還沒到高水位時開。", scen(*fill)),
         guide(2, "洗滌的四個小動作做三輪",
               "洗滌裡面還有一層：正轉、停、逆轉、停。再用一個整數記小動作，一個計時器數時間，每做完一輪就把輪數加 1。",
               "同上，建議用 ST。",
               "宣告 `phase` 記小動作、`rounds` 記做了幾輪。計時器時間到就換下一個小動作，並且重新計時；滿 3 輪進到排水。",
               scen(*fill, st("正轉 3 秒後停 1 秒", {}, {"step_no": 2, "wash_cw": F, "wash_ccw": F}, 35), st("接著逆轉", {}, {"step_no": 2, "wash_cw": F, "wash_ccw": T}, 9),
                    st("做完 3 輪，開始排水", {}, {"step_no": 3, **quiet, "drain_pump": T}, 240))),
         guide(3, "開蓋暫停、排水、脫水與完成",
               "安全條件要寫在輸出那一層：不管在哪一步，上蓋一開，輸出全部是 FALSE。計時器的輸入也要加上「上蓋關著」，開蓋時時間才會歸零重算。",
               "同上，建議用 ST。",
               "每個輸出的條件都加上 `lid_closed`。排水到 `level_empty` 進脫水，脫水 5 秒後完成；完成後打開上蓋才回到待機。")],
        scen(*fill, st("正轉 3 秒後停 1 秒", {}, {"step_no": 2, "wash_cw": F, "wash_ccw": F}, 35), st("接著逆轉", {}, {"step_no": 2, "wash_cw": F, "wash_ccw": T}, 9),
             st("洗滌中打開上蓋，全部停止", {"lid_closed": F}, {"step_no": 2, **quiet}, 2), st("蓋回去，逆轉重新計時", {"lid_closed": T}, {"step_no": 2, "wash_ccw": T, "wash_cw": F}, 25),
             st("做完 3 輪，開始排水", {}, {"step_no": 3, **quiet, "drain_pump": T}, 240), st("水位下降", {"level_hi": F}, {"step_no": 3, "drain_pump": T, "fill_valve": F}, 5),
             st("排空，開始脫水", {"level_empty": T}, {"step_no": 4, "spin": T, "drain_pump": T, "fill_valve": F}, 2),
             st("脫水 5 秒後完成，完成燈亮", {}, {"step_no": 5, **quiet, "done_lamp": T}, 55), st("打開上蓋取衣，回到待機", {"lid_closed": F}, {"step_no": 0, "done_lamp": F, **quiet}, 2)),
        mode="ST",
    ))

    # ---------- L-14 跑馬燈 ----------
    v = [var("run", "跑馬燈開關"), var("lamp1", "1 號燈", d=OUT), var("lamp2", "2 號燈", d=OUT), var("lamp3", "3 號燈", d=OUT), var("lamp4", "4 號燈", d=OUT),
         var("go", "這一輪還在跑", d=VAR), var("t1", "1 號燈亮到第幾秒", "TON", VAR), var("t2", "2 號燈亮到第幾秒", "TON", VAR),
         var("t3", "3 號燈亮到第幾秒", "TON", VAR), var("t4", "4 號燈亮到第幾秒", "TON", VAR),
         var("m1", "滿 1 秒", d=VAR), var("m2", "滿 2 秒", d=VAR), var("m3", "滿 3 秒", d=VAR), var("done", "滿 4 秒，一輪跑完", d=VAR)]
    dark = {"lamp1": F, "lamp2": F, "lamp3": F, "lamp4": F}
    one = lambda n: {**dark, f"lamp{n}": T}  # noqa: E731
    pairs = " AND ".join(f"NOT (lamp{a} AND lamp{b})" for a in range(1, 5) for b in range(a + 1, 5))
    chase_rules = [rule("同一時間最多只亮一盞", pairs), rule("開關開著的時候，一定有一盞亮著", "NOT run OR lamp1 OR lamp2 OR lamp3 OR lamp4"),
                   rule("開關關著的時候，不可以有燈亮", "run OR NOT (lamp1 OR lamp2 OR lamp3 OR lamp4)")]
    lap = [st("打開 0.5 秒，1 號亮", {"run": T}, one(1), 5), st("到 1.6 秒，換 2 號", {}, one(2), 11), st("到 2.7 秒，換 3 號", {}, one(3), 11), st("到 3.9 秒，換 4 號", {}, one(4), 12)]
    out.append(exercise(
        "L-14", "basic", 2, "跑馬燈（四盞燈輪流亮）", ["生活應用", "TON", "順序控制", "循環"],
        "招牌上有四盞燈 `lamp1`–`lamp4`。打開 `run`，燈從 1 號開始 **一次只亮一盞、每盞亮 1 秒**，4 號亮完回到 1 號，一直循環。關掉 `run`，燈全熄；下次打開要從 1 號重新開始。\n\n"
        "做法是讓四個計時器同時開始計時，設定值分別是 1、2、3、4 秒：\n\n"
        "- 第 1 個還沒到：1 號亮。\n- 第 1 個到了、第 2 個還沒到：2 號亮。3 號、4 號依此類推。\n- 第 4 個也到了：把四個計時器一起歸零，從頭再來。",
        v, program("ChaserLights", v,
                   "go := run AND NOT done;\n\n"
                   "t1(IN := go, PT := T#1s);\nm1 := t1.Q;\nt2(IN := go, PT := T#2s);\nm2 := t2.Q;\nt3(IN := go, PT := T#3s);\nm3 := t3.Q;\nt4(IN := go, PT := T#4s);\ndone := t4.Q;\n\n"
                   "lamp1 := run AND NOT m1;\nlamp2 := m1 AND NOT m2;\nlamp3 := m2 AND NOT m3;\nlamp4 := m3;"),
        [guide(1, "2 號燈亮滿 1 秒要熄掉",
               "每一盞燈都夾在兩個計時器中間：前一個到了才亮，自己的那一個到了就熄。「到了才亮」用常開接點，「到了就熄」用常閉接點。",
               "先看 2 號燈亮了之後就不熄了。然後點 `lamp2` 那一條的空白處，按 [[NC]]，新接點選成 `m2`。",
               "`lamp1` 在 `run` 成立、而且 `m1` 還沒成立時亮；`lamp2` 在 `m1` 成立、而且 `m2` 還沒成立時亮。",
               scen(st("打開 0.5 秒，1 號亮", {"run": T}, {"lamp1": T, "lamp2": F}, 5), st("到 1.6 秒，換 2 號", {}, {"lamp1": F, "lamp2": T}, 11), st("到 2.7 秒，2 號要熄了", {}, {"lamp1": F, "lamp2": F}, 11))),
         guide(2, "照樣做出 3 號和 4 號",
               "3 號夾在 `m2` 和 `m3` 中間。4 號是最後一盞，`m3` 成立就亮，一直亮到這一輪結束。",
               "按 [[RUNG]]，接點選成 `m2`，按 [[NC]] 加上 `m3`，線圈選成 `lamp3`。再按一次 [[RUNG]]，接點選成 `m3`，線圈選成 `lamp4`。",
               "`lamp3` 在 `m2` 成立、而且 `m3` 還沒成立時亮；`lamp4` 直接跟著 `m3`。", scen(*lap)),
         guide(3, "跑完一輪，從頭再來",
               "四個計時器都由 `go` 推動。`done` 成立的下一次掃描，讓 `go` 斷開一下，四個計時器就一起歸零；再下一次掃描 `go` 又成立，新的一輪開始。這和「閃爍警示燈」用的是同一招。",
               "點 R01 的空白處，按 [[NC]]，新接點選成 `done`。",
               "`go` 在 `run` 成立、而且 `done` 還沒成立時成立。四個計時器的 IN 都接 `go`。")],
        scen(st("還沒打開，四盞都熄", {"run": F}, dark), *lap, st("到 5.1 秒，回到 1 號", {}, one(1), 12),
             st("再看 5 秒，四盞輪流亮", {}, {}, ms=5000, observe={f"lamp{n}": [T, F] for n in range(1, 5)}),
             st("關掉開關，全熄", {"run": F}, dark), st("再打開，1 號亮", {"run": T}, one(1), 4), st("過 1.1 秒，換 2 號", {}, one(2), 11),
             st("2 號亮著的時候關掉，全熄", {"run": F}, dark), st("再打開，要從 1 號重新開始", {"run": T}, one(1), 3), invariants=chase_rules),
        rungs=[rung(1, "這一輪還在跑：現在跑完一輪不會重來", contact(1, "run"), coil(1, "go")),
               rung(2, "四個計時器一起開始，設定值一個比一個長", contact(2, "go"), fb(1, "TON", "t1", {"PT": "T#1s"}, coil(2, "m1"))),
               rung(3, "", contact(3, "go"), fb(2, "TON", "t2", {"PT": "T#2s"}, coil(3, "m2"))),
               rung(4, "", contact(4, "go"), fb(3, "TON", "t3", {"PT": "T#3s"}, coil(4, "m3"))),
               rung(5, "", contact(5, "go"), fb(4, "TON", "t4", {"PT": "T#4s"}, coil(5, "done"))),
               rung(6, "1 號：第 1 個計時器還沒到的時候亮", series(1, contact(6, "run"), contact(7, "m1", "NC")), coil(6, "lamp1")),
               rung(7, "2 號：亮了之後還不會熄", contact(8, "m1"), coil(7, "lamp2"))],
    ))

    # ---------- L-15 密碼鎖 ----------
    v = [var("k1", "1 號按鍵"), var("k2", "2 號按鍵"), var("k3", "3 號按鍵"), var("k4", "4 號按鍵"), var("admin_reset", "管理員復歸鍵"),
         var("unlock", "電磁鎖（TRUE 是開鎖）", d=OUT), var("alarm", "警報器", d=OUT)]
    locked, opened = {"unlock": F, "alarm": F}, {"unlock": T, "alarm": F}

    def tap(n: int, name: str, expect: dict[str, Any], hold: int = 1) -> list[dict[str, Any]]:
        return [st(name, {f"k{n}": T}, expect, hold), st(f"放開 {n}", {f"k{n}": F}, expect)]

    code = [*tap(2, "按 2，第一碼對了", locked), *tap(4, "按 4，第二碼對了", locked), *tap(1, "按 1，三碼都對，開鎖", opened)]
    relock = [st("第 2.5 秒，鎖還開著", {}, opened, 22), st("過了 3 秒，自動鎖回去", {}, locked, 10)]
    out.append(exercise(
        "L-15", "intermediate", 3, "密碼鎖（照順序按對三碼才開）", ["生活應用", "順序控制", "上升緣", "計數", "TON"],
        "門口的密碼鎖有四顆按鍵 `k1`–`k4`，密碼是 **2 → 4 → 1**，三碼要照順序按。\n\n"
        "- 三碼都按對，電磁鎖 `unlock` 打開 **3 秒**，然後自動鎖回去。\n"
        "- 按錯任何一顆，前面按對的都不算，要從第一碼重新輸入。按錯的那一下本身也不算第一碼。\n"
        "- **累計按錯 3 次**，警報 `alarm` 響，鍵盤鎖住，再按什麼都沒有用，要管理員按 `admin_reset` 才解除。\n"
        "- 開鎖成功或管理員復歸，錯誤次數歸零。\n"
        "- 按鍵只在按下去的那一瞬間算一次，按著不放不會重複算。開鎖的 3 秒內按鍵不算。",
        v, program("CodeLock", v,
                   "e1(CLK := k1);\ne2(CLK := k2);\ne3(CLK := k3);\ne4(CLK := k4);\n"
                   "pressed := e1.Q OR e2.Q OR e3.Q OR e4.Q;\n"
                   "good := (pos = 0 AND e2.Q) OR (pos = 1 AND e4.Q) OR (pos = 2 AND e1.Q);\n\n"
                   "t_open(IN := unlock, PT := T#3s);\nIF t_open.Q THEN\n  unlock := FALSE;\nEND_IF;\n\n"
                   "IF admin_reset THEN\n  alarm := FALSE;\n  fails := 0;\n  pos := 0;\n"
                   "ELSIF pressed AND NOT unlock AND NOT alarm THEN\n"
                   "  IF good THEN\n    pos := pos + 1;\n    IF pos >= 3 THEN\n      unlock := TRUE;\n      pos := 0;\n      fails := 0;\n    END_IF;\n"
                   "  ELSE\n    pos := 0;\n    fails := fails + 1;\n    IF fails >= 3 THEN\n      alarm := TRUE;\n    END_IF;\n  END_IF;\nEND_IF;",
                   "e1 : R_TRIG;\ne2 : R_TRIG;\ne3 : R_TRIG;\ne4 : R_TRIG;\npressed : BOOL;\ngood : BOOL;\npos : INT;\nfails : INT;\nt_open : TON;"),
        [guide(1, "照順序按對三碼，開鎖 3 秒",
               "用一個整數 `pos` 記住「已經按對幾碼」。每一碼只認一顆鍵：`pos` 是 0 的時候等 2，是 1 的時候等 4，是 2 的時候等 1。按鍵要抓上升緣，不然按著不放會被當成按了好幾次。",
               "這一題要記順序和次數，建議切換到 ST 來寫。",
               "幫四顆鍵各宣告一個 `R_TRIG`。按對了 `pos` 加 1，加到 3 就把 `unlock` 設成 TRUE、`pos` 歸零。再用一個 3 秒的 TON 計 `unlock` 開了多久，時間到就設回 FALSE。",
               scen(st("沒有人按，鎖著", {"k1": F, "k2": F, "k3": F, "k4": F, "admin_reset": F}, locked), *code, *relock,
                    *tap(2, "只按前兩碼", locked), *tap(4, "還差一碼，不會開", locked))),
         guide(2, "按錯就從頭來",
               "每次有鍵按下，先判斷是不是現在等的那一顆。不是的話把 `pos` 歸零。開鎖的那 3 秒不要理會按鍵。",
               "同上，建議用 ST。",
               "先算出「有鍵按下」和「按對了」兩個條件。有鍵按下、而且鎖沒有開著的時候才處理：按對了往下一碼，按錯了 `pos` 歸零。",
               scen(*tap(2, "按 2", locked), *tap(4, "按 4", locked), *tap(3, "第三碼按成 3，錯了", locked), *tap(1, "這時候補按 1，不會開", locked),
                    *tap(2, "從頭來：按住 2 不放", locked, 5), *tap(4, "按 4", locked), *tap(1, "按 1，開鎖", opened))),
         guide(3, "錯 3 次響警報，管理員才能解除",
               "再用一個整數記錯了幾次。警報響的時候鍵盤要鎖住，所以「處理按鍵」的條件還要加上警報沒有響。`admin_reset` 寫在最前面，優先權最高。",
               "同上，建議用 ST。",
               "按錯時 `fails` 加 1，滿 3 就把 `alarm` 設成 TRUE。開鎖成功時 `fails` 歸零。`admin_reset` 成立時清掉 `alarm`、`fails` 和 `pos`。")],
        scen(st("沒有人按，鎖著", {"k1": F, "k2": F, "k3": F, "k4": F, "admin_reset": F}, locked), *code,
             *tap(3, "開鎖的時候按鍵不算", opened, 3), *relock,
             *tap(2, "再輸入一次：按 2", locked), *tap(4, "按 4", locked), *tap(3, "第三碼按成 3，錯了", locked), *tap(1, "這時候補按 1，不會開", locked),
             *tap(2, "從頭來：按住 2 不放，只算一次", locked, 5), *tap(4, "按 4", locked), *tap(1, "按 1，開鎖，錯誤次數歸零", opened), *relock,
             *tap(3, "按錯第 1 次", locked), *tap(3, "按錯第 2 次，還沒有警報", locked), *tap(3, "按錯第 3 次，警報響", {"unlock": F, "alarm": T}),
             *tap(2, "警報中輸入正確密碼", {"unlock": F, "alarm": T}), *tap(4, "按 4", {"unlock": F, "alarm": T}), *tap(1, "按 1，鎖不會開", {"unlock": F, "alarm": T}),
             st("管理員復歸，警報解除", {"admin_reset": T}, locked), st("放開復歸鍵", {"admin_reset": F}, locked),
             *tap(2, "復歸之後：按 2", locked), *tap(4, "按 4", locked), *tap(1, "按 1，正常開鎖", opened)),
        mode="ST",
    ))

    # ---------- L-16 雙手啟動沖床 ----------
    v = [var("pb_left", "左手啟動按鈕"), var("pb_right", "右手啟動按鈕"), var("bottom_ls", "下死點極限開關（壓到底是 TRUE）"),
         var("press_down", "下壓電磁閥（FALSE 時滑塊自己回升）", d=OUT)]
    up, down = {"press_down": F}, {"press_down": T}
    hands_off = st("兩手都放開", {"pb_left": F, "pb_right": F}, up)
    idle = st("兩手都沒按，滑塊停在上面", {"pb_left": F, "pb_right": F, "bottom_ls": F}, up)
    press_rules = [rule("少一隻手按著，就不可以下壓", "NOT press_down OR (pb_left AND pb_right)"), rule("到了下死點，就不可以再往下壓", "NOT (press_down AND bottom_ls)")]
    stroke = [st("兩手同時按下，開始下壓", {"pb_left": T, "pb_right": T, "bottom_ls": F}, down), st("兩手按著，繼續下壓", {}, down, 5), st("壓到下死點，停止下壓", {"bottom_ls": T}, up)]
    repeat = [st("滑塊回升，兩手還按著，不會再壓第二次", {"bottom_ls": F}, up, 10), st("只放開左手", {"pb_left": F}, up, 2), st("左手按回去，還是不行", {"pb_left": T}, up, 3), hands_off]
    out.append(exercise(
        "L-16", "intermediate", 3, "雙手啟動沖床（同步、防連沖）", ["工業應用", "安全連鎖", "TON", "自保持", "防連沖"],
        "沖床的滑塊壓下來的時候，手絕對不能在模具裡面。所以啟動按鈕有兩顆，分開裝在機台兩邊：**兩隻手都按著，滑塊才會下壓**。\n\n"
        "- **雙手**：`pb_left` 和 `pb_right` 都按著，`press_down` 才成立。任何一顆放開，`press_down` 馬上變成 FALSE，滑塊自己回升。\n"
        "- **同步**：兩顆要在 **0.5 秒內**先後按下。只按著一顆超過 0.5 秒，這一次就不算，再按另一顆也不啟動。\n"
        "- **防連沖**：壓到下死點 `bottom_ls`，`press_down` 就要變成 FALSE。兩手還按著，也不可以再壓第二次。\n"
        "- **重新放開**：不管是壓完了、中途放開，還是超過 0.5 秒，都要兩隻手都放開，才可以啟動下一次。這樣就不能用膠帶把其中一顆黏住。\n\n"
        "真實的機台要用通過認證的雙手控制安全繼電器（ISO 13851），不能只靠一般的 PLC 程式。這一題練習的是它裡面的邏輯。\n\n"
        "用滑鼠操作時，先在波形面板勾選「按鈕按下後不彈回（方便同時按兩顆）」，再在 0.5 秒內把兩顆都點下去。來不及的話，先按「暫停」，兩顆都點好再按「執行」。",
        v, program("TwoHandPress", v,
                   "both := pb_left AND pb_right;\nnone := NOT pb_left AND NOT pb_right;\nt_sync(IN := NOT both AND NOT none, PT := T#500ms);\n\n"
                   "IF none THEN\n  ready := TRUE;\nELSIF t_sync.Q THEN\n  ready := FALSE;\nEND_IF;\n\n"
                   "IF both AND ready THEN\n  press_down := TRUE;\n  ready := FALSE;\nEND_IF;\n"
                   "IF NOT both OR bottom_ls THEN\n  press_down := FALSE;\nEND_IF;",
                   "both : BOOL;\nnone : BOOL;\nready : BOOL;\nt_sync : TON;"),
        [guide(1, "兩手都按著才下壓，到底就停",
               "「兩個都要」是串聯，也就是 AND。下死點的極限開關用來結束這一次下壓。",
               "這一題要記住「這一次用掉了沒有」，建議切換到 ST 來寫。",
               "先讓 `press_down` 在兩顆都按著、而且還沒到 `bottom_ls` 的時候成立。",
               scen(idle, *stroke, st("兩手都放開，滑塊回升", {"pb_left": F, "pb_right": F, "bottom_ls": F}, up), st("只按左手，不動", {"pb_left": T}, up), st("右手也按下，下壓", {"pb_right": T}, down), st("放開右手，馬上停", {"pb_right": F}, up), invariants=press_rules)),
         guide(2, "防連沖：兩手都放開，才有下一次",
               "用一個旗標記住「可以啟動」。兩手都放開的時候把它設成 TRUE；一啟動就設回 FALSE，表示這一次用掉了。下壓本身改成自保持：啟動時設成 TRUE，放開任何一顆或到底時設成 FALSE。",
               "同上，建議用 ST。",
               "宣告 `ready`。兩顆都沒按：`ready` 設成 TRUE。兩顆都按著而且 `ready` 成立：`press_down` 設成 TRUE，同時把 `ready` 設成 FALSE。少一顆或到了下死點：`press_down` 設成 FALSE。",
               scen(idle, *stroke, *repeat, st("兩手都放開之後再按，才有下一次", {"pb_left": T, "pb_right": T}, down), invariants=press_rules)),
         guide(3, "同步：0.5 秒內要兩顆都按下",
               "「只按著一顆」的時間用 TON 來計。計時器到了還沒等到另一顆，就把 `ready` 設成 FALSE，這一次作廢。",
               "同上，建議用 ST。",
               "宣告一個 0.5 秒的 TON，輸入是「剛好只按著一顆」。它的 `Q` 成立時把 `ready` 設成 FALSE。")],
        scen(idle, st("先按左手，還不動", {"pb_left": T}, up, 2), st("0.2 秒後右手也按下，開始下壓", {"pb_right": T}, down), st("兩手按著，繼續下壓", {}, down, 5),
             st("中途放開右手，馬上停止下壓", {"pb_right": F}, up), st("右手按回去，不會重新啟動", {"pb_right": T}, up, 3), hands_off,
             st("這次右手先按", {"pb_right": T}, up, 3), st("0.3 秒後左手按下，下壓", {"pb_left": T}, down, 3), st("壓到下死點，停止下壓", {"bottom_ls": T}, up), *repeat,
             st("只按左手，等了 0.8 秒", {"pb_left": T}, up, 8), st("這時候才按右手，太慢了，不啟動", {"pb_right": T}, up, 5), hands_off,
             st("兩手同時按下，可以啟動", {"pb_left": T, "pb_right": T}, down, 2), st("壓到下死點，停止下壓", {"bottom_ls": T}, up), invariants=press_rules),
        mode="ST",
    ))
    return out


# 每一題除錯練習的收尾：先重現，再找原因
REPRODUCE = "程式已經寫好了，但是有一個地方不對。先按「執行」，照報修單操作一次，親眼看到問題，再找原因。要改的只有一個地方。"


def _repairs() -> list[dict[str, Any]]:
    """除錯練習（D-xx）：起始程式能執行，但是藏了一個現場常見的錯。階梯圖和 ST 兩種起始程式是同一個錯。"""
    out: list[dict[str, Any]] = []

    # ---------- D-01 沒有自保持 ----------
    v = [var("start", "啟動按鈕"), var("stop", "停止按鈕"), var("fan", "除塵風機", d=OUT)]
    out.append(exercise(
        "D-01", "debug", 1, "手一放開，風機就停", ["除錯", "自保持"],
        "**報修單**：按住 `start`，除塵風機會轉；手一放開就停了。\n\n"
        "原本的要求：\n\n"
        "- 按一下 `start`，`fan` 開始轉，放開之後繼續轉。\n"
        "- 按 `stop`，`fan` 停止，放開之後也不會自己再轉起來。\n"
        "- 兩顆一起按的時候，要停。\n\n" + REPRODUCE,
        v, program("DustFan", v, "fan := (start OR fan) AND NOT stop;"),
        [guide(1, "找出放開之後少了哪一條路",
               "執行的時候看階梯圖的顏色：按住 `start`，電一路通到線圈；放開之後，電在 `start` 這個接點就斷了，沒有別的路可以走。",
               "點 `start` 接點，按 [[OR]]，新接點選成 `fan`。`stop` 要留在並聯的外面。",
               "在 `start` 旁邊補上 `OR fan`，並且用括號包起來，寫成 `fan := (start OR fan) AND NOT stop;`。")],
        scen(st("開機，風機不轉", {"start": F, "stop": F}, {"fan": F}), st("按下 start，風機轉", {"start": T}, {"fan": T}),
             st("放開 start，風機繼續轉", {"start": F}, {"fan": T}, 5), st("按 stop，風機停", {"stop": T}, {"fan": F}),
             st("放開 stop，不會自己再轉", {"stop": F}, {"fan": F}, 3), st("再按 start，又能啟動", {"start": T}, {"fan": T}),
             st("start 還按著，按 stop，要停", {"stop": T}, {"fan": F}), st("兩顆都放開，維持停止", {"start": F, "stop": F}, {"fan": F}, 2)),
        rungs=[rung(1, "按 start 啟動，按 stop 停止", series(1, contact(1, "start"), contact(2, "stop", "NC")), coil(1, "fan"))],
        starter_st=program("P_D_01", v, "fan := start AND NOT stop;"),
    ))

    # ---------- D-02 常閉接線的停止按鈕 ----------
    v = [var("start", "啟動按鈕"), var("stop_nc", "停止按鈕（常閉接線：沒按是 TRUE，按下去是 FALSE）"),
         var("ol_ok", "過載接點（常閉接線：正常是 TRUE，過載是 FALSE）"), var("pump", "冷卻水泵浦", d=OUT)]
    ready = {"start": F, "stop_nc": T, "ol_ok": T}
    out.append(exercise(
        "D-02", "debug", 2, "按啟動，泵浦沒有反應", ["除錯", "常閉接線", "斷線保護"],
        "**報修單**：怎麼按 `start`，冷卻水泵浦都不動。奇怪的是，同時把停止也按下去，它反而會轉。\n\n"
        "原本的要求：\n\n"
        "- 按一下 `start`，`pump` 運轉並且保持。\n"
        "- 按停止或過載，`pump` 馬上停，要重新按 `start` 才會再轉。\n\n"
        "現場的停止按鈕和過載接點都用**常閉接點**接線：平常電是通的，訊號是 TRUE；按下去、過載，或是**電線斷了**，訊號就變成 FALSE。這樣線斷掉的時候設備會停下來，不會變成停不了。\n\n" + REPRODUCE,
        v, program("CoolingPump", v, "pump := (start OR pump) AND stop_nc AND ol_ok;"),
        [guide(1, "用訊號平常的值來選接點",
               "沒有人碰停止按鈕的時候，`stop_nc` 就是 TRUE。常開接點遇到 TRUE 會導通，常閉接點遇到 TRUE 會斷開。跟旁邊的 `ol_ok` 比一比：接線方式一樣，程式裡用的接點卻不一樣。",
               "點 `stop_nc` 接點，按 [[SWAP]]，中間的斜線會消失。操作盒的 `stop_nc` 要在 ON 的位置，才是沒有按停止。",
               "把 `NOT stop_nc` 的 `NOT` 拿掉，寫成 `pump := (start OR pump) AND stop_nc AND ol_ok;`。")],
        scen(st("沒按停止、沒有過載，泵浦停著", ready, {"pump": F}, 2), st("按下 start，泵浦轉", {"start": T}, {"pump": T}), st("放開 start，繼續轉", {"start": F}, {"pump": T}, 4),
             st("按下停止（訊號變成 FALSE），泵浦停", {"stop_nc": F}, {"pump": F}), st("放開停止，不會自己再轉", {"stop_nc": T}, {"pump": F}, 3),
             st("再按 start，又能啟動", {"start": T}, {"pump": T}), st("放開 start", {"start": F}, {"pump": T}), st("過載，泵浦停", {"ol_ok": F}, {"pump": F}),
             st("過載恢復，不會自己再轉", {"ol_ok": T}, {"pump": F}, 3), st("停止的電線斷了，按 start 也不能動", {"stop_nc": F, "start": T}, {"pump": F}, 2)),
        rungs=[rung(1, "啟動自保持，停止和過載都要能切斷", series(1, parallel(1, contact(1, "start"), contact(2, "pump")), contact(3, "stop_nc", "NC"), contact(4, "ol_ok")), coil(1, "pump"))],
        starter_st=program("P_D_02", v, "pump := (start OR pump) AND NOT stop_nc AND ol_ok;"),
    ))

    # ---------- D-03 互鎖只做了一邊 ----------
    v = [var("up_pb", "上升按鈕（按著才動）"), var("down_pb", "下降按鈕（按著才動）"), var("top_ls", "上極限開關（吊鉤到頂是 TRUE）"), var("bottom_ls", "下極限開關（吊鉤到底是 TRUE）"),
         var("k_up", "上升接觸器", d=OUT), var("k_down", "下降接觸器", d=OUT)]
    calm = {"up_pb": F, "down_pb": F, "top_ls": F, "bottom_ls": F}
    both_off = {"k_up": F, "k_down": F}
    out.append(exercise(
        "D-03", "debug", 2, "吊車的斷路器偶爾會跳脫", ["除錯", "互鎖", "接觸器"],
        "**報修單**：吊車大部分時間都正常，但是一天會跳電一兩次。操作員說，好像是上升的時候不小心也按到下降。\n\n"
        "原本的要求：\n\n"
        "- 按著 `up_pb` 上升，按著 `down_pb` 下降，放開就停。\n"
        "- 碰到 `top_ls` 不能再上升，碰到 `bottom_ls` 不能再下降。\n"
        "- `k_up` 和 `k_down` **任何時候都不可以同時吸合**，連一次掃描都不行。兩個接觸器把馬達的兩相對調，同時吸合就是相間短路。\n"
        "- 一個方向正在動，按另一個方向不能有作用。\n\n" + REPRODUCE + "\n\n"
        "要同時按兩顆，先在波形面板勾選「按鈕按下後不彈回（方便同時按兩顆）」。真實的吊車除了程式互鎖，接觸器之間還要有機械互鎖和電氣互鎖。",
        v, program("HoistCrane", v, "k_up := up_pb AND NOT top_ls AND NOT k_down;\nk_down := down_pb AND NOT bottom_ls AND NOT k_up;"),
        [guide(1, "把兩條迴路並排比一比",
               "上升和下降應該長得一模一樣，只是名稱對調。偶爾才出現的問題，常常是兩條對稱的迴路有一條少了東西：下降中按上升沒事，上升中按下降就跳電。",
               "點 R02 的空白處，按 [[NC]]，新接點選成 `k_up`。這樣上升接觸器吸合的時候，下降就接不通。",
               "第二行補上 `AND NOT k_up`。")],
        scen(st("都沒按，吊鉤停著", calm, both_off), st("按著上升，往上", {"up_pb": T}, {"k_up": T, "k_down": F}, 3), st("上升中又按到下降，下降不能有作用", {"down_pb": T}, {"k_down": F}, 3),
             st("兩顆都放開，停止", {"up_pb": F, "down_pb": F}, both_off), st("按著下降，往下", {"down_pb": T}, {"k_up": F, "k_down": T}, 3), st("下降中又按到上升，上升不能有作用", {"up_pb": T}, {"k_up": F}, 3),
             st("兩顆都放開，停止", {"up_pb": F, "down_pb": F}, both_off), st("到了上極限，按上升不動", {"top_ls": T, "up_pb": T}, both_off, 2), st("在上極限可以下降", {"up_pb": F, "down_pb": T}, {"k_up": F, "k_down": T}, 2),
             st("到了下極限，自己停", {"top_ls": F, "bottom_ls": T}, both_off, 2), st("在下極限可以上升", {"down_pb": F, "up_pb": T}, {"k_up": T, "k_down": F}, 2),
             invariants=[rule("上升和下降接觸器不可以同時吸合", "NOT (k_up AND k_down)")]),
        rungs=[rung(1, "上升", series(1, contact(1, "up_pb"), contact(2, "top_ls", "NC"), contact(3, "k_down", "NC")), coil(1, "k_up")),
               rung(2, "下降", series(2, contact(4, "down_pb"), contact(5, "bottom_ls", "NC")), coil(2, "k_down"))],
        starter_st=program("P_D_03", v, "k_up := up_pb AND NOT top_ls AND NOT k_down;\nk_down := down_pb AND NOT bottom_ls;"),
    ))

    # ---------- D-04 沒有抓上升緣 ----------
    v = [var("coin_10", "10 元硬幣（經過投幣口時是 TRUE）"), var("coin_50", "50 元硬幣（經過投幣口時是 TRUE）"), var("refund", "退幣按鈕"),
         var("balance", "餘額（元）", "INT", OUT), var("ready_lamp", "可以使用的指示燈", d=OUT)]
    add = lambda i, n: {"kind": "box", "id": f"b{i}", "op": "ADD", "inputs": {"IN1": "balance", "IN2": n}, "output": "balance"}  # noqa: E731
    enough = {"kind": "compare", "id": "cmp1", "op": "GE", "left": "balance", "right": "60"}
    out.append(exercise(
        "D-04", "debug", 2, "投一枚 50 元，餘額卻亂跳", ["除錯", "上升緣", "計數"],
        "**報修單**：自助吸塵機的投幣器，投 10 元都對，投 50 元餘額就亂跳，而且每次多的都不一樣。\n\n"
        "原本的要求：\n\n"
        "- 投一枚 10 元，`balance` 加 10；投一枚 50 元，`balance` 加 50。硬幣經過得快或慢，都只算一枚。\n"
        "- `balance` 滿 60 元，`ready_lamp` 亮。\n"
        "- 按 `refund`，`balance` 歸零。\n\n" + REPRODUCE,
        v, program("CoinBox", v, "e10(CLK := coin_10);\ne50(CLK := coin_50);\nIF e10.Q THEN\n  balance := balance + 10;\nEND_IF;\nIF e50.Q THEN\n  balance := balance + 50;\nEND_IF;\n"
                   "IF refund THEN\n  balance := 0;\nEND_IF;\nready_lamp := balance >= 60;", "e10 : R_TRIG;\ne50 : R_TRIG;"),
        [guide(1, "拿正常的那一條來對照",
               "10 元正常、50 元不正常，所以加法本身沒有壞，差別在前面的接點。硬幣經過要 0.3 秒左右，PLC 這段時間已經掃描了好幾次。",
               "比較 R01 和 R02 的接點，把 `coin_50` 也點到出現 P（正緣）。",
               "再宣告一個 `R_TRIG`，例如 `e50`，呼叫 `e50(CLK := coin_50);`，然後用 `e50.Q` 當作加 50 的條件。")],
        scen(st("還沒投幣", {"coin_10": F, "coin_50": F, "refund": F}, {"balance": 0, "ready_lamp": F}), st("投 10 元", {"coin_10": T}, {"balance": 10}, 3), st("硬幣通過", {"coin_10": F}, {"balance": 10, "ready_lamp": F}, 2),
             st("投 50 元，只加一次", {"coin_50": T}, {"balance": 60}, 3), st("滿 60 元，可以使用", {"coin_50": F}, {"balance": 60, "ready_lamp": T}, 2),
             st("50 元慢慢滑過去，還是只加一次", {"coin_50": T}, {"balance": 110}, 8), st("硬幣通過", {"coin_50": F}, {"balance": 110}), st("退幣，餘額歸零", {"refund": T}, {"balance": 0, "ready_lamp": F}),
             st("放開退幣鍵", {"refund": F}, {"balance": 0}), st("50 元很快通過，也要算到", {"coin_50": T}, {"balance": 50, "ready_lamp": F}, 1), st("硬幣通過", {"coin_50": F}, {"balance": 50}, 2)),
        rungs=[rung(1, "投 10 元", contact(1, "coin_10", "P"), add(1, "10")), rung(2, "投 50 元", contact(2, "coin_50"), add(2, "50")),
               rung(3, "退幣，餘額歸零", contact(3, "refund"), move(3, "0", "balance")), rung(4, "滿 60 元可以使用", enough, coil(1, "ready_lamp"))],
        starter_st=program("P_D_04", v, "e10(CLK := coin_10);\nIF e10.Q THEN\n  balance := balance + 10;\nEND_IF;\nIF coin_50 THEN\n  balance := balance + 50;\nEND_IF;\n"
                           "IF refund THEN\n  balance := 0;\nEND_IF;\nready_lamp := balance >= 60;", "e10 : R_TRIG;"),
    ))

    # ---------- D-05 計時器的輸入接錯 ----------
    v = [var("start", "啟動按鈕"), var("stop", "停止按鈕"), var("horn", "啟動前的警鈴", d=OUT), var("conveyor", "輸送帶", d=OUT),
         var("run", "運轉記憶", d=VAR), var("t1", "警鈴計時器", "TON", VAR)]
    quiet = {"horn": F, "conveyor": F}
    ringing, moving = {"horn": T, "conveyor": F}, {"horn": F, "conveyor": T}
    out.append(exercise(
        "D-05", "debug", 2, "警鈴響個不停，輸送帶不動", ["除錯", "TON", "計時器輸入"],
        "**報修單**：按了 `start`，警鈴一直響，輸送帶就是不動。老師傅說，按住不放 3 秒會動，手一放開又變回警鈴。\n\n"
        "原本的要求：\n\n"
        "- 按一下 `start`，警鈴 `horn` 先響 **3 秒**，提醒旁邊的人離開。\n"
        "- 響滿 3 秒，警鈴停，輸送帶 `conveyor` 開始轉。\n"
        "- 按 `stop`，全部停止。下次啟動，警鈴要從頭響 3 秒。\n\n" + REPRODUCE + "找問題的時候，盯著計時器上的時間看。",
        v, program("WarnConveyor", v, "run := (start OR run) AND NOT stop;\nt1(IN := run, PT := T#3s);\nhorn := run AND NOT t1.Q;\nconveyor := run AND t1.Q;"),
        [guide(1, "看計時器的時間為什麼歸零",
               "TON 的輸入要**一直**接通到時間滿。執行的時候看 `t1`：手一放開，時間就回到 0，因為它的輸入接在按鈕上，不是接在會保持的訊號上。",
               "把第 2 條迴路的 `start` 接點改選成 `run`。",
               "把計時器的輸入改掉，寫成 `t1(IN := run, PT := T#3s);`。")],
        scen(st("開機，都不動作", {"start": F, "stop": F}, quiet), st("按下 start，警鈴響", {"start": T}, ringing, 3), st("放開 start，警鈴繼續響", {"start": F}, ringing, ms=2000),
             st("響滿 3 秒，輸送帶開始轉", {}, moving, ms=1200), st("一直轉下去", {}, moving, ms=1000), st("按 stop，全部停止", {"stop": T}, quiet), st("放開 stop，維持停止", {"stop": F}, quiet, 3),
             st("再啟動，警鈴要重新響", {"start": T}, ringing, 2), st("放開 start，還沒滿 3 秒", {"start": F}, ringing, ms=2200), st("響滿 3 秒，輸送帶轉", {}, moving, ms=1000),
             st("start 和 stop 一起按，要停", {"start": T, "stop": T}, quiet, 2)),
        rungs=[rung(1, "記住「已經啟動」", series(1, parallel(1, contact(1, "start"), contact(2, "run")), contact(3, "stop", "NC")), coil(1, "run")),
               rung(2, "警鈴響 3 秒", contact(4, "start"), fb(1, "TON", "t1", {"PT": "T#3s"})),
               rung(3, "還沒滿 3 秒，警鈴響", series(2, contact(5, "run"), contact(6, "t1.Q", "NC")), coil(2, "horn")),
               rung(4, "滿 3 秒，輸送帶轉", series(3, contact(7, "run"), contact(8, "t1.Q")), coil(3, "conveyor"))],
        starter_st=program("P_D_05", v, "run := (start OR run) AND NOT stop;\nt1(IN := start, PT := T#3s);\nhorn := run AND NOT t1.Q;\nconveyor := run AND t1.Q;"),
    ))
    return out


def _analog() -> list[dict[str, Any]]:
    """類比訊號（A-xx）：換算、斷線偵測、警報回差。原始值用 µA 表示，4000 就是 4 mA。"""
    out: list[dict[str, Any]] = []

    # ---------- A-01 換算 ----------
    v = [var("raw", "壓力傳送器的訊號（4000 是 4 mA，20000 是 20 mA）", "INT"), var("pressure", "換算後的壓力（kPa）", "INT", OUT), var("high_lamp", "高壓警示燈", d=OUT)]
    main = [st("4 mA 是 0 kPa", {"raw": 4000}, {"pressure": 0}), st("12 mA 在正中間，是 500 kPa", {"raw": 12000}, {"pressure": 500}),
            st("20 mA 是 1000 kPa", {"raw": 20000}, {"pressure": 1000}), st("8 mA 是 250 kPa", {"raw": 8000}, {"pressure": 250})]
    beyond = [st("訊號飄到 3.8 mA，停在 0", {"raw": 3800}, {"pressure": 0}), st("訊號超過 20 mA，停在 1000", {"raw": 20400}, {"pressure": 1000})]
    out.append(exercise(
        "A-01", "intermediate", 3, "4–20 mA 換算成壓力", ["類比", "4–20 mA", "比例換算", "REAL"],
        "空氣桶上的壓力傳送器，把 **0 到 1000 kPa** 變成 **4 到 20 mA** 的電流。類比輸入模組再把電流變成數字 `raw`：4 mA 是 4000，20 mA 是 20000。\n\n"
        "- 把 `raw` 換算成 `pressure`，單位 kPa。4 mA 要得到 0，20 mA 要得到 1000，中間照比例。\n"
        "- 訊號稍微超出範圍時，`pressure` 停在 0 或 1000，不能變成負的，也不能超過 1000。\n"
        "- `pressure` **超過 800**，`high_lamp` 亮。\n\n"
        "桶子上另外裝了一個機械式壓力錶，不經過 PLC。程式算對了，兩邊的數字會一樣。每家模組給的數字範圍不同（有的是 0 到 27648，有的是 0 到 4000），算法都相同。",
        v, program("ScalePressure", v, "kpa := INT_TO_REAL(raw - 4000) * 1000.0 / 16000.0;\npressure := REAL_TO_INT(LIMIT(0.0, kpa, 1000.0));\nhigh_lamp := pressure > 800;", "kpa : REAL;"),
        [guide(1, "先扣掉起點，再乘上比例",
               "4 mA 代表 0，不是 0 mA 代表 0，所以要先扣掉 4000。剩下的 0 到 16000 對應 0 到 1000 kPa，也就是乘 1000 再除以 16000。",
               "階梯圖編輯器沒有減法和乘法的方塊，這一題切換到 ST 來寫。",
               "宣告一個 `kpa : REAL;`，先用 `INT_TO_REAL(raw - 4000)` 轉成實數再乘除，最後用 `REAL_TO_INT` 轉回整數。真正的 PLC 上 INT 最大只到 32767，用整數先乘 1000 會溢位；先除又會把小數丟掉。",
               scen(*main)),
         guide(2, "超出範圍就停在頭尾",
               "傳送器的零點會慢慢飄，桶子沒有壓力時可能只送出 3.9 mA，換算出來是負的。後面的程式遇到負的壓力容易出錯，所以先限制住。",
               "同上，用 ST。",
               "用 `LIMIT(MN, IN, MX)`（最小值、輸入、最大值），把實數限制在 0.0 到 1000.0，再轉成整數。",
               scen(*main, *beyond)),
         guide(3, "用換算好的數字判斷",
               "換算之後，後面的程式都用 kPa 來寫，看得懂，換了量程不同的傳送器也只要改換算那一行。",
               "同上，用 ST。",
               "拿 `pressure` 跟 800 比，結果指派給 `high_lamp`。「超過」不包含 800 本身。")],
        scen(*main, *beyond, st("剛好 800 kPa，燈不亮", {"raw": 16800}, {"pressure": 800, "high_lamp": F}), st("超過 800 kPa，燈亮", {"raw": 17600}, {"pressure": 850, "high_lamp": T}),
             st("降回 750 kPa，燈熄", {"raw": 16000}, {"pressure": 750, "high_lamp": F})),
        mode="ST",
    ))

    # ---------- A-02 斷線偵測 ----------
    v = [var("start", "進料啟動按鈕"), var("reset", "警報復歸按鈕"), var("raw", "秤重訊號（4000 是 4 mA，20000 是 20 mA）", "INT"), var("weight", "料斗重量（kg）", "INT", OUT),
         var("fill_valve", "進料閥", d=OUT), var("wire_break", "斷線警報燈", d=OUT), var("t_break", "斷線確認計時器", "TON", VAR)]
    empty = st("料斗是空的，閥關著", {"start": F, "reset": F, "raw": 4000}, {"weight": 0, "fill_valve": F, "wire_break": F})
    fill = [st("按 start，開始進料", {"start": T}, {"fill_valve": T, "wire_break": F}), st("放開 start，繼續進料", {"start": F, "raw": 10400}, {"weight": 200, "fill_valve": T}, 3),
            st("滿 400 公斤，關閥", {"raw": 16800}, {"weight": 400, "fill_valve": F}, 2), st("料放掉了，閥不會自己打開", {"raw": 4000}, {"weight": 0, "fill_valve": F}, 3)]
    drift = st("訊號飄到 3.8 mA，不算斷線", {"raw": 3800}, {"wire_break": F}, ms=1500)
    again = [st("再進一次料", {"start": T, "raw": 4000}, {"fill_valve": T}, 2), st("進到 200 公斤", {"start": F, "raw": 10400}, {"weight": 200, "fill_valve": T}, 2)]
    blip = [st("訊號閃斷 0.2 秒，還不算斷線", {"raw": 0}, {"weight": 200, "wire_break": F}, 2), st("訊號回來，繼續進料", {"raw": 10720}, {"weight": 210, "fill_valve": T, "wire_break": F}, 3)]
    broken = [st("訊號線斷了，警報亮，閥關閉", {"raw": 0}, {"weight": 210, "fill_valve": F, "wire_break": T}, 8)]
    out.append(exercise(
        "A-02", "intermediate", 3, "秤重進料：訊號線斷了怎麼辦", ["類比", "4–20 mA", "斷線偵測", "TON", "栓鎖"],
        "料斗下面的荷重元送出 4–20 mA：**4 mA 是 0 公斤，20 mA 是 500 公斤**，`raw` 是 4000 到 20000。按 `start` 開始進料，滿 **400 公斤**就關閥。\n\n"
        "要是進料到一半，訊號線被扯斷了，電流變成 0，程式會以為料斗是空的，閥永遠不關，料就滿出來。所以要多做一件事：分辨「沒有料」和「沒有訊號」。這也是起點用 4 mA、不用 0 mA 的原因。\n\n"
        "- `raw` 換算成 `weight`（公斤）。`start` 按一下就保持進料，`weight` 滿 400 就關閥。\n"
        "- `raw` **低於 3600**（3.6 mA）持續 **0.5 秒**，就是斷線：`wire_break` 亮，`fill_valve` 關閉。只閃斷一下不算。\n"
        "- 訊號不正常的時候，`weight` 停在最後一次正常的數字，不要跟著掉到負的。\n"
        "- 警報要記住。訊號恢復之後按 `reset` 才解除，解除之後閥也不會自己打開，要重新按 `start`。訊號還沒恢復，按 `reset` 沒有用。",
        v, program("WeighFill", v,
                   "IF raw >= 3600 THEN\n  weight := REAL_TO_INT(INT_TO_REAL(raw - 4000) * 500.0 / 16000.0);\nEND_IF;\n\n"
                   "t_break(IN := raw < 3600, PT := T#500ms);\nIF t_break.Q THEN\n  wire_break := TRUE;\nELSIF reset AND raw >= 3600 THEN\n  wire_break := FALSE;\nEND_IF;\n\n"
                   "fill_valve := (start OR fill_valve) AND weight < 400 AND NOT wire_break;"),
        [guide(1, "換算重量，滿 400 公斤關閥",
               "換算的方法和 A-01 一樣：扣掉 4000，再乘上比例。這次 16000 對應 500 公斤。進料是自保持，重量到了就切斷。",
               "階梯圖編輯器沒有減法和乘法的方塊，這一題切換到 ST 來寫。",
               "先算 `weight`，再寫 `fill_valve` 的自保持，把 `weight < 400` 用 AND 串上去。",
               scen(empty, *fill)),
         guide(2, "低於 3.6 mA 滿 0.5 秒，就是斷線",
               "正常的傳送器最低也會送出 3.8 mA 左右，低於 3.6 mA 就當作訊號有問題：線斷了、沒有電源，或是傳送器自己故障，這是業界的慣例（NAMUR NE 43）。用計時器確認 0.5 秒，插頭晃一下才不會誤報。",
               "同上，用 ST。",
               "宣告 `t_break : TON;`，輸入是 `raw < 3600`。時間到就把 `wire_break` 設成 TRUE，進料的條件再串上「沒有斷線」。換算重量的那一段用 IF 包起來，`raw` 正常才更新。",
               scen(empty, *fill, drift, *again, *blip, *broken)),
         guide(3, "訊號恢復，按復歸才解除",
               "警報要讓人看得到，也要等人確認線已經接好。訊號一恢復就自己開閥是危險的，因為有人可能正在料斗旁邊接線。",
               "同上，用 ST。",
               "`reset` 按下、而且 `raw` 已經正常，才把 `wire_break` 設回 FALSE。")],
        scen(empty, *fill, drift, *again, *blip, *broken, st("斷線的時候按 start，不能進料", {"start": T}, {"fill_valve": F, "wire_break": T}, 2), st("線還沒接好，按 reset 沒有用", {"start": F, "reset": T}, {"fill_valve": F, "wire_break": T}, 2),
             st("放開 reset", {"reset": F}, {"wire_break": T}), st("線接好了，警報還要記著", {"raw": 10720}, {"weight": 210, "fill_valve": F, "wire_break": T}, 3), st("按 reset，警報解除", {"reset": T}, {"fill_valve": F, "wire_break": F}),
             st("放開 reset，閥不會自己打開", {"reset": F}, {"fill_valve": F, "wire_break": F}, 3), st("重新按 start，繼續進料", {"start": T}, {"fill_valve": T}), st("滿 400 公斤，關閥", {"start": F, "raw": 16800}, {"weight": 400, "fill_valve": F}, 2)),
        mode="ST",
    ))

    # ---------- A-03 警報回差 ----------
    v = [var("level", "水位（mm，已經換算好）", "INT"), var("hi_alarm", "高水位警報", d=OUT), var("lo_alarm", "低水位警報", d=OUT)]
    cmp = lambda i, op, n: {"kind": "compare", "id": f"cmp{i}", "op": op, "left": "level", "right": n}  # noqa: E731
    none = {"hi_alarm": F, "lo_alarm": F}
    high = [st("水位正常", {"level": 500}, none), st("790，還沒到", {"level": 790}, none), st("到 800，高水位警報", {"level": 800}, {"hi_alarm": T, "lo_alarm": F}),
            st("晃到 790，警報不能斷", {"level": 790}, {"hi_alarm": T}, 2), st("晃到 760，還是要響", {"level": 760}, {"hi_alarm": T}, 2), st("降到 750，解除", {"level": 750}, none),
            st("晃回 790，不會又響", {"level": 790}, none, 2), st("再到 810，重新警報", {"level": 810}, {"hi_alarm": T}), st("一下子降到 500，解除", {"level": 500}, none)]
    out.append(exercise(
        "A-03", "intermediate", 3, "水面一晃，警報就響個不停", ["類比", "回差", "警報", "SET", "RESET"],
        "水槽進水的時候，水面會上下晃 20 mm 左右。水位剛好在警報點附近，警報就會響一下、停一下，一分鐘幾十次，操作員最後乾脆把它關掉。\n\n"
        "解法是讓「觸發」和「解除」用不同的數字，中間那一段維持原樣，這叫**回差**（hysteresis）。\n\n"
        "- `level` **到 800**，`hi_alarm` 響；要**降到 750** 才解除。\n"
        "- `level` **降到 200**，`lo_alarm` 響；要**升到 250** 才解除。\n"
        "- 800、750、200、250 這四個數字本身都算到了。\n\n"
        "起始的程式只用了一個數字。先執行，看水面在 800 附近晃的時候，警報響了幾次。",
        v, program("AlarmBand", v, "IF level >= 800 THEN\n  hi_alarm := TRUE;\nELSIF level <= 750 THEN\n  hi_alarm := FALSE;\nEND_IF;\n\nIF level <= 200 THEN\n  lo_alarm := TRUE;\nELSIF level >= 250 THEN\n  lo_alarm := FALSE;\nEND_IF;"),
        [guide(1, "高水位：800 觸發，750 解除",
               "一般線圈每次掃描都跟著條件變，水面一晃它就跟著晃。改成 SET 之後，到過 800 就會記住，再用另一個數字來清除。",
               "點 `hi_alarm` 線圈，點到中間出現 S。按 [[COPY]]，把複本的比較符號點成 ≤、數字改成 750，線圈點到出現 R。",
               "用 `IF level >= 800 THEN … ELSIF level <= 750 THEN … END_IF;`。中間那一段什麼都不寫，警報就會維持原樣。",
               scen(*high)),
         guide(2, "低水位：200 觸發，250 解除",
               "低水位的方向相反：往下觸發，往上解除。解除的數字一定要在離開危險的那一邊。",
               "`lo_alarm` 那一條照做：線圈點到出現 S，按 [[COPY]]，複本改成 `level >= 250`，線圈點到出現 R。",
               "照高水位的寫法再寫一段，把方向和數字換掉。")],
        scen(*high, st("210，還沒到", {"level": 210}, none), st("到 200，低水位警報", {"level": 200}, {"hi_alarm": F, "lo_alarm": T}), st("晃到 220，警報不能斷", {"level": 220}, {"lo_alarm": T}, 2),
             st("晃到 240，還是要響", {"level": 240}, {"lo_alarm": T}, 2), st("升到 250，解除", {"level": 250}, none), st("晃回 210，不會又響", {"level": 210}, none, 2)),
        rungs=[rung(1, "高水位警報：只看 800 一個數字", cmp(1, "GE", "800"), coil(1, "hi_alarm")), rung(2, "低水位警報：只看 200 一個數字", cmp(2, "LE", "200"), coil(2, "lo_alarm"))],
        starter_st=program("P_A_03", v, "hi_alarm := level >= 800;\nlo_alarm := level <= 200;"),
    ))
    return out


def build_extra() -> list[dict[str, Any]]:
    return _elements() + _cases() + _repairs() + _analog()
