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

  /* 界面缩放 */
  bindRange("#setUiZoom", "#setUiZoomVal", function (v) { return v + "%"; },
    function (v) {
      var z = v / 100;
      document.body.style.zoom = String(z);
      document.documentElement.style.setProperty("--ui-zoom", String(z));
      requestAnimationFrame(function () { if (typeof paginate === "function") paginate(); });
    }, "ws.uiZoom", 100);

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
  [["#libCardSize", "#thumbgrid", "ws.libCardSize"],
   ["#serialCardSize", "#serialGrid", "ws.serialCardSize"]].forEach(function (cfg) {
    var el = $(cfg[0]);
    var host = $(cfg[1]);
    if (!el || !host) return;
    var v = Number(lsGet(cfg[2], 150)) || 150;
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
    readFont = READ_FONTS[key] ? key : "default";
    document.documentElement.style.setProperty("--read-font", READ_FONTS[readFont]);
    if ($("#readFontSelect")) $("#readFontSelect").value = readFont;
    requestAnimationFrame(function () { paginate(); });
    if (!silent) scheduleSaveSettings();
  }
  if ($("#readFontSelect")) {
    $("#readFontSelect").addEventListener("change", function () {
      applyReadFont(this.value, false);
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

  /* 功能联动：全局搜索 / 跨模块跳转 / Ctrl+点击角色卡 */
  (function bindInterlinkUI() {
    function openGS() { var m = $("#globalSearchModal"); if (!m) return; m.hidden = false; setTimeout(function () { var i = $("#gsInput"); if (i) { i.focus(); i.select(); } }, 30); }
    function closeGS() { var m = $("#globalSearchModal"); if (m) m.hidden = true; }
    function hitLine(it) { return esc(it.before || "") + "<mark>" + esc(it.hit || "") + "</mark>" + esc(it.after || ""); }
    function renderGS(r) {
      var box = $("#gsResults"); if (!box) return;
      if (!r || !r.q) { box.innerHTML = '<div class="gs-empty">输入关键词开始搜索</div>'; return; }
      var store = { library: [], projects: [], daily: [], lore: [] };
      function blk(title, key, titleFn) {
        var arr = r[key] || []; if (!arr.length) return "";
        return '<div class="gs-group"><div class="gs-group-title">' + title + ' <span>' + arr.length + "</span></div>" +
          arr.map(function (it) { store[key].push(it); var i = store[key].length - 1; return '<button type="button" class="gs-hit" data-g="' + key + '" data-i="' + i + '"><b>' + titleFn(it) + "</b><span>" + hitLine(it) + "</span></button>"; }).join("") + "</div>";
      }
      var html = blk("书库", "library", function (it) { return esc(it.title) + " <em>" + esc(it.chapter || "") + "</em>"; }) +
        blk("连载", "projects", function (it) { return esc(it.projectTitle) + " <em>" + esc(it.chapter || "") + "</em>"; }) +
        blk("日常", "daily", function (it) { return esc(it.title) + " <em>" + esc(it.chapter || "") + "</em>"; }) +
        blk("设定", "lore", function (it) { return esc(it.label || "设定") + " · " + esc(it.title) + " <em>" + esc(it.workName || "") + "</em>"; });
      box.innerHTML = html || '<div class="gs-empty">没有找到匹配内容</div>';
      $$(".gs-hit", box).forEach(function (btn) {
        btn.addEventListener("click", function () {
          var it = store[btn.dataset.g][Number(btn.dataset.i)]; if (!it || !window.WSJump) return;
          closeGS();
          var J = window.WSJump;
          if (btn.dataset.g === "library") J.openLibraryBook(it.id, it.index);
          else if (btn.dataset.g === "projects") J.openSerialChapter(it.dir, it.chapterFile);
          else if (btn.dataset.g === "daily") J.openDaily(it.path);
          else J.openLore(it.workId, it.itemType === "character" ? "characters" : (it.itemType === "entry" ? "entries" : "outlines"), it.itemId);
        });
      });
    }
    var gsT = 0, gsSeq = 0;
    if ($("#btnGlobalSearch")) $("#btnGlobalSearch").addEventListener("click", openGS);
    if ($("#gsInput")) $("#gsInput").addEventListener("input", function () {
      var q = this.value.trim(); clearTimeout(gsT);
      if (!q) { renderGS({ q: "" }); return; }
      gsT = setTimeout(function () { var seq = ++gsSeq; if (window.WSAPI && window.WSAPI.globalSearch) window.WSAPI.globalSearch(q).then(function (r) { if (seq === gsSeq) renderGS(r); }).catch(wsCatch("app")); }, 240);
    });
    if ($("#gsClose")) $("#gsClose").addEventListener("click", closeGS);
    if ($("#globalSearchModal")) $("#globalSearchModal").addEventListener("click", function (e) { if (e.target === this) closeGS(); });
    document.addEventListener("keydown", function (e) { if (e.ctrlKey && e.shiftKey && (e.key || "").toLowerCase() === "f") { e.preventDefault(); openGS(); } }, true);

    window.WSJump = {
      openLibraryBook: function (id, chap) { setMode("read"); openBook(id, chap); },
      openSerialChapter: function (dir, target) {
        setMode("serial");
        function go() {
          var p = null; projects.forEach(function (x) { if (x.dir === dir) p = x; });
          if (!p) { flashStatus("找不到连载项目", "warn"); return; }
          if (typeof target === "string" && target) {
            window.WSAPI.project(dir).then(function (r) { var idx = ((r && r.files) || []).indexOf(target); openSerialBook(p.id, idx >= 0 ? idx : undefined); }).catch(wsCatch("app"));
          } else openSerialBook(p.id, typeof target === "number" ? target : undefined);
        }
        if (projects.some(function (x) { return x.dir === dir; })) go();
        else window.WSAPI.projects().then(function (r) { projects = (r.items || []).map(mapProject); go(); }).catch(wsCatch("app"));
      },
      openDaily: function (path) { setMode("daily"); if (typeof openDailyFile === "function") openDailyFile(path); },
      openLore: function (workId, tab, itemId) { setMode("lore"); if (window.WSLore && window.WSLore.openWork) window.WSLore.openWork(workId, tab || "characters", itemId || ""); }
    };

    var card = $("#loreHoverCard");
    function hideCard() { if (card) card.hidden = true; }
    document.addEventListener("click", function (e) {
      if (card && !card.hidden && !(e.target.closest && e.target.closest("#loreHoverCard"))) hideCard();
      if (!(e.ctrlKey || e.metaKey)) return;
      var content = e.target.closest && e.target.closest("#dailyEditor .cm-content, #serialEditorBody .cm-content");
      if (!content) return;
      var view = content.closest("#dailyEditor") ? cmDaily : cmSerial;
      if (!view || !view.posAtCoords) return;
      var pos = view.posAtCoords({ x: e.clientX, y: e.clientY }); if (pos == null) return;
      var hit = (window.WSLore && window.WSLore.matchCharacterAt) ? window.WSLore.matchCharacterAt(view.state.doc.toString(), pos) : null;
      if (!hit || !card) return;
      e.preventDefault(); e.stopPropagation();
      card.innerHTML = '<div class="lhc-head"><b>' + esc(hit.name) + "</b>" + (hit.role ? "<span>" + esc(hit.role) + "</span>" : "") + "</div>" +
        (hit.faction ? '<div class="lhc-sub">阵营：' + esc(hit.faction) + "</div>" : "") +
        (hit.traits ? '<div class="lhc-sub">' + esc(hit.traits) + "</div>" : "") +
        (hit.notes ? '<div class="lhc-note">' + esc(hit.notes) + "</div>" : "") +
        '<button type="button" class="btn ghost lhc-open" id="lhcOpen">打开角色卡</button>';
      var zoom = 1; try { zoom = parseFloat(document.body.style.zoom) || 1; } catch (err) { zoom = 1; }
      card.style.left = Math.min(window.innerWidth / zoom - 270, Math.max(8, e.clientX / zoom + 14)) + "px";
      card.style.top = Math.min(window.innerHeight / zoom - 190, Math.max(8, e.clientY / zoom + 14)) + "px";
      card.hidden = false;
      var b = $("#lhcOpen"); if (b) b.addEventListener("click", function () { hideCard(); window.WSJump.openLore(hit.workId, "characters", hit.id); });
    }, true);
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") hideCard(); }, true);
  })();

})();
