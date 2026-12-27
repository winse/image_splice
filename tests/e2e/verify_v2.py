"""Browser regressions for the actual Pages build. See README.md in this directory."""

import json
import unittest

from PIL import Image, ImageDraw
from selenium.webdriver.common.action_chains import ActionChains
from selenium.webdriver.common.keys import Keys

from browser import BrowserTest, Evidence, FIXTURES, decode, image_url
from clipboard_cases import ClipboardRecovery
from interaction_cases import Interaction
from project_cases import ProjectCases


BLUE = (40, 115, 137, 255)
PURPLE = (51, 17, 102, 255)


def bands(width=100, height=100):
    """Each pixel independently encodes its original column and row."""
    image = Image.new("RGBA", (width, height))
    image.putdata([(x % 256, y % 256, 137, 255) for y in range(height) for x in range(width)])
    return image


def corners():
    image = Image.new("RGBA", (180, 120), BLUE)
    pen = ImageDraw.Draw(image)
    pen.rectangle((0, 0, 39, 39), "red")
    pen.rectangle((140, 0, 179, 39), "green")
    pen.rectangle((0, 80, 39, 119), "yellow")
    pen.rectangle((140, 80, 179, 119), "blue")
    pen.rectangle((45, 44, 71, 78), (0, 0, 0, 0))
    return image


def layer(image, x, y, width=None, height=None):
    return {"dataUrl": image_url(image), "x": x, "y": y,
            "width": width or image.width, "height": height or image.height}


def project(base, layers=(), annotations=(), seam="none"):
    return {"schemaVersion": 2, "app": "ImageSplice Pro", "title": "Selenium",
            "baseImageDataUrl": image_url(base), "seamStyle": seam,
            "canvas": {"width": base.width, "height": base.height},
            "annotations": annotations, "overlays": layers, "numberCounter": 1}


class Studio(BrowserTest):
    def test_maximize_preserves_cut_coordinates(self):
        original = bands(400, 360)
        self.load(original)
        # Hover first so the normal layout's canvas bounds have been read.
        ActionChains(self.driver).move_to_element(self.el("mainCanvas")).perform()
        self.keys("f")
        self.assertTrue(self.el("btnV2ExitMaximize").is_displayed())
        self.drag((70, 160), (70, 200))
        self.keys(Keys.DELETE)
        self.keys(Keys.ESCAPE)
        self.size(400, 320)
        result = self.png()
        self.assertEqual(result.getpixel((70, 159)), original.getpixel((70, 159)))
        self.assertEqual(result.getpixel((70, 160)), original.getpixel((70, 200)))
        # Moving the toolbar back must also invalidate the previous origin.
        self.drag((70, 60), (70, 90))
        self.keys(Keys.DELETE)
        self.size(400, 290)
        self.assertEqual(self.png().getpixel((70, 60)), original.getpixel((70, 90)))

    def test_demo_history(self):
        self.assertTrue(self.el("v2TabBar").is_displayed())
        self.assertFalse(self.el("v2SeamControls").is_displayed())
        self.click("btnEmptyDemo")
        self.size(760, 980)
        self.assertTrue(self.el("v2SeamControls").is_displayed())
        # Tool buttons update on the next animation frame. The seam controls
        # alone cannot distinguish two consecutive non-selection tools.
        for tool in ("Mosaic", "Freehand", "Arrow", "Line", "Rect", "Circle", "Number", "Text", "Select"):
            button = "btn" + tool
            self.click(button)
            self.wait.until(
                lambda d: self.el(button).get_dom_attribute("aria-pressed") == "true"
                and self.el("v2SeamControls").is_displayed() == (tool == "Select"),
                f"Expected {tool} to be active and seam controls visible only for Select")
        self.assertEqual(self.el("v2SeamStyle").get_property("value"), "none")
        self.drag((150, 290), (150, 630))
        self.keys(Keys.DELETE)
        for button, h, y in [(None, 640, 360), ("btnUndo", 980, 700), ("btnRedo", 640, 360)]:
            if button:
                self.click(button)
            self.size(760, h)
            doc = self.project()
            self.assertEqual(doc["canvas"], {"width": 760, "height": h})
            self.assertEqual(doc["annotations"][0]["pos"], {"x": 690, "y": y})

    def test_tabs_seams_and_shortcuts(self):
        self.click("btnEmptyDemo")
        self.size(760, 980)
        self.select("v2SeamStyle", "jagged")
        self.drag((180, 310), (180, 610))
        self.keys(Keys.DELETE)
        self.size(760, 690)
        ActionChains(self.driver).double_click(self.css(".v2-tab-title")).perform()
        prompt = self.driver.switch_to.alert
        prompt.send_keys("Tutorial")
        prompt.accept()
        self.click("btnV2AddTab")
        self.assertTrue(self.el("btnEmptyDemo").is_displayed())
        self.load(bands(680, 520))
        self.select("v2SeamStyle", "dashed")
        self.drag((270, 130), (400, 130))
        self.keys(Keys.BACKSPACE)
        self.size(556, 520)
        self.tab(1)
        self.size(760, 690)
        self.assertEqual(self.css(".v2-tab.active .v2-tab-title").text, "Tutorial")
        self.assertEqual(self.el("v2SeamStyle").get_property("value"), "jagged")
        self.click("btnV2Lang")
        self.assertEqual(self.css(".v2-tab.active .v2-tab-title").text, "Tutorial")
        self.tab(2)
        self.size(556, 520)
        self.assertEqual(self.el("v2SeamStyle").get_property("value"), "dashed")

    def test_rotate_demo(self):
        self.click("btnEmptyDemo")
        self.size(760, 980)
        self.click("btnRotateR")
        self.frame()
        self.assertEqual(self.png().size, (980, 760))
        self.size(980, 760)
        doc = self.project()
        self.assertEqual(doc["annotations"][0]["pos"], {"x": 280, "y": 690})
        self.click("btnUndo")
        self.size(760, 980)
        self.click("btnRedo")
        self.size(980, 760)


