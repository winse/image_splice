"""Isolated Chrome sessions against the exact bytes produced by the build."""

import base64
import io
import json
import os
import shutil
import tempfile
import threading
import traceback
import unittest
from contextlib import contextmanager
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from PIL import Image
from selenium import webdriver
from selenium.webdriver.chrome.service import Service
from selenium.webdriver.common.action_chains import ActionChains
from selenium.webdriver.common.by import By
from selenium.webdriver.support.expected_conditions import alert_is_present
from selenium.webdriver.support.ui import Select, WebDriverWait


HERE = Path(__file__).resolve().parent
FIXTURES = HERE / "fixtures"
DIST = Path(os.environ.get("E2E_DIST", HERE.parents[1] / "dist")).resolve()
TIMEOUT = float(os.environ.get("E2E_TIMEOUT", "8"))


class PagesHandler(SimpleHTTPRequestHandler):
    def handle(self):
        try:
            super().handle()
        except (BrokenPipeError, ConnectionResetError):
            # Chrome closes speculative loopback connections on reload.
            pass

    def do_GET(self):
        if not self.path.startswith("/image_splice/"):
            self.send_error(404)
            return
        self.path = self.path.removeprefix("/image_splice")
        super().do_GET()

    def log_message(self, *args):
        pass


@contextmanager
def site(handler_class=PagesHandler):
    if not (DIST / "index.html").is_file():
        raise FileNotFoundError(f"Missing {DIST}/index.html. Run npm run verify first.")

    def handler(*args):
        return handler_class(*args, directory=str(DIST))

    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield f"http://127.0.0.1:{server.server_port}/image_splice/"
        finally:
            server.shutdown()
            thread.join()


# Chromium supplies ClipboardItem in secure contexts, including loopback HTTP.
# Capture its actual PNG bytes without reading or writing the user's clipboard.
CLIPBOARD = """
window.clipboardProbe = {writes: [], attempts: 0, reject: false};
Object.defineProperty(navigator, "clipboard", {value: {
  async write(items) {
    clipboardProbe.attempts++;
    if (clipboardProbe.reject) throw new DOMException("Denied", "NotAllowedError");
    const reader = new FileReader();
    const blob = await items[0].getType("image/png");
    await new Promise((resolve, reject) => {
      reader.onload = () => { clipboardProbe.writes.push(reader.result); resolve(); };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }
}});
"""


def decode(url):
    return Image.open(io.BytesIO(base64.b64decode(url.split(",", 1)[1]))).convert("RGBA")


def image_url(image):
    out = io.BytesIO()
    image.save(out, "PNG")
    return "data:image/png;base64," + base64.b64encode(out.getvalue()).decode("ascii")


class Evidence(unittest.TextTestResult):
    """Capture failures before unittest cleanups close the relevant session."""

    def addError(self, test, err):
        self.capture(test, err)
        super().addError(test, err)

    def addFailure(self, test, err):
        self.capture(test, err)
        super().addFailure(test, err)

    def capture(self, test, err):
        root = os.getenv("E2E_ARTIFACTS") or tempfile.mkdtemp(prefix="splice-e2e-failure-")
        out = Path(root) / test.id().split(".")[-1]
        out.mkdir(parents=True, exist_ok=True)
        print(f"\nFailure artifacts: {out.resolve()}", flush=True)
        (out / "exception.txt").write_text("".join(traceback.format_exception(*err)), encoding="utf-8")
        try:
            if hasattr(test, "files"):
                shutil.copytree(test.files, out / "files", dirs_exist_ok=True)
            if hasattr(test, "driver"):
                test.driver.save_screenshot(str(out / "screen.png"))
                state = test.js("""const c = document.querySelector("canvas");
                    return {canvas: c && [c.width,c.height], text: document.body.innerText};""")
                state.update(logs=test.logs + test.driver.get_log("browser"),
                             browser=test.driver.capabilities["browserVersion"])
                (out / "browser.json").write_text(json.dumps(state, indent=2), encoding="utf-8")
        except Exception as error:
            print(f"Cannot collect all failure evidence: {error}", flush=True)


