export const PROJECT_SCHEMA_VERSION = 2;

export function serializeProject({
  title = "Untitled Splice",
  seamStyle = "solid",
  baseImageDataUrl,
  width,
  height,
  annotations = [],
  overlays = [],
  numberCounter = 1
}) {
  if (!baseImageDataUrl) {
    throw new Error("baseImageDataUrl is required to serialize a project");
  }
  return {
    schemaVersion: PROJECT_SCHEMA_VERSION,
    app: "ImageSplice Pro",
    exportedAt: new Date().toISOString(),
    title,
    seamStyle,
    canvas: { width, height },
    numberCounter,
    baseImageDataUrl,
    overlays: overlays.map((o) => ({
      id: o.id,
      x: o.x,
      y: o.y,
      width: o.width,
      height: o.height,
      dataUrl: o.dataUrl
    })),
    annotations: JSON.parse(JSON.stringify(annotations))
  };
}

export function validateProjectPayload(payload) {
  if (!payload || typeof payload !== "object") {
    return { valid: false, error: "Invalid JSON payload" };
  }
  if (payload.schemaVersion !== PROJECT_SCHEMA_VERSION) {
    return { valid: false, error: `Unsupported schemaVersion: ${payload.schemaVersion}` };
  }
  if (typeof payload.baseImageDataUrl !== "string" || !payload.baseImageDataUrl.startsWith("data:image/")) {
    return { valid: false, error: "Missing or invalid baseImageDataUrl" };
  }
  if (!Array.isArray(payload.annotations)) {
    return { valid: false, error: "annotations must be an array" };
  }
  return { valid: true };
}
