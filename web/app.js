/* ============================================================================
   app.js — 原型交互接线
   只做「壳层演示」：模式切换、侧栏折叠、文件组、浮条、主题、快捷键、状态栏。
   编辑器与真实数据在后续阶段接入（见 README 的路线图）。
   ============================================================================ */
(function () {
  "use strict";

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  }

  var shell = $("#shell");
  var views = {
    daily: $("#view-daily"),
    read: $("#view-read"),
    serial: $("#view-serial")
  };
  var current = "daily";
  var titles = {
    daily: "日常 · Re：无职转生 作者：乱崎 .txt",
    read: "阅读 · 书库",
    serial: "连载 · 第七章 启程"
  };

  /* ---------------------------------------------------------- 模式切换 */
  function setMode(name) {
    if (!views[name] || name === current) return;
    var from = views[current];
    current = name;
    document.body.dataset.mode = name;      /* 驱动「工作台」组在阅读模式下隐藏 */
    ANIM.switchView(from, views[name]);

    $$(".modeitem").forEach(function (b) {
      b.classList.toggle("on", b.dataset.mode === name);
    });
    $("#wintitle").textContent = titles[name];

    /* 切到阅读/连载后，让列表错落入场一次（等切换动画走完再播） */
    if (name !== "daily") {
      setTimeout(function () {
        ANIM.listIn(views[name], name === "read" ? ".chap" : ".citem");
      }, ANIM.DUR + 40);
    }
  }

  $$(".navitem[data-mode]").forEach(function (b) {
    b.addEventListener("click", function () { setMode(b.dataset.mode); });
  });
  $$(".navsub").forEach(function (b) {
    b.addEventListener("click", function () { setMode(b.dataset.open || "daily"); });
  });

  /* ---------------------------------------------------------- 侧栏折叠 */
  function toggleRail() {
    shell.classList.toggle("compact");
    var folded = shell.classList.contains("compact");
    $("#railfold").title = (folded ? "展开侧栏" : "收起侧栏") + " (Ctrl+B)";
  }
  $("#railfold").addEventListener("click", toggleRail);

  /* ---------------------------------------------------------- 文件组 */
  var filesOpen = true;
  $("#btnFiles").classList.add("on");
  $("#btnFiles").addEventListener("click", function () {
    filesOpen = !filesOpen;
    this.classList.toggle("on", filesOpen);
    ANIM.collapse($("#files"), filesOpen, filesOpen ? 180 : 120);
  });

  /* ---------------------------------------------------------- 主题 */
  $("#btnTheme").addEventListener("click", function () {
    document.body.classList.toggle("dark");
    var dark = document.body.classList.contains("dark");
    this.querySelector(".ico").textContent = dark ? "☾" : "☀";
  });

  /* ---------------------------------------------------------- 浮条 */
  var dock = $("#dock");
  $("#btnDock").addEventListener("click", function () {
    if (dock.hidden) ANIM.dockIn(dock);
    else ANIM.dockOut(dock);
  });
  $("#dockClose").addEventListener("click", function () { ANIM.dockOut(dock); });

  /* ---------------------------------------------------------- 章节点击演示 */
  $$("#readTree .chap").forEach(function (b) {
    b.addEventListener("click", function () {
      $$("#readTree .chap").forEach(function (x) { x.classList.remove("cur"); });
      b.classList.add("cur");
      $("#wintitle").textContent = "阅读 · " + b.textContent.replace(/^✓\s*/, "");
    });
  });
  $$("#serialList .citem").forEach(function (b) {
    b.addEventListener("click", function () {
      $$("#serialList .citem").forEach(function (x) { x.classList.remove("cur"); });
      b.classList.add("cur");
      $("#wintitle").textContent = "连载 · " + b.querySelector(".ct").textContent;
    });
  });

  /* ---------------------------------------------------------- 快捷键 */
  document.addEventListener("keydown", function (e) {
    var k = (e.key || "").toLowerCase();

    if (e.ctrlKey && !e.shiftKey && k === "b") {
      e.preventDefault(); toggleRail(); return;
    }
    /* Ctrl+Shift+M：关/开全部动效（和 Qt 版同一个调试开关） */
    if (e.ctrlKey && e.shiftKey && k === "m") {
      e.preventDefault();
      var off = !document.body.classList.contains("no-anim");
      ANIM.setReduce(off);
      return;
    }
    if (e.ctrlKey && ["1", "2", "3"].indexOf(e.key) >= 0) {
      e.preventDefault();
      setMode(["daily", "read", "serial"][Number(e.key) - 1]);
    }
  });

  /* ---------------------------------------------------------- 状态栏时钟 */
  function clock() {
    var d = new Date();
    $("#stRight").textContent =
      ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
  }
  clock();
  setInterval(clock, 30000);

  /* 鼠标点击后主动 blur：桌面应用不需要点击残留焦点环；键盘 Tab 仍保留焦点 */
  document.addEventListener("click", function (e) {
    if (e.detail > 0 && e.target && e.target.closest) {
      var b = e.target.closest("button");
      if (b) b.blur();
    }
  });

  /* ================================================================
     书库（阅读模式的第一屏）
     结构对齐 MangaNest：库头 + 网格卡片（3:4 封面）+ 列表视图切换。
     原型阶段用内存数据；接后端后换成 GET /api/library。
     ================================================================ */
  var books = [
    { id: 1, title: "无职转生", sub: "台版原文", ch: 42, words: "18.6 万", pct: 17, c1: "#2b3a67", c2: "#1b2233" },
    { id: 2, title: "Re：无职转生", sub: "同人", ch: 12, words: "2.9 万", pct: 29, c1: "#3a2f5e", c2: "#201a33" },
    { id: 3, title: "讨论要点总纲", sub: "设定集", ch: 8, words: "7.7 千", pct: 0, c1: "#274a3d", c2: "#16261f" },
    { id: 4, title: "1114 原稿", sub: "草稿", ch: 5, words: "1.8 千", pct: 100, c1: "#4a3a2a", c2: "#241d15" }
  ];
  var nextId = 5;
  var grid = $("#thumbgrid");

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  function cardHTML(b) {
    return '<button class="bookcard" data-id="' + b.id + '" aria-label="打开 ' + esc(b.title) + '">' +
      '<span class="cover" style="--c1:' + b.c1 + ';--c2:' + b.c2 + '">' +
        '<span class="cv-top">乱崎</span>' +
        '<span class="cv-title">' + esc(b.title) + '</span>' +
        '<span class="cv-meta">' + b.ch + ' 章 · ' + b.words + ' 字</span>' +
        '<i class="cv-progress" style="width:' + b.pct + '%"></i>' +
        '<span class="cvhover">继续阅读 →</span>' +
      '</span>' +
      '<span class="cardmeta"><b>' + esc(b.title) + '</b>' +
        '<span>' + esc(b.sub) + ' · ' + b.ch + ' 章 · 已读 ' + b.pct + '%</span></span>' +
    '</button>';
  }

  function renderLibrary(filter) {
    var kw = (filter || "").trim();
    var list = books.filter(function (b) {
      return !kw || b.title.indexOf(kw) >= 0 || b.sub.indexOf(kw) >= 0;
    });
    grid.innerHTML = list.length
      ? list.map(cardHTML).join("")
      : '<div class="libempty">没有匹配的书</div>';
    $("#libCount").textContent = list.length + " 本";
    $$(".bookcard", grid).forEach(function (el) {
      el.addEventListener("click", function () { openBook(Number(el.dataset.id)); });
    });
  }

  /* 块级淡出/淡入（书库 ↔ 阅读器）。动效关闭时直接切。 */
  function swapBlocks(from, to) {
    function show() {
      from.hidden = true;
      from.style.opacity = "";
      from.style.transition = "";
      to.hidden = false;
      if (ANIM.reduced()) return;
      to.style.opacity = "0";
      to.style.transform = "translateY(10px)";
      to.style.transition = "opacity 240ms cubic-bezier(.16,1,.3,1), transform 240ms cubic-bezier(.16,1,.3,1)";
      requestAnimationFrame(function () {
        to.style.opacity = "";
        to.style.transform = "";
        setTimeout(function () { to.style.transition = ""; }, 320);
      });
    }
    if (ANIM.reduced()) { show(); return; }
    from.style.transition = "opacity 120ms ease-out";
    from.style.opacity = "0";
    setTimeout(show, 130);
  }

  function openBook(id) {
    var b = null, i;
    for (i = 0; i < books.length; i++) if (books[i].id === id) b = books[i];
    if (!b) return;
    $("#rbName").textContent = b.title;
    $("#rbMeta").textContent = b.ch + " 章 · " + b.words + " 字";
    $("#bookTitle").textContent = b.title;
    $("#bookMeta").textContent = b.ch + " 章 · " + b.words + " 字";
    swapBlocks($("#library"), $("#readerView"));
    ANIM.listIn($("#readTree"), ".chap");
    $("#wintitle").textContent = "阅读 · " + b.title;
  }

  function backToLibrary() {
    swapBlocks($("#readerView"), $("#library"));
    $("#wintitle").textContent = titles.read;
  }

  $("#btnBack").addEventListener("click", backToLibrary);

  /* 阅读器里收起 / 展开章节栏（只影响阅读器内部，不动外层侧栏） */
  var readerCols = $("#readerView .cols");
  var sideOpen = true;
  $("#btnToggleSide").addEventListener("click", function () {
    sideOpen = !sideOpen;
    readerCols.classList.toggle("collapsed", !sideOpen);
    $("#readerView").classList.toggle("collapsed", !sideOpen);
    this.title = sideOpen ? "收起目录" : "展开目录";
    this.setAttribute("aria-label", this.title);
  });
  $("#libSearch").addEventListener("input", function () { renderLibrary(this.value); });

  /* 网格 / 列表视图切换 */
  $$(".vt").forEach(function (b) {
    b.addEventListener("click", function () {
      $$(".vt").forEach(function (x) { x.classList.toggle("on", x === b); });
      grid.classList.toggle("list", b.dataset.vt === "list");
    });
  });

  /* 导入 txt：原型里模拟"选文件 → 自动分章 → 入书架" */
  var modal = $("#importModal");
  $("#btnImport").addEventListener("click", function () { modal.hidden = false; });
  $("#importCancel").addEventListener("click", function () { modal.hidden = true; });
  modal.addEventListener("click", function (e) { if (e.target === modal) modal.hidden = true; });

  function addBook(title, chapters, words, c1, c2) {
    var bar = $("#chapterizing");
    $("#chapText").textContent = "正在识别章节…";
    bar.hidden = false;
    setTimeout(function () {
      $("#chapText").textContent = "识别到 " + chapters + " 章，已加入书库";
      setTimeout(function () {
        bar.hidden = true;
        books.unshift({
          id: nextId++, title: title, sub: "导入", ch: chapters,
          words: words, pct: 0, c1: c1 || "#2b3a67", c2: c2 || "#1b2233"
        });
        renderLibrary($("#libSearch").value);
        var first = $(".bookcard", grid);
        if (first && !ANIM.reduced()) first.classList.add("enter-up");
      }, 700);
    }, 900);
  }

  $$("#pickList .pick").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var d = btn.dataset;
      modal.hidden = true;
      addBook(d.title, Number(d.ch), d.words, d.c1, d.c2);
    });
  });

  renderLibrary("");

  /* 首屏：日常模式的标签与正文淡入一次（列表错落留给阅读/连载模式） */
  if (!ANIM.reduced()) {
    $$("#view-daily .tab, #view-daily .doc-p").forEach(function (el, i) {
      el.style.opacity = "0";
      el.style.transform = "translateY(8px)";
      setTimeout(function () {
        el.style.transition = "opacity 240ms cubic-bezier(.16,1,.3,1), transform 240ms cubic-bezier(.16,1,.3,1)";
        el.style.opacity = "";
        el.style.transform = "";
        setTimeout(function () { el.style.transition = ""; }, 300);
      }, 40 * i);
    });
  }
})();
