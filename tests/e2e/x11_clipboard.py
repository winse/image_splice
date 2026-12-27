"""Linux-only native PNG clipboard tests. Each class owns a private X11 server."""

import io
import os
import subprocess
import unittest
from unittest.mock import patch

from PIL import Image
from selenium.webdriver.common.action_chains import ActionChains
from selenium.webdriver.common.keys import Keys

from browser import BrowserTest, Evidence, PagesHandler, image_url


XCLIP = ["xclip", "-selection", "clipboard", "-target", "image/png"]


def stop(process):
    if process.poll() is None:
        process.terminate()
    process.wait(timeout=5)


def read_png():
    result = subprocess.run([*XCLIP, "-out"], capture_output=True, timeout=4)
    if result.returncode or not result.stdout:
        return None
    with Image.open(io.BytesIO(result.stdout)) as image:
        return image.convert("RGBA")


class DenyWrites(PagesHandler):
    def end_headers(self):
        self.send_header("Permissions-Policy", "clipboard-write=()")
        super().end_headers()


class NativeClipboard(BrowserTest):
    headless = False
    clipboard_probe = None

    @classmethod
    def setUpClass(cls):
        # Allocate a fresh display. Never fall back to the desktop's clipboard.
        server = subprocess.Popen(["Xvfb", "-displayfd", "1", "-screen", "0", "1680x1400x24",
                                   "-nolisten", "tcp", "-noreset"], stdout=subprocess.PIPE)
        cls.addClassCleanup(server.stdout.close)
        cls.addClassCleanup(stop, server)
        display = server.stdout.readline().strip()
        if not display.isdigit() or server.poll() is not None:
            raise RuntimeError("Cannot start isolated Xvfb display")
        cls.enterClassContext(patch.dict(os.environ, {
            "DISPLAY": ":" + display.decode("ascii"), "WAYLAND_DISPLAY": "", "XDG_SESSION_TYPE": "x11"
        }))
        super().setUpClass()

    def system_paste(self, expected):
        self.click("btnV2AddTab")
        ActionChains(self.driver).key_down(Keys.CONTROL).send_keys("v").key_up(Keys.CONTROL).perform()
        self.size(*expected.size)
        self.assertEqual(self.png(), expected)


class RoundTrip(NativeClipboard):
    def test_chrome_to_xclip_and_back(self):
        image = Image.new("RGBA", (128, 96), (20, 35, 240, 255))
        image.putpixel((10, 20), (0, 0, 0, 0))
        image.putpixel((48, 72), (255, 0, 0, 255))
        self.load(image)
        self.click("btnV2Copy")
        self.wait.until(lambda d: read_png() == image)
        self.system_paste(image)

    def test_invalid_cut_does_not_replace_native_png(self):
        # Permission is granted. A valid but incorrect PNG must reject the
        # pending ClipboardItem without clearing a previous native selection.
        red = Image.new("RGBA", (96, 80), "red")
        self.load(red)
        self.click("btnV2Copy")
        self.wait.until(lambda d: read_png() == red)
        self.click("btnV2AddTab")
        blue = Image.new("RGBA", (180, 160), "blue")
        self.load(blue)
        self.drag((50, 40), (50, 90))
        self.js("""
            const write = navigator.clipboard.write.bind(navigator.clipboard);
            navigator.clipboard.write = async items => {
              try { await write(items); window.writeResult = 'accepted'; }
              catch (e) { window.writeResult = 'rejected'; throw e; }
            };
            window.originalEncode = HTMLCanvasElement.prototype.toDataURL;
            HTMLCanvasElement.prototype.toDataURL = () => arguments[0];""",
            image_url(Image.new("RGBA", (180, 50), "green")))
        try:
            self.click("btnV2Cut")
            self.wait.until(lambda d: self.js("return window.writeResult"))
        finally:
            self.js("HTMLCanvasElement.prototype.toDataURL = window.originalEncode")
        self.assertEqual(self.js("return window.writeResult"), "rejected")
        self.assertEqual(read_png(), red)
        self.assertFalse(self.el("btnUndo").is_enabled())
        self.assertEqual(self.png(), blue)
        self.click("btnV2AddTab")
        self.click("btnV2PasteLocal")
        self.size(*red.size)
        self.assertEqual(self.png(), red)


class RejectedWrite(NativeClipboard):
    handler = DenyWrites

    def test_cut_preserves_external_clipboard(self):
        red = Image.new("RGBA", (74, 48), "red")
        path = self.files / "red.png"
        red.save(path)
        owner = subprocess.Popen([*XCLIP, "-in", "-quiet", str(path)], stderr=subprocess.DEVNULL)
        self.addCleanup(stop, owner)
        self.wait.until(lambda d: read_png() == red)

        blue = Image.new("RGBA", (180, 160), "blue")
        self.load(blue)
        self.assertFalse(self.js("return document.featurePolicy.allowsFeature('clipboard-write')"))
        self.drag((50, 40), (50, 90))
        self.click("btnV2Cut")
        self.size(180, 110)
        self.click("btnV2AddTab")
        self.click("btnV2PasteLocal")
        self.size(180, 50)
        self.assertEqual(self.png(), blue.crop((0, 40, 180, 90)))
        self.assertEqual(read_png(), red)
        self.system_paste(red)
        self.tab(1)
        self.click("btnUndo")
        self.size(*blue.size)
        self.assertEqual(self.png(), blue)


if __name__ == "__main__":
    unittest.main(testRunner=unittest.TextTestRunner(verbosity=2, resultclass=Evidence))
