"""Playwright E2E smoke test for built static PLC_Edu_Lab frontend with REAL Pyodide.

不帶參數會全部跑；也可以分成 workspace、machines、sandbox、drills、repairs、teacher、english 七段，同時在不同終端機執行。
"""

from __future__ import annotations

import functools
import http.server
import json
import pathlib
import re
import socketserver
import sys
import threading

from playwright.sync_api import sync_playwright

REPO_ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT / "tools"))

from exercises_guides import GUIDES  # noqa: E402

DIST_DIR = REPO_ROOT / "frontend" / "dist"
SHOTS = REPO_ROOT / "tests"


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format: str, *args) -> None:
        pass


def counts() -> tuple[int, int]:
    """題庫總題數，以及關掉「實戰挑戰」整區和 B-05 之後剩下的題數。"""
    catalog = json.loads((DIST_DIR / "exercises" / "catalog.json").read_text(encoding="utf-8"))
    return len(catalog), sum(1 for x in catalog if x["tier"] != "advanced") - 1


def shot(page, name: str) -> None:
    page.screenshot(path=str(SHOTS / f"_smoke_{name}.png"))


def go(page, url: str, route: str) -> None:
    page.goto(f"{url}#/{route}")


def ladder_tool(page, key: str) -> None:
    """按階梯圖上方的快捷元件，key 是 PaletteKeys.tsx 裡的名稱（NO、OR、TON…）。"""
    page.click(f".ld-tools [data-key='{key}']")


def pick_var(page, name: str) -> None:
    """剛加進來的元件會被選取，把它改成 name。"""
    page.locator(".ld-node.selected select.ld-name").select_option(name)


def check_step(page, index: int) -> None:
    """驗證目前步驟，並等第 index 步（從 1 起算）打勾。"""
    page.click(".ws-steps button:has-text('驗證此步驟')")
    page.wait_for_selector(f".st-step.done:nth-of-type({index})", timeout=10000)


def wait_st(page, text: str) -> None:
    page.wait_for_function(
        "t => document.querySelector('.cm-content')?.innerText.includes(t)", arg=text, timeout=10000
    )


def press_start(page) -> None:
    page.click(".cs-btn:has-text('start')", delay=250)


def assert_layout(page, label: str, safety: str = "非安全等級") -> None:
    """頂列、機台、分頁列與操作盒都要完整落在畫面內，而且不能左右捲動；手機上操作盒只占一排，程式要留得下來。"""
    m = page.evaluate("""() => {
      const box = (s) => {
        const r = document.querySelector(s)?.getBoundingClientRect();
        return r ? [r.left, r.top, r.right, r.bottom].map(Math.round) : null;
      };
      const small = [...document.querySelectorAll('.ws-top a, .ws-top button, .ws-tabs button, .cs-btn, .cs-sensors button, .ws-fold')]
        .map((e) => [e.textContent.trim() || e.getAttribute('aria-label'), e.getBoundingClientRect()])
        .filter(([, r]) => r.height < 43.5)
        .map(([n]) => n);
      return {
        w: innerWidth, h: innerHeight,
        overflow: document.documentElement.scrollWidth - innerWidth,
        boxes: { top: box('.ws-top'), stage: box('.ws-stage'), bar: box('.ws-bar'), dock: box('.ws-dock'), safety: box('.ws-safety'), more: box('.more-trigger') },
        small,
        room: [...document.querySelectorAll('.ld-scroll, .cm-scroller')].map((e) => Math.round(e.getBoundingClientRect().height)),
      };
    }""")
    assert m["overflow"] <= 0, f"{label}: page scrolls sideways {m}"
    for name, b in m["boxes"].items():
        assert b, f"{label}: {name} missing {m}"
        assert b[0] >= 0 and b[1] >= 0 and b[2] <= m["w"] and b[3] <= m["h"], f"{label}: {name} clipped {m}"
        assert b[3] > b[1], f"{label}: {name} has no height {m}"
    dock = m["boxes"]["dock"]
    assert safety in page.inner_text(".ws-safety"), f"{label}: safety notice missing"
    tall = dock[3] - dock[1]
    assert (50 <= tall <= 60) if m["w"] < 720 else tall > 90, f"{label}: control station is {tall}px high {m}"
    assert min(m["room"], default=999) >= 150, f"{label}: no room left to read the program {m}"
    assert not m["small"], f"{label}: touch targets under 44px {m['small']}"
    print(f"[{label}] {m['w']}x{m['h']} OK: {m['boxes']}")


def assert_window(page, label: str, selector: str) -> None:
    """對話框與助教面板不能超出畫面，裡面的東西不能被切掉，按鈕要夠大。"""
    m = page.evaluate("""(s) => {
      const el = document.querySelector(s);
      const r = el.getBoundingClientRect();
      const seen = [...el.querySelectorAll('*')].filter((e) => !e.closest('svg') && e.getBoundingClientRect().width > 1);
      const name = (e) => e.textContent.trim().slice(0, 20) || e.getAttribute('aria-label') || e.className;
      return {
        inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && r.height > 100,
        wide: seen.filter((e) => e.getBoundingClientRect().right > r.right + 1).map(name),
        small: seen.filter((e) => e.matches('button, input, summary') && !e.closest('.ld-editor') && e.getBoundingClientRect().height < 43.5).map(name),
      };
    }""", selector)
    assert m["inside"], f"{label}: window leaves the screen {m}"
    assert not m["wide"], f"{label}: content is cut off {m}"
    assert not m["small"], f"{label}: touch targets under 44px {m}"


def run_desktop(page, url: str) -> None:
    # 題庫首頁：每一題都在，沒有做過的題目；元件練習排在最前面
    total, _ = counts()
    assert total >= 64, total
    page.goto(url, wait_until="domcontentloaded")
    page.wait_for_selector(".hm-cell", timeout=15000)
    assert page.locator(".hm-cell").count() == total, page.locator(".hm-cell").count()
    assert "E-01" in page.locator(".hm-cell").first.inner_text(), page.locator(".hm-cell").first.inner_text()
    page.wait_for_selector("text=元件練習", timeout=5000)
    page.fill(".hm-search input", "B-01")
    page.wait_for_function("n => document.querySelectorAll('.hm-cell').length < n", arg=total)
    page.fill(".hm-search input", "")
    shot(page, "home_desktop")
    print(f"Home shows all {total} exercises and search filters them!")

    # 從首頁打開 B-01，等真正的 Pyodide 引擎
    page.click(".hm-cell:has-text('B-01')")
    page.click(".hm-detail button")
    page.wait_for_selector(".ws-top h1:has-text('B-01')", timeout=10000)
    page.wait_for_selector(".ws-engine-dot.ready", timeout=60000)
    page.wait_for_selector(".cs-btn:enabled:has-text('start')", timeout=15000)
    assert page.locator(".st-saved").count() == 0, "untouched exercise must not be saved as a draft"
    print("Pyodide engine READY!")

    # 按住 start 馬達轉，放開就停（起始範本沒有自保持）
    page.hover(".cs-btn:has-text('start')")
    page.mouse.down()
    page.wait_for_selector(".ws-status:has-text('馬達運轉中')", timeout=10000)
    page.wait_for_selector(".ld-out.on", timeout=5000)
    # 輸出燈號、驅動它的迴路外框、線圈名稱用同一個代表色
    page.wait_for_selector(".outs li.on[data-out='motor']", timeout=5000)
    page.wait_for_selector(".ld-rung.sig[data-drives='motor'] .ld-drives:has-text('motor')", timeout=5000)
    same = page.evaluate(
        """(() => {
          const sig = (sel) => getComputedStyle(document.querySelector(sel)).getPropertyValue('--sig').trim();
          return [sig(".outs li[data-out='motor']"), sig(".ld-rung.sig"), sig(".ld-node.coil.sig")];
        })()"""
    )
    assert same[0] and len(set(same)) == 1, f"the lamp, the rung frame and the coil must share one colour: {same}"
    page.mouse.up()
    page.wait_for_selector(".ws-status:has-text('馬達停止')", timeout=10000)
    page.wait_for_selector(".outs li.on", state="detached", timeout=5000)
    assert page.locator(".ld-rung.sig").count() == 0, "no rung may stay framed after the output turns off"
    assert page.locator(".outs li").count() == 2, "B-01 has two BOOL outputs (motor, fault_lamp), one lamp each"
    print("Holding start drives the 2.5D motor and lights the rung; releasing stops it!")
    print("The output lamp, the rung frame and the coil share the output's colour!")

    # 暫停後用單步掃描
    page.click(".wv-tools button:has-text('暫停')")
    page.click(".cs-btn:has-text('start')")
    page.click(".wv-tools button:has-text('單步')")
    page.wait_for_selector(".ws-status:has-text('已暫停：馬達運轉中')", timeout=10000)
    page.click(".cs-btn:has-text('start')")
    page.click(".wv-tools button:has-text('執行')")
    page.wait_for_selector(".ws-status:has-text('馬達停止')", timeout=10000)
    print("Pause + single scan works!")

    # 步驟 1 在起始範本要失敗，照步驟說明操作後要通過
    page.click(".ws-steps button:has-text('驗證此步驟')")
    page.wait_for_selector(".st-fail:has-text('motor')", timeout=10000)

    # 引導助教：說出卡在哪裡，提示一次給一個，帶學生去看那條迴路
    page.click(".ws-tutor")
    page.wait_for_selector(".tu h3:has-text('卡在第 1 步')", timeout=15000)
    assert page.locator(".tu-hints li.on").count() == 1, "the tutor must start with one hint"
    assert "start" in page.inner_text(".tu-hints li.on")
    page.click(".tu-foot button:has-text('想觀念')")
    page.click(".tu-foot button:has-text('怎麼改')")
    assert page.locator(".tu-hints li.on").count() == 3
    page.click(".tu button:has-text('帶我去看')")
    page.wait_for_selector(".ld-rung.highlighted", timeout=5000)
    shot(page, "b01_tutor")
    assert page.locator(".cs-btn:enabled:has-text('start')").count() == 1, "the machine must stay usable beside the tutor"
    print("The tutor names the stuck step and gives one hint at a time!")

    page.keyboard.press("Escape")
    page.wait_for_selector(".tu", state="hidden", timeout=5000)
    page.click(".ld-sym[aria-label^='start']")
    assert page.locator(".ld-sym[aria-label='start 常開接點']").count() == 1, "first click must only select"
    ladder_tool(page, "OR")
    page.locator(".ld-branch").nth(1).locator("select.ld-name").select_option("motor")
    wait_st(page, "motor := start OR motor;")
    check_step(page, 1)
    press_start(page)
    page.wait_for_selector(".ws-status:has-text('馬達運轉中')", timeout=10000)
    print("Guided step 1 fails on the starter and passes after adding the latch!")

    # 改過程式再回來，助教要重新檢查，並移到下一個卡住的步驟
    page.click(".ws-tutor")
    page.wait_for_selector(".tu h3:has-text('卡在第 2 步')", timeout=15000)
    assert page.locator(".tu-hints li.on").count() == 1, "a new problem starts again from the first hint"
    page.click(".tu .sh-close")

    # ST -> 階梯圖：載入參考解、完整測試通過
    page.click("button:has-text('載入參考解')")
    page.wait_for_selector(".ld-no:has-text('R04')", timeout=10000)
    page.click(".ws-test")
    page.wait_for_selector(".sh-head:has-text('測試通過')", timeout=15000)
    shot(page, "b01_passed")
    print("Reference ST converts to 4 rungs and passes the full scenario!")

    # 過關動畫借用同一台虛擬 PLC，離開後學生的程式要接著跑
    page.click(".sh-actions button:has-text('看過關動畫')")
    page.wait_for_selector(".show .show-title", timeout=10000)
    page.click(".show button:has-text('2 倍速')")
    # 動畫裡看得到自己的階梯圖，跟著機台一起亮
    page.wait_for_selector(".show.with-ld .show-ladder .ld-rung.sig[data-drives='motor']", timeout=20000)
    page.wait_for_selector(".show .outs li.on[data-out='motor']", timeout=5000)
    assert page.locator(".show-ladder .ld-rung").count() == 4, "the show must list the student's four rungs"
    assert page.locator(".show-ladder input, .show-ladder select, .show-ladder button:enabled").count() == 0, "the ladder in the show is read-only"
    assert not page.locator(".show-panes").is_visible(), "a wide screen shows the ladder and the timing chart side by side"
    page.wait_for_selector(".show-plate:has-text('18 / 18 通過')", timeout=40000)
    assert page.locator(".show-trace .st-row").count() == 6, "the timing chart must list every I/O point"
    assert page.locator(".show .ws-safety").is_visible(), "the safety notice must stay visible"
    shot(page, "b01_show")
    page.keyboard.press("Escape")
    page.wait_for_selector(".show", state="detached", timeout=5000)
    press_start(page)
    page.wait_for_selector(".ws-status:has-text('馬達運轉中')", timeout=10000)
    print("The show plays to the nameplate and hands the PLC back!")

    # 程式正確時，助教請學生去跑正式測試
    page.click(".ws-tutor")
    page.wait_for_selector(".tu-passed:has-text('都正確')", timeout=15000)
    page.click(".tu-foot button:has-text('執行測試')")
    page.wait_for_selector(".sh-head:has-text('測試通過')", timeout=15000)
    page.keyboard.press("Escape")
    print("The tutor agrees with the full test on the reference solution!")

    # 使用說明：六條迴路都能操作，Esc 關閉後焦點回到選單
    page.click(".more-trigger")
    page.click(".more-panel button:has-text('使用說明')")
    page.wait_for_selector(".dlg.hp", timeout=5000)
    page.click(".lp-tabs button:has-text('自保持')")
    page.click(".lp-dock .cs-btn:has-text('start')")
    page.wait_for_selector(".lp-lamp.on", timeout=5000)
    page.click(".lp-dock .cs-btn:has-text('stop')")
    page.wait_for_selector(".lp-lamp:not(.on)", timeout=5000)
    page.click(".lp-tabs button:has-text('延時')")
    page.wait_for_selector(".lp-rung .ld-box", timeout=5000)
    page.keyboard.press("Escape")
    page.wait_for_selector(".dlg.hp", state="detached", timeout=5000)
    page.click(".more-trigger")
    page.click(".more-panel button:has-text('改用深色畫面')")
    assert page.evaluate("document.documentElement.dataset.theme") == "dark"
    page.click(".more-trigger")
    page.click(".more-panel button:has-text('改用淺色畫面')")
    print("Help + Esc + theme toggle verified!")

    # G0-01 兩個步驟
    page.set_viewport_size({"width": 1280, "height": 800})
    page.click(".ws-back")
    page.wait_for_selector(".hm-cell.passed:has-text('B-01')", timeout=5000)
    go(page, url, "x/G0-01")
    page.wait_for_selector(".ws-top h1:has-text('G0-01')", timeout=10000)
    wait_st(page, "sw1")
    ladder_tool(page, "NO")
    wait_st(page, "sw1 AND sw2")
    check_step(page, 1)
    page.click(".ld-no")
    ladder_tool(page, "ORALL")
    wait_st(page, "(sw1 AND sw2) OR override")
    check_step(page, 2)
    shot(page, "g001")
    print("G0-01 steps 1 and 2 PASSED at 1280x800!")

    # 沙盒還原成一樣的範本後，虛擬 PLC 仍要重新跑起來
    go(page, url, "sandbox")
    page.wait_for_selector(".ws-top h1:has-text('自由沙盒')", timeout=10000)
    page.wait_for_selector(".cs-btn:enabled:has-text('start')", timeout=10000)
    page.click("button:has-text('還原預設範本')")
    page.click("button:has-text('確認還原')")
    page.wait_for_selector(".toast-float:has-text('還原為預設範本')", timeout=5000)
    page.wait_for_selector(".cs-btn:enabled:has-text('start')", timeout=10000)
    print("Sandbox reset restarts the PLC!")

    # 中寬度：機台與按鈕仍在編輯器旁邊
    page.set_viewport_size({"width": 1024, "height": 768})
    go(page, url, "x/B-01")
    page.wait_for_selector(".ws-top h1:has-text('B-01')", timeout=10000)
    page.wait_for_selector(".cs-btn:enabled:has-text('start')", timeout=10000)
    assert_layout(page, "1024x768")


