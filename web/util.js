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
    return String(s).replace(/[&<>'"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" }[c];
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

  /* ---------------- 日志 ----------------
     以前大量 catch(function(){}) 把错误吞得无声无息，出问题时只能靠猜。
     这里统一留痕：console 里能看到，最近 300 条也留在 window.__wsLogs 里。
     同一句话 3 秒内只记一次，避免隐私模式下的 localStorage 失败刷屏。 */
  var logSeen = {};
  window.wsLog = function (tag, err) {
    try {
      var detail = (err && (err.stack || err.message)) ? (err.stack || err.message) : String(err || "");
      var line = "[" + (tag || "app") + "] " + detail;
      var now = Date.now();
      if (logSeen[line] && now - logSeen[line] < 3000) return;
      logSeen[line] = now;
      if (window.console && console.warn) console.warn(line);
      var buf = window.__wsLogs = window.__wsLogs || [];
      buf.push({ t: new Date().toISOString(), msg: line });
      if (buf.length > 300) buf.shift();
    } catch (e) { /* 日志本身不能抛 */ }
  };

  /* Promise 的静默 catch 统一用这个：行为仍是降级，但至少留一行记录 */
  window.wsCatch = function (tag) {
    return function (e) { window.wsLog(tag, e); };
  };

  /* ---------------- 通用右键 / 下拉菜单 ----------------
     以前 9 个菜单各写一遍定位、开合、点外面关闭；这里收敛成一份。
       openMenu(items, { x, y })        按鼠标位置弹
       openMenu(items, { anchor: el, placement: "up"|"down" })  贴着按钮弹（默认优先上方，放不下自动换边）
     items: [{ label, act, disabled, hint, danger, title }, { sep: true }] */
  var menuEl = null;
  var menuItems = [];
  var menuOpen = false;
  var menuTimer = 0;

  function menuNode() {
    if (menuEl) return menuEl;
    menuEl = document.createElement("div");
    menuEl.className = "ctxmenu";
    menuEl.id = "menu";
    menuEl.hidden = true;
    document.body.appendChild(menuEl);

    menuEl.addEventListener("click", function (e) {
      var b = e.target.closest("[data-i]");
      if (!b || b.disabled) return;
      e.stopPropagation();
      var item = menuItems[Number(b.dataset.i)];
      window.closeMenu();
      if (item && item.act) item.act();
    });

    document.addEventListener("click", function (e) {
      if (!menuOpen) return;
      if (e.target.closest && e.target.closest("#menu")) return;
      window.closeMenu();
    });

    document.addEventListener("keydown", function (e) {
      if (menuOpen && e.key === "Escape") window.closeMenu();
    });
    return menuEl;
  }

  window.openMenu = function (items, opts) {
    var el = menuNode();
    opts = opts || {};
    menuItems = items || [];
    el.innerHTML = menuItems.map(function (it, i) {
      if (it.sep) return '<div class="ctxsep"></div>';
      var cls = it.danger ? ' class="danger"' : "";
      var dis = it.disabled ? " disabled" : "";
      var idAttr = it.id ? ' data-act="' + window.esc(it.id) + '"' : "";
      var hint = it.hint ? '<span class="kbd">' + window.esc(it.hint) + "</span>" : "";
      var title = it.title ? ' title="' + window.esc(it.title) + '"' : "";
      return '<button data-i="' + i + '"' + cls + dis + idAttr + title + ">" +
        window.esc(it.label || "") + hint + "</button>";
    }).join("");

    el.hidden = false;
    el.classList.remove("open");
    el.style.left = "0px";
    el.style.top = "0px";
    /* body 的界面缩放（CSS zoom）会同时放大 getBoundingClientRect 与 window.innerWidth，
       而 style.left/top 与 offsetWidth/offsetHeight 是未缩放的逻辑像素；
       这里统一换算成逻辑坐标再定位，否则 115% 等缩放下菜单会被推到窗口外。 */
    var zoom = 1;
    try { zoom = parseFloat(document.body.style.zoom) || 1; } catch (e) { zoom = 1; }
    if (!(zoom > 0.1)) zoom = 1;
    var vw = window.innerWidth / zoom;
    var vh = window.innerHeight / zoom;
    var edge = 8 / zoom;
    var w = el.offsetWidth || 180;
    var h = el.offsetHeight || 120;
    var gap = 6;
    var x, y;
    if (opts.anchor && opts.anchor.getBoundingClientRect) {
      var r = opts.anchor.getBoundingClientRect();
      var aLeft = r.left / zoom;
      var aTop = r.top / zoom;
      var aBottom = r.bottom / zoom;
      x = aLeft;
      if (opts.placement === "up") {
        y = aTop - h - gap;
        if (y < edge) y = aBottom + gap;        /* 上方真的放不下才改向下 */
      } else if (opts.placement === "down") {
        y = aBottom + gap;
        if (y + h > vh - edge) y = aTop - h - gap;
      } else {
        y = aTop - h - gap;
        if (y < edge) y = aBottom + gap;
      }
    } else {
      x = (opts.x || 0) / zoom;
      y = (opts.y || 0) / zoom;
    }
    x = Math.max(edge, Math.min(x, vw - w - edge));
    y = Math.max(edge, Math.min(y, vh - h - edge));
    el.style.left = x + "px";
    el.style.top = y + "px";
    void el.offsetHeight;
    el.classList.add("open");
    menuOpen = true;
    return window.closeMenu;
  };

  window.closeMenu = function () {
    var el = menuNode();
    if (!menuOpen) { el.hidden = true; return; }
    menuOpen = false;
    el.classList.remove("open");
    clearTimeout(menuTimer);
    menuTimer = setTimeout(function () {
      if (!menuOpen) el.hidden = true;
    }, 150);
  };

  window.menuIsOpen = function () { return menuOpen; };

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

  /* 确认弹层：resolve(true / false)
     opts: { danger: 破坏性操作 —— 主按钮让给「取消」，确认键用 danger 样式；
             okLabel / cancelLabel 可改按钮文案 } */
  window.askConfirm = function (title, note, opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      var box = document.querySelector("#confirmPrompt");
      if (!box) { resolve(false); return; }
      if (!box.hidden) { resolve(false); return; }    /* 重入防抖：已开着就别再叠一层 */
      var btnOk = document.querySelector("#cfOk");
      var btnCancel = document.querySelector("#cfCancel");
      document.querySelector("#cfTitle").textContent = title;
      document.querySelector("#cfNote").textContent = note || "";
      btnOk.textContent = opts.okLabel || "确定";
      btnCancel.textContent = opts.cancelLabel || "取消";
      btnOk.className = opts.danger ? "btn ghost danger" : "btn accent";
      btnCancel.className = opts.danger ? "btn accent" : "btn ghost";
      box.hidden = false;

      function onKey(e) {
        if (e.key === "Escape") { e.preventDefault(); cleanup(); resolve(false); return; }
        if (e.key === "Enter") {
          if (e.target && e.target.tagName === "BUTTON") return;   /* 焦点按钮自己响应 Enter */
          e.preventDefault();
          onOk();
        }
      }
      function cleanup() {
        box.hidden = true;
        btnOk.removeEventListener("click", onOk);
        btnCancel.removeEventListener("click", onCancel);
        document.removeEventListener("keydown", onKey);
      }
      function onOk() { cleanup(); resolve(true); }
      function onCancel() { cleanup(); resolve(false); }
      btnOk.addEventListener("click", onOk);
      btnCancel.addEventListener("click", onCancel);
      document.addEventListener("keydown", onKey);
      (opts.danger ? btnCancel : btnOk).focus();
    });
  };

  /* 输入弹层：resolve(去空后的字符串 / null)
     allowEmpty=true 时，确认空输入返回 ""（而不是 null），
     用于「留空表示自动编号」这类场景；取消始终返回 null。 */
  window.askText = function (title, value, allowEmpty) {
    return new Promise(function (resolve) {
      var box = document.querySelector("#textPrompt");
      if (!box) { resolve(null); return; }
      if (!box.hidden) { resolve(null); return; }     /* 重入防抖：已开着就别再叠一层 */
      var inp = document.querySelector("#tpInput");
      document.querySelector("#tpTitle").textContent = title;
      inp.value = value || "";
      box.hidden = false;
      inp.focus();
      inp.select();

      function onKey(e) {
        if (e.key === "Enter") { e.preventDefault(); onOk(); }
        else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onCancel(); }
      }
      function cleanup() {
        box.hidden = true;
        inp.removeEventListener("keydown", onKey);
        document.querySelector("#tpOk").removeEventListener("click", onOk);
        document.querySelector("#tpCancel").removeEventListener("click", onCancel);
      }
      function onOk() {
        var v = (document.querySelector("#tpInput").value || "").trim();
        cleanup();
        resolve(v || (allowEmpty ? "" : null));
      }
      function onCancel() { cleanup(); resolve(null); }
      inp.addEventListener("keydown", onKey);
      document.querySelector("#tpOk").addEventListener("click", onOk);
      document.querySelector("#tpCancel").addEventListener("click", onCancel);
    });
  };

  /* 拼音 / 直搜通用匹配：直搜命中，或交给 pinyin.js 的 PY.hit（全拼 / 首字母 / 多音字） */
  window.wsNameMatch = function (text, query) {
    var hay = String(text == null ? "" : text);
    var kw = String(query == null ? "" : query).trim().toLowerCase();
    if (!kw) return true;
    if (hay.toLowerCase().indexOf(kw) >= 0) return true;
    try {
      if (window.PY && typeof window.PY.ofText === "function" && typeof window.PY.hit === "function") {
        return window.PY.hit({ title: hay }, kw);
      }
    } catch (e) { /* 忽略拼音表异常，退回直搜 */ }
    return false;
  };

  /* 操作 OSD：短暂浮现一行提示（切歌 / 调音量 / 改字号等），不抢焦点 */
  var osdTimer = 0;
  window.osd = function (text) {
    var el = document.querySelector("#osd");
    if (!el) return;
    el.textContent = String(text == null ? "" : text);
    el.classList.remove("show");
    void el.offsetWidth;
    el.classList.add("show");
    clearTimeout(osdTimer);
    osdTimer = setTimeout(function () { el.classList.remove("show"); }, 1100);
  };
})();
