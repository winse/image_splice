import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Script } from "node:vm";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = file => fs.readFileSync(path.join(root, file), "utf8").replaceAll("\r\n", "\n");
const template = read("index.html");

// The root file remains a working standalone editor. Only the marked
// regions are different in the Studio build. Never match editor source.
let cursor = 0;
function until(slot) {
  const end = template.indexOf(slot, cursor);
  if (end < 0 || template.indexOf(slot, end + slot.length) !== -1) {
    throw new Error(`Expected exactly one ordered slot in index.html: ${slot}`);
  }
  const part = template.slice(cursor, end);
  cursor = end + slot.length;
  return part;
}

const head = until("/* @studio-css */");
const headEnd = until("<!-- @studio-body -->");
until("<!-- @splice-core -->"); // Replace the standalone controls.
until("<!-- @editor -->");      // Inline the shared runtime for offline use.
const editor = until("<!-- @studio-js -->");
const tail = template.slice(cursor);

function inline(file) {
  return `<script>\n// ${file}\n${read(file)}\n</script>`;
}

const html = [
  head,
  read("apps/web/src/v2-ui.css"),
  headEnd,
  read("apps/web/src/studio-shell.html"),
  inline("packages/core/src/runtime.js"),
  editor,
  inline("apps/web/src/i18n.js"),
  inline("apps/web/src/drafts-db.js"),
  inline("apps/web/src/v2-workbench.js"),
  tail
].join("\n");

// Check each classic script, then the shared lexical scope for collisions.
// Do this before touching dist, without executing browser code in Node.
const scripts = html.split("<script>").slice(1).map((block, i) => {
  const end = block.indexOf("</script>");
  if (end < 0) throw new Error(`Unclosed inline script ${i + 1}`);
  const source = block.slice(0, end);
  new Script(source, { filename: `index.html#script-${i + 1}` });
  return source;
});
new Script(scripts.join("\n;\n"), { filename: "index.html" });

const dist = path.join(root, "dist");
fs.mkdirSync(dist, { recursive: true });
for (const file of ["favicon.svg", "docs/blueprint/v2-plan.html"]) {
  const source = path.join(root, file);
  if (fs.existsSync(source)) {
    fs.mkdirSync(path.dirname(path.join(dist, file)), { recursive: true });
    fs.copyFileSync(source, path.join(dist, file));
  }
}
fs.writeFileSync(path.join(dist, "index.html"), html);
console.log(`Built dist/index.html (${Buffer.byteLength(html)} bytes) — JS syntax OK`);