# 每題：[題號, 參考解裡才有的字, 操作, 接著要依序看到的狀態]
RIG_RUNS = [
    ("G0-05", "t_delay", ["sw_start"], ["計時中", "風扇運轉中"]),
    ("B-03", "reset_edge", ["reset", "start"], ["主軸運轉中"]),
    ("B-04", "t_star", ["start"], ["星形降壓啟動中", "三角形全壓運轉中"]),
    ("L-02", "ebuy", ["coin_50", "buy_btn"], ["出貨中"]),
    ("L-06", "t_water", [], ["出水中"]),
    ("BM-11", "mix_timer", ["start"], ["加 A 料", "加 B 料"]),
    ("BM-16", "step_t", ["start"], ["B 缸下壓", "兩缸在原點"]),
    ("BM-18", "hold_t", [], ["有人通過"]),
    ("BM-20", "push_t", [], ["推桿推出中", "裝箱中"]),
    ("L-09", "lamp3 :=", ["p2", "p1"], ["2 號搶到了"]),
    ("L-10", "motor_down :=", ["up_pb"], ["上升中", "門全開，停在上限"]),
    ("L-11", "t_off3", ["start"], ["3 號先轉", "2 號也轉了", "三段都在運轉"]),
    ("L-12", "blink_t", ["ped_btn"], ["車道黃燈", "行人綠燈，可以通行"]),
    ("L-13", "t_spin", ["start"], ["進水中", "洗滌：正轉"]),
    ("L-14", "AND NOT done", ["run"], ["1 號燈亮", "3 號燈亮", "第 2 輪"]),
    ("L-15", "t_open", ["k2", "k4", "k1"], ["密碼正確，開鎖", "鎖著，等待輸入密碼"]),
    ("BM-29", "dark_on_t", [], ["主照明亮"]),
]


# E-12 的操作盒只有一個數值欄位，沒有按鈕
DOCK_READY = ".ws-dock button:enabled, .ws-dock input:enabled"


def wait_status(page, text: str, ms: int = 10000) -> None:
    page.wait_for_selector(f".ws-status:has-text('{text}')", timeout=ms)


def press_control(page, name: str) -> None:
    page.click(f".cs-btn:has(strong:text-is('{name}'))", delay=250)


def open_with_reference(page, url: str, eid: str, done: str) -> None:
    go(page, url, f"x/{eid}")
    page.wait_for_selector(f".ws-top h1:has-text('{eid}')", timeout=10000)
    page.wait_for_selector(DOCK_READY, timeout=60000)
    page.click("button:has-text('載入參考解')")
    wait_st(page, done)
    page.wait_for_selector(DOCK_READY, timeout=10000)


SANDBOX_ST = """PROGRAM SandboxMain
VAR_INPUT
  Go : BOOL; (* 啟動選擇開關 *)
END_VAR
VAR_OUTPUT
  Q1 : BOOL; (* 抽水泵浦 *)
  Total : INT;
END_VAR
Q1 := Go;
IF Go THEN
  Total := 7;
END_IF;
END_PROGRAM
"""

STAGE_PIXELS = "document.querySelector('.ws-stage canvas').toDataURL()"


def run_sandbox(page, url: str) -> None:
    """自由沙盒用實習台：照點位表擺設備、跟著程式動；加點位、改寫 ST 與手機寬度都正常。"""
    tab = lambda name: page.click(f".ws-tabs button:has-text('{name}')")

    page.set_viewport_size({"width": 1440, "height": 900})
    go(page, url, "sandbox")
    page.wait_for_selector(".ws-top h1:has-text('自由沙盒')", timeout=10000)
    page.wait_for_selector(".cs-btn:enabled:has-text('start')", timeout=60000)
    page.wait_for_selector(".ws-stage canvas[aria-label*='實習台']", timeout=5000)
    assert page.locator(".ws-twin, .lt-scene-wrap").count() == 0, "the old flat scene is still rendered"
    wait_status(page, "輸出都是 FALSE")
    colors = page.evaluate("""() => {
      const c = document.querySelector('.ws-stage canvas');
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      const seen = new Set();
      for (let i = 0; i < d.length; i += 4 * 97) seen.add(`${d[i]},${d[i + 1]},${d[i + 2]}`);
      return seen.size;
    }""")
    assert colors > 20, f"the bench is not drawn: only {colors} colours on the canvas"
    assert_layout(page, "1440x900-sandbox")

    # 預設程式：start 自保持馬達，2 秒後燈亮
    press_control(page, "start")
    wait_status(page, "motor 運轉，t1 計時中")
    wait_status(page, "motor 運轉，run_lamp 亮")
    shot(page, "sandbox_running")
    press_control(page, "stop")
    wait_status(page, "輸出都是 FALSE")

    # 新增輸出點位：畫面靜止時多出一台設備；輸入點位則多一顆按鈕
    page.wait_for_timeout(1200)
    still = page.evaluate(STAGE_PIXELS)
    page.wait_for_timeout(400)
    assert page.evaluate(STAGE_PIXELS) == still, "the bench keeps repainting while every output is FALSE"
    form = ".st-addvar"
    page.fill(f"{form} input >> nth=0", "pump1")
    page.select_option(f"{form} select >> nth=1", "VAR_OUTPUT")
    page.fill(f"{form} input >> nth=1", "抽水泵浦")
    page.click(f"{form} button:has-text('加入點位')")
    page.wait_for_selector(".st-vars tr:has-text('pump1'):has-text('抽水泵浦')", timeout=5000)
    page.wait_for_function(f"before => {STAGE_PIXELS} !== before", arg=still, timeout=10000)
    wait_status(page, "輸出都是 FALSE")
    page.fill(f"{form} input >> nth=0", "door_sw")
    page.select_option(f"{form} select >> nth=1", "VAR_INPUT")
    page.fill(f"{form} input >> nth=1", "門極限開關")
    page.click(f"{form} button:has-text('加入點位')")
    page.wait_for_selector(".cs-btn.knob:enabled:has(strong:text-is('door_sw'))", timeout=10000)
    assert_layout(page, "1440x900-sandbox-added")

    # 手機與平板寬度
    for w, h in ((360, 640), (390, 844), (820, 1180), (1024, 768)):
        page.set_viewport_size({"width": w, "height": h})
        page.wait_for_selector(".cs-btn:enabled:has-text('start')", timeout=10000)
        wait_status(page, "輸出都是 FALSE")
        assert_layout(page, f"{w}x{h}-sandbox")
    page.set_viewport_size({"width": 360, "height": 640})
    press_control(page, "start")
    wait_status(page, "motor 運轉")
    assert_layout(page, "360x640-sandbox-running")
    shot(page, "sandbox_360")
    tab("點位")
    page.wait_for_selector(".st-addvar", timeout=5000)
    page.locator(".st-addvar button").scroll_into_view_if_needed()
    assert page.evaluate("document.documentElement.scrollWidth - innerWidth") <= 0, "sandbox steps scroll sideways at 360"

    # 改用 ST：名稱保留學生寫的大小寫，宣告後面的註解決定按鈕與設備
    page.set_viewport_size({"width": 1440, "height": 900})
    page.click("button:has-text('改用 ST 編輯')")
    page.click(".ws-pane.st .cm-content")
    page.keyboard.press("Control+a")
    page.keyboard.insert_text(SANDBOX_ST)
    page.wait_for_selector(".cs-btn.knob:enabled:has(strong:text-is('go'))", timeout=10000)
    assert "啟動選擇開關" in page.inner_text(".cs-btn.knob"), "the declaration comment did not reach the control station"
    assert page.locator(".cs-btn").count() == 1, "inputs of the previous program are still on the control station"
    wait_status(page, "輸出都是 FALSE")
    press_control(page, "go")
    wait_status(page, "Q1 運轉")
    shot(page, "sandbox_st")
    press_control(page, "go")
    wait_status(page, "輸出都是 FALSE")
    page.wait_for_selector(".wv-row.num:has(span:text-is('total')) b:text-is('7')", timeout=5000)

    # 還原之後回到預設的實習台
    page.click("button:has-text('還原預設範本')")
    page.click("button:has-text('確認還原')")
    page.wait_for_selector(".cs-btn:enabled:has-text('start')", timeout=10000)
    wait_status(page, "輸出都是 FALSE")
    assert page.locator(".cs-btn").count() == 2, "reset did not bring back the default inputs"
    print("Sandbox bench verified: default program, added points, ST comments, 360–1440 widths!")


