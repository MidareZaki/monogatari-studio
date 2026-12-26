/* ============================================================================
   扫描 web/assets/map-stamps/{human,nature} 下的 PNG/WebP/SVG 图章并生成 manifest.json
   用法：node scripts/scan-stamps.mjs
   ============================================================================ */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const stampsDir = path.join(root, "web", "assets", "map-stamps");
const exts = new Set([".png", ".webp", ".svg"]);
const groups = ["human", "nature"];
const items = [];

for (const g of groups) {
  const dir = path.join(stampsDir, g);
  fs.mkdirSync(dir, { recursive: true });
  const files = fs.readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isFile() && exts.has(path.extname(d.name).toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
  for (const f of files) {
    const base = path.basename(f.name, path.extname(f.name));
    items.push({
      id: `${g}_${base}`,
      name: base,
      group: g,
      src: `assets/map-stamps/${g}/${f.name}`
    });
  }
}

const outPath = path.join(stampsDir, "manifest.json");
fs.writeFileSync(outPath, JSON.stringify({ items }, null, 2) + "\n", "utf8");
console.log(`已生成 map-stamps/manifest.json（共 ${items.length} 枚图章）`);
