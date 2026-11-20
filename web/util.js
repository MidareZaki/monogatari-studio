/* ============================================================================
   util.js —— 全局工具函数
   这些函数原先写在 app.js 的 IIFE 里、被全文件大量调用。提到全局后
   调用点（$、$$、esc、fmt…）完全不用改，只是定义搬了个家。
   加载顺序：必须在 app.js 之前。
   ============================================================================ */
(function () {
  "use strict";

  /* ---------------- DOM ---------------- */

  window.$ = function (sel, root) {
    return (root || document).querySelector(sel);
  };

  window.$$ = function (sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  };

  /* ---------------- 纯函数 ---------------- */

  /* 转义 HTML，拼 innerHTML 时必须过一遍 */
  window.esc = function (s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  };

  /* 秒 → mm:ss */
  window.fmt = function (sec) {
    var m = Math.floor(sec / 60), s = Math.floor(sec % 60);
    return (m < 10 ? "0" : "") + m + ":" + (s < 10 ? "0" : "") + s;
  };

  /* 字数 → 1.2 万 / 852 这种短格式 */
  window.fmtWords = function (n) {
    if (!n) return "0";
    return n >= 10000 ? (n / 10000).toFixed(1) + " 万" : String(n);
  };

  /* ---------------- localStorage ---------------- */

  window.lsGet = function (key, fallback) {
    try {
      var v = localStorage.getItem(key);
      return v == null ? fallback : v;
    } catch (e) {
      return fallback;
    }
  };

  window.lsSet = function (key, val) {
    try { localStorage.setItem(key, String(val)); } catch (e) { /* 忽略 */ }
  };

  /* ---------------- 状态条 ---------------- */

  /* 底部状态栏：文字 + 圆点颜色（ok / warn / err） */
  window.flashStatus = function (text, kind) {
    var el = document.getElementById("stSave");
    if (!el) return;
    el.textContent = text;
    var dot = el.parentElement ? el.parentElement.querySelector(".dot") : null;
    if (dot) dot.className = "dot " + (kind || "ok");
  };

  /* ---------------- 通用弹层 ---------------- */

  /* 确认弹层：resolve(true / false) */
  window.askConfirm = function (title, note) {
    return new Promise(function (resolve) {
      var box = document.querySelector("#confirmPrompt");
      if (!box) { resolve(false); return; }
      document.querySelector("#cfTitle").textContent = title;
      document.querySelector("#cfNote").textContent = note || "";
      box.hidden = false;

      function cleanup() {
        box.hidden = true;
        document.querySelector("#cfOk").removeEventListener("click", onOk);
        document.querySelector("#cfCancel").removeEventListener("click", onCancel);
      }
      function onOk() { cleanup(); resolve(true); }
      function onCancel() { cleanup(); resolve(false); }
      document.querySelector("#cfOk").addEventListener("click", onOk);
      document.querySelector("#cfCancel").addEventListener("click", onCancel);
    });
  };

  /* 输入弹层：resolve(去空后的字符串 / null)
     allowEmpty=true 时，确认空输入返回 ""（而不是 null），
     用于「留空表示自动编号」这类场景；取消始终返回 null。 */
  window.askText = function (title, value, allowEmpty) {
    return new Promise(function (resolve) {
      var box = document.querySelector("#textPrompt");
      if (!box) { resolve(null); return; }
      document.querySelector("#tpTitle").textContent = title;
      document.querySelector("#tpInput").value = value || "";
      box.hidden = false;
      document.querySelector("#tpInput").focus();
      document.querySelector("#tpInput").select();

      function cleanup() {
        box.hidden = true;
        document.querySelector("#tpOk").removeEventListener("click", onOk);
        document.querySelector("#tpCancel").removeEventListener("click", onCancel);
      }
      function onOk() {
        var v = (document.querySelector("#tpInput").value || "").trim();
        cleanup();
        resolve(v || (allowEmpty ? "" : null));
      }
      function onCancel() { cleanup(); resolve(null); }
      document.querySelector("#tpOk").addEventListener("click", onOk);
      document.querySelector("#tpCancel").addEventListener("click", onCancel);
    });
  };
})();
