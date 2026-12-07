import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const root = process.cwd();

function stripModuleSyntax(code) {
  return code
    .replace(/^\s*import\s+[\s\S]*?from\s+["'][^"']+["'];?\s*$/gm, "")
    .replace(/^\s*export\s+(?=(?:async\s+)?(?:function|const|let|var|class)\b)/gm, "");
}

const v1Src = fs.readFileSync(path.join(root, "index.html"), "utf8");
const studioShell = fs.readFileSync(path.join(root, "apps/web/src/studio-shell.html"), "utf8");
const v2Css = fs.readFileSync(path.join(root, "apps/web/src/v2-ui.css"), "utf8");

const headPart = v1Src.split("</style>")[0] + `\n${v2Css}\n  </style>\n</head>\n`;
const scriptStart = v1Src.indexOf("  <script>\n    const canvas =");
if (scriptStart === -1) throw new Error("Could not locate main script in base index.html");
let scriptPart = v1Src.slice(scriptStart);

const oldGapFns = `    function getCutGapForRange(axis, range) {
      const limit = AXIS_LIMIT[axis]();
      const a = range.start;
      const b = range.end;
      if (a <= 0 || b >= limit) return 0;
      return CUT_GAP_PX;
    }`;
const newGapFns = `    function getActiveCutGapPx() {
      return getSeamGapSize(window.__v2SeamStyle || "solid");
    }

    function getCutGapForRange(axis, range) {
      const limit = AXIS_LIMIT[axis]();
      const a = range.start;
      const b = range.end;
      if (a <= 0 || b >= limit) return 0;
      return getActiveCutGapPx();
    }`;
if (!scriptPart.includes(oldGapFns)) throw new Error("Gap helper anchor not found");
scriptPart = scriptPart.replace(oldGapFns, newGapFns);

const oldCutSeam = `        const gap = getCutGapForRange(axis, r);
        if (gap > 0) {
          nctx.fillStyle = pickGapColor(oldCtx, canvas.width, canvas.height, isHorizontal, r.start);
          if (isHorizontal) {
            nctx.fillRect(0, dstPos, canvas.width, gap);
          } else {
            nctx.fillRect(dstPos, 0, gap, canvas.height);
          }
          dstPos += gap;
        }`;
const newCutSeam = `        const gap = getCutGapForRange(axis, r);
        if (gap > 0) {
          const seamColor = pickGapColor(oldCtx, canvas.width, canvas.height, isHorizontal, r.start);
          drawSeam(nctx, {
            axis: isHorizontal ? "y" : "x",
            pos: dstPos,
            span: isHorizontal ? canvas.width : canvas.height,
            gapSize: gap,
            style: window.__v2SeamStyle || "solid",
            color: seamColor,
            bgColor: "#ffffff"
          });
          dstPos += gap;
        }`;
if (!scriptPart.includes(oldCutSeam)) throw new Error("Cut seam anchor not found");
scriptPart = scriptPart.replace(oldCutSeam, newCutSeam);

const oldResetConfirm = 'confirm("确定要恢复到初始图片？所有未保存的更改将丢失。")';
const newResetConfirm = 'confirm("确定要恢复当前页签的图片到初始状态吗？该页签所有未保存的更改将丢失。")';
if (scriptPart.includes(oldResetConfirm)) {
  scriptPart = scriptPart.replace(oldResetConfirm, newResetConfirm);
}

// Guard v1 keydown against IME composition & focused form inputs
const v1KeydownHead = 'window.addEventListener("keydown", (event) => {';
const v1KeydownSafe = 'window.addEventListener("keydown", (event) => {\n      if (event.isComposing || event.keyCode === 229) return;\n      const __t = (document.activeElement && document.activeElement.tagName || "").toLowerCase();\n      if (__t === "input" || __t === "textarea" || __t === "select" || (document.activeElement && document.activeElement.isContentEditable)) return;';
if (scriptPart.includes(v1KeydownHead)) {
  scriptPart = scriptPart.replace(v1KeydownHead, v1KeydownSafe);
}

const jsParts = [
  `const DEFAULT_CUT_GAP = 2;\nfunction getSeamGapSize(seamStyle) {\n  if (seamStyle === "none") return 0;\n  if (seamStyle === "jagged") return 10;\n  if (seamStyle === "dashed") return 6;\n  return DEFAULT_CUT_GAP;\n}`,
  ...["packages/core/src/seam.js", "packages/core/src/project.js", "apps/web/src/i18n.js", "apps/web/src/drafts-db.js", "apps/web/src/v2-workbench.js"].map(
    (rel) => `// --- ${rel} ---\n${stripModuleSyntax(fs.readFileSync(path.join(root, rel), "utf8"))}`
  )
];

const closeIdx = scriptPart.lastIndexOf("</script>");
scriptPart = scriptPart.slice(0, closeIdx) + `\n${jsParts.join("\n\n")}\n  ` + scriptPart.slice(closeIdx);

const outHtml = headPart + studioShell + "\n" + scriptPart;

const distDir = path.join(root, "dist");
fs.mkdirSync(path.join(distDir, "docs/blueprint"), { recursive: true });
fs.writeFileSync(path.join(distDir, "index.html"), outHtml, "utf8");
if (fs.existsSync(path.join(root, "favicon.svg"))) {
  fs.copyFileSync(path.join(root, "favicon.svg"), path.join(distDir, "favicon.svg"));
}
if (fs.existsSync(path.join(root, "docs/blueprint/v2-plan.html"))) {
  fs.copyFileSync(path.join(root, "docs/blueprint/v2-plan.html"), path.join(distDir, "docs/blueprint/v2-plan.html"));
}

const scripts = [...outHtml.matchAll(/<script>([\s\S]*?)<\/script>/g)];
const mainScript = scripts[scripts.length - 1]?.[1] || "";
const tmpJs = path.join(distDir, ".syntax-check.js");
fs.writeFileSync(tmpJs, mainScript, "utf8");
execFileSync(process.execPath, ["--check", tmpJs], { stdio: "inherit" });
fs.unlinkSync(tmpJs);

console.log(`Built dist/index.html (${outHtml.length} bytes) — JS syntax OK`);
