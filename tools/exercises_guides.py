"""引擎 benchmark 題目的分步引導：基礎核心的 B-02～B-05、BM-20，加上進階控制與實戰挑戰的 BM-xx。

每一題有兩份東西：
- 步驟：標題、為什麼、怎麼寫、這一步要檢查什麼。檢查大多從完整情境切一段出來，所以不會和最後的測試互相矛盾。
- 逐步長大的程式：每一行前面標著「第幾步才加進來」。它不會放進題庫，只給 build_exercises.py --verify 用來證明：
  只做到第 k 步的程式過得了第 1 到第 k 步的檢查，過不了第 k+1 步；做完最後一步就通過完整情境。
  能用階梯圖做的題目再附一份逐步長大的階梯圖（ladder），第 0 步就是起始階梯圖，用同樣的方法檢查。

改題目、改步驟時兩份要一起改，--verify 會擋住對不起來的。
"""

from __future__ import annotations

import copy
import re
from dataclasses import dataclass, field
from typing import Any, Callable, Iterable

from exercises_extra import F, T, coil, compare, contact, fb, guide, parallel, rule, rung, series, st

Check = Callable[[dict[str, Any]], dict[str, Any]]

LD_MANY = "這一題的步驟很多，建議切換到 ST 來寫。"
LD_ST = "這一題的步驟說明是用 ST 寫的，建議切換到 ST 來做。"
LD_MATH = "這一題要做加減乘除，階梯圖編輯器沒有這些方塊，請切換到 ST 來寫。"
LD_ARRAY = "這一題要用陣列記住每一件工件，階梯圖編輯器沒有這種方塊，請切換到 ST 來寫。"
LD_SAME = "同上，建議用 ST。"

#: 起始程式只有點位，第一次要自己宣告變數的那一步，先說明寫在哪裡
DECLARE = "要宣告的變數，寫在最後一個 `END_VAR` 的下面，另外開一段 `VAR … END_VAR`。"


@dataclass
class Step:
    title: str
    why: str
    how: str
    check: Check | str = "full"
    #: 階梯圖的做法；沒有寫就用整題共用的那一句
    ld: str = ""


@dataclass
class Guide:
    steps: list[Step]
    #: 點位表以外要宣告的變數，和程式本體；每行開頭是「3|」（第 3 步起）或「1-2|」（只在第 1、2 步）
    variables: str
    body: str
    ld: str = LD_MANY
    #: 做到第 n 步的階梯圖；第 0 步是起始階梯圖。沒有的題目只能用 ST 做
    ladder: Callable[[int], list[dict[str, Any]]] | None = None
    #: 展開後的步驟，build() 時填入
    guided: list[dict[str, Any]] = field(default_factory=list)

    def build(self, scenario: dict[str, Any]) -> list[dict[str, Any]]:
        self.guided = [
            guide(i, s.title, s.why, by_line(s.ld) or (self.ld if i == 1 else LD_SAME), by_line(s.how), s.check if isinstance(s.check, str) else s.check(scenario))
            for i, s in enumerate(self.steps, 1)
        ]
        return self.guided

    def stage(self, starter: str, n: int) -> str:
        """只做到第 n 步的完整程式。宣告用題目附的起始程式，和學生看到的一樣。"""
        head = re.sub(r"\n\(\*[^*]*\*\)\nEND_PROGRAM\s*$", "", starter)
        assert head != starter, "起始程式的格式變了"
        inner = _pick(self.variables, n)
        block = f"VAR\n{inner}\nEND_VAR\n" if inner else ""
        return f"{head}{block}\n{_pick(self.body, n)}\nEND_PROGRAM\n"

    def ladder_ir(self, eid: str, variables: list[dict[str, Any]], n: int) -> dict[str, Any]:
        """做到第 n 步的階梯圖。計時器照快捷列的做法，用到才宣告。"""
        assert self.ladder
        rungs = self.ladder(n)
        timers = [{"name": o["instance"], "type": o["fb_type"], "dir": "VAR", "comment": ""} for r in rungs for o in r["outputs"] if o["kind"] == "fb"]
        points = [{k: v[k] for k in ("name", "type", "dir", "comment")} for v in variables]
        return {"schema_version": 1, "program": f"P_{eid.replace('-', '_')}", "variables": points + timers, "rungs": rungs}


def by_line(how: str) -> str:
    """一句一行，CASE 的每個狀態也各自一行；畫面照換行分段，學生可以做一行勾一行。"""
    return re.sub(r"(。|OF`：)(?=.)", r"\1\n", how)


def _pick(text: str, n: int) -> str:
    out = []
    for line in text.strip("\n").splitlines():
        if not line.strip():
            continue
        m = re.match(r"\s*(\d)(?:-(\d))?\|(.*)$", line)
        assert m, f"缺少步驟標記：{line!r}"
        if int(m[1]) <= n <= int(m[2] or 9):
            out.append(m[3].rstrip())
    return "\n".join(out)


def seq(a: int, b: int) -> list[int]:
    """完整情境裡第 a 到第 b 個步驟（含），從 0 開始數"""
    return list(range(a, b + 1))


def part(*picks: Any, only: Iterable[str] | None = None, drop: Iterable[str] = ()) -> Check:
    """從完整情境切一段。

    picks：編號、編號的 list、(編號, {要改的欄位})，或用 st() 另外寫的步驟。欄位給 None 就是拿掉。
    only／drop：這一步只檢查哪些輸出、不檢查哪些輸出。安全規則（invariants）全部保留。
    """
    keep, skip = (None if only is None else set(only)), set(drop)

    def wanted(name: str) -> bool:
        return name not in skip and (keep is None or name in keep)

    def cut(scenario: dict[str, Any]) -> dict[str, Any]:
        steps: list[dict[str, Any]] = []
        for p in [x for q in picks for x in (q if isinstance(q, list) else [q])]:
            if isinstance(p, dict):
                steps.append(copy.deepcopy(p))
                continue
            index, change = p if isinstance(p, tuple) else (p, {})
            s = copy.deepcopy(scenario["steps"][index])
            for key, value in change.items():
                if value is None:
                    s.pop(key, None)
                elif isinstance(value, dict):
                    s[key] = {**s.get(key, {}), **value}
                else:
                    s[key] = value
            s["expect"] = {k: v for k, v in s.get("expect", {}).items() if wanted(k)}
            if "observe" in s:
                s["observe"] = {k: v for k, v in s["observe"].items() if wanted(k)}
                if not s["observe"]:
                    del s["observe"]
            steps.append(s)
        out: dict[str, Any] = {"scan_ms": scenario.get("scan_ms", 100)}
        if scenario.get("invariants"):
            out["invariants"] = copy.deepcopy(scenario["invariants"])
        out["steps"] = steps
        return out

    return cut


GUIDES: dict[str, Guide] = {}

NO_COIL = "這一條用不到線圈：點一下線圈，按 [[DEL]] 刪掉。"


# ----- B-02 馬達正逆轉 -----
def _fwd_rev(n: int) -> list[dict[str, Any]]:
    def one(i: int, button: str, out: str, other: str) -> dict[str, Any]:
        press = contact(i * 10, button)
        if n == 0:
            return rung(i, "正轉接觸器" if i == 1 else "逆轉接觸器", press, coil(i, out))
        blocks = [contact(i * 10 + 1, f"{other}_btn", "NC")] * (n >= 3) + [contact(i * 10 + 2, "wait_lamp", "NC")] * (n >= 5)
        start = series(i * 10 + 3, press, *blocks) if blocks else press
        outside = [contact(i * 10 + 5, "stop", "NC")] + [contact(i * 10 + 6, other, "NC")] * (n >= 2)
        return rung(i, "", series(i * 10 + 7, parallel(i, start, contact(i * 10 + 4, out)), *outside), coil(i, out))

    rungs = [one(1, "fwd_btn", "fwd", "rev"), one(2, "rev_btn", "rev", "fwd")]
    if n >= 4:
        rungs.append(rung(3, "", parallel(3, contact(30, "fwd"), contact(31, "rev")), fb(3, "TOF", "t1", {"PT": "T#2s"})))
        rungs.append(rung(4, "", series(4, contact(40, "t1.Q"), contact(41, "fwd", "NC"), contact(42, "rev", "NC")), coil(4, "wait_lamp")))
    return rungs


REV_TOO = (st("按逆轉", {"rev_btn": T}, {"rev": T, "fwd": F}), 9)

GUIDES["B-02"] = Guide(
    ladder=_fwd_rev,
    steps=[
        Step(
            "正轉、逆轉各自保持",
            "先把兩個方向當成兩顆獨立的馬達，各做一條自保持：按一下就轉，放開還在轉，按停止就停。",
            "寫 `fwd := (fwd_btn OR fwd) AND NOT stop;`。下一行寫 `rev := (rev_btn OR rev) AND NOT stop;`。",
            part(seq(0, 2), 5, 11, *REV_TOO, 10, drop=["wait_lamp"]),
            ld="點 R01 的 `fwd_btn` 接點，按 [[OR]]，新接點選成 `fwd`。點 R01 的空白處，按 [[NC]]，新接點選成 `stop`。R02 也一樣：點 `rev_btn` 接點，按 [[OR]]，新接點選成 `rev`。再點 R02 的空白處，按 [[NC]]，新接點選成 `stop`。",
        ),
        Step(
            "互鎖：一邊在轉，另一邊就接不通",
            "正轉和逆轉的接觸器同時吸合會短路。把對方的常閉接點串進來，對方吸合的時候，自己這條就斷開。",
            "在 `fwd` 那一行的最後、分號的前面，加上 `AND NOT rev`。`rev` 那一行也一樣，加上 `AND NOT fwd`。",
            part(seq(0, 5), 11, *REV_TOO, st("逆轉中按正轉無效", {"fwd_btn": T}, {"rev": T, "fwd": F}, 3), drop=["wait_lamp"]),
            ld="點 R01 的空白處，按 [[NC]]，新接點選成 `rev`。點 R02 的空白處，按 [[NC]]，新接點選成 `fwd`。",
        ),
        Step(
            "兩個按鈕同時按，都不啟動",
            "對方的按鈕只用來擋住「啟動」，不要擋住「保持」，所以緊跟在自己的按鈕後面。如果放到自保持的外面，正轉中碰到逆轉按鈕，馬達就停了。",
            "把 `fwd` 那一行的 `fwd_btn` 改成 `(fwd_btn AND NOT rev_btn)`。把 `rev` 那一行的 `rev_btn` 改成 `(rev_btn AND NOT fwd_btn)`。",
            part(0, 12, 13, drop=["wait_lamp"]),
            ld="點 R01 的 `fwd_btn` 接點，按 [[NC]]，新接點選成 `rev_btn`。它會排在 `fwd_btn` 的右邊，和 `fwd_btn` 同一條分支。R02 也一樣：點 `rev_btn`，按 [[NC]]，新接點選成 `fwd_btn`。",
        ),
        Step(
            "停下來之後，等待燈亮 2 秒",
            "`TOF` 是斷電延時：輸入斷開之後，`Q` 還會再撐一段時間才變 FALSE。馬達已經停了，`Q` 卻還是 TRUE，就是正在等待。",
            DECLARE + "宣告 `t1 : TOF;`。在 `rev` 那一行的下面寫 `t1(IN := fwd OR rev, PT := T#2s);`。再寫 `wait_lamp := t1.Q AND NOT fwd AND NOT rev;`。",
            part(seq(0, 2), 5, 6, 11),
            ld="按 [[RUNG]]，接點選成 `fwd`。按 [[ORALL]]，新接點選成 `rev`。按 [[TOF]]，會多一個叫 `t1` 的計時器，時間 `T#2s` 不用改。" + NO_COIL + "再按 [[RUNG]]，接點選成 `t1.Q`。按兩次 [[NC]]，新接點分別選成 `fwd` 和 `rev`。線圈選成 `wait_lamp`。",
        ),
        Step(
            "等待中不能啟動",
            "等待燈也是擋住「啟動」的條件，所以和對方的按鈕放在同一個地方。",
            "在 `fwd` 那一行的 `NOT rev_btn` 後面加上 `AND NOT wait_lamp`，和它放在同一個括號裡。`rev` 那一行也一樣，加在 `NOT fwd_btn` 的後面。",
            ld="點 R01 的 `rev_btn` 接點，按 [[NC]]，新接點選成 `wait_lamp`。點 R02 的 `fwd_btn` 接點，按 [[NC]]，新接點選成 `wait_lamp`。",
        ),
    ],
    variables="""
        4|  t1 : TOF;
    """,
    body="""
        1-1|fwd := (fwd_btn OR fwd) AND NOT stop;
        2-2|fwd := (fwd_btn OR fwd) AND NOT stop AND NOT rev;
        3-4|fwd := ((fwd_btn AND NOT rev_btn) OR fwd) AND NOT stop AND NOT rev;
        5|fwd := ((fwd_btn AND NOT rev_btn AND NOT wait_lamp) OR fwd) AND NOT stop AND NOT rev;
        1-1|rev := (rev_btn OR rev) AND NOT stop;
        2-2|rev := (rev_btn OR rev) AND NOT stop AND NOT fwd;
        3-4|rev := ((rev_btn AND NOT fwd_btn) OR rev) AND NOT stop AND NOT fwd;
        5|rev := ((rev_btn AND NOT fwd_btn AND NOT wait_lamp) OR rev) AND NOT stop AND NOT fwd;
        4|t1(IN := fwd OR rev, PT := T#2s);
        4|wait_lamp := t1.Q AND NOT fwd AND NOT rev;
    """,
)


# ----- B-03 緊急停止與復歸 -----
def _estop(n: int) -> list[dict[str, Any]]:
    unsafe = contact(20, "safety_ok", "NC")
    if n == 0:
        return [
            rung(1, "安全迴路正常", contact(10, "reset"), coil(1, "safety_ok")),
            rung(2, "緊急停止指示燈", unsafe, coil(2, "estop_lamp")),
        ]
    rungs = [rung(1, "", series(1, parallel(1, contact(10, "reset", "P"), contact(11, "safety_ok")), contact(12, "estop_ok")), coil(1, "safety_ok"))]
    if n < 3:
        rungs.append(rung(2, "", unsafe, coil(2, "estop_lamp")))
    else:
        flash = series(3, contact(22, "estop_ok"), compare(23, "t1.ET", "LT", "T#500ms"))
        rungs.append(rung(2, "", series(2, unsafe, parallel(2, contact(21, "estop_ok", "NC"), flash)), coil(2, "estop_lamp")))
    if n >= 2:
        run = [contact(32, "stop", "NC"), contact(33, "safety_ok"), contact(34, "door_closed")]
        rungs.append(rung(3, "", series(4, parallel(3, contact(30, "start"), contact(31, "motor")), *run), coil(3, "motor")))
    if n >= 3:
        rungs.append(rung(4, "", contact(40, "t1.Q", "NC"), fb(4, "TON", "t1", {"PT": "T#1s"})))
    return rungs


