import "./runtime.js";

export const {
  DEFAULT_CUT_GAP, normalizeRange, mergeRanges, addRange, subtractRange, totalSelectedSpan,
  getCutGapForRange, totalCutGap, getSeamGapSize, planCut
} = globalThis.ImageSpliceCore;
