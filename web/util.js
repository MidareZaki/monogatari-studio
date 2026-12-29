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

  var menuAnchor = null;

  window.openMenu = function (items, opts) {
    var el = menuNode();
    opts = opts || {};
    if (menuOpen && opts.anchor && opts.anchor === menuAnchor && !opts.forceReopen) {
      window.closeMenu();
      return window.closeMenu;
    }
    menuAnchor = opts.anchor || null;
    menuItems = items || [];
    el.innerHTML = menuItems.map(function (it, i) {
      if (it.sep) return '<div class="ctxsep"></div>';
      if (it.type === "slider") {
        var val = typeof it.value === "number" ? it.value : 1;
        var fmt = typeof it.format === "function" ? it.format(val) : String(val);
        return '<div class="ctx-slider-row" data-si="' + i + '">' +
          '<div class="ctx-sl-head"><span>' + window.esc(it.label || "") + '</span><b class="ctx-sl-val">' + window.esc(fmt) + '</b></div>' +
          '<input type="range" class="ctx-sl-input" min="' + (it.min ?? 0.6) + '" max="' + (it.max ?? 1.8) + '" step="' + (it.step ?? 0.05) + '" value="' + val + '">' +
          '</div>';
      }
      var clsList = [];
      if (it.danger) clsList.push("danger");
      if (it.checked) clsList.push("is-checked");
      var cls = clsList.length ? ' class="' + clsList.join(" ") + '"' : "";
      var dis = it.disabled ? " disabled" : "";
      var idAttr = it.id ? ' data-act="' + window.esc(it.id) + '"' : "";
      var chk = it.checked ? '<span class="ctx-chk" aria-hidden="true">✓</span>' : "";
      var ico = it.icon ? '<svg class="ico ctx-ico" viewBox="0 0 24 24" aria-hidden="true"><use href="' + window.esc(it.icon) + '"/></svg>' : "";
      var hint = it.hint ? '<span class="kbd">' + window.esc(it.hint) + "</span>" : "";
      var title = it.title ? ' title="' + window.esc(it.title) + '"' : "";
      return '<button data-i="' + i + '"' + cls + dis + idAttr + title + ">" +
        chk + ico + '<span class="ctx-lbl">' + window.esc(it.label || "") + "</span>" + hint + "</button>";
    }).join("");

    Array.prototype.slice.call(el.querySelectorAll(".ctx-slider-row")).forEach(function (row) {
      var idx = parseInt(row.dataset.si, 10);
      var it = menuItems[idx];
      var inp = row.querySelector(".ctx-sl-input");
      var valEl = row.querySelector(".ctx-sl-val");
      row.addEventListener("click", function (e) { e.stopPropagation(); });
      if (inp && it) {
        inp.addEventListener("input", function (e) {
          e.stopPropagation();
          var v = parseFloat(this.value);
          if (valEl) valEl.textContent = typeof it.format === "function" ? it.format(v) : String(v);
          if (typeof it.onInput === "function") it.onInput(v);
        });
        inp.addEventListener("change", function (e) {
          e.stopPropagation();
          var v = parseFloat(this.value);
          if (typeof it.onChange === "function") it.onChange(v);
        });
      }
    });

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
    menuAnchor = null;
    if (!menuOpen) { el.hidden = true; return; }
    menuOpen = false;
    el.classList.remove("open");
    clearTimeout(menuTimer);
    menuTimer = setTimeout(function () {
      if (!menuOpen) el.hidden = true;
    }, 150);
  };

  window.menuIsOpen = function () { return menuOpen; };

  /* ---------------- 状态条 & 全局轻提示 ---------------- */

  var TOAST_SKIP = { "已保存": 1, "已自动保存": 1, "保存中…": 1, "未保存": 1, "正在读取…": 1, "读取中…": 1, "就绪": 1 };
  var toastStack = null;

  function ensureToastStack() {
    if (toastStack && toastStack.isConnected) return toastStack;
    toastStack = document.createElement("div");
    toastStack.id = "wsToastStack";
    toastStack.className = "ws-toast-stack";
    toastStack.setAttribute("aria-live", "polite");
    document.body.appendChild(toastStack);
    return toastStack;
  }

  window.showToast = function (text, kind, ms) {
    if (!text) return;
    var stack = ensureToastStack();
    kind = kind || "ok";
    var life = ms || (kind === "err" ? 4500 : 3200);
    while (stack.children.length >= 3) {
      stack.removeChild(stack.firstElementChild);
    }
    var el = document.createElement("div");
    el.className = "ws-toast ws-toast-" + kind;
    el.setAttribute("role", "status");
    var iconSvg = kind === "err"
      ? '<svg viewBox="0 0 24 24"><path d="M12 7v6M12 17h.01"/></svg>'
      : (kind === "warn"
        ? '<svg viewBox="0 0 24 24"><path d="M12 8v5M12 16.5h.01"/></svg>'
        : '<svg viewBox="0 0 24 24"><path class="ws-t-chk" d="m6 12.5 4 4 8-9"/></svg>');
    el.innerHTML =
      '<span class="ws-t-ic" aria-hidden="true">' + iconSvg + '</span>' +
      '<span class="ws-t-tx"></span>' +
      '<button type="button" class="ws-t-x" aria-label="关闭">×</button>' +
      '<span class="ws-t-pb" aria-hidden="true"><i style="animation-duration:' + life + 'ms"></i></span>';
    el.querySelector(".ws-t-tx").textContent = text;
    var timer = 0, left = life, t0 = Date.now();
    function dismiss() {
      clearTimeout(timer);
      if (el._gone) return;
      el._gone = true;
      el.classList.add("is-out");
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 200);
    }
    function arm(d) {
      clearTimeout(timer);
      t0 = Date.now();
      timer = setTimeout(dismiss, d);
    }
    el.querySelector(".ws-t-x").addEventListener("click", dismiss);
    el.addEventListener("mouseenter", function () {
      clearTimeout(timer);
      left = Math.max(400, left - (Date.now() - t0));
      el.classList.add("is-paused");
    });
    el.addEventListener("mouseleave", function () {
      el.classList.remove("is-paused");
      arm(left);
    });
    stack.appendChild(el);
    requestAnimationFrame(function () { el.classList.add("is-in"); });
    arm(life);
  };

  /* 底部状态栏：文字 + 圆点颜色（ok / warn / err），临时提示 4 秒后自动回落「就绪」 */
  var statusResetTimer = 0;
  window.resetStatus = function () {
    clearTimeout(statusResetTimer);
    var el = document.getElementById("stSave");
    if (el) {
      el.textContent = "就绪";
      var dot = el.parentElement ? el.parentElement.querySelector(".dot") : null;
      if (dot) dot.className = "dot ok";
    }
  };
  window.flashStatus = function (text, kind) {
    clearTimeout(statusResetTimer);
    var el = document.getElementById("stSave");
    if (el) {
      el.textContent = text;
      var dot = el.parentElement ? el.parentElement.querySelector(".dot") : null;
      if (dot) dot.className = "dot " + (kind || "ok");
    }
    var trimmed = String(text || "").trim();
    if (text && !TOAST_SKIP[trimmed]) {
      window.showToast(text, kind || "ok");
      statusResetTimer = setTimeout(function () {
        if (el && el.textContent === text) window.resetStatus();
      }, 4000);
    }
  };

  /* 统一空状态卡片（参考 088-empty-state-float） */
  window.emptyHTML = function (opts) {
    opts = opts || {};
    var icons = {
      book: '<svg viewBox="0 0 24 24"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>',
      pen: '<svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
      search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>'
    };
    var svg = icons[opts.icon || "book"] || icons.book;
    var btn = opts.btnText
      ? '<button type="button" class="btn accent ws-empty-btn" data-empty-target="' + window.esc(opts.btnTarget || "") + '">' + window.esc(opts.btnText) + '</button>'
      : "";
    return '<div class="libempty"><div class="ws-empty-card">' +
      '<div class="ws-empty-art" aria-hidden="true">' + svg + '</div>' +
      '<div class="ws-empty-title">' + window.esc(opts.title || "") + '</div>' +
      (opts.desc ? '<div class="ws-empty-desc">' + window.esc(opts.desc) + '</div>' : '') +
      btn + '</div></div>';
  };

  document.addEventListener("click", function (e) {
    var btn = e.target && e.target.closest ? e.target.closest(".ws-empty-btn[data-empty-target]") : null;
    if (!btn) return;
    var sel = btn.getAttribute("data-empty-target");
    if (!sel) return;
    var target = document.querySelector(sel);
    if (target) target.click();
  });

  /* ---------------- 通用弹层 ---------------- */

  /* 确认弹层：resolve(true / false)
     opts: { danger: 破坏性操作 —— 主按钮让给「取消」，确认键用 danger 样式；
             hold: true 时需长按确认（防误触）；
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
      var useHold = !!opts.hold;
      var okText = opts.okLabel || "确定";
      btnOk.textContent = useHold ? ("按住 " + okText) : okText;
      btnCancel.textContent = opts.cancelLabel || "取消";
      btnOk.className = (opts.danger ? "btn ghost danger" : "btn accent") + (useHold ? " ws-hold-btn" : "");
      btnOk.style.removeProperty("--hold-p");
      btnCancel.className = opts.danger ? "btn accent" : "btn ghost";
      box.hidden = false;

      var holdRaf = 0, holdStart = 0, holding = false;
      function resetHold() {
        holding = false;
        cancelAnimationFrame(holdRaf);
        holdRaf = 0;
        btnOk.classList.remove("is-holding");
        btnOk.style.setProperty("--hold-p", "0%");
      }
      function startHold(e) {
        if (!useHold) return;
        if (e.button !== undefined && e.button !== 0) return;
        e.preventDefault();
        holding = true;
        holdStart = performance.now();
        btnOk.classList.add("is-holding");
        function step(now) {
          if (!holding) return;
          var p = Math.min(1, (now - holdStart) / 760);
          btnOk.style.setProperty("--hold-p", (p * 100).toFixed(1) + "%");
          if (p >= 1) {
            resetHold();
            onOk();
            return;
          }
          holdRaf = requestAnimationFrame(step);
        }
        holdRaf = requestAnimationFrame(step);
      }

      function onKey(e) {
        if (e.key === "Escape") { e.preventDefault(); cleanup(); resolve(false); return; }
        if (e.key === "Enter" && !useHold) {
          if (e.target && e.target.tagName === "BUTTON") return;   /* 焦点按钮自己响应 Enter */
          e.preventDefault();
          onOk();
        }
      }
      function cleanup() {
        resetHold();
        box.hidden = true;
        btnOk.classList.remove("ws-hold-btn");
        btnOk.removeEventListener("click", onOk);
        btnOk.removeEventListener("pointerdown", startHold);
        btnOk.removeEventListener("pointerup", resetHold);
        btnOk.removeEventListener("pointerleave", resetHold);
        btnOk.removeEventListener("pointercancel", resetHold);
        btnCancel.removeEventListener("click", onCancel);
        document.removeEventListener("keydown", onKey);
      }
      function onOk() { cleanup(); resolve(true); }
      function onCancel() { cleanup(); resolve(false); }
      if (useHold) {
        btnOk.addEventListener("pointerdown", startHold);
        btnOk.addEventListener("pointerup", resetHold);
        btnOk.addEventListener("pointerleave", resetHold);
        btnOk.addEventListener("pointercancel", resetHold);
      } else {
        btnOk.addEventListener("click", onOk);
      }
      btnCancel.addEventListener("click", onCancel);
      document.addEventListener("keydown", onKey);
      (opts.danger ? btnCancel : btnOk).focus();
    });
  };

  /* 5 秒限时撤销条（悬停暂停倒计时，点击撤销立即恢复） */
  var undoBarEl = null;
  var undoTimer = 0;
  window.showUndoBar = function (msg, onUndo, durationMs) {
    var dur = durationMs || 5000;
    if (!undoBarEl || !undoBarEl.isConnected) {
      undoBarEl = document.createElement("div");
      undoBarEl.className = "ws-undo-bar";
      undoBarEl.hidden = true;
      undoBarEl.innerHTML =
        '<span class="ws-undo-msg"></span>' +
        '<button type="button" class="btn accent ws-undo-btn">撤销</button>' +
        '<button type="button" class="ws-undo-x" aria-label="关闭">✕</button>' +
        '<i class="ws-undo-pb"><b></b></i>';
      document.body.appendChild(undoBarEl);
    }
    clearInterval(undoTimer);
    var msgEl = undoBarEl.querySelector(".ws-undo-msg");
    var btnDo = undoBarEl.querySelector(".ws-undo-btn");
    var btnX = undoBarEl.querySelector(".ws-undo-x");
    var pbFill = undoBarEl.querySelector(".ws-undo-pb b");
    if (msgEl) msgEl.textContent = msg || "已删除";

    var rem = dur, lastT = performance.now(), paused = false;
    function hideBar() {
      clearInterval(undoTimer);
      undoBarEl.classList.remove("on");
      setTimeout(function () { if (!undoBarEl.classList.contains("on")) undoBarEl.hidden = true; }, 180);
    }
    undoBarEl.onmouseenter = function () { paused = true; };
    undoBarEl.onmouseleave = function () { paused = false; lastT = performance.now(); };
    btnDo.onclick = function () {
      hideBar();
      if (typeof onUndo === "function") onUndo();
    };
    btnX.onclick = hideBar;

    undoBarEl.hidden = false;
    if (pbFill) pbFill.style.width = "100%";
    void undoBarEl.offsetWidth;
    undoBarEl.classList.add("on");

    undoTimer = setInterval(function () {
      var now = performance.now();
      if (!paused) {
        rem -= (now - lastT);
        if (pbFill) pbFill.style.width = Math.max(0, (rem / dur) * 100).toFixed(1) + "%";
        if (rem <= 0) hideBar();
      }
      lastT = now;
    }, 50);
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

  /* ---------------- 统一自绘下拉框（替换系统白框 <select>） ---------------- */
  function syncSelectBtn(sel, btn) {
    if (!sel || !btn) return;
    var opt = sel.options[sel.selectedIndex] || sel.options[0];
    var lbl = btn.querySelector(".ws-sel-lbl");
    if (lbl) lbl.textContent = opt ? opt.textContent.trim() : "请选择";
    btn.disabled = !!sel.disabled;
    btn.hidden = !!sel.hidden;
    if (sel.title) btn.title = sel.title;
  }

  function enhanceOneSelect(sel) {
    if (!sel || sel.tagName !== "SELECT" || sel.multiple || sel.size > 1) return;
    if (sel.dataset.noCustomSelect || sel.dataset.wsEnhanced === "1") return;
    if (sel.closest && sel.closest("#menu")) return;
    sel.dataset.wsEnhanced = "1";

    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ws-sel-btn" + (sel.className ? " " + sel.className : "");
    if (sel.getAttribute("style")) btn.setAttribute("style", sel.getAttribute("style"));
    if (sel.getAttribute("aria-label")) btn.setAttribute("aria-label", sel.getAttribute("aria-label"));
    btn.innerHTML = '<span class="ws-sel-lbl"></span>' +
      '<svg class="ws-sel-ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

    sel.classList.add("ws-native-select");
    sel.tabIndex = -1;
    if (sel.parentNode) sel.parentNode.insertBefore(btn, sel.nextSibling);
    syncSelectBtn(sel, btn);

    sel.addEventListener("change", function () { syncSelectBtn(sel, btn); });
    if (window.MutationObserver) {
      new MutationObserver(function () { syncSelectBtn(sel, btn); })
        .observe(sel, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled", "hidden"] });
    }

    btn.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      if (sel.disabled || typeof window.openMenu !== "function") return;
      var items = Array.prototype.slice.call(sel.options).map(function (o, idx) {
        return {
          id: "sel-opt-" + idx,
          label: o.textContent.trim() || "（空）",
          checked: o.value === sel.value && idx === sel.selectedIndex,
          disabled: !!o.disabled,
          act: function () {
            if (sel.selectedIndex !== idx || sel.value !== o.value) {
              sel.selectedIndex = idx;
              sel.value = o.value;
              syncSelectBtn(sel, btn);
              sel.dispatchEvent(new Event("change", { bubbles: true }));
            }
          }
        };
      });
      if (items.length) window.openMenu(items, { anchor: btn, placement: "down" });
    });
  }

  window.enhanceSelects = function (root) {
    var scope = root || document;
    var list = scope.querySelectorAll("select");
    for (var i = 0; i < list.length; i++) enhanceOneSelect(list[i]);
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () { window.enhanceSelects(document); });
  } else {
    window.enhanceSelects(document);
  }

  if (window.MutationObserver) {
    var selRaf = 0;
    new MutationObserver(function (muts) {
      for (var i = 0; i < muts.length; i++) {
        if (muts[i].addedNodes && muts[i].addedNodes.length) {
          if (!selRaf) selRaf = requestAnimationFrame(function () {
            selRaf = 0;
            window.enhanceSelects(document);
          });
          break;
        }
      }
    }).observe(document.documentElement, { childList: true, subtree: true });
  }

  /* ---------------- 滑块拖动实时气泡（#017-range-slider-bubble） ---------------- */
  (function bindRangeBubbles() {
    var bubble = null, activeRange = null, hideTimer = 0;
    function ensureBubble() {
      if (bubble && bubble.isConnected) return bubble;
      bubble = document.createElement("div");
      bubble.id = "wsRangeBubble";
      bubble.className = "ws-range-bubble";
      bubble.hidden = true;
      document.body.appendChild(bubble);
      return bubble;
    }
    function formatRangeVal(inp) {
      var v = parseFloat(inp.value);
      if (isNaN(v)) return String(inp.value || "");
      var hint = (inp.id + " " + (inp.getAttribute("aria-label") || "") + " " + (inp.title || "")).toLowerCase();
      if (/font|size|brush|radius|px|字号|笔刷|书卡|项目卡|railwidth/.test(hint)) return v + " px";
      if (/linewidth|字数/.test(hint)) return v + " 字";
      if (/zoom|dim|vol|opacity|缩放|遮罩|音量/.test(hint)) return v + "%";
      if (/blur|px/.test(hint)) return v + " px";
      if (/autosave|保存/.test(hint)) return v + " s";
      if (/pageanim|毫秒/.test(hint)) return v + " ms";
      return String(v);
    }
    function positionBubble(inp) {
      var b = ensureBubble();
      var min = parseFloat(inp.min); if (isNaN(min)) min = 0;
      var max = parseFloat(inp.max); if (isNaN(max)) max = 100;
      var val = parseFloat(inp.value); if (isNaN(val)) val = min;
      var ratio = max > min ? Math.max(0, Math.min(1, (val - min) / (max - min))) : 0;
      var r = inp.getBoundingClientRect();
      if (!r.width) return;
      var z = 1;
      try { z = parseFloat(document.body.style.zoom) || 1; } catch (e) { z = 1; }
      if (!(z > 0.1)) z = 1;
      var pad = 7;
      var tx = (r.left / z) + pad + ratio * Math.max(0, (r.width / z) - pad * 2);
      var ty = (r.top / z) - 6;
      b.textContent = formatRangeVal(inp);
      b.style.left = tx.toFixed(1) + "px";
      b.style.top = ty.toFixed(1) + "px";
    }
    function showBubble(inp) {
      clearTimeout(hideTimer);
      activeRange = inp;
      var b = ensureBubble();
      b.hidden = false;
      positionBubble(inp);
      requestAnimationFrame(function () {
        if (activeRange === inp) b.classList.add("show");
      });
    }
    function hideBubble() {
      if (!bubble) return;
      activeRange = null;
      bubble.classList.remove("show");
      clearTimeout(hideTimer);
      hideTimer = setTimeout(function () {
        if (!activeRange && bubble) bubble.hidden = true;
      }, 150);
    }
    document.addEventListener("pointerdown", function (e) {
      var inp = e.target && e.target.closest ? e.target.closest('input[type="range"]') : null;
      if (inp && !inp.disabled) showBubble(inp);
    }, true);
    document.addEventListener("mousedown", function (e) {
      var inp = e.target && e.target.closest ? e.target.closest('input[type="range"]') : null;
      if (inp && !inp.disabled) showBubble(inp);
    }, true);
    document.addEventListener("input", function (e) {
      var inp = e.target;
      if (inp && inp.tagName === "INPUT" && inp.type === "range") {
        if (!activeRange) showBubble(inp);
        else positionBubble(inp);
      }
    }, true);
    window.addEventListener("pointerup", hideBubble, true);
    window.addEventListener("mouseup", hideBubble, true);
  })();

  /* ---------------- 分段开关 / 视图切换滑动指示器（#010 / #416） ---------------- */
  (function bindSlidingSegs() {
    function initSeg(box) {
      if (!box || box.dataset.wsSegBound === "1") return;
      box.dataset.wsSegBound = "1";
      box.classList.add("ws-seg-has-pill");
      var pill = document.createElement("i");
      pill.className = "ws-seg-pill";
      pill.setAttribute("aria-hidden", "true");
      box.insertBefore(pill, box.firstChild);

      function sync(instant) {
        var on = box.querySelector(".seg-btn.on, .vt.on");
        if (!on || !on.offsetWidth) { pill.style.opacity = "0"; return; }
        if (instant || document.body.classList.contains("no-anim")) pill.style.transition = "none";
        else pill.style.transition = "";
        pill.style.width = on.offsetWidth + "px";
        pill.style.height = on.offsetHeight + "px";
        pill.style.transform = "translate(" + on.offsetLeft + "px, " + on.offsetTop + "px)";
        pill.style.opacity = "1";
        if (instant) { void pill.offsetWidth; pill.style.transition = ""; }
      }

      requestAnimationFrame(function () { sync(true); });
      if (window.MutationObserver) {
        new MutationObserver(function () { sync(false); })
          .observe(box, { attributes: true, subtree: true, attributeFilter: ["class"] });
      }
      if (window.ResizeObserver) {
        new ResizeObserver(function () { sync(true); }).observe(box);
      }
    }

    function scan() {
      var list = document.querySelectorAll(".seg, .viewtoggle");
      for (var i = 0; i < list.length; i++) initSeg(list[i]);
    }
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", scan);
    } else {
      scan();
    }
  })();
})();