def run_machines(page, url: str) -> None:
    """每一題都有自己的 2.5D 機台：連續切換不會出錯，抽十題用參考解實際操作。"""
    catalog = json.loads((DIST_DIR / "exercises" / "catalog.json").read_text(encoding="utf-8"))
    for item in catalog:
        eid = item["exercise_id"]
        go(page, url, f"x/{eid}")
        page.wait_for_selector(f".ws-top h1:has-text('{eid}')", timeout=10000)
        page.wait_for_selector(".ws-stage canvas", timeout=10000)
        page.wait_for_selector(".ws-status:not(:empty)", timeout=10000)
    print(f"All {len(catalog)} exercises open with their own 2.5D machine!")

    # 雙手啟動要兩顆同時按著：打開「按鈕按下後不彈回」再各點一下。
    # 兩次點擊相隔多久要看電腦忙不忙，所以先暫停、兩顆都按好再繼續，同一次掃描一起成立。
    # 參考解要先真的載入、掃描過（兩手都放開的那幾次掃描會把「可以啟動」設起來），才開始按。
    open_with_reference(page, url, "L-16", "t_sync")
    page.wait_for_function(
        "() => document.querySelector('.wv-rows')?.innerText.includes('t_sync')"
        " && parseInt((document.querySelector('.wv-head h2 span')?.innerText.match(/\\d+/) || ['0'])[0]) >= 2",
        timeout=10000,
    )
    page.check(".wv-latch input")
    page.click(".wv-head button:has-text('暫停')")
    for name in ("pb_left", "pb_right"):
        page.click(f".cs-btn:has(strong:text-is('{name}'))")
    page.click(".wv-head button:has-text('執行')")
    wait_status(page, "滑塊下壓中")
    wait_status(page, "沖壓完成")
    assert page.inner_text(".cs-sensors").count("bottom_ls") == 1, "bottom_ls belongs to the machine's sensor row"
    for name in ("pb_left", "pb_right"):
        page.click(f".cs-btn:has(strong:text-is('{name}'))")
    wait_status(page, "等待雙手啟動")
    page.uncheck(".wv-latch input")
    print("The two-hand press runs one stroke with both buttons held!")

    for eid, done, pressed, texts in RIG_RUNS:
        open_with_reference(page, url, eid, done)
        for name in pressed:
            press_control(page, name)
        for text in texts:
            wait_status(page, text, 20000)
    clock = page.inner_text(".cs-sensors li:has-text('rtc_tod') b")
    assert clock.count(":") == 2, f"BM-29 clock should read as hh:mm:ss, got {clock}"
    page.click(".cs-sensors button:has-text('改成手動')")
    page.fill(".cs-num input", "20:15")
    wait_status(page, "夜間，安全燈亮")
    shot(page, "bm29")
    print(f"{len(RIG_RUNS)} machines follow the reference programs!")


def run_missing_point(page, url: str) -> None:
    """程式少了題目的點位（例如改名前存的 L-13 草稿還叫 step）：測試結果、步驟驗證與助教都要說是哪一個點位。"""
    page.set_viewport_size({"width": 1440, "height": 900})
    open_with_reference(page, url, "L-13", "step_no")
    reference = json.loads((DIST_DIR / "exercises" / "l_13.json").read_text(encoding="utf-8"))["reference_st"]
    page.click(".ws-pane.st .cm-content")
    page.keyboard.press("Control+a")
    page.keyboard.insert_text(reference.replace("step_no", "step"))
    wait_st(page, "step : INT")
    page.wait_for_selector(".ws-diag.warn", timeout=10000)
    page.click(".ws-test")
    page.wait_for_selector(".sh-head:has-text('還不能測試')", timeout=15000)
    why = page.inner_text(".ws-sheet > p")
    assert "沒有點位 step_no" in why and "把程式裡的 step 都改成 step_no" in why, f"the missing point must be named: {why}"
    assert "unknown variable" not in why and "程式還不能執行" not in why, f"the engine's raw text reached the student: {why}"
    shot(page, "missing_point")
    page.click(".ws-sheet .sh-close")
    page.click(".ws-steps button:has-text('驗證此步驟')")
    page.wait_for_selector(".st-fail:has-text('沒有點位')", timeout=10000)
    page.click(".ws-tutor")
    page.wait_for_selector(".tu h3:has-text('還不能測試')", timeout=15000)
    assert "沒有點位 step_no" in page.inner_text(".tu-report"), "the coach must give the reason the test stopped, not the keyword reminder"
    page.click(".tu .sh-close")
    # 照說明改名之後就能測試，而且過關
    page.click(".ws-pane.st .cm-content")
    page.keyboard.press("Control+a")
    page.keyboard.insert_text(reference)
    wait_st(page, "step_no : INT")
    page.wait_for_selector(".ws-diag", state="detached", timeout=10000)
    page.click(".ws-test")
    page.wait_for_selector(".sh-head:has-text('測試通過')", timeout=15000)
    page.click(".ws-sheet .sh-close")
    print("A program that lacks an exercise point is told which one, and passes once it is renamed!")


def run_rigs(page, url: str) -> None:
    """閉迴路機台的自動／手動感測器、計時顯示與測試按鈕。"""
    status = lambda text, ms=10000: wait_status(page, text, ms)
    control = lambda name: press_control(page, name)

    page.set_viewport_size({"width": 1440, "height": 900})
    open_with_reference(page, url, "BM-06", "push_pulse")
    control("run")
    status("推桿動作中")
    assert page.locator(".cs-btn:has-text('pe_entry')").count() == 0, "machine-driven sensors must not be clickable"
    shot(page, "bm06")

    open_with_reference(page, url, "BM-13", "door_t")
    control("call3")
    status("上行中")
    status("3 樓開門中", 15000)
    shot(page, "bm13")

    open_with_reference(page, url, "BM-05", "sensor_fault")
    control("auto_on")
    status("泵浦抽水中")
    page.click(".cs-sensors button:has-text('改成手動')")
    page.fill(".cs-num input", "1200")
    status("液位計故障，泵浦停止")
    page.click(".cs-sensors button:has-text('交還機台')")
    page.wait_for_selector(".ws-status:not(:has-text('故障'))", timeout=5000)
    shot(page, "bm05")

    open_with_reference(page, url, "L-04", "delay_gate")
    status("警示中，準備放柵欄", 15000)
    status("柵欄放下，等列車通過")
    page.wait_for_selector(".wv-fb.on:has-text('已計時 2000 ms')", timeout=3000)
    shot(page, "l04")
    page.click(".ws-test")
    page.wait_for_selector(".sh-head:has-text('測試通過')", timeout=15000)
    page.keyboard.press("Escape")

    page.set_viewport_size({"width": 360, "height": 640})
    go(page, url, "x/BM-13")
    page.wait_for_selector(".cs-sensors button:enabled", timeout=15000)
    assert_layout(page, "360x640-elevator")
    page.click(".cs-sensors button:has-text('改成手動')")
    page.wait_for_selector(".cs-btn:has-text('at1')", timeout=5000)
    assert_layout(page, "360x640-elevator-manual")
    page.set_viewport_size({"width": 1024, "height": 768})
    print("BM-06, BM-13, BM-05 and L-04 machines run in closed loop with the student's program!")


def open_exercise(page, url: str, eid: str) -> None:
    go(page, url, f"x/{eid}")
    page.wait_for_selector(f".ws-top h1:has-text('{eid}')", timeout=10000)
    page.wait_for_selector(DOCK_READY, timeout=60000)


def hold_control(page, name: str) -> None:
    page.hover(f".cs-btn:has(strong:text-is('{name}'))")
    page.mouse.down()


CONTACT = ".ld-node:not(.coil) .ld-sym"
COIL = ".ld-node.coil .ld-sym"


def run_drills(page, url: str) -> None:
    """元件練習：只照步驟說明在階梯圖上點，每一題都要過關，實習台也要說對現在的狀況。"""
    status = lambda text, ms=10000: wait_status(page, text, ms)
    pin = lambda inst, name: f"input[aria-label='{inst} 的 {name}']"
    page.set_viewport_size({"width": 1440, "height": 900})

    # E-01 從空白開始畫第一條階梯
    open_exercise(page, url, "E-01")
    assert page.locator(".ld-node").count() == 0, "E-01 starts with an empty ladder"
    page.wait_for_selector(".ws-stage canvas[aria-label*='實習台']", timeout=5000)
    ladder_tool(page, "RUNG")
    wait_st(page, "lamp := pb")
    check_step(page, 1)
    hold_control(page, "pb")
    status("按著 pb，接點接通，燈亮")
    page.mouse.up()
    status("沒有按 pb")
    shot(page, "e01")

    # E-02 常開改常閉；門一開始是關著的
    open_exercise(page, url, "E-02")
    status("門關著，燈卻亮著")
    page.click(CONTACT)
    ladder_tool(page, "SWAP")
    wait_st(page, "NOT door_closed")
    check_step(page, 1)
    status("門關著，常閉接點斷開，燈熄")

    # E-03、E-04 串聯與並聯
    open_exercise(page, url, "E-03")
    ladder_tool(page, "NO")
    wait_st(page, "run_sw AND guard_ok")
    check_step(page, 1)
    open_exercise(page, url, "E-04")
    ladder_tool(page, "ORALL")
    wait_st(page, "pb_front OR pb_back")
    check_step(page, 1)

    # E-05 SET 與 RESET 線圈
    open_exercise(page, url, "E-05")
    page.click(COIL)  # 第一下只是選取
    page.click(COIL)
    check_step(page, 1)
    ladder_tool(page, "RUNG")
    page.locator(".ld-node:not(.coil) select.ld-name").last.select_option("ack")
    page.locator(".ld-node.coil select.ld-name").last.select_option("alarm_lamp")
    for _ in range(3):  # 選取，接著 SET、RESET
        page.locator(COIL).last.click()
    check_step(page, 2)
    press_control(page, "sensor")  # 感測器是扳過去就停住的開關
    status("感測器觸發，警報燈亮")
    press_control(page, "sensor")
    status("感測器恢復了，警報燈還記著")
    press_control(page, "ack")
    status("沒有警報")

    # E-06 正緣接點：改之前數字會一直加
    open_exercise(page, url, "E-06")
    hold_control(page, "pb")
    status("按著不放，數字卻一直加")
    page.mouse.up()
    for _ in range(3):  # 第一下只是選取，接著常閉、正緣
        page.click(CONTACT)
    wait_st(page, "R_TRIG")
    check_step(page, 1)

    # E-07 到 E-09 三種計時器：改時間、點方塊上的名稱換種類
    open_exercise(page, url, "E-07")
    page.fill(pin("t1", "PT"), "T#3s")
    check_step(page, 1)
    open_exercise(page, url, "E-08")
    page.click(".ld-fb-type:has-text('TON')")
    page.wait_for_selector(".ld-fb-type:has-text('TOF')", timeout=5000)
    wait_st(page, "t1 : TOF")
    check_step(page, 1)
    press_control(page, "sw")
    press_control(page, "sw")
    status("開關關了，風扇多轉 3 秒")
    status("風扇停止")
    shot(page, "e08")
    open_exercise(page, url, "E-09")
    page.click(".ld-fb-type")
    page.click(".ld-fb-type")
    wait_st(page, "t1 : TP")
    check_step(page, 1)
    press_control(page, "pb")
    status("噴霧中，固定 2 秒")

    # E-10、E-11 計數器：填設定值與歸零、載入的訊號
    open_exercise(page, url, "E-10")
    page.fill(pin("c1", "PV"), "5")
    check_step(page, 1)
    page.select_option("select[aria-label='c1 的 R']", "rst")
    check_step(page, 2)
    open_exercise(page, url, "E-11")
    page.fill(pin("c1", "PV"), "5")
    page.select_option("select[aria-label='c1 的 LD']", "refill")
    check_step(page, 1)
    press_control(page, "refill")
    status("還剩 5 個")
    # 補料鍵還按著的時候載入優先，等它彈回再拿
    page.wait_for_selector(".cs-btn:not(.on):has(strong:text-is('refill'))", timeout=5000)
    press_control(page, "take")
    press_control(page, "take")
    status("還剩 4 個")

    # E-12 比較接點：改數字；比較方式也能切換
    open_exercise(page, url, "E-12")
    page.fill(".ld-cmp input", "30")
    wait_st(page, "temp > 30")
    check_step(page, 1)
    page.fill(".cs-num input", "31")
    status("31 度，超過 30，風扇運轉")
    page.click(".ld-cmp button")
    wait_st(page, "temp >= 30")
    page.fill(".cs-num input", "30")
    status("剛好 30 度不算超過，風扇卻轉了")
    shot(page, "e12")

    # 整題測試與過關：E-08 用換過種類的計時器
    open_exercise(page, url, "E-08")
    page.wait_for_selector(".ld-fb-type:has-text('TOF')", timeout=5000)
    page.click(".ws-test")
    page.wait_for_selector(".sh-head:has-text('測試通過')", timeout=15000)
    page.keyboard.press("Escape")

    # 手機寬度：新的按鈕按得到，畫面不會左右捲動
    page.set_viewport_size({"width": 360, "height": 640})
    for eid in ("E-08", "E-12", "L-13"):
        open_exercise(page, url, eid)
        assert_layout(page, f"360x640-{eid}")
    shot(page, "360_l13")
    page.set_viewport_size({"width": 1440, "height": 900})
    print("12 element drills pass by following their steps in the ladder editor!")