class Output(BrowserTest):
    def test_print_cancel_and_stale_previews(self):
        self.load(bands(240, 1050))
        # Use a real popup, but replace print() before the first page decodes.
        # No physical print dialog or printer is involved.
        self.js("""
            const open = window.open.bind(window);
            window.probe = {calls: 0, rows: [], mode: 'cancel'};
            window.open = (...args) => {
              const child = probe.child = open(...args);
              child.print = () => {
                probe.calls++;
                probe.rows = Array.from(child.document.images, img => img.naturalHeight);
                child.dispatchEvent(new Event('afterprint'));
              };
              if (probe.mode === 'pause') {
                const gate = new Promise(resolve => { probe.resume = resolve; });
                child.HTMLImageElement.prototype.decode = () => gate;
              }
              return child;
            };""")
        self.click("btnV2ExportMore")
        self.click("btnV2ExportPdf")
        self.wait.until(lambda d: self.js("return probe.calls === 1 && probe.child.closed"))
        self.assertEqual(self.js("return probe.rows"), [339, 339, 339, 33])
        self.assertFalse(self.el("v2ExportModal").is_displayed())

        self.js("probe.mode = 'pause'")
        self.click("btnV2ExportMore")
        self.click("btnV2ExportPdf")
        self.wait.until(lambda d: self.js("return !!probe.resume"))
        self.click("btnV2ExportClose")
        self.wait.until(lambda d: self.js("return probe.child.closed"))
        self.click("btnRotateR")
        self.size(1050, 240)
        self.click("btnV2ExportMore")
        self.js("probe.resume()")
        self.frame()
        self.assertTrue(self.el("v2ExportModal").is_displayed())
        self.assertEqual(self.js("return probe.calls"), 1)
        self.assertEqual(len(self.driver.window_handles), 1)
        self.keys(Keys.ESCAPE)
        self.size(1050, 240)

    def test_corners_and_formats(self):
        original = corners()
        self.load(original)
        for button, transpose in (
            ("btnRotateR", Image.Transpose.ROTATE_270),
            ("btnRotateL", Image.Transpose.ROTATE_90),
            ("btnFlipH", Image.Transpose.FLIP_LEFT_RIGHT),
            ("btnFlipV", Image.Transpose.FLIP_TOP_BOTTOM),
        ):
            self.click(button)
            self.frame()
            self.assertEqual(self.png(), original.transpose(transpose), button)
            self.click("btnUndo")
            self.wait.until(lambda d: self.el("btnRedo").is_enabled())
            self.assertEqual(self.png(), original, button)
        for _ in range(4):
            self.click("btnRotateR")
            self.frame()
        self.assertEqual(self.png(), original)
        for _ in range(2):
            self.click("btnFlipH")
            self.frame()
        self.assertEqual(self.png(), original)
        for mime, suffix, fmt in (("image/jpeg", ".jpg", "JPEG"), ("image/webp", ".webp", "WEBP")):
            self.click("btnV2ExportMore")
            self.select("v2ExportFormat", mime)
            with Image.open(self.download("btnV2ExportDownload", suffix)) as result:
                self.assertEqual(result.format, fmt)
                self.assertEqual(result.size, original.size)
                for point in [(20, 20), (160, 20), (20, 100), (160, 100)]:
                    actual = result.convert("RGB").getpixel(point)
                    expected = original.getpixel(point)[:3]
                    self.assertLess(max(abs(a-b) for a, b in zip(actual, expected)), 12)

    def test_source_resolution(self):
        source = Image.new("RGBA", (64, 32), PURPLE)
        source.putpixel((2, 3), BLUE)
        self.upload_project(project(bands(200, 120), [layer(source, 20, 25, 16, 8)]))
        self.size(200, 120)
        self.click("btnRotateR")
        self.frame()
        path = self.project_path()
        doc = json.loads(path.read_text(encoding="utf-8"))
        self.assertEqual(len(doc["overlays"]), 1)
        result = doc["overlays"][0]
        self.assertEqual([result[k] for k in ("x", "y", "width", "height")], [87, 20, 8, 16])
        self.assertEqual(decode(result["dataUrl"]), source.transpose(Image.Transpose.ROTATE_270))
        self.click("btnV2AddTab")
        self.upload(path)
        self.size(120, 200)
        self.assertEqual(self.png().getpixel((91, 23)), PURPLE)
        self.assertEqual(decode(self.project()["overlays"][0]["dataUrl"]).size, (32, 64))

    def test_cache_pressure(self):
        layers = []
        for i in range(17):
            image = Image.new("RGBA", (12, 12), (20 + i, 40, 30, 255))
            image.putpixel((0, 0), (0, 0, 0, 0))
            layers.append(layer(image, 6 + i*20, 24))
        self.upload_project(project(bands(400, 240), layers))
        self.size(400, 240)
        for reopen in (False, True):
            if reopen:
                self.click("btnV2AddTab")
                self.upload(path)
                self.size(400, 240)
            path = self.project_path()
            doc = json.loads(path.read_text(encoding="utf-8"))
            self.assertEqual(len(doc["overlays"]), 17)
            result = self.png()
            for i, overlay in enumerate(doc["overlays"]):
                expected = (20 + i, 40, 30, 255)
                self.assertEqual(decode(overlay["dataUrl"]).getpixel((6, 6)), expected, i)
                self.assertEqual(result.getpixel((12 + i*20, 30)), expected)
                self.assertEqual(result.getpixel((6 + i*20, 24)), (6 + i*20 & 255, 24, 137, 255))

    def test_legacy_project_and_draft(self):
        old = json.loads((FIXTURES / "legacy.draft.json").read_text(encoding="utf-8"))
        self.drafts(old)
        self.open_draft()
        self.size(320, 200)
        self.assertEqual(self.png().getpixel((70, 70)), PURPLE)
        self.click("btnV2AddTab")
        self.upload(FIXTURES / "legacy.isplice.json")
        self.size(320, 200)
        self.click("btnFlipH")
        self.frame()
        path = self.project_path()
        self.click("btnV2AddTab")
        self.upload(path)
        self.size(320, 200)
        result = self.png()
        self.assertEqual(result.getpixel((249, 70)), PURPLE)
        self.assertEqual(result.getpixel((279, 70)), (34, 170, 68, 255))
        doc = self.project()
        self.assertEqual(doc["schemaVersion"], 2)
        self.assertEqual(doc["seamStyle"], "jagged")
        self.assertEqual(len(doc["overlays"]), 2)
        self.assertEqual(doc["numberCounter"], 2)
        number, text, path = doc["annotations"]
        self.assertEqual(number["pos"], {"x": 100, "y": 136})
        self.assertEqual(text["val"], "V2")
        self.assertEqual(path["points"][0], {"x": 270, "y": 140})


