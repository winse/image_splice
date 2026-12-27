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


if __name__ == "__main__":
    unittest.main(testRunner=unittest.TextTestRunner(verbosity=2, resultclass=Evidence))
