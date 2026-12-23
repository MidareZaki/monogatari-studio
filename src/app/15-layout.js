  /* ================================================================
     滑块：界面缩放 / 翻页时长 / 行距 / 书卡大小 / 自动保存
     值存 localStorage，重启后保留
     ================================================================ */
  function bindRange(sel, labelSel, fmt, onValue, key, def) {
    var el = $(sel);
    if (!el) return;
    var v = Number(lsGet(key, def));
    if (!isFinite(v)) v = def;
    el.value = v;
    if (labelSel && $(labelSel)) $(labelSel).textContent = fmt(v);
    onValue(v);
    el.addEventListener("input", function () {
      var n = Number(this.value);
      if (labelSel && $(labelSel)) $(labelSel).textContent = fmt(n);
      onValue(n);
      lsSet(key, n);
    });
  }

  /* 界面缩放：100% 基准已按旧版 120% 的舒适字号放大（UI_ZOOM_BASE） */
  function applyUiZoomValue(v) {
    v = Math.max(80, Math.min(140, Number(v) || 100));
    var z = (v / 100) * UI_ZOOM_BASE;
    document.body.style.zoom = String(z);
    document.documentElement.style.setProperty("--ui-zoom", String(z));
    requestAnimationFrame(function () { if (typeof paginate === "function") paginate(); });
  }
  bindRange("#setUiZoom", "#setUiZoomVal", function (v) { return v + "%"; },
    applyUiZoomValue, "ws.uiZoom", 100);

  /* 翻页动画时长 */
  bindRange("#setPageAnim", "#setPageAnimVal", function (v) { return v + "ms"; },
    function (v) { document.documentElement.style.setProperty("--t-page", v + "ms"); },
    "ws.pageAnim", 480);

  /* 阅读行距（翻页模式下重新分栏） */
  bindRange("#readLineHeight", "#readLineHeightVal", function (v) { return String(v); },
    function (v) {
      document.documentElement.style.setProperty("--read-line-height", String(v));
      requestAnimationFrame(function () {
        if (typeof paginate === "function") paginate();
      });
    }, "ws.lineHeight", 1.9);

  /* 书库 / 项目库卡片尺寸（各自独立） */
  [["#libCardSize", "#thumbgrid", "ws.libCardSize", 150],
   ["#serialCardSize", "#serialGrid", "ws.serialCardSize", 200]].forEach(function (cfg) {
    var el = $(cfg[0]);
    var host = $(cfg[1]);
    if (!el || !host) return;
    var v = Number(lsGet(cfg[2], cfg[3])) || cfg[3];
    el.value = v;
    host.style.setProperty("--card-min", v + "px");
    el.addEventListener("input", function () {
      host.style.setProperty("--card-min", this.value + "px");
      lsSet(cfg[2], this.value);
    });
  });

  /* 自动保存间隔 */
  bindRange("#setAutoSave", "#setAutoSaveVal", function (v) { return v + "s"; },
    function (v) { AUTOSAVE_MS = Math.max(1, v) * 1000; }, "ws.autosaveSec", 1.5);

  function applyReadFont(key, silent) {
    /* 四档预设（default/serif/sans/kai），或 "font:<系统字体名>"（设置里的系统字体） */
    if (typeof key === "string" && key.indexOf("font:") === 0 && key.length > 5) {
      var nm = key.slice(5).replace(/"/g, "");
      readFont = "font:" + nm;
      document.documentElement.style.setProperty("--read-font",
        '"' + nm + '", "Source Han Serif SC", "Noto Serif SC", "SimSun", serif');
      if ($("#readFontSelect")) $("#readFontSelect").value = "default";
    } else {
      readFont = READ_FONTS[key] ? key : "default";
      document.documentElement.style.setProperty("--read-font", READ_FONTS[readFont]);
      if ($("#readFontSelect")) $("#readFontSelect").value = readFont;
    }
    if ($("#setReadFontBtn")) {
      $("#setReadFontBtn").textContent = (readFont.indexOf("font:") === 0) ? readFont.slice(5) : "默认（四档预设）";
    }
    requestAnimationFrame(function () { paginate(); });
    if (!silent) scheduleSaveSettings();
  }
  if ($("#readFontSelect")) {
    $("#readFontSelect").addEventListener("change", function () {
      applyReadFont(this.value, false);
    });
  }

  /* ---------- 写作字体（系统字体）与字体选择器 ---------- */
  function applyWriteFont(name, silent) {
    writeFont = String(name || "").trim();
    if (writeFont) {
      document.documentElement.style.setProperty("--write-font",
        '"' + writeFont.replace(/"/g, "") + '", "Microsoft YaHei UI", "Microsoft YaHei", sans-serif');
    } else {
      document.documentElement.style.removeProperty("--write-font");
    }
    if ($("#setWriteFontBtn")) $("#setWriteFontBtn").textContent = writeFont || "跟随界面字体";
    if (!silent) scheduleSaveSettings();
  }

  var fontSystemList = null;       /* 系统字体（本次会话缓存；null = 还没扫描过） */
  var fontPickerTarget = "write";  /* 正在选「写作」还是「阅读」字体 */

  function fontFavToggle(name) {
    var i = fontFavorites.indexOf(name);
    if (i >= 0) fontFavorites.splice(i, 1);
    else fontFavorites.push(name);
    try { localStorage.setItem("ws.fontFavorites", JSON.stringify(fontFavorites)); } catch (e) { /* 忽略 */ }
    if (typeof scheduleSaveSettings === "function") scheduleSaveSettings();
  }

  function fontSortedList() {
    var all = (fontSystemList || []).slice();
    var rest = all.filter(function (n) { return fontFavorites.indexOf(n) < 0; });
    return fontFavorites.concat(rest);
  }

  function renderFontPickerList() {
    var box = $("#fontPickerList");
    if (!box) return;
    if (fontSystemList === null) {
      box.innerHTML = '<div class="trash-empty">正在扫描本机字体…</div>';
      return;
    }
    var q = (($("#fontPickerSearch") || {}).value || "").trim().toLowerCase();
    var list = fontSortedList().filter(function (n) { return !q || n.toLowerCase().indexOf(q) >= 0; });
    if (!list.length) {
      box.innerHTML = '<div class="trash-empty">没有找到匹配的字体</div>';
      return;
    }
    box.innerHTML = list.map(function (nm) {
      var fav = fontFavorites.indexOf(nm) >= 0;
      return '<div class="trash-item" data-font-pick="' + esc(nm) + '">' +
        '<div class="trash-meta" style="cursor:pointer">' +
        '<b style="font-family:\'' + esc(nm) + '\', sans-serif">' + esc(nm) + '</b>' +
        (fav ? "<span>已收藏</span>" : "") +
        '</div>' +
        '<div class="trash-ops">' +
        '<button class="btn ghost" data-font-fav="' + esc(nm) + '" title="收藏 / 取消收藏">' + (fav ? "★" : "☆") + '</button>' +
        '</div></div>';
    }).join("");
  }

  function loadFontsIntoPicker(force) {
    if (!window.WSAPI || !window.WSAPI.available || !window.WSAPI.listFonts) {
      fontSystemList = [];
      renderFontPickerList();
      return;
    }
    window.WSAPI.listFonts(!!force).then(function (r) {
      fontSystemList = (r && Array.isArray(r.fonts)) ? r.fonts : [];
      renderFontPickerList();
    }).catch(function () {
      fontSystemList = [];
      renderFontPickerList();
    });
  }

  function openFontPicker(target) {
    fontPickerTarget = target === "read" ? "read" : "write";
    var m = $("#fontPickerModal");
    if (!m) return;
    if ($("#fontPickerTitle")) {
      $("#fontPickerTitle").textContent = fontPickerTarget === "read" ? "选择阅读字体" : "选择写作字体";
    }
    if ($("#fontPickerSearch")) $("#fontPickerSearch").value = "";
    m.hidden = false;
    renderFontPickerList();
    if (fontSystemList === null) loadFontsIntoPicker(false);
  }

  function closeFontPicker() {
    var m = $("#fontPickerModal");
    if (m) m.hidden = true;
  }

  if ($("#setWriteFontBtn")) $("#setWriteFontBtn").addEventListener("click", function () { openFontPicker("write"); });
  if ($("#setReadFontBtn")) $("#setReadFontBtn").addEventListener("click", function () { openFontPicker("read"); });
  if ($("#fontPickerClose")) $("#fontPickerClose").addEventListener("click", closeFontPicker);
  if ($("#fontPickerModal")) {
    $("#fontPickerModal").addEventListener("click", function (e) { if (e.target === this) closeFontPicker(); });
  }
  if ($("#fontPickerSearch")) $("#fontPickerSearch").addEventListener("input", renderFontPickerList);
  if ($("#fontPickerScan")) {
    $("#fontPickerScan").addEventListener("click", function () { loadFontsIntoPicker(true); });
  }
  if ($("#fontPickerDefault")) {
    $("#fontPickerDefault").addEventListener("click", function () {
      if (fontPickerTarget === "read") applyReadFont("default", false);
      else applyWriteFont("", false);
      closeFontPicker();
    });
  }
  if ($("#fontPickerList")) {
    $("#fontPickerList").addEventListener("click", function (e) {
      var favBtn = e.target.closest("[data-font-fav]");
      if (favBtn) {
        fontFavToggle(favBtn.dataset.fontFav);
        renderFontPickerList();
        return;
      }
      var item = e.target.closest("[data-font-pick]");
      if (!item) return;
      var nm = item.dataset.fontPick;
      if (fontPickerTarget === "read") applyReadFont("font:" + nm, false);
      else applyWriteFont(nm, false);
      closeFontPicker();
    });
  }

  function applyNotebookLines(on, silent) {
    notebookLines = on !== false;
    document.body.classList.toggle("notebook-lines", notebookLines);
    if ($("#setNotebookLines")) $("#setNotebookLines").checked = notebookLines;
    if ($("#readNotebookLines")) $("#readNotebookLines").checked = notebookLines;
    if (!silent && typeof scheduleSaveSettings === "function") scheduleSaveSettings();
  }
  if ($("#setNotebookLines")) {
    $("#setNotebookLines").addEventListener("change", function () { applyNotebookLines(this.checked, false); });
  }
  if ($("#readNotebookLines")) {
    $("#readNotebookLines").addEventListener("change", function () { applyNotebookLines(this.checked, false); });
  }

  /* 侧栏宽度（收起态仍用 --rail-c） */
  bindRange("#setRailWidth", "#setRailWidthVal", function (v) { return v + "px"; },
    function (v) { document.documentElement.style.setProperty("--rail-w", v + "px"); },
    "ws.railWidth", 184);

  /* 今日目标字数 */
  if ($("#setGoal")) {
    $("#setGoal").addEventListener("change", function () {
      var v = Math.max(100, Math.min(200000, Math.round(Number(this.value) || 12000)));
      this.value = v;
      dailyGoal = v;
      if (lastStats) paintStats(lastStats);
      else if ($("#todayGoalLabel")) $("#todayGoalLabel").textContent = "/ " + v.toLocaleString("zh-CN") + " 字";
      scheduleSaveSettings();
    });
  }
  window.addEventListener("beforeunload", saveDailyDrafts);

  /* ================================================================
     无边框窗口：四边拖拽缩放
     窗口是 frameless 的，没有系统边框可拉，这里在页面四边做热区。
     位移用屏幕坐标算（不受窗口自身移动影响），每帧只发一次原子调用，
     拖动期间给 body 加 .win-resizing 关掉过渡动画，避免卡片忽大忽小。
     ================================================================ */
  (function bindWindowResize() {
    function api() {
      return (window.pywebview && window.pywebview.api) || null;
    }
    function ready() {
      var a = api();
      return !!(a && a.window_set_rect && a.window_rect);
    }

    var EDGE = 6;
    var MIN_W = 900;
    var MIN_H = 600;
    var dragging = "";
    var start = null;
    var winRect = null;
    var pending = null;
    var raf = 0;

    function refreshRect() {
      var a = api();
      if (!a || !a.window_rect) return;
      a.window_rect().then(function (r) {
        if (r && r.ok) winRect = r;
      }).catch(wsCatch("app"));
    }
    refreshRect();
    window.addEventListener("pywebviewready", refreshRect);

    function edgeAt(x, y) {
      var w = window.innerWidth;
      var h = window.innerHeight;
      var dir = "";
      if (y <= EDGE) dir += "n";
      else if (y >= h - EDGE) dir += "s";
      if (x <= EDGE) dir += "w";
      else if (x >= w - EDGE) dir += "e";
      return dir;
    }

    function cursorFor(dir) {
      if (dir === "n" || dir === "s") return "ns-resize";
      if (dir === "e" || dir === "w") return "ew-resize";
      if (dir === "nw" || dir === "se") return "nwse-resize";
      if (dir === "ne" || dir === "sw") return "nesw-resize";
      return "";
    }

    function flush() {
      raf = 0;
      if (!pending) return;
      var p = pending;
      pending = null;
      var a = api();
      if (!a) return;
      a.window_set_rect(p.x, p.y, p.width, p.height).catch(wsCatch("app"));
      winRect = p;
    }

    document.addEventListener("mousemove", function (e) {
      if (!ready()) return;
      if (!dragging) {
        document.body.style.cursor = cursorFor(edgeAt(e.clientX, e.clientY));
        return;
      }
      if (!start) return;

      var dx = e.screenX - start.sx;
      var dy = e.screenY - start.sy;
      var r = start.rect;
      var x = r.x, y = r.y, w = r.width, h = r.height;

      if (dragging.indexOf("e") >= 0) w = r.width + dx;
      if (dragging.indexOf("s") >= 0) h = r.height + dy;
      if (dragging.indexOf("w") >= 0) { w = r.width - dx; x = r.x + dx; }
      if (dragging.indexOf("n") >= 0) { h = r.height - dy; y = r.y + dy; }

      if (w < MIN_W) {
        if (dragging.indexOf("w") >= 0) x = r.x + (r.width - MIN_W);
        w = MIN_W;
      }
      if (h < MIN_H) {
        if (dragging.indexOf("n") >= 0) y = r.y + (r.height - MIN_H);
        h = MIN_H;
      }

      pending = {
        x: Math.round(x), y: Math.round(y),
        width: Math.round(w), height: Math.round(h)
      };
      if (!raf) raf = requestAnimationFrame(flush);
    });

    document.addEventListener("mousedown", function (e) {
      if (!ready() || e.button !== 0) return;
      var dir = edgeAt(e.clientX, e.clientY);
      if (!dir) return;
      if (!winRect) { refreshRect(); return; }
      dragging = dir;
      start = {
        sx: e.screenX,
        sy: e.screenY,
        rect: { x: winRect.x, y: winRect.y, width: winRect.width, height: winRect.height }
      };
      document.body.classList.add("win-resizing");
      document.body.style.cursor = cursorFor(dir);
      e.preventDefault();
      e.stopPropagation();     /* 别让自绘标题栏的拖动逻辑抢走边缘 */
    }, true);

    document.addEventListener("mouseup", function () {
      if (!dragging) return;
      dragging = "";
      start = null;
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      flush();
      document.body.classList.remove("win-resizing");
      document.body.style.cursor = "";
      setTimeout(refreshRect, 120);
    }, true);

    document.addEventListener("mouseleave", function () {
      if (!dragging) document.body.style.cursor = "";
    });
  })();

  /* ---------- 启动遮罩：初始化完成信号后 350ms 淡出 ---------- */
  (function bootVeil() {
    var veil = document.getElementById("bootVeil");
    if (!veil) return;
    var started = Date.now();
    function leave() {
      if (veil.dataset.phase === "out") return;
      veil.dataset.phase = "out";
      if (window.ANIM && ANIM.reduced && ANIM.reduced()) { veil.hidden = true; return; }
      setTimeout(function () { veil.hidden = true; }, 380);
    }
    function reveal() {
      setTimeout(leave, Math.max(0, 220 - (Date.now() - started)));
    }
    if (document.readyState === "complete") reveal();
    else window.addEventListener("load", reveal, { once: true });
    setTimeout(leave, 2500);   /* 兜底：最多挡 2.5 秒 */
  })();

  /* ---------- 拖放导入：把 .txt / .md 拖进窗口 → 日常模式新标签打开 ---------- */
  (function initDropImport() {
    var hint = $("#dropHint");
    var depth = 0;
    function hasFiles(e) {
      if (!e.dataTransfer) return false;
      var types = e.dataTransfer.types || [];
      for (var i = 0; i < types.length; i++) if (types[i] === "Files") return true;
      if (e.dataTransfer.files && e.dataTransfer.files.length) return true;
      var items = e.dataTransfer.items || [];
      for (var j = 0; j < items.length; j++) if (items[j] && items[j].kind === "file") return true;
      return false;
    }
    function show(on) {
      if (!hint) return;
      hint.classList.toggle("show", !!on);
    }
    window.addEventListener("dragenter", function (e) {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth += 1;
      show(true);
    });
    window.addEventListener("dragover", function (e) {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    });
    window.addEventListener("dragleave", function (e) {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (!depth) show(false);
    });
    window.addEventListener("drop", function (e) {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      show(false);
      var files = e.dataTransfer && e.dataTransfer.files
        ? Array.prototype.slice.call(e.dataTransfer.files) : [];
      var accepted = 0;
      files.slice(0, 8).forEach(function (file) {
        var lname = String(file.name || "").toLowerCase();
        var okExt = (lname.length > 4 && lname.slice(-4) === ".txt")
          || (lname.length > 3 && lname.slice(-3) === ".md")
          || (lname.length > 9 && lname.slice(-9) === ".markdown");
        if (!okExt) return;
        accepted += 1;
        var reader = new FileReader();
        reader.onload = function () {
          var text = String(reader.result || "");
          if (typeof setMode === "function" && document.body.dataset.mode !== "daily") setMode("daily");
          if (typeof addTab === "function") addTab(file.name || "导入的文件.txt", text);
          flashStatus("已导入 " + (file.name || "文件") + " 为新标签", "ok");
        };
        reader.readAsText(file, "utf-8");
      });
      if (!accepted) flashStatus("只支持拖入 .txt / .md 文稿", "warn");
    });
  })();


  /* ================================================================
     右侧统一辅助区（S2 · A 布局）：资料 / 进度 / 历史 / 灵感 四页签
     旧浮层（速查抽屉 / 历史抽屉 / 灵感弹层 / 连载仪表）收进同一列，
     宽度可拖（240–380），页签与宽度记在 localStorage。
     ================================================================ */
  var ASSIST_TABS = ["ref", "prog", "hist", "idea"];
  var ASSIST_W_KEY = "ws.assistWidth";
  var assistCur = "";

  function assistPane() { return $("#assistPane"); }
  function assistClamp(w) { return Math.max(240, Math.min(380, w)); }
  function assistApplyWidth(w) {
    var pane = assistPane();
    var px = assistClamp(Math.round(Number(w) || 288));
    if (pane) pane.style.width = px + "px";
    return px;
  }
  function assistSyncButtons() {
    var open = !!assistCur;
    var map = [["#btnQuickRef", "ref"], ["#btnIdeas", "idea"], ["#btnHistory", "hist"], ["#btnSerialGauge", "prog"]];
    map.forEach(function (pair) {
      var b = $(pair[0]);
      if (b) b.classList.toggle("on", open && assistCur === pair[1]);
    });
    if ($("#btnSerialGauge")) $("#btnSerialGauge").title = (assistCur === "prog" ? "收起进度" : "展开进度") + " (Ctrl+])";
    $$("#assistPane .assist-tab").forEach(function (t) {
      var on = open && t.dataset.atab === assistCur;
      t.classList.toggle("on", on);
      t.setAttribute("aria-selected", on ? "true" : "false");
    });
  }
  function assistOpen(tab) {
    tab = ASSIST_TABS.indexOf(tab) >= 0 ? tab : "ref";
    var pane = assistPane();
    if (!pane) return;
    pane.hidden = false;
    assistCur = tab;
    $$("#assistPane .assist-pane").forEach(function (p) { p.classList.toggle("on", p.dataset.atab === tab); });
    assistSyncButtons();
    try { localStorage.setItem("ws.assistTab", tab); } catch (e) { /* 忽略 */ }
    var hooks = window.__assistOpenHook || {};
    if (typeof hooks[tab] === "function") {
      try { hooks[tab](); } catch (e2) { wsLog("app", e2); }
    }
  }
  function assistClose() {
    var pane = assistPane();
    assistCur = "";
    if (pane) pane.hidden = true;
    $$("#assistPane .assist-pane").forEach(function (p) { p.classList.remove("on"); });
    assistSyncButtons();
  }
  function assistIsOpen() { var pane = assistPane(); return !!(pane && !pane.hidden && assistCur); }
  function assistToggle(tab) {
    if (assistIsOpen() && assistCur === tab) assistClose(); else assistOpen(tab);
  }
  (function bindAssist() {
    try { assistApplyWidth(Number(localStorage.getItem(ASSIST_W_KEY)) || 288); } catch (e) { assistApplyWidth(288); }
    $$("#assistPane .assist-tab").forEach(function (t) {
      t.addEventListener("click", function () { assistToggle(t.dataset.atab); });
    });
    if ($("#assistClose")) $("#assistClose").addEventListener("click", assistClose);
    var grip = $("#assistGrip");
    if (grip) {
      grip.addEventListener("mousedown", function (e) {
        if (e.button !== 0) return;
        e.preventDefault();
        var startX = e.clientX;
        var startW = parseFloat(assistPane().style.width) || 288;
        var z = parseFloat(document.body.style.zoom) || 1;
        function onMove(ev) {
          assistPane().style.width = assistClamp(Math.round(startW + (startX - ev.clientX) / z)) + "px";
        }
        function onUp() {
          document.removeEventListener("mousemove", onMove);
          document.removeEventListener("mouseup", onUp);
          try { localStorage.setItem(ASSIST_W_KEY, String(Math.round(assistPane().offsetWidth))); } catch (e2) { /* 忽略 */ }
        }
        document.addEventListener("mousemove", onMove);
        document.addEventListener("mouseup", onUp);
      });
      grip.addEventListener("dblclick", function () {
        assistApplyWidth(288);
        try { localStorage.setItem(ASSIST_W_KEY, "288"); } catch (e2) { /* 忽略 */ }
      });
    }
  })();

})();
