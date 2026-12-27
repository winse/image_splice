"""Inspector edits, language changes and touch interactions on the built page."""

import unittest

from PIL import Image
from selenium.webdriver.common.action_chains import ActionChains
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.support.expected_conditions import alert_is_present

from browser import BrowserTest, Evidence, image_url


class Interaction(BrowserTest):
    def test_next_number_is_an_unsaved_edit(self):
        self.load(Image.new("RGBA", (260, 160), "white"))
        self.save_draft("Numbering")
        initial = self.wait.until(lambda d: self.drafts())
        self.click("btnNumber")
        field = self.el("numberAnnotationInput")
        self.wait.until(lambda d: field.is_displayed())
        field.send_keys(Keys.CONTROL, "a", Keys.NULL, "42", Keys.TAB)
        self.frame()
        self.assertIn("is-dirty", self.css(".v2-tab.active").get_attribute("class"))
        self.css(".v2-tab.active .v2-tab-close").click()
        self.wait.until(alert_is_present()).dismiss()
        self.assertEqual(self.drafts(), initial)
        self.assertEqual(self.project()["numberCounter"], 42)
        self.click("btnUndo")
        self.wait.until(lambda d: field.get_property("value") == "1")
        self.click("btnRedo")
        self.wait.until(lambda d: field.get_property("value") == "42")
        self.save_draft("Numbering")
        self.wait.until(lambda d: self.drafts()[0]["payload"]["numberCounter"] == 42)
        self.driver.refresh()
        self.open_draft()
        self.size(260, 160)
        self.assertEqual(self.project()["numberCounter"], 42)

    def test_reverting_a_property_preserves_redo(self):
        self.load(Image.new("RGBA", (260, 160), "white"))
        self.click("btnNumber")
        self.wait.until(lambda d: self.el("numberAnnotationInput").is_displayed())
        first, second = (60, 60), (180, 60)
        self.drag(first, first)
        self.drag(second, second)
        self.click("btnUndo")
        self.wait.until(lambda d: self.el("btnRedo").is_enabled())
        self.save_draft("One mark")
        self.wait.until(lambda d: self.js("return !!document.querySelector('.v2-tab.active:not(.is-dirty)')"))
        self.drag(first, first)

        def edit(*values):
            self.js("""
                const [field, values] = arguments;
                field.focus();
                for (const value of values) {
                    field.value = value;
                    field.dispatchEvent(new Event("input", {bubbles:true}));
                }
                field.dispatchEvent(new Event("change", {bubbles:true}));
                field.blur();
            """, self.el("numberAnnotationInput"), values)
            self.frame()

        edit(7, 12, 1)
        self.assertTrue(self.el("btnRedo").is_enabled())
        self.assertNotIn("is-dirty", self.css(".v2-tab.active").get_attribute("class"))
        self.click("btnRedo")
        self.wait.until(lambda d: not self.el("btnRedo").is_enabled())
        self.assertEqual([a["val"] for a in self.project()["annotations"]], [1, 2])
        self.drag(first, first)
        edit(5, 6, 8)
        self.assertEqual([a["val"] for a in self.project()["annotations"]], [8, 2])
        self.click("btnUndo")
        self.wait.until(lambda d: self.el("btnRedo").is_enabled())
        self.assertEqual([a["val"] for a in self.project()["annotations"]], [1, 2])
        self.click("btnUndo")
        self.frame()
        self.assertEqual([a["val"] for a in self.project()["annotations"]], [1])
        self.click("btnUndo")
        self.wait.until(lambda d: not self.el("btnUndo").is_enabled())
        self.assertEqual(self.project()["annotations"], [])

    def test_language_updates_inactive_defaults_and_preserves_user_text(self):
        original = Image.new("RGBA", (260, 160), "white")
        self.assertEqual(self.el("btnEmptyDemo").text, "Load Sample Long Screenshot")
        self.load(original)
        self.click("btnText")
        field = self.el("textAnnotationInput")
        self.wait.until(lambda d: field.is_displayed())
        self.assertEqual(field.get_property("value"), "Text")
        self.click("btnV2AddTab")
        self.load(original)
        ActionChains(self.driver).double_click(self.css(".v2-tab.active .v2-tab-title")).perform()
        prompt = self.wait.until(alert_is_present())
        prompt.send_keys("My page")
        prompt.accept()
        self.click("btnText")
        self.wait.until(lambda d: field.is_displayed())
        # Typed text may be identical to the previous language's default.
        field.send_keys(Keys.CONTROL, "a", Keys.NULL, "Text", Keys.TAB)
        self.drag((80, 80), (80, 80))
        self.click("btnV2Lang")
        self.assertEqual(self.css(".v2-tab.active .v2-tab-title").text, "My page")
        self.assertEqual(field.get_property("value"), "Text")
        self.assertEqual(self.project()["annotations"][0]["val"], "Text")
        self.tab(1)
        self.assertEqual(self.css(".v2-tab.active .v2-tab-title").text, "图片 1")
        self.assertEqual(field.get_property("value"), "文字内容")
        self.assertIn("点击放置文字", self.el("metrics").text)
        self.assertIn("文字", self.el("btnText").get_dom_attribute("title"))
        self.assertIn("草稿", self.el("v2DraftsDrawer").get_dom_attribute("aria-label"))
        self.drag((80, 80), (80, 80))
        self.click("btnV2Lang")
        self.assertEqual(field.get_property("value"), "Text")
        self.assertEqual(self.project()["annotations"][0]["val"], "文字内容")
        self.assertIn("Click to place text", self.el("metrics").text)
        self.assertIn("Text", self.el("btnText").get_dom_attribute("title"))
        self.assertIn("Drafts", self.el("v2DraftsDrawer").get_dom_attribute("aria-label"))

    def test_localized_project_errors(self):
        original = Image.new("RGBA", (260, 160), "white")
        self.load(original)
        invalid = {"schemaVersion": 2, "canvas": {"width": 260, "height": 160},
                   "baseImageDataUrl": image_url(original), "annotations": [{}, {}]}
        for language, label, version, reason in (
            ("zh", "无法打开工程", "不支持工程版本 19", "第 1 个标注无效"),
            ("en", "Could not open project", "Unsupported project version 19", "Invalid annotation 1"),
        ):
            self.click("btnV2Lang")
            self.assertTrue(self.js("return document.documentElement.lang").startswith(language))
            for payload, detail in (({"schemaVersion": 19}, version), (invalid, reason)):
                self.upload_project(payload)
                self.wait.until(lambda d: self.js(
                    "return document.querySelector('#toastContainer .toast:last-child')?.textContent"
                ) == f"{label} · {detail}", f"Expected localized error for {detail}")
        self.click("btnV2Copy")
        self.assertEqual(self.clipboard(), original)

    def touch_screen(self, width=390):
        self.cdp("Emulation.setTouchEmulationEnabled", enabled=True, maxTouchPoints=1)
        self.cdp("Emulation.setDeviceMetricsOverride", width=width, height=844,
                 deviceScaleFactor=1, mobile=True)
        self.frame()

    def finger(self, event, point=None):
        points = [{"x": point[0], "y": point[1], "id": 1}] if point else []
        self.cdp("Input.dispatchTouchEvent", type=event, touchPoints=points)
        self.frame()

    def tap(self, selector):
        self.wait.until(lambda d: self.css(selector).is_displayed() and self.css(selector).is_enabled())
        point = self.js("""const r = arguments[0].getBoundingClientRect();
                           return [r.left + r.width / 2, r.top + r.height / 2]""", self.css(selector))
        self.finger("touchStart", point)
        self.finger("touchEnd")

    def swipe(self, start, end, release=True):
        self.finger("touchStart", start)
        for step in range(1, 7):
            self.finger("touchMove", tuple(a + (b - a) * step / 6 for a, b in zip(start, end)))
        if release:
            self.finger("touchEnd")

    def test_touch_opens_import_at_all_widths(self):
        # Intercept the OS picker. Check that a trusted tap reaches the actual
        # file input with user activation, then supply the selected test file.
        self.cdp("Page.setInterceptFileChooserDialog", enabled=True)
        self.js("""
            window.pickerRequests = [];
            arguments[0].addEventListener("click", event => {
                pickerRequests.push(!event.defaultPrevented && navigator.userActivation.isActive);
            });
        """, self.el("v2FileInput"))
        for i, width in enumerate((390, 768, 1024, 1440)):
            self.touch_screen(width)
            if i:
                self.tap("#btnV2AddTab")
            self.tap("#btnV2Import")
            self.assertEqual(self.js("return pickerRequests"), [True] * (i + 1), width)
            original = Image.new("RGBA", (160 + i, 180), (i * 50, 20, 70, 255))
            self.load(original)
            self.tap("#btnV2Copy")
            self.assertEqual(self.clipboard(i), original)

    def test_touch_past_edge_and_lost_capture(self):
        self.touch_screen()
        original = Image.new("RGBA", (200, 1200), "teal")
        original.paste("orange", (0, 0, 12, original.height))
        self.load(original)
        canvas = self.el("mainCanvas")
        left = self.js("return arguments[0].getBoundingClientRect().left", canvas)
        self.tap("#btnV2Pan")
        self.swipe((left + 100, 620), (left + 100, 400))
        self.assertGreater(self.js("return document.querySelector('.canvas-box').scrollTop"), 150)
        self.tap("#btnV2Pan")
        # Lift outside the image. The selected columns must stop at its edge.
        self.swipe((left + 57, 420), (left - 15, 420))
        self.tap("#btnV2Copy")
        expected = original.crop((0, 0, 57, original.height))
        self.assertEqual(self.clipboard(), expected)

        self.js("""
            arguments[0].addEventListener("gotpointercapture", e => { window.captured = e.pointerId; },
                                          {once:true});
            arguments[0].addEventListener("lostpointercapture", e => { window.lost = e.pointerId; },
                                          {once:true});
        """, canvas)
        self.swipe((left + 100, 360), (left + 100, 420), release=False)
        self.assertTrue(self.js("return arguments[0].hasPointerCapture(window.captured)", canvas))
        self.js("arguments[0].releasePointerCapture(window.captured)", canvas)
        self.finger("touchMove", (left + 100, 450))
        self.assertTrue(self.js("return window.lost === window.captured"))
        self.finger("touchEnd")
        self.tap("#btnV2Copy")
        self.assertEqual(self.clipboard(1), expected)
        self.assertFalse(self.el("btnUndo").is_enabled())
        self.tap("#btnQuickDelete")
        self.size(143, 1200)

    def test_switch_tab_mid_overlay_drag_restores_layer_and_history(self):
        self.touch_screen()
        self.load(Image.new("RGBA", (260, 400), "white"))
        self.tap("#btnV2AddTab")
        self.tap(".v2-tab:nth-child(1) .v2-tab-title")
        overlay = Image.new("RGBA", (36, 36), "purple")
        path = self.files / "stamp.png"
        overlay.save(path)
        self.upload(path)
        self.wait.until(lambda d: self.el("btnUndo").is_enabled())
        self.frame()
        canvas = self.el("mainCanvas")
        x, y = self.js("""const r = arguments[0].getBoundingClientRect();
                           return [r.left + 130, r.top + 200]""", canvas)

        def center():
            return self.js("""return Array.from(arguments[0].getContext("2d")
                              .getImageData(130, 200, 1, 1).data)""", canvas)

        self.assertEqual(center(), [128, 0, 128, 255])
        self.swipe((x, y), (x + 70, y), release=False)
        self.assertEqual(center(), [255, 255, 255, 255])
        # Change tabs while the first touch is still physically down.
        self.js("document.querySelector('.v2-tab:nth-child(2)').click()")
        self.finger("touchEnd")
        self.assertTrue(self.el("btnEmptyDemo").is_displayed())
        self.tap(".v2-tab:nth-child(1) .v2-tab-title")
        self.assertEqual(center(), [128, 0, 128, 255])
        self.tap("#btnV2Copy")
        self.assertEqual(self.clipboard(), overlay)
        self.tap("#btnUndo")
        self.wait.until(lambda d: not self.el("btnUndo").is_enabled())
        self.assertEqual(center(), [255, 255, 255, 255])


if __name__ == "__main__":
    unittest.main(testRunner=unittest.TextTestRunner(verbosity=2, resultclass=Evidence))