def write_st(page, code: str, done: str) -> None:
    """切到 ST，整份換成 code。"""
    page.click(".ws-pane.st .cm-content")
    page.keyboard.press("Control+a")
    page.keyboard.insert_text(code)
    wait_st(page, done)
    page.wait_for_selector(DOCK_READY, timeout=10000)


GUIDE_TEXT = """() => {
  const box = document.querySelector('.ws-steps');
  const edge = box.getBoundingClientRect().right;
  const wide = [...box.querySelectorAll('.st-step p, .st-step .inline-code, .st-step button')]
    .filter((e) => [...e.getClientRects()].some((r) => r.right > edge + 1));
  return { side: box.scrollWidth - box.clientWidth, page: document.documentElement.scrollWidth - innerWidth, wide: wide.map((e) => e.textContent.slice(0, 40)) };
}"""


def assert_guide_text(page, url: str, tab: str, also=None) -> None:
    """步驟說明比較長，還有整句的程式碼：每一題的每一步在手機上都要完整，不能左右捲。階梯圖和 ST 兩種說明都看。"""
    page.set_viewport_size({"width": 360, "height": 640})
    for eid, guide in GUIDES.items():
        open_exercise(page, url, eid)
        for lang in ("LD", "ST") if guide.ladder else ("ST",):
            if guide.ladder and lang == "ST":
                page.click(".ws-tabs button:text-is('ST')")
                page.click(".ws-pane.st .ws-strip button")
                page.wait_for_selector(".st-tools", timeout=5000)
            page.click(f".ws-tabs button:has-text('{tab}')")
            page.wait_for_selector(".st-step", timeout=5000)
            assert page.locator(".st-step").count() == len(guide.steps), f"{eid}: every step must be listed"
            for i in range(len(guide.steps)):
                title = page.locator(".st-step .st-title").nth(i)
                if title.get_attribute("aria-expanded") != "true":
                    title.click()
                how = f".st-step:nth-of-type({i + 1}) .st-how"
                page.wait_for_selector(how, timeout=5000)
                assert (page.locator(f"{how} .pk-chip").count() > 0) == (lang == "LD"), f"{eid} step {i + 1}: the {lang} instructions must be shown"
                seen = page.evaluate(GUIDE_TEXT)
                assert seen["side"] <= 0 and seen["page"] <= 0 and not seen["wide"], f"{eid} {lang} step {i + 1} is cut off at 360: {seen}"
                if also:
                    also(page, f"{eid} {lang} step {i + 1}")
    page.set_viewport_size({"width": 1440, "height": 900})


def run_guides(page, url: str) -> None:
    """benchmark 題目的分步導引：還沒寫這一步時會說卡在哪裡，寫了就過；最後一步過了，完整測試也過。"""
    page.set_viewport_size({"width": 1440, "height": 900})
    for eid in ("B-05", "BM-20", "BM-06", "BM-15", "BM-16", "BM-23", "BM-30"):  # 計數、脈波、陣列、實數、步進逾時、閃爍、斷電保持
        starter = json.loads((DIST_DIR / "exercises" / f"{eid.lower().replace('-', '_')}.json").read_text(encoding="utf-8"))["starter_st"]
        open_exercise(page, url, eid)
        last = len(GUIDES[eid].steps)
        for k in range(1, last + 1):
            page.click(".st-step.now button:has-text('驗證此步驟')")
            page.wait_for_selector(".st-step.now .st-fail:has-text('第一個卡住的情境是')", timeout=15000)
            if k == last:
                shot(page, f"guide_{eid.lower().replace('-', '')}")
            write_st(page, GUIDES[eid].stage(starter, k), "END_PROGRAM")
            check_step(page, k)
        page.click(".st-finish button:has-text('執行完整測試')")
        page.wait_for_selector(".sh-head:has-text('測試通過')", timeout=15000)
        page.click(".ws-sheet .sh-close")
    # 改完程式馬上按驗證：自動產生的階梯圖晚一點才更新，失敗的原因不能跟著消失
    page.click(".ws-pane.st .cm-content")
    page.keyboard.press("Control+a")
    page.keyboard.insert_text(GUIDES["BM-30"].stage(starter, 3))
    page.click(".st-step:last-child .st-title")
    page.click(".ws-steps button:has-text('驗證')")
    page.wait_for_selector(".st-step.now .st-fail", timeout=15000)
    page.wait_for_timeout(1200)
    assert "連續運轉 70 秒" in page.inner_text(".st-step.now .st-fail"), "the reason must stay on screen until the program changes"
    page.click(".ws-pane.st .cm-content")
    page.keyboard.press("Control+End")
    page.keyboard.type(" ")
    page.wait_for_selector(".st-fail", state="detached", timeout=5000)
    assert_guide_text(page, url, "步驟")
    shot(page, "guide_end")
    print(f"Guided steps of {len(GUIDES)} benchmark exercises unlock one by one and fit a phone!")


def assert_palette(page, bar: str, label: str) -> None:
    """手機上快捷元件排成一列：每顆都夠大、都有名稱，滑到底看得到最後一顆，整頁不能跟著左右捲。"""
    m = page.evaluate("""(bar) => {
      const box = document.querySelector(bar);
      const keys = [...box.querySelectorAll('.pk')];
      box.scrollLeft = box.scrollWidth;
      const edge = box.getBoundingClientRect().right;
      const last = keys[keys.length - 1].getBoundingClientRect();
      box.scrollLeft = 0;
      return {
        small: keys.map((k) => k.getBoundingClientRect()).filter((r) => r.width < 43.5 || r.height < 43.5).length,
        rows: new Set(keys.map((k) => Math.round(k.getBoundingClientRect().top))).size,
        nameless: keys.filter((k) => !(k.getAttribute('aria-label') || k.title || k.textContent.trim())).length,
        last: Math.round(edge - last.right),
        page: document.documentElement.scrollWidth - innerWidth,
      };
    }""", bar)
    assert m["small"] == 0 and m["nameless"] == 0 and m["rows"] == 1 and m["last"] >= 0 and m["page"] <= 0, f"{label}: {m}"