GUIDES["B-03"] = Guide(
    ladder=_estop,
    steps=[
        Step(
            "急停一按，安全狀態就斷開",
            "這也是一條自保持：復歸負責接通，急停負責切斷。急停按鈕接的是常閉接點，平常 `estop_ok` 就是 TRUE，所以程式裡用常開接點。復歸只認剛按下的那一瞬間（正緣），急停中一直按著復歸，放開急停也不會自己恢復。",
            DECLARE + "宣告 `reset_edge : R_TRIG;`。寫 `reset_edge(CLK := reset);`，`reset_edge.Q` 只在剛按下的那一次掃描是 TRUE。下一行寫 `safety_ok := (reset_edge.Q OR safety_ok) AND estop_ok;`。再寫 `estop_lamp := NOT safety_ok;`，還沒復歸燈就亮。",
            part(0, 3, (4, {"name": "放開復歸，安全狀態要保持", "expect": {"safety_ok": T}}), 7, 8, (9, {"observe": None}), 10, 11, drop=["motor"]),
            ld="點 R01 的 `reset` 接點，點到中間出現 P（正緣）。按 [[OR]]，新接點選成 `safety_ok`。點 R01 的空白處，按 [[NO]]，新接點選成 `estop_ok`。R02 已經畫好了：還沒復歸，燈就亮。",
        ),
        Step(
            "馬達：安全條件串在自保持的外面",
            "任何一個安全條件斷開，馬達就停，自保持也跟著斷掉。所以復歸或關門之後馬達不會自己轉起來，要再按一次 `start`。",
            "在最後寫 `motor := (start OR motor) AND NOT stop AND safety_ok AND door_closed;`。",
            part(seq(0, 21), only=["safety_ok", "motor"]),
            ld="按 [[RUNG]]，接點選成 `start`，線圈選成 `motor`。按 [[ORALL]]，新接點選成 `motor`。點這一條的空白處，按 [[NC]]，新接點選成 `stop`。再按兩次 [[NO]]，新接點分別選成 `safety_ok` 和 `door_closed`。",
        ),
        Step(
            "急停放開了還沒復歸，燈改成閃爍",
            "`TON` 是通電延時：輸入持續 TRUE，滿了 `PT` 的時間，`Q` 才變 TRUE；`ET` 是已經算了多久。讓它時間一到就自己歸零重來，前半段亮、後半段滅，就是閃爍。",
            "在同一段 `VAR` 裡再宣告 `t1 : TON;`。在 `estop_lamp` 那一行的前面寫 `t1(IN := NOT t1.Q, PT := T#1s);`，時間到它會自己歸零重來。把 `estop_lamp` 那一行改成 `estop_lamp := NOT safety_ok AND (NOT estop_ok OR t1.ET < T#500ms);`。`NOT estop_ok` 是急停中恆亮，`t1.ET < T#500ms` 是計時的前半段才亮。",
            ld="按 [[RUNG]]，再按 [[TON]]，會多一個叫 `t1` 的計時器，時間改成 `T#1s`。接點選成 `t1.Q`。點一下這個接點選取它，再按 [[SWAP]]，中間要有一條斜線（常閉），時間到它就會自己歸零重來。" + NO_COIL + "點 R02 的空白處，按 [[NC]]，新接點選成 `estop_ok`，這是急停中恆亮。按 [[OR]]，新接點也選成 `estop_ok`，但是保持常開，這一支給急停放開之後用。再按 [[LT]]，它會接在這個接點的右邊：左邊選成 `t1.ET`，右邊改成 `T#500ms`，計時的前半段才亮。",
        ),
    ],
    variables="""
        1|  reset_edge : R_TRIG;
        3|  t1 : TON;
    """,
    body="""
        1|reset_edge(CLK := reset);
        1|safety_ok := (reset_edge.Q OR safety_ok) AND estop_ok;
        1-2|estop_lamp := NOT safety_ok;
        3|t1(IN := NOT t1.Q, PT := T#1s);
        3|estop_lamp := NOT safety_ok AND (NOT estop_ok OR t1.ET < T#500ms);
        2|motor := (start OR motor) AND NOT stop AND safety_ok AND door_closed;
    """,
)


# ----- B-04 星-三角降壓啟動 -----
def _star_delta(n: int) -> list[dict[str, Any]]:
    if n == 0:
        return [rung(1, "主接觸器", contact(10, "start"), coil(1, "km_main"))]
    hold = parallel(1, contact(10, "start"), contact(11, "km_main"))
    rungs = [rung(1, "", series(1, hold, contact(12, "stop", "NC"), contact(13, "overload", "NC")), coil(1, "km_main"))]
    if n >= 2:
        rungs.append(rung(2, "", contact(20, "km_main"), fb(2, "TON", "t1", {"PT": "T#5s"})))
        rungs.append(rung(3, "", series(3, contact(30, "km_main"), contact(31, "t1.Q", "NC")), coil(3, "km_star")))
    if n >= 3:
        gap = fb(4, "TON", "t2", {"PT": "T#300ms"}, coil(4, "km_delta"), coil(5, "running"))
        rungs.append(rung(4, "", series(4, contact(40, "t1.Q"), contact(41, "km_star", "NC")), gap))
    return rungs


GUIDES["B-04"] = Guide(
    ladder=_star_delta,
    steps=[
        Step(
            "主接觸器：啟動後保持，停止或過載就斷",
            "主接觸器從啟動一直吸合到停止，星形和三角形只是在它後面換接，所以先把它做好。停止和過載都要串在自保持的外面，就算還按著啟動，也會馬上斷開。",
            "寫 `km_main := (start OR km_main) AND NOT stop AND NOT overload;`。",
            part(seq(0, 12), only=["km_main"]),
            ld="點 `start` 接點，按 [[OR]]，新接點選成 `km_main`。點 R01 的空白處，按兩次 [[NC]]，新接點分別選成 `stop` 和 `overload`。",
        ),
        Step(
            "星形先接 5 秒",
            "星形讓馬達的每一組繞組分到的電壓變低，啟動電流就小。`TON` 是通電延時：主接觸器吸合滿 5 秒，`Q` 才變 TRUE。還沒滿就接星形，滿了就斷開。",
            DECLARE + "宣告 `t1 : TON;`。在 `km_main` 那一行的下面寫 `t1(IN := km_main, PT := T#5s);`。再寫 `km_star := km_main AND NOT t1.Q;`。",
            part(seq(0, 12), only=["km_main", "km_star"]),
            ld="按 [[RUNG]]，接點選成 `km_main`。按 [[TON]]，會多一個叫 `t1` 的計時器，時間改成 `T#5s`。" + NO_COIL + "再按 [[RUNG]]，接點選成 `km_main`。按 [[NC]]，新接點選成 `t1.Q`，時間一到星形就斷開。線圈選成 `km_star`。",
        ),
        Step(
            "空 0.3 秒，再接三角形",
            "星形剛斷開時電弧還沒熄，馬上接三角形可能會短路，所以中間要空一小段時間。第二個計時器等星形的輸出斷開了，才開始算這段空檔。",
            "在同一段 `VAR` 裡再宣告 `t2 : TON;`。在最後寫 `t2(IN := t1.Q AND NOT km_star, PT := T#300ms);`。再寫 `km_delta := t2.Q;` 和 `running := km_delta;`。",
            ld="按 [[RUNG]]，接點選成 `t1.Q`。按 [[NC]]，新接點選成 `km_star`。按 [[TON]]，會多一個叫 `t2` 的計時器，時間改成 `T#300ms`，後面的線圈選成 `km_delta`。按 [[COIL]]，會再多一個線圈，選成 `running`。",
        ),
    ],
    variables="""
        2|  t1 : TON;
        3|  t2 : TON;
    """,
    body="""
        1|km_main := (start OR km_main) AND NOT stop AND NOT overload;
        2|t1(IN := km_main, PT := T#5s);
        2|km_star := km_main AND NOT t1.Q;
        3|t2(IN := t1.Q AND NOT km_star, PT := T#300ms);
        3|km_delta := t2.Q;
        3|running := km_delta;
    """,
)

# ----- B-05 停車場車位計數 -----
GUIDES["B-05"] = Guide(
    ld=LD_MATH,
    steps=[
        Step(
            "剩餘車位和滿位燈，都從在場車數算出來",
            "在場車數只記在 `occupied` 一個地方，其他的都用算的，就不會對不起來。起始程式已經把 `occupied` 放在 `VAR RETAIN`，斷電之後數字還在。",
            "寫 `free_spaces := capacity - occupied;`。下一行寫 `full_lamp := occupied >= capacity;`。",
            part(0),
        ),
        Step(
            "進來一台，只加一次",
            "車子壓著感測器會持續好幾次掃描，所以只認剛壓到的那一瞬間。還沒滿才加，感測器誤觸發也不會超過 8。",
            DECLARE + "宣告 `in_edge : R_TRIG;`。在第 1 步那兩行的上面寫 `in_edge(CLK := car_in);`，`in_edge.Q` 只在剛壓到的那一次掃描是 TRUE。下一行寫 `IF in_edge.Q AND occupied < capacity THEN … END_IF;`，裡面寫 `occupied := occupied + 1;`。先算車數，再算剩餘車位和滿位燈，數字才會是最新的。",
            part(seq(0, 10), seq(19, 28), seq(30, 36)),
        ),
        Step(
            "出去一台減一，同時進出不變",
            "一進一出剛好抵消，所以兩邊都要確認另一邊沒有同時發生。大於 0 才減，車數就不會變成負的。",
            "在同一段 `VAR` 裡再宣告 `out_edge : R_TRIG;`。在 `in_edge` 那一行的下面寫 `out_edge(CLK := car_out);`。在 `IF` 的條件裡，`in_edge.Q` 的後面加上 `AND NOT out_edge.Q`。在 `END_IF;` 的前面加一段 `ELSIF out_edge.Q AND NOT in_edge.Q AND occupied > 0 THEN`，裡面寫 `occupied := occupied - 1;`。",
            part(seq(0, 16), seq(41, 58)),
        ),
        Step(
            "有空位才開柵欄",
            "滿位時柵欄絕對不能開，而且要看這一次掃描剛算好的 `full_lamp`，所以寫在最後面。",
            "在最後寫 `gate_open := entry_request AND NOT full_lamp;`。",
            part(seq(0, 40)),
        ),
        Step(
            "盤點歸零要最先判斷",
            "按著 `reset_count` 的時候，就算剛好有車經過，車數也要是 0。",
            "在 `IF in_edge.Q …` 那一行的上面，寫 `IF reset_count THEN` 和 `occupied := 0;`。再把 `IF in_edge.Q …` 改成 `ELSIF in_edge.Q …`。原本的 `END_IF;` 就夠了，不用再加一個。",
        ),
    ],
    variables="""
        2|  in_edge : R_TRIG;
        3|  out_edge : R_TRIG;
    """,
    body="""
        2|in_edge(CLK := car_in);
        3|out_edge(CLK := car_out);
        5|IF reset_count THEN
        5|  occupied := 0;
        2-2|IF in_edge.Q AND occupied < capacity THEN
        3-4|IF in_edge.Q AND NOT out_edge.Q AND occupied < capacity THEN
        5|ELSIF in_edge.Q AND NOT out_edge.Q AND occupied < capacity THEN
        2|  occupied := occupied + 1;
        3|ELSIF out_edge.Q AND NOT in_edge.Q AND occupied > 0 THEN
        3|  occupied := occupied - 1;
        2|END_IF;
        1|free_spaces := capacity - occupied;
        1|full_lamp := occupied >= capacity;
        4|gate_open := entry_request AND NOT full_lamp;
    """,
)

# ----- BM-20 包裝裝箱計數 -----
GUIDES["BM-20"] = Guide(
    ld=LD_MATH,
    steps=[
        Step(
            "一件產品只數一次，還沒滿才送",
            "產品會擋住光電好幾次掃描，所以只認剛擋到的那一瞬間。數滿 6 件就不再加，輸送帶也跟著停。",
            DECLARE + "宣告 `p_edge : R_TRIG;`。寫 `p_edge(CLK := product);`，`p_edge.Q` 只在剛擋到的那一次掃描是 TRUE。下一行寫 `IF p_edge.Q AND count < per_box THEN … END_IF;`，裡面寫 `count := count + 1;`。最後一行寫 `conveyor := box_ready AND count < per_box;`。",
            part(seq(0, 11)),
        ),
        Step(
            "滿箱就推 1 秒",
            "`TP` 一觸發就輸出固定長度的脈波，之後輸入怎麼變都不影響，很適合推桿這種固定行程的動作。推桿還在動，輸送帶就不能送。",
            "在同一段 `VAR` 裡再宣告 `push_t : TP;`。在 `conveyor` 那一行的前面寫 `push_t(IN := count >= per_box, PT := T#1s);`。再寫 `pusher := push_t.Q;`。在 `conveyor` 那一行的最後、分號的前面，加上 `AND NOT pusher`。",
            part(seq(0, 14)),
        ),
        Step(
            "推完才算一箱",
            "滿箱的時候箱子還在原地，推桿動作結束才算真的完成。`F_TRIG` 抓的就是由 TRUE 變 FALSE 的那一瞬間。起始程式已經把 `boxes` 放在 `VAR RETAIN`，斷電之後數字還在。",
            "在同一段 `VAR` 裡再宣告 `push_end : F_TRIG;`。在 `push_t(…)` 那一行的下面、`pusher` 那一行的上面，寫 `push_end(CLK := push_t.Q);`。再寫 `IF push_end.Q THEN … END_IF;`，裡面寫 `boxes := boxes + 1;` 和 `count := 0;`。",
            part(seq(0, 20)),
        ),
        Step(
            "歸零按鈕",
            "`reset` 要最先判斷，按著的時候有產品經過也不算。",
            "在 `IF p_edge.Q …` 那一行的上面，寫 `IF reset THEN`、`count := 0;` 和 `boxes := 0;`。再把 `IF p_edge.Q …` 改成 `ELSIF p_edge.Q …`。原本的 `END_IF;` 就夠了，不用再加一個。",
            part(seq(0, 34)),
        ),
        Step(
            "推到一半按歸零，這一箱不能算",
            "推桿一動就要做完，所以 `pusher` 不用管 `reset`。但是 `count` 已經歸零了，推完時就不能再算成一箱。推桿還在動的時候經過的產品，也不能算進下一箱。",
            "在 `ELSIF p_edge.Q …` 那一行的 `THEN` 前面，加上 `AND NOT pusher`。在 `IF push_end.Q THEN` 裡面，把 `boxes := boxes + 1;` 改成 `IF count >= per_box THEN boxes := boxes + 1; END_IF;`，推完時還是滿的才算一箱。",
        ),
    ],
    variables="""
        1|  p_edge : R_TRIG;
        2|  push_t : TP;
        3|  push_end : F_TRIG;
    """,
    body="""
        1|p_edge(CLK := product);
        4|IF reset THEN
        4|  count := 0;
        4|  boxes := 0;
        1-3|IF p_edge.Q AND count < per_box THEN
        4-4|ELSIF p_edge.Q AND count < per_box THEN
        5|ELSIF p_edge.Q AND count < per_box AND NOT pusher THEN
        1|  count := count + 1;
        1|END_IF;
        2|push_t(IN := count >= per_box, PT := T#1s);
        3|push_end(CLK := push_t.Q);
        3|IF push_end.Q THEN
        3-4|  boxes := boxes + 1;
        5|  IF count >= per_box THEN boxes := boxes + 1; END_IF;
        3|  count := 0;
        3|END_IF;
        2|pusher := push_t.Q;
        1-1|conveyor := box_ready AND count < per_box;
        2|conveyor := box_ready AND count < per_box AND NOT pusher;
    """,
)

