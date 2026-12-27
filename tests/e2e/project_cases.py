"""Round-trip tests for v2 project files and local drafts."""

from PIL import Image
from selenium.webdriver.common.action_chains import ActionChains
from selenium.webdriver.common.keys import Keys

from browser import BrowserTest, decode, image_url


class ProjectCases(BrowserTest):
    def test_annotation_ids_and_property_history(self):
        base = Image.new("RGBA", (280, 200), "teal")
        self.upload_project({
            "schemaVersion": 2, "canvas": {"width": 280, "height": 200},
            "baseImageDataUrl": image_url(base), "numberCounter": 2,
            "annotations": [
                {"type": "number", "id": "ann_1", "val": 1, "size": 22,
                 "color": "#ff0000", "pos": {"x": 50, "y": 40}},
            ],
        })
        self.size(280, 200)
        self.click("btnNumber")
        self.drag((150, 90), (150, 90))
        first, second = self.project()["annotations"]
        self.assertEqual(first["id"], "ann_1")
        self.assertNotEqual(second["id"], first["id"])
        self.assertEqual(second["val"], 2)

        # Select the first number before replacing all geometry objects.
        self.click("btnSelect")
        self.drag((50, 40), (50, 40))
        self.click("btnRotateR")
        self.size(200, 280)
        self.assertTrue(self.el("btnQuickDelete").is_displayed())
        field = self.el("numberAnnotationInput")
        self.assertEqual(field.get_property("value"), "1")
        field.send_keys(Keys.CONTROL, "a", Keys.NULL, "4", "2", Keys.TAB)
        self.assertEqual([a["val"] for a in self.project()["annotations"]], [42, 2])
        self.click("btnUndo")
        self.wait.until(lambda d: self.el("btnRedo").is_enabled())
        self.assertEqual(field.get_property("value"), "1")
        self.assertEqual([a["val"] for a in self.project()["annotations"]], [1, 2])
        self.click("btnRedo")
        self.wait.until(lambda d: field.get_property("value") == "42")
        self.keys(Keys.DELETE)
        self.assertEqual([a["id"] for a in self.project()["annotations"]], [second["id"]])

    def test_duplicate_layer_ids_and_selection_after_transform(self):
        base = Image.new("RGBA", (280, 200), "teal")
        layer = Image.new("RGBA", (40, 28), "purple")
        self.upload_project({
            "schemaVersion": 2, "canvas": {"width": 280, "height": 200},
            "baseImageDataUrl": image_url(base), "annotations": [],
            "overlays": [
                {"x": 20 + 70*i, "y": 30, "dataUrl": image_url(layer), **identity}
                for i, identity in enumerate(({}, {"id": "layer_4"}, {"id": "layer_4"}))
            ],
        })
        self.size(280, 200)
        ids = [o["id"] for o in self.project()["overlays"]]
        self.assertEqual(ids[1], "layer_4")
        self.assertEqual(len(set(ids)), 3)
        self.drag((180, 44), (180, 44))
        self.click("btnRotateR")
        self.size(200, 280)
        self.click("btnV2AddTab")
        self.tab(1)
        self.click("btnV2Copy")
        self.assertEqual(self.clipboard(), layer.transpose(Image.Transpose.ROTATE_270))
        for _ in range(2):
            ActionChains(self.driver).key_down(Keys.CONTROL).send_keys("x").key_up(Keys.CONTROL).perform()
            self.wait.until(lambda d: not self.el("btnQuickDelete").is_displayed())
        self.assertEqual(self.js("return clipboardProbe.attempts"), 2)
        self.assertFalse(self.el("btnQuickDelete").is_displayed())
        self.assertEqual([o["id"] for o in self.project()["overlays"]], ids[:2])
        self.click("btnUndo")
        self.wait.until(lambda d: self.el("btnRedo").is_enabled())
        self.assertEqual([o["id"] for o in self.project()["overlays"]], ids)
        self.assertTrue(self.el("btnQuickDelete").is_displayed())
        self.click("btnRedo")
        self.wait.until(lambda d: not self.el("btnRedo").is_enabled())
        self.assertFalse(self.el("btnQuickDelete").is_displayed())
        self.assertEqual([o["id"] for o in self.project()["overlays"]], ids[:2])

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
            self.click("btnSelect")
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
        self.click("btnSelect")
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
