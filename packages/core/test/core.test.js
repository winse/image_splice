import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeRange,
  mergeRanges,
  addRange,
  subtractRange,
  totalSelectedSpan,
  getCutGapForRange,
  getSeamGapSize,
  calculateNewCoord,
  transformAnnotations,
  transformPastedImages,
  serializeProject,
  validateProjectPayload
} from "../src/index.js";

test("range normalization, merging, adding and subtracting", () => {
  assert.deepEqual(normalizeRange(250, 100, 500), { start: 100, end: 250 });
  assert.deepEqual(normalizeRange(-10, 999, 500), { start: 0, end: 500 });

  const merged = mergeRanges([
    { start: 100, end: 200 },
    { start: 180, end: 300 },
    { start: 400, end: 450 }
  ]);
  assert.deepEqual(merged, [
    { start: 100, end: 300 },
    { start: 400, end: 450 }
  ]);

  const added = addRange(merged, { start: 290, end: 410 });
  assert.deepEqual(added, [{ start: 100, end: 450 }]);

  const subbed = subtractRange(added, { start: 200, end: 300 });
  assert.deepEqual(subbed, [
    { start: 100, end: 200 },
    { start: 300, end: 450 }
  ]);
  assert.equal(totalSelectedSpan(subbed), 250);
});

test("edge cuts omit seam gap while middle cuts keep seam gap", () => {
  assert.equal(getCutGapForRange({ start: 0, end: 100 }, 500, 2), 0);
  assert.equal(getCutGapForRange({ start: 400, end: 500 }, 500, 2), 0);
  assert.equal(getCutGapForRange({ start: 100, end: 200 }, 500, 2), 2);
  assert.equal(getSeamGapSize("none"), 0);
  assert.equal(getSeamGapSize("solid"), 2);
  assert.equal(getSeamGapSize("dashed"), 6);
  assert.equal(getSeamGapSize("jagged"), 10);
});

test("coordinate transform shifts annotations and overlays accurately across Y and X cuts", () => {
  const rangesY = [{ start: 100, end: 200 }];
  assert.equal(calculateNewCoord(50, rangesY, 500, 2), 50);
  assert.equal(calculateNewCoord(150, rangesY, 500, 2), 100);
  assert.equal(calculateNewCoord(300, rangesY, 500, 2), 202);

  const anns = [
    { type: "arrow", from: { x: 20, y: 250 }, to: { x: 80, y: 310 } },
    { type: "text", pos: { x: 40, y: 300 }, val: "note" },
    { type: "mosaic", rect: { x: 10, y: 260, w: 120, h: 40 } },
    { type: "freehand", points: [{ x: 15, y: 50 }, { x: 25, y: 150 }, { x: 35, y: 300 }] }
  ];
  const movedY = transformAnnotations(anns, "y", rangesY, 500, 2);
  assert.equal(movedY[0].from.y, 152);
  assert.equal(movedY[0].to.y, 212);
  assert.equal(movedY[1].pos.y, 202);
  assert.equal(movedY[2].rect.y, 162);
  assert.equal(movedY[2].rect.h, 40);
  assert.deepEqual(movedY[3].points, [{ x: 15, y: 50 }, { x: 25, y: 100 }, { x: 35, y: 202 }]);

  const layers = [{ id: 1, x: 320, y: 280 }];
  const movedX = transformPastedImages(layers, "x", [{ start: 100, end: 200 }], 600, 10);
  assert.equal(movedX[0].x, 230);
  assert.equal(movedX[0].y, 280);
});

test("project serialization and schema validation", () => {
  const payload = serializeProject({
    title: "Demo",
    seamStyle: "jagged",
    baseImageDataUrl: "data:image/png;base64,iVBORw0KGgo=",
    width: 800,
    height: 1200,
    annotations: [{ type: "mosaic", rect: { x: 10, y: 20, w: 100, h: 30 } }]
  });
  assert.equal(payload.schemaVersion, 2);
  assert.equal(validateProjectPayload(payload).valid, true);
  assert.equal(validateProjectPayload({ schemaVersion: 1 }).valid, false);
});
