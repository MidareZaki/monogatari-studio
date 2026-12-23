  /* ---------- 查找 / 替换 ----------
     编辑器：CM6 的 search() 扩展负责高亮，这里自己算匹配位置并逐处跳转。
     阅读器：正文是渲染出来的 DOM，包 <mark class="find-hit"> 做高亮。
     阅读模式只读，替换行直接隐藏（以前改 DOM 不落盘，看着像改掉了其实没有）。 */
  var findbar = $("#findbar");
  var fbOpen = false;
  var findHits = [];          /* 编辑器：匹配起点（字符偏移） */
  var findIdx = -1;           /* 当前停在第几处（-1 = 还没跳） */
  var findMarks = [];         /* 阅读器：<mark> 元素 */
  var findQuery = "";         /* 上次计算时用的关键词 */
  var findTimer = 0;
  var findScope = "chapter";  /* chapter = 本章内，library = 全库 */
  var pendingFindJump = false;/* 全库结果点开后，正文加载完要跳到第一处 */
  var libFindSeq = 0;
  var libFindSel = -1;        /* 全库结果当前键盘选中项（-1 = 还没选） */

  function isReadMode() {
    return document.body.dataset.mode === "read";
  }

  function setFindScope(scope) {
    findScope = scope === "library" ? "library" : "chapter";
    var c = $("#fbScopeChapter");
    var l = $("#fbScopeLibrary");
    if (c) c.classList.toggle("on", findScope === "chapter");
    if (l) l.classList.toggle("on", findScope === "library");
    libFindSel = -1;
    var fi = $("#fbFind");
    if (fi) fi.placeholder = findScope === "library"
      ? "找点什么…（↑↓ 选择结果，Enter 打开）"
      : "找点什么…（Enter 下一处，Shift+Enter 上一处）";
    var box = $("#fbResults");
    if (findScope === "chapter") {
      if (box) { box.hidden = true; box.innerHTML = ""; }
      libFindSeq++;
      if (fbOpen) refreshFind();
    } else {
      /* 切到全库时先收起本章高亮，避免和结果列表混淆 */
      clearReadMarks();
      findHits = [];
      findMarks = [];
      findIdx = -1;
      paintFindCount();
      if (fbOpen) refreshLibraryFind();
    }
  }

  function openFind() {
    if (!isReadMode() && !currentCM()) return;
    if (isReadMode() && $("#readerView").hidden) {
      flashStatus("先挑一本书打开再找吧", "warn");
      return;
    }
    if (fbOpen) {
      $("#fbFind").focus();
      $("#fbFind").select();
      return;
    }
    fbOpen = true;
    findbar.hidden = false;
    findbar.classList.toggle("read-only", isReadMode());
    if (!isReadMode() && findScope === "library") {
      /* 日常模式的查找只有「本章」 */
      findScope = "chapter";
      $("#fbScopeChapter").classList.add("on");
      $("#fbScopeLibrary").classList.remove("on");
    }
    requestAnimationFrame(function () { findbar.classList.add("open"); });
    $("#fbFind").focus();
    $("#fbFind").select();
    if (findScope === "library") refreshLibraryFind();
    else refreshFind();
  }

  function closeFind() {
    if (!fbOpen) return;
    fbOpen = false;
    findbar.classList.remove("open");
    setTimeout(function () { if (!fbOpen) findbar.hidden = true; }, 200);
    clearFindState();
  }

  /* 清掉高亮与 CM6 的查询，避免关掉查找栏后正文还留着一片黄 */
  function clearFindState() {
    clearReadMarks();          /* 先把 <mark> 还原成纯文本节点 */
    findHits = [];
    findIdx = -1;
    findQuery = "";
    pendingFindJump = false;
    libFindSeq++;
    var box = $("#fbResults");
    if (box) {
      box.hidden = true;
      box.innerHTML = "";
    }
    var v = currentCM();
    if (v && window.CM6 && window.CM6.setSearchQuery) {
      v.dispatch({
        effects: window.CM6.setSearchQuery.of(
          new window.CM6.SearchQuery({ search: "" })
        )
      });
    }
  }

  /* ---------- 编辑器 ---------- */
  function cmFindAll(kw) {
    var v = currentCM();
    var out = [];
    if (!v || !kw) return out;
    var hay = v.state.doc.toString().toLowerCase();
    var needle = kw.toLowerCase();
    var step = Math.max(1, needle.length);
    var i = hay.indexOf(needle);
    while (i >= 0) {
      out.push(i);
      i = hay.indexOf(needle, i + step);
    }
    return out;
  }

  function setCmQuery(kw) {
    var v = currentCM();
    if (!v || !window.CM6 || !window.CM6.setSearchQuery) return;
    v.dispatch({
      effects: window.CM6.setSearchQuery.of(new window.CM6.SearchQuery({
        search: kw || "", caseSensitive: false, literal: true, wholeWord: false
      }))
    });
  }

  function cmJump(dir) {
    var v = currentCM();
    if (!v || !findHits.length) return;
    var cur = v.state.selection.main.from;
    var idx = -1, i;
    if (dir > 0) {
      for (i = 0; i < findHits.length; i++) {
        if (findHits[i] > cur) { idx = i; break; }
      }
      if (idx < 0) idx = 0;
    } else {
      for (i = findHits.length - 1; i >= 0; i--) {
        if (findHits[i] < cur) { idx = i; break; }
      }
      if (idx < 0) idx = findHits.length - 1;
    }
    findIdx = idx;
    var pos = findHits[idx];
    v.dispatch({
      selection: { anchor: pos, head: pos + findQuery.length },
      effects: window.CM6.EditorView.scrollIntoView(pos, { y: "center" })
    });
    v.focus();
    paintFindCount();
  }

  /* ---------- 阅读器 ---------- */
  function clearReadMarks() {
    if (!findMarks.length) return;
    findMarks.forEach(function (m) {
      var p = m.parentNode;
      if (!p) return;
      p.replaceChild(document.createTextNode(m.textContent), m);
      p.normalize();
    });
    findMarks = [];
  }

  function highlightRead(kw) {
    clearReadMarks();
    var root = $("#rtext");
    if (!root || !kw) return 0;
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    var nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    var lowKw = kw.toLowerCase();
    nodes.forEach(function (node) {
      var text = node.nodeValue || "";
      var low = text.toLowerCase();
      if (low.indexOf(lowKw) < 0) return;      /* 与编辑器查找一致：不区分大小写 */
      var frag = document.createDocumentFragment();
      var start = 0;
      var idx = low.indexOf(lowKw);
      while (idx >= 0) {
        if (idx > start) frag.appendChild(document.createTextNode(text.slice(start, idx)));
        var m = document.createElement("mark");
        m.className = "find-hit";
        m.textContent = text.slice(idx, idx + kw.length);
        frag.appendChild(m);
        findMarks.push(m);
        start = idx + kw.length;
        idx = low.indexOf(lowKw, start);
      }
      if (start < text.length) frag.appendChild(document.createTextNode(text.slice(start)));
      if (node.parentNode) node.parentNode.replaceChild(frag, node);
    });
    return findMarks.length;
  }

  function readJump(dir) {
    var n = findMarks.length;
    if (!n) return;
    if (findIdx < 0) findIdx = dir > 0 ? 0 : n - 1;
    else findIdx = (findIdx + dir + n) % n;
    findMarks.forEach(function (m, i) { m.classList.toggle("cur", i === findIdx); });
    var mark = findMarks[findIdx];
    if (document.body.classList.contains("read-paged")) {
      /* 翻页模式是横向分栏 + transform：把命中处换算成第几列再翻过去 */
      var box = $("#rtext").getBoundingClientRect();
      var mb = mark.getBoundingClientRect();
      var x = mb.left - box.left + pageIdx * pageStep;
      var p = Math.max(0, Math.min(readPages - 1, Math.floor(x / Math.max(1, pageStep))));
      pageIdx = p;
      $("#rtext").style.transform = "translateX(" + (-pageIdx * pageStep) + "px)";
    } else {
      mark.scrollIntoView({ block: "center" });
    }
    paintFindCount();
  }

  /* ---------- 共用 ---------- */
  function paintFindCount() {
    var n = isReadMode() ? findMarks.length : findHits.length;
    var el = $("#fbCount");
    if (!el) return;
    if (!n) { el.textContent = "0 处"; return; }
    if (findIdx >= 0 && findIdx < n) el.textContent = (findIdx + 1) + " / " + n + " 处";
    else el.textContent = n + " 处";
  }

  function refreshFind() {
    if (!fbOpen) return;
    var kw = $("#fbFind").value.trim();
    findQuery = kw;
    findIdx = -1;
    if (isReadMode()) {
      findHits = [];
      findMarks = [];
      if (kw) highlightRead(kw);
    } else {
      findMarks = [];
      findHits = cmFindAll(kw);
      setCmQuery(kw);
    }
    paintFindCount();
  }

  /* ---------- 全库搜索（阅读模式） ---------- */
  function refreshLibraryFind() {
    var box = $("#fbResults");
    if (!box || !fbOpen) return;
    if (!window.WSAPI || !window.WSAPI.available) {
      box.innerHTML = '<div class="libempty">未连接本地服务，不能全库搜索</div>';
      box.hidden = false;
      return;
    }
    var kw = $("#fbFind").value.trim();
    var seq = ++libFindSeq;
    if (!kw) {
      box.hidden = true;
      box.innerHTML = "";
      libFindSel = -1;
      return;
    }
    var cur = (currentBook && currentBook.path) ? currentBook.path : "";
    window.WSAPI.searchLibrary(kw, cur).then(function (r) {
      if (seq !== libFindSeq) return;
      paintLibraryFind(r, kw);
    }).catch(function (err) {
      wsLog("app", err);
      if (seq !== libFindSeq) return;
      box.innerHTML = '<div class="libempty">搜索失败</div>';
      box.hidden = false;
    });
  }

  function paintLibraryFind(r, kw) {
    var box = $("#fbResults");
    if (!box) return;
    libFindSel = -1;
    if (!r || !r.ok) {
      box.innerHTML = '<div class="libempty">搜索失败</div>';
      box.hidden = false;
      return;
    }
    if (!r.items || !r.items.length) {
      box.innerHTML = '<div class="libempty">没有找到「' + esc(kw) + '」</div>';
      box.hidden = false;
      return;
    }
    var curTotal = Number(r.curTotal || 0), otherTotal = Number(r.otherTotal || 0);
    var curShown = r.items.filter(function (it) { return it.cur; }).length;
    var otherShown = r.items.length - curShown;
    var parts = [];
    if (curTotal > 0) parts.push("当前书 " + curTotal + " 处" +
      (curShown < curTotal ? "（显示前 " + curShown + " 条）" : ""));
    if (otherTotal > 0) parts.push("其他书 " + otherTotal + " 处" +
      (otherShown < otherTotal ? "（显示前 " + otherShown + " 条）" : ""));
    if (!parts.length) parts.push("命中 " + r.total + " 处");
    var head = '<div class="lh-head">' + parts.join(" · ") +
      (r.books && r.scanned < r.books
        ? " · 已扫 " + r.scanned + "/" + r.books + " 本" : "") + "</div>";
    box.innerHTML = head + r.items.map(function (it, i) {
      return '<button class="libhit" data-i="' + i + '">' +
        '<span class="lh-top"><b>' + esc(it.title) + '</b>' +
        (it.cur ? '<em class="lh-cur">当前书</em>' : "") +
        '<span>' + esc(it.chapter) + '</span></span>' +
        '<span class="lh-ctx">' + esc(it.before) + '<mark>' + esc(it.hit) + '</mark>' +
        esc(it.after) + '</span></button>';
    }).join("");
    box.hidden = false;
    var cnt = $("#fbCount");
    if (cnt) cnt.textContent = r.total ? (r.total + " 处") : "0 处";
    $$(".libhit", box).forEach(function (el, i) {
      el.addEventListener("click", function () {
        libFindSel = i;
        var it = r.items[i];
        if (!it) return;
        $("#fbFind").value = kw;
        findQuery = kw;
        pendingFindJump = true;
        openBook(it.id, it.index);
      });
    });
  }

  /* 全库结果键盘选择：↑↓ 移动高亮，Enter 打开选中项（还没选就第一条） */
  function moveLibraryFind(dir) {
    var box = $("#fbResults");
    if (!box) return;
    var list = $$(".libhit", box);
    if (!list.length) return;
    if (libFindSel < 0) libFindSel = dir > 0 ? 0 : list.length - 1;
    else libFindSel = (libFindSel + dir + list.length) % list.length;
    list.forEach(function (el, i) { el.classList.toggle("sel", i === libFindSel); });
    if (list[libFindSel].scrollIntoView) list[libFindSel].scrollIntoView({ block: "nearest" });
  }

  function openLibraryFind() {
    var box = $("#fbResults");
    if (!box) return;
    var list = $$(".libhit", box);
    if (!list.length) return;
    if (libFindSel < 0) libFindSel = 0;
    list.forEach(function (el, i) { el.classList.toggle("sel", i === libFindSel); });
    list[libFindSel].click();
  }

  function stepFind(dir) {
    if (!fbOpen) return;
    if (findScope === "library") {
      /* 全库模式下 ↑↓ 在结果列表里移动选择（Enter 打开） */
      moveLibraryFind(dir);
      return;
    }
    var kw = $("#fbFind").value.trim();
    if (kw !== findQuery) refreshFind();
    if (!kw) return;
    if (isReadMode()) readJump(dir); else cmJump(dir);
  }

  /* 替换：只有编辑器可写；阅读模式拒绝（不再假装改成功） */
  function replaceInActive(kw, to, all) {
    if (isReadMode()) {
      flashStatus("阅读模式只能帮你找内容，不能直接替换", "warn");
      return;
    }
    var v = currentCM();
    if (!v) return;
    var text = v.state.doc.toString();
    var low = text.toLowerCase();
    var needle = kw.toLowerCase();
    var hits = [];
    var p = low.indexOf(needle);
    while (p >= 0) {
      hits.push(p);
      p = low.indexOf(needle, p + Math.max(1, needle.length));
    }
    if (!hits.length) {
      flashStatus("没找到能替换的地方", "warn");
      return;
    }
    var changes = [];
    if (all) {
      hits.forEach(function (pos) { changes.push({ from: pos, to: pos + kw.length, insert: to }); });
    } else {
      /* 单处替换：优先替换当前停着的那一处；没跳转过就换第一处 */
      var at = -1;
      if (findIdx >= 0 && findIdx < findHits.length) {
        var pos = findHits[findIdx];
        if (pos >= 0 && pos + kw.length <= text.length && low.slice(pos, pos + kw.length) === needle) at = pos;
      }
      if (at < 0) at = hits[0];
      changes.push({ from: at, to: at + kw.length, insert: to });
    }
    v.dispatch({ changes: changes });
    refreshFind();
  }

  $("#btnFind").addEventListener("click", function () { fbOpen ? closeFind() : openFind(); });
  var btnFindRead = $("#btnFindRead");
  if (btnFindRead) btnFindRead.addEventListener("click", function () { fbOpen ? closeFind() : openFind(); });
  $("#fbClose").addEventListener("click", closeFind);
  $("#fbFind").addEventListener("input", function () {
    if (findTimer) clearTimeout(findTimer);
    findTimer = setTimeout(function () {
      findTimer = 0;
      if (findScope === "library") refreshLibraryFind();
      else refreshFind();
    }, 160);
  });
  if ($("#fbScopeChapter")) {
    $("#fbScopeChapter").addEventListener("click", function () { setFindScope("chapter"); });
  }
  if ($("#fbScopeLibrary")) {
    $("#fbScopeLibrary").addEventListener("click", function () { setFindScope("library"); });
  }
  $("#fbFind").addEventListener("keydown", function (e) {
    if (findScope === "library") {
      if (e.key === "Enter") { e.preventDefault(); openLibraryFind(); return; }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        moveLibraryFind(e.key === "ArrowDown" ? 1 : -1);
      }
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      stepFind(e.shiftKey ? -1 : 1);
    }
  });
  $("#fbNext").addEventListener("click", function () { stepFind(1); });
  $("#fbPrev").addEventListener("click", function () { stepFind(-1); });
  $("#fbReplaceOne").addEventListener("click", function () {
    var kw = $("#fbFind").value.trim();
    if (!kw) return;
    replaceInActive(kw, $("#fbReplace").value || "", false);      /* 允许替换为空（删除） */
  });
  $("#fbReplaceAll").addEventListener("click", function () {
    var kw = $("#fbFind").value.trim();
    if (!kw) return;
    replaceInActive(kw, $("#fbReplace").value || "", true);
  });

