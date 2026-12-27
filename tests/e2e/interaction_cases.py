"""Inspector edits, language changes and touch interactions on the built page."""

import unittest

from PIL import Image
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.support.expected_conditions import alert_is_present

from browser import BrowserTest, Evidence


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


if __name__ == "__main__":
    unittest.main(testRunner=unittest.TextTestRunner(verbosity=2, resultclass=Evidence))
