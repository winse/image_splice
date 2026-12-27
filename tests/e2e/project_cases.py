"""Round-trip tests for v2 project files and local drafts."""

from PIL import Image
from selenium.webdriver.common.keys import Keys

from browser import BrowserTest, decode, image_url


class ProjectCases(BrowserTest):
    def test_layers_survive_two_tabs_and_reopen(self):
        base = Image.new("RGBA", (400, 240), "white")

        def make_layer(n):
            rgba = (20 + 40 * (n % 5), 40 + 48 * (n // 5), 110, 255)
            tile = Image.new("RGBA", (36, 36), rgba)
            tile.paste((0, 0, 0, 0), (0, 0, 6, 6))
            return tile

        def check(numbers):
            result = self.png()
            doc = self.project()
            self.assertEqual([o["id"] for o in doc["overlays"]], [f"test-{n}" for n in numbers])
            for n, layer in zip(numbers, doc["overlays"]):
                tile = make_layer(n)
                self.assertEqual(decode(layer["dataUrl"]), tile)
                x, y = 10 + (n % 8) * 48, 20 + (n // 8) * 60
                self.assertEqual(result.getpixel((x + 2, y + 2)), (255, 255, 255, 255))
                self.assertEqual(result.getpixel((x + 18, y + 18)), tile.getpixel((18, 18)))
            return doc

        groups = ([16], range(16))
        for index, numbers in enumerate(groups):
            if index:
                self.click("btnV2AddTab")
            self.upload_project({
                "schemaVersion": 2, "canvas": {"width": 400, "height": 240},
                "baseImageDataUrl": image_url(base), "annotations": [],
                "overlays": [
                    {"id": f"test-{n}", "dataUrl": image_url(make_layer(n)),
                     "x": 10 + (n % 8) * 48, "y": 20 + (n // 8) * 60,
                     "width": 36, "height": 36}
                    for n in numbers
                ],
            })
            self.size(400, 240)
        for index, numbers in enumerate(groups, 1):
            self.tab(index)
            saved = check(numbers)
            self.click("btnV2AddTab")
            self.upload_project(saved)
            self.size(400, 240)
            check(numbers)

        # Check the actual lossy downloads after rotating all sixteen layers.
        self.click("btnRotateR")
        self.size(240, 400)
        for fmt, suffix in (("JPEG", ".jpg"), ("WEBP", ".webp")):
            self.click("btnV2ExportMore")
            self.select("v2ExportFormat", "image/" + fmt.lower())
            with Image.open(self.download("btnV2ExportDownload", suffix)) as out:
                self.assertEqual((out.format, out.size), (fmt, (240, 400)))
                rgb = out.convert("RGB")
                for n in range(16):
                    x, y = 28 + (n % 8) * 48, 38 + (n // 8) * 60
                    actual = rgb.getpixel((239 - y, x))
                    expected = make_layer(n).getpixel((18, 18))
                    self.assertLess(max(abs(a - b) for a, b in zip(actual, expected)), 12, (n, fmt))

    def test_expanded_canvas_round_trip(self):
        # User-provided white and transparent borders are both permanent.
        base = Image.new("RGBA", (400, 240), "white")
        base.paste((0, 0, 0, 0), (280, 0, 400, 240))
        base.paste("teal", (25, 35, 70, 50))
        self.load(base)
        layer = self.files / "layer.png"
        Image.new("RGBA", (32, 32), "purple").save(layer)
        self.upload(layer)
        self.wait.until(lambda d: self.el("btnUndo").is_enabled())
        self.drag((200, 120), (394, 234))
        self.size(410, 250)
        expanded = self.png()
        self.assertEqual(expanded.getpixel((409, 249)), (128, 0, 128, 255))
        doc = self.project()
        self.assertEqual(doc["documentBounds"], {"width": 400, "height": 240})
        self.save_draft("Expanded")
        self.wait.until(lambda d: self.drafts())

        for source in ("project", "draft"):
            self.driver.refresh()
            if source == "project":
                self.upload_project(doc)
            else:
                self.open_draft()
            self.size(410, 250)
            self.assertEqual(self.png(), expanded)
            self.drag((394, 234), (200, 120))
            self.size(400, 240)
            self.keys(Keys.DELETE)
            self.wait.until(lambda d: not self.el("btnQuickDelete").is_displayed())
            self.assertEqual(self.png(), base)
            self.click("btnUndo")
            self.wait.until(lambda d: self.el("btnRedo").is_enabled())
            self.assertEqual(self.png().getpixel((200, 120)), (128, 0, 128, 255))
            self.click("btnUndo")
            self.size(410, 250)
            self.assertEqual(self.png(), expanded)

        # An old v2 file with no expansion metadata owns the complete bitmap.
        self.driver.refresh()
        del doc["documentBounds"]
        self.upload_project(doc)
        self.size(410, 250)
        self.drag((394, 234), (200, 120))
        self.keys(Keys.DELETE)
        padded = Image.new("RGBA", (410, 250), "white")
        padded.paste(base, (0, 0))
        self.assertEqual(self.png(), padded)

        # Bogus metadata must not make actual bitmap content disposable.
        self.driver.refresh()
        doc["documentBounds"] = {"width": 400, "height": 240}
        padded.putpixel((409, 249), (10, 20, 30, 255))
        doc["baseImageDataUrl"] = image_url(padded)
        self.upload_project(doc)
        self.size(410, 250)
        self.drag((394, 234), (200, 120))
        self.keys(Keys.DELETE)
        self.assertEqual(self.png(), padded)

    def test_unsupported_mosaic_does_not_replace_an_open_project(self):
        original = Image.new("RGBA", (180, 130), "teal")
        self.load(original)
        self.click("btnRotateR")
        self.size(130, 180)
        self.upload_project({
            "schemaVersion": 2, "canvas": {"width": 180, "height": 130},
            "baseImageDataUrl": image_url(original),
            "annotations": [
                {"type": "number", "pos": {"x": 30, "y": 20}, "val": 1},
                {"type": "mosaic", "rect": {"x": 10, "y": 10, "w": 50, "h": 30}},
            ],
        })
        self.wait.until(lambda d: "mosaic" in self.el("toastContainer").text.lower())
        self.assertIn("2", self.el("toastContainer").text)
        self.assertEqual(len(self.driver.find_elements("css selector", ".v2-tab")), 1)
        self.assertEqual(self.png(), original.transpose(Image.Transpose.ROTATE_270))
        self.click("btnUndo")
        self.size(180, 130)
        self.assertEqual(self.png(), original)
