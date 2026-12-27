"""Exercise the real failure recorder without failing a healthy Pages build."""

import io
import json
import os
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

from PIL import Image

from browser import BrowserTest, Evidence


MARKER = "Intentional ImageSplice evidence probe"
BASE = Image.new("RGBA", (400, 240), (37, 85, 154, 255))
STAMP = Image.new("RGBA", (64, 36), (227, 105, 32, 255))


class CaptureProbe(BrowserTest):
    def runTest(self):
        self.load(BASE)
        path = self.files / "stamp.png"
        STAMP.save(path)
        self.upload(path)
        self.wait.until(lambda d: self.el("btnUndo").is_enabled())
        self.download_name = self.download().name
        self.version = self.driver.capabilities["browserVersion"]
        self.center = self.js("""
            console.warn(arguments[0]);
            const r = arguments[1].getBoundingClientRect();
            return [(r.left + r.width/2) / innerWidth, (r.top + r.height/2) / innerHeight];
        """, MARKER, self.el("mainCanvas"))
        self.fail(MARKER)


def check(condition, message):
    if not condition:
        raise AssertionError(message)


def verify_files(folder, probe):
    trace = (folder / "exception.txt").read_text(encoding="utf-8")
    check("in runTest" in trace and trace.rstrip().endswith("AssertionError: " + MARKER),
          "Missing probe traceback")
    state = json.loads((folder / "browser.json").read_text(encoding="utf-8"))
    check(state["browser"] == probe.version and state["canvas"] == list(BASE.size)
          and "ImageSplice" in state["text"], "Incorrect browser state")
    check(any(MARKER in row["message"] for row in state["logs"]), "Missing console message")
    check(not any(row["level"] == "SEVERE" for row in state["logs"]), state["logs"])
    with Image.open(folder / "screen.png") as screen:
        x, y = probe.center
        rgb = screen.convert("RGB").getpixel((int(x * screen.width), int(y * screen.height)))
        check(screen.format == "PNG" and rgb == STAMP.getpixel((0, 0))[:3],
              "Screenshot does not show the stamp on the canvas")

    composed = BASE.copy()
    composed.paste(STAMP, (168, 102))
    for name, expected in (("base.png", BASE), ("stamp.png", STAMP),
                           ("downloads/" + probe.download_name, composed)):
        with Image.open(folder / "files" / name) as image:
            check(image.format == "PNG" and image.convert("RGBA") == expected,
                  f"Incorrect evidence file {name}")


def main():
    probe = CaptureProbe()
    report = io.StringIO()
    with tempfile.TemporaryDirectory(prefix="splice-evidence-") as temp:
        with patch.dict(os.environ, E2E_ARTIFACTS=temp), redirect_stdout(report):
            runner = unittest.TextTestRunner(stream=report, resultclass=Evidence)
            result = runner.run(unittest.TestSuite([probe]))
        check(result.testsRun == 1 and not result.errors and not result.skipped
              and not result.expectedFailures and not result.unexpectedSuccesses
              and len(result.failures) == 1
              and result.failures[0][0] is probe
              and result.failures[0][1].splitlines()[-1] == "AssertionError: " + MARKER,
              "Unexpected probe result\n" + report.getvalue())
        verify_files(Path(temp) / "runTest", probe)
    print("Verified failure traceback, screenshot, browser log, both inputs and downloaded PNG.")


if __name__ == "__main__":
    main()
