import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import * as core from "../src/index.js";

test("the ESM package re-exports the same API as the standalone classic script", () => {
  const source = readFileSync(new URL("../src/runtime.js", import.meta.url), "utf8");
  const sandbox = {};
  runInNewContext(source, sandbox);
  assert.deepEqual(Object.keys(sandbox.ImageSpliceCore).sort(), Object.keys(core).sort());
  assert.deepEqual(Object.keys(sandbox), ["ImageSpliceCore"]);
  for (const [key, value] of Object.entries(core)) {
    assert.equal(globalThis.ImageSpliceCore[key], value, key);
  }
});

test("seam rectangles follow the cut axis, with no drawing in seamless mode", () => {
  for (const axis of ["x", "y"]) {
    const calls = [];
    const strokes = [];
    const ctx = {
      save() {}, restore() {}, beginPath() {}, setLineDash() {}, moveTo() {}, lineTo() {},
      fillRect(...args) { calls.push(args); },
      stroke() { strokes.push(this.lineWidth); }
    };
    const draw = (style, gapSize) => core.drawSeam(ctx, { axis, pos: 5, span: 101, style, gapSize });
    draw("none", 0);
    assert.deepEqual(calls, []);
    draw("solid", 2);
    draw("jagged", 10);
    draw("dashed", 6);
    assert.deepEqual(calls, [2, 10, 6].map(gap => axis === "x" ? [5, 0, gap, 101] : [0, 5, 101, gap]));
    assert.deepEqual(strokes, [1.25, 1.25, 1.5]);
  }
});