# ----- BM-04 十字路口交通號誌 -----
GUIDES["BM-04"] = Guide(
    ld=LD_ST,
    steps=[
        Step(
            "六個步驟照時間輪流走",
            "紅綠燈的每個步驟只等一件事：時間到。先讓 `phase` 從 1 走到 6 再回到 1，燈下一步再接。",
            DECLARE + "宣告 `t1` 到 `t6`，都是 `TON`，每個步驟用一個。在 `CASE` 前面寫六行，例如 `t1(IN := phase = 1, PT := T#5s);`。時間照題目：1 和 4 是 5 秒，2 和 5 是 2 秒，3 和 6 是 1 秒。離開那一步，計時器就會自己歸零。`CASE phase OF`：0：直接到 1，也就是 `phase := 1;`。1：`t1.Q` 成立，代表時間到了，就到 2。2 到 6：照樣看自己的計時器，第 6 步做完回到 1。`CASE` 的結尾要寫 `END_CASE;`。最後把整個 `CASE` 包進 `IF NOT run THEN phase := 0; ELSE … END_IF;`，六個計時器留在 `IF` 的前面。",
            part(seq(0, 7), 8, 10, only=["phase"]),
        ),
        Step(
            "每盞燈在哪幾步亮",
            "先在紙上照題目列一張表，每盞燈寫出它在哪幾個步驟亮。一盞燈只寫一行，就不會有兩個地方互相蓋掉。",
            "寫在程式的最後面，例如 `ns_green := phase = 1;`。南北：`ns_green` 在 1 亮，`ns_yellow` 在 2 亮，`ns_red` 在 3 到 6 亮。東西：`ew_green` 在 4 亮，`ew_yellow` 在 5 亮，`ew_red` 在 1、2、3、6 亮。",
            part(seq(0, 8)),
        ),
        Step(
            "夜間兩邊一起閃黃燈",
            "閃爍就是一個一直重來的計時器：前半段亮，後半段滅。兩邊用同一個訊號，才會同時亮、同時滅。",
            "宣告 `flash_t : TON` 和 `flash : BOOL`。在最前面寫 `flash_t(IN := NOT flash_t.Q, PT := T#1s);`，時間到它會自己歸零重來。下一行寫 `flash := flash_t.ET < T#500ms;`，前 0.5 秒是 TRUE。`ns_yellow` 和 `ew_yellow` 各加上 `OR (phase = 0 AND flash)`。",
        ),
    ],
    variables="""
        1|  t1 : TON;
        1|  t2 : TON;
        1|  t3 : TON;
        1|  t4 : TON;
        1|  t5 : TON;
        1|  t6 : TON;
        3|  flash_t : TON;
        3|  flash : BOOL;
    """,
    body="""
        3|flash_t(IN := NOT flash_t.Q, PT := T#1s);
        3|flash := flash_t.ET < T#500ms;
        1|t1(IN := phase = 1, PT := T#5s);
        1|t2(IN := phase = 2, PT := T#2s);
        1|t3(IN := phase = 3, PT := T#1s);
        1|t4(IN := phase = 4, PT := T#5s);
        1|t5(IN := phase = 5, PT := T#2s);
        1|t6(IN := phase = 6, PT := T#1s);
        1|IF NOT run THEN
        1|  phase := 0;
        1|ELSE
        1|  CASE phase OF
        1|    0: phase := 1;
        1|    1: IF t1.Q THEN phase := 2; END_IF;
        1|    2: IF t2.Q THEN phase := 3; END_IF;
        1|    3: IF t3.Q THEN phase := 4; END_IF;
        1|    4: IF t4.Q THEN phase := 5; END_IF;
        1|    5: IF t5.Q THEN phase := 6; END_IF;
        1|    6: IF t6.Q THEN phase := 1; END_IF;
        1|  END_CASE;
        1|END_IF;
        2|ns_green := phase = 1;
        2-2|ns_yellow := phase = 2;
        3|ns_yellow := phase = 2 OR (phase = 0 AND flash);
        2|ns_red := phase >= 3;
        2|ew_green := phase = 4;
        2-2|ew_yellow := phase = 5;
        3|ew_yellow := phase = 5 OR (phase = 0 AND flash);
        2|ew_red := phase = 1 OR phase = 2 OR phase = 3 OR phase = 6;
    """,
)

# ----- BM-05 水塔液位回差控制 -----
GUIDES["BM-05"] = Guide(
    ld=LD_ST,
    steps=[
        Step(
            "先判斷液位計有沒有壞",
            "讀值小於 0 或大於 1000，代表液位計壞了或斷線。後面每一步都要先知道讀值能不能相信，所以這一行放最前面。",
            "寫一行 `sensor_fault := level < 0 OR level > 1000;`。",
            part((0, {"name": "讀值正常"}), 11, 12, (13, {"name": "讀值恢復正常"}), only=["sensor_fault"]),
        ),
        Step(
            "低了就抽水，高了就停，中間不動",
            "液位在 300 到 800 之間時，泵浦維持原來的狀態，這叫回差。所以程式只在超過門檻時才改 `pump`，中間什麼都不寫，泵浦才不會一直開開關關。",
            "寫在第 1 步的後面，用一組 `IF … ELSIF … END_IF;` 照下面的順序判斷。`NOT auto_on OR sensor_fault` 成立：`pump` 設成 FALSE。`level < 300`：設成 TRUE。`level > 800`：設成 FALSE。",
            part(seq(0, 8), 11, 12, 13, 18, only=["pump", "sensor_fault"]),
        ),
        Step(
            "低液位警報，也要有回差",
            "水面會晃，讀值在 100 上下跳的時候，沒有回差的警報會一直響了又停。液位計壞掉時，警報要維持故障前的樣子。",
            "在第 1 步和泵浦那一段的中間，加一段 `IF NOT sensor_fault THEN … END_IF;`。裡面再寫一組 `IF … ELSIF … END_IF;`：`level <= 100` 就把 `alarm_low` 設成 TRUE，`level > 150` 才設成 FALSE。",
            part(seq(0, 13), drop=["alarm_high"]),
        ),
        Step(
            "高液位警報，泵浦一定要停",
            "水快滿出來了，警報自己就要能停泵浦，不能只靠 800 那條線。",
            "在同一個 `IF NOT sensor_fault THEN` 裡面，再寫一組 `IF … ELSIF … END_IF;` 給 `alarm_high`：`level >= 950` 設成 TRUE，`level < 900` 才設成 FALSE。最後把泵浦那一段的第一個條件改成 `NOT auto_on OR sensor_fault OR alarm_high`。",
        ),
    ],
    variables="",
    body="""
        1|sensor_fault := level < 0 OR level > 1000;
        3|IF NOT sensor_fault THEN
        4|  IF level >= 950 THEN
        4|    alarm_high := TRUE;
        4|  ELSIF level < 900 THEN
        4|    alarm_high := FALSE;
        4|  END_IF;
        3|  IF level <= 100 THEN
        3|    alarm_low := TRUE;
        3|  ELSIF level > 150 THEN
        3|    alarm_low := FALSE;
        3|  END_IF;
        3|END_IF;
        2-3|IF NOT auto_on OR sensor_fault THEN
        4|IF NOT auto_on OR sensor_fault OR alarm_high THEN
        2|  pump := FALSE;
        2|ELSIF level < 300 THEN
        2|  pump := TRUE;
        2|ELSIF level > 800 THEN
        2|  pump := FALSE;
        2|END_IF;
    """,
)

# ----- BM-06 輸送帶金屬件分揀 -----
GUIDES["BM-06"] = Guide(
    ld=LD_ARRAY,
    steps=[
        Step(
            "工件進來，先排進佇列",
            "金屬感測器裝在入口，推桿在後面，中間可能有好幾件在排隊。所以要用一個佇列，照順序記住每一件是不是金屬。",
            "先寫 `conveyor := run;`。宣告 `queue : ARRAY[0..7] OF BOOL`，再宣告 `head`（最早那一件的位置）和 `n`（現在有幾件），都是 `INT`。宣告一個 `R_TRIG` 抓 `pe_entry` 剛接通的那次掃描，這時候 `run` 也成立，就把 `metal` 存到 `queue[(head + n) MOD 8]`，再把 `n` 加 1。已經有 8 件就不存，改讓 `overflow` 保持 TRUE。`reset` 清掉全部。",
            part(seq(0, 2), seq(32, 49), 30, 31, 32, 33, only=["conveyor", "overflow"]),
        ),
        Step(
            "到分揀口，拿出最早的那一件",
            "先進先出：先進來的先到分揀口。`head` 指著最早的那一件，拿出來之後往後移一格，移過 7 就回到 0。",
            "再宣告一個 `R_TRIG` 抓 `pe_divert`。剛接通、而且 `run` 成立時，先看 `n`：是 0 就只把 `overflow` 設成 TRUE，其他都不做。不是 0 才看 `queue[head]`：TRUE 就讓 `metal_count` 加 1，FALSE 就讓 `plain_count` 加 1。接著 `head := (head + 1) MOD 8`，`n` 減 1。`reset` 也要把兩個計數歸零。",
            part(seq(0, 52), drop=["pusher"]),
        ),
        Step(
            "金屬件讓推桿動作 0.5 秒",
            "推桿要動作固定的時間，用脈波計時器 `TP` 最適合。停機時推桿要馬上收回，不能等 0.5 秒走完。",
            "宣告 `push_req : BOOL` 和一個 `TP`。每次掃描先把 `push_req` 設成 FALSE，拿出來的是金屬件才設成 TRUE。`TP` 寫在程式的最後面，每次掃描都要執行：`IN` 接 `push_req`，`PT` 給 `T#500ms`。`pusher` 等於 `TP` 的 `Q`，再加上 `AND run`。",
        ),
    ],
    variables="""
        1|  queue : ARRAY[0..7] OF BOOL;
        1|  head : INT;
        1|  n : INT;
        1|  entry_edge : R_TRIG;
        2|  divert_edge : R_TRIG;
        3|  push_req : BOOL;
        3|  push_pulse : TP;
    """,
    body="""
        1|conveyor := run;
        1|entry_edge(CLK := pe_entry AND run);
        2|divert_edge(CLK := pe_divert AND run);
        3|push_req := FALSE;
        1|IF reset THEN
        1|  head := 0;
        1|  n := 0;
        1|  overflow := FALSE;
        2|  metal_count := 0;
        2|  plain_count := 0;
        1|ELSE
        1|  IF entry_edge.Q THEN
        1|    IF n < 8 THEN
        1|      queue[(head + n) MOD 8] := metal;
        1|      n := n + 1;
        1|    ELSE
        1|      overflow := TRUE;
        1|    END_IF;
        1|  END_IF;
        2|  IF divert_edge.Q THEN
        2|    IF n > 0 THEN
        2|      IF queue[head] THEN
        2|        metal_count := metal_count + 1;
        3|        push_req := TRUE;
        2|      ELSE
        2|        plain_count := plain_count + 1;
        2|      END_IF;
        2|      head := (head + 1) MOD 8;
        2|      n := n - 1;
        2|    ELSE
        2|      overflow := TRUE;
        2|    END_IF;
        2|  END_IF;
        1|END_IF;
        3|push_pulse(IN := push_req, PT := T#500ms);
        3|pusher := push_pulse.Q AND run;
    """,
)

# ----- BM-08 警報確認與閃爍 -----
GUIDES["BM-08"] = Guide(
    ld=LD_ST,
    steps=[
        Step(
            "新的警報，先記成未確認",
            "異常可能一下子就消失，但是還沒有人看過，不能就這樣算了。所以抓住它剛發生的那一次，自己記住。",
            DECLARE + "宣告 `edge1`、`edge2`，都是 `R_TRIG`。最前面寫 `edge1(CLK := alm1);` 和 `edge2(CLK := alm2);`。`edge1.Q` 只有在 `alm1` 剛接通的那次掃描是 TRUE，這時候把 `unacked1` 設成 TRUE。`edge2.Q` 是 TRUE 時，把 `unacked2` 設成 TRUE。下面再寫：`ack` 成立時，兩個都設成 FALSE。最後一行寫 `horn := unacked1 OR unacked2;`。",
            part(
                0,
                1,
                st("異常先消失，還是未確認", {"alm1": F}, {"horn": T, "unacked1": T, "unacked2": F}, 5),
                st("警報 2 也發生", {"alm2": T}, {"horn": T, "unacked1": T, "unacked2": T}),
                st("警報 2 消失，兩個都未確認", {"alm2": F}, {"horn": T, "unacked1": T, "unacked2": T}, 2),
                st("按確認，兩個一起清掉", {"ack": T}, {"horn": F, "unacked1": F, "unacked2": F}),
                st("放開確認", {"ack": F}, {"horn": F}),
                st("警報 1 再次發生，重新變成未確認", {"alm1": T}, {"horn": T, "unacked1": T}),
                only=["horn", "unacked1", "unacked2"],
            ),
        ),
        Step(
            "沒確認就閃燈，確認後異常還在就一直亮",
            "閃爍就是一個一直重來的計時器：前半段亮，後半段滅。有沒有未確認的警報，決定燈要閃，還是只看異常還在不在。",
            "宣告 `flash_t : TON` 和 `flash : BOOL`。在最前面寫 `flash_t(IN := NOT flash_t.Q, PT := T#1s);`，時間到它會自己歸零重來。下一行寫 `flash := flash_t.ET < T#500ms;`，前 0.5 秒是 TRUE。在 `horn` 那一行的後面，用 `IF … ELSE … END_IF;` 決定 `lamp`。`horn` 成立時寫 `lamp := flash;`。不成立時寫 `lamp := alm1 OR alm2;`。",
            part(seq(0, 10), (12, {"name": "確認，而且全部恢復"})),
        ),
        Step(
            "按住測試鈕，燈一定要亮",
            "測試鈕是要看燈泡有沒有壞，所以不管現在有沒有警報，都要排在最前面判斷。",
            "在 `lamp` 的那一組判斷最前面加一個條件：`lamp_test` 成立就寫 `lamp := TRUE;`。原本的 `IF` 改成 `ELSIF`。",
        ),
    ],
    variables="""
        1|  edge1 : R_TRIG;
        1|  edge2 : R_TRIG;
        2|  flash_t : TON;
        2|  flash : BOOL;
    """,
    body="""
        1|edge1(CLK := alm1);
        1|edge2(CLK := alm2);
        1|IF edge1.Q THEN
        1|  unacked1 := TRUE;
        1|END_IF;
        1|IF edge2.Q THEN
        1|  unacked2 := TRUE;
        1|END_IF;
        1|IF ack THEN
        1|  unacked1 := FALSE;
        1|  unacked2 := FALSE;
        1|END_IF;
        2|flash_t(IN := NOT flash_t.Q, PT := T#1s);
        2|flash := flash_t.ET < T#500ms;
        1|horn := unacked1 OR unacked2;
        3|IF lamp_test THEN
        3|  lamp := TRUE;
        2-2|IF horn THEN
        3|ELSIF horn THEN
        2|  lamp := flash;
        2|ELSE
        2|  lamp := alm1 OR alm2;
        2|END_IF;
    """,
)

