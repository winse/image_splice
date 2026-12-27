"""Round-trip tests for v2 project files and local drafts."""

from PIL import Image

from browser import BrowserTest, image_url


class ProjectCases(BrowserTest):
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