def run_palette(page, url: str) -> None:
    """快捷元件：照步驟說明一個按鈕一個按鈕地按，每一步都要過；再檢查計時器、比較、刪除和 ST 快捷列。"""
    key = lambda k: ladder_tool(page, k)
    blank = lambda n: page.click(f".ld-rung:nth-of-type({n}) .ld-no")
    contact = lambda n, name: page.click(f".ld-rung:nth-of-type({n}) .ld-node:not(.coil):has(option:checked[value='{name}']) .ld-sym")
    names = lambda n: page.locator(f".ld-rung:nth-of-type({n}) select.ld-name")
    coil = lambda n: page.locator(f".ld-rung:nth-of-type({n}) {COIL}")

    def add(k: str, name: str) -> None:
        key(k)
        pick_var(page, name)

    def coil_until(n: int, times: int) -> None:
        for _ in range(times):
            coil(n).click()

    def rename(n: int, *new: str) -> None:
        for i, name in enumerate(new):
            names(n).nth(i).select_option(name)

    page.set_viewport_size({"width": 1440, "height": 900})

    open_exercise(page, url, "B-01")
    assert page.locator(".ld-tools [data-key='OR']").is_disabled(), "OR needs a selected contact"
    assert page.locator(".ld-tools [data-key='DEL']").is_disabled(), "nothing is selected yet"
    assert page.locator(".ld-tools [data-key='EQ']").count() == 0, "B-01 has no numbers to compare"
    assert page.locator(".st-how .pk-chip").count() == 1, "the step shows the button as a picture"
    contact(1, "start")
    add("OR", "motor")
    check_step(page, 1)
    blank(1)
    add("NC", "stop")
    check_step(page, 2)
    key("RUNG")
    rename(2, "overload", "fault_lamp")
    coil_until(2, 2)
    key("RUNG")
    rename(3, "reset", "fault_lamp")
    add("NC", "overload")
    coil_until(3, 3)
    check_step(page, 3)
    blank(1)
    add("NC", "fault_lamp")
    key("DOWN")
    key("DOWN")
    check_step(page, 4)
    page.click(".ws-test")
    page.wait_for_selector(".sh-head:has-text('測試通過')", timeout=15000)
    page.keyboard.press("Escape")
    shot(page, "palette_b01")

    open_exercise(page, url, "B-06")
    check_step(page, 1)
    blank(1)
    add("ORALL", "sw_down")
    key("SWAP")
    add("NO", "sw_up")
    check_step(page, 2)

    open_exercise(page, url, "B-07")
    blank(2)
    add("ORALL", "lamp")
    add("NC", "pulse")
    check_step(page, 1)

    open_exercise(page, url, "G0-02")
    contact(1, "run_req")
    add("NC", "stop_btn")
    check_step(page, 1)
    add("NC", "fault")
    check_step(page, 2)

    open_exercise(page, url, "G0-03")
    blank(2)
    key("DEL")
    contact(1, "btn_a")
    add("OR", "btn_b")
    check_step(page, 1)

    open_exercise(page, url, "G0-04")
    contact(2, "btn_latch")
    add("OR", "lamp_latch")
    check_step(page, 1)
    blank(2)
    add("NC", "btn_off")
    check_step(page, 2)

    open_exercise(page, url, "G0-07")
    blank(3)
    add("NC", "m_on")
    check_step(page, 1)

    open_exercise(page, url, "L-09")
    contact(1, "p1")
    add("NC", "lamp2")
    add("NC", "lamp3")
    check_step(page, 1)
    blank(1)
    key("COPY")
    key("COPY")
    rename(2, "p2", "lamp1", "lamp3", "lamp2", "host_reset", "lamp2")
    rename(3, "p3", "lamp1", "lamp2", "lamp3", "host_reset", "lamp3")
    check_step(page, 2)

    open_exercise(page, url, "L-10")
    blank(1)
    add("NC", "top_ls")
    check_step(page, 1)
    blank(1)
    key("COPY")
    rename(2, "down_pb", "motor_down", "stop_pb", "bottom_ls", "motor_down")
    check_step(page, 2)
    blank(1)
    add("NC", "motor_down")
    blank(2)
    add("NC", "motor_up")
    check_step(page, 3)

    open_exercise(page, url, "L-14")
    blank(7)
    add("NC", "m2")
    check_step(page, 1)
    key("RUNG")
    rename(8, "m2", "lamp3")
    add("NC", "m3")
    key("RUNG")
    rename(9, "m3", "lamp4")
    check_step(page, 2)
    blank(1)
    add("NC", "done")
    check_step(page, 3)
    def not_yet() -> None:
        """還沒照這一步做之前，驗證不能過。"""
        page.click(".st-step.now button:has-text('驗證此步驟')")
        page.wait_for_selector(".st-step.now .st-fail:has-text('第一個卡住的情境是')", timeout=15000)

    def new_rung(n: int, name: str) -> None:
        key("RUNG")
        names(n).first.select_option(name)

    def use_coil(n: int, name: str) -> None:
        """還有輸出沒用到時，新迴路就拿那一個，不會先跳出雙線圈的提醒。"""
        assert names(n).last.input_value() == name, f"R{n}: the new coil should take the free output {name}"
        names(n).last.select_option(name)

    def no_coil(n: int) -> None:
        coil(n).click()
        key("DEL")
        assert coil(n).count() == 0, "the rung keeps its timer and loses only the coil"

    def finish(steps: int, name: str) -> None:
        check_step(page, steps)
        page.click(".st-finish button:has-text('執行完整測試')")
        page.wait_for_selector(".sh-head:has-text('測試通過')", timeout=15000)
        page.click(".ws-sheet .sh-close")
        shot(page, name)

    time_of = lambda inst, t: page.fill(f"input[aria-label='{inst} 的 PT']", t)

    open_exercise(page, url, "B-02")
    not_yet()
    for n, (press, out) in enumerate((("fwd_btn", "fwd"), ("rev_btn", "rev")), 1):
        contact(n, press)
        add("OR", out)
        blank(n)
        add("NC", "stop")
    check_step(page, 1)
    not_yet()
    for n, other in ((1, "rev"), (2, "fwd")):
        blank(n)
        add("NC", other)
    check_step(page, 2)
    not_yet()
    for n, press, other in ((1, "fwd_btn", "rev_btn"), (2, "rev_btn", "fwd_btn")):
        contact(n, press)
        add("NC", other)
    check_step(page, 3)
    not_yet()
    new_rung(3, "fwd")
    add("ORALL", "rev")
    key("TOF")
    wait_st(page, "t1(IN := fwd OR rev, PT := T#2s);")
    no_coil(3)
    new_rung(4, "t1.Q")
    add("NC", "fwd")
    add("NC", "rev")
    use_coil(4, "wait_lamp")
    check_step(page, 4)
    not_yet()
    for n, other in ((1, "rev_btn"), (2, "fwd_btn")):
        contact(n, other)
        add("NC", "wait_lamp")
    finish(5, "palette_b02")

    open_exercise(page, url, "B-03")
    not_yet()
    for _ in range(3):  # 第一下選取，再點兩下：常開 → 常閉 → 正緣
        contact(1, "reset")
    add("OR", "safety_ok")
    blank(1)
    add("NO", "estop_ok")
    check_step(page, 1)
    not_yet()
    new_rung(3, "start")
    use_coil(3, "motor")
    add("ORALL", "motor")
    blank(3)
    add("NC", "stop")
    add("NO", "safety_ok")
    add("NO", "door_closed")
    check_step(page, 2)
    not_yet()
    key("RUNG")
    key("TON")
    time_of("t1", "T#1s")
    names(4).first.select_option("t1.Q")
    contact(4, "t1.Q")
    key("SWAP")
    wait_st(page, "t1(IN := NOT t1.Q, PT := T#1s);")
    no_coil(4)
    blank(2)
    add("NC", "estop_ok")
    add("OR", "estop_ok")
    key("LT")
    page.select_option(".ld-cell.selected select.ld-name", "t1.ET")
    page.fill(".ld-cell.selected .ld-cmp input", "T#500ms")
    wait_st(page, "estop_lamp := NOT safety_ok AND (NOT estop_ok OR (estop_ok AND (t1.ET < T#500ms)));")
    finish(3, "palette_b03")

    open_exercise(page, url, "B-04")
    not_yet()
    contact(1, "start")
    add("OR", "km_main")
    blank(1)
    add("NC", "stop")
    add("NC", "overload")
    check_step(page, 1)
    not_yet()
    new_rung(2, "km_main")
    key("TON")
    time_of("t1", "T#5s")
    no_coil(2)
    new_rung(3, "km_main")
    add("NC", "t1.Q")
    use_coil(3, "km_star")
    check_step(page, 2)
    not_yet()
    new_rung(4, "t1.Q")
    add("NC", "km_star")
    key("TON")
    time_of("t2", "T#300ms")
    use_coil(4, "km_delta")
    key("COIL")
    names(4).last.select_option("running")
    finish(3, "palette_b04")
    print("Every rewritten ladder instruction passes when followed button by button!")

    # 計時器放在線圈前面；線圈點選後可以刪；計時器刪掉線圈還在；復原
    open_exercise(page, url, "B-01")
    page.click("button:has-text('還原預設範本')")
    page.click("button:has-text('確認還原')")
    page.wait_for_function("document.querySelectorAll('.ld-rung').length === 1")
    blank(1)
    key("TON")
    wait_st(page, "t1(IN := start, PT := T#2s);")
    wait_st(page, "motor := t1.Q;")
    key("COPY")
    wait_st(page, "t2(IN := start, PT := T#2s);")
    page.click(".ld-rung:nth-of-type(2) .ld-box-del")
    page.wait_for_function("!document.querySelector('.cm-content').innerText.includes('t2(')")
    assert coil(2).count() == 1, "the coil stays when its timer is removed"
    key("UP")
    page.wait_for_function("document.querySelector('.ld-rung:nth-of-type(2) .ld-box') !== null")
    key("DEL")
    page.wait_for_function("document.querySelectorAll('.ld-rung').length === 1")
    coil(1).click()
    assert page.locator(".ld-tools [data-key='DEL']").get_attribute("aria-label") == "刪除「motor」"
    key("DEL")
    page.wait_for_function("document.querySelectorAll('.ld-node.coil').length === 0")
    page.click("button[aria-label='復原']")
    page.wait_for_function("document.querySelectorAll('.ld-node.coil').length === 1")

    # 比較接點：點位、符號、數字都能改
    open_exercise(page, url, "E-12")
    key("LE")
    page.select_option(".ld-cell.selected select.ld-name", "temp")
    page.fill(".ld-cell.selected .ld-cmp input", "90")
    wait_st(page, "temp <= 90")

    # ST 快捷列：點位用選的，計時器連宣告一起加
    page.click(".ws-strip button:has-text('改用 ST 編輯')")
    page.click(".st-tools [data-key='TON']")
    page.select_option(".st-tools select", "fan")
    wait_st(page, "t1 : TON;")
    wait_st(page, "t1(IN := fan, PT := T#2s);")
    page.wait_for_selector(DOCK_READY, timeout=10000)
    assert page.locator(".cm-err-line").count() == 0, "the inserted timer call must compile"
    shot(page, "palette_st")
    page.click("button:has-text('還原預設範本')")
    page.click("button:has-text('確認還原')")
    print("Timers, compares, delete, undo and the ST quick keys work from the palette!")


def run_room(page, url: str) -> None:
    """手機上程式看得到多少：操作盒只占一排，機台收得起來，打字時讓開。中英文都用同一套檢查。"""
    tab = lambda n: page.click(f".ws-tabs button >> nth={n}")  # 0 階梯圖、2 ST
    high = lambda s: page.evaluate("s => Math.round(document.querySelector(s).getBoundingClientRect().height)", s)
    shown = lambda s: page.locator(s).is_visible()

    def edit_st() -> None:
        tab(2)
        if page.locator(".st-tools").count() == 0:
            page.click(".ws-pane.st .ws-strip button")
        page.wait_for_selector(".st-tools", timeout=5000)

    def fresh() -> None:
        """前面的段落會留下故意打錯的草稿，這一段也會記住收起機台；前後都清掉。"""
        page.goto(url)
        page.evaluate("localStorage.clear()")
        page.reload()

    fresh()
    page.set_viewport_size({"width": 360, "height": 640})
    for eid in ("B-01", "BM-05", "L-13"):  # 按鈕少、有感測器、按鈕和感測器都多
        open_exercise(page, url, eid)
        edit_st()
        before = high(".cm-scroller")
        page.click(".ws-fold")
        after = high(".cm-scroller")
        assert before >= 170 and after >= 300, f"{eid}: code is only {before}px, {after}px with the machine folded"
        assert shown(".ws-stage.slim .ws-status") and shown(".outs"), f"{eid}: status and output lamps stay when folded"
        tab(0)
        assert high(".ld-scroll") >= 300, f"{eid}: ladder is only {high('.ld-scroll')}px with the machine folded"
        page.click(".ws-fold")
        assert page.locator(".ws-stage canvas").count() == 1, "the machine comes back"
    shot(page, "360_room")

    # 收起來的選擇會記住；操作盒滑得到最後一顆
    page.click(".ws-fold")
    page.reload()
    page.wait_for_selector(DOCK_READY, timeout=60000)
    page.wait_for_selector(".ws-stage.slim", timeout=10000)
    end = page.evaluate("""() => {
      const dock = document.querySelector('.ws-dock');
      dock.scrollLeft = dock.scrollWidth;
      const last = [...dock.querySelectorAll('button, .cs-num')].map((e) => e.getBoundingClientRect().right);
      return [Math.round(Math.max(...last)), innerWidth];
    }""")
    assert end[0] <= end[1], f"the last control cannot be reached {end}"

    # 鍵盤打開後高度剩一半：操作盒讓開，按快捷鍵不會跳回來，離開輸入才回來
    edit_st()
    page.click(".cm-line >> nth=1")
    page.set_viewport_size({"width": 360, "height": 370})
    page.wait_for_function("!document.querySelector('.ws-dock').checkVisibility()", timeout=5000)
    assert high(".cm-scroller") >= 150, f"code is only {high('.cm-scroller')}px while typing"
    assert shown(".ws-safety"), "the safety notice must stay visible while typing"
    page.click(".st-tools [data-key='AND']")
    assert not shown(".ws-dock"), "pressing a quick key must not move the layout"
    tab(0)
    page.wait_for_selector(".ld-scroll", timeout=5000)
    page.wait_for_function("document.querySelector('.ws-dock').checkVisibility()", timeout=5000)

    # 橫拿：按鈕和感測器都要在警語上面
    page.set_viewport_size({"width": 844, "height": 390})
    for eid in ("B-01", "BM-05"):
        open_exercise(page, url, eid)
        y = page.evaluate("[document.querySelector('.ws-dock').getBoundingClientRect().bottom, document.querySelector('.ws-safety').getBoundingClientRect().top]")
        assert y[0] <= y[1], f"{eid}: landscape control station runs under the safety notice {y}"

    # 雙視圖：正在編輯的那一邊比較高
    page.set_viewport_size({"width": 1440, "height": 900})
    open_exercise(page, url, "B-01")
    assert page.locator(".st-tools").count() == 1, "B-01 is still edited in ST"
    assert high(".ws-pane.st") > high(".ws-pane.ld") and high(".cm-scroller") >= 300, "the edited side gets more height"
    fresh()
    print("The program keeps its room on phones, while typing, in landscape and in the split view!")