# ----- BM-09 手動/自動模式切換 -----
GUIDES["BM-09"] = Guide(
    ld=LD_ST,
    steps=[
        Step(
            "模式燈，還有手動啟停",
            "手動就是最基本的自保持：按一下啟動，放開還在轉，兩顆一起按就停。這兩顆按鈕只有在手動模式才有用。",
            DECLARE + "寫 `auto_lamp := auto_mode;` 和 `man_lamp := NOT auto_mode;`。宣告 `man_run : BOOL`，用它記住手動有沒有啟動。接著寫 `IF NOT auto_mode THEN … END_IF;`，裡面放手動的判斷：`man_stop` 成立就把 `man_run` 設成 FALSE，不成立才看 `man_start`，成立就把 `man_run` 設成 TRUE。最後一行寫 `pump := NOT auto_mode AND man_run;`。",
            part(seq(0, 9)),
        ),
        Step(
            "自動：壓力不足就啟動，至少轉 3 秒",
            "壓力一恢復就停，過沒多久又要啟動，馬達很快就壞了。所以每次啟動，至少要轉滿 3 秒才能停。",
            "宣告 `auto_run : BOOL` 和 `min_run : TON`。在 `IF NOT auto_mode THEN` 的前面寫 `min_run(IN := auto_run, PT := T#3s);`。那個 `IF` 加上 `ELSE`，裡面放自動的判斷：`press_low` 成立就把 `auto_run` 設成 TRUE，不成立才看 `min_run.Q`，成立就把 `auto_run` 設成 FALSE。最後一行改成 `pump := (NOT auto_mode AND man_run) OR (auto_mode AND auto_run);`。",
            part(seq(0, 17)),
        ),
        Step(
            "切換模式，泵浦先停",
            "手動啟動過，切到自動，再切回手動，泵浦不能自己又轉起來。所以切換的那次掃描，把兩個模式記住的狀態都清掉，下一次掃描再照新的模式判斷。",
            "宣告 `last_mode : BOOL`，用它記住上一次掃描是哪個模式。在原本那組 `IF` 的最前面加一段，變成 `IF auto_mode <> last_mode THEN … ELSIF NOT auto_mode THEN … ELSE … END_IF;`。新加的那一段，把 `man_run` 和 `auto_run` 都設成 FALSE。在 `pump` 那一行的前面寫 `last_mode := auto_mode;`。",
            part(seq(0, 17), 20, 21),
        ),
        Step(
            "馬達故障，馬上停",
            "故障時把兩個狀態都清掉，泵浦在同一次掃描就會停。故障排除之後，手動要有人按啟動才會再轉，自動會依壓力重新判斷，兩件事都不用另外寫。",
            "在 `pump` 那一行的前面加：`motor_fault` 成立，就把 `man_run` 和 `auto_run` 都設成 FALSE。",
        ),
    ],
    variables="""
        1|  man_run : BOOL;
        2|  auto_run : BOOL;
        2|  min_run : TON;
        3|  last_mode : BOOL;
    """,
    body="""
        1|auto_lamp := auto_mode;
        1|man_lamp := NOT auto_mode;
        2|min_run(IN := auto_run, PT := T#3s);
        1-2|IF NOT auto_mode THEN
        3|IF auto_mode <> last_mode THEN
        3|  man_run := FALSE;
        3|  auto_run := FALSE;
        3|ELSIF NOT auto_mode THEN
        1|  IF man_stop THEN
        1|    man_run := FALSE;
        1|  ELSIF man_start THEN
        1|    man_run := TRUE;
        1|  END_IF;
        2|ELSE
        2|  IF press_low THEN
        2|    auto_run := TRUE;
        2|  ELSIF min_run.Q THEN
        2|    auto_run := FALSE;
        2|  END_IF;
        1|END_IF;
        3|last_mode := auto_mode;
        4|IF motor_fault THEN
        4|  man_run := FALSE;
        4|  auto_run := FALSE;
        4|END_IF;
        1-1|pump := NOT auto_mode AND man_run;
        2|pump := (NOT auto_mode AND man_run) OR (auto_mode AND auto_run);
    """,
)

# ----- BM-11 雙料批次配料 -----
GUIDES["BM-11"] = Guide(
    steps=[
        Step(
            "加 A 料，再加 B 料",
            "配料是固定的順序，每一步只等一個條件。用 `seq_step` 記住做到第幾步，輸出只看 `seq_step` 決定，就不會兩個閥一起開。",
            "宣告一個 `R_TRIG` 抓 `start` 的上升緣，寫在 `CASE` 前面。`CASE seq_step OF`：0 和 5：有上升緣而且 `weight <= empty_level` 就到 1。1：`weight >= target_a` 就到 2。2：`weight >= target_b` 就到 3。`CASE` 後面再寫 `valve_a := seq_step = 1;` 和 `valve_b := seq_step = 2;`。",
            part(seq(0, 7), only=["seq_step", "valve_a", "valve_b"]),
        ),
        Step(
            "攪拌 5 秒，排料，完成",
            "攪拌等的是時間，排料等的是重量。計時器要寫在 `CASE` 前面，每次掃描都執行到。如果寫在 `CASE` 裡面，離開那一步之後就不會再執行，時間也就不會歸零。",
            "宣告一個 `TON`，`IN` 寫 `seq_step = 3`，`PT` 給 `T#5s`。3：時間到就到 4。4：`weight <= empty_level` 就到 5。`CASE` 後面再補上 `mixer`、`discharge`、`done_lamp` 三個輸出。",
            part(seq(0, 12)),
        ),
        Step(
            "停止優先",
            "停止按鈕在任何一步都要有用，所以要寫在 `CASE` 的外面，而且先判斷。",
            "把整個 `CASE` 包進 `IF stop THEN seq_step := 0; ELSE … END_IF;`。`R_TRIG` 要留在最外面，每次掃描都執行，這樣放開停止的時候，一直按著的 `start` 就不會被當成剛按下。",
            part(seq(0, 4), 15, 16, 17),
        ),
        Step(
            "閥門再用重量把關一次",
            "兩次掃描之間，重量可能一下子跳過目標。這時候才剛換到第 2 步，`valve_b` 卻已經不該開了。只看步驟不夠，還要看重量。",
            "`valve_a` 加上 `AND weight < target_a`，`valve_b` 加上 `AND weight < target_b`。",
        ),
    ],
    variables="""
        1|  start_edge : R_TRIG;
        2|  mix_t : TON;
    """,
    body="""
        1|start_edge(CLK := start);
        2|mix_t(IN := seq_step = 3, PT := T#5s);
        3|IF stop THEN
        3|  seq_step := 0;
        3|ELSE
        1|  CASE seq_step OF
        1|    0, 5: IF start_edge.Q AND weight <= empty_level THEN seq_step := 1; END_IF;
        1|    1: IF weight >= target_a THEN seq_step := 2; END_IF;
        1|    2: IF weight >= target_b THEN seq_step := 3; END_IF;
        2|    3: IF mix_t.Q THEN seq_step := 4; END_IF;
        2|    4: IF weight <= empty_level THEN seq_step := 5; END_IF;
        1|  END_CASE;
        3|END_IF;
        1-3|valve_a := seq_step = 1;
        1-3|valve_b := seq_step = 2;
        4|valve_a := seq_step = 1 AND weight < target_a;
        4|valve_b := seq_step = 2 AND weight < target_b;
        2|mixer := seq_step = 3;
        2|discharge := seq_step = 4;
        2|done_lamp := seq_step = 5;
    """,
)

# ----- BM-12 混合槽加熱攪拌 -----
GUIDES["BM-12"] = Guide(
    steps=[
        Step(
            "按啟動就進液，到高液位停",
            "先把整個流程分成四個步驟：0 待機、1 進液、2 加熱攪拌、3 排液。這一步先做前兩個。",
            "宣告 `seq_step : INT`。宣告一個 `R_TRIG` 抓 `start` 的上升緣，寫在 `CASE` 前面。`CASE seq_step OF`：0：有上升緣就到 1。1：`ls_high` 是 TRUE 就到 2。`CASE` 後面寫 `inlet := seq_step = 1 AND NOT ls_high;` 和 `busy := seq_step <> 0;`。",
            part(seq(0, 3), only=["busy", "inlet"]),
        ),
        Step(
            "加熱攪拌，兩個條件都到才往下",
            "加熱器沒有泡在液體裡會燒壞，所以液位低的時候一定要關。離開這一步要同時滿足兩件事：攪拌滿 5 秒，而且溫度到 600（60.0 °C）。",
            "宣告一個 `TON`，寫在 `CASE` 前面，`IN` 是 `seq_step = 2`，`PT` 給 `T#5s`。2：時間到，而且 `temp >= 600`，就到 3。`CASE` 後面寫 `agitator := seq_step = 2;`。`heater` 也寫在那裡，條件是 `seq_step = 2`、`temp < 600`、`ls_low` 三個都成立。",
            part(seq(0, 6), 13, 14, 7, only=["busy", "inlet", "agitator", "heater"]),
        ),
        Step(
            "排液、計批數，沒做完就再來一批",
            "低液位開關斷開時，槽底還有剩，要再多排 2 秒。排空的那一刻算一批，同時決定要再做一批，還是結束。",
            "`CASE` 後面寫 `drain := seq_step = 3;`。再宣告一個 `TON`，寫在 `CASE` 前面，`IN` 是 `seq_step = 3 AND NOT ls_low`，`PT` 給 `T#2s`。3：時間到就把 `batch_count` 加 1，還沒到 `batches` 就回到 1，到了就回到 0。0：按啟動的時候，先把 `batch_count` 歸零。",
            part(seq(0, 18)),
        ),
        Step(
            "停止優先",
            "停止寫在 `CASE` 外面、最先判斷，任何一步都能馬上停。輸出都是看 `seq_step`，所以把它歸零，全部輸出就跟著關。",
            "把 `CASE` 包進 `IF stop THEN seq_step := 0; ELSE … END_IF;`。不要動 `batch_count`，題目要求停止之後批數要留著。",
        ),
    ],
    variables="""
        1|  seq_step : INT;
        1|  start_edge : R_TRIG;
        2|  mix_t : TON;
        3|  drain_t : TON;
    """,
    body="""
        1|start_edge(CLK := start);
        2|mix_t(IN := seq_step = 2, PT := T#5s);
        3|drain_t(IN := seq_step = 3 AND NOT ls_low, PT := T#2s);
        4|IF stop THEN
        4|  seq_step := 0;
        4|ELSE
        1|  CASE seq_step OF
        1|    0:
        1|      IF start_edge.Q THEN
        3|        batch_count := 0;
        1|        seq_step := 1;
        1|      END_IF;
        1|    1: IF ls_high THEN seq_step := 2; END_IF;
        2|    2: IF mix_t.Q AND temp >= 600 THEN seq_step := 3; END_IF;
        3|    3:
        3|      IF drain_t.Q THEN
        3|        batch_count := batch_count + 1;
        3|        IF batch_count < batches THEN seq_step := 1; ELSE seq_step := 0; END_IF;
        3|      END_IF;
        1|  END_CASE;
        4|END_IF;
        1|inlet := seq_step = 1 AND NOT ls_high;
        2|agitator := seq_step = 2;
        2|heater := seq_step = 2 AND temp < 600 AND ls_low;
        3|drain := seq_step = 3;
        1|busy := seq_step <> 0;
    """,
)

# ----- BM-13 三層樓電梯 -----
GUIDES["BM-13"] = Guide(
    steps=[
        Step(
            "記住誰按了，記住在幾樓",
            "按鈕放開之後還要記得有人在等，所以每一層要有自己的記憶。樓層開關只在車廂剛好到位時接通，走到一半三個都是 FALSE，所以樓層也要記住。",
            "宣告 `req1`、`req2`、`req3`，都是 `BOOL`。`call1` 是 TRUE 就把 `req1` 設成 TRUE，另外兩層一樣。`at1`、`at2`、`at3` 哪一個是 TRUE，就把 `cur_floor` 改成那一層；都不是就不要動它。程式的最後面寫 `lamp1 := req1;`，另外兩盞燈一樣。",
            part(
                0,
                st("2 樓、3 樓都按一下", {"call2": T, "call3": T}, {"lamp2": T, "lamp3": T}),
                st("放開按鈕，燈要繼續亮", {"call2": F, "call3": F}, {"lamp2": T, "lamp3": T}, 3),
                st("離開 1 樓，三個樓層開關都沒接通", {"at1": F}, {"cur_floor": 1, "lamp2": T, "lamp3": T}, 3),
                st("到達 2 樓", {"at2": T}, {"cur_floor": 2}),
                only=["cur_floor"],
            ),
        ),
        Step(
            "在同一層按，開門 3 秒",
            "把電梯分成四種狀態：0 停著、1 上行、2 下行、3 開門。先做停著和開門。門一開，那一層的登記就完成了，燈要熄。",
            "宣告 `state : INT`。宣告一個 `TON`，寫在 `CASE` 前面，`IN` 是 `state = 3`，`PT` 給 `T#3s`。`CASE state OF`：0：所在的樓層有登記就到 3。3：時間到就回 0。`CASE` 後面寫：`state = 3` 時清掉所在那一層的 `req`，別層的要留著；再寫 `door_open := state = 3;`。三盞燈留在最後面，這樣門一開，燈就在同一次掃描熄掉。",
            part(
                0,
                1,
                st("第 2 秒，門還開著", {"call1": F}, {"door_open": T}, ms=2000),
                (2, {"ms": 1500}),
                st("1 樓、2 樓一起按，只有 1 樓的燈熄掉", {"call1": T, "call2": T}, {"door_open": T, "lamp1": F, "lamp2": T}),
                st("第二次開門，一樣要開 3 秒", {"call1": F, "call2": F}, {"door_open": T, "lamp2": T}, ms=2000),
            ),
        ),
        Step(
            "往上走，有登記的樓層才停",
            "停著的時候才決定方向，走到一半不改。先看這一層要不要開門，再看上面有沒有人叫。經過 2 樓時，有登記才停；到 3 樓一定要停。",
            "0：這一層沒有登記，但是上面有，就到 1。1：`at3` 是 TRUE，或 `at2` 是 TRUE 而且有 `req2`，就到 3。`CASE` 後面寫 `up := state = 1;`，到站的同一次掃描馬達就會停。",
            part(
                seq(0, 7),
                st("門關上，把車廂移回 1 樓重來", {"at3": F, "at1": T}, {"door_open": F, "up": F, "cur_floor": 1}, ms=3500),
                st("2 樓、3 樓都有人叫，上行", {"call2": T, "call3": T}, {"up": T}),
                st("離開 1 樓", {"call2": F, "call3": F, "at1": F}, {"up": T}, 3),
                st("2 樓有登記，停下來開門", {"at2": T}, {"up": F, "door_open": T, "lamp2": F, "lamp3": T}),
                st("關門之後繼續往 3 樓", {}, {"up": T, "door_open": F}, ms=3500),
            ),
        ),
        Step(
            "往下走",
            "下行和上行是對稱的。題目規定同時有上下的登記時先上行，所以下行的條件要寫在上行的後面。",
            "0：再加一個 `ELSIF`，下面的樓層有登記就到 2。2：`at1` 是 TRUE，或 `at2` 是 TRUE 而且有 `req2`，就到 3。`CASE` 後面寫 `down := state = 2;`。",
        ),
    ],
    variables="""
        1|  req1 : BOOL;
        1|  req2 : BOOL;
        1|  req3 : BOOL;
        2|  state : INT;
        2|  door_t : TON;
    """,
    body="""
        1|IF at1 THEN cur_floor := 1; END_IF;
        1|IF at2 THEN cur_floor := 2; END_IF;
        1|IF at3 THEN cur_floor := 3; END_IF;
        1|IF call1 THEN req1 := TRUE; END_IF;
        1|IF call2 THEN req2 := TRUE; END_IF;
        1|IF call3 THEN req3 := TRUE; END_IF;
        2|door_t(IN := state = 3, PT := T#3s);
        2|CASE state OF
        2|  0:
        2|    IF (at1 AND req1) OR (at2 AND req2) OR (at3 AND req3) THEN
        2|      state := 3;
        3|    ELSIF (cur_floor < 3 AND req3) OR (cur_floor < 2 AND req2) THEN
        3|      state := 1;
        4|    ELSIF (cur_floor > 1 AND req1) OR (cur_floor > 2 AND req2) THEN
        4|      state := 2;
        2|    END_IF;
        3|  1: IF at3 OR (at2 AND req2) THEN state := 3; END_IF;
        4|  2: IF at1 OR (at2 AND req2) THEN state := 3; END_IF;
        2|  3: IF door_t.Q THEN state := 0; END_IF;
        2|END_CASE;
        2|IF state = 3 THEN
        2|  IF at1 THEN req1 := FALSE; END_IF;
        2|  IF at2 THEN req2 := FALSE; END_IF;
        2|  IF at3 THEN req3 := FALSE; END_IF;
        2|END_IF;
        3|up := state = 1;
        4|down := state = 2;
        2|door_open := state = 3;
        1|lamp1 := req1;
        1|lamp2 := req2;
        1|lamp3 := req3;
    """,
)

