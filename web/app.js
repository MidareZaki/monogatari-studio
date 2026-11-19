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
    serial: "连载 · 项目库"
  };

  /* ---------------------------------------------------------- 模式切换 */
  function setMode(name) {
    if (!views[name] || name === current) return;
    var from = views[current];
    current = name;
    document.body.dataset.mode = name;      /* 驱动「工作台」组在阅读模式下隐藏 */
    if (typeof closePanel === "function") closePanel();   /* 切页时收起音乐面板，播放不中断 */
    if (typeof closeFind === "function") closeFind();     /* 查找栏不跨模式残留 */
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
    b.addEventListener("click", function () {
      var name = b.textContent.replace("参考", "").trim();
      var mode = b.dataset.open || "daily";
      if (mode === "read") {
        /* 参考书：切到阅读模式并直接打开《无职转生~到了异世界就拿出真本事~》 */
        setMode("read");
        var tries = 0;
        var openRef = function () {
          var hit = null;
          books.forEach(function (x) {
            if (!hit && (x.title || "").indexOf("到了异世界就拿出真本事") >= 0) hit = x;
          });
          if (hit) {
            openBook(hit.id);
            flashStatus("已打开参考书：" + hit.title, "ok");
            return;
          }
          /* 书库可能还在异步加载，稍等重试一次 */
          if (!books.length && tries < 3) {
            tries++;
            loadLibrary();
            setTimeout(openRef, 600);
            return;
          }
          flashStatus("书库里没有《无职转生~到了异世界就拿出真本事~》，先导入", "warn");
        };
        openRef();
      } else {
        setMode("daily");
        addTab(name);
        flashStatus("已打开 " + name, "ok");
      }
    });
  });

  /* ---------------------------------------------------------- 侧栏折叠 */
  var railAnimTimer = 0;
  function toggleRail() {
    shell.classList.toggle("compact");
    var folded = shell.classList.contains("compact");
    /* 音乐面板是 shell 外的固定定位元素，用 body 类同步侧栏状态 */
    document.body.classList.toggle("rail-compact", folded);
    $("#railfold").title = (folded ? "展开侧栏" : "收起侧栏") + " (Ctrl+B)";

    /* 动画期间关掉毛玻璃、暂停正文分栏（见 02-shell.css 的 .rail-anim），
       结束后移除并重新分栏，避免宽度过渡逐帧重排导致的卡顿 */
    document.body.classList.add("rail-anim");
    clearTimeout(railAnimTimer);
    railAnimTimer = setTimeout(function () {
      document.body.classList.remove("rail-anim");
      if (typeof paginate === "function") paginate();
    }, 240);
  }
  $("#railfold").addEventListener("click", toggleRail);

  /* ---------------------------------------------------------- 参考书入口 */
  /* 侧栏只保留一条参考书，文件组折叠按钮已移除 */

  /* ---------------------------------------------------------- 批量：书库多选 */
  var dock = $("#dock");
  var batchMode = false;
  var batchSel = new Set();

  function batchUpdate() {
    $("#dockText").textContent = "已选 " + batchSel.size + " 本";
    var rm = $("#dockRemove");
    if (rm) rm.disabled = batchSel.size === 0;
    $$("#thumbgrid .bookcard").forEach(function (el) {
      el.classList.toggle("sel", batchSel.has(String(el.dataset.id)));
    });
  }

  function startBatch() {
    if (current !== "read") setMode("read");
    batchMode = true;
    batchSel.clear();
    document.body.classList.add("batch-mode");
    ANIM.dockIn(dock);
    batchUpdate();
    flashStatus("批量模式：点书卡多选，再点侧栏「批量」退出", "warn");
  }

  function stopBatch() {
    batchMode = false;
    batchSel.clear();
    document.body.classList.remove("batch-mode");
    ANIM.dockOut(dock);
    $$("#thumbgrid .bookcard").forEach(function (el) { el.classList.remove("sel"); });
  }

  function toggleBatch() {
    if (batchMode) stopBatch(); else startBatch();
  }

  if ($("#btnDock")) $("#btnDock").addEventListener("click", toggleBatch);
  if ($("#btnBatchLib")) $("#btnBatchLib").addEventListener("click", toggleBatch);
  $("#dockClose").addEventListener("click", stopBatch);

  $("#dockAll").addEventListener("click", function () {
    var list = $$("#thumbgrid .bookcard");
    if (!list.length) return;
    var all = list.every(function (el) { return batchSel.has(String(el.dataset.id)); });
    batchSel.clear();
    if (!all) {
      list.forEach(function (el) { batchSel.add(String(el.dataset.id)); });
    }
    batchUpdate();
  });

  $("#dockRemove").addEventListener("click", function () {
    if (!batchSel.size) return;
    var ids = Array.from(batchSel);
    askConfirm("移出书库？", "把选中的 " + ids.length + " 本书从书库列表里去掉，磁盘上的 txt 不会被删除，随时可以重新导入。")
      .then(function (yes) {
        if (!yes) return null;
        var jobs = [];
        ids.forEach(function (id) {
          var hit = null;
          books.forEach(function (x) { if (String(x.id) === String(id)) hit = x; });
          if (hit) {
            jobs.push(window.WSAPI.libraryRemove(hit.id, hit.path).catch(function () { return null; }));
          }
        });
        return Promise.all(jobs);
      })
      .then(function (res) {
        if (!res) return;
        flashStatus("已移出 " + ids.length + " 本", "ok");
        stopBatch();
        loadLibrary();
      })
      .catch(function (e) {
        flashStatus("移出失败：" + e.message, "err");
      });
  });

  /* ---------------------------------------------------------- 阅读器：章节 / 抽屉 / 底色
     版式照主流网文阅读器：单章一页 + 底部翻章 + 覆盖式目录抽屉 + 三档底色。 */
  var chapEls = $$("#readTree .chap");
  var chapters = chapEls.map(function (el) { return el.textContent.trim(); });
  var chapIdx = Math.max(0, chapters.indexOf("第七章 启程"));
  var currentBook = null;

  function renderChapter() {
    var name = chapters[chapIdx] || "";
    var total = (currentBook && currentBook.ch) || chapters.length;
    $("#rtitle").textContent = name;
    $("#rbMeta").textContent = name + " · " + total + " 章";
    $("#chapPos").textContent = (chapIdx + 1) + " / " + total;
    $("#readProgress").style.width =
      (((chapIdx + 1) / Math.max(1, chapters.length)) * 100).toFixed(1) + "%";
    chapEls.forEach(function (el, i) { el.classList.toggle("cur", i === chapIdx); });
    $("#readerBody").scrollTop = 0;
    $("#wintitle").textContent = "阅读 · " + $("#rbName").textContent + " · " + name;
    renderBookmarks();

    /* 真实书：拉这一章的正文，并保存阅读进度 */
    if (currentBook && currentBook.real && window.WSAPI && window.WSAPI.available) {
      var want = chapIdx;
      window.WSAPI.book(currentBook.path, want).then(function (r) {
        if (!r || !r.ok || want !== chapIdx) return;
        paintText(r.text);
        $("#rbMeta").textContent = name + " · " + r.chars.toLocaleString("zh-CN") + " 字";
      }).catch(function () {});
      if (currentBook.progress) currentBook.progress.chap = chapIdx;
      saveProgress();
    }
  }

  /* ---------- 书签：当前章切换，目录抽屉里列出 ---------- */
  var bookmarks = new Set();

  function renderBookmarks() {
    var box = $("#bmList");
    if (!box) return;
    var list = [];
    bookmarks.forEach(function (i) { list.push(i); });
    list.sort(function (a, b) { return a - b; });
    box.innerHTML = list.map(function (i) {
      return '<button class="bm-item" data-i="' + i + '">' + (chapters[i] || "") + "</button>";
    }).join("");
    $("#bmBlock").hidden = list.length === 0;
    $("#btnBookmark").classList.toggle("on", bookmarks.has(chapIdx));
    $$("#bmList .bm-item").forEach(function (b) {
      b.addEventListener("click", function () {
        chapIdx = Number(b.dataset.i);
        renderChapter();
        closeDrawer();
      });
    });
  }

  $("#btnBookmark").addEventListener("click", function () {
    var on = bookmarks.has(chapIdx);
    if (on) bookmarks.delete(chapIdx); else bookmarks.add(chapIdx);
    renderBookmarks();
    saveProgress();
    flashStatus(on ? "已移除书签" : "已加书签", "ok");
  });

  var drawer = $("#readerDrawer");
  var mask = $("#drawerMask");
  var drawerOpen = false;

  function openDrawer() {
    if (drawerOpen) return;
    drawerOpen = true;
    drawer.hidden = false;
    mask.hidden = false;
    requestAnimationFrame(function () {
      drawer.classList.add("open");
      mask.classList.add("show");
    });
  }

  function closeDrawer() {
    if (!drawerOpen) return;
    drawerOpen = false;
    drawer.classList.remove("open");
    mask.classList.remove("show");
    setTimeout(function () {
      if (!drawerOpen) { drawer.hidden = true; mask.hidden = true; }
    }, 300);
  }

  $("#btnToggleSide").addEventListener("click", function () {
    if (drawerOpen) closeDrawer(); else openDrawer();
  });
  $("#drawerClose").addEventListener("click", closeDrawer);
  mask.addEventListener("click", closeDrawer);

  chapEls.forEach(function (el, i) {
    el.addEventListener("click", function () {
      chapIdx = i;
      renderChapter();
      closeDrawer();
    });
  });

  $("#btnPrev").addEventListener("click", function () {
    if (chapIdx > 0) { chapIdx--; renderChapter(); }
  });
  $("#btnNext").addEventListener("click", function () {
    if (chapIdx < chapters.length - 1) { chapIdx++; renderChapter(); }
  });

  /* 阅读底色：纸 / 米黄 / 夜间 */
  $$(".tbtn").forEach(function (b) {
    b.addEventListener("click", function () {
      $$(".tbtn").forEach(function (x) { x.classList.toggle("on", x === b); });
      $("#readerView").dataset.bg = b.dataset.bg;
    });
  });

  /* ← / → 翻屏（翻页模式）或翻章（滚动模式），Esc 关抽屉 */
  document.addEventListener("keydown", function (e) {
    if ($("#readerView").hidden) return;
    if (e.key === "Escape") { closeDrawer(); return; }
    var paged = document.body.classList.contains("read-paged");
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      goPage(-1);
    }
    if (e.key === "ArrowRight") {
      e.preventDefault();
      goPage(1);
    }
  });

  /* ---------- 阅读方式：上下滚动 / 左右翻页 + 纯净全屏 ---------- */
  var readPaged = false;

  /* ---------- 翻页：CSS 原生分栏排版，一屏一列，翻页只做位移 ---------- */
  var readPages = 1;
  var pageIdx = 0;
  var pageDir = 0;
  var pageStep = 0;

  function paginate(retry) {
    var body = $("#readerBody");
    var text = $("#rtext");
    if (!body || !text) return;

    if (!document.body.classList.contains("read-paged")) {
      text.style.cssText = "";
      if (text.dataset.src) {
        text.innerHTML = text.dataset.src;
        delete text.dataset.src;
      }
      readPages = 1;
      return;
    }

    var W = body.clientWidth;
    var H = body.clientHeight;
    if (W < 240 || H < 240) {
      var n = retry || 0;
      if (n < 8) setTimeout(function () { paginate(n + 1); }, 120);
      return;
    }

    var colW = Math.max(420, Math.min(880, W - 120));
    var gap = Math.max(48, W - colW);
    var side = Math.max(16, Math.round((W - colW) / 2));
    /* 翻页模式下底部还有翻章条：分栏高度要把它让出来，否则最后一行被压住 */
    var nav = document.querySelector(".chapnav");
    var navH = nav ? nav.offsetHeight : 0;

    text.style.height = Math.max(240, H - 24 - navH) + "px";
    text.style.columnWidth = colW + "px";
    text.style.columnGap = gap + "px";
    text.style.columnFill = "auto";
    text.style.width = colW + "px";
    text.style.maxWidth = "none";
    text.style.marginLeft = side + "px";
    text.style.marginTop = "0";
    text.style.marginRight = "0";
    text.style.padding = "24px 0";

    pageStep = colW + gap;
    readPages = Math.max(1, Math.ceil((text.scrollWidth + 1) / pageStep));
    pageIdx = pageDir === 1 ? readPages - 1 : 0;
    pageDir = 0;
    text.style.transform = "translateX(" + (-pageIdx * pageStep) + "px)";
  }

  function goPage(delta) {
    if (!document.body.classList.contains("read-paged")) {
      if (delta > 0) $("#btnNext").click();
      else $("#btnPrev").click();
      return;
    }
    var next = pageIdx + delta;
    if (next < 0) { pageDir = 1; $("#btnPrev").click(); return; }
    if (next >= readPages) { pageDir = 0; $("#btnNext").click(); return; }
    pageIdx = next;
    $("#rtext").style.transform = "translateX(" + (-pageIdx * pageStep) + "px)";
  }

  function setReadPaged(v) {
    readPaged = !!v;
    document.body.classList.toggle("read-paged", readPaged);
    var b = $("#btnReadMode");
    if (b) {
      b.textContent = readPaged ? "翻页" : "滚动";
      b.title = readPaged ? "当前左右翻页（← → 翻屏，到章末自动翻章）"
                          : "当前上下滚动，点击切成左右翻页";
    }
    requestAnimationFrame(function () { paginate(); });
  }

  window.addEventListener("resize", function () {
    requestAnimationFrame(function () { paginate(); });
  });

  if ($("#btnReadMode")) {
    $("#btnReadMode").addEventListener("click", function () { setReadPaged(!readPaged); });
  }
  if ($("#btnPure")) {
    $("#btnPure").addEventListener("click", function () { setPureRead(true); });
  }
  if ($("#pureExit")) {
    $("#pureExit").addEventListener("click", function () { setPureRead(false); });
  }
  $$("#serialList .citem").forEach(function (b) {
    b.addEventListener("click", function () {
      $$("#serialList .citem").forEach(function (x) { x.classList.remove("cur"); });
      b.classList.add("cur");
      $("#wintitle").textContent = "连载 · " + b.querySelector(".ct").textContent;
    });
  });

  /* ---------------------------------------------------------- 快捷键 */
  /* 全局 Esc：先关查找栏，再关弹层与抽屉 */
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    var handled = false;
    ["#helpModal", "#textPrompt", "#projectDialog", "#importModal"].forEach(function (sel) {
      var el = $(sel);
      if (el && !el.hidden) { el.hidden = true; handled = true; }
    });
    if (findbar && !findbar.hidden) {
      closeFind();
      handled = true;
    }
    ["#settingsDrawer", "#historyDrawer"].forEach(function (sel) {
      var el = $(sel);
      if (el && !el.hidden) { closeSideDrawer(); handled = true; }
    });
    if (document.body.classList.contains("pure-read")) {
      setPureRead(false);
      handled = true;
    }
    if (handled) e.preventDefault();
  });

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

  function fmtWords(n) {
    if (!n) return "0";
    return n >= 10000 ? (n / 10000).toFixed(1) + " 万" : String(n);
  }

  var COVERS = [
    ["#2b3a67", "#1b2233"], ["#3a2f5e", "#201a33"],
    ["#274a3d", "#16261f"], ["#4a3a2a", "#241d15"]
  ];

  function coverFor(key) {
    var h = 0, i;
    key = String(key || "");
    for (i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) % 997;
    return COVERS[h % COVERS.length];
  }

  /* 后端书 → 卡片数据结构（保留演示字段，缺省由演示值兜底） */
  function mapBook(b) {
    var chap = (b.progress && b.progress.chap) || 0;
    var pct = b.chapters ? Math.round((chap / b.chapters) * 100) : 0;
    var c = coverFor(b.path || b.title);
    return {
      id: b.id, path: b.path, title: b.title,
      sub: b.exists ? "本地 txt" : "文件已丢失",
      ch: b.chapters, words: fmtWords(b.chars), pct: pct,
      chars: Number(b.chars) || 0,
      mtime: Number(b.mtime) || 0,
      favorite: !!b.favorite,
      tags: Array.isArray(b.tags) ? b.tags.slice() : [],
      note: b.note || "",
      c1: c[0], c2: c[1], real: true,
      /* 自定义封面：带上封面文件名做版本号，换图后立刻生效 */
      cover: b.cover
        ? "/api/cover?id=" + encodeURIComponent(b.id) + "&v=" + encodeURIComponent(b.cover)
        : "",
      progress: b.progress || { chap: 0 },
      bookmarks: b.bookmarks || []
    };
  }

  function loadLibrary() {
    if (!window.WSAPI || !window.WSAPI.available) return;
    window.WSAPI.library().then(function (r) {
      if (!r || !r.ok) return;
      books = (r.books || []).map(mapBook);
      renderLibrary($("#libSearch").value);
      if (!books.length && grid) {
        grid.innerHTML = '<div class="libempty">书库是空的，点右上角「＋ 导入 txt」</div>';
        $("#libCount").textContent = "0 本";
      }
    }).catch(function () {});
  }

  /* 把一章正文画进阅读器（只换段落，标题复用） */
  function paintText(text) {
    var box = $("#rtext");
    var title = $("#rtitle");
    if (!box || !title) return;
    box.innerHTML = "";
    box.appendChild(title);
    (text || "").split(/\n/).forEach(function (line) {
      var t = line.trim();
      if (!t) return;
      var p = document.createElement("p");
      p.textContent = t;
      box.appendChild(p);
    });
    delete box.dataset.src;
    requestAnimationFrame(function () { paginate(); });
  }

  /* 用真实章节标题重建目录树 */
  var chapterVols = [];

  function renderTree() {
    var tree = $("#readTree");
    if (!tree) return;
    var html = "";
    var lastVol = null;
    chapters.forEach(function (t, i) {
      var v = chapterVols[i] || "";
      if (v && v !== lastVol) {
        html += '<div class="vol">' + (v ? esc(v) : "未分卷") + "</div>";
        lastVol = v;
      }
      html += '<div class="chap' + (i === chapIdx ? " cur" : "") + '" data-i="' + i + '">' +
        esc(t) + "</div>";
    });
    tree.innerHTML = html;
    chapEls = $$("#readTree .chap");
    chapEls.forEach(function (el) {
      el.addEventListener("click", function () {
        chapIdx = Number(el.dataset.i);
        renderChapter();
        closeDrawer();
      });
    });
  }

  function saveProgress() {
    if (!currentBook || !currentBook.real || !window.WSAPI || !window.WSAPI.available) return;
    var marks = [];
    bookmarks.forEach(function (i) { marks.push(i); });
    window.WSAPI.progress(currentBook.path, chapIdx, 0, marks).catch(function () {});
  }

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  function cardHTML(b) {
    var tags = (b.tags || []).slice();
    var tagHTML = tags.length
      ? '<span class="cover-tags">' +
          tags.slice(0, 3).map(function (t) {
            return '<i class="tag-chip">' + esc(t) + "</i>";
          }).join("") +
          (tags.length > 3 ? '<i class="tag-chip">+' + (tags.length - 3) + "</i>" : "") +
        "</span>"
      : "";
    var inner = b.cover
      ? '<img class="cover-img" src="' + esc(b.cover) + '" alt="">' +
        '<i class="cv-progress" style="width:' + b.pct + '%"></i>' +
        '<span class="cvhover">继续阅读 →</span>'
      : '<span class="cv-title">' + esc(b.title) + '</span>' +
        '<span class="cv-meta">' + b.ch + ' 章 · ' + b.words + ' 字</span>' +
        '<i class="cv-progress" style="width:' + b.pct + '%"></i>' +
        '<span class="cvhover">继续阅读 →</span>';
    return '<button class="bookcard" data-id="' + b.id + '" aria-label="打开 ' + esc(b.title) + '">' +
      '<span class="cover' + (b.cover ? " has-img" : "") + '" style="--c1:' + b.c1 + ';--c2:' + b.c2 + '">' +
        tagHTML +
        inner +
      '</span>' +
      '<span class="cardmeta"><b>' + (b.tags && b.tags.indexOf("喜欢") >= 0 ? '<i class="fav-mark">♥</i>' : '') + esc(b.title) + '</b>' +
        '<span>' + esc(b.sub) + ' · ' + b.ch + ' 章 · 已读 ' + b.pct + '%</span>' +
        (b.note ? '<span class="cardnote" title="' + esc(b.note) + '">' + esc(b.note) + '</span>' : '') +
      '</span>' +
    '</button>';
  }

  /* ---------- 书库排序：时间 / 书名 / 字数 ---------- */
  var SORT_KEY = "ws.libSort";
  var LIB_SORTS = {
    "time-desc": function (a, b) { return b.mtime - a.mtime; },
    "time-asc": function (a, b) { return a.mtime - b.mtime; },
    "name-asc": function (a, b) { return a.title.localeCompare(b.title, "zh-CN"); },
    "name-desc": function (a, b) { return b.title.localeCompare(a.title, "zh-CN"); },
    "chars-desc": function (a, b) { return b.chars - a.chars; },
    "chars-asc": function (a, b) { return a.chars - b.chars; }
  };
  var libSort = "time-desc";
  try { libSort = localStorage.getItem(SORT_KEY) || "time-desc"; } catch (e) { /* 忽略 */ }
  if (!LIB_SORTS[libSort]) libSort = "time-desc";

  function sortBooks(list) {
    var cmp = LIB_SORTS[libSort];
    return cmp ? list.slice().sort(cmp) : list;
  }

  function renderLibrary(filter) {
    var kw = (filter || "").trim();
    var list = books.filter(function (b) {
      return !kw || b.title.indexOf(kw) >= 0 || b.sub.indexOf(kw) >= 0;
    });
    list = sortBooks(list);
    var hasTag = function (b, t) { return (b.tags || []).indexOf(t) >= 0; };
    var favs = list.filter(function (b) { return hasTag(b, "喜欢"); });
    var tagged = list.filter(function (b) { return !hasTag(b, "喜欢") && (b.tags || []).length > 0; });
    var rest = list.filter(function (b) { return (b.tags || []).length === 0; });

    function sec(title, arr) {
      return '<div class="libsec-title">' + title + " <span>" + arr.length + "</span></div>" +
        arr.map(cardHTML).join("");
    }

    var html = "";
    if (favs.length) html += sec("喜欢的书", favs);
    if (tagged.length) html += sec("已标签", tagged);
    if (rest.length || (!favs.length && !tagged.length)) {
      html += sec((favs.length || tagged.length) ? "其它书" : "书库", rest);
    }
    if (!list.length) {
      html = '<div class="libempty">' + (kw ? "没有匹配的书" : "书库是空的，点右上角「＋ 导入 txt」") + "</div>";
    }
    grid.innerHTML = html;
    $("#libCount").textContent = list.length + " 本";
    $$(".bookcard", grid).forEach(function (el) {
      el.addEventListener("click", function () {
        /* 批量模式：点卡片 = 勾选，不打开书 */
        if (batchMode) {
          var id = String(el.dataset.id);
          if (batchSel.has(id)) batchSel.delete(id);
          else batchSel.add(id);
          batchUpdate();
          return;
        }
        openBook(el.dataset.id);
      });
    });
    if (batchMode) batchUpdate();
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
    for (i = 0; i < books.length; i++) {
      if (String(books[i].id) === String(id)) b = books[i];
    }
    if (!b) return;

    /* 真实书：先向后端要目录与这一章，再切界面 */
    if (b.real && window.WSAPI && window.WSAPI.available) {
      var start = (b.progress && b.progress.chap) || 0;
      window.WSAPI.book(b.path, start).then(function (r) {
        if (!r || !r.ok) {
          flashStatus("打不开：" + ((r && r.error) || "未知错误"), "err");
          return;
        }
        currentBook = b;
        chapters = r.titles;
        chapterVols = r.volumes || [];
        chapIdx = r.index;
        bookmarks = new Set((b.bookmarks || []).map(Number));
        renderTree();
        paintText(r.text);
        showReader(b);
      }).catch(function (e) {
        flashStatus("打不开：" + e.message, "err");
      });
      return;
    }

    currentBook = b;
    showReader(b);
  }

  function showReader(b) {
    $("#rbName").textContent = b.title;
    $("#rbMeta").textContent = b.ch + " 章 · " + b.words + " 字";
    $("#bookTitle").textContent = b.title;
    $("#bookMeta").textContent = b.ch + " 章 · " + b.words + " 字";
    swapBlocks($("#library"), $("#readerView"));
    ANIM.listIn($("#readTree"), ".chap");
    renderChapter();
  }

  function backToLibrary() {
    swapBlocks($("#readerView"), $("#library"));
    $("#wintitle").textContent = titles.read;
    if (window.WSAPI && window.WSAPI.available) loadLibrary();
  }

  $("#btnBack").addEventListener("click", backToLibrary);
  $("#libSearch").addEventListener("input", function () { renderLibrary(this.value); });

  var libSortEl = $("#libSort");
  if (libSortEl) {
    libSortEl.value = libSort;
    libSortEl.addEventListener("change", function () {
      libSort = this.value;
      try { localStorage.setItem(SORT_KEY, libSort); } catch (e) { /* 忽略 */ }
      renderLibrary($("#libSearch").value);
    });
  }

  /* 网格 / 列表视图切换 */
  $$(".vt").forEach(function (b) {
    b.addEventListener("click", function () {
      $$(".vt").forEach(function (x) { x.classList.toggle("on", x === b); });
      grid.classList.toggle("list", b.dataset.vt === "list");
    });
  });

  /* ---------- 书库右键：重命名 / 移出书库 ---------- */
  var libCtx = $("#libCtx");
  var libCtxId = "";

  function showLibCtx(x, y) {
    var hit = null;
    books.forEach(function (b) { if (String(b.id) === String(libCtxId)) hit = b; });
    var favBtn = $("#libCtxFav");
    if (favBtn) favBtn.textContent = (hit && hit.favorite) ? "取消喜欢" : "喜欢";
    libCtx.style.left = Math.min(x, window.innerWidth - 190) + "px";
    libCtx.style.top = Math.min(y, window.innerHeight - 96) + "px";
    libCtx.hidden = false;
    requestAnimationFrame(function () { libCtx.classList.add("open"); });
  }

  function hideLibCtx() {
    libCtx.classList.remove("open");
    setTimeout(function () {
      if (!libCtx.classList.contains("open")) libCtx.hidden = true;
    }, 140);
  }

  if (grid) {
    grid.addEventListener("contextmenu", function (e) {
      var card = e.target.closest(".bookcard");
      if (!card || !window.WSAPI || !window.WSAPI.available) return;
      var hit = null;
      books.forEach(function (x) { if (String(x.id) === String(card.dataset.id)) hit = x; });
      if (!hit || !hit.real) return;
      e.preventDefault();
      libCtxId = card.dataset.id;
      showLibCtx(e.clientX, e.clientY);
    });
  }

  document.addEventListener("click", function () {
    if (libCtx && !libCtx.hidden) hideLibCtx();
  });

  libCtx.addEventListener("click", function (e) {
    var b = e.target.closest("[data-act]");
    if (!b) return;
    e.stopPropagation();
    hideLibCtx();
    var act = b.dataset.act;
    var book = null;
    books.forEach(function (x) { if (String(x.id) === String(libCtxId)) book = x; });
    if (!book) return;

    if (act === "favorite") {
      var tags = (book.tags || []).slice();
      var idx = tags.indexOf("喜欢");
      if (idx >= 0) tags.splice(idx, 1); else tags.unshift("喜欢");
      window.WSAPI.libraryTags(book.id, tags, book.path).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.error) || "操作失败");
        book.tags = r.tags;
        book.favorite = r.tags.indexOf("喜欢") >= 0;
        renderLibrary($("#libSearch").value);
        flashStatus((book.favorite ? "已加入喜欢：" : "已取消喜欢：") + book.title, "ok");
      }).catch(function (err) {
        flashStatus("操作失败：" + err.message, "err");
      });
      return;
    }

    if (act === "tags") {
      openTagDialog(book);
      return;
    }

    if (act === "note") {
      openNoteDialog(book);
      return;
    }

    if (act === "rename") {
      askText("重命名（只改书库显示名，不动原文件）", book.title).then(function (name) {
        if (!name || name === book.title) return;
        window.WSAPI.libraryRename(book.id, name, book.path).then(function (r) {
          if (!r || !r.ok) throw new Error((r && r.error) || "重命名失败");
          book.title = r.title;
          renderLibrary($("#libSearch").value);
          if (currentBook && String(currentBook.id) === String(book.id)) {
            currentBook.title = r.title;
            $("#rbName").textContent = r.title;
            $("#bookTitle").textContent = r.title;
          }
          flashStatus("已重命名为：" + r.title, "ok");
        }).catch(function (err) {
          flashStatus("重命名失败：" + err.message, "err");
        });
      });
      return;
    }

    if (act === "cover") {
      if (!(window.pywebview && window.pywebview.api && window.pywebview.api.pick_image)) {
        flashStatus("桌面版才能选择封面图片", "warn");
        return;
      }
      window.pywebview.api.pick_image().then(function (p) {
        if (!p) return null;
        return window.WSAPI.libraryCover(book.id, p, book.path);
      }).then(function (r) {
        if (!r) return;
        if (!r.ok) throw new Error(r.error || "设置封面失败");
        book.cover = r.cover
          ? "/api/cover?id=" + encodeURIComponent(book.id) + "&v=" + encodeURIComponent(r.cover)
          : "";
        renderLibrary($("#libSearch").value);
        flashStatus("封面已更新", "ok");
      }).catch(function (err) {
        flashStatus("设置封面失败：" + err.message, "err");
      });
      return;
    }

    if (act === "cover-reset") {
      window.WSAPI.libraryCover(book.id, "", book.path).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.error) || "恢复默认封面失败");
        book.cover = "";
        renderLibrary($("#libSearch").value);
        flashStatus("已恢复默认封面", "ok");
      }).catch(function (err) {
        flashStatus("恢复默认封面失败：" + err.message, "err");
      });
      return;
    }

    if (act === "delete") {
      askConfirm("移出书库？", "《" + book.title + "》只会从书库列表里去掉，磁盘上的 txt 不会被删除，随时可以重新导入。")
        .then(function (yes) {
          if (!yes) return;
          return window.WSAPI.libraryRemove(book.id, book.path).then(function (r) {
            if (!r || !r.ok) throw new Error((r && r.error) || "移出失败");
            books = books.filter(function (x) { return String(x.id) !== String(book.id); });
            renderLibrary($("#libSearch").value);
            flashStatus("已移出书库：" + book.title, "ok");
          });
        }).catch(function (err) {
          flashStatus("移出失败：" + err.message, "err");
        });
    }
  });

  /* ---------- 标签 / 批注 ---------- */
  var PRESET_TAGS = ["喜欢", "异世界", "转生", "奇幻", "魔法", "战斗", "冒险",
                     "恋爱", "恋爱喜剧", "后宫", "校园", "日常", "喜剧", "治愈",
                     "悬疑", "黑暗", "悲剧", "科幻", "妹妹", "傲娇"];

  var tagDialog = $("#tagDialog");
  var tagGrid = $("#tagGrid");
  var tagInput = $("#tagInput");
  var tagTarget = null;
  var tagSel = new Set();

  function refreshTagGrid() {
    var all = PRESET_TAGS.slice();
    tagSel.forEach(function (t) { if (all.indexOf(t) < 0) all.push(t); });
    tagGrid.innerHTML = all.map(function (t) {
      return '<button class="tag-opt' + (tagSel.has(t) ? " on" : "") +
        '" data-t="' + esc(t) + '">' + esc(t) + "</button>";
    }).join("");
  }

  function openTagDialog(book) {
    tagTarget = book;
    tagSel = new Set(book.tags || []);
    refreshTagGrid();
    tagInput.value = "";
    $("#tagTitle").textContent = "标签 · " + book.title;
    tagDialog.hidden = false;
  }

  if (tagDialog) {
    tagGrid.addEventListener("click", function (e) {
      var b = e.target.closest(".tag-opt");
      if (!b) return;
      var t = b.dataset.t;
      if (tagSel.has(t)) {
        tagSel.delete(t);
      } else {
        if (tagSel.size >= 8) { flashStatus("最多 8 个标签", "warn"); return; }
        tagSel.add(t);
      }
      refreshTagGrid();
    });

    tagInput.addEventListener("keydown", function (e) {
      if (e.key !== "Enter") return;
      e.preventDefault();
      var v = this.value.trim().slice(0, 16);
      if (!v) return;
      if (tagSel.size >= 8) { flashStatus("最多 8 个标签", "warn"); return; }
      tagSel.add(v);
      this.value = "";
      refreshTagGrid();
    });

    $("#tagCancel").addEventListener("click", function () { tagDialog.hidden = true; });
    $("#tagOk").addEventListener("click", function () {
      var book = tagTarget;
      if (!book) return;
      var tags = Array.from(tagSel).slice(0, 8);
      window.WSAPI.libraryTags(book.id, tags, book.path).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.error) || "保存失败");
        book.tags = r.tags;
        book.favorite = r.tags.indexOf("喜欢") >= 0;
        tagDialog.hidden = true;
        renderLibrary($("#libSearch").value);
        flashStatus("标签已保存：" + (r.tags.length ? r.tags.join(" / ") : "无"), "ok");
      }).catch(function (err) {
        flashStatus("保存标签失败：" + err.message, "err");
      });
    });
  }

  var noteDialog = $("#noteDialog");
  var noteText = $("#noteText");
  var noteTarget = null;

  function openNoteDialog(book) {
    noteTarget = book;
    noteText.value = book.note || "";
    $("#noteTitle").textContent = "批注 · " + book.title;
    noteDialog.hidden = false;
    noteText.focus();
  }

  if (noteDialog) {
    $("#noteCancel").addEventListener("click", function () { noteDialog.hidden = true; });
    $("#noteOk").addEventListener("click", function () {
      var book = noteTarget;
      if (!book) return;
      var note = noteText.value.trim();
      window.WSAPI.libraryNote(book.id, note, book.path).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.error) || "保存失败");
        book.note = r.note;
        noteDialog.hidden = true;
        renderLibrary($("#libSearch").value);
        flashStatus(note ? "批注已保存" : "批注已清除", "ok");
      }).catch(function (err) {
        flashStatus("保存批注失败：" + err.message, "err");
      });
    });
  }

  /* 导入 txt：桌面壳走原生对话框，浏览器退回「按路径导入」 */
  var modal = $("#importModal");

  function doImport(path) {
    if (!window.WSAPI || !window.WSAPI.available) {
      flashStatus("未连接本地服务，无法导入", "err");
      return;
    }
    flashStatus("正在识别章节…", "warn");
    window.WSAPI.importTxt(path).then(function (r) {
      if (!r || !r.ok) throw new Error((r && r.error) || "导入失败");
      flashStatus("已导入：" + r.book.title + " · " + r.book.chapters + " 章", "ok");
      modal.hidden = true;
      return window.WSAPI.library();
    }).then(function (r2) {
      if (r2 && r2.ok) {
        books = r2.books.map(mapBook);
        renderLibrary($("#libSearch").value);
      }
    }).catch(function (e) {
      flashStatus("导入失败：" + e.message, "err");
    });
  }

  /* 批量导入：串行调用，避免 library.json 并发写 */
  function importMany(paths) {
    if (!window.WSAPI || !window.WSAPI.available) {
      flashStatus("未连接本地服务，无法导入", "err");
      return;
    }
    var total = paths.length, done = 0, ok = 0, fail = 0, firstErr = "";
    flashStatus("正在导入 0/" + total + " …", "warn");

    function step() {
      if (!paths.length) {
        var tail = fail ? ("，" + fail + " 本失败" + (firstErr ? "（" + firstErr + "）" : "")) : "";
        flashStatus("批量导入完成：" + ok + " 本成功" + tail, (fail && !ok) ? "err" : "ok");
        return window.WSAPI.library().then(function (r2) {
          if (r2 && r2.ok) {
            books = r2.books.map(mapBook);
            renderLibrary($("#libSearch").value);
          }
        }).catch(function () {});
      }
      var p = paths.shift();
      window.WSAPI.importTxt(p).then(function (r) {
        if (r && r.ok) ok++;
        else {
          fail++;
          if (!firstErr) firstErr = (r && r.error) || "导入失败";
        }
      }).catch(function (e) {
        fail++;
        if (!firstErr) firstErr = e.message || "导入失败";
      }).then(function () {
        done++;
        flashStatus("正在导入 " + done + "/" + total + " …", "warn");
        step();
      });
    }
    step();
  }

  $("#btnImport").addEventListener("click", function () {
    if (window.WSAPI && window.WSAPI.available &&
        window.pywebview && window.pywebview.api && window.pywebview.api.pick_files) {
      window.pywebview.api.pick_files().then(function (list) {
        if (!list || !list.length) return;
        if (list.length === 1) return doImport(list[0]);
        importMany(list);
      });
      return;
    }
    modal.hidden = false;
  });

  $("#importByPath").addEventListener("click", function () {
    var raw = ($("#importPath").value || "").trim();
    if (!raw) { flashStatus("先填一个 txt 路径", "warn"); return; }
    /* 支持一次粘贴多行路径 */
    var paths = raw.split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
    modal.hidden = true;
    if (paths.length > 1) importMany(paths);
    else doImport(paths[0]);
  });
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

  /* ================================================================
     音乐（原型：状态模拟，不接真实音频）
     三处 UI 共用一份状态：侧栏音乐块、大面板（歌单）、阅读模式的悬浮球。
     真实实现时把 playing / prog 换成 player.py 的 MCI 状态，走本地 API。
     ================================================================ */
  var tracks = [
    { name: "与义妹的绫濑…", artist: "夜行", sec: 204 },
    { name: "无职转生 OST · 旅路", artist: "OST", sec: 252 },
    { name: "夜行", artist: "乱崎", sec: 178 }
  ];
  var trackIdx = 0;
  var playing = false;
  var modeIdx = 0;
  var modes = ["列表", "单曲", "随机"];

  /* ---------- 随机播放：洗牌袋 ----------
     每轮把所有曲目洗一遍再依次播完，因此一轮里不会重复，
     每轮顺序都不同；播完当前曲目时也只取袋子里的下一首，
     不会像 Math.random 那样反复撞到同一首。 */
  var shuffleBag = [];        /* 本轮待播的曲目下标 */
  var switching = false;      /* 播完判断每秒都会命中，用这个防连跳 */

  function rnd(n) {
    if (n <= 1) return 0;
    try {
      if (window.crypto && window.crypto.getRandomValues) {
        var buf = new Uint32Array(1);
        window.crypto.getRandomValues(buf);
        return buf[0] % n;
      }
    } catch (e) { /* 忽略，退回 Math.random */ }
    return Math.floor(Math.random() * n);
  }

  function reshuffle() {
    shuffleBag = [];
    var i;
    /* 不把当前正在播的这首放进袋子：一轮里每首只出现一次，也不会立刻重播 */
    for (i = 0; i < tracks.length; i++) {
      if (i !== trackIdx) shuffleBag.push(i);
    }
    /* Fisher-Yates */
    for (i = shuffleBag.length - 1; i > 0; i--) {
      var k = rnd(i + 1);
      var tmp = shuffleBag[i];
      shuffleBag[i] = shuffleBag[k];
      shuffleBag[k] = tmp;
    }
  }

  function nextShuffleIndex() {
    if (!tracks.length) return 0;
    if (!shuffleBag.length) reshuffle();
    var next = shuffleBag.pop();
    if (next == null) next = rnd(tracks.length);
    return next;
  }
  var musicTimer = null;
  var prog = 35;      /* 本章进度：百分比 */
  var volume = 75;

  /* 有 /api/music 时接管成真实播放；没有就保持演示 */
  var musicFiles = [];
  var musicDir = "";
  var musicReal = false;
  var musicPoll = 0;

  /* 重扫音乐目录：面板打开、点「刷新」、从资源管理器回来后都会走这里。
     showMsg=true 时用状态栏反馈结果（手动刷新用），自动重扫保持安静。 */
  function loadMusic(showMsg) {
    if (!window.WSAPI || !window.WSAPI.available) return;
    window.WSAPI.music().then(function (r) {
      if (!r || !r.ok) return;
      musicDir = r.dir || "";
      musicFiles = r.items || [];
      musicReal = musicFiles.length > 0;
      if (!musicReal) {
        tracks = [];
        trackIdx = 0;
        prog = 0;
        playing = false;
        renderMusic();
        if (showMsg) flashStatus("音乐目录里还没有音频：" + musicDir, "warn");
        return;
      }
      var oldPath = (tracks[trackIdx] || {}).path;
      tracks = musicFiles.map(function (f) {
        return { name: f.name, artist: "本地", sec: 0, path: f.path };
      });
      var keep = -1;
      tracks.forEach(function (t, i) { if (t.path === oldPath) keep = i; });
      trackIdx = keep >= 0 ? keep : Math.min(trackIdx, tracks.length - 1);
      if (keep < 0) prog = 0;              /* 换了歌单才回到开头 */
      renderMusic();
      if (showMsg) flashStatus("已读取 " + tracks.length + " 首：" + musicDir, "ok");
    }).catch(function (e) {
      if (showMsg) flashStatus("读取音乐失败：" + e.message, "err");
    });
  }

  function musicAction(body) {
    if (!window.WSAPI) return Promise.resolve(null);
    return window.WSAPI.musicControl(body);
  }

  /* 每秒轮询只刷新「状态 + 进度 + 当前项高亮」，不重建歌单。
     歌单可能有上千首，逐秒重建 innerHTML 会持续吃 CPU 和内存。 */
  function paintMusicProgress() {
    var t = tracks[trackIdx];
    if (!t) return;
    $("#mpPlay").textContent = playing ? "" : "▶";
    $("#mpPlay").dataset.playing = playing ? "1" : "0";
    $("#mpCur").textContent = fmt(curSec());
    $("#mpSeekFill").style.width = prog.toFixed(2) + "%";
    $("#mpDur").textContent = fmt(t.sec);
    $("#mpSub").textContent = t.artist + " · " + fmt(t.sec);
    $("#mpTitle").textContent = t.name;
    $("#musicTitle").textContent = "♪ " + t.name;
    $("#musicState").textContent = modes[modeIdx] + (playing ? " · 播放中" : " · 已暂停");
    $$("#mpList .mp-item").forEach(function (el, i) {
      el.classList.toggle("on", i === trackIdx);
      var idxEl = el.querySelector(".mp-idx");
      if (idxEl) idxEl.textContent = (i === trackIdx && playing) ? "●" : String(i + 1);
    });
  }

  function startMusicPoll() {
    if (musicPoll) return;
    musicPoll = setInterval(function () {
      if (!musicReal || !window.WSAPI) return;
      window.WSAPI.musicState().then(function (r) {
        if (!r || !r.ok) return;
        var st = r.state || {};
        var t = tracks[trackIdx];
        if (t && st.length > 0) t.sec = st.length / 1000;      /* 真实时长 */
        playing = !!st.playing;
        if (st.length > 0) prog = Math.min(100, (st.position / st.length) * 100);
        /* 这首放完了：按循环模式接下一首 */
        if (playing && st.length > 0 && st.position >= st.length - 300) {
          if (switching) return;
          switching = true;
          setTimeout(function () { switching = false; }, 1500);
          if (modeIdx === 1) {
            playIdx(trackIdx);                                  /* 单曲 */
          } else if (modeIdx === 2 && tracks.length > 1) {
            playIdx(nextShuffleIndex());                        /* 随机（洗牌袋） */
          } else {
            playIdx(trackIdx + 1);                              /* 列表 */
          }
          return;
        }
        paintMusicProgress();
      }).catch(function () {});
    }, 1000);
  }

  function fmt(sec) {
    var m = Math.floor(sec / 60), s = Math.floor(sec % 60);
    return (m < 10 ? "0" : "") + m + ":" + (s < 10 ? "0" : "") + s;
  }
  function curSec() { return (prog / 100) * tracks[trackIdx].sec; }

  function renderMusic() {
    /* 目录里没有音频：明确显示空态，不再用演示曲目冒充在播放 */
    if (!tracks.length) {
      var dirText = musicDir || "data\\music";
      $("#musicTitle").textContent = "♪ 没有音频";
      $("#musicState").textContent = "音乐目录是空的";
      $("#mpTitle").textContent = "音乐目录是空的";
      $("#mpSub").textContent = dirText;
      $("#mpPlay").textContent = "▶";
      $("#mpPlay").dataset.playing = "0";
      $("#mpMode").textContent = modes[modeIdx];
      $("#mpDur").textContent = "00:00";
      $("#mpCur").textContent = "00:00";
      $("#mpSeekFill").style.width = "0%";
      $("#mpCount").textContent = "0";
      $("#mpList").innerHTML = '<div class="mp-empty">把 mp3 / wav / wma / mid 放进<br>' +
        '<b>' + esc(dirText) + '</b><br>然后点「刷新」</div>';
      return;
    }

    var t = tracks[trackIdx];
    var durText = fmt(t.sec);

    /* 侧栏音乐块 */
    $("#musicTitle").textContent = "♪ " + t.name;
    $("#musicState").textContent = modes[modeIdx] + (playing ? " · 播放中" : " · 已暂停");

    /* 大面板 */
    $("#mpTitle").textContent = t.name;
    $("#mpSub").textContent = t.artist + " · " + durText;
    $("#mpPlay").textContent = playing ? "" : "▶";
    $("#mpPlay").dataset.playing = playing ? "1" : "0";
    $("#mpMode").textContent = modes[modeIdx];
    $("#mpDur").textContent = durText;
    $("#mpCur").textContent = fmt(curSec());
    $("#mpSeekFill").style.width = prog.toFixed(2) + "%";
    $("#mpCount").textContent = tracks.length;

    /* 歌单：当前曲高亮，播放中显示 ● */
    $("#mpList").innerHTML = tracks.map(function (x, i) {
      return '<button class="mp-item' + (i === trackIdx ? " on" : "") + '" data-i="' + i + '">' +
        '<span class="mp-idx">' + (i === trackIdx && playing ? "●" : String(i + 1)) + '</span>' +
        '<span class="mp-name">' + x.name + '</span>' +
        '<span class="mp-dur">' + fmt(x.sec) + '</span></button>';
    }).join("");
  }

  function setPlaying(v) {
    if (!tracks.length) {
      flashStatus("音乐目录里还没有音频，先点「打开文件夹」把歌放进去", "warn");
      return;
    }
    playing = !!v;

    /* 真实播放：交给后端 MCI */
    if (musicReal && window.WSAPI) {
      if (playing) {
        var t = tracks[trackIdx];
        if (t && t.path && prog === 0) {
          musicAction({ action: "play", path: t.path });
        } else {
          musicAction({ action: "resume" });
        }
        startMusicPoll();
      } else {
        musicAction({ action: "pause" });
      }
      renderMusic();
      return;
    }

    if (playing) {
      if (!musicTimer) {
        musicTimer = setInterval(function () {
          prog += 0.25;
          if (prog >= 100) {
            if (modeIdx === 1) {
              prog = 0;                                     /* 单曲循环 */
            } else if (modeIdx === 2 && tracks.length > 1) {
              trackIdx = nextShuffleIndex();                 /* 随机（洗牌袋） */
              prog = 0;
            } else {
              trackIdx = (trackIdx + 1) % tracks.length;     /* 列表 */
              prog = 0;
            }
          }
          renderMusic();
        }, 400);
      }
    } else {
      clearInterval(musicTimer);
      musicTimer = null;
    }
    renderMusic();
  }

  function playIdx(i) {
    if (!tracks.length) {
      flashStatus("音乐目录里还没有音频，先点「打开文件夹」把歌放进去", "warn");
      return;
    }
    trackIdx = (i + tracks.length) % tracks.length;
    prog = 0;

    if (musicReal && window.WSAPI) {
      var t = tracks[trackIdx];
      renderMusic();
      musicAction({ action: "play", path: t.path }).then(function (r) {
        if (r && r.ok) {
          playing = true;
          startMusicPoll();
        } else if (r && r.error) {
          flashStatus(r.error, "err");
        }
        renderMusic();
      }).catch(function (e) {
        flashStatus("播放失败：" + e.message, "err");
      });
      return;
    }

    renderMusic();
    if (!playing) setPlaying(true);
  }

  function cycleMode() {
    modeIdx = (modeIdx + 1) % modes.length;
    if (modeIdx === 2) shuffleBag = [];     /* 每次切进随机模式都重新洗牌 */
    renderMusic();
  }

  /* ---------- 大面板（侧栏音乐块展开） ---------- */
  var panel = $("#musicPanel");

  function openPanel() {
    panel.hidden = false;
    requestAnimationFrame(function () { panel.classList.add("open"); });
    loadMusic(false);        /* 外部往目录里放了音频，打开面板就重扫一次 */
  }
  function closePanel() {
    panel.classList.remove("open");
    setTimeout(function () {
      if (!panel.classList.contains("open")) panel.hidden = true;
    }, 240);
  }

  $("#musicBlock").addEventListener("click", function () {
    if (panel.hidden) openPanel(); else closePanel();
  });
  $("#mpClose").addEventListener("click", closePanel);

  /* 点面板外的空白区域也收起（面板内与音乐胶囊本身不算） */
  document.addEventListener("click", function (e) {
    if (!panel || panel.hidden) return;
    var t = e.target;
    if (t && t.closest && (t.closest("#musicPanel") || t.closest("#musicBlock"))) return;
    closePanel();
  });

  panel.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-act]");
    if (btn) {
      var act = btn.dataset.act;
      if (act === "play") setPlaying(!playing);
      else if (act === "next") playIdx(trackIdx + 1);
      else if (act === "prev") playIdx(trackIdx - 1);
      else if (act === "mode") cycleMode();
      return;
    }
    var item = e.target.closest(".mp-item");
    if (item) playIdx(Number(item.dataset.i));
  });

  /* 点进度条跳转（真实播放时同步 seek 到后端） */
  $("#mpSeek").addEventListener("click", function (e) {
    var r = this.getBoundingClientRect();
    prog = Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100));
    renderMusic();
    if (musicReal && window.WSAPI) {
      var t = tracks[trackIdx];
      if (t && t.sec > 0) {
        musicAction({ action: "seek", position: Math.round((prog / 100) * t.sec * 1000) })
          .catch(function () {});
      }
    }
  });

  $("#mpVol").addEventListener("input", function () {
    volume = Number(this.value);
    $("#mpVolNum").textContent = volume;
    if (musicReal) musicAction({ action: "volume", volume: volume });
  });

  $("#mpFolder").addEventListener("click", function (e) {
    e.stopPropagation();
    if (!window.WSAPI || !window.WSAPI.openFolder) {
      flashStatus("浏览器模式打不开资源管理器", "warn");
      return;
    }
    window.WSAPI.openFolder().then(function (r) {
      if (!r || !r.ok) throw new Error((r && r.error) || "打不开文件夹");
      flashStatus("已打开音乐目录，放好音频后点「刷新」", "ok");
      /* 从资源管理器回来通常已经放了新文件，稍等一拍自动重扫 */
      setTimeout(function () { loadMusic(true); }, 1500);
    }).catch(function () {
      flashStatus("打不开文件夹", "err");
    });
  });

  var mpRefresh = $("#mpRefresh");
  if (mpRefresh) {
    mpRefresh.addEventListener("click", function (e) {
      e.stopPropagation();
      loadMusic(true);
    });
  }

  /* ---------- 音乐面板入口（阅读模式也用同一个面板） ---------- */

  renderMusic();

  /* ================================================================
     UI 补全：查找栏 / 设置抽屉 / 历史抽屉 / 章节右键菜单 / 专注模式 / 音乐胶囊
     这一阶段只做界面与状态，不做真实读写。
     ================================================================ */

  /* ---------- 查找 / 替换 ---------- */
  var findbar = $("#findbar");
  var fbOpen = false;

  function openFind() {
    if (fbOpen) return;
    fbOpen = true;
    findbar.hidden = false;
    requestAnimationFrame(function () { findbar.classList.add("open"); });
    $("#fbFind").focus();
    $("#fbFind").select();
  }
  function closeFind() {
    if (!fbOpen) return;
    fbOpen = false;
    findbar.classList.remove("open");
    setTimeout(function () { if (!fbOpen) findbar.hidden = true; }, 200);
  }
  function activeEditor() {
    return document.body.dataset.mode === "read"
      ? $("#readerView .rtext")
      : $("#view-daily .editor");
  }
  function editorText() {
    var v = currentCM();
    if (v && document.body.dataset.mode !== "read") return v.state.doc.toString();
    var ed = activeEditor();
    return ed ? ed.textContent : "";
  }

  /* 替换：有 CodeMirror 时走文档事务，阅读模式仍操作 DOM */
  function replaceInActive(kw, to, all) {
    var v = currentCM();
    if (v && document.body.dataset.mode !== "read") {
      var text = v.state.doc.toString();
      var next = all ? text.split(kw).join(to) : text.replace(kw, to);
      if (next !== text) {
        v.dispatch({ changes: { from: 0, to: text.length, insert: next } });
      }
      updateFindCount();
      return;
    }
    var ed = activeEditor();
    if (!ed) return;
    ed.innerHTML = all ? ed.innerHTML.split(kw).join(to) : ed.innerHTML.replace(kw, to);
    updateFindCount();
  }
  function updateFindCount() {
    var kw = $("#fbFind").value.trim();
    var n = kw ? editorText().split(kw).length - 1 : 0;
    $("#fbCount").textContent = (kw ? n : 0) + " 处";
    return n;
  }

  $("#btnFind").addEventListener("click", function () { fbOpen ? closeFind() : openFind(); });
  var btnFindRead = $("#btnFindRead");
  if (btnFindRead) btnFindRead.addEventListener("click", function () { fbOpen ? closeFind() : openFind(); });
  $("#fbClose").addEventListener("click", closeFind);
  $("#fbFind").addEventListener("input", updateFindCount);
  $("#fbFind").addEventListener("keydown", function (e) {
    if (e.key === "Enter") {
      e.preventDefault();
      if (e.shiftKey) $("#fbPrev").click(); else $("#fbNext").click();
    }
  });
  $("#fbNext").addEventListener("click", function () { updateFindCount(); });
  $("#fbPrev").addEventListener("click", function () { updateFindCount(); });
  $("#fbReplaceOne").addEventListener("click", function () {
    var kw = $("#fbFind").value.trim();
    if (!kw) return;
    replaceInActive(kw, $("#fbReplace").value || "（已替换）", false);
  });
  $("#fbReplaceAll").addEventListener("click", function () {
    var kw = $("#fbFind").value.trim();
    if (!kw) return;
    replaceInActive(kw, $("#fbReplace").value || "（已替换）", true);
  });

  /* ---------- 设置 / 历史抽屉（共用遮罩） ---------- */
  var panelMask = $("#panelMask");
  var openDrawerEl = null;

  function openSideDrawer(el) {
    if (!el || openDrawerEl === el) return;
    if (openDrawerEl) closeSideDrawer();
    openDrawerEl = el;
    el.hidden = false;
    panelMask.hidden = false;
    requestAnimationFrame(function () {
      el.classList.add("open");
      panelMask.classList.add("show");
    });
  }
  function closeSideDrawer() {
    if (!openDrawerEl) return;
    var el = openDrawerEl;
    openDrawerEl = null;
    el.classList.remove("open");
    panelMask.classList.remove("show");
    setTimeout(function () {
      if (!openDrawerEl) {
        el.hidden = true;
        panelMask.hidden = true;
      }
    }, 300);
  }

  $("#btnTheme").addEventListener("click", function () { openSideDrawer($("#settingsDrawer")); });
  $("#btnHistory").addEventListener("click", function () {
    openSideDrawer($("#historyDrawer"));
    loadHistory();
  });
  $$(".sd-close").forEach(function (b) { b.addEventListener("click", closeSideDrawer); });
  panelMask.addEventListener("click", closeSideDrawer);

  /* 设置：配色主题（暗夜 / 墨青 / 暖褐 / 亮白 / 米黄） */
  var THEMES = {
    night: { name: "暗夜", dark: true },
    ink: { name: "墨青", dark: true },
    ember: { name: "暖褐", dark: true },
    violet: { name: "墨紫", dark: true },
    teal: { name: "深青", dark: true },
    slate: { name: "石墨", dark: true },
    mist: { name: "雾灰", dark: true },
    sage: { name: "青灰", dark: true },
    dusk: { name: "暮紫", dark: true },
    light: { name: "亮白", dark: false },
    paper: { name: "米黄", dark: false },
    parchment: { name: "羊皮", dark: false }
  };

  function applyTheme(name) {
    if (!THEMES[name]) name = "night";
    document.body.dataset.theme = name;
    document.body.classList.toggle("dark", !!THEMES[name].dark);
    $$("#themeGrid .theme-chip").forEach(function (b) {
      b.classList.toggle("on", b.dataset.theme === name);
    });
  }

  $$("#themeGrid .theme-chip").forEach(function (b) {
    b.addEventListener("click", function () {
      applyTheme(b.dataset.theme);
      flashStatus("配色：" + THEMES[b.dataset.theme].name, "ok");
    });
  });

  /* 设置：自动保存间隔（滑块绑定在文件末尾统一处理） */

  /* 设置：启动行为 */
  $$("#segBoot .seg-btn").forEach(function (b) {
    b.addEventListener("click", function () {
      $$("#segBoot .seg-btn").forEach(function (x) { x.classList.toggle("on", x === b); });
      bootMode = b.dataset.boot || "restore";
      flashStatus(bootMode === "restore" ? "启动时恢复上次内容" : "启动时打开空白", "ok");
    });
  });

  /* 设置：字号 / 行宽（直接作用到日常与连载的正文区） */
  $("#setFontSize").addEventListener("input", function () {
    var v = this.value;
    $("#setFontSizeVal").textContent = v;
    $$(".editor").forEach(function (e) { e.style.fontSize = v + "px"; });
  });
  /* 每行字数：设置抽屉与阅读器顶栏共用同一个值 */
  function applyReadWidth(chars) {
    chars = Math.max(28, Math.min(72, Number(chars) || 43));
    document.documentElement.style.setProperty("--read-width", Math.round(chars * 20 + 52) + "px");
    $$(".editor").forEach(function (e) { e.style.maxWidth = (chars * 18) + "px"; });
    if ($("#setLineWidth")) {
      $("#setLineWidth").value = chars;
      $("#setLineWidthVal").textContent = chars;
    }
    if ($("#readLineWidth")) $("#readLineWidth").value = chars;
    if ($("#serialLineWidth")) $("#serialLineWidth").value = chars;
    try { localStorage.setItem("ws.lineWidth", String(chars)); } catch (e) { /* 忽略 */ }
    requestAnimationFrame(function () { if (typeof paginate === "function") paginate(); });
  }
  $("#setLineWidth").addEventListener("input", function () { applyReadWidth(this.value); });
  if ($("#readLineWidth")) {
    $("#readLineWidth").addEventListener("input", function () { applyReadWidth(this.value); });
  }
  if ($("#serialLineWidth")) {
    $("#serialLineWidth").addEventListener("input", function () { applyReadWidth(this.value); });
  }

  /* 设置：阅读底色（与阅读器顶部三档联动） */
  $$("#segReadBg .seg-btn").forEach(function (b) {
    b.addEventListener("click", function () {
      $$("#segReadBg .seg-btn").forEach(function (x) { x.classList.toggle("on", x === b); });
      $("#readerView").dataset.bg = b.dataset.readbg;
      $$(".tbtn").forEach(function (x) { x.classList.toggle("on", x.dataset.bg === b.dataset.readbg); });
    });
  });

  /* 历史：接 /api/history 的真实快照（保存前的自动备份） */
  var histSel = null;

  function renderHistory(items) {
    var box = $("#histList");
    if (!box) return;
    if (!items || !items.length) {
      box.innerHTML = '<div class="hist-empty">还没有快照。保存一次后这里会出现历史版本。</div>';
      histSel = null;
      return;
    }
    box.innerHTML = items.map(function (it, i) {
      return '<button class="hist-item' + (i === 0 ? " on" : "") + '" data-name="' + it.name + '">' +
        "<b>" + it.mtime + "</b><span>" + (it.size / 1024).toFixed(1) + " KB</span></button>";
    }).join("");
    histSel = items[0].name;
  }

  function loadHistory() {
    var box = $("#histList");
    if (!window.WSAPI || !window.WSAPI.available) {
      if (box) box.innerHTML = '<div class="hist-empty">未连接本地服务，读不到历史版本。</div>';
      return;
    }
    if (box) box.innerHTML = '<div class="hist-empty">正在读取…</div>';
    window.WSAPI.history().then(function (r) {
      renderHistory(r && r.items);
    }).catch(function (e) {
      if (box) box.innerHTML = '<div class="hist-empty">读取失败：' + e.message + "</div>";
    });
  }

  $("#histList").addEventListener("click", function (e) {
    var b = e.target.closest(".hist-item");
    if (!b) return;
    $$(".hist-item").forEach(function (x) { x.classList.toggle("on", x === b); });
    histSel = b.dataset.name;
  });

  $("#histRestore").addEventListener("click", function () {
    if (!histSel) {
      flashStatus("先选一个历史版本", "warn");
      return;
    }
    if (!window.WSAPI || !window.WSAPI.available) {
      flashStatus("未连接本地服务，无法恢复", "err");
      return;
    }
    window.WSAPI.historyContent(histSel).then(function (r) {
      if (!r || !r.ok) throw new Error((r && r.error) || "读取失败");
      if (!cmDaily) return;
      setDocText(cmDaily, r.text);
      paintWordCount();
      markDirty();
      flashStatus("已恢复到编辑器 · " + r.chars.toLocaleString("zh-CN") + " 字 · 保存后生效", "ok");
      closeSideDrawer();
    }).catch(function (e) {
      flashStatus("恢复失败：" + e.message, "err");
    });
  });

  /* ---------- 专注模式 ---------- */
  function toggleFocus() {
    document.body.classList.toggle("focus");
    $("#btnFocus").classList.toggle("on", document.body.classList.contains("focus"));
  }
  $("#btnFocus").addEventListener("click", toggleFocus);
  $("#focusExit").addEventListener("click", toggleFocus);

  /* ---------- 章节右键菜单（连载模式） ---------- */
  var chapMenu = $("#chapMenu");
  var menuOpen = false;

  function openChapMenu(x, y) {
    chapMenu.hidden = false;
    chapMenu.style.left = Math.min(x, window.innerWidth - 190) + "px";
    chapMenu.style.top = Math.min(y, window.innerHeight - 190) + "px";
    requestAnimationFrame(function () { chapMenu.classList.add("open"); });
    menuOpen = true;
  }
  function closeChapMenu() {
    if (!menuOpen) return;
    menuOpen = false;
    chapMenu.classList.remove("open");
    setTimeout(function () { if (!menuOpen) chapMenu.hidden = true; }, 160);
  }

  $$("#serialList .citem").forEach(function (item) {
    item.addEventListener("contextmenu", function (e) {
      e.preventDefault();
      $$("#serialList .citem").forEach(function (x) { x.classList.remove("cur"); });
      item.classList.add("cur");
      openChapMenu(e.clientX, e.clientY);
    });
  });
  document.addEventListener("click", function (e) {
    if (menuOpen && !e.target.closest("#chapMenu")) closeChapMenu();
  });
  chapMenu.addEventListener("click", function (e) {
    var b = e.target.closest("[data-act]");
    if (!b) return;
    var act = b.dataset.act;
    var cur = $("#serialList .citem.cur");
    closeChapMenu();
    if (act === "delete" && cur) {
      cur.style.opacity = "0";
      setTimeout(function () { cur.remove(); }, 160);
    }
  });

  /* ---------- 快捷键补全 ---------- */
  document.addEventListener("keydown", function (e) {
    if (e.key === "F9") { e.preventDefault(); toggleFocus(); return; }
    if (e.ctrlKey && !e.shiftKey && (e.key === "f" || e.key === "F")) {
      e.preventDefault(); openFind(); return;
    }
    if (e.key === "Escape") {
      if (fbOpen) closeFind();
      if (openDrawerEl) closeSideDrawer();
      if (menuOpen) closeChapMenu();
    }
  });

  /* ================================================================
     编辑器工具栏：撤销 / 重做 / 保存 / 文件菜单（新建、打开、另存为、导出、最近）
     原型阶段只做界面与状态反馈，不读写真实文件。
     ================================================================ */
  var fileMenu = $("#fileMenu");
  var fileMenuOpen = false;

  function openFileMenu(anchor) {
    var r = (anchor || $("#btnFileMenu")).getBoundingClientRect();
    fileMenu.hidden = false;
    fileMenu.style.left = Math.min(r.left, window.innerWidth - 210) + "px";
    fileMenu.style.top = "auto";
    fileMenu.style.bottom = (window.innerHeight - r.top + 6) + "px";
    requestAnimationFrame(function () { fileMenu.classList.add("open"); });
    fileMenuOpen = true;
  }
  function closeFileMenu() {
    if (!fileMenuOpen) return;
    fileMenuOpen = false;
    fileMenu.classList.remove("open");
    setTimeout(function () { if (!fileMenuOpen) fileMenu.hidden = true; }, 160);
  }

  $$("#btnFileMenu, .js-filemenu").forEach(function (b) {
    b.addEventListener("click", function (e) {
      e.stopPropagation();
      if (fileMenuOpen) closeFileMenu(); else openFileMenu(b);
    });
  });
  document.addEventListener("click", function (e) {
    if (fileMenuOpen && !e.target.closest("#fileMenu") && !e.target.closest("#btnFileMenu")) {
      closeFileMenu();
    }
  });

  /* 状态栏反馈 */
  var stSave = $("#stSave");
  function flashStatus(text, kind) {
    stSave.textContent = text;
    var dot = stSave.parentElement.querySelector(".dot");
    if (dot) dot.className = "dot " + (kind || "ok");
  }
  function saveNow(auto) {
    if (!auto) flashStatus("保存中…", "warn");

    /* 连载模式：写当前项目的章节文件 */
    if (document.body.dataset.mode === "serial" && serialProject && serialProject.dir &&
        cmSerial && window.WSAPI && window.WSAPI.available) {
      var stext = cmSerial.state.doc.toString();
      window.WSAPI.saveChapter(serialProject.dir, serialChapter, stext).then(function (r) {
        if (r && r.ok) {
          dirty = false;
          clearAutosave();
          setSaveState("已保存 " + r.time);
          loadStats();
          flashStatus(
            (auto ? "自动保存 · " : "已保存 · ") + r.time +
            " · " + r.chars.toLocaleString("zh-CN") + " 字", "ok");
        } else {
          setSaveState("保存失败");
          flashStatus("保存失败：" + ((r && r.error) || "未知错误"), "err");
        }
      }).catch(function (e) {
        setSaveState("保存失败");
        flashStatus("保存失败：" + e.message, "err");
      });
      return;
    }

    var text = cmDaily ? cmDaily.state.doc.toString() : "";

    /* 新建的空白标签还没有对应文件：直接提示另存为，别把内容写进别的稿子 */
    if (window.WSAPI && window.WSAPI.available && !currentDoc) {
      setSaveState("未保存");
      if (!auto) flashStatus("这个标签还没有文件，请用「文件 → 另存为」", "warn");
      return;
    }

    /* 有本地服务就写回真实文件（原子写 + 自动备份） */
    if (window.WSAPI && window.WSAPI.available && currentDoc) {
      window.WSAPI.save(currentDoc, text).then(function (r) {
        if (r && r.ok) {
          dirty = false;
          clearAutosave();
          if (r.skipped) {
            setSaveState("已保存（无变化）");
            if (!auto) flashStatus("内容没有变化，未写盘", "ok");
            return;
          }
          setSaveState("已保存 " + r.time);
          $("#stRight").textContent = r.time;
          loadStats();               /* 今日字数实时刷新 */
          flashStatus(
            (auto ? "自动保存 · " : "已保存 · ") + r.time +
            " · " + r.chars.toLocaleString("zh-CN") + " 字", "ok");
        } else {
          setSaveState("保存失败");
          flashStatus("保存失败：" + ((r && r.error) || "未知错误"), "err");
        }
      }).catch(function (e) {
        setSaveState("保存失败");
        flashStatus("保存失败：" + e.message, "err");
      });
      return;
    }

    /* 浏览器模式：退回 localStorage */
    setTimeout(function () {
      try {
        if (cmDaily) localStorage.setItem("mn.doc.daily", text);
        if (cmSerial) localStorage.setItem("mn.doc.serial", cmSerial.state.doc.toString());
      } catch (e) { /* 隐私模式等场景静默 */ }
      dirty = false;
      clearAutosave();
      setSaveState("已保存（本地）");
      if (!auto) flashStatus("已保存（浏览器本地）", "ok");
    }, 300);
  }

  /* 撤销 / 重做：接到 CodeMirror 的命令上 */
  $$("#btnUndo, .js-undo").forEach(function (b) {
    b.addEventListener("click", function () {
      var v = currentCM();
      if (v && window.CM6) { window.CM6.undo(v); v.focus(); paintWordCount(); }
      flashStatus("已撤销", "ok");
    });
  });
  $$("#btnRedo, .js-redo").forEach(function (b) {
    b.addEventListener("click", function () {
      var v = currentCM();
      if (v && window.CM6) { window.CM6.redo(v); v.focus(); paintWordCount(); }
      flashStatus("已重做", "ok");
    });
  });
  $$("#btnSave, .js-save").forEach(function (b) {
    b.addEventListener("click", saveNow);
  });

  /* 另存为：桌面壳走原生保存对话框，浏览器 / --serve-only 退回手输路径 */
  var fd = $("#fileDialog");
  var fdMode = "open";

  function currentTabName() {
    var cur = $("#view-daily .tab.on");
    return cur ? cur.textContent.replace("×", "").trim() : "";
  }

  function doSaveAs(path) {
    if (!window.WSAPI || !window.WSAPI.available) {
      flashStatus("未连接本地服务，无法另存", "err");
      return;
    }
    if (!cmDaily) return;
    var text = cmDaily.state.doc.toString();
    flashStatus("正在另存…", "warn");
    window.WSAPI.saveas(path, text).then(function (r) {
      if (!r || !r.ok) throw new Error((r && r.error) || "另存失败");
      currentDoc = r.path;
      var curTab = $("#view-daily .tab.on");
      if (curTab) { curTab.__path = r.path; curTab.__doc = text; }
      renameCurrentTab(r.name);
      dirty = false;
      clearAutosave();
      setSaveState("已保存 " + r.time);
      $("#wintitle").textContent = "日常 · " + r.name;
      $("#stRight").textContent = r.time;
      loadStats();
      flashStatus("已另存为 " + r.path, "ok");
    }).catch(function (e) {
      flashStatus("另存失败：" + e.message, "err");
    });
  }

  function openFileDialog(mode) {
    closeFileMenu();
    if (mode === "saveas" && window.pywebview && window.pywebview.api &&
        window.pywebview.api.pick_save) {
      var suggested = currentTabName() || "未命名.txt";
      if (!/\.(txt|md)$/i.test(suggested)) suggested += ".txt";
      window.pywebview.api.pick_save(suggested).then(function (p) {
        if (p) doSaveAs(p);
      }).catch(function () {
        openFileDialogFallback(mode);
      });
      return;
    }
    openFileDialogFallback(mode);
  }

  function openFileDialogFallback(mode) {
    fdMode = mode;
    $("#fdTitle").textContent = mode === "saveas" ? "另存为" : "打开文件";
    $("#fdNote").textContent = mode === "saveas"
      ? "填完整路径（含盘符）。保存后会写入磁盘，并成为当前正在编辑的文件。"
      : "原型：模拟系统文件对话框，确认后只改界面。";
    $("#fdName").value = mode === "saveas"
      ? (currentDoc || "D:\\aiwriting\\" + (currentTabName() || "未命名.txt"))
      : "Re：无职转生 作者：乱崎 .txt";
    fd.hidden = false;
  }

  $("#fdCancel").addEventListener("click", function () { fd.hidden = true; });
  fd.addEventListener("click", function (e) { if (e.target === fd) fd.hidden = true; });
  $$("#fdList .pick").forEach(function (b) {
    b.addEventListener("click", function () { $("#fdName").value = b.dataset.name; });
  });
  $("#fdOk").addEventListener("click", function () {
    var name = ($("#fdName").value || "").trim() || "未命名.txt";
    fd.hidden = true;
    if (fdMode === "open") {
      addTab(name);
      flashStatus("已打开 " + name, "ok");
      return;
    }
    /* 另存为：没写盘符就落在主稿目录 */
    var path = name;
    if (!/^[a-zA-Z]:[\\/]/.test(path) && !/^[\\/]{2}/.test(path)) {
      path = "D:\\aiwriting\\" + path;
    }
    if (!/\.[a-z0-9]+$/i.test(path)) path += ".txt";
    doSaveAs(path);
  });

  /* ---------- 连载模式：收起目录 / 收起仪表 ---------- */
  var serialCols = $("#view-serial .cols");
  $("#btnSerialSide").addEventListener("click", function () {
    var off = serialCols.classList.toggle("collapsed");
    this.classList.toggle("on", off);
    this.title = (off ? "展开目录" : "收起目录") + " (Ctrl+[)";
  });
  $("#btnSerialGauge").addEventListener("click", function () {
    var off = serialCols.classList.toggle("gauge-off");
    this.classList.toggle("on", off);
    this.title = (off ? "展开仪表" : "收起仪表") + " (Ctrl+])";
  });

  /* ---------- 连载底部工具栏已并入页面底部工具条（见文件末尾的 #btnFontCycle） ---------- */

  /* 标签页：切换 / 关闭 / 新建 */
  /* ---------- 日常空态：没有任何标签时显示「新建 / 打开」 ---------- */
  function updateDailyEmpty() {
    var el = $("#dailyEmpty");
    if (!el) return;
    var n = $$("#view-daily .tab:not(.plus)").length;
    el.hidden = n > 0;
    document.body.classList.toggle("no-daily-doc", n === 0);
  }

  function openDailyFile(path) {
    if (!window.WSAPI || !window.WSAPI.available) {
      flashStatus("浏览器模式不能打开本地文件", "warn");
      return;
    }
    window.WSAPI.doc(path).then(function (d) {
      if (!d || !d.ok) throw new Error((d && d.error) || "打不开");
      if (!cmDaily) return;
      currentDoc = d.path;
      setDocText(cmDaily, d.text);
      var name = shortName(d.path);
      /* 已经打开过的文件就切到那个标签，别重复开 */
      var exist = null;
      $$("#view-daily .tab:not(.plus)").forEach(function (x) {
        if (x.__path && x.__path === d.path) exist = x;
      });
      if (exist) {
        exist.__doc = d.text;
        selectTab(exist);
      } else {
        addTab(name, undefined, d.path);
      }
      setSaveState("已打开 " + d.mtime);
      flashStatus("已打开 " + name, "ok");
      updateDailyEmpty();
    }).catch(function (e) {
      flashStatus("打不开：" + e.message, "err");
    });
  }

  /* ---------- 「用写作工作台打开」：启动参数 / 其它实例转交的文件 ---------- */
  function takeOpenRequest() {
    if (!window.WSAPI || !window.WSAPI.available) return;
    window.WSAPI.openFile().then(function (r) {
      if (!r || !r.ok || !r.path) return;
      if (current !== "daily") setMode("daily");
      openDailyFile(r.path);
      flashStatus("已打开：" + r.path, "ok");
    }).catch(function () {});
  }
  setInterval(takeOpenRequest, 1500);

  if ($("#deNew")) {
    $("#deNew").addEventListener("click", function () {
      var n = $$("#view-daily .tab:not(.plus)").length + 1;
      addTab("未命名 " + n + ".txt", "");
      updateDailyEmpty();
    });
  }
  if ($("#deOpen")) {
    $("#deOpen").addEventListener("click", function () {
      if (window.pywebview && window.pywebview.api && window.pywebview.api.pick_file) {
        window.pywebview.api.pick_file().then(function (p) { if (p) openDailyFile(p); });
      } else {
        flashStatus("桌面版才能选文件；浏览器里请用阅读模式的导入", "warn");
      }
    });
  }

  function addTab(name, initialText, path) {
    var tabs = $("#view-daily .tabs");
    var plus = tabs.querySelector(".tab.plus");
    var t = document.createElement("div");
    t.className = "tab enter";
    t.innerHTML = name + ' <span class="x">×</span>';
    /* 每个标签各自记一份正文与文件路径；initialText 省略时取当前编辑器内容 */
    t.__doc = (initialText === undefined)
      ? (cmDaily ? cmDaily.state.doc.toString() : "")
      : String(initialText);
    t.__path = path || "";
    tabs.insertBefore(t, plus);
    bindTab(t);
    selectTab(t);
    setTimeout(function () { t.classList.remove("enter"); }, 260);
    updateDailyEmpty();
    return t;
  }

  function renameCurrentTab(name) {
    var cur = $("#view-daily .tab.on");
    if (cur && cur.childNodes[0]) cur.childNodes[0].nodeValue = name + " ";
  }

  function selectTab(t) {
    /* 切走之前先把当前编辑器里的内容记回上一个标签 */
    var prev = null;
    $$("#view-daily .tab").forEach(function (x) {
      if (x.classList.contains("on")) prev = x;
    });
    if (prev && prev !== t && cmDaily && prev.__doc !== undefined) {
      prev.__doc = cmDaily.state.doc.toString();
      prev.__path = currentDoc || prev.__path || "";
    }

    $$("#view-daily .tab").forEach(function (x) { x.classList.remove("on"); });
    t.classList.add("on");
    $("#wintitle").textContent = "日常 · " + t.textContent.replace("×", "").trim();

    /* 载入这个标签自己的正文与文件路径 */
    if (cmDaily && t.__doc !== undefined) {
      if (cmDaily.state.doc.toString() !== t.__doc) {
        setDocText(cmDaily, t.__doc);
        dirty = false;
        clearAutosave();
      }
      currentDoc = t.__path || "";
      cmDaily.focus();
      paintWordCount();
    }

    /* 切换标签时正文轻微淡入，跟 Qt 版一样有“换页”的感觉 */
    var ed = $("#view-daily .editor");
    if (ed && typeof ANIM !== "undefined" && !ANIM.reduced()) {
      ed.style.transition = "opacity 120ms ease-out";
      ed.style.opacity = ".55";
      requestAnimationFrame(function () { ed.style.opacity = ""; });
      setTimeout(function () { ed.style.transition = ""; }, 200);
    }
  }

  /* 标签拖拽：Pointer Events + FLIP。
     测量一律用 offsetLeft（布局位置，不受 transform 影响），
     否则动画中的位移会被重复计入，标签会越滑越偏。 */
  var dragTab = null;

  function tabList() {
    return $$("#view-daily .tab:not(.plus)");
  }

  function bindTab(t) {
    t.addEventListener("pointerdown", function (e) {
      if (e.button !== 0) return;
      if (e.target.classList.contains("x")) return;
      if (t.classList.contains("closing")) return;
      dragTab = {
        el: t,
        startX: e.clientX,
        grabX: e.clientX - t.getBoundingClientRect().left,  /* 光标在标签内的偏移，全程不变 */
        tx: 0,                                              /* 当前 transform 位移 */
        active: false
      };
      /* move/up 挂在 document 上：拖动中 DOM 会重排，元素自身的指针事件不可靠 */
      document.addEventListener("pointermove", onTabMove);
      document.addEventListener("pointerup", onTabUp);
      document.addEventListener("pointercancel", onTabUp);
    });

    function onTabMove(e) {
      if (!dragTab || dragTab.el !== t) return;
      if (!dragTab.active) {
        if (Math.abs(e.clientX - dragTab.startX) < 4) return;   /* 小抖动不算拖拽，保留点击 */
        dragTab.active = true;
        t.classList.add("tab-dragging");
        document.body.classList.add("tab-dragging");
      }
      e.preventDefault();

      /* 每一帧都以光标为基准：标签左边缘 = clientX - grabX。
         「布局位置」用当前视觉位置减当前位移求得，不受 offsetParent / 横向滚动影响，
         所以跨过别的标签重排后也不会从手里"溜走"。 */
      var visualLeft = e.clientX - dragTab.grabX;
      var layout = t.getBoundingClientRect().left - (dragTab.tx || 0);
      dragTab.tx = visualLeft - layout;
      t.style.transform = "translateX(" + dragTab.tx + "px)";

      var tabs = $("#view-daily .tabs");
      var contRect = tabs.getBoundingClientRect();
      var pointerX = e.clientX - contRect.left + tabs.scrollLeft;

      /* 目标位置：指针越过某个标签的中线就插到它前面（用布局坐标比较） */
      var list = tabList();
      var others = list.filter(function (x) { return x !== t; });
      var idx = others.length;
      for (var i = 0; i < others.length; i++) {
        if (pointerX < others[i].offsetLeft + others[i].offsetWidth / 2) {
          idx = i;
          break;
        }
      }
      if (idx === list.indexOf(t)) return;

      /* FLIP：先记下其它标签的布局位置 */
      var before = others.map(function (x) {
        return { el: x, left: x.offsetLeft };
      });

      tabs.insertBefore(t, others[idx] || tabs.querySelector(".tab.plus"));

      /* 重排后立刻按同一个光标基准重算，保证贴着手 */
      layout = t.getBoundingClientRect().left - (dragTab.tx || 0);
      dragTab.tx = visualLeft - layout;
      t.style.transform = "translateX(" + dragTab.tx + "px)";

      /* 其它标签从旧布局位置滑到新布局位置 */
      before.forEach(function (b) {
        var d = b.left - b.el.offsetLeft;
        if (!d) {
          b.el.style.transform = "";
          return;
        }
        b.el.style.transition = "none";
        b.el.style.transform = "translateX(" + d + "px)";
        requestAnimationFrame(function () {
          b.el.style.transition = "transform 180ms cubic-bezier(.16,1,.3,1)";
          b.el.style.transform = "";
        });
      });
    }

    function onTabUp() {
      document.removeEventListener("pointermove", onTabMove);
      document.removeEventListener("pointerup", onTabUp);
      document.removeEventListener("pointercancel", onTabUp);
      if (!dragTab || dragTab.el !== t) return;
      var wasActive = dragTab.active;
      dragTab = null;
      if (!wasActive) return;
      t.classList.remove("tab-dragging");
      document.body.classList.remove("tab-dragging");
      /* 松手后平滑落位 */
      t.style.transition = "transform 180ms cubic-bezier(.16,1,.3,1)";
      t.style.transform = "";
      setTimeout(function () {
        t.style.transition = "";
        /* 兜底：动画结束后不允许任何标签残留位移 */
        tabList().forEach(function (el) { el.style.transform = ""; });
      }, 200);
    }

    t.addEventListener("click", function (e) {
      if (e.target.classList.contains("x")) {
        var wasOn = t.classList.contains("on");
        if (t.classList.contains("closing")) return;
        t.classList.add("closing");
        setTimeout(function () {
          t.remove();
          var rest = $$("#view-daily .tab:not(.plus)");
          if (wasOn) {
            if (rest.length) selectTab(rest[rest.length - 1]);
            else {
              $("#wintitle").textContent = titles.daily;
              currentDoc = "";        /* 没有标签了，别让保存写回上一份文件 */
            }
          }
          updateDailyEmpty();
        }, 140);
        return;
      }
      selectTab(t);
    });
  }
  $$("#view-daily .tab").forEach(function (t) {
    if (t.classList.contains("plus")) {
      /* 加号：新建一个空白标签页 */
      t.addEventListener("click", function () {
        var n = $$("#view-daily .tab:not(.plus)").length + 1;
        addTab("未命名 " + n + ".txt", "");
        flashStatus("新建空白文件", "ok");
      });
      return;
    }
    bindTab(t);
  });

  /* 文件菜单项 */
  fileMenu.addEventListener("click", function (e) {
    var b = e.target.closest("[data-act]");
    if (!b) return;
    var act = b.dataset.act;
    closeFileMenu();
    if (act === "new") {
      addTab("未命名 " + ($$("#view-daily .tab").length) + ".txt");
      flashStatus("新建文件", "ok");
    } else if (act === "open") {
      openFileDialog("open");
    } else if (act === "save") {
      saveNow();
    } else if (act === "saveas") {
      openFileDialog("saveas");
    } else if (act === "export") {
      flashStatus("已导出为 txt", "ok");
    } else if (act === "recent") {
      openFileDialog("open");
    }
  });

  /* 快捷键：Ctrl+S / Ctrl+Shift+S / Ctrl+O / Ctrl+N / Ctrl+Z / Ctrl+Y */
  document.addEventListener("keydown", function (e) {
    if (!e.ctrlKey) return;
    var k = (e.key || "").toLowerCase();
    if (e.key === "[") { e.preventDefault(); $("#btnSerialSide").click(); return; }
    if (e.key === "]") { e.preventDefault(); $("#btnSerialGauge").click(); return; }
    if (k === "s" && e.shiftKey) { e.preventDefault(); openFileDialog("saveas"); return; }
    if (k === "s") { e.preventDefault(); saveNow(); return; }
    if (k === "o") { e.preventDefault(); openFileDialog("open"); return; }
    if (k === "n") { e.preventDefault(); addTab("未命名.txt"); return; }
    /* Ctrl+Z / Ctrl+Y 交给 CodeMirror 自己处理，不在这里拦 */
  });
  /* ================================================================
     底部工具条：A 按钮循环正文字号 16 / 18 / 20 / 22
     ================================================================ */
  var fontSizes = [16, 18, 20, 22];
  var fontIdx = 1;

  $("#btnFontCycle").addEventListener("click", function () {
    fontIdx = (fontIdx + 1) % fontSizes.length;
    var v = fontSizes[fontIdx];
    $$(".editor").forEach(function (e) { e.style.fontSize = v + "px"; });
    var slider = $("#setFontSize");
    if (slider) {
      slider.value = v;
      $("#setFontSizeVal").textContent = v;
    }
    flashStatus("正文字号 " + v + "px", "ok");
  });

  /* ================================================================
     连载项目库：与阅读书库是两套数据（阅读=导入的 txt，连载=写作项目）
     ================================================================ */
  var projects = [
    { id: 1, title: "无职转生", sub: "同人 · 卷三", ch: 42, done: 12, words: "18.6 万", c1: "#2b3a67", c2: "#1b2233" },
    { id: 2, title: "Re：无职转生", sub: "回溯篇", ch: 12, done: 5, words: "2.9 万", c1: "#3a2f5e", c2: "#201a33" },
    { id: 3, title: "讨论要点总纲", sub: "设定集", ch: 8, done: 3, words: "7.7 千", c1: "#274a3d", c2: "#16261f" },
    { id: 4, title: "1114 原稿", sub: "草稿", ch: 5, done: 5, words: "1.8 千", c1: "#4a3a2a", c2: "#241d15" }
  ];
  var nextProjectId = 5;
  var serialGrid = $("#serialGrid");
  var serialProject = null;
  var serialChapter = 0;

  /* 后端项目 → 卡片数据（id 用目录路径，保证能在磁盘上定位） */
  function mapProject(p) {
    var c = coverFor(p.dir || p.title);
    return {
      id: p.dir, dir: p.dir, title: p.title, sub: "连载项目",
      ch: p.chapters, done: p.done, words: fmtWords(p.chars),
      c1: c[0], c2: c[1], real: true,
      cover: p.cover
        ? "/api/project/cover?dir=" + encodeURIComponent(p.dir) + "&v=" + encodeURIComponent(p.cover)
        : ""
    };
  }

  function loadProjects() {
    if (!window.WSAPI || !window.WSAPI.available) return;
    window.WSAPI.projects().then(function (r) {
      if (!r || !r.ok) return;
      projects = (r.items || []).map(mapProject);
      renderSerialLibrary($("#serialSearch").value);
      if (!projects.length && serialGrid) {
        serialGrid.innerHTML = '<div class="libempty">还没有项目，点右上角「＋ 新建项目」</div>';
        var cnt0 = $("#serialCount");
        if (cnt0) cnt0.textContent = "0 个";
      }
    }).catch(function () {});
  }

  /* 用真实章节目录重建左侧章节列表 */
  /* 卷折叠状态（内存里记，重新打开界面保留） */
  var collapsedVols = {};
  /* 正在拖拽的章节序号（−1 = 没在拖） */
  var dragChapIdx = -1;

  function renderSerialChapters(titles, cur, volumes) {
    var box = $("#serialList");
    if (!box) return;
    serialChapter = cur || 0;
    volumes = volumes || [];

    var html = "";
    var lastVol = null;
    titles.forEach(function (t, i) {
      var v = volumes[i] || "";
      if (v !== lastVol) {
        var folded = !!collapsedVols[v];
        html += '<button class="vol vtoggle" data-vol="' + esc(v) + '">' +
          '<span class="vcaret">' + (folded ? "▸" : "▾") + "</span>" +
          (v ? esc(v) : "未分卷") + "</button>";
        lastVol = v;
      }
      html += '<div class="citem' + (i === serialChapter ? " on" : "") + '" data-i="' + i + '"' +
        ' draggable="true"' +
        (collapsedVols[v] ? " hidden" : "") + ">" +
        '<span class="cnum">' + String(i + 1).padStart(3, "0") + '</span>' +
        '<span class="cname">' + esc(t) + '</span>' +
        '<span class="cops">' +
          '<button data-op="up" title="上移">↑</button>' +
          '<button data-op="down" title="下移">↓</button>' +
          '<button data-op="del" title="删除到回收">✕</button>' +
        '</span></div>';
    });
    box.innerHTML = html;

    /* 点卷标题折叠 / 展开这一卷 */
    $$(".vtoggle", box).forEach(function (el) {
      el.addEventListener("click", function (e) {
        e.stopPropagation();
        var key = el.dataset.vol || "";
        collapsedVols[key] = !collapsedVols[key];
        renderSerialChapters(titles, serialChapter, volumes);
      });
    });

    $$(".citem", box).forEach(function (el) {
      /* 拖拽排序（↑↓ 按钮和右键菜单仍保留，作为兜底） */
      el.addEventListener("dragstart", function (e) {
        if (!serialProject || !serialProject.dir) {
          e.preventDefault();
          return;
        }
        dragChapIdx = Number(el.dataset.i);
        el.classList.add("dragging");
        try {
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", "chapter");
        } catch (err) { /* 忽略 */ }
      });

      el.addEventListener("dragend", function () {
        el.classList.remove("dragging");
        $$(".citem", box).forEach(function (x) {
          x.classList.remove("dropbefore", "dropafter");
        });
        dragChapIdx = -1;
      });

      el.addEventListener("dragover", function (e) {
        if (dragChapIdx < 0 || Number(el.dataset.i) === dragChapIdx) return;
        e.preventDefault();
        try { e.dataTransfer.dropEffect = "move"; } catch (err) { /* 忽略 */ }
        var r = el.getBoundingClientRect();
        var after = e.clientY > r.top + r.height / 2;
        el.classList.toggle("dropafter", after);
        el.classList.toggle("dropbefore", !after);
      });

      el.addEventListener("dragleave", function () {
        el.classList.remove("dropbefore", "dropafter");
      });

      el.addEventListener("drop", function (e) {
        e.preventDefault();
        if (dragChapIdx < 0) return;
        var from = dragChapIdx;
        var target = Number(el.dataset.i);
        var after = el.classList.contains("dropafter");
        el.classList.remove("dropbefore", "dropafter");
        if (target === from) return;
        /* 目标位置换算成「取出源项之后」的下标 */
        var inB = target > from ? target - 1 : target;
        var to = after ? inB + 1 : inB;
        if (to === from) return;
        moveChapterTo(from, to);
      });

      el.addEventListener("click", function (e) {
        var op = e.target.closest("[data-op]");
        if (op) {
          e.stopPropagation();
          var idx = Number(el.dataset.i);
          if (op.dataset.op === "del") doDeleteChapter(idx);
          else doMoveChapter(idx, op.dataset.op === "up" ? -1 : 1);
          return;
        }
        serialChapter = Number(el.dataset.i);
        $$(".citem", box).forEach(function (x) { x.classList.toggle("on", x === el); });
        loadSerialChapter();
      });
    });
  }

  /* 章节操作后统一重新拉一次目录（带卷信息） */
  function reloadSerialChapters(index) {
    if (!serialProject || !serialProject.dir) return;
    window.WSAPI.project(serialProject.dir, index || 0).then(function (r) {
      if (!r || !r.ok) return;
      renderSerialChapters(r.chapters, r.index, r.volumes || []);
      loadSerialChapter();
    }).catch(function () {});
  }

  function doMoveChapter(index, delta) {
    window.WSAPI.projectMove(serialProject.dir, index, delta).then(function (r) {
      if (!r || !r.ok) throw new Error((r && r.error) || "移动失败");
      reloadSerialChapters(index + delta);
      flashStatus(delta < 0 ? "已上移" : "已下移", "ok");
    }).catch(function (e) {
      flashStatus("移动失败：" + e.message, "err");
    });
  }

  /* 拖拽后按新顺序重排：正文不动，只更新目录与当前章节下标 */
  function moveChapterTo(from, to) {
    if (!serialProject || !serialProject.dir) return;
    var prevTitle = currentChapterTitles()[serialChapter] || "";
    window.WSAPI.projectMoveTo(serialProject.dir, from, to).then(function (r) {
      if (!r || !r.ok) throw new Error((r && r.error) || "排序失败");
      var list = r.chapters || [];
      var cur = list.indexOf(prevTitle);
      if (cur < 0) cur = 0;
      serialChapter = cur;
      renderSerialChapters(list, cur, r.volumes || []);
      flashStatus("已移动到第 " + (r.index + 1) + " 章", "ok");
    }).catch(function (e) {
      flashStatus("排序失败：" + e.message, "err");
    });
  }

  function doDeleteChapter(index) {    window.WSAPI.projectDelete(serialProject.dir, index).then(function (r) {
      if (!r || !r.ok) throw new Error((r && r.error) || "删除失败");
      reloadSerialChapters(Math.max(0, index - 1));
      flashStatus("已移到项目里的「回收」目录", "ok");
    }).catch(function (e) {
      flashStatus("删除失败：" + e.message, "err");
    });
  }

  function loadSerialChapter() {
    if (!serialProject || !serialProject.dir || !window.WSAPI || !window.WSAPI.available) return;
    window.WSAPI.project(serialProject.dir, serialChapter).then(function (r) {
      if (!r || !r.ok || !cmSerial) return;
      setDocText(cmSerial, r.text);
      dirty = false;
      clearAutosave();
      setSaveState("已打开 " + r.title);
      $("#wbTitle").textContent = serialProject.title + " · " + r.title;
      $("#wintitle").textContent = "连载 · " + serialProject.title + " · " + r.title;
      paintSerialGauge((r.text || "").replace(/\s/g, "").length);
      paintWordCount();
    }).catch(function () {});
  }

  function projectCardHTML(p) {
    var pct = p.ch ? Math.round((p.done / p.ch) * 100) : 0;
    var inner = p.cover
      ? '<img class="cover-img" src="' + esc(p.cover) + '" alt="">' +
        '<i class="cv-progress" style="width:' + pct + '%"></i>' +
        '<span class="cvhover">继续写 →</span>'
      : '<span class="cv-top">' + esc(p.sub) + '</span>' +
        '<span class="cv-title">' + esc(p.title) + '</span>' +
        '<span class="cv-meta">已写 ' + p.done + ' / ' + p.ch + ' 章</span>' +
        '<i class="cv-progress" style="width:' + pct + '%"></i>' +
        '<span class="cvhover">继续写 →</span>';
    return '<button class="bookcard" data-id="' + esc(String(p.id)) + '" aria-label="打开项目 ' + esc(p.title) + '">' +
      '<span class="cover' + (p.cover ? " has-img" : "") + '" style="--c1:' + p.c1 + ';--c2:' + p.c2 + '">' +
        inner +
      '</span>' +
      '<span class="cardmeta"><b>' + esc(p.title) + '</b>' +
        '<span>连载 ' + pct + '% · ' + p.done + '/' + p.ch + ' 章 · ' + p.words + '字</span></span>' +
    '</button>';
  }

  function renderSerialLibrary(filter) {
    if (!serialGrid) return;
    var kw = (filter || "").trim();
    var list = projects.filter(function (p) {
      return !kw || p.title.indexOf(kw) >= 0 || p.sub.indexOf(kw) >= 0;
    });
    serialGrid.innerHTML = list.length
      ? list.map(projectCardHTML).join("")
      : '<div class="libempty">还没有项目，点右上角「＋ 新建项目」</div>';
    var cnt = $("#serialCount");
    if (cnt) cnt.textContent = list.length + " 个";
    $$(".bookcard", serialGrid).forEach(function (el) {
      el.addEventListener("click", function () { openSerialBook(el.dataset.id); });
    });
  }

  /* ---------- 项目卡右键：更换 / 恢复封面 ---------- */
  var projCtx = $("#projCtx");
  var projCtxDir = "";

  function closeProjCtx() {
    if (!projCtx) return;
    projCtx.classList.remove("open");
    setTimeout(function () {
      if (!projCtx.classList.contains("open")) projCtx.hidden = true;
    }, 140);
  }

  if (projCtx && serialGrid) {
    serialGrid.addEventListener("contextmenu", function (e) {
      var card = e.target.closest(".bookcard");
      if (!card || !window.WSAPI || !window.WSAPI.available) return;
      var hit = null;
      projects.forEach(function (p) { if (String(p.id) === String(card.dataset.id)) hit = p; });
      if (!hit || !hit.real) return;
      e.preventDefault();
      projCtxDir = hit.dir;
      projCtx.style.left = Math.min(e.clientX, window.innerWidth - 200) + "px";
      projCtx.style.top = Math.min(e.clientY, window.innerHeight - 130) + "px";
      projCtx.hidden = false;
      requestAnimationFrame(function () { projCtx.classList.add("open"); });
    });

    document.addEventListener("click", function (e) {
      if (!projCtx || projCtx.hidden) return;
      if (e.target.closest && e.target.closest("#projCtx")) return;
      closeProjCtx();
    });

    projCtx.addEventListener("click", function (e) {
      var b = e.target.closest("[data-act]");
      if (!b) return;
      e.stopPropagation();
      closeProjCtx();
      var proj = null;
      projects.forEach(function (p) { if (p.dir === projCtxDir) proj = p; });
      if (!proj) return;
      var act = b.dataset.act;

      if (act === "cover") {
        if (!(window.pywebview && window.pywebview.api && window.pywebview.api.pick_image)) {
          flashStatus("桌面版才能选择封面图片", "warn");
          return;
        }
        window.pywebview.api.pick_image().then(function (p) {
          if (!p) return null;
          return window.WSAPI.setProjectCover(proj.dir, p);
        }).then(function (r) {
          if (!r) return;
          if (!r.ok) throw new Error(r.error || "设置封面失败");
          proj.cover = r.cover
            ? "/api/project/cover?dir=" + encodeURIComponent(proj.dir) + "&v=" + encodeURIComponent(r.cover)
            : "";
          renderSerialLibrary($("#serialSearch").value);
          flashStatus("封面已更新", "ok");
        }).catch(function (err) {
          flashStatus("设置封面失败：" + err.message, "err");
        });
        return;
      }

      if (act === "cover-reset") {
        window.WSAPI.setProjectCover(proj.dir, "").then(function (r) {
          if (!r || !r.ok) throw new Error((r && r.error) || "恢复默认封面失败");
          proj.cover = "";
          renderSerialLibrary($("#serialSearch").value);
          flashStatus("已恢复默认封面", "ok");
        }).catch(function (err) {
          flashStatus("恢复默认封面失败：" + err.message, "err");
        });
      }
    });
  }

  function openSerialBook(id) {
    var p = null, i;
    for (i = 0; i < projects.length; i++) {
      if (String(projects[i].id) === String(id)) p = projects[i];
    }
    if (!p) return;

    /* 真实项目：先拉 project.json 与最后一章正文（-1 = 最后一章） */
    if (p.real && p.dir && window.WSAPI && window.WSAPI.available) {
      window.WSAPI.project(p.dir).then(function (r) {
        if (!r || !r.ok) {
          flashStatus("打不开项目：" + ((r && r.error) || "未知错误"), "err");
          return;
        }
        serialProject = p;
        serialProject.goal = (r.project && r.project.goal) || 3000;
        renderSerialChapters(r.chapters, r.index, r.volumes || []);
        loadSerialChapter();
        showSerialEditor(p);
      }).catch(function (e) {
        flashStatus("打不开项目：" + e.message, "err");
      });
      return;
    }

    serialProject = p;
    /* 演示项目也按标题重建章节列表，保证点击有选中态 */
    var demoTitles = [];
    $$("#serialList .citem").forEach(function (el) {
      var t = el.querySelector(".ct");
      demoTitles.push(t ? t.textContent : "");
    });
    if (demoTitles.length) renderSerialChapters(demoTitles, 0, []);
    showSerialEditor(p);
  }

  /* ---------- 每日字数统计：侧栏今日卡 + 连载仪表 + 7 天柱状图 ---------- */
  var statsToday = 0;

  function loadStats() {
    if (!window.WSAPI || !window.WSAPI.available) return;
    window.WSAPI.stats().then(function (r) {
      if (!r || !r.ok || !r.stats) return;
      var s = r.stats;
      statsToday = s.today || 0;

      if ($("#todayChars")) $("#todayChars").textContent = statsToday.toLocaleString("zh-CN");
      var bar = document.querySelector(".tcbar > i");
      if (bar) bar.style.width = Math.min(100, (statsToday / 12000) * 100).toFixed(1) + "%";

      if ($("#gaugeToday")) $("#gaugeToday").textContent = statsToday.toLocaleString("zh-CN");

      var sparks = $$("#view-serial .spark i");
      var days = s.last7 || [];
      var max = 1;
      days.forEach(function (d) { if ((d.chars || 0) > max) max = d.chars; });
      sparks.forEach(function (el, i) {
        var v = days[i] ? (days[i].chars || 0) : 0;
        el.style.height = Math.max(6, Math.round((v / max) * 100)) + "%";
        el.title = (days[i] ? days[i].date : "") + " · " + v + " 字";
      });
      var label = document.querySelector("#view-serial .spark em");
      if (label) label.textContent = "连更 " + (s.streak || 0) + " 天";
    }).catch(function () {});
  }

  /* 左栏书名 / 统计 / 进度条跟着当前项目走 */
  function paintSerialSide(p) {
    var pct = p.ch ? Math.round((p.done / p.ch) * 100) : 0;
    if ($("#serialBookTitle")) $("#serialBookTitle").textContent = p.title;
    if ($("#serialBookSub")) $("#serialBookSub").textContent = p.ch + " 章 · " + p.words + " 字";
    if ($("#serialBarFill")) $("#serialBarFill").style.width = pct + "%";
    if ($("#serialBarText")) $("#serialBarText").textContent = p.done + " / " + p.ch;
  }

  /* 仪表按当前章节字数实时算，不再用写死的演示数 */
  function paintSerialGauge(chars) {
    var goal = (serialProject && serialProject.goal) || 3000;
    var pct = goal ? Math.min(100, Math.round((chars / goal) * 100)) : 0;
    var bar = $("#gaugeBar");
    if (bar) bar.style.strokeDashoffset = String(Math.round(113 - (113 * pct) / 100));
    if ($("#gaugePct")) $("#gaugePct").textContent = pct + "%";
    /* 「今日已写」由 loadStats() 统一维护（全局统计），这里只更新本章相关 */
    if ($("#gaugeChapter")) {
      $("#gaugeChapter").textContent =
        chars.toLocaleString("zh-CN") + " / " + goal.toLocaleString("zh-CN");
    }
    if ($("#gaugeRemain")) {
      $("#gaugeRemain").textContent = Math.max(0, goal - chars).toLocaleString("zh-CN");
    }
    paintSpeed();
  }

  /* ---------- 打字速度：从本次会话第一次输入开始累计 ---------- */
  /* ---------- 打字速度：最近 60 秒滑动窗口，输入即刷新 ---------- */
  var speedLog = [];                 /* [{ t, n }] 每次输入的净增量 */
  var speedStart = 0;
  var SPEED_WINDOW = 60000;          /* 统计窗口：最近 60 秒 */
  var speedPaintTimer = 0;

  function trackTyping(u) {
    if (loadingDoc) return;          /* 打开文件 / 切章节不算打字 */
    var add = 0;
    u.changes.iterChanges(function (fromA, toA, fromB, toB, inserted) {
      add += inserted.length - (toA - fromA);
    });
    if (add <= 0) return;
    var now = Date.now();
    if (!speedStart) speedStart = now;
    speedLog.push({ t: now, n: add });
    if (speedLog.length > 800) speedLog.splice(0, speedLog.length - 800);
    /* 打字时立即刷新（防抖 400ms），不用等定时器 */
    clearTimeout(speedPaintTimer);
    speedPaintTimer = setTimeout(paintSpeed, 400);
  }

  function paintSpeed() {
    var el = $("#gaugeSpeed");
    if (!el) return;
    var now = Date.now();
    while (speedLog.length && now - speedLog[0].t > SPEED_WINDOW) speedLog.shift();

    var chars = 0;
    for (var i = 0; i < speedLog.length; i++) chars += speedLog[i].n;

    if (!speedStart || !chars) {
      el.textContent = (speedStart && now - speedStart < SPEED_WINDOW) ? "…" : "—";
      return;
    }
    /* 窗口内从最早一次输入算到现在；不足 1.5 秒按 1.5 秒算，避免刚敲两个字就爆表 */
    var firstT = speedLog.length ? speedLog[0].t : now;
    var dur = Math.max(1500, now - firstT);
    el.textContent = Math.round(chars / dur * 3600000).toLocaleString("zh-CN") + " 字/时";
  }
  setInterval(paintSpeed, 1000);

  /* 程序性整篇替换（打开文件 / 切标签 / 切章节）不算打字速度 */
  var loadingDoc = false;

  function setDocText(view, text) {
    if (!view) return;
    loadingDoc = true;
    try {
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: text },
        selection: { anchor: 0 }
      });
    } finally {
      loadingDoc = false;
    }
    /* 整篇替换后直接以新文本为准，别沿用增量结果 */
    wordCounts.set(view, nonWsLen(text));
  }

  /* 每日统计：侧栏「今日」卡 + 仪表「今日已写」+ 近 7 天柱状图 */
  function paintStats(s) {
    if (!s) return;
    var today = Number(s.today) || 0;
    var goal = 12000;
    if ($("#todayChars")) $("#todayChars").textContent = today.toLocaleString("zh-CN");
    if ($("#todayBar")) {
      $("#todayBar").style.width = Math.min(100, (today / goal) * 100).toFixed(1) + "%";
    }
    if ($("#gaugeToday")) $("#gaugeToday").textContent = today.toLocaleString("zh-CN");

    var days = (s.last7 || []).map(function (d) { return Number(d.chars) || 0; });
    var max = Math.max.apply(null, days.concat([1]));
    var bars = $("#sparkBars");
    if (bars) {
      bars.innerHTML = days.map(function (v) {
        return '<i style="height:' + Math.max(6, Math.round((v / max) * 100)) + '%"></i>';
      }).join("") +
        '<em id="streakText">' +
        ((s.streak || 0) > 0 ? ("连更 " + s.streak + " 天") : "今天还没写") +
        "</em>";
    }
  }

  function loadStats() {
    if (!window.WSAPI || !window.WSAPI.available) return;
    window.WSAPI.stats().then(function (r) {
      if (r && r.ok) paintStats(r.stats);
    }).catch(function () {});
  }

  function showSerialEditor(p) {
    $("#wbTitle").textContent = p.title;
    $("#wbMeta").textContent =
      "已写 " + p.done + "/" + p.ch + " 章 · " + p.words + " 字";
    paintSerialSide(p);
    $("#serialLibrary").hidden = true;
    $("#serialEditor").hidden = false;
    document.body.classList.add("writing-serial");   /* 底部工具条只在这里出现 */
    /* 进入项目默认：目录展开、仪表收起 */
    serialCols.classList.remove("collapsed");
    serialCols.classList.add("gauge-off");
    $("#btnSerialSide").classList.remove("on");
    $("#btnSerialSide").title = "收起目录 (Ctrl+[)";
    $("#btnSerialGauge").classList.add("on");
    $("#btnSerialGauge").title = "展开仪表 (Ctrl+])";
    $("#wintitle").textContent = "连载 · " + p.title;
    ANIM.listIn($("#serialList"), ".citem");
  }

  function backToSerialLibrary() {
    $("#serialEditor").hidden = true;
    $("#serialLibrary").hidden = false;
    document.body.classList.remove("writing-serial");
    $("#wintitle").textContent = "连载 · 项目库";
  }

  $("#btnSerialBack").addEventListener("click", backToSerialLibrary);
  var serialSearch = $("#serialSearch");
  if (serialSearch) {
    serialSearch.addEventListener("input", function () { renderSerialLibrary(this.value); });
  }

  /* 新建项目 */
  var pd = $("#projectDialog");
  $("#btnNewProject").addEventListener("click", function () {
    $("#pdName").value = "未命名新书";
    pd.hidden = false;
    $("#pdName").focus();
    $("#pdName").select();
  });
  $("#pdCancel").addEventListener("click", function () { pd.hidden = true; });
  pd.addEventListener("click", function (e) { if (e.target === pd) pd.hidden = true; });

  $("#pdOk").addEventListener("click", function () {
    var name = ($("#pdName").value || "").trim() || "未命名新书";
    var goal = Number($("#pdGoal").value) || 3000;

    /* 有本地服务：真的在磁盘上建项目目录 */
    if (window.WSAPI && window.WSAPI.available) {
      flashStatus("正在创建项目…", "warn");
      window.WSAPI.createProject(name, goal).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.error) || "创建失败");
        pd.hidden = true;
        flashStatus("已创建项目：" + name, "ok");
        return window.WSAPI.projects();
      }).then(function (r2) {
        if (!r2 || !r2.ok) return;
        projects = r2.items.map(mapProject);
        renderSerialLibrary($("#serialSearch").value);
        var hit = projects.filter(function (x) { return x.title === name; })[0] || projects[0];
        if (hit) openSerialBook(hit.id);
      }).catch(function (e) {
        flashStatus("创建失败：" + e.message, "err");
      });
      return;
    }

    /* 浏览器演示：只建内存卡片 */
    var c = coverFor(name + Date.now());
    var p = {
      id: nextProjectId++, title: name, sub: "新项目",
      ch: 1, done: 0, words: "0", c1: c[0], c2: c[1]
    };
    projects.unshift(p);
    renderSerialLibrary($("#serialSearch").value);
    pd.hidden = true;
    openSerialBook(p.id);
    flashStatus("已创建项目：" + name, "ok");
  });

  /* ---------- 通用确认弹层 ---------- */
  function askConfirm(title, note) {
    return new Promise(function (resolve) {
      var box = $("#confirmPrompt");
      if (!box) { resolve(false); return; }
      $("#cfTitle").textContent = title;
      $("#cfNote").textContent = note || "";
      box.hidden = false;
      function cleanup() {
        box.hidden = true;
        $("#cfOk").removeEventListener("click", onOk);
        $("#cfCancel").removeEventListener("click", onCancel);
      }
      function onOk() { cleanup(); resolve(true); }
      function onCancel() { cleanup(); resolve(false); }
      $("#cfOk").addEventListener("click", onOk);
      $("#cfCancel").addEventListener("click", onCancel);
    });
  }

  /* ---------- 通用输入弹层（新建 / 重命名章节） ---------- */
  function askText(title, value) {
    return new Promise(function (resolve) {
      var box = $("#textPrompt");
      if (!box) { resolve(null); return; }
      $("#tpTitle").textContent = title;
      $("#tpInput").value = value || "";
      box.hidden = false;
      $("#tpInput").focus();
      $("#tpInput").select();

      function cleanup() {
        box.hidden = true;
        $("#tpOk").removeEventListener("click", onOk);
        $("#tpCancel").removeEventListener("click", onCancel);
      }
      function onOk() {
        var v = ($("#tpInput").value || "").trim();
        cleanup();
        resolve(v || null);
      }
      function onCancel() { cleanup(); resolve(null); }
      $("#tpOk").addEventListener("click", onOk);
      $("#tpCancel").addEventListener("click", onCancel);
    });
  }

  function currentChapterTitles() {
    var out = [];
    $$("#serialList .citem").forEach(function (x) {
      var n = x.querySelector(".cname");
      out.push(n ? n.textContent : "");
    });
    return out;
  }

  /* ---------- 连载：新建 / 导出整本 ---------- */
  /* ---------- 新建：先选「新建卷 / 新建章节」 ---------- */
  var serialNewMenu = $("#serialNewMenu");

  function closeSerialNewMenu() {
    if (!serialNewMenu) return;
    serialNewMenu.classList.remove("open");
    setTimeout(function () {
      if (!serialNewMenu.classList.contains("open")) serialNewMenu.hidden = true;
    }, 140);
  }

  $("#btnNewChapter").addEventListener("click", function (e) {
    e.stopPropagation();
    if (!serialProject || !serialProject.dir) {
      flashStatus("先进一个项目", "warn");
      return;
    }
    var r = e.currentTarget.getBoundingClientRect();
    serialNewMenu.style.left = Math.min(r.left, window.innerWidth - 190) + "px";
    serialNewMenu.style.top = "auto";
    serialNewMenu.style.bottom = (window.innerHeight - r.top + 6) + "px";
    serialNewMenu.hidden = false;
    requestAnimationFrame(function () { serialNewMenu.classList.add("open"); });
  });

  document.addEventListener("click", function (e) {
    if (!serialNewMenu || serialNewMenu.hidden) return;
    if (e.target.closest && e.target.closest("#serialNewMenu")) return;
    closeSerialNewMenu();
  });

  serialNewMenu.addEventListener("click", function (e) {
    var b = e.target.closest("[data-act]");
    if (!b) return;
    e.stopPropagation();
    closeSerialNewMenu();
    if (!serialProject || !serialProject.dir) return;

    var asVolume = b.dataset.act === "volume";
    askText(asVolume ? "新卷名称（例如：第七卷 青年期 「xxx篇」）"
                     : "新章节名称（留空自动编号）", "").then(function (name) {
      if (name === null) return;
      if (asVolume && !name) {
        flashStatus("卷名不能为空", "warn");
        return;
      }
      /* 新建卷：卷名写进 volume，章节名固定「卷首」 */
      var chapName = asVolume ? "卷首" : name;
      var volName = asVolume ? name : "";
      return window.WSAPI.projectAppend(serialProject.dir, chapName, volName).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.error) || "新建失败");
        renderSerialChapters(r.chapters, r.index, r.volumes || []);
        loadSerialChapter();
        flashStatus((asVolume ? "已新建卷：" : "已新建：") + (asVolume ? volName : r.title), "ok");
      });
    }).catch(function (e) {
      flashStatus("新建失败：" + e.message, "err");
    });
  });

  var exportMenu = $("#exportMenu");

  /* 「覆盖上次导出」：每个项目记住最近一次导出的路径与范围 */
  var EXPORT_KEY = "ws.lastExport";

  function readExportMap() {
    try {
      var m = JSON.parse(localStorage.getItem(EXPORT_KEY) || "{}");
      return m && typeof m === "object" ? m : {};
    } catch (e) {
      return {};
    }
  }

  function lastExport(dir) {
    return readExportMap()[String(dir || "")] || null;
  }

  function rememberExport(dir, index, path) {
    try {
      var m = readExportMap();
      m[String(dir || "")] = { path: path, index: (index === undefined ? null : index) };
      localStorage.setItem(EXPORT_KEY, JSON.stringify(m));
    } catch (e) { /* 隐私模式等场景静默 */ }
  }

  function shortExportName(p) {
    var s = String(p || "").split("\\").pop();
    return s.length > 22 ? s.slice(0, 20) + "…" : s;
  }

  function refreshOverwriteItem() {
    var btn = $("#expOverwrite");
    if (!btn) return;
    var rec = serialProject && serialProject.dir ? lastExport(serialProject.dir) : null;
    btn.disabled = !rec || !rec.path;
    btn.title = rec && rec.path ? rec.path : "这次运行还没导出过";
    btn.textContent = rec && rec.path
      ? "覆盖上次导出（" + shortExportName(rec.path) + "）"
      : "覆盖上次导出";
  }

  function closeExportMenu() {
    exportMenu.classList.remove("open");
    setTimeout(function () {
      if (!exportMenu.classList.contains("open")) exportMenu.hidden = true;
    }, 140);
  }

  function runExport(index, opts) {
    var label = index === undefined ? "整本" : "本章";
    return window.WSAPI.exportBook(serialProject.dir, index, opts).then(function (r) {
      if (!r || !r.ok) throw new Error((r && r.error) || "导出失败");
      rememberExport(serialProject.dir, index, r.path);
      flashStatus((r.overwritten ? "已覆盖上次导出：" : "已导出" + label + "：") + r.path, "ok");
      return r;
    });
  }

  $("#btnExportChapter").addEventListener("click", function (e) {
    if (!serialProject || !serialProject.dir) {
      flashStatus("先进一个项目", "warn");
      return;
    }
    refreshOverwriteItem();
    var r = e.currentTarget.getBoundingClientRect();
    exportMenu.style.left = Math.min(r.left, window.innerWidth - 260) + "px";
    exportMenu.style.top = "auto";
    exportMenu.style.bottom = (window.innerHeight - r.top + 6) + "px";
    exportMenu.hidden = false;
    requestAnimationFrame(function () { exportMenu.classList.add("open"); });
    e.stopPropagation();
  });

  document.addEventListener("click", function () {
    if (exportMenu && !exportMenu.hidden) closeExportMenu();
  });

  exportMenu.addEventListener("click", function (e) {
    var b = e.target.closest("[data-act]");
    if (!b || b.disabled) return;
    e.stopPropagation();
    closeExportMenu();
    if (!serialProject || !serialProject.dir) return;
    var act = b.dataset.act;

    if (act === "overwrite") {
      var rec = lastExport(serialProject.dir);
      if (!rec || !rec.path) {
        flashStatus("还没导出过，先导出一次", "warn");
        return;
      }
      runExport(rec.index === null ? undefined : rec.index,
                { mode: "overwrite", path: rec.path })
        .catch(function (err) { flashStatus("覆盖失败：" + err.message, "err"); });
      return;
    }

    runExport(act === "chapter" ? serialChapter : undefined)
      .catch(function (err) { flashStatus("导出失败：" + err.message, "err"); });
  });

  /* ---------- 章节右键菜单：重命名 / 删除到回收 / 导出本章 ---------- */
  var serialCtx = $("#serialCtx");
  var ctxIndex = 0;

  $("#serialList").addEventListener("contextmenu", function (e) {
    var item = e.target.closest(".citem");
    if (!item || !serialProject) return;
    e.preventDefault();
    ctxIndex = Number(item.dataset.i || 0);
    serialCtx.style.left = Math.min(e.clientX, window.innerWidth - 170) + "px";
    serialCtx.style.top = Math.min(e.clientY, window.innerHeight - 190) + "px";
    serialCtx.hidden = false;
    requestAnimationFrame(function () { serialCtx.classList.add("open"); });
  });

  document.addEventListener("click", function () {
    if (!serialCtx || serialCtx.hidden) return;
    serialCtx.classList.remove("open");
    setTimeout(function () {
      if (!serialCtx.classList.contains("open")) serialCtx.hidden = true;
    }, 140);
  });

  serialCtx.addEventListener("click", function (e) {
    var b = e.target.closest("[data-act]");
    if (!b) return;
    var act = b.dataset.act;
    serialCtx.hidden = true;
    if (!serialProject || !serialProject.dir) return;
    var titles = currentChapterTitles();

    if (act === "up" || act === "down") {
      window.WSAPI.projectMove(serialProject.dir, ctxIndex, act === "up" ? -1 : 1).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.error) || "移动失败");
        renderSerialChapters(r.chapters, r.index, r.volumes || []);
        loadSerialChapter();
        flashStatus(act === "up" ? "已上移" : "已下移", "ok");
      }).catch(function (err) {
        flashStatus("移动失败：" + err.message, "err");
      });
      return;
    }

    if (act === "rename") {
      askText("重命名章节", titles[ctxIndex] || "").then(function (name) {
        if (!name) return;
        window.WSAPI.projectRename(serialProject.dir, ctxIndex, name).then(function (r) {
          if (!r || !r.ok) throw new Error((r && r.error) || "重命名失败");
          renderSerialChapters(r.chapters, serialChapter, r.volumes || []);
          flashStatus("已重命名为：" + name, "ok");
        }).catch(function (err) {
          flashStatus("重命名失败：" + err.message, "err");
        });
      });
      return;
    }

    if (act === "delete") {
      window.WSAPI.projectDelete(serialProject.dir, ctxIndex).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.error) || "删除失败");
        renderSerialChapters(r.chapters, r.index, r.volumes || []);
        loadSerialChapter();
        flashStatus("已移到项目里的「回收」目录", "ok");
      }).catch(function (err) {
        flashStatus("删除失败：" + err.message, "err");
      });
      return;
    }

    if (act === "export") {
      runExport(ctxIndex).catch(function (err) {
        flashStatus("导出失败：" + err.message, "err");
      });
    }
  });

  /* ================================================================
     设置持久化：主题 / 字号 / 行宽 / 阅读底色 / 上次模式与打开的书
     ================================================================ */
  var SETTINGS_KEY = "ws.settings";
  var bootMode = "restore";

  function collectSettings() {
    return {
      theme: document.body.dataset.theme || "night",
      fontSize: Number(($("#setFontSize") || {}).value) || 18,
      lineWidth: Number(($("#setLineWidth") || {}).value) || 43,
      readBg: $("#readerView") ? ($("#readerView").dataset.bg || "paper") : "paper",
      mode: document.body.dataset.mode || "daily",
      autosaveMs: AUTOSAVE_MS,
      boot: bootMode,
      dailyBlank: !!window.__dailyBlank,
      lastBook: (currentBook && currentBook.path) || "",
      lastProject: (serialProject && serialProject.dir) || "",
      uiZoom: Number(($("#setUiZoom") || {}).value) || 100,
      pageAnim: Number(($("#setPageAnim") || {}).value) || 480,
      lineHeight: Number(($("#readLineHeight") || {}).value) || 1.9,
      libCardSize: Number(($("#libCardSize") || {}).value) || 150,
      serialCardSize: Number(($("#serialCardSize") || {}).value) || 150,
      railWidth: Number(($("#setRailWidth") || {}).value) || 184,
      savedAt: new Date().toISOString()
    };
  }

  function applySettings(s) {
    if (!s || typeof s !== "object") return;
    if (s.theme) applyTheme(s.theme === "dark" ? "night" : s.theme);

    if (s.fontSize) {
      $$(".editor").forEach(function (e) { e.style.fontSize = s.fontSize + "px"; });
      if ($("#setFontSize")) {
        $("#setFontSize").value = s.fontSize;
        $("#setFontSizeVal").textContent = s.fontSize;
      }
    }
    if (s.lineWidth) applyReadWidth(s.lineWidth);
    if (s.readBg && $("#readerView")) $("#readerView").dataset.bg = s.readBg;

    /* 滑块类设置：退出后按上次的值恢复 */
    if (s.uiZoom) {
      document.body.style.zoom = String(s.uiZoom / 100);
      if ($("#setUiZoom")) {
        $("#setUiZoom").value = s.uiZoom;
        $("#setUiZoomVal").textContent = s.uiZoom + "%";
      }
    }
    if (s.pageAnim) {
      document.documentElement.style.setProperty("--t-page", s.pageAnim + "ms");
      if ($("#setPageAnim")) {
        $("#setPageAnim").value = s.pageAnim;
        $("#setPageAnimVal").textContent = s.pageAnim + "ms";
      }
    }
    if (s.lineHeight) {
      document.documentElement.style.setProperty("--read-line-height", String(s.lineHeight));
      if ($("#readLineHeight")) $("#readLineHeight").value = s.lineHeight;
    }
    if (s.libCardSize && $("#thumbgrid")) {
      $("#thumbgrid").style.setProperty("--card-min", s.libCardSize + "px");
      if ($("#libCardSize")) $("#libCardSize").value = s.libCardSize;
    }
    if (s.serialCardSize && $("#serialGrid")) {
      $("#serialGrid").style.setProperty("--card-min", s.serialCardSize + "px");
      if ($("#serialCardSize")) $("#serialCardSize").value = s.serialCardSize;
    }
    if (s.railWidth) {
      document.documentElement.style.setProperty("--rail-w", s.railWidth + "px");
      if ($("#setRailWidth")) {
        $("#setRailWidth").value = s.railWidth;
        $("#setRailWidthVal").textContent = s.railWidth + "px";
      }
    }

    if (s.autosaveMs) {
      AUTOSAVE_MS = Number(s.autosaveMs) || 30000;
      if ($("#setAutoSave")) {
        $("#setAutoSave").value = AUTOSAVE_MS / 1000;
        $("#setAutoSaveVal").textContent = (AUTOSAVE_MS / 1000) + "s";
      }
    }
    if (s.boot) {
      bootMode = s.boot;
      $$("#segBoot .seg-btn").forEach(function (b) {
        b.classList.toggle("on", b.dataset.boot === bootMode);
      });
    }
    if (s.mode && bootMode !== "blank" && typeof setMode === "function") setMode(s.mode);
  }

  function saveSettings() {
    var s = collectSettings();
    if (window.WSAPI && window.WSAPI.available) {
      window.WSAPI.saveSettings(s).catch(function () {});
    }
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch (e) { /* 忽略 */ }
  }

  function loadSettings() {
    function applyLocal() {
      try { applySettings(JSON.parse(localStorage.getItem(SETTINGS_KEY) || "null")); } catch (e) {}
    }
    if (window.WSAPI && window.WSAPI.available) {
      window.WSAPI.settings().then(function (r) {
        if (r && r.ok && r.settings && Object.keys(r.settings).length) applySettings(r.settings);
        else applyLocal();
      }).catch(applyLocal);
      return;
    }
    applyLocal();
  }

  var settingsTimer = 0;
  function scheduleSaveSettings() {
    clearTimeout(settingsTimer);
    settingsTimer = setTimeout(saveSettings, 900);
  }
  document.addEventListener("click", scheduleSaveSettings, true);
  document.addEventListener("input", scheduleSaveSettings, true);

  /* 关窗口时立刻落盘：避免 900ms 防抖还没执行就退出，导致设置丢失 */
  function saveSettingsNow() {
    var s = collectSettings();
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch (e) { /* 忽略 */ }
    if (!(window.WSAPI && window.WSAPI.available)) return;
    try {
      if (navigator.sendBeacon) {
        navigator.sendBeacon("/api/settings",
          new Blob([JSON.stringify(s)], { type: "application/json; charset=utf-8" }));
        return;
      }
    } catch (e) { /* 退回普通请求 */ }
    window.WSAPI.saveSettings(s).catch(function () {});
  }
  window.addEventListener("beforeunload", saveSettingsNow);
  window.addEventListener("pagehide", saveSettingsNow);

  /* ---------- 帮助 / 快捷键 ---------- */
  $("#btnHelp").addEventListener("click", function () {
    var box = $("#helpModal");
    if (!box) return;
    box.hidden = false;
    if (window.WSAPI && window.WSAPI.available) {
      window.WSAPI.health().then(function (h) {
        if (h && h.doc) $("#helpDoc").textContent = h.doc;
      }).catch(function () {});
    }
  });
  $("#helpClose").addEventListener("click", function () {
    $("#helpModal").hidden = true;
  });
  $("#helpModal").addEventListener("click", function (e) {
    if (e.target === $("#helpModal")) $("#helpModal").hidden = true;
  });

  renderSerialLibrary("");
  updateDailyEmpty();

  /* ================================================================
     CodeMirror 6：日常与连载的真实编辑器（M0 技术验证）
     ================================================================ */
  var cmDaily = null;
  var cmSerial = null;

  function currentCM() {
    return document.body.dataset.mode === "serial" ? cmSerial : cmDaily;
  }

  /* 字数统计：缓存 + 增量。主稿有 2.9 MB，每次按键都对全文 toString()+正则
     会产生数 MB 临时字符串，是输入卡顿和渲染进程内存膨胀的主因。 */
  var wordCounts = new WeakMap();

  function nonWsLen(s) {
    return String(s || "").replace(/\s/g, "").length;
  }

  function cmCount(view) {
    if (!view) return 0;
    return nonWsLen(view.state.doc.toString());
  }

  function wordCountOf(view) {
    if (!view) return 0;
    var n = wordCounts.get(view);
    if (n == null) {
      n = cmCount(view);
      wordCounts.set(view, n);
    }
    return n;
  }

  function applyWordDelta(u) {
    var view = u.view;
    if (!view || !u.docChanged) return;
    var delta = 0;
    u.changes.iterChanges(function (fromA, toA, fromB, toB, inserted) {
      delta += nonWsLen(inserted.toString());
      if (toA > fromA) delta -= nonWsLen(u.startState.sliceDoc(fromA, toA));
    });
    wordCounts.set(view, Math.max(0, wordCountOf(view) + delta));
  }

  function paintWordCount() {
    var v = currentCM();
    var st = $("#stLeft");
    if (st && v) st.textContent = wordCountOf(v).toLocaleString("zh-CN") + " 字";
  }

  function makeEditor(hostId, text) {
    var host = $("#" + hostId);
    if (!host || !window.CM6) return null;
    var CM = window.CM6;
    return new CM.EditorView({
      doc: text,
      extensions: [
        CM.basicSetup,
        CM.EditorView.lineWrapping,
        CM.EditorView.updateListener.of(function (u) {
          if (u.docChanged) {
            applyWordDelta(u);
            trackTyping(u);
            paintWordCount();
            markDirty();
          }
        })
      ],
      parent: host
    });
  }

  var DAILY_TEXT = [
    "第一卷 幼年期 「回溯篇」",
    "",
    "序章 「在那之后的几十年」",
    "",
    "「就算吃了败仗，人生还是得继续过下去。」",
    "",
    "眼前是绘画着巨大魔法阵的房间。",
    "",
    "墙壁上乱七八糟的钉了一大堆绘画着草稿的图纸，地上同样是凌乱一片。",
    "",
    "我站在那魔法阵的前方，缓缓闭上眼睛。",
    "",
    "……（CodeMirror 6 已接管这里：试试输入、Ctrl+Z、点底部 A 换字号）"
  ].join("\n");

  var SERIAL_TEXT = [
    "第三卷 · 第七章 启程",
    "",
    "雨水顺着军旗的边角滴下来，落在泥里没有声音。",
    "",
    "我站在队伍最后，看着远处那座还没醒来的城。",
    "",
    "……（写作区 · CodeMirror 6 · 43 字宽）"
  ].join("\n");

  function restore(key, fallback) {
    try {
      var v = localStorage.getItem(key);
      return v == null ? fallback : v;
    } catch (e) {
      return fallback;
    }
  }

  cmDaily = makeEditor("dailyEditor", restore("mn.doc.daily", DAILY_TEXT));
  cmSerial = makeEditor("serialEditorBody", restore("mn.doc.serial", SERIAL_TEXT));
  paintWordCount();

  /* ================================================================
     M1：连上本地服务就打开真实主稿（D:\aiwriting\...），否则用默认样例
     ================================================================ */
  var currentDoc = "";

  /* ---- 自动保存：停手 30 秒后存一份，状态栏给出未保存/保存中的反馈 ---- */
  var AUTOSAVE_MS = 30000;
  var autosaveTimer = 0;
  var dirty = false;

  function setSaveState(text) {
    var sv = $("#stSave");
    if (sv) sv.textContent = text;
  }

  function markDirty() {
    dirty = true;
    setSaveState("未保存");
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(function () {
      if (dirty) saveNow(true);
    }, AUTOSAVE_MS);
  }

  function clearAutosave() {
    clearTimeout(autosaveTimer);
    autosaveTimer = 0;
  }

  function shortName(p) {
    return p ? String(p).split(/[\\/]/).pop() : "";
  }

  function bootDoc() {
    if (!window.WSAPI) return;
    window.WSAPI.health().then(function () {
      window.WSAPI.available = true;
      document.body.classList.add("has-api");
      return window.WSAPI.settings();
    }).then(function (r) {
      var s = (r && r.ok && r.settings) ? r.settings : {};
      var blank = !!s.dailyBlank;
      window.__dailyBlank = blank;      /* 保存设置时保留这个开关 */

      loadLibrary();
      loadProjects();
      loadSettings();
      loadStats();
      loadMusic();

      if (blank) {
        /* 日常区留空：稿子以连载项目的形式保存 */
        if (cmDaily) {
          setDocText(cmDaily, "");
        }
        paintWordCount();
        dirty = false;
        clearAutosave();
        setSaveState("日常区已清空");
        flashStatus("日常区已清空，稿子在连载项目里", "ok");
        return null;
      }
      return window.WSAPI.doc();
    }).then(function (d) {
      if (!d) return;
      if (!d.ok || !cmDaily) return;
      currentDoc = d.path;
      var view = cmDaily;
      setDocText(view, d.text);
      paintWordCount();
      dirty = false;
      clearAutosave();
      $("#wintitle").textContent = "日常 · " + shortName(d.path);
      addTab(shortName(d.path), undefined, d.path);
      setSaveState("已加载 " + d.mtime);
      flashStatus(
        "已打开 " + shortName(d.path) + " · " + d.encoding.toUpperCase() +
        " · " + Math.round(d.size / 1024) + " KB", "ok");
    }).catch(function (e) {
      var hint = (window.WSAPI && window.WSAPI.available)
        ? "主稿读取失败：" + ((e && e.message) || "未知错误")
        : "浏览器模式：未连接本地服务（保存只写浏览器）";
      flashStatus(hint, "warn");
    });
  }

  bootDoc();

  /* 调试钩子：压测脚本用它直接操作编辑器（不影响正常使用） */
  window.__WS_DEBUG__ = { daily: cmDaily, serial: cmSerial, CM6: window.CM6 };

  /* ================================================================
     桌面壳（pywebview）：自绘标题栏 → 最小化 / 最大化 / 关闭 / 拖动
     浏览器里打开时这些按钮不起作用（没有 pywebview.api），保持无害。
     ================================================================ */
  function initShell() {
    if (!window.pywebview || !window.pywebview.api) return;
    document.body.classList.add("app-mode");

    function api() { return window.pywebview.api; }

    document.addEventListener("click", function (e) {
      var b = e.target.closest("[data-win]");
      if (!b) return;
      e.preventDefault();
      var act = b.dataset.win;
      if (act === "min") {
        api().minimize();
      } else if (act === "max") {
        api().toggle_max().then(function (maxed) {
          document.body.classList.toggle("winmax", !!maxed);
        });
      } else if (act === "close") {
        api().close();
      }
    });

    var bar = $("#titlebar");
    if (!bar) return;

    var drag = null;
    var pending = null;
    var raf = 0;

    bar.addEventListener("mousedown", function (e) {
      if (e.button !== 0) return;
      if (e.target.closest("[data-win]")) return;
      api().pos().then(function (p) {
        drag = { px: e.screenX, py: e.screenY, wx: p.x, wy: p.y };
        document.body.classList.add("dragging");
      });
      e.preventDefault();
    });

    window.addEventListener("mousemove", function (e) {
      if (!drag) return;
      pending = { x: drag.wx + (e.screenX - drag.px), y: drag.wy + (e.screenY - drag.py) };
      if (!raf) {
        raf = requestAnimationFrame(function () {
          raf = 0;
          if (pending) api().move(pending.x, pending.y);
          pending = null;
        });
      }
    });

    window.addEventListener("mouseup", function () {
      if (!drag) return;
      drag = null;
      document.body.classList.remove("dragging");
    });

    /* 双击标题栏 = 最大化 / 还原 */
    bar.addEventListener("dblclick", function (e) {
      if (e.target.closest("[data-win]")) return;
      api().toggle_max().then(function (maxed) {
        document.body.classList.toggle("winmax", !!maxed);
      });
    });
  }

  if (window.pywebview && window.pywebview.api) {
    initShell();
  } else {
  /* 桌面壳里 Ctrl+C 偶尔不触发原生复制：有选区时手动复制一次 */
  document.addEventListener("keydown", function (e) {
    if (!(e.ctrlKey || e.metaKey)) return;
    if ((e.key || "").toLowerCase() !== "c") return;
    var sel = window.getSelection();
    if (!sel || !sel.toString()) return;
    try { document.execCommand("copy"); } catch (err) { /* 忽略 */ }
  });

    window.addEventListener("pywebviewready", initShell, { once: true });
  }
  /* ---------- 阅读：右键复制（翻章走底部「上一章 / 下一章」） ---------- */

  /* ---------- 编辑区右键菜单：剪切 / 复制 / 粘贴 / 全选 ---------- */
  var editCtx = $("#editCtx");
  var editSel = { from: 0, to: 0, text: "" };

  function legacyCopy(text) {
    try {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.top = "-1000px";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch (e) {
      return false;
    }
  }

  function writeClipboard(text) {
    if (window.pywebview && window.pywebview.api && window.pywebview.api.clipboard_set) {
      return window.pywebview.api.clipboard_set(text).catch(function () { return legacyCopy(text); });
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).catch(function () { return legacyCopy(text); });
    }
    return Promise.resolve(legacyCopy(text));
  }

  function readClipboard() {
    if (window.pywebview && window.pywebview.api && window.pywebview.api.clipboard_get) {
      return window.pywebview.api.clipboard_get().then(function (t) { return t || ""; });
    }
    if (navigator.clipboard && navigator.clipboard.readText) {
      return navigator.clipboard.readText();
    }
    return Promise.resolve("");
  }

  function closeEditCtx() {
    if (!editCtx) return;
    editCtx.classList.remove("open");
    setTimeout(function () {
      if (!editCtx.classList.contains("open")) editCtx.hidden = true;
    }, 140);
  }

  function openEditCtx(x, y) {
    editCtx.style.left = Math.min(x, window.innerWidth - 200) + "px";
    editCtx.style.top = Math.min(y, window.innerHeight - 180) + "px";
    editCtx.hidden = false;
    requestAnimationFrame(function () { editCtx.classList.add("open"); });
    var has = !!editSel.text;
    $$("#editCtx [data-act='cut'], #editCtx [data-act='copy']").forEach(function (b) {
      b.disabled = !has;
    });
  }

  if (editCtx) {
    ["#dailyEditor", "#serialEditorBody"].forEach(function (sel) {
      var host = $(sel);
      if (!host) return;
      host.addEventListener("contextmenu", function (e) {
        var v = currentCM();
        if (!v) return;
        e.preventDefault();
        var s = v.state.selection.main;
        editSel = { from: s.from, to: s.to, text: v.state.sliceDoc(s.from, s.to) };
        openEditCtx(e.clientX, e.clientY);
      });
    });

    document.addEventListener("click", function (e) {
      if (!editCtx || editCtx.hidden) return;
      if (e.target.closest && e.target.closest("#editCtx")) return;
      closeEditCtx();
    });

    editCtx.addEventListener("click", function (e) {
      var b = e.target.closest("[data-act]");
      if (!b || b.disabled) return;
      e.stopPropagation();
      var act = b.dataset.act;
      closeEditCtx();
      var v = currentCM();
      if (!v) return;

      if (act === "selectall") {
        v.focus();
        v.dispatch({ selection: { anchor: 0, head: v.state.doc.length } });
        return;
      }
      if (act === "copy") {
        if (!editSel.text) return;
        writeClipboard(editSel.text);
        flashStatus("已复制 " + editSel.text.length + " 字", "ok");
        v.focus();
        return;
      }
      if (act === "cut") {
        if (!editSel.text) return;
        writeClipboard(editSel.text);
        v.dispatch({ changes: { from: editSel.from, to: editSel.to, insert: "" } });
        v.focus();
        markDirty();
        flashStatus("已剪切 " + editSel.text.length + " 字", "ok");
        return;
      }
      if (act === "paste") {
        readClipboard().then(function (text) {
          if (!text) { flashStatus("剪贴板是空的", "warn"); return; }
          v.focus();
          v.dispatch(v.state.replaceSelection(text));
          markDirty();
          flashStatus("已粘贴 " + text.length + " 字", "ok");
        }).catch(function () {
          flashStatus("读不到剪贴板", "err");
        });
      }
    });
  }

  var readCtx = $("#readCtx");
  if (readCtx) {
    $("#readerBody").addEventListener("contextmenu", function (e) {
      e.preventDefault();
      readCtx.style.left = Math.min(e.clientX, window.innerWidth - 170) + "px";
      readCtx.style.top = Math.min(e.clientY, window.innerHeight - 120) + "px";
      readCtx.hidden = false;
      requestAnimationFrame(function () { readCtx.classList.add("open"); });
    });
    document.addEventListener("click", function () {
      if (readCtx.hidden) return;
      readCtx.classList.remove("open");
      setTimeout(function () {
        if (!readCtx.classList.contains("open")) readCtx.hidden = true;
      }, 140);
    });
    readCtx.addEventListener("click", function (e) {
      var b = e.target.closest("[data-act]");
      if (!b) return;
      e.stopPropagation();
      readCtx.hidden = true;
      var sel = window.getSelection();
      if (b.dataset.act === "copy") {
        var txt = sel ? sel.toString() : "";
        if (!txt) { flashStatus("先选中要复制的文字", "warn"); return; }
        try {
          document.execCommand("copy");
          flashStatus("已复制 " + txt.length + " 字", "ok");
        } catch (err) {
          flashStatus("复制失败", "err");
        }
      } else if (b.dataset.act === "all") {
        var range = document.createRange();
        range.selectNodeContents($("#rtext"));
        sel.removeAllRanges();
        sel.addRange(range);
      }
    });
  }

  /* ================================================================
     滑块：界面缩放 / 翻页时长 / 行距 / 书卡大小 / 自动保存
     值存 localStorage，重启后保留
     ================================================================ */
  function lsGet(key, fallback) {
    try {
      var v = localStorage.getItem(key);
      return v == null ? fallback : v;
    } catch (e) {
      return fallback;
    }
  }

  function lsSet(key, val) {
    try { localStorage.setItem(key, String(val)); } catch (e) { /* 忽略 */ }
  }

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
    function (v) { document.body.style.zoom = String(v / 100); }, "ws.uiZoom", 100);

  /* 翻页动画时长 */
  bindRange("#setPageAnim", "#setPageAnimVal", function (v) { return v + "ms"; },
    function (v) { document.documentElement.style.setProperty("--t-page", v + "ms"); },
    "ws.pageAnim", 480);

  /* 阅读行距（翻页模式下重新分栏） */
  bindRange("#readLineHeight", null, function (v) { return String(v); },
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
    function (v) { AUTOSAVE_MS = Math.max(5, v) * 1000; }, "ws.autosaveSec", 30);

  /* 侧栏宽度（收起态仍用 --rail-c） */
  bindRange("#setRailWidth", "#setRailWidthVal", function (v) { return v + "px"; },
    function (v) { document.documentElement.style.setProperty("--rail-w", v + "px"); },
    "ws.railWidth", 184);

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
      }).catch(function () {});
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
      a.window_set_rect(p.x, p.y, p.width, p.height).catch(function () {});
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

})();
