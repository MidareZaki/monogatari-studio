/* ============================================================================
   scripts/patch-cm6.mjs —— 给 web/vendor/cm6.js 打「CSS zoom 精确缩放」补丁
   （esbuild 重建 cm6.js 后要再跑一次；package.json 的 build:cm6 已串起来）

   背景：CodeMirror 6 用 rect.width / offsetWidth、rect.height / offsetHeight
   推算编辑器缩放比例。界面缩放走 body 的 CSS zoom 时 offsetWidth/Height 是
   取整后的整数，比值带误差，长文本里行块坐标会逐行累积漂移。
   补丁：对 .editor / .editorwrap 内的元素优先用 currentCSSZoom（不支持时沿
   祖先链累乘 computed zoom），且与 rect 尺寸吻合时才采用，否则退回原逻辑。
   ============================================================================ */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "web", "vendor", "cm6.js");
let src = readFileSync(FILE, "utf8");

if (src.includes("currentCSSZoom")) {
  console.log("cm6.js 已含 zoom 补丁，跳过");
  process.exit(0);
}

/* function X(a,b){let t=b.width/a.offsetWidth,i=b.height/a.offsetHeight;return(t>.995... */
const RE = /function ([A-Za-z0-9_$]+)\(([A-Za-z0-9_$]+),([A-Za-z0-9_$]+)\)\{let ([A-Za-z0-9_$]+)=\3\.width\/\2\.offsetWidth,([A-Za-z0-9_$]+)=\3\.height\/\2\.offsetHeight;return\(\4>\.995/;

const m = src.match(RE);
if (!m) {
  console.error("cm6.js 里没找到缩放计算函数（CodeMirror 版本变了？按逻辑重新找）");
  process.exit(1);
}
const [whole, fn, a, b, t, i] = m;
if (src.split(whole).length - 1 !== 1) {
  console.error("缩放计算函数匹配到多处，放弃打补丁");
  process.exit(1);
}

const guard =
  `if(${a}&&${a}.closest&&${a}.closest(".editor, .editorwrap")){` +
  `let z=${a}.currentCSSZoom;` +
  `if(!Number.isFinite(z)||z<=0){z=1;` +
  `for(let p=${a};p&&p.nodeType===1;p=p.parentElement){` +
  `let q=parseFloat(getComputedStyle(p).zoom);if(Number.isFinite(q)&&q>0)z*=q;}` +
  `}` +
  `let w=${a}.offsetWidth,h=${a}.offsetHeight;` +
  `if(z>0&&Number.isFinite(z)&&Math.abs(${b}.width-w*z)<=Math.max(1.5,z)&&Math.abs(${b}.height-h*z)<=Math.max(1.5,z))` +
  `return{scaleX:z,scaleY:z};` +
  `}`;

const replaced = `function ${fn}(${a},${b}){${guard}let ${t}=${b}.width/${a}.offsetWidth,${i}=${b}.height/${a}.offsetHeight;return(${t}>.995`;
src = src.replace(whole, replaced);
writeFileSync(FILE, src, "utf8");
console.log(`已给 cm6.js 的 ${fn}() 插入 CSS zoom 精确缩放补丁`);