# ----- BM-14 加熱爐溫控 -----
GUIDES["BM-14"] = Guide(
    ld=LD_MATH,
    steps=[
        Step(
            "太冷就加熱，太熱就關，中間不動",
            "設定溫度上下各留 1.0 °C，溫度在中間時，加熱器維持原來的狀態。單位是 0.1 °C，所以程式裡寫 10。",
            "用一組 `IF … ELSIF … END_IF;` 照下面的順序判斷。`NOT enable` 成立：`heater` 設成 FALSE。`temp <= sp - 10`：設成 TRUE。`temp >= sp + 10`：設成 FALSE。",
            part(seq(0, 7), (14, {"name": "關閉致能"}), only=["heater"]),
        ),
        Step(
            "超溫就鎖住，加熱器馬上關",
            "溫度衝過頭，代表加熱器或溫度計可能有問題。警報要自己記住，溫度降下來也不能自動解除。",
            "寫在加熱器那一段的前面：`temp >= sp + 50` 或 `temp >= max_temp`，就把 `over_temp` 設成 TRUE。什麼時候設回 FALSE，下一步再寫。加熱器那一段的第一個條件改成 `NOT enable OR over_temp`。",
            part(seq(0, 9), drop=["ready"]),
        ),
        Step(
            "溫度低於設定，才能復歸",
            "爐子還熱的時候就能復歸，保護就沒有意義。所以要同時滿足兩件事：溫度低於設定值，而且有人按 `reset`。",
            "在第 2 步那個 `IF` 裡面加一段 `ELSIF reset AND temp < sp THEN`，把 `over_temp` 設成 FALSE。",
            part(seq(0, 14), drop=["ready"]),
        ),
        Step(
            "溫度到了，讓 `ready` 接通",
            "`ABS` 是絕對值，比設定高 10 或低 10 都算到了，不用寫兩個比較。",
            "最後一行寫 `ready := enable AND NOT over_temp AND ABS(temp - sp) <= 10;`。",
        ),
    ],
    variables="",
    body="""
        2|IF temp >= sp + 50 OR temp >= max_temp THEN
        2|  over_temp := TRUE;
        3|ELSIF reset AND temp < sp THEN
        3|  over_temp := FALSE;
        2|END_IF;
        1-1|IF NOT enable THEN
        2|IF NOT enable OR over_temp THEN
        1|  heater := FALSE;
        1|ELSIF temp <= sp - 10 THEN
        1|  heater := TRUE;
        1|ELSIF temp >= sp + 10 THEN
        1|  heater := FALSE;
        1|END_IF;
        4|ready := enable AND NOT over_temp AND ABS(temp - sp) <= 10;
    """,
)

# ----- BM-15 流量 PI 控制 -----
GUIDES["BM-15"] = Guide(
    ld=LD_MATH,
    steps=[
        Step(
            "先做手動，輸出限制在 0 到 100",
            "閥的開度只有 0 到 100 %，超出範圍的數字送出去沒有意義。先把限制做好，後面手動和自動都用得到。",
            "寫 `out := LIMIT(0.0, man_out, 100.0);`。最後一行寫 `at_limit`：`out <= 0.0` 或 `out >= 100.0` 就是 TRUE。",
            part(0, 1, 2, 9, 10),
        ),
        Step(
            "自動：比例加積分",
            "誤差是設定值減量測值。比例看現在差多少，馬上反應；積分把每次掃描的誤差累加起來，慢慢把剩下的差距補完。",
            "宣告 `err`、`i_term`、`raw`，都是 `REAL`。`err := sp - pv;`。`auto` 成立時：`i_term` 每次掃描加上 `kp * err * ts / ti`，`raw := kp * err + i_term;`，再用 `LIMIT` 限制後給 `out`。`auto` 不成立時，照第 1 步的手動。",
            part(
                st("一開始就用自動，誤差 5", {"auto": T, "sp": 50.0, "pv": 45.0}, {"at_limit": F}, 1, invariants=[rule("約 10%", "out > 9.9 AND out < 10.5")]),
                st("誤差不變，積分慢慢累加", {}, {"at_limit": F}, 8),
                st("第 1 秒，輸出升到約 12%", {}, {"at_limit": F}, 1, invariants=[rule("約 12%", "out > 11.7 AND out < 12.3")]),
                st("量測值遠高於設定值，輸出降到 0", {"pv": 100.0}, {"out": 0.0, "at_limit": T}),
                st("切到手動 40%", {"auto": F, "man_out": 40.0}, {"out": 40.0, "at_limit": F}),
            ),
        ),
        Step(
            "手動切回自動，輸出不能跳",
            "切換的那一刻，如果積分項還是舊的數字，輸出會突然跳一下，閥也跟著猛開猛關。所以手動的時候，就要讓積分項先跟好。",
            "`auto` 不成立時，算完 `out` 之後多寫一行 `i_term := out - kp * err;`。這樣切回自動的那次掃描，比例加積分會很接近現在的 `out`。誤差是 0 的時候，剛好相等。",
            part(seq(0, 4)),
        ),
        Step(
            "碰到上下限，積分不能再累積",
            "輸出已經是 100 了，積分還一直加，等誤差反過來時要花很久才降得下來，這叫積分飽和。",
            "自動時比較 `raw` 和 `out`：不相等就代表被限制住了。這時候寫 `i_term := out - kp * err;`，把積分項拉回來。",
        ),
    ],
    variables="""
        2|  err : REAL;
        2|  i_term : REAL;
        2|  raw : REAL;
    """,
    body="""
        2|err := sp - pv;
        2|IF auto THEN
        2|  i_term := i_term + kp * err * ts / ti;
        2|  raw := kp * err + i_term;
        2|  out := LIMIT(0.0, raw, 100.0);
        4|  IF raw <> out THEN
        4|    i_term := out - kp * err;
        4|  END_IF;
        2|ELSE
        1|  out := LIMIT(0.0, man_out, 100.0);
        3|  i_term := out - kp * err;
        2|END_IF;
        1|at_limit := out <= 0.0 OR out >= 100.0;
    """,
)

# ----- BM-16 氣壓缸 A+ B+ B- A- -----
GUIDES["BM-16"] = Guide(
    ld=LD_ST,
    steps=[
        Step(
            "兩支缸走完一個循環",
            "每一步只等一個到位開關。用 `seq_step` 記住做到第幾步，電磁閥只看 `seq_step` 決定，B 缸就不會在 A 缸還沒動作時伸出來。",
            DECLARE + "宣告 `start_edge : R_TRIG`，在 `CASE` 前面寫 `start_edge(CLK := start);`。`CASE seq_step OF`：0：`start_edge.Q`、`a0`、`b0` 三個都成立，就到 1，也就是 `seq_step := 1;`。1：`a1` 成立就到 2。2：`b1` 成立就到 3。3：`b0` 成立就到 4。4：`a0` 成立就回到 0。`CASE` 的結尾要寫 `END_CASE;`，後面再寫 `ya := seq_step = 1 OR seq_step = 2 OR seq_step = 3;` 和 `yb := seq_step = 2;`。",
            part(
                0,
                1,
                (2, {"name": "啟動一直按著，A 伸出到位 → B 伸出", "set": {"start": T}}),
                3,
                4,
                (5, {"name": "A 縮回到位 → 結束，按著啟動也不會再來一次"}),
            ),
        ),
        Step(
            "選了連續，就再做一次",
            "要不要再來一次，只有在最後一步做完時才決定。中途把 `cont` 關掉，這一次還是會先做完。",
            "4：`a0` 成立時再看 `cont`，TRUE 就回到 1，FALSE 才回到 0。其他步驟都不用改。",
            part(seq(0, 10)),
        ),
        Step(
            "有一步超過 3 秒，就停在那裡",
            "到位開關一直沒動作，可能是缸卡住，也可能是開關壞了。停在原地、輸出也不變，維修的人才看得出卡在哪一步。每一步都要從 0 開始計時，所以換步的時候要讓計時器歸零。",
            "宣告 `step_t : TON` 和 `last_step : INT`。在 `CASE` 前面寫 `step_t(IN := seq_step <> 0 AND seq_step = last_step, PT := T#3s);`。下一行寫 `last_step := seq_step;`。剛換步的時候兩個數字不一樣，計時器就會歸零。再下面寫：`step_t.Q` 成立就把 `fault` 設成 TRUE。最後把 `CASE` 包進 `IF NOT fault THEN … END_IF;`，兩個電磁閥留在外面。",
            part(seq(0, 12)),
        ),
        Step(
            "按復歸，回到步驟 0",
            "復歸之後缸不能自己動，要回到原點再按一次啟動。這些條件，`CASE` 的 0 那一段已經有了，這裡只要清掉故障、回到 0。",
            "把 `IF NOT fault THEN` 改成 `IF reset THEN … ELSIF NOT fault THEN`。`reset` 那一段寫 `fault := FALSE;` 和 `seq_step := 0;`。",
        ),
    ],
    variables="""
        1|  start_edge : R_TRIG;
        3|  step_t : TON;
        3|  last_step : INT;
    """,
    body="""
        1|start_edge(CLK := start);
        3|step_t(IN := seq_step <> 0 AND seq_step = last_step, PT := T#3s);
        3|last_step := seq_step;
        3|IF step_t.Q THEN
        3|  fault := TRUE;
        3|END_IF;
        3-3|IF NOT fault THEN
        4|IF reset THEN
        4|  fault := FALSE;
        4|  seq_step := 0;
        4|ELSIF NOT fault THEN
        1|  CASE seq_step OF
        1|    0: IF start_edge.Q AND a0 AND b0 THEN seq_step := 1; END_IF;
        1|    1: IF a1 THEN seq_step := 2; END_IF;
        1|    2: IF b1 THEN seq_step := 3; END_IF;
        1|    3: IF b0 THEN seq_step := 4; END_IF;
        1|    4:
        1|      IF a0 THEN
        1-1|        seq_step := 0;
        2|        IF cont THEN seq_step := 1; ELSE seq_step := 0; END_IF;
        1|      END_IF;
        1|  END_CASE;
        3|END_IF;
        1|ya := seq_step = 1 OR seq_step = 2 OR seq_step = 3;
        1|yb := seq_step = 2;
    """,
)

# ----- BM-17 自動洗車機 -----
GUIDES["BM-17"] = Guide(
    steps=[
        Step(
            "五個階段照時間往下走",
            "每個階段只等一件事：時間到。用 `stage` 記住現在是第幾段，0 是待機。",
            "宣告一個 `R_TRIG` 抓 `start` 的上升緣。五個階段各宣告一個 `TON`，例如 `t1(IN := stage = 1, PT := T#3s);`。全部寫在 `CASE` 前面，離開那一段它就會自己歸零。`CASE stage OF`：0：有上升緣而且 `car_present` 成立就到 1。1 到 5：等自己的計時器，時間到就到下一段，第 5 段做完回到 0。`CASE` 後面寫 `busy := stage <> 0;`。",
            part(seq(0, 9), only=["stage", "busy"]),
        ),
        Step(
            "每個設備在哪幾段動作",
            "先列一張表：清水在 1、3、4，泡沫在 2，刷子在 3，吹風在 5。輸出照表寫，一個輸出只寫一行，就不會有兩個地方互相蓋掉。",
            "寫在 `CASE` 後面，例如 `water := stage = 1 OR stage = 3 OR stage = 4;`。`soap`、`brush`、`dryer` 照表各寫一行。",
            part(seq(0, 9), drop=["abort_lamp"]),
        ),
        Step(
            "車子離開或急停，馬上中止",
            "中止要比換階段先判斷。`abort_lamp` 要一直亮到下次正常啟動，讓人知道上一台沒有洗完。",
            "在 `CASE` 前面加 `IF`：`estop` 成立，或是 `stage` 不等於 0 而且 `car_present` 不成立，就把 `stage` 歸零、`abort_lamp` 設成 TRUE。`ELSE` 裡面才放原本的 `CASE`。成功啟動的那一刻，把 `abort_lamp` 設回 FALSE。",
        ),
    ],
    variables="""
        1|  start_edge : R_TRIG;
        1|  t1 : TON;
        1|  t2 : TON;
        1|  t3 : TON;
        1|  t4 : TON;
        1|  t5 : TON;
    """,
    body="""
        1|start_edge(CLK := start);
        1|t1(IN := stage = 1, PT := T#3s);
        1|t2(IN := stage = 2, PT := T#4s);
        1|t3(IN := stage = 3, PT := T#5s);
        1|t4(IN := stage = 4, PT := T#3s);
        1|t5(IN := stage = 5, PT := T#4s);
        3|IF estop OR (stage <> 0 AND NOT car_present) THEN
        3|  stage := 0;
        3|  abort_lamp := TRUE;
        3|ELSE
        1|  CASE stage OF
        1|    0:
        1|      IF start_edge.Q AND car_present THEN
        1|        stage := 1;
        3|        abort_lamp := FALSE;
        1|      END_IF;
        1|    1: IF t1.Q THEN stage := 2; END_IF;
        1|    2: IF t2.Q THEN stage := 3; END_IF;
        1|    3: IF t3.Q THEN stage := 4; END_IF;
        1|    4: IF t4.Q THEN stage := 5; END_IF;
        1|    5: IF t5.Q THEN stage := 0; END_IF;
        1|  END_CASE;
        3|END_IF;
        1|busy := stage <> 0;
        2|water := stage = 1 OR stage = 3 OR stage = 4;
        2|soap := stage = 2;
        2|brush := stage = 3;
        2|dryer := stage = 5;
    """,
)

# ----- BM-18 自動門 -----
GUIDES["BM-18"] = Guide(
    ld=LD_ST,
    steps=[
        Step(
            "有人來就開門",
            "用 `state` 記住門在做什麼：0 關著、1 開門中、2 全開、3 關門中。這一步先寫 0 和 1 這兩段。",
            DECLARE + "宣告 `state : INT`。`CASE state OF`：0：`sensor` 成立就到 1，也就是 `state := 1;`。1：`open_lim` 成立就到 2。`CASE` 的結尾要寫 `END_CASE;`，後面再寫 `open_motor := state = 1 AND NOT open_lim;`，碰到極限的同一次掃描就會停。",
            part(seq(0, 3)),
        ),
        Step(
            "人離開 3 秒才關門",
            "計時器的 `IN` 加上 `NOT sensor`，有人再出現它就歸零，下次離開又從頭算 3 秒。",
            "宣告 `hold_t : TON`，寫在 `CASE` 前面，`IN` 是 `state = 2 AND NOT sensor`，`PT` 給 `T#3s`。2：`hold_t.Q` 成立就到 3。3：`closed_lim` 成立就到 0。0：原本的判斷再加一段 `ELSIF`，`closed_lim` 不成立就到 3，這樣上電時門沒關好會自己關。`CASE` 後面寫 `close_motor := state = 3 AND NOT closed_lim;`。",
            part(st("上電時門沒關好 → 關門", {}, {"open_motor": F, "close_motor": T}, 2), seq(0, 8), 13),
        ),
        Step(
            "關門中有人，馬上反向開門",
            "防夾要排在最前面。`close_motor` 也要自己看 `sensor`，這樣不管狀態換到哪裡，有人的時候關門馬達都不會轉。",
            "3：先看 `sensor`，成立就到 1，不成立才看 `closed_lim`。`close_motor` 那一行再加上 `AND NOT sensor`。",
            part(seq(0, 13)),
        ),
        Step(
            "夜間上鎖，只改兩個地方",
            "上鎖之後，關著的門不再為人打開，開著的門等人離開就馬上關。防夾不能因為上鎖就取消，所以 3 不用改。",
            "0：到 1 的條件改成 `sensor AND NOT lock`。2：到 3 的條件改成 `hold_t.Q OR (lock AND NOT sensor)`。",
        ),
    ],
    variables="""
        1|  state : INT;
        2|  hold_t : TON;
    """,
    body="""
        2|hold_t(IN := state = 2 AND NOT sensor, PT := T#3s);
        1|CASE state OF
        1|  0:
        1-3|    IF sensor THEN
        4|    IF sensor AND NOT lock THEN
        1|      state := 1;
        2|    ELSIF NOT closed_lim THEN
        2|      state := 3;
        1|    END_IF;
        1|  1: IF open_lim THEN state := 2; END_IF;
        2-3|  2: IF hold_t.Q THEN state := 3; END_IF;
        4|  2: IF hold_t.Q OR (lock AND NOT sensor) THEN state := 3; END_IF;
        2|  3:
        3|    IF sensor THEN
        3|      state := 1;
        2-2|    IF closed_lim THEN
        3|    ELSIF closed_lim THEN
        2|      state := 0;
        2|    END_IF;
        1|END_CASE;
        1|open_motor := state = 1 AND NOT open_lim;
        2-2|close_motor := state = 3 AND NOT closed_lim;
        3|close_motor := state = 3 AND NOT closed_lim AND NOT sensor;
    """,
)

