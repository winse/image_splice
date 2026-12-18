(function initImageSpliceV2() {
  let savedLang = null; try { savedLang = localStorage.getItem("imagesplice_lang"); } catch (_e) {}
  let currentLang = savedLang || (navigator.language && navigator.language.toLowerCase().startsWith("zh") ? "zh" : "en");
  if (!I18N[currentLang]) currentLang = "zh";
  let currentDraftId = null;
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
  const drawerBackdrop = document.getElementById("v2DrawerBackdrop");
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
    window.__v2SeamStyle = normalized;
    if (normalized !== "none") {
      lastVisibleSeamStyle = normalized;
    }
    if (seamSelect) seamSelect.value = normalized;
    if (seamToggle) seamToggle.checked = normalized !== "none";
    if (seamToggleWrap) seamToggleWrap.classList.toggle("is-active", normalized !== "none");
    if (persist) {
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
        setStatus(`${t("seamLabel")}: ${seamSelect.options[seamSelect.selectedIndex]?.text || next}`);
      }
    });
  }
  if (seamSelect) {
    seamSelect.addEventListener("change", () => {
      applySeamStyle(seamSelect.value, { persist: true });
      setStatus(`${t("seamLabel")}: ${seamSelect.options[seamSelect.selectedIndex]?.text || seamSelect.value}`);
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

  // Bilingual UI application
  function applyI18n() {
    document.documentElement.lang = currentLang === "zh" ? "zh-CN" : "en";
    if (btnLang) btnLang.textContent = currentLang === "zh" ? "中文 | EN" : "EN | 中文";
    const map = [
      [btnDrafts, "drafts"],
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
      if (el) el.title = t(k);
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
  }

  if (btnLang) {
    btnLang.addEventListener("click", () => {
      currentLang = currentLang === "zh" ? "en" : "zh";
      try { localStorage.setItem("imagesplice_lang", currentLang); } catch (_e) {}
      applyI18n();
      renderDraftsList();
    });
  }

  // Render composed canvas helper
  function buildComposedCanvas() {
    const tempCanvas = document.createElement("canvas");
    tempCanvas.width = canvas.width;
    tempCanvas.height = canvas.height;
    const tctx = tempCanvas.getContext("2d");
    tctx.putImageData(imageData, 0, 0);
    for (const layer of pastedImages) {
      const source = getPastedImageSource(layer);
      if (source) tctx.drawImage(source, layer.x, layer.y, layer.width, layer.height);
    }
    for (const ann of annotations) {
      if (ann.type === "arrow") drawArrow(tctx, ann.from, ann.to, ann);
      else if (ann.type === "line") drawLine(tctx, ann.from, ann.to, ann);
      else if (ann.type === "rect") drawRect(tctx, ann.from, ann.to, ann);
      else if (ann.type === "circle") drawCircle(tctx, ann.from, ann.to, ann);
      else if (ann.type === "freehand") drawFreehand(tctx, ann.points, ann);
      else if (ann.type === "number") drawNumber(tctx, ann.pos, ann.val, ann.color, ann.size);
      else if (ann.type === "text") drawText(tctx, ann.pos, ann.val, ann.color, ann.size);
    }
    return tempCanvas;
  }

  // Copy PNG to clipboard
  // Lightweight in-app clipboard fallback for cross-tab paste when OS clipboard is restricted
  let inAppClipboard = null;

  function saveToInAppClipboard(canvasEl) {
    if (!canvasEl) return;
    inAppClipboard = {
      dataUrl: canvasEl.toDataURL("image/png"),
      width: canvasEl.width,
      height: canvasEl.height,
      timestamp: Date.now()
    };
    window.__v2InAppClipboard = { width: canvasEl.width, height: canvasEl.height };
  }

  // Safari-safe: construct ClipboardItem synchronously with a Blob Promise inside user gesture
  function writeCanvasToOSClipboard(canvasEl) {
    if (!canvasEl || !navigator.clipboard || !window.ClipboardItem) {
      return Promise.resolve(false);
    }
    try {
      const blobPromise = new Promise((resolve, reject) => {
        canvasEl.toBlob((blob) => {
          if (blob) resolve(blob);
          else reject(new Error("toBlob returned null"));
        }, "image/png");
      });
      return navigator.clipboard
        .write([new ClipboardItem({ "image/png": blobPromise })])
        .then(() => true)
        .catch(() => false);
    } catch (_err) {
      return Promise.resolve(false);
    }
  }

  function pasteFromInAppClipboard() {
    if (!inAppClipboard || !inAppClipboard.dataUrl) return false;
    const img = new Image();
    img.onload = () => {
      if (!imageData) loadImageToCanvas(img);
      else appendImageToCanvas(img);
      renderTabs();
      setStatus(t("pastedFromInApp"));
    };
    img.src = inAppClipboard.dataUrl;
    return true;
  }

  async function copyCanvasToClipboard() {
    if (!imageData) return;
    const isRegion = hasSelection() || (getSelectedElement() && getSelectedElement().kind === "image");
    const targetCanvas = isRegion ? (extractSelectedRegionCanvas() || buildComposedCanvas()) : buildComposedCanvas();
    saveToInAppClipboard(targetCanvas);
    const copied = await writeCanvasToOSClipboard(targetCanvas);
    if (copied) {
      setStatus(isRegion ? t("copiedRegionOk") : t("copiedOk"));
    } else {
      setStatus(t("copiedInAppOnly"));
    }
  }
  if (btnCopy) btnCopy.addEventListener("click", copyCanvasToClipboard);

  // Programmatic built-in Demo long screenshot (zero external assets)
  function loadBuiltInDemo() {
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
    g.fillText("ImageSplice Pro v2 — Demo Long Screenshot", 28, 46);

    // Block 1: Useful top info
    g.fillStyle = "#eff6ff";
    g.fillRect(28, 102, 704, 160);
    g.strokeStyle = "#bfdbfe";
    g.strokeRect(28, 102, 704, 160);
    g.fillStyle = "#1e3a8a";
    g.font = "bold 18px system-ui, sans-serif";
    g.fillText("Step 1: Keep this important top section", 48, 140);
    g.fillStyle = "#334155";
    g.font = "15px system-ui, sans-serif";
    g.fillText("• Paste (Ctrl/Cmd+V), drag-drop an image, or try this sample.", 48, 178);
    g.fillText("• Annotations below will automatically shift up after you cut the middle.", 48, 210);

    // Block 2: Redundant middle section to cut
    g.fillStyle = "#fef2f2";
    g.fillRect(28, 290, 704, 340);
    g.strokeStyle = "#fca5a5";
    g.setLineDash([8, 6]);
    g.strokeRect(28, 290, 704, 340);
    g.setLineDash([]);
    g.fillStyle = "#b91c1c";
    g.font = "bold 20px system-ui, sans-serif";
    g.fillText("REDUNDANT MIDDLE SECTION — DRAG HERE & PRESS DELETE", 48, 340);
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
    g.fillText("Step 2: Final output & summary (kept and spliced smoothly)", 48, 700);
    g.fillStyle = "#334155";
    g.font = "15px system-ui, sans-serif";
    g.fillText("• Try switching Seam Style (Solid / None / Jagged / Dashed) before deleting.", 48, 742);
    g.fillText("• Press Ctrl/Cmd+C to copy the spliced result straight to your clipboard.", 48, 778);
    g.fillText("• Open Drafts to save locally in IndexedDB or export .isplice.json.", 48, 814);

    const img = new Image();
    img.onload = () => {
      loadImageToCanvas(img);
      annotations.push({
        type: "number",
        pos: { x: 690, y: 700 },
        val: 1,
        color: "#ef4444",
        size: 26
      });
      numberCounter = 2;
      render();
      setStatus(t("demoLoaded"));
    };
    img.src = c.toDataURL("image/png");
  }

  if (btnDemo) btnDemo.addEventListener("click", loadBuiltInDemo);
  if (btnEmptyDemo) btnEmptyDemo.addEventListener("click", loadBuiltInDemo);

  // Import image or .isplice.json project
  function loadImageFile(file) {
    if (!file) return;
    if (file.name.endsWith(".json") || file.type === "application/json") {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const payload = JSON.parse(String(reader.result || "{}"));
          loadProjectPayload(payload);
        } catch (err) {
          setStatus(`JSON parse error: ${err.message}`);
        }
      };
      reader.readAsText(file);
      return;
    }
    if (!file.type.startsWith("image/")) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      if (!imageData) loadImageToCanvas(img);
      else appendImageToCanvas(img);
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }

  function loadProjectPayload(payload) {
    const check = validateProjectPayload(payload);
    if (!check.valid) {
      setStatus(check.error);
      return;
    }
    const img = new Image();
    img.onload = () => {
      loadImageToCanvas(img);
      annotations = JSON.parse(JSON.stringify(payload.annotations || []));
      numberCounter = payload.numberCounter || 1;
      if (payload.seamStyle) {
        applySeamStyle(payload.seamStyle, { persist: false });
      }
      if (Array.isArray(payload.overlays) && payload.overlays.length > 0) {
        Promise.all(
          payload.overlays.map(
            (ov) =>
              new Promise((resolve) => {
                const oImg = new Image();
                oImg.onload = () => {
                  const snap = createPastedImageSnapshot(oImg);
                  resolve({ ...snap, x: ov.x, y: ov.y, width: ov.width || snap.width, height: ov.height || snap.height });
                };
                oImg.onerror = () => resolve(null);
                oImg.src = ov.dataUrl;
              })
          )
        ).then((layers) => {
          pastedImages = layers.filter(Boolean);
          render();
          setStatus(t("projectImported"));
        });
      } else {
        render();
        setStatus(t("projectImported"));
      }
    };
    img.src = payload.baseImageDataUrl;
  }

  function buildCurrentProjectPayload(title) {
    const baseCanvas = document.createElement("canvas");
    baseCanvas.width = canvas.width;
    baseCanvas.height = canvas.height;
    baseCanvas.getContext("2d").putImageData(imageData, 0, 0);
    const overlays = pastedImages.map((layer) => {
      const oc = document.createElement("canvas");
      oc.width = layer.width;
      oc.height = layer.height;
      const src = getPastedImageSource(layer);
      if (src) oc.getContext("2d").drawImage(src, 0, 0, layer.width, layer.height);
      return {
        id: layer.id,
        x: layer.x,
        y: layer.y,
        width: layer.width,
        height: layer.height,
        dataUrl: oc.toDataURL("image/png")
      };
    });
    return serializeProject({
      title: title || `Splice ${new Date().toLocaleString()}`,
      seamStyle: window.__v2SeamStyle || "none",
      baseImageDataUrl: baseCanvas.toDataURL("image/png"),
      width: canvas.width,
      height: canvas.height,
      annotations,
      overlays,
      numberCounter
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

  async function renderDraftsList() {
    if (!drawerList) return;
    try {
      const items = await listDrafts();
      if (!items.length) {
        drawerList.innerHTML = `<p style="color:#64748b;font-size:13px;padding:12px 4px;">${t("draftsEmpty")}</p>`;
        return;
      }
      drawerList.innerHTML = "";
      for (const item of items) {
        const card = document.createElement("div");
        card.className = "v2-draft-item";
        card.innerHTML = `
          <img class="v2-draft-thumb" src="${item.thumbnailDataUrl || ""}" alt="" />
          <div class="v2-draft-title"></div>
          <div class="v2-draft-meta">${item.width || 0}×${item.height || 0} · ${new Date(item.updatedAt).toLocaleString()}</div>
          <div class="v2-draft-btns">
            <button data-act="load">${t("draftLoad")}</button>
            <button data-act="rename">${t("draftRename")}</button>
            <button data-act="delete">${t("draftDelete")}</button>
          </div>
        `;
        card.querySelector(".v2-draft-title").textContent = item.title || "Untitled";
        card.querySelector('[data-act="load"]').addEventListener("click", () => {
          currentDraftId = item.id;
          loadProjectPayload(item.payload);
          toggleDrawer(false);
        });
        card.querySelector('[data-act="rename"]').addEventListener("click", async () => {
          const nextTitle = prompt(t("draftRename"), item.title || "");
          if (nextTitle && nextTitle.trim()) {
            item.title = nextTitle.trim();
            item.payload.title = item.title;
            await saveDraftRecord(item);
            renderDraftsList();
          }
        });
        card.querySelector('[data-act="delete"]').addEventListener("click", async () => {
          await deleteDraftRecord(item.id);
          if (currentDraftId === item.id) currentDraftId = null;
          renderDraftsList();
        });
        drawerList.appendChild(card);
      }
    } catch (err) {
      drawerList.textContent = String(err);
    }
  }

  async function saveCurrentAsDraft() {
    if (!imageData) return;
    const defaultTitle = `Splice ${new Date().toLocaleTimeString()}`;
    const title = prompt(t("saveDraft"), defaultTitle) || defaultTitle;
    const payload = buildCurrentProjectPayload(title);
    const composed = buildComposedCanvas();
    const thumbCanvas = document.createElement("canvas");
    const scale = Math.min(1, 320 / composed.width);
    thumbCanvas.width = Math.max(1, Math.round(composed.width * scale));
    thumbCanvas.height = Math.max(1, Math.round(composed.height * scale));
    thumbCanvas.getContext("2d").drawImage(composed, 0, 0, thumbCanvas.width, thumbCanvas.height);

    const record = {
      id: currentDraftId || `draft_${Date.now()}`,
      title,
      updatedAt: Date.now(),
      width: canvas.width,
      height: canvas.height,
      thumbnailDataUrl: thumbCanvas.toDataURL("image/jpeg", 0.72),
      payload
    };
    currentDraftId = record.id;
    await saveDraftRecord(record);
    setStatus(t("draftSaved"));
    if (drawer && drawer.classList.contains("open")) renderDraftsList();
  }

  if (btnDrafts) btnDrafts.addEventListener("click", () => toggleDrawer());
  if (btnDrawerClose) btnDrawerClose.addEventListener("click", () => toggleDrawer(false));
  if (drawerBackdrop) drawerBackdrop.addEventListener("click", () => toggleDrawer(false));
  if (btnSaveDraft) btnSaveDraft.addEventListener("click", saveCurrentAsDraft);

  // Export Modal (PNG/JPEG/WebP + Size estimate + .isplice.json + Paginated PDF Print)
  function updateExportEstimate() {
    if (!imageData || !exportFormat || !exportQuality || !exportSizeEst) return;
    const fmt = exportFormat.value;
    const q = parseFloat(exportQuality.value);
    if (exportQualityVal) exportQualityVal.textContent = `${Math.round(q * 100)}%`;
    const outCanvas = buildComposedCanvas();
    const dataUrl = outCanvas.toDataURL(fmt, q);
    const bytes = Math.round(((dataUrl.length - dataUrl.indexOf(",") - 1) * 3) / 4);
    exportSizeEst.textContent = bytes > 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(2)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }

  function openExportModal() {
    if (!imageData || !exportModal) return;
    exportModal.classList.add("open");
    updateExportEstimate();
  }
  if (btnExportMore) btnExportMore.addEventListener("click", openExportModal);
  if (btnExportClose) btnExportClose.addEventListener("click", () => exportModal.classList.remove("open"));
  if (exportFormat) exportFormat.addEventListener("change", updateExportEstimate);
  if (exportQuality) exportQuality.addEventListener("input", updateExportEstimate);

  if (btnExportDownload) {
    btnExportDownload.addEventListener("click", () => {
      if (!imageData) return;
      const fmt = exportFormat.value;
      const ext = fmt === "image/jpeg" ? "jpg" : fmt === "image/webp" ? "webp" : "png";
      const q = parseFloat(exportQuality.value);
      const link = document.createElement("a");
      link.download = `image-splice-${Date.now()}.${ext}`;
      link.href = buildComposedCanvas().toDataURL(fmt, q);
      link.click();
      exportModal.classList.remove("open");
    });
  }

  if (btnExportProject) {
    btnExportProject.addEventListener("click", () => {
      if (!imageData) return;
      const payload = buildCurrentProjectPayload();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.download = `image-splice-${Date.now()}.isplice.json`;
      link.href = url;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      exportModal.classList.remove("open");
    });
  }

  if (btnExportPdf) {
    btnExportPdf.addEventListener("click", () => {
      if (!imageData) return;
      const composed = buildComposedCanvas();
      const pageRatio = 1.414; // A4 portrait height/width
      const sliceH = Math.max(400, Math.round(composed.width * pageRatio));
      const pages = [];
      for (let y = 0; y < composed.height; y += sliceH) {
        const h = Math.min(sliceH, composed.height - y);
        const sc = document.createElement("canvas");
        sc.width = composed.width;
        sc.height = h;
        sc.getContext("2d").drawImage(composed, 0, y, composed.width, h, 0, 0, composed.width, h);
        pages.push(sc.toDataURL("image/png"));
      }
      const win = window.open("", "_blank");
      if (!win) return;
      win.document.write(`<!DOCTYPE html><html><head><title>ImageSplice PDF Export</title><style>
        body{margin:0;background:#fff} .pg{page-break-after:always;text-align:center;padding:8mm}
        .pg:last-child{page-break-after:auto} img{max-width:100%;height:auto;display:block;margin:0 auto}
      </style></head><body>${pages.map((src) => `<div class="pg"><img src="${src}"/></div>`).join("")}</body></html>`);
      win.document.close();
      setTimeout(() => win.print(), 300);
      exportModal.classList.remove("open");
    });
  }

  // Help / Shortcuts modal
  if (btnHelp) btnHelp.addEventListener("click", () => helpModal && helpModal.classList.add("open"));
  if (btnHelpClose) btnHelpClose.addEventListener("click", () => helpModal && helpModal.classList.remove("open"));

  // Double-click text annotation to edit inline via prompt
  canvas.addEventListener("dblclick", (event) => {
    if (!imageData) return;
    const p = getCanvasPoint(event);
    const hit = findAnnotationAt(p);
    if (hit && hit.type === "text") {
      const nextVal = prompt(currentLang === "zh" ? "修改文字标注" : "Edit text annotation", hit.val || "");
      if (nextVal !== null) {
        pushUndoState();
        hit.val = nextVal;
        if (textAnnotationInput) textAnnotationInput.value = nextVal;
        render();
      }
    }
  });

  // Space + drag panning on canvasBox
  // Fallback paste: if native paste event has no OS image item, paste from in-app clipboard
  window.addEventListener("paste", (event) => {
    const activeEl = document.activeElement;
    const tag = (activeEl && activeEl.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea" || tag === "select" || (activeEl && activeEl.isContentEditable)) return;
    const items = event.clipboardData && event.clipboardData.items ? Array.from(event.clipboardData.items) : [];
    const hasOsImage = items.some((it) => it.type && it.type.startsWith("image/"));
    if (!hasOsImage && inAppClipboard) {
      event.preventDefault();
      pasteFromInAppClipboard();
    }
  });

  window.addEventListener("keydown", (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    const activeEl = document.activeElement;
    const tag = (activeEl && activeEl.tagName || "").toLowerCase();
    const inInput = tag === "input" || tag === "textarea" || tag === "select" || (activeEl && activeEl.isContentEditable);
    if (inInput) return;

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
      if (helpModal) helpModal.classList.remove("open");
      if (exportModal) exportModal.classList.remove("open");
      toggleDrawer(false);
      setMaximizedMode(false);
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "c" && imageData) {
      e.preventDefault();
      copyCanvasToClipboard();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "x" && imageData) {
      if (hasSelection() || getSelectedElement()) {
        e.preventDefault();
        cutSelectedRegionToClipboard();
      }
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
        setTool(mappedTool);
      }
    }
  });

  window.addEventListener("keyup", (e) => {
    if (e.code === "Space") {
      isSpacePanning = false;
      panStart = null;
      canvasBox.classList.remove("v2-panning");
    }
  });

  canvasBox.addEventListener("mousedown", (e) => {
    if (!isSpacePanning) return;
    e.stopPropagation();
    panStart = { x: e.clientX, y: e.clientY, left: canvasBox.scrollLeft, top: canvasBox.scrollTop };
  }, true);

  window.addEventListener("mousemove", (e) => {
    if (!panStart) return;
    canvasBox.scrollLeft = panStart.left - (e.clientX - panStart.x);
    canvasBox.scrollTop = panStart.top - (e.clientY - panStart.y);
  });

  window.addEventListener("mouseup", () => {
    panStart = null;
  });


  // === Multi-Tab Image Buffering System (Zero-Copy Instant Switch + Full-Area Click) ===
  const tabBarEl = document.getElementById("v2TabBar");
  let tabSeq = 1;
  let isSwitchingTab = false;
  const tabs = [
    {
      id: `tab_${tabSeq}`,
      title: "",
      customTitle: false,
      indexNum: tabSeq,
      draftId: null,
      hasImage: false,
      width: 0,
      height: 0,
      imageData: null,
      originalData: null,
      annotations: [],
      pastedImages: [],
      numberCounter: 1,
      zoomScale: 1,
      seamStyle: savedDefaultSeam,
      undoStack: [],
      redoStack: []
    }
  ];
  let activeTabId = tabs[0].id;

  function getActiveTab() {
    return tabs.find((tb) => tb.id === activeTabId) || tabs[0];
  }

  function saveActiveTabState() {
    const tab = getActiveTab();
    if (!tab) return;
    tab.draftId = currentDraftId;
    tab.hasImage = Boolean(imageData);
    tab.width = imageData ? canvas.width : 0;
    tab.height = imageData ? canvas.height : 0;
    // O(1) reference swap — zero pixel buffer cloning while tab is inactive
    tab.imageData = imageData;
    tab.originalData = originalData;
    tab.annotations = annotations;
    tab.pastedImages = pastedImages;
    tab.numberCounter = numberCounter;
    tab.zoomScale = zoomScale;
    tab.seamStyle = window.__v2SeamStyle || "none";
    tab.undoStack = undoStack.slice();
    tab.redoStack = redoStack.slice();
  }

  function restoreTabState(tab) {
    if (!tab) return;
    isSwitchingTab = true;
    try {
      clearSelectedElement();
      clearSelection();
      currentDraftId = tab.draftId || null;
      applySeamStyle(tab.seamStyle || savedDefaultSeam, { persist: false });

      undoStack.splice(0, undoStack.length, ...(tab.undoStack || []));
      redoStack.splice(0, redoStack.length, ...(tab.redoStack || []));

      if (tab.hasImage && tab.imageData) {
        imageData = tab.imageData;
        originalData = tab.originalData || tab.imageData;
        annotations = tab.annotations || [];
        pastedImages = tab.pastedImages || [];
        numberCounter = tab.numberCounter || 1;
        zoomScale = tab.zoomScale || 1;
        canvas.width = imageData.width;
        canvas.height = imageData.height;
        canvas.hidden = false;
        empty.hidden = true;
        render();
        updateButtons();
        updateMetrics();
      } else {
        imageData = null;
        originalData = null;
        annotations = [];
        pastedImages = [];
        numberCounter = 1;
        zoomScale = 1;
        canvas.width = 0;
        canvas.height = 0;
        canvas.hidden = true;
        empty.hidden = false;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        if (metricsEl) metricsEl.innerHTML = "";
        updateButtons();
      }
      syncV2Buttons();
    } finally {
      isSwitchingTab = false;
    }
  }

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
      closeBtn.title = currentLang === "zh" ? "关闭页签" : "Close tab";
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

  // Event delegation on tabBarEl: instant switch on mousedown across the entire tab surface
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

  function switchToTab(targetId) {
    if (targetId === activeTabId) return;
    const target = tabs.find((tb) => tb.id === targetId);
    if (!target) return;
    saveActiveTabState();
    activeTabId = targetId;
    restoreTabState(target);
    renderTabs();
  }

  function createNewTab(customTitle) {
    saveActiveTabState();
    tabSeq += 1;
    const newTab = {
      id: `tab_${tabSeq}`,
      title: customTitle || "",
      customTitle: Boolean(customTitle),
      indexNum: tabSeq,
      draftId: null,
      hasImage: false,
      width: 0,
      height: 0,
      imageData: null,
      originalData: null,
      annotations: [],
      pastedImages: [],
      numberCounter: 1,
      zoomScale: 1,
      seamStyle: savedDefaultSeam,
      undoStack: [],
      redoStack: []
    };
    tabs.push(newTab);
    activeTabId = newTab.id;
    restoreTabState(newTab);
    renderTabs();
    return newTab;
  }

  function closeTab(targetId) {
    const idx = tabs.findIndex((tb) => tb.id === targetId);
    if (idx === -1) return;
    if (tabs.length === 1) {
      const only = tabs[0];
      only.hasImage = false;
      only.width = 0;
      only.height = 0;
      only.imageData = null;
      only.originalData = null;
      only.annotations = [];
      only.pastedImages = [];
      only.undoStack = [];
      only.redoStack = [];
      only.customTitle = false;
      only.title = "";
      restoreTabState(only);
      renderTabs();
      return;
    }
    const wasActive = targetId === activeTabId;
    tabs.splice(idx, 1);
    if (wasActive) {
      const nextTab = tabs[Math.max(0, idx - 1)];
      activeTabId = nextTab.id;
      restoreTabState(nextTab);
    }
    renderTabs();
  }

  const tabSyncObserver = new MutationObserver(() => {
    if (isSwitchingTab) return;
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
      id: tb.id,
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
    appRootEl.classList.toggle("v2-maximized", next);
  }

  if (btnMaximize) btnMaximize.addEventListener("click", () => setMaximizedMode(true));
  if (btnExitMaximize) btnExitMaximize.addEventListener("click", () => setMaximizedMode(false));

  // === Ctrl/Cmd + X: Copy selected region to clipboard then cut & splice ===
  function extractSelectedRegionCanvas() {
    const composed = buildComposedCanvas();
    if (cuts.Y.length > 0) {
      const ranges = mergeRanges(cuts.Y);
      const totalH = ranges.reduce((sum, r) => sum + (r.end - r.start), 0);
      if (totalH > 0) {
        const out = document.createElement("canvas");
        out.width = composed.width;
        out.height = totalH;
        const octx = out.getContext("2d");
        let dstY = 0;
        for (const r of ranges) {
          const h = r.end - r.start;
          if (h > 0) {
            octx.drawImage(composed, 0, r.start, composed.width, h, 0, dstY, composed.width, h);
            dstY += h;
          }
        }
        return out;
      }
    }
    if (cuts.X.length > 0) {
      const ranges = mergeRanges(cuts.X);
      const totalW = ranges.reduce((sum, r) => sum + (r.end - r.start), 0);
      if (totalW > 0) {
        const out = document.createElement("canvas");
        out.width = totalW;
        out.height = composed.height;
        const octx = out.getContext("2d");
        let dstX = 0;
        for (const r of ranges) {
          const w = r.end - r.start;
          if (w > 0) {
            octx.drawImage(composed, r.start, 0, w, composed.height, dstX, 0, w, composed.height);
            dstX += w;
          }
        }
        return out;
      }
    }
    const sel = getSelectedElement();
    if (sel && sel.kind === "image" && sel.item) {
      const layer = sel.item;
      const out = document.createElement("canvas");
      out.width = Math.max(1, Math.round(layer.width));
      out.height = Math.max(1, Math.round(layer.height));
      const src = getPastedImageSource(layer);
      if (src) out.getContext("2d").drawImage(src, 0, 0, out.width, out.height);
      return out;
    }
    return null;
  }

  async function cutSelectedRegionToClipboard() {
    if (!imageData) return;
    const regionCanvas = extractSelectedRegionCanvas();
    let copiedPromise = Promise.resolve(false);
    if (regionCanvas) {
      window.__v2LastCutRegion = { width: regionCanvas.width, height: regionCanvas.height };
      saveToInAppClipboard(regionCanvas);
      // Invoke OS clipboard write synchronously within user gesture before awaiting
      copiedPromise = writeCanvasToOSClipboard(regionCanvas);
    }
    if (hasSelection()) {
      doCut();
    } else {
      deleteSelectedElement();
    }
    const copied = await copiedPromise;
    setStatus(copied ? t("cutCopiedOk") : t("copiedInAppOnly"));
  }


  // === Photoshop-style 1-Column / 2-Column Left Tool Panel ===
  const toolRailEl = document.getElementById("v2ToolRail");
  const btnToggleRail = document.getElementById("btnV2ToggleRail");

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
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      if (imageData) {
        createNewTab(safeTitle || undefined);
      } else {
        const active = getActiveTab();
        if (active && safeTitle) {
          active.title = safeTitle;
          active.customTitle = true;
        }
      }
      loadImageToCanvas(img);
      if (canvasBox && canvas.width > 0) {
        const availW = Math.max(240, canvasBox.clientWidth - 48);
        if (canvas.width > availW) {
          zoomScale = Math.max(0.25, Math.min(1, Math.floor((availW / canvas.width) * 100) / 100));
          render();
        }
        canvasBox.scrollTop = 0;
        canvasBox.scrollLeft = 0;
      }
      renderTabs();
      syncV2Buttons();
      cleanHandoffQueryParams();
      setStatus(`${t("externalImported")} (${canvas.width}×${canvas.height})`);
      sendHandoffAck(event.source, event.origin, handoffId, true, {
        width: canvas.width,
        height: canvas.height
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setStatus(t("externalImportFailed"));
      sendHandoffAck(event.source, event.origin, handoffId, false, { error: "Image decode failed" });
    };
    img.src = url;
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

  applyI18n();
  updateRailToggleTitle(Boolean(toolRailEl && toolRailEl.classList.contains("two-col")));
  renderTabs();
  announceHandoffReadyIfNeeded();
})();
