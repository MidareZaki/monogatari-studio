/**
 * eslint.config.mjs —— 前端 JS 静态检查（ESLint 10 flat config）。
 *
 * 只启用「会真实出 bug」的核心规则，不做格式风格化：
 *   no-undef / no-unused-vars / no-redeclare / no-dupe-keys / no-unreachable ...
 *
 * 检查对象是 web/*.js（web/app.js 是 src/app/*.js 的拼接产物，由 npm run build:app 生成）。
 * 分片本身不是完整程序（IIFE 被拆开了），不直接送 ESLint；改分片后跑 npm run lint 即可验证拼接结果。
 *
 * 用法：npm run lint        （或 npm run lint:fix 自动修一部分可安全修的）
 */
const browser = {
  window: "readonly", document: "readonly", navigator: "readonly", location: "readonly",
  localStorage: "readonly", sessionStorage: "readonly", console: "readonly",
  setTimeout: "readonly", clearTimeout: "readonly", setInterval: "readonly", clearInterval: "readonly",
  requestAnimationFrame: "readonly", cancelAnimationFrame: "readonly",
  fetch: "readonly", FormData: "readonly", FileReader: "readonly", Blob: "readonly",
  URL: "readonly", URLSearchParams: "readonly", XMLHttpRequest: "readonly",
  Image: "readonly", Audio: "readonly", Path2D: "readonly",
  Event: "readonly", CustomEvent: "readonly", MouseEvent: "readonly", KeyboardEvent: "readonly",
  PointerEvent: "readonly", DragEvent: "readonly",
  HTMLElement: "readonly", Element: "readonly", Node: "readonly", NodeList: "readonly",
  matchMedia: "readonly", getComputedStyle: "readonly", getSelection: "readonly",
  alert: "readonly", confirm: "readonly", prompt: "readonly",
  performance: "readonly", ResizeObserver: "readonly", MutationObserver: "readonly",
  btoa: "readonly", atob: "readonly", structuredClone: "readonly", queueMicrotask: "readonly",
  TextEncoder: "readonly", TextDecoder: "readonly", CSS: "readonly",
  screen: "readonly", history: "readonly", devicePixelRatio: "readonly",
  NodeFilter: "readonly",
};

/* util.js / api.js / anim.js / music.js / lore.js 暴露到 window 的全局（脚本按 index.html 顺序加载） */
const appGlobals = {
  $: "readonly", $$: "readonly", esc: "readonly", fmt: "readonly", fmtWords: "readonly",
  lsGet: "readonly", lsSet: "readonly", wsLog: "readonly", wsCatch: "readonly",
  openMenu: "readonly", closeMenu: "readonly", menuIsOpen: "readonly",
  flashStatus: "readonly", askConfirm: "readonly", askText: "readonly",
  ANIM: "readonly", WSAPI: "readonly", WSMusic: "readonly", WSLore: "readonly",
};

export default [
  {
    ignores: ["web/vendor/**", "node_modules/**", "dist/**", "data/**"],
  },
  {
    files: ["web/*.js"],
    languageOptions: {
      ecmaVersion: 2020,
      sourceType: "script",
      globals: Object.assign({}, browser, appGlobals),
    },
    linterOptions: {
      reportUnusedDisableDirectives: "warn",
    },
    rules: {
      "no-undef": "error",
      "no-unused-vars": ["warn", { args: "none", caughtErrors: "none", varsIgnorePattern: "^_" }],
      "no-redeclare": "error",
      "no-dupe-keys": "error",
      "no-dupe-args": "error",
      "no-dupe-else-if": "error",
      "no-unreachable": "error",
      "no-cond-assign": "error",
      "no-const-assign": "error",
      "no-func-assign": "error",
      "no-obj-calls": "error",
      "no-self-assign": "error",
      "no-self-compare": "error",
      "no-unsafe-negation": "error",
      "use-isnan": "error",
      "valid-typeof": "error",
      "no-compare-neg-zero": "error",
      "no-sparse-arrays": "error",
      "no-control-regex": "error",
      "no-empty": ["warn", { allowEmptyCatch: true }],
      "no-shadow": "error",
      "no-implicit-globals": "error",
      "no-constant-condition": "error",
      "no-unsafe-finally": "error",
      "no-throw-literal": "error",
      "no-loss-of-precision": "error",
    },
  },
];