class Editing(BrowserTest):
    def test_overlay_drag_repaints_only_intersecting_layers(self):
        base = bands(400, 240)
        stamp = Image.new("RGBA", (40, 36), PURPLE)
        top = Image.new("RGBA", (40, 36), BLUE)
        self.upload_project(project(base, [
            layer(stamp, 20, 40), layer(top, 100, 40), layer(top, 300, 130)]))
        self.size(400, 240)
        self.js("""
            window.emitDrag = (name, x) => {
              const r = canvas.getBoundingClientRect();
              canvas.dispatchEvent(new PointerEvent(name, {isPrimary:true, pointerId:9,
                button:0, bubbles:true, clientX:r.x+x, clientY:r.y+55}));
            };
            emitDrag("pointerdown", 30);
        """)
        self.frame()
        self.js("""
            window.layerPaints = [];
            const draw = ctx.drawImage;
            ctx.drawImage = function(src, ...args) {
              const id = pastedImages.findIndex(p => p.source === src);
              if (id >= 0) layerPaints.push(id);
              return draw.call(this, src, ...args);
            };
            emitDrag("pointermove", 95);
        """)
        self.frame()
        self.assertEqual(self.js("return layerPaints"), [0, 1])
        self.assertEqual(self.js("""
            return [30,95,110,320].map(x => [...ctx.getImageData(x, x === 320 ? 145 : 55, 1, 1).data]);
        """), [[30, 55, 137, 255], list(PURPLE), list(BLUE), list(BLUE)])
        self.js('emitDrag("pointercancel", 95)')
        self.frame()
        expected = base.copy()
        for source, x, y in ((stamp, 20, 40), (top, 100, 40), (top, 300, 130)):
            expected.paste(source, (x, y))
        self.assertEqual(self.png(), expected)
        self.assertFalse(self.el("btnUndo").is_enabled())

    def shortcut(self, letter):
        ActionChains(self.driver).key_down(Keys.CONTROL).send_keys(letter).key_up(Keys.CONTROL).perform()
        self.frame()

    def test_mixed_selection(self):
        self.load(bands())
        self.drag((30, 10), (30, 30))
        self.drag((40, 55), (50, 55), Keys.CONTROL)
        self.shortcut("c")
        self.click("btnV2Copy")
        self.shortcut("x")
        self.assertEqual(self.js("return clipboardProbe.attempts"), 0)
        self.assertFalse(self.el("btnUndo").is_enabled())
        self.size(100, 100)
        self.keys(Keys.DELETE)
        self.size(90, 80)
        self.assertEqual(self.png().getpixel((40, 10)), (50, 30, 137, 255))

    def test_zoomed_selection(self):
        original = bands()
        self.load(original)
        self.js("""for (let i=0; i<2; i++) arguments[0].dispatchEvent(
            new WheelEvent("wheel", {bubbles:true,ctrlKey:true,deltaY:-100}));""",
            self.el("mainCanvas"))
        self.frame()
        self.assertEqual(self.el("mainCanvas").size["width"], 120)
        for i, (start, end, box, size) in enumerate([
            ((30, 10), (30, 20), (0, 8, 100, 17), (100, 91)),
            ((20, 30), (10, 30), (8, 0, 17, 100), (91, 100)),
        ]):
            self.drag(start, end)
            self.shortcut("x")
            self.assertEqual(self.clipboard(i), original.crop(box))
            self.size(*size)
            self.assertEqual(self.png().getpixel((size[0]-1, size[1]-1)), (99, 99, 137, 255))
            self.click("btnUndo")
            self.size(100, 100)

    def test_seam_boundary(self):
        for axis in ("x", "y"):
            if axis == "y":
                self.click("btnV2AddTab")
            def point(offset):
                return {"x": offset, "y": 80} if axis == "x" else {"x": 80, "y": offset}

            marks = [{"type": "number", "val": n, "pos": point(n), "size": 12,
                      "color": "#ff4d4f"} for n in [99, 100, 150, 200, 201]]
            self.upload_project(project(bands(500, 500), annotations=marks, seam="jagged"))
            self.size(500, 500)
            self.drag(tuple(point(100).values()), tuple(point(200).values()), Keys.ALT)
            self.keys(Keys.DELETE)
            self.size(*((410, 500) if axis == "x" else (500, 410)))
            doc = self.project()
            self.assertEqual([a["pos"][axis] for a in doc["annotations"]], [99, 100, 100, 110, 111])

    def test_editable_cut(self):
        overlays = [
            layer(Image.new("RGBA", (16, h), (20 + x, 25, 30, 255)), x, y)
            for x, y, h in [(10, 10, 50), (40, 70, 20), (70, 23, 10)]
        ]
        self.upload_project(project(bands(), overlays, seam="solid"))
        self.size(100, 100)
        self.drag((92, 20), (92, 40))
        self.keys(Keys.DELETE)
        self.size(100, 82)
        doc = self.project()
        self.assertEqual([(o["y"], o["height"]) for o in doc["overlays"]], [(10, 32), (52, 20)])
        source = decode(doc["overlays"][0]["dataUrl"])
        self.assertEqual([source.getpixel((6, y))[3] for y in (9, 10, 11, 12)], [255, 0, 0, 255])
        self.click("btnUndo")
        self.size(100, 100)
        self.assertEqual(len(self.project()["overlays"]), 3)
        self.click("btnRedo")
        self.size(100, 82)
        self.drag((13, 14), (48, 14))
        output = self.png()
        self.assertEqual(output.getpixel((13, 14)), (13, 14, 137, 255))
        self.assertEqual(output.getpixel((48, 14)), (30, 25, 30, 255))