# ----- BM-19 雙空壓機主備輪替 -----
GUIDES["BM-19"] = Guide(
    steps=[
        Step(
            "主機：600 啟動，700 停止",
            "啟動和停止用不同的數字，中間保持原狀，空壓機才不會一直開開關關。先只管 1 號機。",
            "宣告 `lead_run : BOOL`，記住主機該不該跑。寫一個 `IF`：`enable` 不成立，或 `pressure >= 700`，就設成 FALSE；`ELSIF pressure <= 600`，就設成 TRUE；都不是就不要動它。程式的最後面先寫 `c1 := lead_run;`。",
            part(0, 1, 5, 6, 7, only=["c1"]),
        ),
        Step(
            "副機：550 才來幫忙",
            "用氣量大，壓力還是一直掉，才讓第二台一起跑。副機有自己的兩個數字，而且主機停了它也要停。",
            "宣告 `lag_run : BOOL`，寫法和主機一樣：`lead_run` 不成立，或 `pressure >= 650`，就設成 FALSE；`ELSIF pressure <= 550`，就設成 TRUE。這一段放在主機的後面、`c1` 的前面。最後面再加一行 `c2 := lag_run;`。",
            part(seq(0, 7), only=["c1", "c2"]),
        ),
        Step(
            "每停一次，主機換另一台",
            "每次都由同一台先跑，那一台會先壞。所以主機由跑變停的那一刻，就把 `lead` 換成另一台。",
            "在停止的那個分支裡，`lead_run := FALSE;` 的前面加一個 `IF`：`lead_run` 還是 TRUE，代表剛才在跑，就把 `lead` 在 1 和 2 之間對調。`lead_run := FALSE;` 要留在這個 `IF` 的外面，每次都會執行到。最後面的 `c1` 改成「主機是 1 而且主機該跑，或主機是 2 而且副機該跑」，`c2` 反過來。這兩行都要用到 `lag_run`，所以一定要在副機那一段的後面。",
            part(seq(0, 9), (15, {"expect": {"lead": 1}}), only=["c1", "c2", "lead"]),
        ),
        Step(
            "故障時由健康的那一台接手",
            "主機故障，另一台要馬上變成主機。輪替的時候也一樣，不能換到故障的那一台。",
            "最前面加一段：`lead` 指著的那台故障、另一台正常，就把 `lead` 換過去。對調 `lead` 的條件再加上「另一台沒有故障」。`c1` 原本的條件整個用括號包起來，後面接 `AND NOT fault1`；`c2` 也一樣，後面接 `AND NOT fault2`。兩台都故障時 `alarm` 是 TRUE。",
        ),
    ],
    variables="""
        1|  lead_run : BOOL;
        2|  lag_run : BOOL;
    """,
    body="""
        4|IF lead = 1 AND fault1 AND NOT fault2 THEN
        4|  lead := 2;
        4|ELSIF lead = 2 AND fault2 AND NOT fault1 THEN
        4|  lead := 1;
        4|END_IF;
        1|IF NOT enable OR pressure >= 700 THEN
        3|  IF lead_run THEN
        3-3|    IF lead = 1 THEN lead := 2; ELSE lead := 1; END_IF;
        4|    IF lead = 1 AND NOT fault2 THEN
        4|      lead := 2;
        4|    ELSIF lead = 2 AND NOT fault1 THEN
        4|      lead := 1;
        4|    END_IF;
        3|  END_IF;
        1|  lead_run := FALSE;
        1|ELSIF pressure <= 600 THEN
        1|  lead_run := TRUE;
        1|END_IF;
        2|IF NOT lead_run OR pressure >= 650 THEN
        2|  lag_run := FALSE;
        2|ELSIF pressure <= 550 THEN
        2|  lag_run := TRUE;
        2|END_IF;
        1-2|c1 := lead_run;
        2-2|c2 := lag_run;
        3-3|c1 := (lead = 1 AND lead_run) OR (lead = 2 AND lag_run);
        3-3|c2 := (lead = 2 AND lead_run) OR (lead = 1 AND lag_run);
        4|c1 := ((lead = 1 AND lead_run) OR (lead = 2 AND lag_run)) AND NOT fault1;
        4|c2 := ((lead = 2 AND lead_run) OR (lead = 1 AND lag_run)) AND NOT fault2;
        4|alarm := fault1 AND fault2;
    """,
)

# ----- BM-21 集水井雙泵交替 -----
GUIDES["BM-21"] = Guide(
    steps=[
        Step(
            "到高點開始抽，抽到低點才停",
            "水位在高點和低點之間時，要保持原來的狀態：正在抽就繼續抽，沒在抽就繼續等。所以要記住「現在是不是在抽水」。",
            "宣告 `cycle_on : BOOL`。寫一個 `IF`：`ls_low` 不成立就設成 FALSE；`ELSIF ls_high` 就設成 TRUE；都不是就不要動它。程式的最後面先寫 `p1 := cycle_on;`，只用 1 號泵。",
            part(seq(0, 4), only=["p1", "p2"]),
        ),
        Step(
            "抽完一次，換另一台",
            "兩台輪流抽，磨耗才會平均。要在「剛才在抽、現在低於低點」的那一刻換，沒有在抽的時候不能換。",
            "`ls_low` 不成立的那一段，在 `cycle_on := FALSE;` 的前面加一個 `IF`：`cycle_on` 還是 TRUE，就把 `next_pump` 在 1 和 2 之間對調。`cycle_on := FALSE;` 要留在這個 `IF` 的外面，每次都會執行到。`p1` 改成 `cycle_on AND next_pump = 1`，`p2` 一樣，換成 `next_pump = 2`。",
            part(seq(0, 6), only=["p1", "p2", "next_pump"]),
        ),
        Step(
            "高高液位：兩台一起抽",
            "水來得太快，一台抽不完。兩台一起抽要持續到低於低點，不是水位降一點就只剩一台，警報也一樣。",
            "在原來那個 `IF` 的 `END_IF;` 後面，另外寫一個 `IF ls_low AND ls_hh THEN`，把 `cycle_on` 和 `hh_alarm` 都設成 TRUE。不要接成 `ELSIF`，因為 `ls_high` 那一段會先成立，就輪不到它。`ls_low` 不成立的那一段，也要把 `hh_alarm` 設成 FALSE。`p1` 改成 `cycle_on AND (next_pump = 1 OR hh_alarm)`，`p2` 一樣，換成 `next_pump = 2`。",
            part(seq(0, 9), 18),
        ),
        Step(
            "過載就由另一台接手",
            "過載的泵一定要停，但是水還是要有人抽。抽完要換泵的時候，也不能換到過載的那一台。",
            "`p1` 的括號裡面再加 `OR ol2`，括號的後面接 `AND NOT ol1`；`p2` 反過來。對調 `next_pump` 的條件再加上「另一台沒有過載」。",
        ),
    ],
    variables="""
        1|  cycle_on : BOOL;
    """,
    body="""
        1|IF NOT ls_low THEN
        2|  IF cycle_on THEN
        2-3|    IF next_pump = 1 THEN next_pump := 2; ELSE next_pump := 1; END_IF;
        4|    IF next_pump = 1 AND NOT ol2 THEN
        4|      next_pump := 2;
        4|    ELSIF next_pump = 2 AND NOT ol1 THEN
        4|      next_pump := 1;
        4|    END_IF;
        2|  END_IF;
        1|  cycle_on := FALSE;
        3|  hh_alarm := FALSE;
        1|ELSIF ls_high THEN
        1|  cycle_on := TRUE;
        1|END_IF;
        3|IF ls_low AND ls_hh THEN
        3|  cycle_on := TRUE;
        3|  hh_alarm := TRUE;
        3|END_IF;
        1-1|p1 := cycle_on;
        2-2|p1 := cycle_on AND next_pump = 1;
        2-2|p2 := cycle_on AND next_pump = 2;
        3-3|p1 := cycle_on AND (next_pump = 1 OR hh_alarm);
        3-3|p2 := cycle_on AND (next_pump = 2 OR hh_alarm);
        4|p1 := cycle_on AND (next_pump = 1 OR hh_alarm OR ol2) AND NOT ol1;
        4|p2 := cycle_on AND (next_pump = 2 OR hh_alarm OR ol1) AND NOT ol2;
    """,
)

# ----- BM-22 秤重分級 -----
GUIDES["BM-22"] = Guide(
    steps=[
        Step(
            "放穩 0.3 秒，每件只算一次",
            "產品剛到秤台會晃，重量不準，要等 0.3 秒。判定完要記住「這一件算過了」，不然它停在秤上，每次掃描都會再算一次。",
            "宣告 `judged : BOOL` 和一個 `TON`。`IN` 寫 `at_scale AND run AND NOT judged`，`PT` 給 `T#300ms`。`Q` 接通的那次掃描，把 `judged` 設成 TRUE，`n_ok` 加 1。`at_scale` 不成立時，把 `judged` 設回 FALSE。這一步先不看重量，每件都當成合格。",
            part(seq(0, 8), (18, {"expect": {"n_ok": 3}}), (19, {"expect": {"n_ok": 3}}), only=["n_ok"]),
        ),
        Step(
            "分成合格、過輕、過重",
            "剛好 480 和剛好 520 都算合格，所以比較的時候要用「小於」和「大於」，不包含等於。",
            "在判定的那一段裡寫一個 `IF`：`weight < lo_limit` 就讓 `n_under` 加 1、`last_class` 給 2；`ELSIF weight > hi_limit` 就讓 `n_over` 加 1、給 3；`ELSE` 才是 `n_ok` 加 1、給 1。最後加上 `reset_cnt`，把三個計數和 `last_class` 歸零。",
            part(seq(0, 21), drop=["gate_ok", "gate_reject"]),
        ),
        Step(
            "分流閘動作 0.5 秒",
            "閘門要動作固定的時間，用 `TP`。合格和不合格各用一個，只在判定的那一次掃描觸發。",
            "宣告 `ok_trig`、`rej_trig`，都是 `BOOL`，再宣告兩個 `TP`。每次掃描先把這兩個變數設成 FALSE，判定時才把對的那一個設成 TRUE。兩個 `TP` 寫在判定的後面，每次掃描都要執行。`IN` 各接一個，`PT` 給 `T#500ms`。`gate_ok` 是合格那個的 `Q`，而且 `last_class = 1`。`gate_reject` 是另一個的 `Q`，而且 `last_class >= 2`。",
        ),
    ],
    variables="""
        1|  settle : TON;
        1|  judged : BOOL;
        3|  ok_trig : BOOL;
        3|  rej_trig : BOOL;
        3|  ok_pulse : TP;
        3|  rej_pulse : TP;
    """,
    body="""
        1|settle(IN := at_scale AND run AND NOT judged, PT := T#300ms);
        3|ok_trig := FALSE;
        3|rej_trig := FALSE;
        1|IF settle.Q THEN
        1|  judged := TRUE;
        2|  IF weight < lo_limit THEN
        2|    n_under := n_under + 1;
        2|    last_class := 2;
        3|    rej_trig := TRUE;
        2|  ELSIF weight > hi_limit THEN
        2|    n_over := n_over + 1;
        2|    last_class := 3;
        3|    rej_trig := TRUE;
        2|  ELSE
        1|    n_ok := n_ok + 1;
        2|    last_class := 1;
        3|    ok_trig := TRUE;
        2|  END_IF;
        1|END_IF;
        1|IF NOT at_scale THEN
        1|  judged := FALSE;
        1|END_IF;
        2|IF reset_cnt THEN
        2|  n_ok := 0;
        2|  n_under := 0;
        2|  n_over := 0;
        2|  last_class := 0;
        2|END_IF;
        3|ok_pulse(IN := ok_trig, PT := T#500ms);
        3|rej_pulse(IN := rej_trig, PT := T#500ms);
        3|gate_ok := ok_pulse.Q AND last_class = 1;
        3|gate_reject := rej_pulse.Q AND last_class >= 2;
    """,
)

# ----- BM-23 三色塔燈與蜂鳴器 -----
GUIDES["BM-23"] = Guide(
    ld=LD_ST,
    steps=[
        Step(
            "四種狀態，只顯示最重要的",
            "`IF … ELSIF` 從上往下看，做第一個成立的，後面的就不看了。把最重要的寫在最前面，優先順序就對了，兩個燈也不會一起亮。",
            "先寫三行，把 `green`、`yellow`、`red` 都設成 FALSE。下面用一組 `IF … ELSIF … ELSE … END_IF;` 照順序判斷。`fault`：`red` 設成 TRUE。`warning`：`yellow` 設成 TRUE。`running`：`green` 設成 TRUE。`ELSE`：閒置，`yellow` 設成 TRUE。",
            part(
                0,
                1,
                st("警告 → 黃燈", {"warning": T}, {"green": F, "red": F}, ms=2000, observe={"yellow": [T]}),
                3,
                st("故障 → 紅燈", {"fault": T}, {"green": F, "yellow": F}, ms=2000, observe={"red": [T]}),
                7,
                14,
                drop=["buzzer"],
            ),
        ),
        Step(
            "新的故障要響，按確認就停",
            "蜂鳴器是要叫人過來看。人來了按下確認，聲音就要停，所以要記住「這次故障還沒有人確認」。",
            DECLARE + "宣告 `unacked : BOOL` 和 `fault_edge : R_TRIG`。在 `green := FALSE;` 那一行的前面寫 `fault_edge(CLK := fault);`。下面寫：`fault_edge.Q` 成立，就把 `unacked` 設成 TRUE。再下面寫：`ack` 成立，或是 `fault` 不成立，就把 `unacked` 設成 FALSE。整個程式的最後一行寫 `buzzer := unacked;`。",
            part(0, 1, (2, {"name": "警告 → 不響", "observe": None}), 3, (4, {"name": "故障 → 紅燈 + 蜂鳴", "observe": None}), seq(5, 7), 14, (15, {"observe": None}), 16, 17),
        ),
        Step(
            "警告和沒確認的故障，燈要閃",
            "閃爍就是一個一直重來的計時器：前半段亮，後半段滅。黃燈和紅燈用同一個訊號就好。",
            "宣告 `flash_t : TON` 和 `flash : BOOL`。在最前面寫 `flash_t(IN := NOT flash_t.Q, PT := T#1s);`，時間到它會自己歸零重來。下一行寫 `flash := flash_t.ET < T#500ms;`，前 0.5 秒是 TRUE。`warning` 那一段改成 `yellow := flash;`。`fault` 那一段改成 `red := flash OR NOT unacked;`，確認之後 `NOT unacked` 是 TRUE，燈就一直亮。",
            part(seq(0, 8), (11, {"name": "確認 → 恆亮"}), seq(12, 17)),
        ),
        Step(
            "響滿 10 秒，自動靜音",
            "沒有人來，蜂鳴器也不能一直吵。但是故障還沒確認，紅燈要繼續閃，所以只停聲音，不要動 `unacked`。",
            "宣告 `silence_t : TON`，寫在 `buzzer` 那一行的前面，`IN` 接 `unacked`，`PT` 給 `T#10s`。最後一行改成 `buzzer := unacked AND NOT silence_t.Q;`。",
        ),
    ],
    variables="""
        2|  fault_edge : R_TRIG;
        2|  unacked : BOOL;
        3|  flash_t : TON;
        3|  flash : BOOL;
        4|  silence_t : TON;
    """,
    body="""
        3|flash_t(IN := NOT flash_t.Q, PT := T#1s);
        3|flash := flash_t.ET < T#500ms;
        2|fault_edge(CLK := fault);
        2|IF fault_edge.Q THEN
        2|  unacked := TRUE;
        2|END_IF;
        2|IF ack OR NOT fault THEN
        2|  unacked := FALSE;
        2|END_IF;
        1|green := FALSE;
        1|yellow := FALSE;
        1|red := FALSE;
        1|IF fault THEN
        1-2|  red := TRUE;
        3|  red := flash OR NOT unacked;
        1|ELSIF warning THEN
        1-2|  yellow := TRUE;
        3|  yellow := flash;
        1|ELSIF running THEN
        1|  green := TRUE;
        1|ELSE
        1|  yellow := TRUE;
        1|END_IF;
        4|silence_t(IN := unacked, PT := T#10s);
        2-3|buzzer := unacked;
        4|buzzer := unacked AND NOT silence_t.Q;
    """,
)

