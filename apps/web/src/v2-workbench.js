(function initImageSpliceV2() {
  let savedLang = null; try { savedLang = localStorage.getItem("imagesplice_lang"); } catch (_e) {}
  let currentLang = savedLang || (navigator.language && navigator.language.toLowerCase().startsWith("zh") ? "zh" : "en");
  if (!I18N[currentLang]) currentLang = "zh";
  const { serializeProject, validateProjectPayload } = window.ImageSpliceCore;
  let panMode = false;
  const btnPasteLocal = document.getElementById("btnV2PasteLocal");
  const btnPan = document.getElementById("btnV2Pan");
  const btnCut = document.getElementById("btnV2Cut");
  const btnMore = document.getElementById("btnV2More");
  const overflow = document.getElementById("v2Overflow");
  const btnSaveAs = document.getElementById("btnV2SaveAs");
  const warningEl = document.getElementById("v2SaveWarning");
  let isSpacePanning = false;
  let panStart = null;

  const t = (key) => (I18N[currentLang] && I18N[currentLang][key]) || I18N.zh[key] || key;

  const btnDrafts = document.getElementById("btnV2Drafts");
  const btnImport = document.getElementById("btnV2Import");
  const btnDemo = document.getElementById("btnV2Demo");
  const btnLang = document.getElementById("btnV2Lang");
  const btnHelp = document.getElementById("btnV2Help");
  const btnCopy = document.getElementById("btnV2Copy");
  const btnExportMore = document.getElementById("btnV2ExportMore");
  const btnSaveDraft = document.getElementById("btnV2SaveDraft");
  const seamControls = document.getElementById("v2SeamControls");
  const seamSelect = document.getElementById("v2SeamStyle");
  const seamToggle = document.getElementById("v2SeamToggle");
  const seamToggleWrap = document.getElementById("v2SeamToggleWrap");
  const seamToggleLabel = document.getElementById("v2SeamToggleLabel");
  const fileInput = document.getElementById("v2FileInput");
  const btnEmptyDemo = document.getElementById("btnEmptyDemo");
  const btnEmptyUpload = document.getElementById("btnEmptyUpload");

  const drawer = document.getElementById("v2DraftsDrawer");
  const drawerList = document.getElementById("v2DraftsList");
  const btnDrawerClose = document.getElementById("btnV2DrawerClose");

  const exportModal = document.getElementById("v2ExportModal");
  const btnExportClose = document.getElementById("btnV2ExportClose");
  const exportFormat = document.getElementById("v2ExportFormat");
  const exportQuality = document.getElementById("v2ExportQuality");
  const exportQualityVal = document.getElementById("v2ExportQualityVal");
  const exportSizeEst = document.getElementById("v2ExportSizeEst");
  const btnExportDownload = document.getElementById("btnV2ExportDownload");
  const btnExportProject = document.getElementById("btnV2ExportProject");
  const btnExportPdf = document.getElementById("btnV2ExportPdf");

  const helpModal = document.getElementById("v2HelpModal");
  const btnHelpClose = document.getElementById("btnV2HelpClose");

  // Sync seam style globally with v1 cut functions (default: "none" — no divider line; toggleable & persisted)
  const VALID_SEAM_STYLES = new Set(["none", "solid", "jagged", "dashed"]);
  let savedDefaultSeam = "none";
  let lastVisibleSeamStyle = "solid";
  try {
    const rawSaved = localStorage.getItem("imagesplice_seam_style");
    if (rawSaved && VALID_SEAM_STYLES.has(rawSaved)) savedDefaultSeam = rawSaved;
    const rawVisible = localStorage.getItem("imagesplice_last_visible_seam");
    if (rawVisible && rawVisible !== "none" && VALID_SEAM_STYLES.has(rawVisible)) {
      lastVisibleSeamStyle = rawVisible;
    } else if (savedDefaultSeam !== "none") {
      lastVisibleSeamStyle = savedDefaultSeam;
    }
  } catch (_e) {}

  function applySeamStyle(nextStyle, opts) {
    const normalized = VALID_SEAM_STYLES.has(nextStyle) ? nextStyle : "none";
    const persist = !opts || opts.persist !== false;
    const previous = window.__v2SeamStyle;
    window.__v2SeamStyle = normalized;
    if (normalized !== "none") {
      lastVisibleSeamStyle = normalized;
    }
    if (seamSelect) seamSelect.value = normalized;
    if (seamToggle) seamToggle.checked = normalized !== "none";
    if (seamToggleWrap) seamToggleWrap.classList.toggle("is-active", normalized !== "none");
    if (persist) {
      if (imageData && normalized !== previous) markChanged();
      savedDefaultSeam = normalized;
      try {
        localStorage.setItem("imagesplice_seam_style", normalized);
        localStorage.setItem("imagesplice_last_visible_seam", lastVisibleSeamStyle);
      } catch (_e) {}
    }
  }

  applySeamStyle(savedDefaultSeam, { persist: false });

  if (seamToggle) {
    seamToggle.addEventListener("change", () => {
      const next = seamToggle.checked ? lastVisibleSeamStyle : "none";
      applySeamStyle(next, { persist: true });
      if (seamSelect) {
        setStatus(seamSelect.selectedOptions[0]?.text || next);
      }
    });
  }
  if (seamSelect) {
    seamSelect.addEventListener("change", () => {
      applySeamStyle(seamSelect.value, { persist: true });
      setStatus(seamSelect.selectedOptions[0]?.text || seamSelect.value);
    });
  }

  // Expose v2 button enabled state & range-only seam controls sync
  function syncV2Buttons() {
    const hasImg = Boolean(imageData);
    const isRangeTool = hasImg && (
      typeof currentTool !== "undefined"
        ? currentTool === "range"
        : Boolean(btnSelect && btnSelect.classList.contains("active"))
    );
    if (btnCopy) btnCopy.disabled = !hasImg;
    btnCut.hidden = !hasImg || !(hasSelection() || getSelectedElement()?.kind === "pastedImage");
    btnPan.disabled = !hasImg;
    if (btnExportMore) btnExportMore.disabled = !hasImg;
    if (btnSaveDraft) btnSaveDraft.disabled = !hasImg;
    if (seamControls) seamControls.hidden = !isRangeTool;
    if (seamToggle) seamToggle.disabled = !isRangeTool;
    if (seamSelect) seamSelect.disabled = !isRangeTool;
  }
  const observer = new MutationObserver(syncV2Buttons);
  if (btnSave) observer.observe(btnSave, { attributes: true, attributeFilter: ["disabled"] });
  if (btnSelect) observer.observe(btnSelect, { attributes: true, attributeFilter: ["class", "aria-pressed", "disabled"] });
  syncV2Buttons();
  // Drawers, tool columns and save warnings can reposition the canvas without
  // a window resize. Refresh hit testing throughout layout transitions.
  const layoutObserver = new ResizeObserver(invalidateCanvasRect);
  layoutObserver.observe(canvasBox);

  // Bilingual UI application
  function applyI18n() {
    document.documentElement.lang = currentLang === "zh" ? "zh-CN" : "en";
    document.title = currentLang === "zh" ? "ImageSplice · 长图剪接与标注" : "ImageSplice · Splice and annotate";
    if (btnLang) btnLang.textContent = currentLang === "zh" ? "中文 | EN" : "EN | 中文";
    const map = [
      [btnDrafts, "drafts"],
      [btnPasteLocal, "pasteLocal"], [btnMore, "more"],
      [btnSaveAs, "draftAs"], [document.getElementById("btnV2RecoveryExport"), "exportNow"],
      [btnCut, "cut"], [btnQuickDelete, "remove"], [document.getElementById("v2EmptyHint"), "emptyHint"],
      [btnImport, "importFile"],
      [btnDemo, "demo"],
      [btnHelp, "help"],
      [document.getElementById("btnV2Maximize"), "maximize"],
      [document.getElementById("btnV2ExitMaximize"), "exitMaximize"],
      [btnCopy, "copy"],
      [btnExportMore, "exportMore"],
      [btnSaveDraft, "saveDraft"],
      [btnUndo, "btnUndo"],
      [btnRedo, "btnRedo"],

      [btnSave, "btnSave"],
      [btnEmptyDemo, "emptyDemoBtn"],
      [btnEmptyUpload, "emptyUploadBtn"],
      [btnExportDownload, "exportDownload"],
      [btnExportProject, "exportProject"],
      [btnExportPdf, "exportPdf"]
    ];
    for (const [el, k] of map) {
      if (el) el.textContent = t(k);
    }
    const titleMap = [
      [btnSelect, "btnSelect"], [btnMosaic, "btnMosaic"], [btnFreehand, "btnFreehand"],
      [btnArrow, "btnArrow"], [btnLine, "btnLine"], [btnRect, "btnRect"],
      [btnCircle, "btnCircle"], [btnNumber, "btnNumber"], [btnText, "btnText"],
      [btnZoomReset, "btnZoomReset"], [btnRotateL, "btnRotateL"], [btnRotateR, "btnRotateR"],
      [btnFlipH, "btnFlipH"], [btnFlipV, "btnFlipV"], [btnReset, "btnReset"]
    ];
    for (const [el, k] of titleMap) {
      if (el) {
        el.title = t(k);
        el.setAttribute("aria-label", t(k));
      }
    }
    const textMap = [
      ["v2EmptyTitle", "emptyTitle"],
      ["v2EmptySub", "emptySub"],
      ["v2DraftsTitle", "draftsTitle"],
      ["v2ExportTitle", "exportTitle"],
      ["v2ExportFormatLabel", "exportFormat"],
      ["v2ExportQualityLabel", "exportQuality"],
      ["v2ExportSizeLabel", "exportSize"],
      ["v2HelpTitle", "helpTitle"],
      ["v2SubHint", "subHint"],
      ["v2PrivacyPill", "privacyPill"]
    ];
    for (const [id, k] of textMap) {
      const el = document.getElementById(id);
      if (el) el.textContent = t(k);
    }
    document.querySelectorAll("[data-i18n-label]").forEach((el) => {
      const key = el.getAttribute("data-i18n-label");
      if (key) el.textContent = t(key);
    });
    if (seamToggleLabel) {
      seamToggleLabel.textContent = t("seamToggle");
    }
    if (seamSelect) {
      const labelByValue = {
        none: t("seamNone"),
        solid: t("seamSolid"),
        jagged: t("seamJagged"),
        dashed: t("seamDashed")
      };
      Array.from(seamSelect.options).forEach((opt) => {
        if (labelByValue[opt.value]) opt.textContent = `${t("seamLabel")}: ${labelByValue[opt.value]}`;
      });
    }
    document.querySelector(".v2-shortcut-table").querySelectorAll("tr").forEach((row, i) => {
      const labels = t("shortcuts")[i];
      if (labels) Array.from(row.cells).forEach((cell, j) => { cell.textContent = labels[j]; });
    });
    Array.from(exportFormat.options).forEach((option, index) => {
      option.textContent = t("qualityOptions")[index];
    });
    textAnnotationInput.placeholder = t("textPrompt");
    for (const [el, key] of [
      [canvas, "canvasLabel"], [tabBarEl, "tabsLabel"], [toolRailEl, "railLabel"],
      [drawer, "draftsTitle"],
      [strokeColorInput, "colorLabel"], [strokeWidthInput, "widthLabel"],
      [btnDrawerClose, "close"], [btnHelpClose, "close"], [btnExportClose, "close"],
      [document.getElementById("btnV2DismissWarning"), "close"]
    ]) el.setAttribute("aria-label", t(key));
    for (const [el, key] of [
      [btnDrafts, "drafts"], [btnHelp, "help"], [btnCopy, "copy"],
      [btnMaximize, "maximize"], [btnExitMaximize, "exitMaximize"],
      [seamToggleWrap, "seamToggle"], [seamSelect, "seamLabel"],
      [btnUndo, "btnUndo"], [btnRedo, "btnRedo"], [btnSave, "btnSave"]
    ]) el.title = t(key);
    document.querySelector('label[for="numberAnnotationInput"]').textContent = t("numberLabel");
    updatePan();
    updateSaveWarning();
    updateRailToggleTitle(toolRailEl.classList.contains("two-col"));
    renderTabs();
    clearMetricsCache();
    updateMetrics();
  }

  function usesDefaultText() {
    return !getActiveTab().textEdited && selectedAnnotation?.type !== "text" &&
      textAnnotationInput.value === t("textDefault");
  }

  if (btnLang) {
    btnLang.addEventListener("click", () => {
      const translateText = usesDefaultText();
      currentLang = currentLang === "zh" ? "en" : "zh";
      if (translateText) textAnnotationInput.value = t("textDefault");
      try { localStorage.setItem("imagesplice_lang", currentLang); } catch (_e) {}
      applyI18n();
      if (drawer.classList.contains("open")) renderDraftsList();
    });
  }
  textAnnotationInput.addEventListener("input", () => { getActiveTab().textEdited = true; });

  function buildComposedCanvas() {
    return createComposedCanvas();
  }

  function encodedImage(source, mime = "image/png", quality) {
    const url = source.toDataURL(mime, quality);
    if (!url?.startsWith("data:" + mime + ";base64,") || url.length < 32) {
      throw new Error(t("extractionFailed"));
    }
    return url;
  }

  let inAppClipboard = null;
  let clipboardRequest = 0;

  function clipboardTarget(cut) {
    const axes = ["Y", "X"].filter((axis) => cuts[axis].length);
    if (axes.length > 1) throw new Error(t("mixedCut"));
    if (axes.length) {
      const axis = axes[0];
      const ranges = mergeRanges(cuts[axis]);
      const length = totalSelectedLength(ranges);
      const limit = axis === "Y" ? canvas.height : canvas.width;
      if (length <= 0 || length > limit) throw new Error(t("extractionFailed"));
      if (cut && length === limit) throw new Error(t("fullCut"));
      return { kind: "strips", axis, ranges, length };
    }
    const selected = getSelectedElement();
    if (selected?.kind === "pastedImage") return selected;
    if (cut) throw new Error(t("noCut"));
    return { kind: "whole" };
  }

  function extractSelectedRegionCanvas(target) {
    if (target.kind === "whole") return buildComposedCanvas();
    const out = document.createElement("canvas");
    if (target.kind === "pastedImage") {
      const layer = target.item;
      const src = getPastedImageSource(layer);
      if (!src) throw new Error(t("extractionFailed"));
      out.width = Math.round(layer.width);
      out.height = Math.round(layer.height);
      out.getContext("2d").drawImage(src, 0, 0, out.width, out.height);
    } else {
      const composed = buildComposedCanvas();
      const horizontal = target.axis === "Y";
      out.width = horizontal ? composed.width : target.length;
      out.height = horizontal ? target.length : composed.height;
      const context = out.getContext("2d");
      let dest = 0;
      for (const { start, end } of target.ranges) {
        const size = end - start;
        if (horizontal) context.drawImage(composed, 0, start, out.width, size, 0, dest, out.width, size);
        else context.drawImage(composed, start, 0, size, out.height, dest, 0, size, out.height);
        dest += size;
      }
    }
    return out;
  }

  // Decode the exact local payload, including its alpha channel. Comparing
  // bounded strips catches a valid but blank/wrong PNG without another full
  // canvas-sized pixel array for a long screenshot.
  async function verifyClipboardImage(source, dataUrl) {
    const image = new Image();
    image.src = dataUrl;
    await image.decode();
    const { width, height } = source;
    if (image.naturalWidth !== width || image.naturalHeight !== height) {
      throw new Error(t("extractionFailed"));
    }
    const strip = newSurface(width, Math.min(256, height));
    const original = source.getContext("2d");
    const decoded = strip.getContext("2d");
    decoded.globalCompositeOperation = "copy";
    for (let y = 0; y < height; y += strip.height) {
      const rows = Math.min(strip.height, height - y);
      decoded.drawImage(image, 0, y, width, rows, 0, 0, width, rows);
      const a = original.getImageData(0, y, width, rows).data;
      const b = decoded.getImageData(0, 0, width, rows).data;
      for (let i = 0; i < a.length; i += 4) {
        // Firefox and WebKit round colour on PNG decode. Compare in
        // premultiplied space (one level opaque, two translucent), alpha exact.
        const alpha = a[i + 3];
        const tolerance = alpha === 255 ? 255 : 2 * 255;
        if (alpha !== b[i + 3] || Math.abs(a[i] - b[i]) * alpha > tolerance ||
            Math.abs(a[i + 1] - b[i + 1]) * alpha > tolerance ||
            Math.abs(a[i + 2] - b[i + 2]) * alpha > tolerance) {
          throw new Error(t("extractionFailed"));
        }
      }
    }
    if (original.isContextLost?.() || decoded.isContextLost?.()) throw new Error(t("extractionFailed"));
    strip.width = source.width = 0;
  }

  function clipboardBlob(dataUrl) {
    const payload = dataUrl.slice("data:image/png;base64,".length);
    if (!payload.startsWith("iVBORw0KGgo")) throw new Error(t("extractionFailed"));
    let bytes;
    if (Uint8Array.fromBase64) {
      bytes = Uint8Array.fromBase64(payload);
    } else {
      const binary = atob(payload);
      bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    }
    // Some decoders accept truncated PNGs. Require the complete IEND chunk.
    const end = [0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130];
    if (end.some((byte, i) => bytes[bytes.length - end.length + i] !== byte)) {
      throw new Error(t("extractionFailed"));
    }
    return new Blob([bytes], { type: "image/png" });
  }

  async function copyCanvasToClipboard(cut = false) {
    if (!imageData) return;
    const request = ++clipboardRequest;
    try {
      if (gesture) throw new Error(t("copyCanceled"));
      const token = tokenOf();
      const target = clipboardTarget(cut);
      // Selection changes do not increment the document's edit version.
      const { X, Y } = cuts;
      const layer = selectedPastedImage;
      const mark = selectedAnnotation;
      const source = extractSelectedRegionCanvas(target);
      const dataUrl = encodedImage(source);
      const blob = clipboardBlob(dataUrl);
      const { width, height } = source;
      const ready = verifyClipboardImage(source, dataUrl).then(() => {
        if (request !== clipboardRequest) throw new Error(t("copyCanceled"));
        const committed = runOnDocument(token, () => {
          if (gesture || cuts.X !== X || cuts.Y !== Y ||
              selectedPastedImage !== layer || selectedAnnotation !== mark) return;
          if (!cut) return true;
          return target.kind === "strips"
            ? doCut({ [target.axis]: target.ranges })
            : deleteSelectedElement(target);
        });
        if (!committed) throw new Error(t(committed === false ? "extractionFailed" : "copyCanceled"));
        if (cut) window.__v2LastCutRegion = { width, height };
        inAppClipboard = { dataUrl, width, height };
        window.__v2InAppClipboard = { width, height };
        btnPasteLocal.hidden = false;
        btnPasteLocal.disabled = false;
        return blob;
      });
      // Ask for clipboard access inside the user gesture (required by Safari).
      // The OS gets bytes only after validation and a successful local commit.
      // A denied OS write never retries a cut or rolls back the local copy.
      const writing = writeToOSClipboard(ready);
      await ready;
      const copied = await writing;
      if (request === clipboardRequest) {
        const success = cut ? "cutCopiedOk" : (target.kind === "whole" ? "copiedOk" : "copiedRegionOk");
        setStatus(t(copied ? success : "copiedInAppOnly"));
      }
    } catch (error) {
      if (request === clipboardRequest) {
        setStatus(error.name === "EncodingError" ? t("extractionFailed") : error.message || t("extractionFailed"));
      }
    }
  }
  btnCopy.addEventListener("click", () => copyCanvasToClipboard());
  btnCut.addEventListener("click", () => copyCanvasToClipboard(true));
  btnPasteLocal.addEventListener("click", pasteFromInAppClipboard);

  function pasteFromInAppClipboard() {
    if (!inAppClipboard) return;
    const copy = inAppClipboard;
    return queueImage(() => loadImageSource(copy.dataUrl), () => setStatus(t("pastedFromInApp")));
  }

  async function writeToOSClipboard(ready) {
    try {
      if (!navigator.clipboard || !window.ClipboardItem) return false;
      await navigator.clipboard.write([new ClipboardItem({ "image/png": ready })]);
      return true;
    } catch (_err) {
      return false;
    }
  }

  // Programmatic built-in Demo long screenshot (zero external assets)
  function loadBuiltInDemo() {
    const token = tokenOf();
    const lines = t("demoLines");
    const c = document.createElement("canvas");
    c.width = 760;
    c.height = 980;
    const g = c.getContext("2d");
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, c.width, c.height);

    // Header
    g.fillStyle = "#0f172a";
    g.fillRect(0, 0, c.width, 76);
    g.fillStyle = "#ffffff";
    g.font = "bold 22px system-ui, sans-serif";
    g.fillText(t("demoTitle"), 28, 46);

    // Block 1: Useful top info
    g.fillStyle = "#eff6ff";
    g.fillRect(28, 102, 704, 160);
    g.strokeStyle = "#bfdbfe";
    g.strokeRect(28, 102, 704, 160);
    g.fillStyle = "#1e3a8a";
    g.font = "bold 18px system-ui, sans-serif";
    g.fillText(lines[0], 48, 140);
    g.fillStyle = "#334155";
    g.font = "15px system-ui, sans-serif";
    g.fillText(lines[1], 48, 178);
    g.fillText(lines[2], 48, 210);

    // Block 2: Redundant middle section to cut
    g.fillStyle = "#fef2f2";
    g.fillRect(28, 290, 704, 340);
    g.strokeStyle = "#fca5a5";
    g.setLineDash([8, 6]);
    g.strokeRect(28, 290, 704, 340);
    g.setLineDash([]);
    g.fillStyle = "#b91c1c";
    g.font = "bold 20px system-ui, sans-serif";
    g.fillText(lines[3], 48, 340);
    g.fillStyle = "#7f1d1d";
    g.font = "14px ui-monospace, monospace";
    for (let i = 0; i < 9; i++) {
      g.fillText(`[DEBUG 12:0${i}:11] verbose heartbeat log line #${i + 1} (noise to remove)...`, 48, 382 + i * 26);
    }

    // Block 3: Useful bottom result
    g.fillStyle = "#f0fdf4";
    g.fillRect(28, 658, 704, 286);
    g.strokeStyle = "#86efac";
    g.strokeRect(28, 658, 704, 286);
    g.fillStyle = "#166534";
    g.font = "bold 18px system-ui, sans-serif";
    g.fillText(lines[4], 48, 700);
    g.fillStyle = "#334155";
    g.font = "15px system-ui, sans-serif";
    g.fillText(lines[5], 48, 742);
    g.fillText(lines[6], 48, 778);
    g.fillText(lines[7], 48, 814);

    const img = new Image();
    img.onload = () => openPreparedDocument(token, () => {
      loadImageToCanvas(img);
      annotations.push({
        id: newDraftId(),
        type: "number",
        pos: { x: 690, y: 700 },
        val: 1,
        color: "#ef4444",
        size: 26
      });
      numberCounter = 2;
      numberAnnotationInput.value = numberCounter;
      render();
      setStatus(t("demoLoaded"));
    });
    img.onerror = () => setStatus(t("imageFailed"));
    img.src = c.toDataURL("image/png");
  }

  if (btnDemo) btnDemo.addEventListener("click", loadBuiltInDemo);
  if (btnEmptyDemo) btnEmptyDemo.addEventListener("click", loadBuiltInDemo);

  // Import image or .isplice.json project
  function loadImageSource(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(t("imageFailed")));
      img.src = url;
    });
  }

  // Reserve the destination by document identity before starting file I/O.
  // A failed import never opens an empty tab or replaces the current content.
  function openPreparedDocument(token, install, title = "") {
    if (!isCurrent(token)) return false;
    const origin = documentFor(token);
    const foreground = origin.id === activeTabId;
    const occupied = foreground ? !!imageData : origin.hasImage;
    let dest = origin;
    if (occupied) {
      dest = emptyTab(++tabSeq, title);
      tabs.push(dest);
      if (foreground) switchToTab(dest.id);
    }
    try {
      return runOnDocument(tokenOf(dest), () => {
        install();
        if (title) {
          dest.title = title;
          dest.customTitle = true;
        }
        renderTabs();
        return true;
      });
    } catch (error) {
      if (dest !== origin) closeTab(dest.id);
      throw error;
    }
  }

  async function loadImageFile(file) {
    if (!file) return;
    try {
      if (file.name.toLowerCase().endsWith(".json") || file.type === "application/json") {
        const token = tokenOf();
        await loadProjectPayload(JSON.parse(await file.text()), token);
      } else if (file.type.startsWith("image/")) {
        await queueImage(async () => {
          const url = URL.createObjectURL(file);
          try {
            return await loadImageSource(url);
          } finally {
            URL.revokeObjectURL(url);
          }
        });
      } else {
        setStatus(t("imageFailed"));
      }
    } catch (error) {
      setStatus(t("badProject") + " · " + (error instanceof SyntaxError ? t("invalidJson") : error.message));
    }
  }

  function assignProjectIds(anns, layers) {
    // Preserve the first valid occurrence. Reserve every existing ID before
    // filling gaps so an earlier anonymous object cannot take a later ID.
    const reserved = new Set();
    const pending = [];
    for (const [items, prefix] of [[anns, "ann"], [layers, "layer"]]) {
      for (const item of items) {
        const id = item.id;
        const valid = (typeof id === "string" && id.trim()) || Number.isSafeInteger(id);
        if (valid && !reserved.has(id)) reserved.add(id);
        else pending.push({ item, prefix });
      }
    }
    for (const { item, prefix } of pending) {
      item.id = nextElementId(prefix, reserved);
      reserved.add(item.id);
    }
  }

  async function loadProjectPayload(payload, token, record = null) {
    const check = validateProjectPayload(payload, { editable: true });
    if (!check.valid) {
      const message = t(check.errorCode || "invalidProject");
      throw new Error(message.replace(/\{(index|version)\}/g, (_, key) => check.errorArgs[key]));
    }
    const img = await loadImageSource(payload.baseImageDataUrl);
    if (img.naturalWidth !== payload.canvas.width || img.naturalHeight !== payload.canvas.height) {
      throw new Error(t("sizeMismatch"));
    }

    // Stage *all* layers before touching the live canvas. Keep intrinsic
    // resolution separate from the displayed rectangle in old and new files.
    const layers = [];
    for (const [index, ov] of (payload.overlays || []).entries()) {
      if (!isCurrent(token)) return;
      try {
        const source = await loadImageSource(ov.dataUrl);
        const snap = createPastedImageSnapshot(source);
        layers.push({
          ...snap, id: ov.id, x: ov.x, y: ov.y,
          width: ov.width ?? snap.width, height: ov.height ?? snap.height
        });
      } catch (error) {
        throw new Error(t("layer") + " " + (index + 1) + " · " + error.message);
      }
    }
    const anns = structuredClone(payload.annotations || []);
    assignProjectIds(anns, layers);
    if (record && tabs.some((tab) => tab.draft?.id === record.id)) return;
    openPreparedDocument(token, () => {
      loadImageToCanvas(img, payload.documentBounds);
      annotations = anns;
      pastedImages = layers;
      numberCounter = payload.numberCounter ?? 1;
      numberAnnotationInput.value = numberCounter;
      applySeamStyle(payload.seamStyle ?? "none", { persist: false });
      render();
      if (record) bindDraft(getActiveTab(), record);
      setStatus(t("projectImported"));
    }, record?.title || payload.title || "");
  }

  function buildCurrentProjectPayload(title) {
    const baseCanvas = document.createElement("canvas");
    baseCanvas.width = imageData.width;
    baseCanvas.height = imageData.height;
    baseCanvas.getContext("2d").putImageData(imageData, 0, 0);
    const overlays = pastedImages.map((layer, index) => {
      const source = getPastedImageSource(layer);
      if (!source) throw new Error(t("layer") + " " + (index + 1) + " · " + t("imageFailed"));
      return {
        id: layer.id, x: layer.x, y: layer.y, width: layer.width, height: layer.height,
        dataUrl: layer.src?.startsWith("data:image/") ? layer.src : encodedImage(source)
      };
    });
    return serializeProject({
      title: title || getActiveTab().title || "Splice " + new Date().toLocaleString(),
      seamStyle: window.__v2SeamStyle || "none",
      baseImageDataUrl: encodedImage(baseCanvas), width: baseCanvas.width, height: baseCanvas.height,
      documentBounds, annotations, overlays, numberCounter
    });
  }

  if (btnImport) btnImport.addEventListener("click", () => fileInput && fileInput.click());
  if (btnEmptyUpload) btnEmptyUpload.addEventListener("click", () => fileInput && fileInput.click());
  if (fileInput) {
    fileInput.addEventListener("change", () => {
      const f = fileInput.files && fileInput.files[0];
      if (f) loadImageFile(f);
      fileInput.value = "";
    });
  }

  // Drag & Drop support on canvas-box
  // A file dropped on a modal must neither replace the page nor reach the editor.
  for (const type of ["dragover", "drop"]) {
    document.addEventListener(type, (event) => {
      if (!editorModalOpen()) return;
      event.preventDefault();
      event.stopPropagation();
      canvasBox.classList.remove("v2-drag-over");
    }, true);
  }
  if (canvasBox) {
    canvasBox.addEventListener("dragover", (e) => {
      e.preventDefault();
      canvasBox.classList.add("v2-drag-over");
    });
    canvasBox.addEventListener("dragleave", () => {
      canvasBox.classList.remove("v2-drag-over");
    });
    canvasBox.addEventListener("drop", (e) => {
      e.preventDefault();
      canvasBox.classList.remove("v2-drag-over");
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) loadImageFile(f);
    });
  }

  // Drafts Drawer (IndexedDB)
  function toggleDrawer(open) {
    if (!drawer) return;
    const next = typeof open === "boolean" ? open : !drawer.classList.contains("open");
    drawer.classList.toggle("open", next);
    if (next) renderDraftsList();
  }

  function bindDraft(tab, record) {
    tab.draft = { id: record.id, title: record.title, revision: draftRevision(record) };
  }

  function updateSaveWarning() {
    const warning = getActiveTab().warning;
    warningEl.hidden = !warning;
    if (!warning) return;
    warningEl.querySelector("span").textContent = t(warning.key) + (warning.detail ? " · " + warning.detail : "");
    btnSaveAs.hidden = warning.key !== "conflict";
  }

  function showDraftError(error) {
    setStatus(t(error.name === "DraftConflict" ? "conflict" : "draftActionFail"));
  }

  let listRequest = 0;
  async function renderDraftsList() {
    const request = ++listRequest;
    try {
      const items = await listDrafts();
      if (request !== listRequest) return;
      drawerList.replaceChildren();
      if (!items.length) {
        drawerList.textContent = t("draftsEmpty");
        return;
      }
      for (const item of items) {
        const card = document.createElement("div");
        card.className = "v2-draft-item";
        card.innerHTML = '<img class="v2-draft-thumb" alt=""><div class="v2-draft-title"></div>' +
          '<div class="v2-draft-meta"></div><div class="v2-draft-btns"></div>';
        if (item.thumbnailDataUrl) card.querySelector("img").src = item.thumbnailDataUrl;
        card.querySelector(".v2-draft-title").textContent = item.title || t("untitled");
        card.querySelector(".v2-draft-meta").textContent =
          (item.width || 0) + "×" + (item.height || 0) + " · " + new Date(item.updatedAt).toLocaleString();

        function addAction(action, label, execute) {
          const button = document.createElement("button");
          button.dataset.act = action;
          button.textContent = t(label);
          button.addEventListener("click", async () => {
            button.disabled = true;
            try { await execute(); } catch (error) { showDraftError(error); }
            finally { button.disabled = false; }
          });
          card.querySelector(".v2-draft-btns").append(button);
        }

        addAction("load", "draftLoad", async () => {
          const open = tabs.find((tab) => tab.draft?.id === item.id);
          toggleDrawer(false);
          if (open) return switchToTab(open.id);
          try {
            await loadProjectPayload(item.payload, tokenOf(), item);
          } catch (error) {
            setStatus(t("badProject") + " · " + error.message);
          }
        });
        addAction("rename", "draftRename", async () => {
          const title = prompt(t("draftRename"), item.title || "")?.trim();
          if (!title || title === item.title) return;
          const { record, previousRevision } = await renameDraftRecord(item.id, title);
          for (const tab of tabs) {
            if (tab.draft?.id !== item.id || tab.draft.revision !== previousRevision) continue;
            if (tab.title === tab.draft.title) tab.title = title;
            bindDraft(tab, record);
          }
          renderTabs();
          await renderDraftsList();
        });
        addAction("delete", "draftDelete", async () => {
          if (!confirm(t("removeDraft"))) return;
          await deleteDraftRecord(item.id, draftRevision(item));
          for (const tab of tabs) {
            if (tab.draft?.id !== item.id) continue;
            tab.draft = null;
            tab.savedVersion = -1;
            tab.warning = null;
          }
          updateSaveWarning();
          renderTabs();
          await renderDraftsList();
        });
        drawerList.append(card);
      }
    } catch (error) {
      if (request === listRequest) drawerList.textContent = t("draftActionFail") + " · " + error.message;
    }
  }

  async function saveCurrentAsDraft(asNew = false) {
    if (!imageData) return;
    const tab = getActiveTab();
    if (tab.saving) return setStatus(t("draftBusy"));
    const token = tokenOf(tab);
    const draft = asNew ? null : tab.draft;
    const defaultTitle = draft?.title || tab.title || "Splice " + new Date().toLocaleTimeString();
    const response = prompt(t("saveDraft"), defaultTitle);
    if (response === null) return;
    const title = response.trim() || defaultTitle;
    try {
      tab.saving = true;
      const payload = buildCurrentProjectPayload(title);
      const composed = buildComposedCanvas();
      const thumbnail = document.createElement("canvas");
      const scale = Math.min(1, 320 / composed.width, 640 / composed.height);
      thumbnail.width = Math.max(1, Math.round(composed.width * scale));
      thumbnail.height = Math.max(1, Math.round(composed.height * scale));
      thumbnail.getContext("2d").drawImage(composed, 0, 0, thumbnail.width, thumbnail.height);
      const record = await saveDraftRecord({
        id: draft?.id || newDraftId(), title, width: composed.width, height: composed.height,
        thumbnailDataUrl: encodedImage(thumbnail, "image/jpeg", 0.72), payload
      }, draft?.revision ?? null, () => !!documentFor(token));
      if (!documentFor(token)) return;
      bindDraft(tab, record);
      tab.savedVersion = token.version;
      tab.warning = null;
      setStatus(t(isCurrent(token) ? "draftSaved" : "draftSavedEarlier"));
      if (drawer.classList.contains("open")) renderDraftsList();
    } catch (error) {
      if (!documentFor(token)) return;
      const key = error.name === "DraftConflict" ? "conflict" : "saveFail";
      tab.warning = { key, detail: key === "conflict" ? "" : error.message };
      setStatus(t(key));
    } finally {
      if (documentFor(token)) {
        tab.saving = false;
        updateSaveWarning();
        renderTabs();
      }
    }
  }

  btnDrafts.addEventListener("click", () => toggleDrawer());
  btnDrawerClose.addEventListener("click", () => toggleDrawer(false));
  btnSaveDraft.addEventListener("click", () => saveCurrentAsDraft());
  btnSaveAs.addEventListener("click", () => saveCurrentAsDraft(true));
  document.getElementById("btnV2RecoveryExport").addEventListener("click", downloadProject);
  document.getElementById("btnV2DismissWarning").addEventListener("click", () => {
    getActiveTab().warning = null;
    updateSaveWarning();
  });

  // All output formats use the same layer compositor. Encode only on demand.
  function encodeOutput(format, quality) {
    const composed = buildComposedCanvas();
    try {
      return encodedImage(composed, format, quality);
    } finally {
      // Sliders may request many previews of a very large document.
      composed.width = 0;
    }
  }

  function updateExportEstimate() {
    if (!imageData) return;
    try {
      const fmt = exportFormat.value;
      const q = parseFloat(exportQuality.value);
      exportQualityVal.textContent = Math.round(q * 100) + "%";
      exportQuality.disabled = fmt === "image/png";
      const dataUrl = encodeOutput(fmt, q);
      const padding = dataUrl.endsWith("==") ? 2 : dataUrl.endsWith("=") ? 1 : 0;
      const bytes = (dataUrl.length - dataUrl.indexOf(",") - 1) * 3 / 4 - padding;
      exportSizeEst.textContent = bytes > 1024 * 1024
        ? (bytes / (1024 * 1024)).toFixed(2) + " MB" : Math.max(1, Math.round(bytes / 1024)) + " KB";
    } catch (error) {
      exportSizeEst.textContent = error.message || t("exportFailed");
    }
  }

  function downloadOutput(href, extension) {
    const link = document.createElement("a");
    link.download = "image-splice-" + Date.now() + "." + extension;
    link.href = href;
    link.click();
    closeExportModal();
  }

  function showExportError(error) {
    const message = t("exportFailed") + " · " + error.message;
    exportSizeEst.textContent = message;
    setStatus(message);
  }

  function downloadProject() {
    if (!imageData) return;
    try {
      const payload = buildCurrentProjectPayload();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      downloadOutput(url, "isplice.json");
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      showExportError(error);
    }
  }

  let pendingPrint = null;
  let activePrint = null;

  function cancelPendingPrint() {
    const job = pendingPrint;
    pendingPrint = null;
    if (job?.win && !job.printing && !job.win.closed) job.win.close();
  }

  function closeExportModal() {
    cancelPendingPrint();
    exportModal.classList.remove("open");
  }

  btnExportMore.addEventListener("click", () => {
    if (!imageData) return;
    cancelPendingPrint();
    exportModal.classList.add("open");
    cancelCanvasGesture();
    updateExportEstimate();
  });
  btnExportClose.addEventListener("click", closeExportModal);
  window.addEventListener("pagehide", () => {
    cancelPendingPrint();
    if (activePrint?.win && !activePrint.win.closed) activePrint.win.close();
    activePrint = null;
  });
  exportFormat.addEventListener("change", updateExportEstimate);
  exportQuality.addEventListener("input", updateExportEstimate);
  btnExportProject.addEventListener("click", downloadProject);
  btnExportDownload.addEventListener("click", () => {
    if (!imageData) return;
    try {
      const fmt = exportFormat.value;
      const ext = fmt === "image/jpeg" ? "jpg" : fmt === "image/webp" ? "webp" : "png";
      const href = encodeOutput(fmt, parseFloat(exportQuality.value));
      downloadOutput(href, ext);
    } catch (error) {
      showExportError(error);
    }
  });

  function printWhenReady(win, job) {
    // print() can return before the dialog closes. Wait for afterprint (also
    // sent on cancel) and let the browser leave print mode before teardown.
    const media = win.matchMedia("print");
    win.addEventListener("afterprint", () => {
      // Some engines emit afterprint while still handing the final page to
      // their PDF renderer. Defer closing until the print media has gone away.
      function finish() {
        if (win.closed || media.matches) return;
        media.removeEventListener?.("change", finish);
        win.close();
        if (activePrint === job) {
          activePrint = null;
          window.focus();
        }
      }
      window.setTimeout(() => {
        if (media.matches) media.addEventListener?.("change", finish);
        else finish();
      }, 500);
    }, { once: true });
    job.printing = true;
    activePrint = job;
    win.focus();
    try {
      win.print();
    } catch (error) {
      job.printing = false;
      activePrint = null;
      throw error;
    }
  }

  btnExportPdf.addEventListener("click", async () => {
    if (!imageData) return;
    cancelPendingPrint();
    const token = tokenOf();
    const job = { win: null };
    pendingPrint = job;
    try {
      const composed = buildComposedCanvas();
      const sliceH = Math.max(1, Math.floor(composed.width * 297 / 210));
      const win = job.win = window.open("", "_blank");
      if (!win) throw new Error(t("printFailed"));
      // One CSS pixel per side absorbs page-unit rounding in the PDF renderer.
      // Slice the source at full resolution so no source rows are skipped.
      win.document.write(`<!doctype html><title>ImageSplice</title><style>
        @page { size: A4; margin: 0 }
        body { margin: 0 }
        img { display: block; width: calc(100% - 2px); margin: 0 auto; height: auto;
              max-height: 297mm; break-inside: avoid; break-after: page }
        img:last-child { break-after: auto }
      </style><body>`);
      win.document.close();
      const pages = [];
      for (let y = 0; y < composed.height; y += sliceH) {
        const slice = newSurface(composed.width, Math.min(sliceH, composed.height - y));
        slice.getContext("2d").drawImage(composed, 0, -y);
        const image = win.document.createElement("img");
        image.src = encodedImage(slice);
        slice.width = 0;
        win.document.body.append(image);
        pages.push(image);
      }
      composed.width = 0;
      await Promise.all(pages.map(image => image.decode()));
      if (pendingPrint !== job) return;
      if (win.closed || !isCurrent(token) || token.tabId !== activeTabId) {
        cancelPendingPrint();
        return;
      }
      printWhenReady(win, job);
      if (pendingPrint === job) {
        pendingPrint = null;
        exportModal.classList.remove("open");
      }
    } catch (error) {
      if (pendingPrint !== job) return;
      const closed = job.win?.closed;
      cancelPendingPrint();
      if (!closed && isCurrent(token) && token.tabId === activeTabId) showExportError(error);
    }
  });

  // Help / Shortcuts modal
  // Keep keyboard focus in the open dialog. A hidden canvas button must not
  // be reachable via Tab and Enter while the user is configuring an export.
  let returnFocus = null;
  const modalObserver = new MutationObserver(() => {
    const dialog = document.querySelector(".v2-modal-backdrop.open");
    if (dialog && !appRootEl.inert) {
      returnFocus = document.activeElement;
      cancelCanvasGesture();
      endPan();
      appRootEl.inert = true;
      dialog.querySelector("button")?.focus({ preventScroll: true });
    } else if (!dialog && appRootEl.inert) {
      appRootEl.inert = false;
      const previous = returnFocus?.getClientRects().length ? returnFocus : btnMore;
      previous?.focus({ preventScroll: true });
      returnFocus = null;
    }
  });
  for (const dialog of [helpModal, exportModal]) {
    modalObserver.observe(dialog, { attributes: true, attributeFilter: ["class"] });
  }
  if (btnHelp) btnHelp.addEventListener("click", () => helpModal && helpModal.classList.add("open"));
  if (btnHelpClose) btnHelpClose.addEventListener("click", () => helpModal && helpModal.classList.remove("open"));

  // Double-click text annotation to edit inline via prompt
  canvas.addEventListener("dblclick", (event) => {
    if (!imageData) return;
    const p = getCanvasPoint(event);
    const hit = findAnnotationAt(p);
    if (!panMode && hit && hit.type === "text") {
      const nextVal = prompt(currentLang === "zh" ? "修改文字标注" : "Edit text annotation", hit.val || "");
      if (nextVal !== null && nextVal !== hit.val) {
        pushUndoState();
        hit.val = nextVal;
        if (textAnnotationInput) textAnnotationInput.value = nextVal;
        render();
      }
    }
  });

  // Fallback paste: if native paste event has no OS image item, paste from in-app clipboard
  window.addEventListener("paste", (event) => {
    if (event.defaultPrevented || typing(event) || editorModalOpen()) return;
    const items = event.clipboardData && event.clipboardData.items ? Array.from(event.clipboardData.items) : [];
    const hasOsImage = items.some((it) => it.type && it.type.startsWith("image/"));
    if (!hasOsImage && inAppClipboard) {
      event.preventDefault();
      pasteFromInAppClipboard();
    }
  });

  window.addEventListener("keydown", (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (editorModalOpen()) {
      if (e.key === "Escape") {
        e.preventDefault();
        if (exportModal.classList.contains("open")) closeExportModal();
        else helpModal.classList.remove("open");
      } else if (e.key === "?" && helpModal.classList.contains("open") && !typing(e)) {
        e.preventDefault();
        helpModal.classList.remove("open");
      }
      return;
    }
    if (typing(e) && e.key !== "Escape") return;

    if (e.code === "Space" && imageData) {
      e.preventDefault();
      isSpacePanning = true;
      canvasBox.classList.add("v2-panning");
    } else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === "f") {
      e.preventDefault();
      setMaximizedMode();
    } else if (e.key === "?" || (e.shiftKey && e.key === "/")) {
      e.preventDefault();
      if (helpModal) helpModal.classList.toggle("open");
    } else if (e.key === "Escape") {
      if (!overflow.hidden) setOverflow(false);
      else if (drawer.classList.contains("open")) toggleDrawer(false);
      else setMaximizedMode(false);
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "c" && imageData) {
      e.preventDefault();
      copyCanvasToClipboard();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "x" && imageData) {
      e.preventDefault();
      if (!e.repeat) copyCanvasToClipboard(true);
    } else if (!e.ctrlKey && !e.metaKey && e.key === "Backspace" && imageData) {
      if (deleteSelectedElement()) {
        e.preventDefault();
      } else if (hasSelection()) {
        e.preventDefault();
        doCut();
      }
    } else if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && !e.repeat && imageData) {
      const toolShortcuts = {
        s: "range",
        m: "mosaic",
        p: "freehand",
        a: "arrow",
        l: "line",
        r: "rect",
        c: "circle",
        n: "number",
        t: "text"
      };
      const mappedTool = toolShortcuts[e.key.toLowerCase()];
      if (mappedTool) {
        e.preventDefault();
        leavePanMode();
        setTool(mappedTool);
      }
    }
  });

  function setOverflow(open) {
    overflow.hidden = !open;
    btnMore.setAttribute("aria-expanded", String(open));
  }

  // Move existing controls so their listeners and form values survive resize.
  const compact = matchMedia("(max-width: 1200px)");
  const secondary = [
    btnPasteLocal, btnSaveDraft, btnDrafts, btnDemo, btnExportMore,
    seamControls, document.getElementById("btnV2Maximize"), btnLang, btnHelp,
    document.querySelector(".v2-topbar .github-link")
  ].map((element) => {
    const marker = document.createComment(element.id || "GitHub");
    element.before(marker);
    return { element, marker };
  });
  function arrangeTopbar() {
    setOverflow(false);
    btnMore.hidden = !compact.matches;
    for (const { element, marker } of secondary) {
      if (compact.matches) overflow.append(element);
      else marker.after(element);
    }
    invalidateCanvasRect();
  }
  compact.addEventListener("change", arrangeTopbar);
  arrangeTopbar();
  btnMore.addEventListener("click", () => setOverflow(overflow.hidden));
  overflow.addEventListener("click", (event) => {
    if (event.target.closest("button,a")) setOverflow(false);
  });
  document.addEventListener("pointerdown", (event) => {
    if (overflow.hidden || overflow.contains(event.target) || btnMore.contains(event.target)) return;
    setOverflow(false);
    // Dismiss on a canvas tap before its drawing handler runs. Other buttons
    // (including tools) should still activate on that same tap.
    if (canvasBox.contains(event.target)) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);

  function updatePan() {
    btnPan.textContent = t(panMode ? "edit" : "pan");
    btnPan.setAttribute("aria-pressed", String(panMode));
    canvasBox.classList.toggle("v2-panning", panMode || isSpacePanning);
  }

  function endPan(event) {
    if (!panStart || (event && event.pointerId !== panStart.id)) return;
    const { id } = panStart;
    panStart = null;
    if (canvasBox.hasPointerCapture(id)) canvasBox.releasePointerCapture(id);
  }

  btnPan.addEventListener("click", () => {
    cancelCanvasGesture();
    endPan();
    panMode = !panMode;
    updatePan();
  });
  window.addEventListener("keyup", (event) => {
    if (event.code === "Space") {
      isSpacePanning = false;
      if (!panMode) endPan();
      updatePan();
    }
  });
  function leavePanMode() {
    panMode = false;
    isSpacePanning = false;
    endPan();
    updatePan();
  }
  window.addEventListener("blur", leavePanMode);

  canvasBox.addEventListener("pointerdown", (event) => {
    if ((!panMode && !isSpacePanning) || !imageData) return;
    event.stopPropagation();
    if (panStart || event.button !== 0) return;
    event.preventDefault();
    if (event.isTrusted) canvasBox.setPointerCapture(event.pointerId);
    panStart = {
      id: event.pointerId, x: event.clientX, y: event.clientY,
      left: canvasBox.scrollLeft, top: canvasBox.scrollTop
    };
  }, true);
  canvasBox.addEventListener("pointermove", (event) => {
    if (!panStart || panStart.id !== event.pointerId) return;
    event.stopPropagation();
    canvasBox.scrollLeft = panStart.left - (event.clientX - panStart.x);
    canvasBox.scrollTop = panStart.top - (event.clientY - panStart.y);
  });
  for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) {
    canvasBox.addEventListener(name, endPan);
  }

  // A tab may be reused after the last document closes. In-flight work must
  // match the exact document and version, not just the visible tab's ID.
  const tabBarEl = document.getElementById("v2TabBar");
  let tabSeq = 1;
  let documentSeq = 0;
  function newIdentity() {
    return {
      instance: ++documentSeq, identity: {}, version: 0, savedVersion: 0,
      draft: null, saving: false, warning: null
    };
  }

  function emptyTab(indexNum, title = "") {
    return {
      ...newIdentity(), id: "tab_" + indexNum, indexNum, title, customTitle: !!title,
      hasImage: false, width: 0, height: 0, imageData: null, originalData: null,
      bounds: { x: 0, y: 0, width: 0, height: 0 }, annotations: [], pastedImages: [],
      numberCounter: 1, zoomScale: 1, seamStyle: savedDefaultSeam,
      undoStack: [], redoStack: [], cuts: { X: [], Y: [] }, currentTool: "range"
    };
  }
  const tabs = [emptyTab(tabSeq)];
  let activeTabId = tabs[0].id;

  function getActiveTab() {
    return tabs.find((tb) => tb.id === activeTabId);
  }

  function tokenOf(tab = getActiveTab()) {
    const { id: tabId, identity, instance, version } = tab;
    return { tabId, instance, identity, version };
  }

  function documentFor(token) {
    return tabs.find((tab) => tab.id === token.tabId && tab.instance === token.instance);
  }

  function isCurrent(token) {
    return documentFor(token)?.version === token.version;
  }

  function markChanged(revertedVersion) {
    const tab = getActiveTab();
    // A reverted edit may be clean again, but must never revive stale work.
    tab.version += 1;
    if (tab.savedVersion === revertedVersion) tab.savedVersion = tab.version;
    tabBarEl.querySelector('[data-tab-id="' + tab.id + '"]')?.classList.toggle("is-dirty", tab.version !== tab.savedVersion);
  }

  function replaceDocument() {
    const tab = getActiveTab();
    Object.assign(tab, newIdentity());
    currentTool = "range";
    numberAnnotationInput.value = numberCounter;
    lastPointerCanvasPoint = null;
    canvasBox.scrollLeft = canvasBox.scrollTop = 0;
    invalidateCanvasRect();
    clearMetricsCache();
    updateSaveWarning();
    renderTabs();
  }

  // The editor still uses one visible canvas. Keep every tab's document state
  // by reference and swap it only for the synchronous commit of a prepared edit.
  function saveActiveTabState() {
    const tab = getActiveTab();
    Object.assign(tab, {
      hasImage: !!imageData, width: imageData ? canvas.width : 0, height: imageData ? canvas.height : 0,
      imageData, originalData, bounds: documentBounds, annotations, pastedImages,
      numberCounter, zoomScale, seamStyle: window.__v2SeamStyle || "none",
      undoStack: undoStack.slice(), redoStack: redoStack.slice(), currentTool,
      cuts: { X: cuts.X, Y: cuts.Y }, selected: selectedElementKey(), lastPointerCanvasPoint,
      scrollLeft: canvasBox.scrollLeft, scrollTop: canvasBox.scrollTop,
      strokeColor: strokeColorInput.value, strokeWidth: strokeWidthInput.value,
      // Resolve untouched labels in the current language when the tab returns.
      text: usesDefaultText() ? null : textAnnotationInput.value, number: numberAnnotationInput.value
    });
  }

  function restoreTabState(tab) {
    activeTabId = tab.id;
    applySeamStyle(tab.seamStyle, { persist: false });
    undoStack.splice(0, undoStack.length, ...tab.undoStack);
    redoStack.splice(0, redoStack.length, ...tab.redoStack);
    imageData = tab.imageData;
    originalData = tab.originalData;
    documentBounds = tab.bounds;
    annotations = tab.annotations;
    pastedImages = tab.pastedImages;
    numberCounter = tab.numberCounter;
    zoomScale = tab.zoomScale;
    currentTool = tab.currentTool;
    clearSelection();
    cuts.X = tab.cuts.X;
    cuts.Y = tab.cuts.Y;
    restoreSelectedElement(tab.selected);
    // The visible editor owns these references until saveActiveTabState().
    // Keeping a second snapshot here would pin evicted undo steps and layers.
    tab.undoStack.length = tab.redoStack.length = 0;
    tab.imageData = tab.originalData = null;
    tab.selected = null;
    tab.annotations = [];
    tab.pastedImages = [];
    lastPointerCanvasPoint = tab.lastPointerCanvasPoint || null;
    lastHoverKey = null;
    numberAnnotationInput.value = tab.number ?? numberCounter;
    textAnnotationInput.value = tab.text ?? t("textDefault");
    if (tab.strokeColor) strokeColorInput.value = tab.strokeColor;
    if (tab.strokeWidth) strokeWidthInput.value = tab.strokeWidth;
    syncStrokeControls();
    invalidateBaseCache();
    invalidateCanvasRect();
    clearMetricsCache();
    canvas.width = imageData?.width || 0;
    canvas.height = imageData?.height || 0;
    canvas.style.cursor = currentTool === "freehand" ? "crosshair" : "default";
    render();
    canvasBox.scrollLeft = tab.scrollLeft || 0;
    canvasBox.scrollTop = tab.scrollTop || 0;
    updateButtons();
    syncV2Buttons();
    updateSaveWarning();
  }

  function runOnDocument(token, commit) {
    if (!isCurrent(token)) return;
    if (activeTabId === token.tabId) return commit();
    const foreground = getActiveTab();
    const target = documentFor(token);
    // restoreTabState transfers ownership to the editor. Keep the original
    // document and its history intact until this background commit succeeds.
    const before = { ...target };
    const working = {
      ...target, undoStack: target.undoStack.slice(), redoStack: target.redoStack.slice()
    };
    saveActiveTabState();
    // Background completion must not consume an in-progress foreground gesture.
    const foregroundGesture = {
      gesture, propertyEdit,
      selecting, dragType, dragStartX, dragStartY, dragCurrentX, dragCurrentY, dragMode,
      cutDirection, cutDirectionLocked, mosaicStart, mosaicCurrent, arrowStart, arrowCurrent,
      lineStart, lineCurrent, rectStart, rectCurrent, circleStart, circleCurrent, freehandPoints,
      draggingAnnotation, draggingPastedImage, hasMovedDuringDrag
    };
    try {
      gesture = null;
      propertyEdit = null;
      draggingAnnotation = draggingPastedImage = null;
      restoreTabState(working);
      const result = commit();
      saveActiveTabState();
      return result;
    } catch (error) {
      Object.assign(target, before);
      throw error;
    } finally {
      restoreTabState(foreground);
      ({
        gesture, propertyEdit,
        selecting, dragType, dragStartX, dragStartY, dragCurrentX, dragCurrentY, dragMode,
        cutDirection, cutDirectionLocked, mosaicStart, mosaicCurrent, arrowStart, arrowCurrent,
        lineStart, lineCurrent, rectStart, rectCurrent, circleStart, circleCurrent, freehandPoints,
        draggingAnnotation, draggingPastedImage, hasMovedDuringDrag
      } = foregroundGesture);
      if (selecting || draggingAnnotation || draggingPastedImage) scheduleRender();
      renderTabs();
    }
  }

  window.__v2Documents = {
    token: tokenOf, current: isCurrent, changed: markChanged, replace: replaceDocument,
    run: runOnDocument, pan: () => panMode || isSpacePanning, isEnglish: () => currentLang === "en"
  };

  function renderTabs() {
    if (!tabBarEl) return;
    const active = getActiveTab();
    if (active) {
      active.hasImage = Boolean(imageData);
      active.width = imageData ? canvas.width : 0;
      active.height = imageData ? canvas.height : 0;
    }
    const frag = document.createDocumentFragment();

    for (const tab of tabs) {
      const el = document.createElement("div");
      el.className = `v2-tab${tab.id === activeTabId ? " active" : ""}${tab.hasImage ? " has-image" : ""}`;
      el.classList.toggle("is-dirty", tab.version !== tab.savedVersion);
      el.tabIndex = 0;
      el.setAttribute("role", "tab");
      el.setAttribute("aria-selected", tab.id === activeTabId ? "true" : "false");
      el.dataset.tabId = tab.id;

      const dot = document.createElement("span");
      dot.className = "v2-tab-dot";
      el.appendChild(dot);

      const titleSpan = document.createElement("span");
      titleSpan.className = "v2-tab-title";
      titleSpan.textContent = tab.customTitle ? tab.title : `${t("tabPrefix")} ${tab.indexNum}`;
      el.title = titleSpan.textContent;
      el.appendChild(titleSpan);

      if (tab.hasImage && tab.width > 0 && tab.height > 0) {
        const dimSpan = document.createElement("span");
        dimSpan.className = "v2-tab-dim";
        dimSpan.textContent = `${tab.width}×${tab.height}`;
        el.appendChild(dimSpan);
      }

      const closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "v2-tab-close";
      closeBtn.dataset.closeTabId = tab.id;
      closeBtn.textContent = "×";
      closeBtn.title = t("closeTab");
      closeBtn.setAttribute("aria-label", t("closeTab") + " " + titleSpan.textContent);
      el.appendChild(closeBtn);

      frag.appendChild(el);
    }

    const addBtn = document.createElement("button");
    addBtn.type = "button";
    addBtn.id = "btnV2AddTab";
    addBtn.className = "v2-tab-add";
    addBtn.textContent = `+ ${t("newTab")}`;
    frag.appendChild(addBtn);

    tabBarEl.innerHTML = "";
    tabBarEl.appendChild(frag);
  }

  tabBarEl.addEventListener("keydown", (event) => {
    const id = event.target.dataset.tabId;
    if (id && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      event.stopPropagation();
      switchToTab(id);
      tabBarEl.querySelector(".v2-tab.active")?.focus();
    }
  });
  if (tabBarEl) {
    tabBarEl.addEventListener("mousedown", (ev) => {
      if (ev.button !== 0) return;
      if (ev.target.closest(".v2-tab-close") || ev.target.closest("#btnV2AddTab")) return;
      const tabEl = ev.target.closest(".v2-tab");
      if (tabEl && tabEl.dataset.tabId) {
        switchToTab(tabEl.dataset.tabId);
      }
    });

    tabBarEl.addEventListener("click", (ev) => {
      const closeBtn = ev.target.closest(".v2-tab-close");
      if (closeBtn && closeBtn.dataset.closeTabId) {
        ev.stopPropagation();
        closeTab(closeBtn.dataset.closeTabId);
        return;
      }
      if (ev.target.closest("#btnV2AddTab")) {
        createNewTab();
        return;
      }
      const tabEl = ev.target.closest(".v2-tab");
      if (tabEl && tabEl.dataset.tabId && tabEl.dataset.tabId !== activeTabId) {
        switchToTab(tabEl.dataset.tabId);
      }
    });

    tabBarEl.addEventListener("dblclick", (ev) => {
      if (ev.target.closest(".v2-tab-close") || ev.target.closest("#btnV2AddTab")) return;
      const tabEl = ev.target.closest(".v2-tab");
      if (!tabEl || !tabEl.dataset.tabId) return;
      const tab = tabs.find((tb) => tb.id === tabEl.dataset.tabId);
      if (!tab) return;
      const cur = tab.customTitle ? tab.title : `${t("tabPrefix")} ${tab.indexNum}`;
      const next = prompt(t("tabRenamePrompt"), cur);
      if (next && next.trim()) {
        tab.title = next.trim();
        tab.customTitle = true;
        renderTabs();
      }
    });
  }

  function finishTabGesture() {
    closeExportModal();
    cancelCanvasGesture();
    propertyEdit = null;
    leavePanMode();
  }

  function switchToTab(targetId) {
    if (targetId === activeTabId) return;
    const target = tabs.find((tab) => tab.id === targetId);
    if (!target) return;
    finishTabGesture();
    saveActiveTabState();
    restoreTabState(target);
    renderTabs();
  }

  function createNewTab(customTitle) {
    const tab = emptyTab(++tabSeq, customTitle);
    tabs.push(tab);
    switchToTab(tab.id);
    return tab;
  }

  function closeTab(targetId) {
    const idx = tabs.findIndex((tb) => tb.id === targetId);
    if (idx === -1) return;
    const tab = tabs[idx];
    if (tab.version !== tab.savedVersion && !confirm(t("discard"))) return;
    const wasActive = targetId === activeTabId;
    if (wasActive) finishTabGesture();
    if (tabs.length === 1) {
      tabs[0] = emptyTab(tab.indexNum);
    } else {
      tabs.splice(idx, 1);
    }
    if (wasActive) restoreTabState(tabs[Math.max(0, idx - 1)]);
    renderTabs();
  }

  const tabSyncObserver = new MutationObserver(() => {
    const active = getActiveTab();
    if (!active) return;
    const curHas = Boolean(imageData);
    const curW = curHas ? canvas.width : 0;
    const curH = curHas ? canvas.height : 0;
    if (active.hasImage !== curHas || active.width !== curW || active.height !== curH) {
      renderTabs();
    }
  });
  if (canvas) tabSyncObserver.observe(canvas, { attributes: true, attributeFilter: ["width", "height", "hidden"] });

  window.__v2Tabs = {
    createNewTab,
    switchToTab,
    closeTab,
    renderTabs,
    getTabsSummary: () => tabs.map((tb) => ({
      id: tb.id, instance: tb.instance, version: tb.version, dirty: tb.version !== tb.savedVersion,
      draftId: tb.draft?.id || null,
      title: tb.customTitle ? tb.title : `${t("tabPrefix")} ${tb.indexNum}`,
      active: tb.id === activeTabId,
      hasImage: tb.id === activeTabId ? Boolean(imageData) : tb.hasImage,
      width: tb.id === activeTabId ? (imageData ? canvas.width : 0) : tb.width,
      height: tb.id === activeTabId ? (imageData ? canvas.height : 0) : tb.height
    }))
  };

  // === Maximize / Focus Mode ===
  const appRootEl = document.querySelector(".v2-app");
  const btnMaximize = document.getElementById("btnV2Maximize");
  const btnExitMaximize = document.getElementById("btnV2ExitMaximize");

  function setMaximizedMode(on) {
    if (!appRootEl) return;
    const next = typeof on === "boolean" ? on : !appRootEl.classList.contains("v2-maximized");
    if (next === appRootEl.classList.contains("v2-maximized")) return;
    cancelCanvasGesture();
    endPan();
    if (next) {
      toggleDrawer(false);
      setOverflow(false);
    }
    appRootEl.classList.toggle("v2-maximized", next);
    invalidateCanvasRect();
  }

  if (btnMaximize) btnMaximize.addEventListener("click", () => setMaximizedMode(true));
  if (btnExitMaximize) btnExitMaximize.addEventListener("click", () => setMaximizedMode(false));

  // === Photoshop-style 1-Column / 2-Column Left Tool Panel ===
  const toolRailEl = document.getElementById("v2ToolRail");
  const btnToggleRail = document.getElementById("btnV2ToggleRail");
  toolRailEl.addEventListener("click", (event) => {
    if (event.target.closest(".btn-tool")) leavePanMode();
  }, true);

  function updateRailToggleTitle(isTwoCol) {
    if (!btnToggleRail) return;
    btnToggleRail.title = isTwoCol
      ? (currentLang === "zh" ? "收起为单列工具栏" : "Collapse to 1 column")
      : (currentLang === "zh" ? "展开为 Photoshop 双列工具栏" : "Expand to 2 columns");
  }

  function setRailTwoCol(twoCol) {
    if (!toolRailEl) return;
    const next = typeof twoCol === "boolean" ? twoCol : !toolRailEl.classList.contains("two-col");
    toolRailEl.classList.toggle("two-col", next);
    if (btnToggleRail) {
      btnToggleRail.setAttribute("aria-expanded", next ? "true" : "false");
      updateRailToggleTitle(next);
    }
    try { localStorage.setItem("imagesplice_rail_twocol", next ? "1" : "0"); } catch (_e) {}
  }

  if (btnToggleRail) {
    btnToggleRail.addEventListener("click", () => setRailTwoCol());
  }
  try {
    if (localStorage.getItem("imagesplice_rail_twocol") === "1") {
      setRailTwoCol(true);
    }
  } catch (_e) {}

  // === External Handoff Receiver (image-splice-handoff/v1, e.g. GCB Workbench) ===
  const HANDOFF_PROTOCOL = "image-splice-handoff/v1";
  const HANDOFF_MAX_BYTES = 50 * 1024 * 1024;
  const HANDOFF_ALLOWED_MIMES = new Set(["image/png", "image/jpeg", "image/webp"]);
  let pairedHandoffOpener = null;
  let pairedHandoffOrigin = null;
  let initialHandoffImported = false;

  function isAllowedHandoffOrigin(origin) {
    if (!origin || typeof origin !== "string" || origin === "null") return false;
    if (window.location.origin && window.location.origin !== "null" && origin === window.location.origin) {
      return true;
    }
    return /^(?:chrome-extension|edge-extension|moz-extension):\/\/[a-z0-9_-]+$/i.test(origin) ||
      /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/i.test(origin);
  }

  function cleanHandoffQueryParams() {
    try {
      const u = new URL(window.location.href);
      if (u.searchParams.has("handoff") || u.searchParams.has("source")) {
        u.searchParams.delete("handoff");
        u.searchParams.delete("source");
        window.history.replaceState(null, "", u.pathname + u.search + u.hash);
      }
    } catch (_e) {}
  }

  function sendHandoffAck(targetWin, targetOrigin, handoffId, ok, extra) {
    if (!targetWin || typeof targetWin.postMessage !== "function") return;
    try {
      targetWin.postMessage(
        Object.assign(
          { protocol: HANDOFF_PROTOCOL, type: "image_splice:imported", handoffId, ok: Boolean(ok) },
          extra || {}
        ),
        targetOrigin
      );
    } catch (_e) {}
  }

  function handleExternalHandoffMessage(event) {
    const data = event.data;
    if (!data || typeof data !== "object") return;
    if (data.protocol !== HANDOFF_PROTOCOL || data.type !== "image_splice:import") return;
    if (!isAllowedHandoffOrigin(event.origin)) return;

    const isFromOpener = Boolean(window.opener && event.source === window.opener);
    const isFromPaired = Boolean(pairedHandoffOpener && event.source === pairedHandoffOpener && event.origin === pairedHandoffOrigin);
    if (!isFromOpener && !isFromPaired) return;

    const handoffId = typeof data.handoffId === "string" ? data.handoffId : "";
    const mimeType = typeof data.mimeType === "string" ? data.mimeType.toLowerCase() : "image/png";
    if (!HANDOFF_ALLOWED_MIMES.has(mimeType)) {
      sendHandoffAck(event.source, event.origin, handoffId, false, { error: "Unsupported MIME type" });
      return;
    }

    let blob = null;
    if (data.bytes instanceof ArrayBuffer) {
      if (data.bytes.byteLength === 0 || data.bytes.byteLength > HANDOFF_MAX_BYTES) {
        sendHandoffAck(event.source, event.origin, handoffId, false, { error: "Invalid image size" });
        return;
      }
      blob = new Blob([data.bytes], { type: mimeType });
    } else if (ArrayBuffer.isView(data.bytes)) {
      if (data.bytes.byteLength === 0 || data.bytes.byteLength > HANDOFF_MAX_BYTES) {
        sendHandoffAck(event.source, event.origin, handoffId, false, { error: "Invalid image size" });
        return;
      }
      blob = new Blob([data.bytes.buffer.slice(data.bytes.byteOffset, data.bytes.byteOffset + data.bytes.byteLength)], { type: mimeType });
    } else {
      sendHandoffAck(event.source, event.origin, handoffId, false, { error: "Missing image bytes" });
      return;
    }

    pairedHandoffOpener = event.source;
    pairedHandoffOrigin = event.origin;
    initialHandoffImported = true;

    const safeTitle = typeof data.title === "string" ? data.title.trim().slice(0, 60) : "";
    const token = tokenOf();
    const url = URL.createObjectURL(blob);
    loadImageSource(url).then((img) => {
      const opened = openPreparedDocument(token, () => {
        loadImageToCanvas(img);
        const availW = Math.max(240, canvasBox.clientWidth - 48);
        if (canvas.width > availW) {
          zoomScale = Math.max(0.25, Math.floor((availW / canvas.width) * 100) / 100);
          render();
        }
        syncV2Buttons();
        cleanHandoffQueryParams();
        setStatus(`${t("externalImported")} (${canvas.width}×${canvas.height})`);
        sendHandoffAck(event.source, event.origin, handoffId, true, {
          width: canvas.width, height: canvas.height
        });
      }, safeTitle);
      if (!opened) sendHandoffAck(event.source, event.origin, handoffId, false, { error: "Document changed" });
    }).catch(() => {
      setStatus(t("externalImportFailed"));
      sendHandoffAck(event.source, event.origin, handoffId, false, { error: "Image decode failed" });
    }).finally(() => URL.revokeObjectURL(url));
  }

  window.addEventListener("message", handleExternalHandoffMessage);

  function announceHandoffReadyIfNeeded() {
    let handoffId = "";
    try {
      handoffId = new URLSearchParams(window.location.search).get("handoff") || "";
    } catch (_e) {}
    if (!handoffId || !window.opener) return;
    const ping = () => {
      if (initialHandoffImported || !window.opener) return;
      try {
        window.opener.postMessage(
          { protocol: HANDOFF_PROTOCOL, type: "image_splice:ready", handoffId },
          "*"
        );
      } catch (_e) {}
    };
    ping();
    setTimeout(ping, 250);
  }

  if (textAnnotationInput.value === "文字内容") textAnnotationInput.value = t("textDefault");
  applyI18n();
  announceHandoffReadyIfNeeded();
})();