class Storage(BrowserTest):
    def hold_pastes(self, widths):
        self.js("""
            window.nativeDecode ??= HTMLImageElement.prototype.decode;
            window.nativeRevoke ??= URL.revokeObjectURL.bind(URL);
            window.gates = {};
            const widths = arguments[1];
            window.pasteDone = 0;
            HTMLImageElement.prototype.decode = async function() {
              await nativeDecode.call(this);
              if (this.src.startsWith('blob:') && widths.includes(this.naturalWidth)) {
                await new Promise(resolve => { gates[this.naturalWidth] = resolve; });
              }
            };
            URL.revokeObjectURL = url => { pasteDone++; nativeRevoke(url); };
            for (const url of arguments[0]) {
              const bytes = Uint8Array.from(atob(url.split(',')[1]), c => c.charCodeAt(0));
              const data = new DataTransfer();
              data.items.add(new File([bytes], 'test.png', {type:'image/png'}));
              window.dispatchEvent(new ClipboardEvent('paste', {clipboardData:data, cancelable:true}));
            }""", [image_url(bands(w, 13)) for w in widths], widths)
        self.wait.until(lambda d: self.js("return Object.keys(gates).length") == len(widths))

    def test_background_paste_failure_is_atomic(self):
        self.load(bands(400, 240))
        self.click("btnFreehand")
        self.drag((20, 30), (80, 50))
        self.click("btnFlipH")
        self.frame()
        self.click("btnUndo")
        self.wait.until(lambda d: self.el("btnRedo").is_enabled())
        self.click("btnSelect")
        self.drag((50, 80), (50, 120))
        original = self.png()
        state = """return [annotations, cuts, undoStack.length, redoStack.length,
                   __v2Tabs.getTabsSummary().find(tab => tab.active)]"""
        before = self.js(state)
        self.assertEqual(before[2:4], [1, 1])
        self.hold_pastes([17])
        self.click("btnV2AddTab")
        self.load(bands(280, 180))
        self.click("btnFreehand")
        self.drag((20, 45), (100, 45))
        other, other_png = self.js(state), self.png()
        self.js("""
            const get = HTMLCanvasElement.prototype.getContext;
            HTMLCanvasElement.prototype.getContext = function(...args) {
              if (this.width === 17 && this.height === 13) {
                HTMLCanvasElement.prototype.getContext = get;
                window.failedAllocation = true;
                return null;
              }
              return get.apply(this, args);
            };
            gates[17]()""")
        self.wait.until(lambda d: self.js("return !!window.failedAllocation"))
        self.frame()
        self.assertEqual(self.js(state), other)
        self.assertEqual(self.png(), other_png)
        self.tab(1)
        self.assertEqual(self.js(state), before)
        self.assertEqual(self.png(), original)
        self.click("btnRedo")
        self.wait.until(lambda d: self.js("return redoStack.length === 0"))
        self.assertEqual(self.png().getpixel((0, 0)), original.getpixel((399, 0)))

    def test_pastes_commit_in_request_order(self):
        self.load(bands(400, 240))
        self.hold_pastes([17, 25])
        self.js("gates[25]()")
        self.frame()
        self.assertEqual(self.js("return pastedImages.length"), 0)
        self.js("gates[17]()")
        self.wait.until(lambda d: self.js("return pasteDone === 2 && pastedImages.length === 2"))
        layers = self.project()["overlays"]
        self.assertEqual([decode(layer["dataUrl"]) for layer in layers], [bands(17, 13), bands(25, 13)])
        self.click("btnUndo")
        self.wait.until(lambda d: self.js("return pastedImages.length === 1"))
        self.assertEqual(self.project()["overlays"][0]["width"], 17)
        self.click("btnUndo")
        self.wait.until(lambda d: self.js("return !pastedImages.length"))
        self.assertEqual(self.png(), bands(400, 240))

    def test_queued_pastes_follow_first_image_but_not_a_reused_tab(self):
        self.hold_pastes([40, 16])
        self.js("gates[40](); gates[16]()")
        self.wait.until(lambda d: self.js("return pastedImages.length === 1"))
        doc = self.project()
        self.assertEqual(decode(doc["baseImageDataUrl"]), bands(40, 13))
        self.assertEqual(decode(doc["overlays"][0]["dataUrl"]), bands(16, 13))
        self.hold_pastes([17, 25])
        self.css(".v2-tab-close").click()
        self.driver.switch_to.alert.accept()
        self.wait.until(lambda d: self.el("btnEmptyDemo").is_displayed())
        # Force a different, populated document into the recycled tab.
        self.load(bands(160, 130))
        self.js("pasteDone = 0; gates[25](); gates[17]()")
        self.wait.until(lambda d: self.js("return pasteDone >= 2"))
        self.frame()
        self.assertEqual(self.png(), bands(160, 130))
        self.assertEqual(self.project()["overlays"], [])
        self.assertFalse(self.el("btnUndo").is_enabled())

    def test_draft_write_in_flight_quota_and_deleted_record(self):
        original = bands(180, 130)
        self.load(original)
        self.js("""
            const save = saveDraftRecord;
            saveDraftRecord = (...args) => {
              saveDraftRecord = save;
              return new Promise((resolve, reject) => {
                window.finishDraft = () => save(...args).then(resolve, reject);
              });
            };
        """)
        self.save_draft("Before rotation")
        self.wait.until(lambda d: self.js("return !!window.finishDraft"))
        self.click("btnRotateR")
        self.size(130, 180)
        self.js("finishDraft()")
        self.wait.until(lambda d: self.js("return !!__v2Tabs.getTabsSummary()[0].draftId"))
        initial = self.drafts()
        self.assertEqual(decode(initial[0]["payload"]["baseImageDataUrl"]), original)
        self.assertTrue(self.js("return __v2Tabs.getTabsSummary()[0].dirty"))
        self.js("""
            const put = IDBObjectStore.prototype.put;
            IDBObjectStore.prototype.put = function() {
              IDBObjectStore.prototype.put = put;
              throw new DOMException("Quota exhausted", "QuotaExceededError");
            };
        """)
        self.save_draft("No space")
        self.wait.until(lambda d: self.el("btnV2RecoveryExport").is_displayed())
        self.assertEqual(self.drafts(), initial)
        first = self.driver.current_window_handle
        self.driver.switch_to.new_window("tab")
        self.navigate()
        self.click("btnV2Drafts")
        delete = self.wait.until(lambda d: next((element for element in
            d.find_elements("css selector", "[data-act=delete]")
            if element.is_displayed() and element.is_enabled()), None))
        delete.click()
        self.driver.switch_to.alert.accept()
        self.wait.until(lambda d: not self.drafts())
        self.driver.switch_to.window(first)
        self.save_draft("Must not resurrect")
        self.wait.until(lambda d: self.el("btnV2SaveAs").is_displayed())
        self.assertEqual(self.drafts(), [])
        self.assertEqual(self.png(), original.transpose(Image.Transpose.ROTATE_270))

    def test_rename_and_save_interleave(self):
        # Impose a known transaction creation order while both operations are
        # pending. A late rename must keep the pixels committed by the writer.
        result = self.driver.execute_async_script("""
            const done = arguments[0];
            async function check() {
              const old = await saveDraftRecord({id:'d', title:'A', payload:{value:1}});
              const open = openDraftsDb;
              let release;
              openDraftsDb = () => {
                openDraftsDb = open;
                return new Promise((resolve, reject) => {
                  release = () => open().then(resolve, reject);
                });
              };
              const renaming = renameDraftRecord('d', 'C');
              const updated = await saveDraftRecord({...old, payload:{value:2}}, old.revision);
              release();
              await renaming;
              const [actual] = await listDrafts();
              let conflict;
              try { await saveDraftRecord(updated, updated.revision); }
              catch (e) { conflict = e.name; }
              return [actual.title, actual.payload.title, actual.payload.value, conflict];
            }
            check().then(done, e => done(String(e)));""")
        self.assertEqual(result, ["C", "C", 2, "DraftConflict"])

    def test_transaction_rollback(self):
        result = self.driver.execute_async_script("""
            const done = arguments[0];
            async function rollback() {
              const first = await saveDraftRecord({id:'one', title:'draft', payload:{value:0}});
              const newer = await saveDraftRecord({...first, payload:{value:1}}, first.revision);
              const {record} = await renameDraftRecord('one', 'renamed');
              const rejected = [];
              for (const method of ['put', 'delete']) {
                const saved = IDBObjectStore.prototype[method];
                IDBObjectStore.prototype[method] = function(...args) {
                  const request = saved.apply(this, args);
                  request.onsuccess = () => this.transaction.abort();
                  return request;
                };
                try {
                  if (method === 'put') {
                    await saveDraftRecord({...record, payload:{value:2}}, record.revision);
                  } else {
                    await deleteDraftRecord('one', record.revision);
                  }
                } catch { rejected.push(method); }
                finally { IDBObjectStore.prototype[method] = saved; }
              }
              try { await saveDraftRecord(newer, newer.revision); }
              catch (e) { rejected.push(e.name); }
              const [actual] = await listDrafts();
              return [rejected, actual.title, actual.payload.value, actual.revision === record.revision];
            }
            rollback().then(done, e => done(String(e)));""")
        self.assertEqual(result, [["put", "delete", "DraftConflict"], "renamed", 1, True])

    def test_cancel_and_save_as(self):
        self.load(bands(400, 240))
        self.save_draft("A")
        initial = self.wait.until(lambda d: self.drafts())
        self.assertEqual([row["title"] for row in initial], ["A"])
        self.click("btnFlipH")
        self.save_draft(None)
        self.click("btnV2Demo")
        self.size(760, 980)
        self.save_draft(None)
        self.driver.refresh()
        self.assertEqual(self.drafts(), initial)
        self.open_draft()
        self.size(400, 240)
        self.click("btnV2Demo")
        self.size(760, 980)
        self.save_draft("B")
        self.wait.until(lambda d: len(self.drafts()) == 2)
        self.assertEqual(sorted((r["title"], r["width"]) for r in self.drafts()),
                         [("A", 400), ("B", 760)])

    def test_failed_storage(self):
        self.load(bands())
        self.js("indexedDB.open = () => {throw new Error('Simulated storage failure')}")
        self.save_draft("No database")
        self.wait.until(lambda d: self.el("btnV2RecoveryExport").is_displayed())
        path = self.download("btnV2RecoveryExport", ".isplice.json")
        self.assertEqual(decode(json.loads(path.read_text())["baseImageDataUrl"]), bands())
        self.driver.refresh()
        self.assertEqual(self.drafts(), [])

    def test_concurrent_edits(self):
        self.drafts(json.loads((FIXTURES / "legacy.draft.json").read_text(encoding="utf-8")))
        first = self.driver.current_window_handle
        for second in (False, True):
            if second:
                self.driver.switch_to.new_window("tab")
                self.navigate()
            self.open_draft()
            self.size(320, 200)
        self.click("btnFlipH")
        self.save_draft("Winner")
        self.wait.until(lambda d: self.drafts()[0]["title"] == "Winner")
        self.driver.switch_to.window(first)
        self.click("btnRotateL")
        self.size(200, 320)
        self.save_draft("Other")
        self.wait.until(lambda d: self.el("btnV2SaveAs").is_displayed())
        self.assertEqual([r["title"] for r in self.drafts()], ["Winner"])
        self.click("btnV2SaveAs")
        alert = self.driver.switch_to.alert
        alert.send_keys("Other")
        alert.accept()
        self.wait.until(lambda d: len(self.drafts()) == 2)
        self.assertEqual(sorted((r["title"], r["width"]) for r in self.drafts()),
                         [("Other", 200), ("Winner", 320)])

    def test_delayed_history_isolation(self):
        # Leave a non-original pixel version in history so the browser has a
        # real PNG to decode. Intercept only the browser API, never editor state.
        self.load(bands(400, 240))
        self.click("btnV2AddTab")
        self.load(bands(280, 180))
        self.tab(1)
        self.drag((140, 20), (140, 40))
        self.keys(Keys.DELETE)
        self.size(400, 220)
        self.js("""
            const encode = HTMLCanvasElement.prototype.toBlob;
            HTMLCanvasElement.prototype.toBlob = function(cb, ...args) {
              return encode.call(this, blob => { cb(blob); window.encoded = true; }, ...args);
            };""")
        self.drag((140, 20), (140, 40))
        self.keys(Keys.DELETE)
        self.size(400, 200)
        self.wait.until(lambda d: self.js("return window.encoded"))
        self.js("""
            const desc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
            Object.defineProperty(HTMLImageElement.prototype, 'src', {
              ...desc, set(url) {
                if (!window.releaseDecode && String(url).startsWith('blob:')) {
                  const gate = new Promise(resolve => {
                    window.releaseDecode = () => { desc.set.call(this, url); resolve(); };
                  });
                  this.decode = () => gate.then(() => HTMLImageElement.prototype.decode.call(this));
                } else desc.set.call(this, url);
              }
            });""")
        self.click("btnUndo")
        self.wait.until(lambda d: self.js("return !!window.releaseDecode"))
        self.tab(2)
        self.size(280, 180)
        self.click("btnFreehand")
        self.drag((22, 22), (88, 88))
        expected = self.png()
        self.assertNotEqual(expected, bands(280, 180))
        self.js("releaseDecode()")
        self.wait.until(lambda d: self.js(
            "return document.querySelector('.v2-tab:nth-child(1)')?.textContent.includes('400×220')"))
        self.size(280, 180)
        self.assertEqual(self.png(), expected)
        self.click("btnUndo")
        self.wait.until(lambda d: self.el("btnRedo").is_enabled())
        self.assertEqual(self.png(), bands(280, 180))
        self.tab(1)
        self.size(400, 220)
        self.click("btnRedo")
        self.size(400, 200)