def run_repairs(page, url: str) -> None:
    """除錯練習：先照報修單重現問題，再照步驟說明改一個地方。類比題：寫錯時機台要說出兩邊的數字。"""
    status = lambda text, ms=10000: wait_status(page, text, ms)
    rung = lambda i: f".ld-rung:nth-of-type({i})"
    page.set_viewport_size({"width": 1440, "height": 900})

    # 題庫首頁有這一組
    go(page, url, "")
    page.wait_for_selector(".hm-tier h3:has-text('除錯練習')", timeout=20000)

    # D-01 少了自保持
    open_exercise(page, url, "D-01")
    press_control(page, "start")
    status("放開 start，風機就停了，沒有保持住")
    page.click(f"{rung(1)} {CONTACT} >> nth=0")
    ladder_tool(page, "OR")
    wait_st(page, "start OR fan")
    check_step(page, 1)
    press_control(page, "start")
    status("放開 start 了，風機繼續轉")
    shot(page, "d01")

    # D-02 常閉接線的停止按鈕，程式又寫成常閉
    open_exercise(page, url, "D-02")
    press_control(page, "start")
    status("按過 start 了，泵浦沒有反應")
    page.click(f"{CONTACT} >> nth=2")
    ladder_tool(page, "SWAP")
    page.wait_for_function("() => !document.querySelector('.cm-content').innerText.includes('NOT stop_nc')", timeout=10000)
    check_step(page, 1)
    press_control(page, "start")
    status("泵浦運轉中")

    # D-03 互鎖只做一邊：上升的時候按下降就短路，反過來沒事
    open_exercise(page, url, "D-03")
    page.click("label:has-text('按鈕按下後不彈回')")
    press_control(page, "up_pb")
    status("吊鉤上升中")
    press_control(page, "down_pb")
    status("相間短路，斷路器跳脫（第 1 次）")
    shot(page, "d03_trip")
    press_control(page, "up_pb")
    press_control(page, "down_pb")
    page.click(f"{rung(2)} {CONTACT} >> nth=1")
    ladder_tool(page, "NC")
    page.locator(f"{rung(2)} .ld-node:not(.coil) select.ld-name").last.select_option("k_up")
    wait_st(page, "NOT k_up")
    check_step(page, 1)
    press_control(page, "up_pb")
    status("吊鉤上升中", 15000)
    press_control(page, "down_pb")
    status("上升中，這時候按下降沒有作用")
    page.click("label:has-text('按鈕按下後不彈回')")

    # D-04 50 元用了常開接點，經過的時候每次掃描都加
    open_exercise(page, url, "D-04")
    press_control(page, "coin_10")
    status("餘額 10 元")
    press_control(page, "coin_50")
    status("總共投了 60 元，餘額卻是")
    shot(page, "d04_bug")
    for _ in range(3):  # 第一下只是選取，接著常閉、正緣
        page.click(f"{rung(2)} {CONTACT}")
    page.wait_for_function("() => (document.querySelector('.cm-content').innerText.match(/R_TRIG/g) ?? []).length === 2", timeout=10000)
    check_step(page, 1)

    # D-05 計時器接在按鈕上
    open_exercise(page, url, "D-05")
    press_control(page, "start")
    status("警鈴響，提醒旁邊的人離開")
    status("警鈴響超過 3 秒了，輸送帶還沒轉")
    shot(page, "d05_bug")
    page.locator(f"{rung(2)} .ld-node:not(.coil) select.ld-name").select_option("run")
    wait_st(page, "t1(IN := run")
    check_step(page, 1)
    press_control(page, "start")
    status("輸送帶運轉中")

    # A-01 忘了扣掉 4 mA 的起點，機械式壓力錶會對不起來
    reference = lambda f: json.loads((DIST_DIR / "exercises" / f).read_text(encoding="utf-8"))["reference_st"]
    open_exercise(page, url, "A-01")
    write_st(page, reference("a_01.json").replace("raw - 4000", "raw"), "INT_TO_REAL(raw)")
    status("程式卻算出")
    shot(page, "a01_bug")
    write_st(page, reference("a_01.json"), "raw - 4000")
    status("打氣中，程式算的和壓力錶一致", 15000)
    for i in (1, 2, 3):
        check_step(page, i)

    # A-02 第二次進料時訊號線會斷
    open_with_reference(page, url, "A-02", "t_break")
    press_control(page, "start")
    status("滿 400 公斤，進料閥關閉", 20000)
    status("料斗是空的", 20000)
    press_control(page, "start")
    status("斷線警報，進料閥已經關閉", 20000)
    shot(page, "a02_break")
    status("線接好了，按 reset 解除警報")
    press_control(page, "reset")
    status("閥關著，按 start 繼續進料")

    # A-03 只比一個數字，水面一晃警報就斷；照說明用 SET、複製迴路、RESET 改好
    open_exercise(page, url, "A-03")
    status("還沒降到 750，高水位警報就停了", 20000)
    shot(page, "a03_bug")
    for step, i, sign, op, limit in ((1, 1, "≤", "<=", "750"), (2, 3, "≥", ">=", "250")):
        page.click(f"{rung(i)} {COIL}")
        page.click(f"{rung(i)} {COIL}")
        ladder_tool(page, "COPY")
        compare = page.locator(f"{rung(i + 1)} .ld-cmp button")
        while compare.inner_text() != sign:
            compare.click()
        page.fill(f"{rung(i + 1)} .ld-cmp input", limit)
        page.click(f"{rung(i + 1)} {COIL}")
        page.click(f"{rung(i + 1)} {COIL}")
        wait_st(page, f"level {op} {limit}")
        check_step(page, step)
    page.click(".ws-test")
    page.wait_for_selector(".sh-head:has-text('測試通過')", timeout=15000)
    page.keyboard.press("Escape")

    page.set_viewport_size({"width": 360, "height": 640})
    for eid in ("D-02", "D-03", "D-04", "A-02", "A-03"):
        open_exercise(page, url, eid)
        assert_layout(page, f"360x640-{eid}")
        shot(page, f"360_{eid.lower().replace('-', '')}")
    # A-03 沒有操作員按鈕，感測器那一列還是要看得到、改得了
    page.click(".cs-sensors button:has-text('改成手動')")
    page.fill(".cs-num input", "820")
    status("高水位警報，降到 750 才解除")
    assert_layout(page, "360x640-A-03-manual")
    page.set_viewport_size({"width": 1440, "height": 900})
    print("5 repair exercises show their fault and pass after one change; 3 analog exercises work on the machine!")


def run_phone(page, url: str) -> None:
    tab = lambda name: page.click(f".ws-tabs button:has-text('{name}')")

    # 桌面留下的草稿在手機寬度也接得起來，再還原成起始範本
    page.set_viewport_size({"width": 360, "height": 640})
    page.click(".ws-back")
    page.wait_for_selector(".hm-cell", timeout=5000)
    assert page.evaluate("document.documentElement.scrollWidth - innerWidth") <= 0, "home scrolls sideways at 360"
    shot(page, "home_360")
    page.reload()
    page.wait_for_selector(".hm-cell", timeout=10000)
    go(page, url, "x/B-01")
    page.wait_for_selector(".toast-float:has-text('接續')", timeout=10000)
    page.wait_for_selector(".cs-btn:enabled:has-text('start')", timeout=60000)
    assert_layout(page, "360x640-draft")
    tab("步驟")
    page.wait_for_selector(".st-saved:has-text('已自動存檔')", timeout=5000)
    page.click("button:has-text('還原預設範本')")
    page.click("button:has-text('確認還原')")
    page.wait_for_selector(".toast-float:has-text('還原為預設範本')", timeout=5000)
    assert_layout(page, "360x640-steps")
    shot(page, "360_steps")

    # 編輯階梯圖時機台與按鈕都還在；三個元件不用左右捲
    tab("階梯圖")
    ladder_tool(page, "NO")
    page.wait_for_function("document.querySelectorAll('.ld-node').length === 3")
    grid = page.evaluate("(() => { const e = document.querySelector('.ld-grid'); return [e.scrollWidth, e.clientWidth]; })()")
    assert grid[0] <= grid[1], f"ladder needs sideways scrolling with 2 contacts at 360: {grid}"
    assert_layout(page, "360x640-ladder")
    assert_palette(page, ".ld-tools", "360x640-ladder")
    shot(page, "360_ladder")

    # 輸出燈號緊貼在機台下面；點一下帶到控制它的迴路，整頁不能被推走
    gap = page.evaluate(
        """(() => {
          const r = (s) => document.querySelector(s).getBoundingClientRect();
          return [Math.round(r('.outs').top - r('.ws-stage').bottom), Math.round(r('.ld-scroll').height)];
        })()"""
    )
    assert gap[0] == 0, f"the output lamps must sit right under the machine: {gap}"
    assert gap[1] >= 100, f"the ladder got too short at 360x640: {gap}"
    page.click(".outs li[data-out='motor'] button")
    page.wait_for_selector(".ld-rung.highlighted", timeout=5000)
    page.wait_for_timeout(300)
    assert page.evaluate("document.querySelector('.ws').scrollTop") == 0, "jumping to a rung must not push the whole page up"
    assert_layout(page, "360x640-picked")
    print(f"Output lamps sit under the machine and jump to their rung on a phone! ladder height {gap[1]}px")

    # 測試沒過，從結果直接要提示；看完提示跳到那條迴路
    page.click(".ws-test")
    page.wait_for_selector(".sh-head:has-text('還沒過關')", timeout=15000)
    page.click(".sh-actions button:has-text('給我提示')")
    page.wait_for_selector(".tu-hints li.on", timeout=15000)
    assert "常開接點，還是常閉接點" in page.inner_text(".tu-hints li.on"), "an untouched NO stop contact must be questioned"
    assert_window(page, "360x640-tutor", ".tu")
    shot(page, "360_tutor")
    page.click(".tu button:has-text('帶我去看')")
    page.wait_for_selector(".tu", state="hidden", timeout=5000)
    page.wait_for_selector(".ld-rung.highlighted", timeout=5000)
    page.click(".more-trigger")
    page.click(".more-panel button:has-text('使用說明')")
    page.wait_for_selector(".dlg.hp", timeout=5000)
    for name in ("常開", "常閉", "串聯", "並聯", "自保持", "延時"):
        page.click(f".lp-tabs button:has-text('{name}')")
        assert_window(page, f"360x640-help-{name}", ".dlg")
    page.keyboard.press("Escape")

    page.set_viewport_size({"width": 360, "height": 740})
    tab("ST")
    page.wait_for_selector(".ws-pane.st .cm-editor", timeout=5000)
    assert_layout(page, "360x740-st")
    tab("波形")
    page.wait_for_selector(".wv-row", timeout=5000)
    assert_layout(page, "360x740-wave")

    page.set_viewport_size({"width": 390, "height": 844})
    tab("步驟")
    page.click("button:has-text('載入參考解')")
    page.wait_for_selector(".ld-no:has-text('R04')", timeout=10000)
    press_start(page)
    page.wait_for_selector(".ws-status:has-text('馬達運轉中')", timeout=10000)
    assert_layout(page, "390x844-ladder")
    shot(page, "390_running")

    # 手機上的過關動畫：階梯圖和時序圖共用下半部，用按鈕切換
    page.click(".ws-test")
    page.wait_for_selector(".sh-head:has-text('測試通過')", timeout=20000)
    page.click(".sh-actions button:has-text('看過關動畫')")
    page.wait_for_selector(".show.with-ld .show-ladder .ld-rung.sig", timeout=30000)
    assert page.locator(".show-panes").is_visible(), "a phone needs the ladder / timing chart switch"
    assert page.locator(".show-ladder").is_visible() and not page.locator(".show-trace").is_visible()
    rung = page.evaluate(
        """(() => {
          const r = document.querySelector('.show-ladder .ld-rung.sig').getBoundingClientRect();
          return [Math.round(r.left), Math.round(r.right), innerWidth];
        })()"""
    )
    assert rung[0] >= 0 and rung[1] <= rung[2], f"the driven rung must fit the phone width: {rung}"
    assert page.evaluate("document.documentElement.scrollWidth - innerWidth") <= 0, "the show scrolls sideways at 390"
    shot(page, "390_show")
    page.click(".show-panes button:has-text('時序圖')")
    page.wait_for_selector(".show-trace .st-row", timeout=5000)
    assert not page.locator(".show-ladder").is_visible(), "only one of the two panes shows on a phone"
    assert page.locator(".show .ws-safety").is_visible(), "the safety notice must stay visible"
    page.keyboard.press("Escape")
    page.wait_for_selector(".show", state="detached", timeout=5000)
    print("The show on a phone switches between the live ladder and the timing chart!")

    tab("ST")
    before = page.locator(".cm-content").inner_text()
    page.click(".st-tools [data-key='TON']")
    page.wait_for_function("t => document.querySelector('.cm-content').innerText !== t", arg=before)
    assert_palette(page, ".st-tools", "390x844-st")
    assert_layout(page, "390x844-st")
    shot(page, "390_st")
    print("Phone layouts 360x640, 360x740 and 390x844 verified!")


