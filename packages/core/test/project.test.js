import test from "node:test";
import assert from "node:assert/strict";
import { serializeProject, validateProjectPayload } from "../src/project.js";

const image = "data:image/png;base64,iVBORw0KGgo=";
const v2 = {
  schemaVersion: 2,
  canvas: { width: 400, height: 240 },
  baseImageDataUrl: image,
  annotations: []
};

test("legacy v2 projects may omit overlays and optional IDs", () => {
  const overlay = { x: 5, y: 30, width: 32, height: 16, dataUrl: image };
  assert.equal(validateProjectPayload(v2).valid, true);
  assert.equal(validateProjectPayload({ ...v2, overlays: [overlay] }).valid, true);
  const saved = serializeProject({
    ...v2.canvas, baseImageDataUrl: image, overlays: [{ ...overlay, id: "layer-a" }]
  });
  assert.deepEqual(saved.overlays, [{ ...overlay, id: "layer-a" }]);
  assert.equal(validateProjectPayload(saved).valid, true);
});

test("bad dimensions, invalid geometry and a malformed second overlay reject the entire project", () => {
  const overlay = { x: 2, y: 5, width: 16, height: 16, dataUrl: image };
  for (const patch of [
    { canvas: null }, { canvas: { width: 0, height: 100 } },
    { canvas: { width: 64.5, height: 55 } }, { overlays: {} },
    { annotations: [null] }, { annotations: [{ type: "line", from: { x: 0, y: 1 } }] },
    { annotations: [{ type: "freehand", points: [{ x: "5", y: 1 }] }] }
  ]) {
    const result = validateProjectPayload({ ...v2, ...patch });
    assert.equal(result.valid, false, JSON.stringify(patch));
    assert.ok(result.error);
  }
  for (const bad of [null, { ...overlay, width: -1 }, { ...overlay, dataUrl: "not an image" }]) {
    const result = validateProjectPayload({ ...v2, overlays: [overlay, bad] });
    assert.equal(result.valid, false);
    assert.match(result.error, /2/);
  }
});