class Clipboard(BrowserTest):
    def test_paste_in_visible_part_of_long_image(self):
        overlay = Image.new("RGBA", (64, 32), PURPLE)
        self.load(overlay)
        self.click("btnV2Copy")
        self.assertEqual(self.clipboard(), overlay)
        self.click("btnV2AddTab")
        self.load(Image.new("RGBA", (260, 5000), BLUE))
        self.js('document.querySelector(".canvas-box").scrollTop = 420')
        self.frame()
        x, y, top, bottom = self.js("""
            const c = arguments[0].getBoundingClientRect();
            const box = document.querySelector(".canvas-box");
            const b = box.getBoundingClientRect();
            return [c.left, c.top, Math.max(c.top, b.top + box.clientTop),
                    Math.min(c.bottom, b.top + box.clientTop + box.clientHeight)];
            """, self.el("mainCanvas"))
        self.click("btnV2PasteLocal")
        self.wait.until(lambda d: self.el("btnUndo").is_enabled())
        layer, = self.project()["overlays"]
        self.assertEqual(layer["x"], 98)
        self.assertAlmostEqual(y + layer["y"] + 16, (top + bottom) / 2, delta=1)
        self.assertEqual(self.png().getpixel((130, layer["y"] + 16)), PURPLE)

        # A keyboard paste with the cursor over visible pixels takes priority.
        self.click("btnUndo")
        self.wait.until(lambda d: self.el("btnRedo").is_enabled())
        pointer = (round(x + 40), round(top + 90))
        chain = ActionChains(self.driver)
        chain.w3c_actions.pointer_action.move_to_location(*pointer)
        chain.perform()
        self.js('window.dispatchEvent(new ClipboardEvent("paste", {cancelable: true}))')
        self.wait.until(lambda d: self.el("btnUndo").is_enabled())
        layer, = self.project()["overlays"]
        self.assertAlmostEqual(x + layer["x"], pointer[0], delta=1)
        self.assertAlmostEqual(y + layer["y"], pointer[1], delta=1)

    def test_failed_cut_keeps_previous_copy(self):
        original = bands(200, 140)
        self.load(original)
        self.drag((30, 20), (30, 50))
        self.click("btnV2Copy")
        expected = original.crop((0, 20, 200, 50))
        self.assertEqual(self.clipboard(), expected)
        self.drag((60, 60), (60, 105))
        self.js("""
            window.encodePng = HTMLCanvasElement.prototype.toDataURL;
            HTMLCanvasElement.prototype.toDataURL = () => 'data:,';""")
        try:
            ActionChains(self.driver).key_down(Keys.CONTROL).send_keys("x").key_up(Keys.CONTROL).perform()
        finally:
            self.js("HTMLCanvasElement.prototype.toDataURL = window.encodePng")
        self.assertTrue(self.el("btnQuickDelete").is_displayed())
        self.assertFalse(self.el("btnUndo").is_enabled())
        self.assertEqual(self.js("return clipboardProbe.attempts"), 1)
        self.assertEqual(self.png(), original)
        self.click("btnV2AddTab")
        self.click("btnV2PasteLocal")
        self.size(*expected.size)
        self.assertEqual(self.png(), expected)

    def test_selected_overlay(self):
        self.load(bands(400, 240))
        overlay = Image.new("RGBA", (32, 32), PURPLE)
        overlay.putpixel((0, 0), (0, 0, 0, 0))
        path = self.files / "overlay.png"
        overlay.save(path)
        self.upload(path)
        self.wait.until(lambda d: self.el("btnUndo").is_enabled())
        self.click("btnV2Copy")
        self.assertEqual(self.clipboard(), overlay)
        before = self.png()
        self.js("clipboardProbe.reject = true")
        ActionChains(self.driver).key_down(Keys.CONTROL).send_keys("x").key_up(Keys.CONTROL).perform()
        self.wait.until(lambda d: self.js("return clipboardProbe.attempts === 2"))
        self.assertEqual(self.png(), bands(400, 240))
        self.click("btnV2AddTab")
        self.click("btnV2PasteLocal")
        self.size(32, 32)
        self.assertEqual(self.png(), overlay)
        self.tab(1)
        self.click("btnUndo")
        self.wait.until(lambda d: self.el("btnRedo").is_enabled())
        self.assertEqual(self.png(), before)

    def test_margins(self):
        for color in ("white", (0, 0, 0, 0)):
            if color != "white":
                self.click("btnV2AddTab")
            base = Image.new("RGBA", (400, 240), color)
            base.paste(BLUE, (0, 0, 5, 5))
            self.load(base)
            path = self.files / "layer.png"
            Image.new("RGBA", (32, 32), PURPLE).save(path)
            self.upload(path)
            self.wait.until(lambda d: self.el("btnUndo").is_enabled())
            self.assertEqual(self.png().size, (400, 240))
            self.keys(Keys.DELETE)
            self.assertEqual(self.png(), base)
            self.click("btnUndo")
            self.wait.until(lambda d: self.el("btnRedo").is_enabled())
            self.assertEqual(self.png().size, (400, 240))


