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
          if (!p) { flashStatus("没找到这个连载项目", "warn"); return; }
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

  /* ================================================================
     资料速查抽屉：写作页右侧可拖宽，搜设定里的角色 / 词条 / 大纲，
     点条目把名字插到当前编辑器的光标处。
     ================================================================ */
  (function bindQuickRef() {
    var qrDrawer = $("#quickRefDrawer");
    if (!qrDrawer) return;
    var QR_W_KEY = "ws.quickRefWidth";
    var qrAll = [];                       /* 当前设定作品拍平后的条目 */

    function qrClamp(w) { return Math.max(220, Math.min(520, w)); }

    function applyQuickRefWidth(w) {
      var px = qrClamp(Number(w) || 280);
      qrDrawer.style.width = px + "px";
      return px;
    }
    try { applyQuickRefWidth(Number(localStorage.getItem(QR_W_KEY)) || 280); } catch (err) { applyQuickRefWidth(280); }

    function qrFlatten(lore) {
      var out = [];
      var works = (lore && lore.works) || [];
      var w = null;
      for (var i = 0; i < works.length; i++) if (works[i].id === lore.active) w = works[i];
      if (!w && works.length) w = works[0];
      if (!w) return out;
      (w.characters || []).forEach(function (c) {
        out.push({ kind: "角色", title: c.name || "未命名",
          sub: [c.role, c.faction, c.traits].filter(Boolean).join(" · "), insert: c.name || "" });
      });
      (w.entries || []).forEach(function (e) {
        out.push({ kind: "词条", title: e.name || "未命名",
          sub: [e.category].concat(e.tags || []).filter(Boolean).join(" · "), insert: e.name || "" });
      });
      (w.outlines || []).forEach(function (o) {
        out.push({ kind: "大纲", title: o.title || "未命名",
          sub: [o.status, o.notes].filter(Boolean).join(" · ").slice(0, 60), insert: o.title || "" });
      });
      return out;
    }

    function qrRender() {
      var box = $("#qrList");
      if (!box) return;
      if (!qrAll.length) {
        box.innerHTML = '<div class="qr-empty">还没有设定。先到「设定」里写角色、词条或大纲。</div>';
        return;
      }
      var q = (($("#qrSearch") || {}).value || "").trim().toLowerCase();
      var hits = qrAll.filter(function (it) {
        return !q || (it.title + " " + it.sub + " " + it.kind).toLowerCase().indexOf(q) >= 0;
      });
      if (!hits.length) { box.innerHTML = '<div class="qr-empty">没有匹配的设定</div>'; return; }
      box.innerHTML = hits.slice(0, 80).map(function (it) {
        var idx = qrAll.indexOf(it);
        return '<button type="button" class="qr-item" data-qr-i="' + idx + '" title="点击插入到光标">' +
          '<span class="qr-kind">' + esc(it.kind) + "</span>" +
          "<b>" + esc(it.title) + "</b>" +
          (it.sub ? "<em>" + esc(it.sub) + "</em>" : "") +
          "</button>";
      }).join("");
    }

    function qrLoad() {
      if (!window.WSAPI || !window.WSAPI.available || !window.WSAPI.lore) { qrAll = []; qrRender(); return; }
      window.WSAPI.lore().then(function (r) {
        qrAll = qrFlatten((r && r.lore) || null);
        qrRender();
      }).catch(function () { qrAll = []; qrRender(); });
    }

    function qrOpen() {
      qrDrawer.classList.add("open");
      qrDrawer.setAttribute("aria-hidden", "false");
      if ($("#btnQuickRef")) $("#btnQuickRef").classList.add("on");
      qrRender();
      qrLoad();
      var inp = $("#qrSearch");
      if (inp) setTimeout(function () { try { inp.focus(); } catch (err) { /* 忽略 */ } }, 60);
    }
    function qrClose() {
      qrDrawer.classList.remove("open");
      qrDrawer.setAttribute("aria-hidden", "true");
      if ($("#btnQuickRef")) $("#btnQuickRef").classList.remove("on");
    }

    function qrInsert(text) {
      if (!text) return false;
      var v = (typeof currentCM === "function") ? currentCM() : null;
      if (!v) return false;
      var sel = v.state.selection.main;
      v.dispatch({
        changes: { from: sel.from, to: sel.to, insert: text },
        selection: { anchor: sel.from + text.length },
        effects: window.CM6.EditorView.scrollIntoView(sel.from + text.length, { y: "center" })
      });
      v.focus();
      return true;
    }
    window.__wsInsertText = qrInsert;   /* 灵感卡片等也复用它插入到光标 */

    if ($("#btnQuickRef")) {
      $("#btnQuickRef").addEventListener("click", function () {
        if (qrDrawer.classList.contains("open")) qrClose(); else qrOpen();
      });
    }
    if ($("#qrClose")) $("#qrClose").addEventListener("click", qrClose);
    if ($("#qrSearch")) $("#qrSearch").addEventListener("input", qrRender);
    if ($("#qrList")) {
      $("#qrList").addEventListener("click", function (e) {
        var item = e.target.closest("[data-qr-i]");
        if (!item) return;
        var it = qrAll[Number(item.dataset.qrI)];
        if (!it) return;
        if (qrInsert(it.insert)) flashStatus("已插入「" + it.insert + "」", "ok");
      });
    }
    /* 拖左边缘调宽度（按界面缩放折算），双击恢复默认；宽度记在 localStorage */
    var grip = $("#qrGrip");
    if (grip) {
      grip.addEventListener("mousedown", function (e) {
        if (e.button !== 0) return;
        e.preventDefault();
        var startX = e.clientX;
        var startW = parseFloat(qrDrawer.style.width) || 280;
        var z = parseFloat(document.body.style.zoom) || 1;
        function onMove(ev) {
          qrDrawer.style.width = qrClamp(startW + (startX - ev.clientX) / z) + "px";
        }
        function onUp() {
          document.removeEventListener("mousemove", onMove);
          document.removeEventListener("mouseup", onUp);
          try { localStorage.setItem(QR_W_KEY, String(Math.round(qrDrawer.offsetWidth))); } catch (err2) { /* 忽略 */ }
        }
        document.addEventListener("mousemove", onMove);
        document.addEventListener("mouseup", onUp);
      });
      grip.addEventListener("dblclick", function () {
        applyQuickRefWidth(280);
        try { localStorage.setItem(QR_W_KEY, "280"); } catch (err3) { /* 忽略 */ }
      });
    }
    document.addEventListener("keydown", function (e) {
      if (e && e.key === "Escape" && qrDrawer.classList.contains("open")) qrClose();
    });
  })();

  /* ================================================================
     灵感卡片：随手记句子 / 画面 / 桥段，挂在当前设定作品（WSLore.ideas），
     可置顶、搜索、删除，点「插入」把内容放进正文光标处。
     ================================================================ */
  (function bindIdeas() {
    var ideasModal = $("#ideasModal");
    if (!ideasModal) return;

    function ideasApi() {
      return (window.WSLore && window.WSLore.ideas) ? window.WSLore.ideas : null;
    }

    function renderIdeas() {
      var box = $("#ideaList");
      if (!box) return;
      var A = ideasApi();
      if (!A) { box.innerHTML = '<div class="trash-empty">设定数据还没准备好</div>'; return; }
      if ($("#ideaWorkName")) $("#ideaWorkName").textContent = "· " + (A.workName ? (A.workName() || "未命名作品") : "");
      var q = (($("#ideaSearch") || {}).value || "").trim().toLowerCase();
      var list = A.list().slice();
      list.sort(function (a, b) {
        if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1;
        return String(b.created || "").localeCompare(String(a.created || ""));
      });
      if (q) list = list.filter(function (it) { return (it.text || "").toLowerCase().indexOf(q) >= 0; });
      if (!list.length) {
        box.innerHTML = '<div class="trash-empty">' + (q ? "没找到符合的灵感，换个词试试" : "还没记过灵感，抓到什么先写下来吧") + "</div>";
        return;
      }
      box.innerHTML = list.map(function (it) {
        return '<div class="trash-item" data-idea-id="' + esc(it.id) + '">' +
          '<div class="trash-meta"><div class="idea-text">' + esc(it.text || "") + "</div>" +
          "<span>" + esc(it.created || "") + (it.pinned ? " · 已置顶" : "") + "</span></div>" +
          '<div class="trash-ops">' +
          '<button class="btn ghost" data-idea-insert="1">插入</button>' +
          '<button class="btn ghost' + (it.pinned ? " idea-pin-on" : "") + '" data-idea-pin="1">' +
          (it.pinned ? "取消置顶" : "置顶") + "</button>" +
          '<button class="btn ghost danger" data-idea-del="1">删除</button>' +
          "</div></div>";
      }).join("");
    }

    function addIdea() {
      var A = ideasApi();
      var inp = $("#ideaInput");
      if (!A || !inp) return;
      var t = String(inp.value || "").trim();
      if (!t) { flashStatus("先写点什么再加吧", "warn"); return; }
      A.add(t);
      inp.value = "";
      renderIdeas();
      flashStatus("已记下一条灵感", "ok");
    }

    if ($("#btnIdeas")) {
      $("#btnIdeas").addEventListener("click", function () {
        ideasModal.hidden = false;
        if ($("#ideaSearch")) $("#ideaSearch").value = "";
        renderIdeas();
        var inp = $("#ideaInput");
        if (inp) setTimeout(function () { try { inp.focus(); } catch (e) { /* 忽略 */ } }, 60);
      });
    }
    if ($("#ideasClose")) $("#ideasClose").addEventListener("click", function () { ideasModal.hidden = true; });
    ideasModal.addEventListener("click", function (e) { if (e.target === ideasModal) ideasModal.hidden = true; });
    if ($("#ideaAdd")) $("#ideaAdd").addEventListener("click", addIdea);
    if ($("#ideaInput")) {
      $("#ideaInput").addEventListener("keydown", function (e) {
        if (e.key === "Enter") { e.preventDefault(); addIdea(); }
      });
    }
    if ($("#ideaSearch")) $("#ideaSearch").addEventListener("input", renderIdeas);
    if ($("#ideaList")) {
      $("#ideaList").addEventListener("click", function (e) {
        var item = e.target.closest("[data-idea-id]");
        if (!item) return;
        var id = item.dataset.ideaId;
        var A = ideasApi();
        if (!A) return;
        var it = A.list().filter(function (x) { return x.id === id; })[0];
        if (!it) return;
        if (e.target.closest("[data-idea-pin]")) { A.togglePin(id); renderIdeas(); return; }
        if (e.target.closest("[data-idea-del]")) {
          A.remove(id);
          renderIdeas();
          flashStatus("已删除这条灵感", "ok");
          return;
        }
        if (e.target.closest("[data-idea-insert]")) {
          var mode = document.body.dataset.mode || "";
          var writing = mode === "daily" || mode === "serial";
          if (!writing && typeof setMode === "function") setMode("daily");
          setTimeout(function () {
            if (window.__wsInsertText && window.__wsInsertText(it.text)) {
              ideasModal.hidden = true;
              flashStatus("灵感已经插进正文啦", "ok");
            }
          }, writing ? 0 : 140);
        }
      });
    }
  })();
