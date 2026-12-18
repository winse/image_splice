import { getCutGapForRange, DEFAULT_CUT_GAP } from "./ranges.js";

/**
 * Computes the new 1D coordinate after deleting sorted, non-overlapping ranges.
 */
export function calculateNewCoord(oldPos, ranges, maxSpan, seamGap = DEFAULT_CUT_GAP) {
  let deletedBefore = 0;
  for (const r of ranges) {
    const gap = getCutGapForRange(r, maxSpan, seamGap);
    if (oldPos >= r.end) {
      deletedBefore += (r.end - r.start) - gap;
    } else if (oldPos > r.start) {
      deletedBefore += (oldPos - r.start);
      break;
    } else {
      break;
    }
  }
  return Math.max(0, Math.round(oldPos - deletedBefore));
}

function mapPoint(pt, axis, ranges, maxSpan, seamGap) {
  if (!pt) return pt;
  if (axis === "y") {
    return { x: pt.x, y: calculateNewCoord(pt.y, ranges, maxSpan, seamGap) };
  }
  return { x: calculateNewCoord(pt.x, ranges, maxSpan, seamGap), y: pt.y };
}

/**
 * Transforms all vector annotations (including vector mosaic masks) after a cut.
 */
export function transformAnnotations(annotations, axis, ranges, maxSpan, seamGap = DEFAULT_CUT_GAP) {
  return annotations.map((ann) => {
    const next = { ...ann };
    if (ann.from && ann.to) {
      next.from = mapPoint(ann.from, axis, ranges, maxSpan, seamGap);
      next.to = mapPoint(ann.to, axis, ranges, maxSpan, seamGap);
    } else if (ann.pos) {
      next.pos = mapPoint(ann.pos, axis, ranges, maxSpan, seamGap);
    } else if (Array.isArray(ann.points)) {
      next.points = ann.points.map((pt) => mapPoint(pt, axis, ranges, maxSpan, seamGap));
    } else if (ann.rect) {
      const r = ann.rect;
      if (axis === "y") {
        const y1 = calculateNewCoord(r.y, ranges, maxSpan, seamGap);
        const y2 = calculateNewCoord(r.y + r.h, ranges, maxSpan, seamGap);
        next.rect = { x: r.x, y: y1, w: r.w, h: Math.max(4, y2 - y1) };
      } else {
        const x1 = calculateNewCoord(r.x, ranges, maxSpan, seamGap);
        const x2 = calculateNewCoord(r.x + r.w, ranges, maxSpan, seamGap);
        next.rect = { x: x1, y: r.y, w: Math.max(4, x2 - x1), h: r.h };
      }
    }
    return next;
  });
}

export function transformPastedImages(layers, axis, ranges, maxSpan, seamGap = DEFAULT_CUT_GAP) {
  return layers.map((layer) => ({
    ...layer,
    x: axis === "x" ? calculateNewCoord(layer.x, ranges, maxSpan, seamGap) : layer.x,
    y: axis === "y" ? calculateNewCoord(layer.y, ranges, maxSpan, seamGap) : layer.y
  }));
}
