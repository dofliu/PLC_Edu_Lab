"""元件練習與補充案例。build_exercises.py 會把這裡的題目併進題庫。

元件練習（E-xx）一題只練一個元件，起始階梯圖故意留一個地方讓學生改。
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
) -> dict[str, Any]:
    labels = {"element": "元件練習", "warmup": "入門暖身", "basic": "基礎核心", "intermediate": "進階控制", "advanced": "實戰挑戰"}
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
               "按「＋ 新增階梯迴路」，編輯器會放好一個常開接點和一個線圈。確認接點是 `pb`、線圈是 `lamp`，按「執行」後按住操作盒上的 `pb` 看看。",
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
               "點選 `door_closed` 這個接點，再按工具列的「改成常閉 NC」，接點中間會多一條斜線。",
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
               "按工具列的「＋串聯 NO」，把新接點選成 `guard_ok`。",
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
               "按工具列的「＋並聯整條 (OR)」，把新出現的接點選成 `pb_back`。",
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
               "點一下 `alarm_lamp` 這個線圈，切換到 SET（括號中間出現 S）。",
               "寫成 `IF sensor THEN alarm_lamp := TRUE; END_IF;`。", scen(*hold)),
         guide(2, "加一條 RESET 把它清掉",
               "有 SET 就要有 RESET，不然設定之後永遠不會熄。",
               "按「＋ 新增階梯迴路」，接點選成 `ack`，線圈選成 `alarm_lamp` 並切換到 RESET（括號中間出現 R）。",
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
               "先執行，按住 `pb`，看 `count` 一直往上衝。接著點選 `pb` 接點再多點幾下，切換到正緣（中間出現 P）。",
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
               "先執行，看兩個計時器怎麼接力。然後選第 3 條迴路，按「＋串聯 NC」，把新接點選成 `m_on`。",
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
               "選第 2 條迴路，按「＋並聯整條 (OR)」，新接點選成 `lamp`；接著按「＋串聯 NC」，選成 `pulse`。",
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
               "點選 `p1` 接點，按兩次「＋串聯 NC」，新接點分別選成 `lamp2` 和 `lamp3`。它們要和 `p1` 在同一條分支裡。",
               "讓 `lamp1` 在「`p1` 按下，而且 `lamp2`、`lamp3` 都沒亮」或「`lamp1` 已經亮著」時成立，最後再用 `host_reset` 擋掉。",
               scen(st("1 號按下，燈亮", {"p1": T}, {"lamp1": T}), st("放開，燈保持", {"p1": F}, {"lamp1": T}), st("主持人復歸，燈熄", {"host_reset": T}, {"lamp1": F}))),
         guide(2, "照樣做出 2 號和 3 號",
               "三條迴路長得一樣，只是換了名字。PLC 由上往下掃描，同一瞬間兩個人一起按的時候，寫在上面的那一條先算，所以號碼小的贏。",
               "按兩次「＋ 新增階梯迴路」，照第 1 條的樣子完成 `lamp2`、`lamp3`。",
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
               "選第 1 條迴路，按「＋串聯 NC」，新接點選成 `top_ls`。",
               "讓 `motor_up` 在「按了 `up_pb` 或已經在上升」，而且沒有按停止、也還沒碰到 `top_ls` 時成立。", scen(*rise)),
         guide(2, "做出下降的迴路",
               "下降和上升是對稱的：換成 `down_pb`、`motor_down` 和 `bottom_ls`。",
               "按「＋ 新增階梯迴路」，照第 1 條的樣子完成 `motor_down`。",
               "照同樣的寫法完成 `motor_down`。",
               scen(st("門在最上面，按下降", {"top_ls": T, "bottom_ls": F, "down_pb": T}, {"motor_down": T}), st("放開按鈕，繼續下降", {"down_pb": F, "top_ls": F}, {"motor_down": T}),
                    st("按停止，停在半路", {"stop_pb": T}, {"motor_down": F}), st("再按下降", {"stop_pb": F, "down_pb": T}, {"motor_down": T}),
                    st("碰到下限，自己停", {"down_pb": F, "bottom_ls": T}, {"motor_down": F}))),
         guide(3, "兩個方向互鎖",
               "上捲和下放的接觸器同時吸合會短路。把對方輸出的常閉接點串進自己的迴路，兩邊就不可能同時成立。",
               "在上升的迴路串一個 `motor_down` 的常閉接點，在下降的迴路串一個 `motor_up` 的常閉接點。",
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
               "先執行，看 2 號燈亮了之後就不熄了。然後選 `lamp2` 那一條迴路，按「＋串聯 NC」，把新接點選成 `m2`。",
               "`lamp1` 在 `run` 成立、而且 `m1` 還沒成立時亮；`lamp2` 在 `m1` 成立、而且 `m2` 還沒成立時亮。",
               scen(st("打開 0.5 秒，1 號亮", {"run": T}, {"lamp1": T, "lamp2": F}, 5), st("到 1.6 秒，換 2 號", {}, {"lamp1": F, "lamp2": T}, 11), st("到 2.7 秒，2 號要熄了", {}, {"lamp1": F, "lamp2": F}, 11))),
         guide(2, "照樣做出 3 號和 4 號",
               "3 號夾在 `m2` 和 `m3` 中間。4 號是最後一盞，`m3` 成立就亮，一直亮到這一輪結束。",
               "按兩次「＋ 新增階梯迴路」。第一條放 `m2` 的常開接點串 `m3` 的常閉接點，輸出 `lamp3`；第二條只放 `m3` 的常開接點，輸出 `lamp4`。",
               "`lamp3` 在 `m2` 成立、而且 `m3` 還沒成立時亮；`lamp4` 直接跟著 `m3`。", scen(*lap)),
         guide(3, "跑完一輪，從頭再來",
               "四個計時器都由 `go` 推動。`done` 成立的下一次掃描，讓 `go` 斷開一下，四個計時器就一起歸零；再下一次掃描 `go` 又成立，新的一輪開始。這和「閃爍警示燈」用的是同一招。",
               "選第 1 條迴路，按「＋串聯 NC」，把新接點選成 `done`。",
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


def build_extra() -> list[dict[str, Any]]:
    return _elements() + _cases()
