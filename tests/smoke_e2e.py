"""Playwright E2E smoke test for built static PLC_Edu_Lab frontend with REAL Pyodide."""

from __future__ import annotations

import functools
import http.server
import pathlib
import socketserver
import threading

from playwright.sync_api import sync_playwright

REPO_ROOT = pathlib.Path(__file__).resolve().parent.parent
DIST_DIR = REPO_ROOT / "frontend" / "dist"
SHOTS = REPO_ROOT / "tests"


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format: str, *args) -> None:
        pass


def shot(page, name: str) -> None:
    page.screenshot(path=str(SHOTS / f"_smoke_{name}.png"))


def go(page, url: str, route: str) -> None:
    page.goto(f"{url}#/{route}")


def ladder_tool(page, text: str) -> None:
    page.click(f".ld-tools button:has-text('{text}')")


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


def assert_layout(page, label: str) -> None:
    """頂列、機台、分頁列與操作盒都要完整落在畫面內，而且不能左右捲動。"""
    m = page.evaluate("""() => {
      const box = (s) => {
        const r = document.querySelector(s)?.getBoundingClientRect();
        return r ? [r.left, r.top, r.right, r.bottom].map(Math.round) : null;
      };
      const small = [...document.querySelectorAll('.ws-top a, .ws-top button, .ws-tabs button, .cs-btn, .cs-sensors button')]
        .map((e) => [e.textContent.trim() || e.getAttribute('aria-label'), e.getBoundingClientRect()])
        .filter(([, r]) => r.height < 43.5)
        .map(([n]) => n);
      return {
        w: innerWidth, h: innerHeight,
        overflow: document.documentElement.scrollWidth - innerWidth,
        boxes: { top: box('.ws-top'), stage: box('.ws-stage'), bar: box('.ws-bar'), dock: box('.ws-dock'), safety: box('.ws-safety'), more: box('.more-trigger') },
        small,
      };
    }""")
    assert m["overflow"] <= 0, f"{label}: page scrolls sideways {m}"
    for name, b in m["boxes"].items():
        assert b, f"{label}: {name} missing {m}"
        assert b[0] >= 0 and b[1] >= 0 and b[2] <= m["w"] and b[3] <= m["h"], f"{label}: {name} clipped {m}"
        assert b[3] > b[1], f"{label}: {name} has no height {m}"
    dock = m["boxes"]["dock"]
    assert "非安全等級" in page.inner_text(".ws-safety"), f"{label}: safety notice missing"
    assert dock[3] - dock[1] > 90, f"{label}: control station lost its buttons {m}"
    assert not m["small"], f"{label}: touch targets under 44px {m['small']}"
    print(f"[{label}] {m['w']}x{m['h']} OK: {m['boxes']}")


def run_desktop(page, url: str) -> None:
    # 題庫首頁：45 題都在，沒有做過的題目
    page.goto(url, wait_until="domcontentloaded")
    page.wait_for_selector(".hm-cell", timeout=15000)
    assert page.locator(".hm-cell").count() == 45, page.locator(".hm-cell").count()
    page.fill(".hm-search input", "B-01")
    page.wait_for_function("document.querySelectorAll('.hm-cell').length < 45")
    page.fill(".hm-search input", "")
    shot(page, "home_desktop")
    print("Home shows all 45 exercises and search filters them!")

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
    page.mouse.up()
    page.wait_for_selector(".ws-status:has-text('馬達停止')", timeout=10000)
    print("Holding start drives the 2.5D motor and lights the rung; releasing stops it!")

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
    page.click(".ld-sym[aria-label^='start']")
    assert page.locator(".ld-sym[aria-label='start 常開接點']").count() == 1, "first click must only select"
    ladder_tool(page, "＋與「start」並聯")
    page.locator(".ld-branch").nth(1).locator("select.ld-name").select_option("motor")
    wait_st(page, "motor := start OR motor;")
    check_step(page, 1)
    press_start(page)
    page.wait_for_selector(".ws-status:has-text('馬達運轉中')", timeout=10000)
    print("Guided step 1 fails on the starter and passes after adding the latch!")

    # ST -> 階梯圖：載入參考解、完整測試通過
    page.click("button:has-text('載入參考解')")
    page.wait_for_selector(".ld-no:has-text('R04')", timeout=10000)
    page.click(".ws-test")
    page.wait_for_selector(".sh-head:has-text('測試通過')", timeout=15000)
    shot(page, "b01_passed")
    print("Reference ST converts to 4 rungs and passes the full scenario!")

    # 過關動畫借用同一台虛擬 PLC，離開後學生的程式要接著跑
    page.click(".sh-actions button:has-text('看過關動畫')")
    page.wait_for_selector(".sc-backdrop", timeout=10000)
    page.click(".sc-backdrop button:has-text('返回編輯')")
    page.wait_for_selector(".sc-backdrop", state="detached", timeout=5000)
    press_start(page)
    page.wait_for_selector(".ws-status:has-text('馬達運轉中')", timeout=10000)
    print("Showcase opens and hands the PLC back!")

    # 離線助教
    page.click(".ws-tutor")
    page.click("button:has-text('Stage 1 提示')")
    page.wait_for_selector(".chat-msg.bot:has-text('Stage 1')", timeout=10000)
    page.keyboard.press("Escape")
    page.wait_for_selector(".drawer-right", state="detached", timeout=5000)
    print("Offline Socratic coach responded cleanly!")

    # 使用說明、深淺色
    page.click(".more-trigger")
    page.click(".more-panel button:has-text('使用說明')")
    page.wait_for_selector(".help-modal-card", timeout=5000)
    page.keyboard.press("Escape")
    page.wait_for_selector(".help-modal-card", state="detached", timeout=5000)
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
    ladder_tool(page, "＋串聯 NO")
    wait_st(page, "sw1 AND sw2")
    check_step(page, 1)
    page.click(".ld-no")
    ladder_tool(page, "＋並聯整條 (OR)")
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


