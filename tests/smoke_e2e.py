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

            browser.close()
        httpd.shutdown()

        if errors:
            print("Errors detected:", errors)
            raise SystemExit(1)
        print("E2E SMOKE TEST PASSED WITH ZERO ERRORS!")


if __name__ == "__main__":
    main()