# ----- BM-24 二段速輸送帶 -----
GUIDES["BM-24"] = Guide(
    ld=LD_ST,
    steps=[
        Step(
            "先用低速起動，停止優先",
            "停止最先判斷，任何狀態都能馬上停。`R_TRIG` 放在停止的判斷外面，這樣放開停止的時候，一直按著的 `start` 就不會被當成剛按下。",
            DECLARE + "宣告 `state : INT`，0 是停止，1 是低速。宣告 `start_edge : R_TRIG`，在最前面寫 `start_edge(CLK := start);`。接著寫 `IF stop OR ol THEN state := 0; ELSE … END_IF;`。`ELSE` 裡面放 `CASE state OF`：0：`start_edge.Q` 成立就到 1，也就是 `state := 1;`。`CASE` 的結尾要寫 `END_CASE;`。程式的最後面寫 `k_low := state = 1;` 和 `running := state <> 0;`。",
            part(
                seq(0, 2),
                11,
                12,
                13,
                (15, {"name": "按停止 → 全停"}),
                16,
                (17, {"name": "放開停止，起動還按著 → 不自行起動", "set": {"start": T}}),
                st("放開起動", {"start": F}, {"running": F}),
                18,
            ),
        ),
        Step(
            "低速滿 2 秒，兩個接觸器都斷開，再換高速",
            "兩個接觸器同時接通會短路。把中間的空檔也當成一個狀態，這時候兩個都不接，就不會重疊。",
            "`state` 再加兩個：2 是換高速的空檔，3 是高速。宣告兩個 `TON`，寫在 `IF` 的前面。`low_t` 的 `IN` 是 `state = 1`，`PT` 給 `T#2s`。`gap_t` 的 `IN` 是 `state = 2`，`PT` 給 `T#300ms`。1：`high_sel` 和 `low_t.Q` 都成立，就到 2。2：`gap_t.Q` 成立就到 3。程式的最後面再寫 `k_high := state = 3;`。",
            part(seq(0, 5)),
        ),
        Step(
            "放開高速選擇，也要經過空檔",
            "換回低速一樣不能重疊。回到低速時 `low_t` 會從頭計時，所以想再換高速，自然又要等滿 2 秒。",
            "`state` 再加一個：4 是換低速的空檔。`gap_t` 的 `IN` 改成 `state = 2 OR state = 4`。3：`high_sel` 不成立就到 4。4：`gap_t.Q` 成立就到 1。",
            part(seq(0, 8)),
        ),
        Step(
            "空檔中途放開高速選擇，就改回低速",
            "進入空檔到真正接通有 0.3 秒，這段時間選擇開關可能已經放開了。所以空檔結束的那一刻，要再看一次。",
            "2：`gap_t.Q` 成立時再看 `high_sel`，TRUE 才到 3，FALSE 就回到 1。",
        ),
    ],
    variables="""
        1|  state : INT;
        1|  start_edge : R_TRIG;
        2|  low_t : TON;
        2|  gap_t : TON;
    """,
    body="""
        1|start_edge(CLK := start);
        2|low_t(IN := state = 1, PT := T#2s);
        2-2|gap_t(IN := state = 2, PT := T#300ms);
        3|gap_t(IN := state = 2 OR state = 4, PT := T#300ms);
        1|IF stop OR ol THEN
        1|  state := 0;
        1|ELSE
        1|  CASE state OF
        1|    0: IF start_edge.Q THEN state := 1; END_IF;
        2|    1: IF high_sel AND low_t.Q THEN state := 2; END_IF;
        2|    2:
        2|      IF gap_t.Q THEN
        2-3|        state := 3;
        4|        IF high_sel THEN state := 3; ELSE state := 1; END_IF;
        2|      END_IF;
        3|    3: IF NOT high_sel THEN state := 4; END_IF;
        3|    4: IF gap_t.Q THEN state := 1; END_IF;
        1|  END_CASE;
        1|END_IF;
        1|k_low := state = 1;
        2|k_high := state = 3;
        1|running := state <> 0;
    """,
)

# ----- BM-25 收捲張力調速 -----
GUIDES["BM-25"] = Guide(
    ld=LD_MATH,
    steps=[
        Step(
            "起動給 300，停止歸零",
            "起動速度只在剛起動的那一次掃描給，之後就交給張力去調。怎麼知道是剛起動？`run` 已經是 TRUE，但 `motor` 還是 FALSE 的那一次就是。",
            "寫一個 `IF run THEN`：如果 `motor` 還是 FALSE，就把 `speed` 設成 `v_start`；接著把 `motor` 設成 TRUE。`ELSE` 裡面，把 `motor` 設成 FALSE，`speed` 設成 0。",
            part(0, 1, 2, 17),
        ),
        Step(
            "張力太高就慢一點，太低就快一點",
            "張力在 450 到 550 之間就不要動，這一段叫不感帶，馬達才不會一直加速減速。每次掃描只改一小步，速度也不能超出上下限。",
            "接在「剛起動」的 `IF` 後面加兩個 `ELSIF`。`tension > t_high` 時，`speed` 減 `v_step`，用 `MAX` 擋在 `v_min`。`tension < t_low` 時，`speed` 加 `v_step`，用 `MIN` 擋在 `v_max`。",
            part(seq(0, 8), 17, st("再起動，還是從 300 開始", {"run": T, "tension": 500}, {"motor": T, "speed": 300})),
        ),
        Step(
            "張力掉到接近零 1 秒，就是斷線",
            "張力偶爾會抖一下，所以要持續 1 秒才算斷線。警報成立後要記住，張力恢復也不能自己解除，因為要先有人去穿線。",
            "宣告一個 `TON`，`IN` 寫 `run AND NOT break_alarm AND tension < 50`，`PT` 給 `T#1s`。時間到就把 `break_alarm` 設成 TRUE。第 1 步的 `IF run THEN` 改成 `IF run AND NOT break_alarm THEN`。警報這一段要寫在它的前面。",
            part(seq(0, 13)),
        ),
        Step(
            "停機時才能復歸",
            "如果運轉中也能復歸，按下去馬達會馬上轉，正在穿線的人會被捲進去。所以要先停機，再復歸。",
            "在最前面加：`run` 不成立而且 `reset` 成立，就把 `break_alarm` 設成 FALSE。",
        ),
    ],
    variables="""
        3|  brk_t : TON;
    """,
    body="""
        4|IF NOT run AND reset THEN
        4|  break_alarm := FALSE;
        4|END_IF;
        3|brk_t(IN := run AND NOT break_alarm AND tension < 50, PT := T#1s);
        3|IF brk_t.Q THEN
        3|  break_alarm := TRUE;
        3|END_IF;
        1-2|IF run THEN
        3|IF run AND NOT break_alarm THEN
        1|  IF NOT motor THEN
        1|    speed := v_start;
        2|  ELSIF tension > t_high THEN
        2|    speed := MAX(speed - v_step, v_min);
        2|  ELSIF tension < t_low THEN
        2|    speed := MIN(speed + v_step, v_max);
        1|  END_IF;
        1|  motor := TRUE;
        1|ELSE
        1|  motor := FALSE;
        1|  speed := 0;
        1|END_IF;
    """,
)

# ----- BM-26 加藥定比 -----
GUIDES["BM-26"] = Guide(
    ld=LD_MATH,
    steps=[
        Step(
            "一個脈衝算 10 公升",
            "每個脈衝會維持好幾次掃描，只能在剛接通的那一次加，不然水量會多算好幾倍。",
            "宣告一個 `R_TRIG` 接 `flow_pulse`。`Q` 接通時，`water_l` 加上 `litre_per_pulse`。這一段不管有沒有加藥都要做。",
            part(seq(0, 10), (61, {"expect": {"water_l": 50}}), only=["water_l"]),
        ),
        Step(
            "數到 4 個脈衝，加藥一次",
            "水量變成 4 倍，加藥也要跟著變 4 倍，這就是定比。加藥泵每次動作 0.2 秒，用 `TP`。",
            "宣告 `pulses : INT`、`fire : BOOL` 和一個 `TP`。每次掃描先把 `fire` 設成 FALSE。每個脈衝讓 `pulses` 加 1，數到 `ratio` 就歸零、`strokes` 加 1、`fire` 設成 TRUE。`TP` 的 `IN` 接 `fire`，`PT` 給 `T#200ms`，`dose` 接它的 `Q`。",
            part(seq(0, 14), only=["water_l", "strokes", "dose"]),
        ),
        Step(
            "沒有致能就不數，而且要歸零",
            "停止加藥的時候流過去的水沒有加到藥，不能留到下次一起算，否則一恢復就會多加一次。",
            "數脈衝的那一段包進 `IF enable THEN`，水量那一行留在外面。後面再加一段 `IF NOT enable THEN`，把 `pulses` 歸零。`dose` 加上 `AND enable`。",
            part(seq(0, 30), only=["water_l", "strokes", "dose"]),
        ),
        Step(
            "藥槽低液位滿 2 秒，停止加藥",
            "液面會晃，開關閃一下不算，要持續 2 秒。警報成立之後的做法和沒有致能一樣：不加藥，也不數脈衝。",
            "宣告一個 `TON` 接 `tank_low`，`PT` 給 `T#2s`，`low_alarm` 等於它的 `Q`，放在最前面。數脈衝的條件和 `dose`，都再加上 `AND NOT low_alarm`。歸零的條件改成 `NOT enable OR low_alarm`。",
        ),
    ],
    variables="""
        1|  pulse_trig : R_TRIG;
        2|  pulses : INT;
        2|  fire : BOOL;
        2|  stroke_t : TP;
        4|  low_t : TON;
    """,
    body="""
        1|pulse_trig(CLK := flow_pulse);
        4|low_t(IN := tank_low, PT := T#2s);
        4|low_alarm := low_t.Q;
        2|fire := FALSE;
        1|IF pulse_trig.Q THEN
        1|  water_l := water_l + litre_per_pulse;
        3-3|  IF enable THEN
        4|  IF enable AND NOT low_alarm THEN
        2|    pulses := pulses + 1;
        2|    IF pulses >= ratio THEN
        2|      pulses := 0;
        2|      strokes := strokes + 1;
        2|      fire := TRUE;
        2|    END_IF;
        3|  END_IF;
        1|END_IF;
        3-3|IF NOT enable THEN
        4|IF NOT enable OR low_alarm THEN
        3|  pulses := 0;
        3|END_IF;
        2|stroke_t(IN := fire, PT := T#200ms);
        2-2|dose := stroke_t.Q;
        3-3|dose := stroke_t.Q AND enable;
        4|dose := stroke_t.Q AND enable AND NOT low_alarm;
    """,
)

# ----- BM-27 CIP 原位清洗 -----
_CIP_WARM = [
    (0, {"set": {"temp": 80}}),
    1,
    2,
    3,
    st("鹼洗 4 秒，還沒完成", {}, {"phase": 2}, ms=4000),
    st("鹼洗滿 5 秒 → 中間沖洗", {}, {"phase": 3}, ms=1200),
    9,
    10,
    11,
    12,
]
GUIDES["BM-27"] = Guide(
    steps=[
        Step(
            "六個階段照順序走完",
            "先假設溫度一直夠，把順序走通就好。一次只解決一件事，錯了比較好找。",
            "宣告一個 `R_TRIG` 抓 `start` 的上升緣。階段 1 到 5 各宣告一個 `TON`，叫 `t1` 到 `t5`，例如 `t1(IN := phase = 1, PT := T#3s);`。全部寫在 `CASE` 前面，鹼洗先用 5 秒。`CASE phase OF`：0 和 6：有上升緣就到 1。1 到 5：等自己的計時器，時間到就往下一段，最後停在 6。",
            part(_CIP_WARM, only=["phase"]),
        ),
        Step(
            "每個閥在哪一段打開",
            "酸和鹼碰在一起很危險，所以輸出只看 `phase` 決定，一個輸出只寫一行，兩個閥就不可能同時打開。",
            "寫在 `CASE` 後面，照題目的表：`v_water` 在 1、3、5，`v_caustic` 在 2，`v_acid` 在 4，`pump` 在 1 到 5，`done` 在 6。",
            part(_CIP_WARM, only=["phase", "pump", "v_water", "v_caustic", "v_acid", "done"]),
        ),
        Step(
            "溫度不夠就暫停計時，不歸零",
            "`TON` 的 `IN` 一斷，時間就歸零。所以要自己把已經累計的時間存起來，回溫之後從那裡繼續加。",
            "宣告 `c_acc`、`c_total`，都是 `TIME`。`t2` 的 `IN` 改成 `phase = 2 AND temp >= 70`，`PT` 給很大的 `T#1h`。接著寫：這個條件成立時 `c_total := c_acc + t2.ET;`，不成立時 `c_acc := c_total;`。`CASE` 的 2 改成 `c_total >= T#5s` 就換階段；1 進入鹼洗時，把兩個都歸零。`CASE` 後面再寫 `heater`：`phase = 2`，而且 `temp < 75`。",
            part(seq(0, 13), (19, {"set": {}, "ms": 4000}), 20),
        ),
        Step(
            "中止時改走排液",
            "清洗到一半，管子裡還有藥液，不能直接停在那裡，要先排掉。中止要在換階段之前判斷。",
            "`CASE` 前面加：`abort` 成立而且 `phase` 在 1 到 5，就把 `phase` 改成 9。再宣告一個 `TON`，也寫在 `CASE` 前面，`IN` 是 `phase = 9`，`PT` 給 `T#2s`。`CASE` 多一個 9：時間到就回到 0。`CASE` 後面寫 `v_drain := phase = 9;`。",
        ),
    ],
    variables="""
        1|  start_edge : R_TRIG;
        1|  t1 : TON;
        1|  t2 : TON;
        1|  t3 : TON;
        1|  t4 : TON;
        1|  t5 : TON;
        3|  c_acc : TIME;
        3|  c_total : TIME;
        4|  t9 : TON;
    """,
    body="""
        1|start_edge(CLK := start);
        1|t1(IN := phase = 1, PT := T#3s);
        1-2|t2(IN := phase = 2, PT := T#5s);
        1|t3(IN := phase = 3, PT := T#3s);
        1|t4(IN := phase = 4, PT := T#4s);
        1|t5(IN := phase = 5, PT := T#3s);
        4|t9(IN := phase = 9, PT := T#2s);
        3|t2(IN := phase = 2 AND temp >= 70, PT := T#1h);
        3|IF phase = 2 AND temp >= 70 THEN
        3|  c_total := c_acc + t2.ET;
        3|ELSE
        3|  c_acc := c_total;
        3|END_IF;
        4|IF abort AND phase >= 1 AND phase <= 5 THEN
        4|  phase := 9;
        4|END_IF;
        1|CASE phase OF
        1|  0, 6: IF start_edge.Q THEN phase := 1; END_IF;
        1|  1:
        1|    IF t1.Q THEN
        1|      phase := 2;
        3|      c_acc := T#0s;
        3|      c_total := T#0s;
        1|    END_IF;
        1-2|  2: IF t2.Q THEN phase := 3; END_IF;
        3|  2: IF c_total >= T#5s THEN phase := 3; END_IF;
        1|  3: IF t3.Q THEN phase := 4; END_IF;
        1|  4: IF t4.Q THEN phase := 5; END_IF;
        1|  5: IF t5.Q THEN phase := 6; END_IF;
        4|  9: IF t9.Q THEN phase := 0; END_IF;
        1|END_CASE;
        2|pump := phase >= 1 AND phase <= 5;
        2|v_water := phase = 1 OR phase = 3 OR phase = 5;
        2|v_caustic := phase = 2;
        2|v_acid := phase = 4;
        2|done := phase = 6;
        3|heater := phase = 2 AND temp < 75;
        4|v_drain := phase = 9;
    """,
)