class History(BrowserTest):
    def test_overlay_cache_miss_and_retry(self):
        base = bands(400, 240)
        image = corners()
        doc = project(base, [layer(image, 50, 50, 90, 60)])
        doc["numberCounter"] = 42
        self.upload_project(doc)
        self.size(400, 240)
        before = self.png()
        self.drag((75, 75), (75, 75))
        self.keys(Keys.DELETE)
        self.assertEqual(self.png(), base)
        snapshot = self.js("""
            const saved = undoStack.at(-1).layers[0];
            return [!!saved.source, !!saved.cache, undoStack.length, redoStack.length, saved.id];
        """)
        self.assertEqual(snapshot[:4], [False, True, 1, 0])
        self.js("""
            undoStack.at(-1).layers[0].cache.ref = null;
            window.realDecode = HTMLImageElement.prototype.decode;
            HTMLImageElement.prototype.decode = () => Promise.reject(new Error("cache miss"));
        """)
        try:
            self.click("btnUndo")
            self.wait.until(lambda d: self.js(
                "return document.body.innerText.includes(arguments[0])", str(snapshot[4])))
            self.assertEqual(self.js(
                "return [pastedImages.length, undoStack.length, redoStack.length, numberCounter]"),
                [0, 1, 0, 42])
            self.assertEqual(self.png(), base)
        finally:
            self.js("HTMLImageElement.prototype.decode = realDecode")
        self.click("btnUndo")
        self.wait.until(lambda d: self.js("return pastedImages.length === 1"))
        self.assertEqual(self.js("""
            const p = pastedImages[0];
            return [p.id, p.source.width, p.source.height, p.width, p.height,
                    undoStack.length, redoStack.length, numberCounter];
        """), [snapshot[4], 180, 120, 90, 60, 0, 1, 42])
        self.assertEqual(self.png(), before)
        self.assertEqual(decode(self.project()["overlays"][0]["dataUrl"]), image)

    def test_empty_blob_keeps_raw_pixels(self):
        self.load(bands(200, 140))
        self.js("""
            window.encoderCalls = 0;
            window.encodeBlob = HTMLCanvasElement.prototype.toBlob;
            HTMLCanvasElement.prototype.toBlob = cb => { encoderCalls++; cb(null); };""")
        try:
            for height in (120, 100):
                self.drag((55, 20), (55, 40))
                self.keys(Keys.DELETE)
                self.size(200, height)
            self.wait.until(lambda d: self.js("return encoderCalls > 0 && !editorDiagnostics().encoding"))
        finally:
            self.js("HTMLCanvasElement.prototype.toBlob = window.encodeBlob")
        for button, height, row in (("btnUndo", 120, 40), ("btnRedo", 100, 60)):
            self.click(button)
            self.size(200, height)
            self.assertEqual(self.png().getpixel((10, 20)), (10, row, 137, 255))

    def test_shared_annotation_history(self):
        self.load(bands(400, 240))
        self.click("btnFreehand")
        self.frame()
        before = self.js("return editorDiagnostics()")
        # Dispatch one independent gesture per line. No calls to editor commands.
        self.js("""
            const c = arguments[0], r = c.getBoundingClientRect();
            function point(type, x, y) {
              c.dispatchEvent(new PointerEvent(type, {bubbles: true, isPrimary: true,
                clientX: r.x + x, clientY: r.y + y, pointerId: 1, button: 0}));
            }
            for (let i = 0; i < 50; i++) {
              point("pointerdown", 12, 12 + i * 4);
              point("pointermove", 50, 12 + i * 4);
              point("pointerup", 70, 12 + i * 4);
            }
        """, self.el("mainCanvas"))
        self.frame()
        after = self.js("return editorDiagnostics()")
        self.assertEqual(after["encodes"], before["encodes"])
        self.assertEqual(after["versions"], 1)
        self.assertEqual(after["rebuilds"], before["rebuilds"])
        self.assertEqual(len(self.project()["annotations"]), 50)
        self.click("btnUndo")
        self.wait.until(lambda d: self.el("btnRedo").is_enabled())
        self.assertEqual(len(self.project()["annotations"]), 49)
        self.drag((100, 150), (200, 160))
        self.assertFalse(self.el("btnRedo").is_enabled())
        self.assertEqual(len(self.project()["annotations"]), 50)

    def test_pixel_history_limit(self):
        self.load(bands(400, 240))
        # 51 successive 5-column trims leave the original row/column markers
        # intact. Wait for every displayed width before starting the next trim.
        widths = self.driver.execute_async_script("""
            const [c, done] = arguments;
            const frame = () => new Promise(requestAnimationFrame);
            async function trim() {
              const widths = [];
              for (let i = 0; i < 51; i++) {
                const r = c.getBoundingClientRect();
                for (const [name, x] of [["pointerdown", 10], ["pointermove", 15], ["pointerup", 15]]) {
                  c.dispatchEvent(new PointerEvent(name, {bubbles: true, isPrimary: true,
                    clientX: r.x + r.width * x/c.width, clientY: r.y + 50, pointerId: 1, button: 0}));
                }
                await frame(); await frame();
                document.getElementById("btnQuickDelete").click();
                await frame();
                widths.push(c.width);
              }
              return widths;
            }
            trim().then(done, e => done(String(e)));""", self.el("mainCanvas"))
        self.assertEqual(widths, list(range(395, 140, -5)))
        self.wait.until(lambda d: self.js("return editorDiagnostics().encoding === 0"))
        self.assertEqual(self.js("return editorDiagnostics().versions"), 51)
        restored = self.driver.execute_async_script("""
            const [c, done] = arguments, undo = document.getElementById("btnUndo");
            const frame = () => new Promise(requestAnimationFrame);
            async function replay() {
              const widths = [];
              for (let i = 0; i < 50; i++) {
                const prev = c.width;
                undo.click();
                while (c.width === prev) await frame();
                widths.push(c.width);
              }
              return widths;
            }
            replay().then(done, e => done(String(e)));""", self.el("mainCanvas"))
        self.assertEqual(restored, list(range(150, 400, 5)))
        self.assertFalse(self.el("btnUndo").is_enabled())
        self.assertEqual(self.png().getpixel((10, 55)), (15, 55, 137, 255))
        self.click("btnFlipH")
        self.frame()
        self.assertFalse(self.el("btnRedo").is_enabled())


