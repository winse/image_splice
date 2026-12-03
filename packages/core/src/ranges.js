/**
 * Unified 1D range arithmetic for vertical (Y) and horizontal (X) splice cuts.
 */
export const DEFAULT_CUT_GAP = 2;

export function normalizeRange(a, b, maxSpan) {
  const start = Math.max(0, Math.min(Math.round(a), Math.round(b)));
  const end = Math.min(maxSpan, Math.max(Math.round(a), Math.round(b)));
  return { start, end };
}

export function mergeRanges(ranges) {
  const valid = ranges
    .filter((r) => r && r.end > r.start)
    .map((r) => ({ start: r.start, end: r.end }))
    .sort((a, b) => a.start - b.start);

  const merged = [];
  for (const r of valid) {
    if (!merged.length || r.start > merged[merged.length - 1].end) {
      merged.push({ ...r });
    } else {
      merged[merged.length - 1].end = Math.max(merged[merged.length - 1].end, r.end);
    }
  }
  return merged;
}

export function addRange(ranges, range) {
  return mergeRanges([...ranges, range]);
}

export function subtractRange(ranges, sub) {
  const result = [];
  for (const r of ranges) {
    if (sub.end <= r.start || sub.start >= r.end) {
      result.push({ ...r });
    } else {
      if (sub.start > r.start) {
        result.push({ start: r.start, end: sub.start });
      }
      if (sub.end < r.end) {
        result.push({ start: sub.end, end: r.end });
      }
    }
  }
  return mergeRanges(result);
}

export function totalSelectedSpan(ranges) {
  return ranges.reduce((sum, r) => sum + (r.end - r.start), 0);
}

/**
 * Edge cuts (touching 0 or maxSpan) do not insert a merge seam.
 */
export function getCutGapForRange(range, maxSpan, seamGap = DEFAULT_CUT_GAP) {
  if (!range || seamGap <= 0) return 0;
  return range.start > 0 && range.end < maxSpan ? seamGap : 0;
}

export function totalCutGap(ranges, maxSpan, seamGap = DEFAULT_CUT_GAP) {
  return ranges.reduce((sum, r) => sum + getCutGapForRange(r, maxSpan, seamGap), 0);
}

export function getSeamGapSize(seamStyle) {
  if (seamStyle === "none") return 0;
  if (seamStyle === "jagged") return 10;
  if (seamStyle === "dashed") return 6;
  return DEFAULT_CUT_GAP; // "solid"
}
