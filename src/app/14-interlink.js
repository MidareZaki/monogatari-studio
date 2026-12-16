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