def run_rigs(page, url: str) -> None:
    """四座閉迴路機台：載入參考解後，程式推動機台、機台的感測器再回到程式。"""
    status = lambda text, ms=10000: page.wait_for_selector(f".ws-status:has-text('{text}')", timeout=ms)
    control = lambda name: page.click(f".cs-btn:has-text('{name}')", delay=250)

    def open_with_reference(eid: str, done: str) -> None:
        go(page, url, f"x/{eid}")
        page.wait_for_selector(f".ws-top h1:has-text('{eid}')", timeout=10000)
        page.wait_for_selector(".cs-sensors button:enabled", timeout=15000)
        page.click("button:has-text('載入參考解')")
        wait_st(page, done)
        page.wait_for_selector(".cs-sensors button:enabled", timeout=10000)

    page.set_viewport_size({"width": 1440, "height": 900})
    open_with_reference("BM-06", "push_pulse")
    control("run")
    status("推桿動作中")
    assert page.locator(".cs-btn:has-text('pe_entry')").count() == 0, "machine-driven sensors must not be clickable"
    shot(page, "bm06")

    open_with_reference("BM-13", "door_t")
    control("call3")
    status("上行中")
    status("3 樓開門中", 15000)
    shot(page, "bm13")

    open_with_reference("BM-05", "sensor_fault")
    control("auto_on")
    status("泵浦抽水中")
    page.click(".cs-sensors button:has-text('改成手動')")
    page.fill(".cs-num input", "1200")
    status("液位計故障，泵浦停止")
    page.click(".cs-sensors button:has-text('交還機台')")
    page.wait_for_selector(".ws-status:not(:has-text('故障'))", timeout=5000)
    shot(page, "bm05")

    open_with_reference("L-04", "delay_gate")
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
    ladder_tool(page, "＋串聯 NO")
    page.wait_for_function("document.querySelectorAll('.ld-node').length === 3")
    grid = page.evaluate("(() => { const e = document.querySelector('.ld-grid'); return [e.scrollWidth, e.clientWidth]; })()")
    assert grid[0] <= grid[1], f"ladder needs sideways scrolling with 2 contacts at 360: {grid}"
    assert_layout(page, "360x640-ladder")
    shot(page, "360_ladder")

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

    tab("ST")
    before = page.locator(".cm-content").inner_text()
    page.click(".st-snippets button >> nth=0")
    page.wait_for_function("t => document.querySelector('.cm-content').innerText !== t", arg=before)
    assert_layout(page, "390x844-st")
    shot(page, "390_st")
    print("Phone layouts 360x640, 360x740 and 390x844 verified!")


def main() -> None:
    handler = functools.partial(QuietHandler, directory=str(DIST_DIR))
    with socketserver.ThreadingTCPServer(("127.0.0.1", 0), handler) as httpd:
        httpd.daemon_threads = True
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        url = f"http://127.0.0.1:{httpd.server_address[1]}/"
        print(f"Serving {DIST_DIR} at {url}")

        errors: list[str] = []
        with sync_playwright() as p:
            browser = p.chromium.launch()
            page = browser.new_page(viewport={"width": 1440, "height": 900})
            page.on("pageerror", lambda e: errors.append(f"PAGEERROR: {e}"))
            page.on("console", lambda m: errors.append(f"CONSOLE_ERR: {m.text}") if m.type == "error" else None)
            run_desktop(page, url)
            run_rigs(page, url)
            run_phone(page, url)
            browser.close()
        httpd.shutdown()

        if errors:
            print("Errors detected:", errors)
            raise SystemExit(1)
        print("E2E SMOKE TEST PASSED WITH ZERO ERRORS!")


if __name__ == "__main__":
    main()