# ----- BM-28 旋轉分度台 -----
GUIDES["BM-28"] = Guide(
    steps=[
        Step(
            "轉到下一個工位就停",
            "開始轉的時候，定位開關還壓在目前的工位上。所以要先等它離開，再等它接通，分成兩個狀態。不然馬達還沒轉，就會被當成已經到了。",
            "宣告 `state : INT`。宣告一個 `R_TRIG` 抓 `start` 的上升緣，寫在 `CASE` 前面。`CASE state OF`：0：有上升緣就到 1。1：`index_sw` 是 FALSE 就到 2。2：`index_sw` 是 TRUE 就把 `station` 改成 `(station + 1) MOD 8`，到 3。`CASE` 後面寫 `motor := state = 1 OR state = 2;`。",
            part(seq(0, 3), only=["motor", "station"]),
        ),
        Step(
            "夾緊、加工、鬆開，再到下一個工位",
            "每個動作都要等感測器確認，不能只靠時間猜。鑽頭還要多看一次 `clamped`，工件沒夾好絕對不能鑽。",
            "宣告一個 `TON`，寫在 `CASE` 前面，`IN` 是 `state = 4`，`PT` 給 `T#1s`。3：把 `clamp` 設成 TRUE，`clamped` 是 TRUE 就到 4。4：時間到就到 5。5：把 `clamp` 設成 FALSE，`clamped` 是 FALSE 就回到 1。`CASE` 後面寫 `drill := state = 4 AND clamped;`。這一步裡，`clamp` 只在 3 和 5 改變。",
            part(seq(0, 13)),
        ),
        Step(
            "按停止，做完這一個工位才停",
            "加工到一半不能直接停。所以先把「有人按過停止」記下來，等鬆開之後再看。",
            "宣告 `stop_req : BOOL`，`stop` 是 TRUE 就把它設成 TRUE。5：`clamped` 是 FALSE 時，`stop_req` 成立就回到 0，不成立才回到 1。0：有上升緣、要到 1 的時候，把 `stop_req` 清掉。",
            part(seq(0, 23)),
        ),
        Step(
            "等太久就是故障",
            "開關壞掉或機構卡住時，感測器的訊號永遠不會來，程式會一直等下去。所以每一個「等」都要有時間限制。",
            "再宣告兩個 `TON` 和一個抓 `reset` 的 `R_TRIG`，都寫在 `CASE` 前面。一個 `TON` 的 `IN` 是 `state = 1 OR state = 2`，計 3 秒；另一個是 `state = 3 OR state = 5`，計 2 秒。接著也在 `CASE` 前面寫：任何一個時間到，就把 `fault` 設成 TRUE，`state` 改成 9。9：`reset` 有上升緣，才清掉 `fault` 和 `clamp`，回到 0。故障時不要動 `clamp`，工件才不會鬆脫。",
        ),
    ],
    variables="""
        1|  state : INT;
        1|  start_edge : R_TRIG;
        2|  drill_t : TON;
        3|  stop_req : BOOL;
        4|  reset_edge : R_TRIG;
        4|  move_t : TON;
        4|  clamp_t : TON;
    """,
    body="""
        1|start_edge(CLK := start);
        2|drill_t(IN := state = 4, PT := T#1s);
        4|reset_edge(CLK := reset);
        4|move_t(IN := state = 1 OR state = 2, PT := T#3s);
        4|clamp_t(IN := state = 3 OR state = 5, PT := T#2s);
        3|IF stop THEN
        3|  stop_req := TRUE;
        3|END_IF;
        4|IF move_t.Q OR clamp_t.Q THEN
        4|  fault := TRUE;
        4|  state := 9;
        4|END_IF;
        1|CASE state OF
        1|  0:
        1|    IF start_edge.Q THEN
        3|      stop_req := FALSE;
        1|      state := 1;
        1|    END_IF;
        1|  1: IF NOT index_sw THEN state := 2; END_IF;
        1|  2:
        1|    IF index_sw THEN
        1|      station := (station + 1) MOD 8;
        1|      state := 3;
        1|    END_IF;
        2|  3:
        2|    clamp := TRUE;
        2|    IF clamped THEN state := 4; END_IF;
        2|  4: IF drill_t.Q THEN state := 5; END_IF;
        2|  5:
        2|    clamp := FALSE;
        2|    IF NOT clamped THEN
        2-2|      state := 1;
        3|      IF stop_req THEN state := 0; ELSE state := 1; END_IF;
        2|    END_IF;
        4|  9:
        4|    IF reset_edge.Q THEN
        4|      fault := FALSE;
        4|      clamp := FALSE;
        4|      state := 0;
        4|    END_IF;
        1|END_CASE;
        1|motor := state = 1 OR state = 2;
        2|drill := state = 4 AND clamped;
    """,
)

# ----- BM-29 照明時段控制 -----
GUIDES["BM-29"] = Guide(
    steps=[
        Step(
            "夜間燈：跨過午夜的時段",
            "晚上 6 點到隔天早上 6 點，中間會跨過 0 點。沒有一個時刻同時「晚於 18 點」又「早於 6 點」，所以不能用 `AND`，要用 `OR`。",
            "`rtc_tod` 在 `TOD#18:00:00` 以後（含），或在 `TOD#06:00:00` 以前（不含），`light_night` 就亮。18 點整要亮，6 點整要熄。",
            part(
                0,
                1,
                st("17:59:59 還沒到，夜間燈不亮", {"rtc_tod": "TOD#17:59:59"}, {"light_night": F}),
                12,
                13,
                14,
                only=["light_night"],
            ),
        ),
        Step(
            "主照明：上班時間，而且天色暗",
            "天色要連續暗 60 秒才算暗，烏雲飄過去燈才不會亮。這個判定一整天都要做，不能等到上班才開始計時。",
            "宣告 `dark : BOOL` 和一個 `TON`，`IN` 接 `lux_low`，`PT` 給 `T#60s`，先讓 `dark` 等於它的 `Q`。`light_main` 的條件是：`workday` 成立，時間在 `TOD#07:30:00`（含）到 `TOD#18:00:00`（不含）之間，而且 `dark` 成立。",
            part(seq(0, 4), 11, 12, 15),
        ),
        Step(
            "天亮也要滿 60 秒才算亮",
            "現在光感開關一斷，燈就馬上熄。要讓「變暗」和「變亮」各等 60 秒，`dark` 就要自己記住狀態，用兩個計時器去改它。",
            "刪掉第 2 步讓 `dark` 等於 `Q` 的那一行。第一個 `TON` 的 `IN` 改成 `lux_low AND NOT dark`，時間到把 `dark` 設成 TRUE。再宣告一個 `TON`，`IN` 寫 `NOT lux_low AND dark`，也是 60 秒，時間到把 `dark` 設成 FALSE。",
            part(seq(0, 15)),
        ),
        Step(
            "手動延長 30 分鐘，再按重新算",
            "斷電延遲 `TOF` 在 `IN` 斷開之後才開始計時，`IN` 再接通一次就重新來過，剛好就是「再按一次，重新算 30 分鐘」。",
            "宣告一個 `R_TRIG` 抓 `manual` 的上升緣，再宣告一個 `TOF`。把 `R_TRIG` 的 `Q` 接到 `TOF` 的 `IN`，`PT` 給 `T#30m`。這樣一直按著不放也只算一次。`light_main` 加上「或 `TOF` 的 `Q` 成立」。手動不受上班時間限制。",
        ),
    ],
    variables="""
        2|  dark : BOOL;
        2|  dark_on_t : TON;
        3|  dark_off_t : TON;
        4|  man_edge : R_TRIG;
        4|  man_t : TOF;
    """,
    body="""
        2-2|dark_on_t(IN := lux_low, PT := T#60s);
        2-2|dark := dark_on_t.Q;
        3|dark_on_t(IN := lux_low AND NOT dark, PT := T#60s);
        3|dark_off_t(IN := NOT lux_low AND dark, PT := T#60s);
        3|IF dark_on_t.Q THEN dark := TRUE; END_IF;
        3|IF dark_off_t.Q THEN dark := FALSE; END_IF;
        4|man_edge(CLK := manual);
        4|man_t(IN := man_edge.Q, PT := T#30m);
        2|light_main := workday AND dark AND rtc_tod >= TOD#07:30:00 AND rtc_tod < TOD#18:00:00;
        4|light_main := light_main OR man_t.Q;
        1|light_night := rtc_tod >= TOD#18:00:00 OR rtc_tod < TOD#06:00:00;
    """,
)

# ----- BM-30 設備運轉時數累計 -----
GUIDES["BM-30"] = Guide(
    ld=LD_MATH,
    steps=[
        Step(
            "數啟動了幾次",
            "`running` 會一直是 TRUE，只有「由停變轉」的那一次掃描才算啟動。`starts` 已經宣告在 `VAR RETAIN`，斷電也不會忘記。",
            "宣告一個 `R_TRIG` 接 `running`。`Q` 接通時 `starts` 加 1。",
            part(seq(0, 12), only=["starts"]),
        ),
        Step(
            "累計秒數，零頭留到下次",
            "停機時 `TON` 會歸零，沒滿 1 秒的時間就不見了。所以每次掃描都把「這次多走了多少」先存進自己的變數，停機也不清掉。",
            "宣告 `frac`、`last_et`，都是 `TIME`，再加一個 `TON` 接 `running`，`PT` 先給 `T#1m`。運轉時 `frac` 加上 `ET - last_et`，再把 `last_et` 改成現在的 `ET`。停機時只把 `last_et` 歸零。`frac` 滿 `T#1s` 就減掉 `T#1s`，`total_s` 和 `svc_s` 各加 1。",
            part(seq(0, 12), only=["starts", "total_s", "svc_s"]),
        ),
        Step(
            "換算小時，提醒保養",
            "整數相除會捨去小數，剛好就是「滿幾小時」。保養間隔設成 0 代表不提醒，剩餘秒數也不能變成負的。",
            "`run_h := total_s / 3600;`。`svc_due` 是 `svc_interval > 0`，而且 `svc_s >= svc_interval`。`svc_left` 是間隔減掉 `svc_s`，用 `MAX` 擋在 0。`svc_ack` 的上升緣只把 `svc_s` 歸零，要寫在 `svc_due` 前面。",
            part(seq(0, 19), 21),
        ),
        Step(
            "連續轉很久，計時器也不能停住",
            "`TON` 的 `ET` 走到 `PT` 就停住，之後每次算出來都是多走了 0，時數就不再增加。把 `PT` 調大只是晚一點才發生。",
            "在第 2 步累加 `frac`、更新 `last_et` 的後面加：計時器的 `Q` 接通時，在同一次掃描裡重新起算。先用 `IN := FALSE` 呼叫一次計時器，再用 `IN := TRUE` 呼叫一次，最後把 `last_et` 歸零。",
        ),
    ],
    variables="""
        1|  run_edge : R_TRIG;
        2|  run_t : TON;
        2|  last_et : TIME;
        2|  frac : TIME;
        3|  ack_edge : R_TRIG;
    """,
    body="""
        1|run_edge(CLK := running);
        1|IF run_edge.Q THEN
        1|  starts := starts + 1;
        1|END_IF;
        2|run_t(IN := running, PT := T#1m);
        2|IF running THEN
        2|  frac := frac + (run_t.ET - last_et);
        2|  last_et := run_t.ET;
        4|  IF run_t.Q THEN
        4|    run_t(IN := FALSE, PT := T#1m);
        4|    run_t(IN := TRUE, PT := T#1m);
        4|    last_et := T#0s;
        4|  END_IF;
        2|ELSE
        2|  last_et := T#0s;
        2|END_IF;
        2|IF frac >= T#1s THEN
        2|  frac := frac - T#1s;
        2|  total_s := total_s + 1;
        2|  svc_s := svc_s + 1;
        2|END_IF;
        3|ack_edge(CLK := svc_ack);
        3|IF ack_edge.Q THEN
        3|  svc_s := 0;
        3|END_IF;
        3|run_h := total_s / 3600;
        3|svc_due := svc_interval > 0 AND svc_s >= svc_interval;
        3|svc_left := MAX(svc_interval - svc_s, 0);
    """,
)


def check_guide(ex: dict[str, Any], run: Callable[[str, dict[str, Any]], bool], diagnose: Callable[[str], list[str]]) -> list[str]:
    """用逐步長大的程式檢查一題的引導。run(程式, 情境) 回傳有沒有全部通過；回傳找到的問題，沒有就是空的。"""
    from plc_edu.ld_to_st import compile_ld_to_st

    g = GUIDES[ex["exercise_id"]]
    written = {"程式": lambda k: g.stage(ex["starter_st"], k) if k else ex["starter_st"]}
    if g.ladder:
        written["階梯圖"] = lambda k: compile_ld_to_st(g.ladder_ir(ex["exercise_id"], ex["variables"], k) if k else ex["starter_ld"])["displaySt"]
    checks = [ex["scenario"] if s["check_scenario"] == "full" else s["check_scenario"] for s in ex["guided_steps"]]
    problems: list[str] = []
    if checks[-1] != ex["scenario"]:
        problems.append("最後一步要檢查完整情境")
    for k, check in enumerate(checks, 1):
        if not run(ex["reference_st"], check):
            problems.append(f"參考解過不了第 {k} 步的檢查")
        problems += [f"{kind}還沒做第 {k} 步就通過第 {k} 步的檢查了" for kind, upto in written.items() if run(upto(k - 1), check)]
    for kind, upto in written.items():
        for k in range(1, len(checks) + 1):
            code = upto(k)
            problems += [f"只做到第 {k} 步的{kind}有診斷訊息：{m}" for m in diagnose(code)]
            problems += [f"{kind}照著做到第 {k} 步，過不了第 {j} 步的檢查" for j, check in enumerate(checks[:k], 1) if not run(code, check)]
    return problems