def assert_teacher_layout(page, label: str) -> None:
    """不能左右捲動，看得見的按鈕都要夠大，課堂連結列不能蓋住頂列。"""
    m = page.evaluate("""() => ({
      overflow: document.documentElement.scrollWidth - innerWidth,
      small: [...document.querySelectorAll('.tc button, .tc a, .tc input:not([hidden])')]
        .map((e) => [e.textContent.trim() || e.getAttribute('aria-label') || e.placeholder, e.getBoundingClientRect()])
        .filter(([, r]) => r.width > 0 && r.height < 41.5)
        .map(([n]) => n),
      safety: document.querySelector('.tc .ws-safety')?.textContent || '',
    })""")
    assert m["overflow"] <= 0, f"{label}: page scrolls sideways {m}"
    assert not m["small"], f"{label}: controls too small to tap {m['small']}"
    assert "非安全等級" in m["safety"], f"{label}: safety notice missing"


def teacher_tab(page, name: str) -> None:
    page.click(f".tc-tabs button:has-text('{name}')")
    page.wait_for_selector(f".tc-tabs button[aria-current]:has-text('{name}')", timeout=5000)


def run_teacher(page, url: str) -> None:
    """一堂課走一遍：老師開題、學生用連結作答並匯出、老師匯入核對。"""
    page.goto(url, wait_until="domcontentloaded")
    page.wait_for_selector(".hm-cell", timeout=15000)
    page.click(".more-trigger")
    page.click(".more-panel button:has-text('教師管理')")
    total, kept = counts()
    page.wait_for_selector(f".tc-link:has-text('開放 {total} 題')", timeout=15000)

    # 開題：關掉一整區、關掉一題、鎖定階梯圖
    page.fill(".tc-form label:has-text('課程或班級') input", "機電實習 A 班")
    page.fill(".tc-form input[type=date]", "2099-01-02")
    page.click("[role=switch][aria-label='實戰挑戰主開關']")
    page.click("[role=switch][aria-label^='B-05']")
    page.click(".tc-segments button:has-text('只用階梯圖')")
    page.wait_for_selector(f".tc-link:has-text('開放 {kept} 題'):has-text('只用階梯圖')", timeout=5000)
    assert page.locator(".tc-breaker.live").count() == kept, page.locator(".tc-breaker.live").count()

    # 範本：存起來、改掉、再套用；套用內建範本不能洗掉課程名稱
    page.fill("input[aria-label='範本名稱']", "第一週")
    page.click(".tc-inline button:has-text('儲存')")
    page.click(".tc-presets button:has-text('全題庫開放')")
    page.wait_for_selector(f".tc-link:has-text('開放 {total} 題')", timeout=5000)
    assert page.input_value(".tc-form label:has-text('課程或班級') input") == "機電實習 A 班"
    page.click(".tc-presets button:has-text('第一週') >> nth=0")
    page.wait_for_selector(f".tc-link:has-text('開放 {kept} 題')", timeout=5000)
    assert_teacher_layout(page, "teacher-levels-1440")
    shot(page, "teacher_levels")

    page.context.grant_permissions(["clipboard-read", "clipboard-write"])
    page.click(".tc-link button")
    page.wait_for_selector(".toast-float:has-text('已複製課堂連結')", timeout=5000)
    link = page.evaluate("navigator.clipboard.readText()")
    assert link.startswith(f"{url}?cfg="), link
    print(f"Teacher opens {kept} exercises, reuses a preset and copies the class link!")

    # 學生：另一個乾淨的瀏覽器
    student = page.context.browser.new_context(viewport={"width": 1280, "height": 800}, accept_downloads=True, locale=ZH)
    sp = student.new_page()
    sp.goto(link, wait_until="domcontentloaded")
    sp.wait_for_selector(".hm-class:has-text('機電實習 A 班')", timeout=15000)
    # 課程名稱從連結來，題目格子要等題庫目錄下載完才畫出來：等到數量對了再往下
    try:
        sp.wait_for_function("n => document.querySelectorAll('.hm-cell').length === n", arg=kept, timeout=15000)
    except Exception:
        raise AssertionError(f"class link should show {kept} exercises, got {sp.locator('.hm-cell').count()}") from None
    sp.click(".hm-profile")
    sp.wait_for_selector(".home[inert]", timeout=5000)  # 對話框後面的頁面不能操作
    sp.fill("input[placeholder='例：1130101']", "B11201002")
    sp.fill("input[placeholder='例：王小明']", "林美華")
    assert "林美華" in sp.inner_text(".pf-plate"), "the nameplate must follow what is typed"
    sp.click("button:has-text('儲存身分')")
    sp.wait_for_selector(".dlg", state="detached", timeout=5000)
    assert "林美華" in sp.inner_text(".hm-profile")
    sp.click(".hm-cell:has-text('B-01')")
    sp.click(".hm-detail button")
    sp.wait_for_selector(DOCK_READY, timeout=60000)
    sp.click("button:has-text('載入參考解')")
    sp.wait_for_selector(".ld-no:has-text('R04')", timeout=10000)
    sp.click(".ws-test")
    sp.wait_for_selector(".sh-head:has-text('測試通過')", timeout=15000)
    sp.click(".ws-back")
    with sp.expect_download() as got:
        sp.click("button:has-text('匯出歷程檔')")
    handed_in = pathlib.Path(got.value.path()).read_bytes()
    student.close()
    print("Student opens the link, passes B-01 and exports the record!")

    # 老師：匯入名單與繳交檔
    teacher_tab(page, "班級名單")
    roster = "學號,姓名,組別,備註\nB11201001,王小明,第一組,\nB11201002,林美華,第一組,\n"
    page.set_input_files("input[accept='.csv,.txt']", {"name": "roster.csv", "mimeType": "text/csv", "buffer": roster.encode("utf-8-sig")})
    page.wait_for_selector(".tc-segments button:has-text('未繳交 2')", timeout=5000)
    teacher_tab(page, "學生紀錄")
    page.set_input_files("input[accept='.json']", [
        {"name": got.value.suggested_filename, "mimeType": "application/json", "buffer": handed_in},
        {"name": "broken.json", "mimeType": "application/json", "buffer": b"hello"},
    ])
    page.wait_for_selector(".tc-note:has-text('匯入 1 個檔案'):has-text('broken.json')", timeout=5000)
    page.wait_for_selector("aside.tc-detail:has-text('motor :=')", timeout=5000)
    assert "18 / 18" in page.inner_text("aside.tc-detail")
    shot(page, "teacher_records")

    teacher_tab(page, "班級名單")
    page.click(".tc-segments button:has-text('未繳交 1')")
    assert page.locator(".tc-roster tbody tr").count() == 1
    assert "王小明" in page.inner_text(".tc-roster tbody")
    page.click(".tc-segments button:has-text('全部 2')")
    assert f"1 / {kept}" in page.inner_text(".tc-roster tr:has-text('林美華')")
    with page.expect_download() as got:
        page.click("button:has-text('下載成績總表')")
    csv = pathlib.Path(got.value.path()).read_text(encoding="utf-8-sig")
    assert "王小明" in csv and "林美華" in csv, csv
    page.click(".tc-roster tr:has-text('林美華') button:has-text('看紀錄')")
    page.wait_for_selector(".tc-tabs button[aria-current]:has-text('學生紀錄')", timeout=5000)
    assert page.locator(".tc-matrix tbody tr").count() == 1
    print("Roster and records match up, and the gradebook downloads!")

    # 手機：四個分頁都不能左右捲動，詳細內容蓋滿畫面、Esc 關閉
    for w, h in ((360, 640), (390, 844), (820, 1180)):
        page.set_viewport_size({"width": w, "height": h})
        for name in ("關卡開放", "班級名單", "學生紀錄", "本機資訊"):
            teacher_tab(page, name)
            assert_teacher_layout(page, f"teacher-{name}-{w}x{h}")
    page.set_viewport_size({"width": 390, "height": 844})
    teacher_tab(page, "學生紀錄")
    page.click(".tc-chips .tc-cell:has-text('B-01')")
    page.wait_for_selector("[role=dialog] pre:has-text('motor :=')", timeout=5000)
    shot(page, "teacher_phone")
    page.keyboard.press("Escape")
    page.wait_for_selector("[role=dialog]", state="detached", timeout=5000)
    assert "B-01" in page.evaluate("document.activeElement.textContent"), "focus must return to the exercise"
    print("Teacher pages fit 360x640, 390x844 and 820x1180!")

    # 刪除要按兩下
    page.set_viewport_size({"width": 1440, "height": 900})
    page.click("button:has-text('清除紀錄')")
    assert page.locator(".tc-matrix").count() == 1, "one click must not delete anything"
    page.click("button:has-text('確定清除 1 位')")
    page.wait_for_selector(".tc-empty:has-text('還沒有學生紀錄')", timeout=5000)

    # PIN：重新進來要輸入；上一頁一次就離開
    teacher_tab(page, "本機資訊")
    page.fill("input[aria-label='管理 PIN']", "2468")
    page.click(".tc-device form button:has-text('儲存')")
    page.go_back()
    page.wait_for_selector(".hm-cell", timeout=5000)
    page.click(".more-trigger")
    page.click(".more-panel button:has-text('教師管理')")
    page.fill("#tc-unlock", "1111")
    page.click("button:has-text('解鎖')")
    page.wait_for_selector(".tc-lock .wrong", timeout=5000)
    assert page.locator(".tc-tabs").count() == 0
    page.fill("#tc-unlock", "2468")
    page.keyboard.press("Enter")
    page.wait_for_selector(f".tc-link:has-text('開放 {kept} 題')", timeout=5000)
    print("Two-step delete, Back and the PIN lock work!")


CJK_LEFT = """() => {
  const re = /[\\u3000-\\u303f\\u3400-\\u9fff\\uff00-\\uffef]/;
  const out = [];
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode())
    if (re.test(n.nodeValue) && !n.parentElement.closest('[lang^="zh"], script, style, .cm-editor, code')) out.push(n.nodeValue.trim().slice(0, 40));
  for (const el of document.querySelectorAll('[aria-label], [title], [placeholder]'))
    for (const a of ['aria-label', 'title', 'placeholder'])
      if (re.test(el.getAttribute(a) || '') && !el.closest('[lang^="zh"]')) out.push(a + '=' + el.getAttribute(a).slice(0, 40));
  return out;
}"""


def assert_english(page, label: str) -> None:
    """畫面上不能留下中文字或全形標點。切換語言的按鈕（標了 lang）、學生自己打的程式與被引用的程式片段不算。"""
    left = page.evaluate(CJK_LEFT)
    assert not left, f"{label}: Chinese left on an English screen: {left[:10]}"
    assert page.evaluate("document.documentElement.scrollWidth - innerWidth") <= 0, f"{label}: page scrolls sideways"