class EditorInput(BrowserTest):
    def test_dialog_and_field_isolate_editor_commands(self):
        original = bands(200, 140)
        self.load(original)
        self.click("btnV2Copy")
        self.assertEqual(self.clipboard(), original)
        self.drag((40, 20), (40, 70))
        self.click("btnV2ExportMore")
        self.frame()
        # No OS clipboard reads. Exercise a PNG paste, fallback paste, file
        # drop and the keyboard paths while the export dialog is in front.
        self.js("""
            const bytes = Uint8Array.from(atob(arguments[0].split(',')[1]), c => c.charCodeAt(0));
            const data = new DataTransfer();
            data.items.add(new File([bytes], 'layer.png', {type:'image/png'}));
            for (const clipboardData of [data, new DataTransfer()]) {
              document.activeElement.dispatchEvent(new ClipboardEvent('paste', {
                clipboardData, bubbles:true, cancelable:true
              }));
            }
            document.querySelector('.canvas-box').dispatchEvent(new DragEvent('drop', {
              dataTransfer:data, bubbles:true, cancelable:true
            }));
            for (const key of ['x', 'z', 'v', 'Delete']) {
              window.dispatchEvent(new KeyboardEvent('keydown', {
                key, ctrlKey:key.length === 1, cancelable:true
              }));
            }
        """, image_url(Image.new("RGBA", (19, 24), PURPLE)))
        self.frame()
        self.assertTrue(self.el("v2ExportModal").is_displayed())
        self.assertEqual(self.js("return clipboardProbe.attempts"), 1)
        self.js("arguments[0].focus()", self.el("v2ExportFormat"))
        self.keys(Keys.ESCAPE)
        self.assertFalse(self.el("v2ExportModal").is_displayed())
        self.assertTrue(self.el("btnQuickDelete").is_displayed())
        self.assertFalse(self.el("btnUndo").is_enabled())
        self.assertEqual(self.png(), original)
        self.click("btnQuickDelete")
        self.size(200, 90)
        self.click("btnV2Help")
        self.js("window.dispatchEvent(new KeyboardEvent('keydown', {key:'z',ctrlKey:true}))")
        self.keys(Keys.ESCAPE)
        self.assertFalse(self.el("v2HelpModal").is_displayed())
        self.size(200, 90)
        self.click("btnText")
        self.click("textAnnotationInput")
        self.assertEqual(self.driver.switch_to.active_element, self.el("textAnnotationInput"))
        self.js("""
            const field = document.activeElement;
            field.dispatchEvent(new ClipboardEvent('paste', {bubbles:true, cancelable:true}));
            field.dispatchEvent(new KeyboardEvent('keydown', {key:'z', ctrlKey:true, bubbles:true}));
        """)
        self.frame()
        self.assertFalse(self.el("btnRedo").is_enabled())
        self.assertEqual(self.project()["overlays"], [])

    def test_pen_uses_release_coordinates(self):
        original = bands(260, 360)
        self.load(original)
        x, y = self.js("""const r = arguments[0].getBoundingClientRect();
                          return [r.left, r.top]""", self.el("mainCanvas"))

        def pen(kind, dx, dy):
            self.cdp("Input.dispatchMouseEvent", type=kind, pointerType="pen",
                     button="left", buttons=0 if kind == "mouseReleased" else 1,
                     x=x + dx, y=y + dy, clickCount=1)

        pen("mousePressed", 60, 50)
        pen("mouseMoved", 60, 90)
        pen("mouseReleased", 60, 125)
        self.frame()
        self.click("btnV2Copy")
        self.assertEqual(self.clipboard(), original.crop((0, 50, 260, 125)))
        self.click("btnArrow")
        pen("mousePressed", 25, 100)
        pen("mouseMoved", 55, 120)
        pen("mouseReleased", 90, 130)
        self.click("btnFreehand")
        pen("mousePressed", 60, 200)
        pen("mouseMoved", 100, 240)
        self.keys(Keys.ESCAPE)
        pen("mouseReleased", 130, 280)
        pen("mousePressed", 150, 290)
        pen("mouseReleased", 150, 290)
        arrow, dot = self.project()["annotations"]
        self.assertEqual(arrow["to"], {"x": 90, "y": 130})
        self.assertEqual(dot["points"], [{"x": 150, "y": 290}])


