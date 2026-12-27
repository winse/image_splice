// Shared by the offline editor, the inline Pages build and the ESM exports.
// Keep this file free of DOM lookups and module syntax.
globalThis.ImageSpliceCore = (() => {
  "use strict";

  const DEFAULT_CUT_GAP = 2;
  const SEAM_GAPS = { none: 0, solid: DEFAULT_CUT_GAP, jagged: 10, dashed: 6 };

  function getSeamGapSize(style) {
    return Object.hasOwn(SEAM_GAPS, style) ? SEAM_GAPS[style] : DEFAULT_CUT_GAP;
  }

  // The endpoints, not their difference, determine pixel boundaries.
  function normalizeRange(a, b, maxSpan = Infinity) {
    if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
    const start = Math.max(0, Math.round(Math.min(a, b)));
    const end = Math.min(maxSpan, Math.round(Math.max(a, b)));
    return end > start ? { start, end } : null;
  }

  function mergeRanges(ranges, maxSpan = Infinity) {
    const sorted = ranges
      .map(r => r && normalizeRange(r.start, r.end, maxSpan))
      .filter(Boolean)
      .sort((a, b) => a.start - b.start);
    const merged = [];
    for (const r of sorted) {
      const last = merged[merged.length - 1];
      if (last && r.start <= last.end) last.end = Math.max(last.end, r.end);
      else merged.push(r);
    }
    return merged;
  }

  function addRange(ranges, range) {
    return mergeRanges([...ranges, range]);
  }

  function subtractRange(ranges, sub) {
    const cut = sub && normalizeRange(sub.start, sub.end);
    const result = [];
    for (const r of mergeRanges(ranges)) {
      if (!cut || cut.end <= r.start || cut.start >= r.end) {
        result.push(r);
      } else {
        if (cut.start > r.start) result.push({ start: r.start, end: cut.start });
        if (cut.end < r.end) result.push({ start: cut.end, end: r.end });
      }
    }
    return result;
  }

  function totalSelectedSpan(ranges) {
    return ranges.reduce((sum, r) => sum + r.end - r.start, 0);
  }

  function getCutGapForRange(range, maxSpan, seamGap = DEFAULT_CUT_GAP) {
    return range && range.start > 0 && range.end < maxSpan && seamGap > 0 ? seamGap : 0;
  }

  function totalCutGap(ranges, maxSpan, seamGap = DEFAULT_CUT_GAP) {
    return ranges.reduce((sum, r) => sum + getCutGapForRange(r, maxSpan, seamGap), 0);
  }

  // All coordinates refer to one axis. A null result rejects an empty or
  // destructive edit. Whole-axis selection remains valid for copy operations.
  function planCut(input, maxSpan, seamGap = DEFAULT_CUT_GAP) {
    const ranges = mergeRanges(input, maxSpan);
    const removed = totalSelectedSpan(ranges);
    if (!removed || removed >= maxSpan) return null;

    const segments = [];
    const seams = [];
    let src = 0;
    let dst = 0;
    let gapTotal = 0;
    function keepUntil(end) {
      const length = end - src;
      if (length > 0) segments.push({ src, dst, length });
      dst += length;
    }
    for (const r of ranges) {
      keepUntil(r.start);
      const length = getCutGapForRange(r, maxSpan, seamGap);
      if (length) {
        seams.push({ src: r.start, dst, length });
        dst += length;
        gapTotal += length;
      }
      src = r.end;
    }
    keepUntil(maxSpan);
    return { ranges, removed, gapTotal, size: dst, segments, seams };
  }

  // Ranges are sorted and disjoint. Keep fractional geometry on vectors:
  // only raster selections have to land on whole pixels.
  function calculateNewCoord(oldPos, ranges, maxSpan, seamGap = DEFAULT_CUT_GAP) {
    let offset = 0;
    for (const r of ranges) {
      if (oldPos < r.start) break;
      if (oldPos < r.end) return r.start - offset;
      offset += r.end - r.start - getCutGapForRange(r, maxSpan, seamGap);
    }
    return oldPos - offset;
  }

  function transformAnnotations(annotations, axis, ranges, maxSpan, seamGap = DEFAULT_CUT_GAP) {
    const map = value => calculateNewCoord(value, ranges, maxSpan, seamGap);
    const point = pt => ({ ...pt, [axis]: map(pt[axis]) });
    return annotations.map(ann => {
      if (ann.from && ann.to) return { ...ann, from: point(ann.from), to: point(ann.to) };
      if (ann.pos) return { ...ann, pos: point(ann.pos) };
      if (Array.isArray(ann.points)) return { ...ann, points: ann.points.map(point) };
      if (ann.rect) {
        const size = axis === "y" ? "h" : "w";
        const start = map(ann.rect[axis]);
        const end = map(ann.rect[axis] + ann.rect[size]);
        return { ...ann, rect: { ...ann.rect, [axis]: start, [size]: Math.max(4, end - start) } };
      }
      return { ...ann };
    });
  }

  /**
   * Intersect a layer's display rectangle with the retained strips of a cut.
   * Return null if the whole layer disappears. A translated, uncut layer has
   * segments=null and can continue to use its original full-resolution source.
   *
   * For a cropped layer, src is relative to the OLD display origin, dst to
   * the NEW display origin. Both offsets and length are in displayed pixels,
   * even for a scaled source. Draw at display resolution, copying only the
   * listed strips onto a transparent canvas of the returned width/height.
   * Only the cut axis changes. Internal gaps reveal the seam on the base.
   */
  function planLayerCut(layer, axis, plan) {
    const size = axis === "y" ? "height" : "width";
    const start = layer[axis];
    const end = start + layer[size];
    const segments = [];
    let origin;
    for (const strip of plan.segments) {
      const from = Math.max(strip.src, start);
      const to = Math.min(strip.src + strip.length, end);
      if (from >= to) continue;
      const dest = strip.dst + from - strip.src;
      if (!segments.length) origin = dest;
      segments.push({ src: from - start, dst: dest - origin, length: to - from });
    }
    if (!segments.length) return null;
    const last = segments[segments.length - 1];
    const unchanged = segments.length === 1 && last.length === layer[size];
    return {
      layer: { ...layer, [axis]: origin, [size]: last.dst + last.length },
      segments: unchanged ? null : segments
    };
  }

  // Compatibility helper for geometry-only consumers, including point anchors.
  // Editors rebuilding raster sources use planLayerCut for the slice offsets.
  function transformPastedImages(layers, axis, ranges, maxSpan, seamGap = DEFAULT_CUT_GAP) {
    const plan = planCut(ranges, maxSpan, seamGap);
    if (!plan) return layers.map(layer => ({ ...layer }));
    return layers.flatMap(layer => {
      if (layer[axis === "y" ? "height" : "width"] == null) {
        return [{ ...layer, [axis]: calculateNewCoord(layer[axis], plan.ranges, maxSpan, seamGap) }];
      }
      const cut = planLayerCut(layer, axis, plan);
      return cut ? [cut.layer] : [];
    });
  }

  function drawSeam(ctx, { axis, pos, span, gapSize, style, color = "#64748b", bgColor = "#ffffff" }) {
    if (!ctx || style === "none" || gapSize <= 0) return;
    const horizontal = axis === "y";
    const point = (along, across) => horizontal ? [along, across] : [across, along];
    ctx.save();
    ctx.fillStyle = style === "solid" ? color : bgColor;
    ctx.fillRect(...point(0, pos), ...point(span, gapSize));
    ctx.strokeStyle = color;
    if (style === "dashed") {
      ctx.lineWidth = 1.5;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(...point(0, pos + gapSize / 2));
      ctx.lineTo(...point(span, pos + gapSize / 2));
      ctx.stroke();
    } else if (style === "jagged") {
      const step = 10;
      const amp = Math.max(2, gapSize / 2 - 1);
      ctx.lineWidth = 1.25;
      for (const base of [pos + 1, pos + gapSize - amp - 1]) {
        ctx.beginPath();
        ctx.moveTo(...point(0, base));
        for (let i = 0; i < span; i += step) {
          ctx.lineTo(...point(i + step / 2, base + amp));
          ctx.lineTo(...point(i + step, base));
        }
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  const PROJECT_SCHEMA_VERSION = 2;

  function serializeProject({
    title = "Untitled Splice", seamStyle = "solid", baseImageDataUrl,
    width, height, documentBounds, annotations = [], overlays = [], numberCounter = 1
  }) {
    if (!baseImageDataUrl) throw new Error("baseImageDataUrl is required to serialize a project");
    return {
      schemaVersion: PROJECT_SCHEMA_VERSION,
      app: "ImageSplice Pro",
      exportedAt: new Date().toISOString(),
      title,
      seamStyle,
      canvas: { width, height },
      ...(documentBounds && { documentBounds: { width: documentBounds.width, height: documentBounds.height } }),
      numberCounter,
      baseImageDataUrl,
      overlays: overlays.map(o => ({
        id: o.id, x: o.x, y: o.y, width: o.width, height: o.height, dataUrl: o.dataUrl
      })),
      annotations: JSON.parse(JSON.stringify(annotations))
    };
  }

  const positiveInt = n => Number.isSafeInteger(n) && n > 0;
  const validPoint = pt => Number.isFinite(pt?.x) && Number.isFinite(pt?.y);
  const imageUrl = src => typeof src === "string" && src.startsWith("data:image/");

  function validAnnotation(ann) {
    switch (ann?.type) {
      case "arrow":
      case "line":
      case "rect":
      case "circle":
        return validPoint(ann.from) && validPoint(ann.to);
      case "text":
      case "number":
        return validPoint(ann.pos) && ann.val != null;
      case "freehand":
        return Array.isArray(ann.points) && ann.points.length > 0 && ann.points.every(validPoint);
      case "mosaic":
        return validPoint(ann.rect) && ann.rect.w > 0 && ann.rect.h > 0;
      default:
        return false;
    }
  }

  // Validate structure before decoding. The caller must still decode every
  // image and verify the base dimensions before publishing a new document.
  function validateProjectPayload(payload, { editable = false } = {}) {
    const invalid = (errorCode, error, errorArgs = {}) => ({ valid: false, error, errorCode, errorArgs });
    if (!payload || typeof payload !== "object") return invalid("invalidProject", "Invalid JSON payload");
    if (payload.schemaVersion !== PROJECT_SCHEMA_VERSION) {
      const version = payload.schemaVersion;
      if (typeof version !== "string" && typeof version !== "number") {
        return invalid("invalidProject", "Missing or invalid schemaVersion");
      }
      return invalid("unsupportedVersion", `Unsupported schemaVersion: ${version}`, { version });
    }
    if (!positiveInt(payload.canvas?.width) || !positiveInt(payload.canvas?.height)) {
      return invalid("invalidCanvas", "Missing or invalid canvas dimensions");
    }
    const bounds = payload.documentBounds;
    if (bounds !== undefined && (!positiveInt(bounds?.width) || !positiveInt(bounds?.height) ||
        bounds.width > payload.canvas.width || bounds.height > payload.canvas.height)) {
      return invalid("invalidBounds", "Invalid original image dimensions");
    }
    if (!imageUrl(payload.baseImageDataUrl)) return invalid("invalidBaseImage", "Missing or invalid baseImageDataUrl");
    if (!Array.isArray(payload.annotations)) return invalid("invalidAnnotations", "annotations must be an array");
    for (const [i, ann] of payload.annotations.entries()) {
      const index = i + 1;
      if (!validAnnotation(ann)) return invalid("invalidAnnotation", `Invalid annotation ${index}`, { index });
      // Core supports geometry transforms on legacy mosaic rectangles. The
      // editor only renders pixelation already applied to the base bitmap.
      if (editable && ann.type === "mosaic") {
        return invalid("unsupportedMosaic", `Annotation ${index}: unsupported vector mosaic`, { index });
      }
    }
    const { overlays = [] } = payload;
    if (!Array.isArray(overlays)) return invalid("invalidOverlays", "overlays must be an array");
    for (const [index, layer] of overlays.entries()) {
      if (!validPoint(layer) || !imageUrl(layer.dataUrl) ||
          (layer.width !== undefined && !positiveInt(layer.width)) ||
          (layer.height !== undefined && !positiveInt(layer.height))) {
        return invalid("invalidOverlay", `Invalid overlay ${index + 1}`, { index: index + 1 });
      }
    }
    return { valid: true };
  }

  return Object.freeze({
    DEFAULT_CUT_GAP, normalizeRange, mergeRanges, addRange, subtractRange, totalSelectedSpan,
    getCutGapForRange, totalCutGap, getSeamGapSize, planCut, calculateNewCoord,
    transformAnnotations, transformPastedImages, planLayerCut, drawSeam,
    PROJECT_SCHEMA_VERSION, serializeProject, validateProjectPayload
  });
})();