def run_english(page, url: str) -> None:
    """英文版：瀏覽器是英文就給英文；題目、機台、助教、錯誤說明都不能留下中文，手機寬度不能撐破。"""
    total, _ = counts()
    safety = "not safety-rated"
    go(page, url, "")
    page.wait_for_selector(".hm-cell", timeout=15000)
    assert page.evaluate("document.documentElement.lang") == "en", "an English browser must get the English app"
    assert page.locator(".hm-cell").count() == total
    assert page.inner_text(".hm-top nav a[aria-current]").strip() == "Exercises"
    assert "Element drills" in page.inner_text("main")
    assert "PLC Edu Lab" in page.title() and not page.evaluate("/[\\u3400-\\u9fff]/.test(document.title + document.querySelector('meta[name=description]').content)")
    assert_english(page, "en-home")
    shot(page, "en_home")
    page.click(".hm-cell:has-text('E-07')")
    page.wait_for_selector(".hm-detail button", timeout=5000)
    assert "TON" in page.inner_text(".hm-detail")
    assert_english(page, "en-home-detail")

    # 元件練習：照英文的步驟說明做，一樣過關；機台用英文說現在的狀況
    open_exercise(page, url, "E-02")
    assert_layout(page, "en-1440-E-02", safety=safety)
    assert_english(page, "en-E-02")
    assert not page.inner_text(".st-step.now .st-title").startswith("Step"), "the rail already shows the number; the title must not repeat it"
    wait_status(page, "Door is closed, but the lamp is on")
    page.click(CONTACT)
    ladder_tool(page, "SWAP")
    wait_st(page, "NOT door_closed")
    wait_status(page, "normally closed contact open, lamp off")
    page.click(".ws-steps button:has-text('Check this step')")
    page.wait_for_selector(".st-step.done:nth-of-type(1)", timeout=10000)
    open_exercise(page, url, "E-07")
    page.fill("input[aria-label='PT of t1']", "T#3s")
    page.keyboard.press("Tab")
    wait_st(page, "T#3s")
    page.click(".ws-steps button:has-text('Check this step')")
    page.wait_for_selector(".st-step.done:nth-of-type(1)", timeout=10000)
    page.click(".ws-test")
    page.wait_for_selector(".sh-head:has-text('passed')", timeout=15000)
    assert_english(page, "en-E-07-passed")
    shot(page, "en_e07")
    print("E-02 and E-07 can be solved from their English instructions!")

    # 過關動畫：旁白是英文，劇本照樣演完
    page.click(".sh-actions button:has-text('Watch pass animation')")
    page.wait_for_selector(".show .show-title", timeout=10000)
    assert_english(page, "en-show-playing")
    page.wait_for_selector(".show-plate", timeout=60000)
    assert_english(page, "en-show-end")
    shot(page, "en_show")
    page.keyboard.press("Escape")

    # 寫錯的時候：測試結果、助教、編譯錯誤都用英文說
    open_exercise(page, url, "B-01")
    page.click(".ws-test")
    page.wait_for_selector(".sh-head:has-text('Not passed yet')", timeout=15000)
    assert_english(page, "en-B-01-failed")
    page.click(".sh-actions button:has-text('Give me a hint')")
    page.wait_for_selector(".tu-hints li.on", timeout=15000)
    assert page.locator(".tu-hints li.on").count() == 1
    assert_english(page, "en-coach")
    assert_window(page, "en-1440-coach", ".tu")
    shot(page, "en_coach")
    page.click(".tu .sh-close")
    page.click(".ws-bar button:has-text('ST code')")
    page.click("button:has-text('Edit in ST')")
    page.click(".ws-pane.st .cm-content")
    page.keyboard.press("Control+a")
    page.keyboard.insert_text("PROGRAM P\nVAR_INPUT\n  start : BOOL;\nEND_VAR\nVAR_OUTPUT\n  motor : BOOL;\nEND_VAR\nmotor := start；\nEND_PROGRAM\n")
    page.wait_for_selector(".ws-diag:has-text('full-width')", timeout=10000)
    assert_english(page, "en-compile-error")
    shot(page, "en_error")
    print("Test results, the coach and compiler errors speak English!")

    # 有專屬機台的題目、沙盒與選單
    for eid in ("L-13", "BM-13", "BM-08"):
        open_exercise(page, url, eid)
        page.click("button:has-text('Load reference solution')")
        page.wait_for_timeout(1500)
        assert_english(page, f"en-{eid}")
        assert_layout(page, f"en-1440-{eid}", safety=safety)
        page.locator(".ws-stage").screenshot(path=str(SHOTS / f"_smoke_en_{eid.lower().replace('-', '')}.png"))
    go(page, url, "sandbox")
    page.wait_for_selector(DOCK_READY, timeout=60000)
    assert_english(page, "en-sandbox")
    page.click(".more-trigger")
    assert page.locator(".more-panel button[lang='zh-Hant']").count() == 1, "the menu must offer Chinese, written in Chinese"
    assert_english(page, "en-menu")
    page.click(".more-panel button:has-text('Help')")
    page.wait_for_selector(".dlg", timeout=5000)
    assert_english(page, "en-help")
    shot(page, "en_help")
    page.keyboard.press("Escape")

    # 手機：英文比較長，一樣不能左右捲、按鈕不能被切掉
    page.set_viewport_size({"width": 360, "height": 640})
    for eid in ("E-07", "G0-05", "L-13", "BM-29"):  # B-01 留著剛才故意打錯的草稿，不拿來量版面
        open_exercise(page, url, eid)
        assert_layout(page, f"en-360x640-{eid}", safety=safety)
        assert_english(page, f"en-360-{eid}")
    shot(page, "en_360_bm29")
    for i in range(page.locator(".ws-tabs button").count()):
        page.locator(".ws-tabs button").nth(i).click()
        page.wait_for_timeout(200)
        assert_english(page, f"en-360-tab-{i}")
        assert_layout(page, f"en-360x640-tab-{i}", safety=safety)
    go(page, url, "")
    page.wait_for_selector(".hm-cell", timeout=10000)
    assert_english(page, "en-360-home")
    shot(page, "en_home_360")
    page.set_viewport_size({"width": 390, "height": 844})
    open_exercise(page, url, "L-12")
    assert_layout(page, "en-390x844-L-12", safety=safety)

    # 實戰挑戰的步驟說明：英文更長，一樣要完整，也不能留下中文
    assert_guide_text(page, url, "Steps", also=assert_english)

    # 教師管理：四個分頁、課堂連結帶著語言
    page.set_viewport_size({"width": 360, "height": 640})
    go(page, url, "teacher")
    page.wait_for_selector(".tc-tabs", timeout=10000)
    for i in range(page.locator(".tc-tabs button").count()):
        page.locator(".tc-tabs button").nth(i).click()
        page.wait_for_timeout(200)
        assert_english(page, f"en-360-teacher-{i}")
    shot(page, "en_teacher_360")
    page.set_viewport_size({"width": 1440, "height": 900})
    page.locator(".tc-tabs button").nth(0).click()
    page.context.grant_permissions(["clipboard-read", "clipboard-write"])
    page.click(".tc-link button:has-text('Copy class link')")
    page.wait_for_selector(".toast-float:has-text('Class link copied')", timeout=5000)
    assert "lang=en" in page.evaluate("navigator.clipboard.readText()"), "the class link must carry the teacher's language"
    shot(page, "en_teacher")

    # 切換語言：按一下變中文，重新整理也記得；再按一下變回英文
    go(page, url, "")
    page.wait_for_selector(".hm-lang", timeout=10000)
    assert page.inner_text(".hm-lang").strip() == "中文"
    page.click(".hm-lang")
    page.wait_for_function("document.documentElement.lang === 'zh-Hant' && !!document.querySelector('.hm-cell')", timeout=15000)
    assert page.inner_text(".hm-top nav a[aria-current]").strip() == "題庫"
    page.reload()
    page.wait_for_selector(".hm-cell", timeout=10000)
    assert page.evaluate("document.documentElement.lang") == "zh-Hant", "the chosen language must survive a reload"
    assert page.inner_text(".hm-lang").strip() == "English"
    page.click(".hm-lang")
    page.wait_for_function("document.documentElement.lang === 'en' && !!document.querySelector('.hm-cell')", timeout=15000)

    # 課堂連結帶 lang=en：中文瀏覽器的學生打開也是英文
    student = page.context.browser.new_context(viewport={"width": 1280, "height": 800}, locale=ZH)
    sp = student.new_page()
    sp.goto(f"{url}?lang=en#/")
    sp.wait_for_selector(".hm-cell", timeout=15000)
    assert sp.evaluate("document.documentElement.lang") == "en", "a link with lang=en must open in English"
    student.close()
    print("English screens hold no Chinese, fit 360x640, and the language switch sticks!")


CAPTIONS = """(says) => {
  const box = document.querySelector('.show-say');
  const keep = box.innerHTML;
  const cut = says.filter((s) => {
    box.innerHTML = s.replace(/`([^`]+)`/g, '<code>$1</code>');
    return box.scrollHeight - box.clientHeight > 1;
  });
  box.innerHTML = keep;
  const tops = new Set([...document.querySelectorAll('.show-acts button')].map((b) => Math.round(b.getBoundingClientRect().top)));
  return { cut, rows: tops.size, overflow: document.documentElement.scrollWidth - innerWidth };
}"""


def run_captions(page, url: str) -> None:
    """過關動畫的旁白會自己往下播，來不及捲動：每一題的每一句在每種畫面都要整句看得到。語言跟著瀏覽器。"""
    source = (REPO_ROOT / "frontend" / "src" / "iso" / "shows.ts").read_text(encoding="utf-8")
    says = re.findall(r"say: tr\('((?:[^'\\]|\\.)*)'\)", source)
    assert says and len(says) == source.count("say: "), "every caption must be found in shows.ts"
    page.set_viewport_size({"width": 1440, "height": 900})
    open_exercise(page, url, "D-01")
    en = page.evaluate("document.documentElement.lang") == "en"
    if en:
        english = json.loads((REPO_ROOT / "frontend" / "src" / "i18n" / "en.json").read_text(encoding="utf-8"))
        says = [english[s] for s in says]
    page.click("button:has-text('Load reference')" if en else "button:has-text('載入參考解')")
    wait_st(page, "start OR fan")
    page.click(".ws-test")
    page.click(".sh-actions button:has-text('Watch')" if en else ".sh-actions button:has-text('看過關動畫')", timeout=30000)
    page.wait_for_selector(".show-steps i.now", timeout=30000)
    page.click(".show-acts button.main")  # 暫停，量播放中的版面
    for w, h in ((360, 640), (390, 844), (740, 360), (844, 390), (768, 1024), (1024, 768), (1280, 720), (1366, 768), (1440, 900)):
        page.set_viewport_size({"width": w, "height": h})
        page.wait_for_timeout(200)
        m = page.evaluate(CAPTIONS, says)
        assert not m["cut"], f"{w}x{h}: {len(m['cut'])} captions are cut off: {m['cut'][:3]}"
        assert m["rows"] == 1, f"{w}x{h}: the playback buttons wrap onto {m['rows']} rows"
        assert m["overflow"] <= 0, f"{w}x{h}: page scrolls sideways"
        shot(page, f"captions_{'en' if en else 'zh'}_{w}")
    page.set_viewport_size({"width": 1440, "height": 900})
    print(f"{len(says)} {'English' if en else 'Chinese'} captions fit on 9 screen sizes!")


PARTS = {
    "workspace": (run_desktop, run_missing_point, run_rigs, run_phone),
    "machines": (run_machines,),
    "sandbox": (run_sandbox,),
    "drills": (run_drills, run_guides),
    "palette": (run_palette, run_room),
    "repairs": (run_repairs, run_captions),
    "teacher": (run_teacher,),
    "english": (run_english, run_room, run_captions),
}
# 沒選過語言的人看瀏覽器的語言：中文的段落用中文瀏覽器跑，english 段用英文瀏覽器
LOCALE = {"english": "en-US"}
ZH = "zh-TW"


def main() -> None:
    parts = sys.argv[1:] or list(PARTS)
    handler = functools.partial(QuietHandler, directory=str(DIST_DIR))
    with socketserver.ThreadingTCPServer(("127.0.0.1", 0), handler) as httpd:
        httpd.daemon_threads = True
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        url = f"http://127.0.0.1:{httpd.server_address[1]}/"
        print(f"Serving {DIST_DIR} at {url}")

        errors: list[str] = []
        with sync_playwright() as p:
            browser = p.chromium.launch()
            for part in parts:
                page = browser.new_page(viewport={"width": 1440, "height": 900}, locale=LOCALE.get(part, ZH))
                page.on("pageerror", lambda e: errors.append(f"PAGEERROR: {e}"))
                page.on("console", lambda m: errors.append(f"CONSOLE_ERR: {m.text}") if m.type == "error" else None)
                for check in PARTS[part]:
                    check(page, url)
            browser.close()
        httpd.shutdown()

        if errors:
            print("Errors detected:", errors)
            raise SystemExit(1)
        print("E2E SMOKE TEST PASSED WITH ZERO ERRORS!")


if __name__ == "__main__":
    main()