class Touch(BrowserTest):
    def test_dismiss_menu_and_cancel_number_drag(self):
        self.cdp("Emulation.setTouchEmulationEnabled", enabled=True, maxTouchPoints=1)
        self.cdp("Emulation.setDeviceMetricsOverride", width=390, height=844,
                 deviceScaleFactor=1, mobile=True)
        self.load(Image.new("RGBA", (260, 540), BLUE))
        left, top = self.js("""const r = arguments[0].getBoundingClientRect();
                               return [r.left, r.top]""", self.el("mainCanvas"))
        self.tap("btnFreehand")
        self.tap("btnV2More")
        self.touch((left + 30, top + 360))
        self.assertFalse(self.el("v2Overflow").is_displayed())
        self.assertFalse(self.el("btnUndo").is_enabled())
        self.tap("btnV2More")
        self.tap("btnNumber")
        self.assertEqual(self.el("btnNumber").get_attribute("aria-pressed"), "true")
        self.touch((left + 60, top + 60))
        self.touch((left + 60, top + 160))
        self.assertEqual(self.el("numberAnnotationInput").get_property("value"), "3")
        self.touch((left + 60, top + 60), (left + 110, top + 110), cancel=True)
        self.assertEqual(self.el("numberAnnotationInput").get_property("value"), "3")
        self.touch((left + 60, top + 260))
        self.tap("btnV2More")
        self.tap("btnV2ExportMore")
        file = self.download("btnV2ExportProject", ".isplice.json")
        doc = json.loads(file.read_text(encoding="utf-8"))
        self.assertEqual([a["val"] for a in doc["annotations"]], [1, 2, 3])
        self.assertEqual(doc["numberCounter"], 4)

    def test_pen_exits_pan_mode(self):
        self.cdp("Emulation.setTouchEmulationEnabled", enabled=True, maxTouchPoints=1)
        self.cdp("Emulation.setDeviceMetricsOverride", width=390, height=844,
                 deviceScaleFactor=1, mobile=True)
        self.load(Image.new("RGBA", (240, 360), BLUE))
        self.tap("btnV2Pan")
        self.assertEqual(self.el("btnV2Pan").get_attribute("aria-pressed"), "true")
        self.tap("btnFreehand")
        self.assertEqual(self.el("btnV2Pan").get_attribute("aria-pressed"), "false")
        left, top = self.js("""const r = arguments[0].getBoundingClientRect();
                               return [r.left, r.top]""", self.el("mainCanvas"))
        self.touch((left + 40, top + 80), (left + 160, top + 80))
        self.assertTrue(self.el("btnUndo").is_enabled())
        self.assertNotEqual(self.png().getpixel((100, 80)), BLUE)

    def touch(self, start, end=None, cancel=False):
        def action(event, point):
            points = [{"x": point[0], "y": point[1], "id": 1}] if point else []
            self.cdp("Input.dispatchTouchEvent", type=event, touchPoints=points)

        action("touchStart", start)
        if end:
            # A one-event jump looks like a fling to Chromium, which can
            # suppress the next tap. Feed a continuous drag across frames.
            for i in range(1, 7):
                action("touchMove", tuple(a + (b - a) * i / 6 for a, b in zip(start, end)))
                self.frame()
        action("touchCancel" if cancel else "touchEnd", None)
        self.frame()

    def tap(self, name):
        self.wait.until(lambda d: self.el(name).is_enabled() and self.el(name).is_displayed())
        point = self.js("""const r = arguments[0].getBoundingClientRect();
                           return [r.left + r.width / 2, r.top + r.height / 2]""", self.el(name))
        self.touch(point)

    def test_touch_core_actions(self):
        self.cdp("Emulation.setTouchEmulationEnabled", enabled=True, maxTouchPoints=1)
        original = bands(180, 180)
        for i, width in enumerate([390, 768, 1024, 1440]):
            self.cdp("Emulation.setDeviceMetricsOverride", width=width, height=844,
                     deviceScaleFactor=1, mobile=True)
            self.frame()
            self.assertEqual(self.js("return innerWidth"), width)
            if i:
                self.tap("btnV2AddTab")
            self.load(original)
            left, top = self.js("""const r = arguments[0].getBoundingClientRect();
                                   return [r.left, r.top]""", self.el("mainCanvas"))
            start, end = (left + 20, top + 30), (left + 20, top + 70)
            self.touch(start, end, cancel=True)
            self.assertFalse(self.el("btnQuickDelete").is_displayed())
            self.assertFalse(self.el("btnUndo").is_enabled())
            self.touch(start, end)
            self.tap("btnQuickDelete")
            self.size(180, 140)
            self.tap("btnUndo")
            self.size(180, 180)
            self.tap("btnV2Copy")
            self.assertEqual(self.clipboard(i), original)
            before = set(self.output.glob("*.png"))
            self.tap("btnSave")
            path = self.wait.until(lambda d: next(iter(set(self.output.glob("*.png")) - before), False))
            with Image.open(path) as image:
                self.assertEqual(image.convert("RGBA"), original)


if __name__ == "__main__":
    unittest.main(testRunner=unittest.TextTestRunner(verbosity=2, resultclass=Evidence))
