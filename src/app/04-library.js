  /* ================================================================
     书库（阅读模式的第一屏）
     结构对齐 MangaNest：库头 + 网格卡片（3:4 封面）+ 列表视图切换。
     原型阶段用内存数据；接后端后换成 GET /api/library。
     ================================================================ */
  var books = [];
  var nextId = 5;
  var grid = $("#thumbgrid");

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
    var isEpub = b.format === "epub" || /\.epub$/i.test(b.path || "");
    var cover = "";
    if (b.cover) {
      /* 自定义封面：带上封面文件名做版本号，换图后立刻生效 */
      cover = "/api/cover?id=" + encodeURIComponent(b.id) + "&v=" + encodeURIComponent(b.cover);
    } else if (isEpub && b.epub_cover) {
      cover = "/api/epub/asset?path=" + encodeURIComponent(b.path) +
        "&href=" + encodeURIComponent(b.epub_cover);
    }
    var kind = isEpub ? ("EPUB" + (b.author ? " · " + b.author : "")) : "本地 txt";
    return {
      id: b.id, path: b.path, title: b.title,
      sub: b.exists ? kind : "文件已丢失",
      isEpub: isEpub,
      author: b.author || "",
      ch: b.chapters, words: fmtWords(b.chars), pct: pct,
      chars: Number(b.chars) || 0,
      mtime: Number(b.mtime) || 0,
      favorite: !!b.favorite,
      tags: Array.isArray(b.tags) ? b.tags.slice() : [],
      note: b.note || "",
      c1: c[0], c2: c[1], real: true,
      cover: cover,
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
        grid.innerHTML = '<div class="libempty">书库是空的，点右上角「＋ 导入书籍」</div>';
        $("#libCount").textContent = "0 本";
      }
    }).catch(wsCatch("app"));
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
    requestAnimationFrame(function () {
      paginate();
      /* 全库结果点开的书：分页完成后再跳到第一处命中 */
      if (pendingFindJump && findMarks.length) {
        pendingFindJump = false;
        readJump(1);
      }
    });
    /* 切章后正文是新建的 DOM，旧的 <mark> 已脱离文档树：
       查找栏还开着就按当前关键词重新算一遍，否则「下一处」会指向幽灵节点 */
    if (fbOpen && isReadMode() && findQuery) refreshFind();
  }

  /* ---------- EPUB：把净化后的章节 HTML 画进阅读器 ---------- */
  var epubRepagTimer = 0;

  function epubRepaginate() {
    if (epubRepagTimer) clearTimeout(epubRepagTimer);
    epubRepagTimer = setTimeout(function () {
      epubRepagTimer = 0;
      if (document.body.classList.contains("read-paged")) paginate();
    }, 80);
  }

  /* 插图尺寸适配：高度跟随阅读区域（扣掉翻章条和留白），窄屏同时受宽度约束，
     保证整张图能完整显示在窗口里，不被分栏或视口裁掉。 */
  function fitEpubImages() {
    var body = $("#readerBody");
    if (!body) return;
    var h = body.clientHeight;
    if (!h) return;
    var nav = document.querySelector(".chapnav");
    var navH = nav ? nav.offsetHeight : 0;
    var paged = document.body.classList.contains("read-paged");
    var reserve = paged ? 96 : 112;
    var maxH = Math.max(120, h - navH - reserve);
    document.documentElement.style.setProperty("--epub-img-max-h", Math.round(maxH) + "px");
  }

  /* ---------- 插图全屏查看（灯箱） ---------- */
  var imgLb = $("#imgLightbox");
  var imgLbImg = $("#imgLbImg");
  var imgLbTimer = 0;

  function openImageLightbox(src, alt) {
    if (!imgLb || !imgLbImg || !src) return;
    clearTimeout(imgLbTimer);
    imgLbImg.src = src;
    imgLbImg.alt = alt || "";
    imgLb.classList.remove("out");
    imgLb.hidden = false;
  }

  function closeImageLightbox(instant) {
    if (!imgLb || imgLb.hidden) return;
    if (instant || (window.ANIM && ANIM.reduced && ANIM.reduced())) {
      clearTimeout(imgLbTimer);
      imgLb.hidden = true;
      imgLb.classList.remove("out");
      imgLbImg.removeAttribute("src");
      return;
    }
    if (imgLb.classList.contains("out")) return;
    imgLb.classList.add("out");
    clearTimeout(imgLbTimer);
    imgLbTimer = setTimeout(function () {
      imgLb.hidden = true;
      imgLb.classList.remove("out");
      imgLbImg.removeAttribute("src");
    }, 180);
  }

  (function bindImageLightbox() {
    if (!imgLb) return;
    imgLb.addEventListener("click", function (e) {
      if (e.target === imgLb) closeImageLightbox();
    });
    if ($("#imgLbClose")) $("#imgLbClose").addEventListener("click", function () {
      closeImageLightbox();
    });
  })();

  function paintEpubChapter(r) {
    var box = $("#rtext");
    var title = $("#rtitle");
    if (!box || !title) return;
    closeImageLightbox(true);
    box.innerHTML = "";
    box.appendChild(title);
    var wrap = document.createElement("div");
    wrap.className = "epub-content";
    wrap.innerHTML = r.chapter_html || "<p>（本章为空）</p>";
    box.appendChild(wrap);
    delete box.dataset.src;
    /* 书内跳章 */
    wrap.querySelectorAll("a.epub-jump").forEach(function (a) {
      a.addEventListener("click", function (e) {
        e.preventDefault();
        var idx = Number(a.dataset.chapter);
        if (isFinite(idx) && idx >= 0 && idx < chapters.length && idx !== chapIdx) {
          chapIdx = idx;
          renderChapter();
        }
      });
    });
    /* 脚注/章内锚点 */
    wrap.querySelectorAll("a.epub-anchor-link").forEach(function (a) {
      a.addEventListener("click", function (e) {
        e.preventDefault();
        var id = decodeURIComponent((a.getAttribute("href") || "").slice(1));
        if (!id) return;
        var nodes = wrap.querySelectorAll("[id]");
        for (var i = 0; i < nodes.length; i++) {
          if (nodes[i].id === id) {
            nodes[i].scrollIntoView({
              block: "center",
              behavior: (window.ANIM && ANIM.reduced && ANIM.reduced()) ? "auto" : "smooth"
            });
            return;
          }
        }
      });
    });
    /* 图片：点击全屏放大；加载完成/失败后翻页模式重新分栏 */
    wrap.querySelectorAll("img").forEach(function (img) {
      img.title = "点击全屏查看";
      img.setAttribute("role", "button");
      img.tabIndex = 0;
      img.addEventListener("click", function (e) {
        e.preventDefault();
        e.stopPropagation();
        openImageLightbox(img.currentSrc || img.src, img.alt || "");
      });
      img.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openImageLightbox(img.currentSrc || img.src, img.alt || "");
        }
      });
      img.addEventListener("load", epubRepaginate);
      img.addEventListener("error", epubRepaginate);
    });
    fitEpubImages();
    requestAnimationFrame(function () {
      paginate();
      if (pendingFindJump && findMarks.length) {
        pendingFindJump = false;
        readJump(1);
      }
    });
    if (fbOpen && isReadMode() && findQuery) refreshFind();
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
    var ratio = (currentBook.progress && currentBook.progress.ratio) || 0;
    window.WSAPI.progress(currentBook.path, chapIdx, ratio, marks).catch(wsCatch("app"));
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
  try { libSort = localStorage.getItem(SORT_KEY) || "time-desc"; } catch (e) { wsLog("app", e); }
  if (!LIB_SORTS[libSort]) libSort = "time-desc";

  function sortBooks(list) {
    var cmp = LIB_SORTS[libSort];
    return cmp ? list.slice().sort(cmp) : list;
  }

  function renderLibrary(filter) {
    var kw = (filter || "").trim();
    var list = books.filter(function (b) {
      if (!kw) return true;
      if (window.wsNameMatch) return window.wsNameMatch((b.title || "") + " " + (b.sub || ""), kw);
      return b.title.indexOf(kw) >= 0 || b.sub.indexOf(kw) >= 0;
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
      var hitsShown = $("#libHits") && !$("#libHits").hidden;
      html = '<div class="libempty">' +
        (kw ? (hitsShown ? "书名没有匹配，正文命中见上方" : "没有匹配的书")
            : "书库是空的，点右上角「＋ 导入书籍」") + "</div>";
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

  function openBook(id, chap) {
    var b = null, i;
    for (i = 0; i < books.length; i++) {
      if (String(books[i].id) === String(id)) b = books[i];
    }
    if (!b) return;

    /* 真实书：先向后端要目录与这一章，再切界面 */
    if (b.real && window.WSAPI && window.WSAPI.available) {
      /* 搜索结果会指定章节；普通点书卡仍从上次进度继续 */
      var start = (chap == null) ? ((b.progress && b.progress.chap) || 0) : chap;
      /* 从上次进度继续时才恢复章内位置；搜索跳章从章首开始 */
      pendingPageRatio = (chap == null && b.progress &&
        typeof b.progress.ratio === "number")
        ? Math.max(0, Math.min(1, b.progress.ratio)) : -1;
      var reqP = b.isEpub
        ? window.WSAPI.epub(b.path, start)
        : window.WSAPI.book(b.path, start);
      reqP.then(function (r) {
        if (!r || !r.ok) {
          flashStatus("打不开：" + ((r && r.error) || "未知错误"), "err");
          return;
        }
        currentBook = b;
        chapters = r.titles || [];
        chapterVols = r.volumes || [];
        chapIdx = r.index || 0;
        bookmarks = new Set((b.bookmarks || []).map(Number));
        renderTree();
        if (b.isEpub) paintEpubChapter(r); else paintText(r.text);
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
    /* 视图动画完成后补一次分页，避免刚进入阅读器时尺寸为 0 导致空白 */
    setTimeout(function () { paginate(); }, 320);
  }

  function backToLibrary() {
    closeImageLightbox(true);
    swapBlocks($("#readerView"), $("#library"));
    $("#wintitle").textContent = titles.read;
    if (window.WSAPI && window.WSAPI.available) loadLibrary();
  }

  $("#btnBack").addEventListener("click", backToLibrary);
  /* ---------- 书库正文搜索：书名过滤 + 后端全文命中 ---------- */
  var libSearchTimer = 0;
  var libSearchSeq = 0;

  function hideLibHits() {
    var box = $("#libHits");
    if (!box) return;
    box.hidden = true;
    box.innerHTML = "";
  }

  function paintLibHits(r) {
    var box = $("#libHits");
    if (!box) return;
    if (!r || !r.ok || !r.items || !r.items.length) {
      hideLibHits();
      return;
    }
    var head = '<div class="lh-head">正文命中 ' + r.total + (r.truncated ? "+" : "") + " 处" +
      (r.items.length < r.total ? "（显示前 " + r.items.length + " 条）" : "") +
      (r.books && r.scanned < r.books
        ? " · 已扫 " + r.scanned + "/" + r.books + " 本，结果可能不全"
        : "") + "</div>";
    box.innerHTML = head + r.items.map(function (it) {
      return '<button class="libhit" data-id="' + esc(String(it.id)) + '" data-i="' + it.index + '">' +
        '<span class="lh-top"><b>' + esc(it.title) + '</b><span>' + esc(it.chapter) + '</span></span>' +
        '<span class="lh-ctx">' + esc(it.before) + '<mark>' + esc(it.hit) + '</mark>' +
        esc(it.after) + '</span></button>';
    }).join("");
    box.hidden = false;
    $$(".libhit", box).forEach(function (el) {
      el.addEventListener("click", function () {
        openBook(el.dataset.id, Number(el.dataset.i));
      });
    });
  }

  function runLibSearch(kw) {
    if (!window.WSAPI || !window.WSAPI.available) return;
    var seq = ++libSearchSeq;
    if (!kw) {
      hideLibHits();
      return;
    }
    var cur = (isReadMode() && currentBook && currentBook.path) ? currentBook.path : "";
    window.WSAPI.searchLibrary(kw, cur).then(function (r) {
      if (seq === libSearchSeq) paintLibHits(r);      /* 只认最后一次请求 */
    }).catch(function () {
      if (seq === libSearchSeq) hideLibHits();
    });
  }

  $("#libSearch").addEventListener("input", function () {
    var kw = this.value;
    renderLibrary(kw);
    if (libSearchTimer) clearTimeout(libSearchTimer);
    libSearchTimer = setTimeout(function () {
      libSearchTimer = 0;
      runLibSearch(kw.trim());
    }, 260);
  });

  var libSortEl = $("#libSort");
  if (libSortEl) {
    libSortEl.value = libSort;
    libSortEl.addEventListener("change", function () {
      libSort = this.value;
      try { localStorage.setItem(SORT_KEY, libSort); } catch (e) { wsLog("app", e); }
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

  /* ---------- 书库右键：喜欢 / 标签 / 批注 / 改名 / 封面 / 移出 ---------- */
  function libAction(book, act) {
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
  }

  if (grid) {
    grid.addEventListener("contextmenu", function (e) {
      var card = e.target.closest(".bookcard");
      if (!card || !window.WSAPI || !window.WSAPI.available) return;
      var hit = null;
      books.forEach(function (x) { if (String(x.id) === String(card.dataset.id)) hit = x; });
      if (!hit || !hit.real) return;
      e.preventDefault();
      openMenu([
        { label: hit.favorite ? "取消喜欢" : "喜欢",
          act: function () { libAction(hit, "favorite"); } },
        { label: "标签…", act: function () { libAction(hit, "tags"); } },
        { label: "批注…", act: function () { libAction(hit, "note"); } },
        { sep: true },
        { label: "重命名…", act: function () { libAction(hit, "rename"); } },
        { label: "更换封面…", act: function () { libAction(hit, "cover"); } },
        { label: "恢复默认封面", act: function () { libAction(hit, "cover-reset"); } },
        { sep: true },
        { label: "移出书库", danger: true,
          act: function () { libAction(hit, "delete"); } }
      ], { x: e.clientX, y: e.clientY });
    });
  }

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
        }).catch(wsCatch("app"));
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


