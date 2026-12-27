"""Clipboard recovery tests on the built page, isolated from the OS clipboard."""

from PIL import Image
from selenium.webdriver.common.keys import Keys

from browser import BrowserTest, image_url


def stripes():
    picture = Image.new("RGBA", (160, 120))
    picture.putdata([(x, y, 87, 255) for y in range(120) for x in range(160)])
    return picture


class ClipboardRecovery(BrowserTest):
    def pause_decode(self):
        # Hold one browser decode, leaving imports, downloads and later copies free.
        self.js("""
            window.releaseCandidate = null;
            const decode = HTMLImageElement.prototype.decode;
            HTMLImageElement.prototype.decode = function () {
              HTMLImageElement.prototype.decode = decode;
              return decode.call(this).then(() => new Promise(resolve => {
                window.releaseCandidate = resolve;
              }));
            };""")
        self.click("btnV2Cut")
        self.wait.until(lambda d: self.js("return !!window.releaseCandidate"))

    def test_invalid_candidate_preserves_both_copies(self):
        original = stripes()
        self.load(original)
        self.drag((40, 10), (40, 30))
        self.click("btnV2Copy")
        previous = original.crop((0, 10, 160, 30))
        self.assertEqual(self.clipboard(), previous)
        self.drag((40, 50), (40, 90))
        for button, bad in [
            ("btnV2Cut", "data:image/png;base64,bm90IHJlYWxseSBhIFBORw=="),
            # Correct signature and trailer, no decodable image.
            ("btnV2Copy", "data:image/png;base64,iVBORw0KGgoAAAAASUVORK5CYII="),
            ("btnV2Copy", image_url(Image.new("RGBA", (1, 1), "blue"))),
            ("btnV2Cut", image_url(Image.new("RGBA", (160, 40), "red"))),
        ]:
            self.js("""
                document.getElementById('toastContainer').replaceChildren();
                window.originalEncode = HTMLCanvasElement.prototype.toDataURL;
                HTMLCanvasElement.prototype.toDataURL = () => arguments[0];""", bad)
            try:
                self.click(button)
                self.wait.until(lambda d: self.js("return !!document.querySelector('.toast')"))
            finally:
                self.js("HTMLCanvasElement.prototype.toDataURL = window.originalEncode")
            self.assertTrue(self.el("btnQuickDelete").is_displayed())
            self.assertFalse(self.el("btnUndo").is_enabled())
            self.assertEqual(self.js("return clipboardProbe.writes.length"), 1)
            self.assertEqual(self.png(), original)
        self.click("btnV2AddTab")
        self.click("btnV2PasteLocal")
        self.size(*previous.size)
        self.assertEqual(self.png(), previous)
        self.tab(1)
        self.keys(Keys.DELETE)
        self.size(160, 80)
        self.assertEqual(self.png().getpixel((10, 50)), original.getpixel((10, 90)))

    def test_stale_cut_cannot_remove_or_publish(self):
        original = stripes()
        self.load(original)
        self.drag((40, 10), (40, 30))
        self.pause_decode()
        self.drag((40, 50), (40, 90))
        self.js("releaseCandidate()")
        self.frame()
        self.assertFalse(self.el("btnUndo").is_enabled())
        self.assertEqual(self.js("return clipboardProbe.writes.length"), 0)
        self.pause_decode()
        self.select("v2SeamStyle", "dashed")
        self.js("releaseCandidate()")
        self.frame()
        self.assertFalse(self.el("btnUndo").is_enabled())
        self.assertEqual(self.js("return clipboardProbe.writes.length"), 0)
        self.pause_decode()
        self.click("btnV2Copy")
        expected = original.crop((0, 50, 160, 90))
        self.assertEqual(self.clipboard(), expected)
        self.js("releaseCandidate()")
        self.frame()
        self.assertEqual(self.js("return clipboardProbe.writes.length"), 1)
        self.assertFalse(self.el("btnUndo").is_enabled())
        self.assertEqual(self.png(), original)
        self.click("btnV2AddTab")
        self.click("btnV2PasteLocal")
        self.size(*expected.size)
        self.assertEqual(self.png(), expected)

    def test_delayed_multistrip_cut_commits_once_to_origin(self):
        original = stripes()
        self.load(original)
        self.drag((40, 50), (40, 90))
        self.drag((40, 10), (40, 30), Keys.CONTROL)
        self.pause_decode()
        self.click("btnV2AddTab")
        other = Image.new("RGBA", (140, 100), "green")
        self.load(other)
        self.click("btnFreehand")
        self.drag((30, 20), (60, 60))
        expected_other = self.png()
        self.assertNotEqual(expected_other, other)
        self.js("releaseCandidate()")
        expected = Image.new("RGBA", (160, 60))
        expected.paste(original.crop((0, 10, 160, 30)))
        expected.paste(original.crop((0, 50, 160, 90)), (0, 20))
        self.assertEqual(self.clipboard(), expected)
        self.assertEqual(self.png(), expected_other)
        self.click("btnUndo")
        self.wait.until(lambda d: self.el("btnRedo").is_enabled())
        self.assertEqual(self.png(), other)
        self.click("btnV2AddTab")
        self.click("btnV2PasteLocal")
        self.size(*expected.size)
        self.assertEqual(self.png(), expected)
        self.tab(1)
        self.size(160, 60)
        self.assertEqual(self.png().getpixel((10, 30)), original.getpixel((10, 90)))
        self.click("btnUndo")
        self.size(*original.size)
        self.assertFalse(self.el("btnUndo").is_enabled())
        self.assertEqual(self.png(), original)
