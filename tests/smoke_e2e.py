"""Playwright E2E smoke test for built static PLC_Edu_Lab frontend with REAL Pyodide."""

from __future__ import annotations

import functools
import http.server
import pathlib
import socketserver
import threading
import time

from playwright.sync_api import sync_playwright

REPO_ROOT = pathlib.Path(__file__).resolve().parent.parent
DIST_DIR = REPO_ROOT / "frontend" / "dist"
OUT_SHOT = REPO_ROOT / "tests" / "_smoke_desktop.png"
OUT_SHOT_CONVERTED = REPO_ROOT / "tests" / "_smoke_converted.png"


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format: str, *args) -> None:
        pass


def main() -> None:
    handler = functools.partial(QuietHandler, directory=str(DIST_DIR))
    with socketserver.TCPServer(("127.0.0.1", 0), handler) as httpd:
        port = httpd.server_address[1]
        t = threading.Thread(target=httpd.serve_forever, daemon=True)
        t.start()
        url = f"http://127.0.0.1:{port}/"
        print(f"Serving {DIST_DIR} at {url}")

        errors: list[str] = []
        with sync_playwright() as p:
            browser = p.chromium.launch()
            page = browser.new_page(viewport={"width": 1440, "height": 900})
            page.on("pageerror", lambda e: errors.append(f"PAGEERROR: {e}"))
            page.on("console", lambda m: errors.append(f"CONSOLE_ERR: {m.text}") if m.type == "error" else None)

            page.goto(url, wait_until="domcontentloaded")
            # Wait for real Pyodide CDN download + plc_edu_runtime.zip init
            page.wait_for_selector(".pill.ok:has-text('plc-st')", timeout=60000)
            print("Pyodide engine READY!")

            # Wait for B-01 LD->ST compile & sim load
            page.wait_for_selector(".io-btn:has-text('start')", timeout=15000)
            time.sleep(0.5)

            # Capture initial dual-view screenshot
            page.screenshot(path=str(OUT_SHOT))

            # Click start button -> step 1 scan -> verify motor turns ON & power-flow lights up!
            page.click(".io-btn:has-text('start')")
            page.click("button:has-text('+1 掃描')")
            page.wait_for_selector("strong:has-text('運轉中')", timeout=10000)
            print("Interactive simulation: motor turned ON after start + 1 scan!")

            # Test Guided Step 1 fail (starter LD has no self-hold yet!)
            page.click(".step-card button:has-text('驗證此步驟') >> nth=0")
            page.wait_for_selector("button:has-text('即時測試') .pill.er", timeout=10000)
            print("Guided Step 1 correctly detected missing self-latch (FAIL)!")

            # Test bidirectional ST -> LD: load B-01 reference ST, verify LD auto-converts & full test PASS!
            page.click("button:has-text('題目與點位')")
            page.click("button:has-text('載入參考解')")
            page.wait_for_selector(".ld-rung-num:has-text('R04')", timeout=10000)
            time.sleep(0.4)
            page.screenshot(path=str(OUT_SHOT_CONVERTED))
            print("ST -> LD real-time conversion produced 4 rungs (R01..R04)!")

            page.click("button.pane-tab:has-text('即時測試')")
            page.click("button:has-text('執行即時測試')")
            page.wait_for_selector(".step-card.done:has-text('全部情境通過')", timeout=10000)
            print("Full B-01 official scenario PASSED inside browser Pyodide!")

            # Test Socratic AI Tutor offline coach
            page.click("button:has-text('引導助教')")
            page.click("button:has-text('Stage 1 提示')")
            page.wait_for_selector(".chat-msg.bot:has-text('Stage 1')", timeout=10000)
            print("Offline Socratic coach responded cleanly!")
            page.click(".drawer-right button:has-text('關閉')")

            # Test desktop LIVE Twin view on B-01 with motor energized!
            page.click(".seg button:has-text('實景')")
            page.wait_for_selector(".lt-shell", timeout=5000)
            page.click(".lt-io-cell:has-text('start')")
            page.click(".lt-mini-btn:has-text('+1')")
            time.sleep(0.35)
            page.screenshot(path=str(REPO_ROOT / "tests" / "_smoke_live_motor_desktop.png"))
            print("Desktop LiveTwinView (B-01 Motor + K1/K2) verified!")

            # Test G0-01 exact user flow: sw1 AND sw2, then ＋並聯整條 (OR) -> override!
            page.click(".seg button:has-text('雙視圖')")
            page.set_viewport_size({"width": 1280, "height": 800})
            page.click("button:has-text('B-01')")
            page.click(".ex-card:has-text('G0-01')")
            page.wait_for_selector(".ld-rung-head:has-text('R01')", timeout=10000)
            time.sleep(0.4)
            # Step 1: ＋串聯 NO (smart var picks sw2 automatically!)
            page.click(".ld-rung-tools button:has-text('＋串聯 NO')")
            time.sleep(0.4)
            page.click(".step-card:nth-of-type(2) button:has-text('驗證此步驟')")
            page.wait_for_selector(".step-card.done:has-text('第 1 步')", timeout=10000)
            print("G0-01 Step 1 PASSED (sw1 AND sw2)!")

            # Click rung header to target whole rung -> click ＋並聯整條 (OR) (smart var picks override!)
            page.click(".ld-rung-head")
            page.click(".ld-rung-tools button:has-text('＋並聯整條 (OR)')")
            time.sleep(0.5)
            st_text = page.locator(".cm-content").inner_text()
            assert "(sw1 AND sw2) OR override" in st_text, f"Unexpected ST: {st_text}"
            page.click(".step-card:nth-of-type(3) button:has-text('驗證此步驟')")
            page.wait_for_selector(".step-card.done:has-text('第 2 步')", timeout=10000)
            page.screenshot(path=str(REPO_ROOT / "tests" / "_smoke_g001.png"))
            print("G0-01 Step 2 PASSED ((sw1 AND sw2) OR override) at 1280x800!")

            # Test mobile phone viewport (390x844, iPhone 14 portrait)
            page.set_viewport_size({"width": 390, "height": 844})
            time.sleep(0.3)
            page.wait_for_selector("nav.mobile-tabs", timeout=5000)

            # Mobile Motor LiveTwinView (B-01 reference energized)
            page.click("button.ex-picker-btn")
            page.click(".ex-card:has-text('B-01')")
            time.sleep(0.4)
            page.click("nav.mobile-tabs button:has-text('步驟')")
            page.click("button:has-text('題目與點位')")
            page.click("button:has-text('載入參考解')")
            page.wait_for_selector(".lt-shell", timeout=10000)
            time.sleep(0.4)
            page.click(".lt-io-cell:has-text('start')")
            page.click(".lt-mini-btn:has-text('+1')")
            time.sleep(0.4)
            page.screenshot(path=str(REPO_ROOT / "tests" / "_smoke_live_motor_mobile.png"))

            # Mobile Water Tank LiveTwinView (BM-05 reference)
            page.click("button.ex-picker-btn")
            page.click(".ex-card:has-text('BM-05')")
            time.sleep(0.4)
            page.click("nav.mobile-tabs button:has-text('步驟')")
            page.click("button:has-text('載入參考解')")
            page.wait_for_selector(".lt-tank-slider", timeout=10000)
            time.sleep(0.4)
            page.click(".lt-io-cell:has-text('auto_on')")
            page.click(".lt-mini-btn:has-text('+1')")
            time.sleep(0.4)
            page.screenshot(path=str(REPO_ROOT / "tests" / "_smoke_live_tank_mobile.png"))

            page.click("nav.mobile-tabs button:has-text('LD')")
            time.sleep(0.2)
            page.screenshot(path=str(REPO_ROOT / "tests" / "_smoke_mobile_ld.png"))

            page.click("nav.mobile-tabs button:has-text('程式')")
            time.sleep(0.2)
            page.wait_for_selector(".st-snippet-bar", timeout=5000)
            page.screenshot(path=str(REPO_ROOT / "tests" / "_smoke_mobile_st.png"))
            print("Mobile 390x844 LiveTwinView (Motor + Water Tank) & tabs verified!")

            browser.close()
        httpd.shutdown()

        if errors:
            print("Errors detected:", errors)
            raise SystemExit(1)
        print("E2E SMOKE TEST PASSED WITH ZERO ERRORS!")


if __name__ == "__main__":
    main()
