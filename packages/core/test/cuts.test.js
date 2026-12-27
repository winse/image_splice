import test from "node:test";
import assert from "node:assert/strict";
import * as core from "../src/index.js";

const range = (start, end) => ({ start, end });
const span = (src, dst, length) => ({ src, dst, length });

test("round once at original resolution, clamp both ends and discard empty drags", () => {
  const drag = core.normalizeRange(20 / 1.2, 10 / 1.2, 100);
  assert.deepEqual(drag, range(8, 17));
  assert.deepEqual(core.normalizeRange(-20, 140, 100), range(0, 100));
  for (const [a, b] of [[-30, -1], [101, 150], [3.8, 4.1], [NaN, 10]]) {
    assert.equal(core.normalizeRange(a, b, 100), null);
  }
  assert.equal(core.totalSelectedSpan([drag]), 9);
  const plan = core.planCut([drag], 100, 0);
  assert.equal(plan.size, 91);
  assert.deepEqual(plan.segments, [span(0, 0, 8), span(17, 8, 83)]);
  assert.deepEqual(plan.seams, []);
  assert.equal(core.planCut([], 100, 0), null);
  assert.equal(core.planCut([range(-1, 60), range(60, 104)], 100, 2), null);
});

test("merge touching ranges before subtraction; edges consume no seam", () => {
  const input = [range(90, 100), range(30, 40), range(0, 5), range(20, 30)];
  const ranges = core.subtractRange(core.mergeRanges(input), range(25, 35));
  assert.deepEqual(ranges, [range(0, 5), range(20, 25), range(35, 40), range(90, 100)]);
  const plan = core.planCut(ranges, 100, 2);
  assert.deepEqual([plan.removed, plan.gapTotal, plan.size], [25, 4, 79]);
  assert.deepEqual(plan.segments, [span(5, 0, 15), span(25, 17, 10), span(40, 29, 50)]);
  assert.deepEqual(plan.seams, [span(20, 15, 2), span(35, 27, 2)]);
  assert.equal(core.calculateNewCoord(40, ranges, 100, 2), 29);
  assert.equal(core.calculateNewCoord(38, ranges, 100, 2), 27);
});

test("a seam precedes the first retained pixel, including annotation endpoints", () => {
  const ranges = [range(100, 200)];
  for (const [style, gap] of [["none", 0], ["solid", 2], ["jagged", 10], ["dashed", 6]]) {
    const plan = core.planCut(ranges, 500, core.getSeamGapSize(style));
    assert.equal(plan.size, 400 + gap);
    for (const axis of ["x", "y"]) {
      const point = value => ({ x: 37, y: 37, [axis]: value });
      const input = [
        { id: 1, type: "freehand", points: [99, 100, 150, 200, 201].map(point) },
        { id: 2, type: "number", pos: point(200), val: 7 },
        { id: 3, type: "arrow", from: point(99), to: point(201) }
      ];
      const [pen, number, arrow] = core.transformAnnotations(input, axis, ranges, 500, gap);
      assert.deepEqual(pen.points, [99, 100, 100, 100 + gap, 101 + gap].map(point));
      assert.deepEqual(number, { ...input[1], pos: point(100 + gap) });
      assert.deepEqual([arrow.from, arrow.to], [point(99), point(101 + gap)]);
      assert.deepEqual(input[1].pos, point(200));
    }
  }
});

test("overlay geometry uses display pixels and leaves transparent space over seams", () => {
  const plan = core.planCut([range(20, 40)], 100, 2);
  for (const axis of ["x", "y"]) {
    const size = axis === "x" ? "width" : "height";
    const layer = (pos, length) => ({
      id: "A", src: "original", x: 3, y: 4, width: 17, height: 18, [axis]: pos, [size]: length
    });
    const cut = (pos, length) => core.planLayerCut(layer(pos, length), axis, plan);
    assert.deepEqual(cut(10, 50), {
      layer: layer(10, 32), segments: [span(0, 0, 10), span(30, 12, 20)]
    });
    assert.deepEqual(cut(70, 20), { layer: layer(52, 20), segments: null });
    assert.equal(cut(23, 10), null);
    assert.deepEqual(cut(23, 20), { layer: layer(22, 3), segments: [span(17, 0, 3)] });
    assert.deepEqual(cut(10, 20), { layer: layer(10, 10), segments: [span(0, 0, 10)] });
    assert.deepEqual(cut(40, 5), { layer: layer(22, 5), segments: null });
    assert.deepEqual(cut(10, 10), { layer: layer(10, 10), segments: null });
  }
});

test("two axes and several cuts retain only intersecting strips, without mutating the input", () => {
  const before = Object.freeze({ id: 7, x: 12, y: 2, width: 38, height: 30 });
  const y = core.planCut([range(0, 5), range(10, 20), range(29, 32)], 50, 2);
  const afterY = core.planLayerCut(before, "y", y);
  assert.deepEqual(afterY.segments, [span(3, 0, 5), span(18, 7, 9)]);
  const afterX = core.planLayerCut(afterY.layer, "x", core.planCut([range(12, 30)], 50, 0));
  assert.deepEqual(afterX.layer, { id: 7, x: 12, y: 0, width: 20, height: 16 });
  assert.deepEqual(afterX.segments, [span(18, 0, 20)]);
});

test("the geometry-only layer API preserves IDs, stacking and rejected selections", () => {
  const layers = [
    { id: "A", y: 10, height: 50 },
    { id: "B", y: 70, height: 20 },
    { id: "C", y: 23, height: 10 }
  ];
  const transform = (...ranges) => core.transformPastedImages(layers, "y", ranges, 100, 2);
  assert.deepEqual(transform(range(20, 40)), [
    { id: "A", y: 10, height: 32 },
    { id: "B", y: 52, height: 20 }
  ]);
  assert.deepEqual(transform(), layers);
  assert.deepEqual(transform(range(0, 100)), layers);
});
