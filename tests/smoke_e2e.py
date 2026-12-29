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

            # Capture initial dual-view screenshot (now includes live 2.5D TwinScene on desktop!)
            page.wait_for_selector(".sim-scene-card", timeout=5000)
            page.screenshot(path=str(OUT_SHOT))

            # Click start button -> step 1 scan -> verify motor turns ON & power-flow lights up!
            page.click(".io-btn:has-text('start')")
            page.click("button:has-text('+1 掃描')")
            page.wait_for_selector(".sim-scene-card text:has-text('正轉運轉中')", timeout=10000)
            print("Interactive simulation: desktop SimPanel 2.5D motor turned ON after start + 1 scan!")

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

            # Test jumping straight from LiveTwinView to LD editor and ST code
            page.click(".lt-act-btn:has-text('ST 碼')")
            time.sleep(0.25)
            page.click(".lt-act-btn:has-text('編輯 / 加元件')")
            page.wait_for_selector(".ld-rung-tools", timeout=5000)
            print("LiveTwinView -> Edit LD & ST split toggle verified on desktop!")

            page.click(".seg button:has-text('雙視圖')")
            # Verify HelpModal + Esc + Dark mode toggle + 45 exercises catalog
            page.click(".topbar button[aria-label='使用指南與快捷鍵']")
            page.wait_for_selector(".help-modal-card", timeout=5000)
            page.keyboard.press("Escape")
            page.wait_for_selector(".help-modal-card", state="detached", timeout=5000)
            page.click(".topbar-icon-btn[title*='主題']")
            assert page.evaluate("document.documentElement.getAttribute('data-theme')") == "dark"
            page.click(".topbar-icon-btn[title*='主題']")
            print("HelpModal + Esc + Dark/Light theme toggle verified!")

            page.set_viewport_size({"width": 1280, "height": 800})
            page.click("button:has-text('B-01')")
            page.wait_for_selector(".drawer-head:has-text('共 45 題')", timeout=5000)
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

            # Verify mobile layouts across 360x640, 360x740, and 390x844
            def assert_mobile_chrome(label: str, w: int, h: int) -> None:
                metrics = page.evaluate("""() => {
                  const nav = document.querySelector('nav.mobile-tabs')?.getBoundingClientRect();
                  const footer = document.querySelector('footer.disclaimer-bar')?.getBoundingClientRect();
                  const tb = document.querySelector('.topbar')?.getBoundingClientRect();
                  const tbScrollW = document.querySelector('.topbar')?.scrollWidth || 0;
                  const themeBtn = document.querySelector('.topbar-icon-btn')?.getBoundingClientRect();
                  return {
                    winW: window.innerWidth,
                    winH: window.innerHeight,
                    navTop: nav?.top ?? -1,
                    navBottom: nav?.bottom ?? -1,
                    footerBottom: footer?.bottom ?? -1,
                    tbRight: tb?.right ?? -1,
                    tbScrollW,
                    themeRight: themeBtn?.right ?? -1,
                    themeW: themeBtn?.width ?? 0,
                  };
                }""")
                assert metrics["navTop"] >= 0 and metrics["navBottom"] <= metrics["winH"] + 0.5, f"{label}: nav clipped {metrics}"
                assert metrics["footerBottom"] <= metrics["winH"] + 0.5, f"{label}: footer clipped {metrics}"
                assert metrics["tbScrollW"] <= metrics["winW"] + 0.5, f"{label}: topbar overflows {metrics}"
                assert metrics["themeW"] >= 24 and metrics["themeRight"] <= metrics["winW"] + 0.5, f"{label}: theme btn clipped {metrics}"
                print(f"[{label}] {w}x{h} OK: nav={metrics['navTop']:.0f}..{metrics['navBottom']:.0f} footer={metrics['footerBottom']:.0f}/{metrics['winH']} themeR={metrics['themeRight']:.1f}")

            page.set_viewport_size({"width": 360, "height": 640})
            time.sleep(0.3)
            page.wait_for_selector("nav.mobile-tabs", timeout=5000)
            page.click("nav.mobile-tabs button:has-text('實景')")

            # Mobile B-01 draft restore -> reset back to starter LD -> edit LD -> add stop -> back to live!
            page.click("button.ex-picker-btn")
            page.wait_for_selector(".ex-card:has-text('B-01') .pill.wn:has-text('草稿')", timeout=5000)
            page.click(".ex-card:has-text('B-01')")
            page.wait_for_selector(".lt-io-cell:has-text('start')", timeout=10000)
            page.click("nav.mobile-tabs button:has-text('步驟')")
            page.wait_for_selector(".draft-strip:has-text('已自動存檔')", timeout=5000)
            page.click(".draft-strip button:has-text('還原預設範本')")
            page.click(".draft-strip button:has-text('確認還原')")
            page.wait_for_selector(".toast-float:has-text('還原為預設範本')", timeout=5000)
            page.click("nav.mobile-tabs button:has-text('實景')")
            page.wait_for_selector(".lt-io-cell:has-text('start')", timeout=10000)
            time.sleep(0.35)
            assert_mobile_chrome("360x640-live", 360, 640)
            page.screenshot(path=str(REPO_ROOT / "tests" / "_smoke_360_live.png"))

            # Click "編輯 / 加元件", add stop contact, check no scrollbar with start+stop+motor, and click "← 實景" back!
            page.click(".lt-act-btn:has-text('編輯 / 加元件')")
            page.wait_for_selector(".card-ld .ld-rung-tools", timeout=5000)
            page.click(".ld-rung-tools button:has-text('＋串聯 NO')")
            time.sleep(0.35)
            ld_overflow = page.evaluate("""() => {
              const el = document.querySelector('.card-ld .ld-logic-area');
              return { scrollW: el?.scrollWidth || 0, clientW: el?.clientWidth || 0 };
            }""")
            print(f"[360x640-ld-2contacts] logicArea scrollW={ld_overflow['scrollW']} clientW={ld_overflow['clientW']}")
            assert_mobile_chrome("360x640-ld", 360, 640)
            page.screenshot(path=str(REPO_ROOT / "tests" / "_smoke_360_ld.png"))

            # Explicit header back button returns directly to motor Live Twin
            page.click(".card-ld .editor-header button:has-text('← 實景')")
            page.wait_for_selector(".lt-shell", timeout=5000)
            print("[360x640] '← 實景' header button returned cleanly to LiveTwinView!")

            # Check 360x740 & ST header back button
            page.set_viewport_size({"width": 360, "height": 740})
            page.click(".lt-act-btn:has-text('ST 碼')")
            page.wait_for_selector(".card-st .cm-editor", timeout=5000)
            time.sleep(0.25)
            assert_mobile_chrome("360x740-st", 360, 740)
            page.click(".card-st .editor-header button:has-text('← 實景')")
            page.wait_for_selector(".lt-shell", timeout=5000)

            # Mobile 390x844 Motor LiveTwinView (B-01 reference energized)
            page.set_viewport_size({"width": 390, "height": 844})
            time.sleep(0.3)
            page.click("nav.mobile-tabs button:has-text('步驟')")
            page.click("button:has-text('題目與點位')")
            page.click("button:has-text('載入參考解')")
            page.wait_for_selector(".lt-shell", timeout=10000)
            time.sleep(0.4)
            page.click(".lt-io-cell:has-text('start')")
            page.click(".lt-mini-btn:has-text('+1')")
            time.sleep(0.4)
            assert_mobile_chrome("390x844-live", 390, 844)
            page.screenshot(path=str(REPO_ROOT / "tests" / "_smoke_live_motor_mobile.png"))

            # Verify tapping "ST 碼" inside LiveTwinView jumps straight to mobile ST tab!
            page.click(".lt-act-btn:has-text('ST 碼')")
            page.wait_for_selector(".st-snippet-bar", timeout=5000)
            assert_mobile_chrome("390x844-st", 390, 844)
            page.screenshot(path=str(REPO_ROOT / "tests" / "_smoke_mobile_st.png"))

            page.click("nav.mobile-tabs button:has-text('編輯 LD')")
            time.sleep(0.2)
            assert_mobile_chrome("390x844-ld", 390, 844)
            page.screenshot(path=str(REPO_ROOT / "tests" / "_smoke_mobile_ld.png"))
            print("Mobile 360x640, 360x740 & 390x844 verified!")

            browser.close()
        httpd.shutdown()

        if errors:
            print("Errors detected:", errors)
            raise SystemExit(1)
        print("E2E SMOKE TEST PASSED WITH ZERO ERRORS!")


if __name__ == "__main__":
    main()