class BrowserTest(unittest.TestCase):
    handler = PagesHandler
    headless = True
    clipboard_probe = CLIPBOARD

    @classmethod
    def setUpClass(cls):
        cls.url = cls.enterClassContext(site(cls.handler))

    def setUp(self):
        self.files = Path(self.enterContext(tempfile.TemporaryDirectory(prefix="splice-inputs-")))
        self.output = self.files / "downloads"
        self.output.mkdir()
        self.logs = []
        options = webdriver.ChromeOptions()
        if os.getenv("CHROME_BIN"):
            options.binary_location = os.environ["CHROME_BIN"]
        if self.headless:
            options.add_argument("--headless=new")
        options.add_argument("--window-size=1600,1300")
        options.add_argument("--disable-background-networking")
        options.add_argument("--disable-dev-shm-usage")
        options.add_argument("--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1")
        options.set_capability("goog:loggingPrefs", {"browser": "ALL"})
        options.add_experimental_option("prefs", {
            "download.default_directory": str(self.output),
            "download.prompt_for_download": False,
            "profile.default_content_setting_values.automatic_downloads": 1,
            "intl.accept_languages": "en-US,en",
        })
        # ChromeDriver creates a separate temporary user profile per new session.
        self.driver = webdriver.Chrome(service=Service(os.getenv("CHROMEDRIVER")), options=options)
        self.addCleanup(self.driver.quit)
        self.wait = WebDriverWait(self.driver, TIMEOUT, poll_frequency=0.05)
        self.navigate()

    def navigate(self):
        self.cdp("Network.enable")
        self.cdp("Network.setBlockedURLs", urls=["https://*", "wss://*", "ws://*"])
        if self.clipboard_probe:
            self.cdp("Page.addScriptToEvaluateOnNewDocument", source=self.clipboard_probe)
        self.driver.get(self.url)
        self.wait.until(lambda d: self.el("btnEmptyDemo").is_displayed())

    def tearDown(self):
        self.logs.extend(self.driver.get_log("browser"))
        errors = [log for log in self.logs
                  if log["level"] == "SEVERE" and log["source"] == "javascript"]
        self.assertEqual(errors, [])

    def cdp(self, method, **args):
        return self.driver.execute_cdp_cmd(method, args)

    def js(self, source, *args):
        return self.driver.execute_script(source, *args)

    def el(self, name):
        return self.driver.find_element(By.ID, name)

    def css(self, selector):
        return self.driver.find_element(By.CSS_SELECTOR, selector)

    def click(self, name):
        self.wait.until(lambda d: self.el(name).is_enabled() and self.el(name).is_displayed(),
                        f"{name} must be visible and enabled")
        self.el(name).click()

    def frame(self):
        self.driver.execute_async_script("""
            const done = arguments[0];
            requestAnimationFrame(() => requestAnimationFrame(() => done(true)));""")

    def size(self, w, h):
        self.wait.until(lambda d: self.js("""
            const c = document.getElementById("mainCanvas");
            return !c.hidden && c.width === arguments[0] && c.height === arguments[1];""", w, h),
            f"Expected a visible {w}x{h} canvas")
        self.frame()

    def upload(self, path):
        self.el("v2FileInput").send_keys(str(path.resolve()))

    def load(self, image):
        path = self.files / "base.png"
        image.save(path)
        self.upload(path)
        self.size(*image.size)

    def upload_project(self, document):
        path = self.files / "input.isplice.json"
        path.write_text(json.dumps(document), encoding="utf-8")
        self.upload(path)

    def download(self, button="btnSave", suffix=".png"):
        before = set(self.output.glob(f"*{suffix}"))
        self.click(button)
        return self.wait.until(
            lambda d: next((file for file in self.output.glob(f"*{suffix}")
                            if file not in before and file.stat().st_size), False),
            f"No new {suffix} file in {self.output}")

    def png(self):
        with Image.open(self.download()) as image:
            self.assertEqual(image.format, "PNG")
            return image.convert("RGBA")

    def project_path(self):
        self.click("btnV2ExportMore")
        return self.download("btnV2ExportProject", ".isplice.json")

    def project(self):
        return json.loads(self.project_path().read_text(encoding="utf-8"))

    def clipboard(self, index=0):
        url = self.wait.until(lambda d: self.js(
            "return clipboardProbe.writes[arguments[0]] || null", index))
        return decode(url)

    def keys(self, *keys):
        ActionChains(self.driver).send_keys(*keys).perform()
        self.frame()

    def drag(self, start, end, modifier=None):
        # Coordinates are CSS offsets from the full canvas, even when partially scrolled.
        x, y = self.js("""const r = arguments[0].getBoundingClientRect();
                          return [Math.round(r.left), Math.round(r.top)];""", self.el("mainCanvas"))
        chain = ActionChains(self.driver, duration=40)
        if modifier:
            chain.key_down(modifier)
        chain.w3c_actions.pointer_action.move_to_location(x + start[0], y + start[1])
        chain.click_and_hold()
        chain.w3c_actions.pointer_action.move_to_location(x + end[0], y + end[1])
        chain.release()
        if modifier:
            chain.key_up(modifier)
        chain.perform()
        self.frame()

    def select(self, name, value):
        Select(self.el(name)).select_by_value(value)
        # Native form fields own their keyboard shortcuts until focus leaves.
        self.js("arguments[0].blur()", self.el(name))

    def tab(self, index):
        self.css(f".v2-tab:nth-child({index})").click()
        self.frame()

    def save_draft(self, title):
        self.click("btnV2SaveDraft")
        alert = self.wait.until(alert_is_present())
        if title is None:
            alert.dismiss()
        else:
            alert.send_keys(title)
            alert.accept()
        self.frame()

    def open_draft(self):
        self.click("btnV2Drafts")
        self.wait.until(lambda d: self.js("""
            const root = document.getElementById("v2DraftsDrawer");
            return !!root.querySelector('[data-act="load"]') && root.getAnimations().length === 0;
        """))
        self.css('[data-act="load"]').click()

    def drafts(self, legacy=None):
        # Read committed rows independently of the app's memory fallback.
        result = self.driver.execute_async_script("""
            const [legacy, done] = arguments;
            const req = indexedDB.open("ImageSpliceWorkbenchDB", 1);
            req.onupgradeneeded = () => {
              const s = req.result.createObjectStore("projects", {keyPath: "id"});
              s.createIndex("updatedAt", "updatedAt");
            };
            req.onerror = () => done(String(req.error));
            req.onsuccess = () => {
              const db = req.result;
              const tx = db.transaction("projects", legacy ? "readwrite" : "readonly");
              const s = tx.objectStore("projects");
              if (legacy) s.put(legacy);
              const rows = s.getAll();
              tx.oncomplete = () => { db.close(); done(rows.result); };
              tx.onabort = () => { db.close(); done(String(tx.error)); };
            };""", legacy)
        self.assertIsInstance(result, list)
        return result
