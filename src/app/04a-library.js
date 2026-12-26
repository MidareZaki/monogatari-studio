  /* ================================================================
     书库（阅读模式的第一屏）
     结构对齐 MangaNest：库头 + 网格卡片（3:4 封面）+ 列表视图切换。
     原型阶段用内存数据；接后端后换成 GET /api/library。
     ================================================================ */
  var books = [];
  var nextId = 5;
  var grid = $("#thumbgrid");

  /* 没有上传封面时的「程序化封面」：12 套底色（亮 / 深 / 点缀色）+ 6 种纹样，按书名哈希分配 */
  var COVERS = [
    ["#2f4278", "#141a30", "#8ea6ff"],
    ["#46356e", "#1c1634", "#c4a6ff"],
    ["#275046", "#0f251f", "#79e0bc"],
    ["#5a3f28", "#261a10", "#f0b376"],
    ["#1f4152", "#0e1f29", "#74c7ef"],
    ["#5a2f42", "#26131d", "#ff9cc0"],
    ["#33443f", "#161e1c", "#9fe0c6"],
    ["#552f2f", "#241212", "#ff9b9b"],
    ["#24504e", "#0f2322", "#7fe1d8"],
    ["#413272", "#18122f", "#b9a3ff"],
    ["#5e4726", "#2a1f10", "#ffcf8a"],
    ["#2f4550", "#151f24", "#a9d6e5"]
  ];
  var COVER_ARTS = 6;

  function coverFor(key) {
    var h = 0, i;
    key = String(key || "");
    for (i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) % 997;
    var pal = COVERS[h % COVERS.length];
    return [pal[0], pal[1], pal[2], Math.floor(h / COVERS.length) % COVER_ARTS];
  }

  /* 默认封面的大号水印字：书名第一个字（跳过空白与开头的标点） */
  function coverMark(title) {
    var t = String(title || "").replace(/^[\s\-_·。，、：:;；!！?？'"“”‘’《》〈〉()（）\[\]【】]+/, "");
    return (t.charAt(0) || "书").toUpperCase();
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
    var kind = isEpub ? ("EPUB" + (b.author ? " · " + b.author : "")) : "本地 TXT";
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
      c1: c[0], c2: c[1], c3: c[2], art: c[3], real: true,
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
        grid.innerHTML = window.emptyHTML({ icon: "book", title: "书架还空着呢", desc: "支持导入 TXT、Markdown 与 EPUB 电子书，放几本进来吧", btnText: "＋ 导入书籍", btnTarget: "#btnImport" });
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
    var curTitle = String(chapters[chapIdx] || "").replace(/\s+/g, "");
    var firstLine = true;
    (text || "").split(/\n/).forEach(function (line) {
      var t = line.trim();
      if (!t) return;
      if (firstLine) {
        firstLine = false;
        if (curTitle && t.replace(/\s+/g, "") === curTitle) return;   /* 章名在标题已显示，正文不再重复 */
      }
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

  /* ---------- 插图全屏查看（灯箱：原位 FLIP 放大 + 缩放拖拽） ---------- */
  var imgLb = $("#imgLightbox");
  var imgLbImg = $("#imgLbImg");
  var imgLbTimer = 0;
  var imgLbSourceEl = null;
  var lbScale = 1, lbTx = 0, lbTy = 0;
  var lbDrag = null, lbJustDragged = false;

  function lbReducedMotion() {
    return document.body.classList.contains("no-anim") ||
      (window.ANIM && ANIM.reduced && ANIM.reduced());
  }

  function applyLbTransform(animate) {
    if (!imgLbImg) return;
    imgLbImg.classList.toggle("zoomed", lbScale > 1.02);
    imgLbImg.style.transition = animate ? "transform 180ms cubic-bezier(.16, 1, .3, 1)" : "none";
    imgLbImg.style.transform = (lbScale === 1 && lbTx === 0 && lbTy === 0)
      ? ""
      : "translate(" + lbTx.toFixed(1) + "px, " + lbTy.toFixed(1) + "px) scale(" + lbScale.toFixed(3) + ")";
  }

  function resetLbTransform() {
    lbScale = 1; lbTx = 0; lbTy = 0;
    if (imgLbImg) {
      imgLbImg.classList.remove("zoomed");
      imgLbImg.style.transition = "";
      imgLbImg.style.transform = "";
      imgLbImg.style.opacity = "";
    }
  }

  function openImageLightbox(src, alt, sourceEl) {
    if (!imgLb || !imgLbImg || !src) return;
    clearTimeout(imgLbTimer);
    imgLbSourceEl = sourceEl || null;
    resetLbTransform();
    imgLb.classList.remove("out", "flip-anim");
    imgLbImg.src = src;
    imgLbImg.alt = alt || "";
    imgLb.hidden = false;

    if (imgLbSourceEl && !lbReducedMotion()) {
      var srcRect = imgLbSourceEl.getBoundingClientRect();
      if (srcRect.width > 4 && srcRect.height > 4) {
        imgLb.classList.add("flip-anim");
        requestAnimationFrame(function () {
          if (imgLb.hidden) return;
          var dstRect = imgLbImg.getBoundingClientRect();
          if (dstRect.width > 4 && dstRect.height > 4) {
            var dx = (srcRect.left + srcRect.width / 2) - (dstRect.left + dstRect.width / 2);
            var dy = (srcRect.top + srcRect.height / 2) - (dstRect.top + dstRect.height / 2);
            var sx = Math.max(0.08, srcRect.width / dstRect.width);
            var sy = Math.max(0.08, srcRect.height / dstRect.height);
            imgLbImg.style.transition = "none";
            imgLbImg.style.transform = "translate(" + dx.toFixed(1) + "px, " + dy.toFixed(1) + "px) scale(" + sx.toFixed(3) + ", " + sy.toFixed(3) + ")";
            imgLbImg.style.opacity = "0.75";
            void imgLbImg.offsetWidth;
            requestAnimationFrame(function () {
              if (imgLb.hidden) return;
              imgLbImg.style.transition = "transform 280ms cubic-bezier(.16, 1, .3, 1), opacity 220ms ease-out";
              imgLbImg.style.transform = "none";
              imgLbImg.style.opacity = "1";
            });
          }
        });
      }
    }
  }

  function closeImageLightbox(instant) {
    if (!imgLb || imgLb.hidden) return;
    if (instant || lbReducedMotion()) {
      clearTimeout(imgLbTimer);
      imgLb.hidden = true;
      imgLb.classList.remove("out", "flip-anim");
      resetLbTransform();
      imgLbImg.removeAttribute("src");
      imgLbSourceEl = null;
      return;
    }
    if (imgLb.classList.contains("out")) return;
    imgLb.classList.add("out");
    clearTimeout(imgLbTimer);

    var didFlipOut = false;
    if (imgLbSourceEl && document.body.contains(imgLbSourceEl) && lbScale <= 1.05) {
      var srcRect = imgLbSourceEl.getBoundingClientRect();
      var dstRect = imgLbImg.getBoundingClientRect();
      if (srcRect.width > 4 && srcRect.height > 4 && dstRect.width > 4 && dstRect.height > 4) {
        didFlipOut = true;
        imgLb.classList.add("flip-anim");
        var dx = (srcRect.left + srcRect.width / 2) - (dstRect.left + dstRect.width / 2);
        var dy = (srcRect.top + srcRect.height / 2) - (dstRect.top + dstRect.height / 2);
        var sx = Math.max(0.08, srcRect.width / dstRect.width);
        var sy = Math.max(0.08, srcRect.height / dstRect.height);
        imgLbImg.style.transition = "transform 200ms cubic-bezier(.4, 0, .2, 1), opacity 180ms ease-out";
        imgLbImg.style.transform = "translate(" + dx.toFixed(1) + "px, " + dy.toFixed(1) + "px) scale(" + sx.toFixed(3) + ", " + sy.toFixed(3) + ")";
        imgLbImg.style.opacity = "0";
      }
    }

    imgLbTimer = setTimeout(function () {
      imgLb.hidden = true;
      imgLb.classList.remove("out", "flip-anim");
      resetLbTransform();
      imgLbImg.removeAttribute("src");
      imgLbSourceEl = null;
    }, didFlipOut ? 210 : 180);
  }

  (function bindImageLightbox() {
    if (!imgLb) return;
    imgLb.addEventListener("click", function (e) {
      if (lbJustDragged) { lbJustDragged = false; return; }
      if (e.target === imgLb) closeImageLightbox();
    });
    if ($("#imgLbClose")) $("#imgLbClose").addEventListener("click", function () {
      closeImageLightbox();
    });
    if (imgLbImg) {
      imgLbImg.addEventListener("dblclick", function (e) {
        e.stopPropagation();
        if (lbScale > 1.05) {
          lbScale = 1; lbTx = 0; lbTy = 0;
        } else {
          lbScale = 2; lbTx = 0; lbTy = 0;
        }
        applyLbTransform(true);
      });
      imgLb.addEventListener("wheel", function (e) {
        if (imgLb.hidden) return;
        e.preventDefault();
        var next = lbScale * (e.deltaY < 0 ? 1.16 : 0.86);
        lbScale = Math.max(1, Math.min(3.5, next));
        if (lbScale <= 1.02) { lbScale = 1; lbTx = 0; lbTy = 0; }
        applyLbTransform(false);
      }, { passive: false });
      imgLbImg.addEventListener("mousedown", function (e) {
        if (lbScale <= 1.02 || e.button !== 0) return;
        e.preventDefault();
        lbDrag = { sx: e.clientX, sy: e.clientY, ox: lbTx, oy: lbTy, moved: false };
      });
      window.addEventListener("mousemove", function (e) {
        if (!lbDrag) return;
        var dx = e.clientX - lbDrag.sx;
        var dy = e.clientY - lbDrag.sy;
        if (Math.abs(dx) > 3 || Math.abs(dy) > 3) lbDrag.moved = true;
        lbTx = lbDrag.ox + dx;
        lbTy = lbDrag.oy + dy;
        applyLbTransform(false);
      });
      window.addEventListener("mouseup", function () {
        if (!lbDrag) return;
        if (lbDrag.moved) lbJustDragged = true;
        lbDrag = null;
      });
    }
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
        openImageLightbox(img.currentSrc || img.src, img.alt || "", img);
      });
      img.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openImageLightbox(img.currentSrc || img.src, img.alt || "", img);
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
    if (typeof window.__wsNoteReadHistory === "function") window.__wsNoteReadHistory();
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
      : '<i class="cv-art" aria-hidden="true"></i>' +
        '<span class="cv-wm" aria-hidden="true">' + esc(coverMark(b.title)) + '</span>' +
        '<span class="cv-title">' + esc(b.title) + '</span>' +
        '<span class="cv-meta">' + b.ch + ' 章 · ' + b.words + ' 字</span>' +
        '<i class="cv-progress" style="width:' + b.pct + '%"></i>' +
        '<span class="cvhover">继续阅读 →</span>';
    return '<button class="bookcard" data-id="' + b.id + '" aria-label="打开 ' + esc(b.title) + '">' +
      '<span class="cover' + (b.cover ? " has-img" : "") + '"' +
        (b.cover ? "" : ' data-art="' + (b.art || 0) + '"') +
        ' style="--c1:' + b.c1 + ';--c2:' + b.c2 + ';--c3:' + (b.c3 || "#7f9cf5") + '">' +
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

  /* 一次先渲染这么多张书卡，剩下的等下一个空闲任务再补（510 本的库不用一口气建 510 个 DOM） */
  var LIB_CHUNK = 90;
  var libRenderSeq = 0;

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

    var parts = [];
    function sec(title, arr) {
      parts.push('<div class="libsec-title">' + title + " <span>" + arr.length + "</span></div>");
      arr.forEach(function (b) { parts.push(cardHTML(b)); });
    }
    if (favs.length) sec("喜欢的书", favs);
    if (tagged.length) sec("已标签", tagged);
    if (rest.length || (!favs.length && !tagged.length)) {
      /* 没有喜欢 / 标签分组时不再加小标题——大标题「书库」已经写在上面了 */
      if (favs.length || tagged.length) sec("其他书", rest);
      else rest.forEach(function (b) { parts.push(cardHTML(b)); });
    }

    var seq = ++libRenderSeq;      /* 重渲染作废上一轮的分批补全 */
    if (!list.length) {
      var hitsShown = $("#libHits") && !$("#libHits").hidden;
      grid.innerHTML = kw
        ? window.emptyHTML({
            icon: "search",
            title: hitsShown ? "书名没对上，不过正文里搜到了" : "没找到符合的书",
            desc: hitsShown ? "可以看看上面展开的正文命中结果" : "想按正文内容查找，点一下「搜正文」",
            btnText: hitsShown ? "" : "搜正文",
            btnTarget: "#btnLibSearchText"
          })
        : window.emptyHTML({ icon: "book", title: "书架还空着呢", desc: "支持导入 TXT、Markdown 与 EPUB 电子书，放几本进来吧", btnText: "＋ 导入书籍", btnTarget: "#btnImport" });
    } else {
      grid.innerHTML = "";
      var i = 0;
      (function more() {
        if (seq !== libRenderSeq) return;
        var end = Math.min(parts.length, i + LIB_CHUNK);
        grid.insertAdjacentHTML("beforeend", parts.slice(i, end).join(""));
        i = end;
        if (i < parts.length) setTimeout(more, 0);
      })();
    }
    $("#libCount").textContent = list.length + " 本";
    if (batchMode) batchUpdate();
  }

  /* 书卡点击用事件委托（不在每张卡上各挂一个监听器，510 张卡只挂 grid 这一个） */
  if (grid) {
    grid.addEventListener("click", function (e) {
      var el = e.target.closest ? e.target.closest(".bookcard") : null;
      if (!el || !grid.contains(el)) return;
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
  }

  /* 块级切换（书库 ↔ 阅读器 / 连载项目库 ↔ 写作界面）：
     rAF 手动补间 opacity / transform —— 和 ANIM 一致，不依赖 CSS transition
     （WebView2 里忙碌的帧会把 CSS opacity 过渡整段吃掉，变成硬切）。
     旧页 120ms 淡出 → 换显示 → 新页 240ms 淡入 + 上浮 10px。动效关闭时直接切。 */
  var swapBlockSeq = 0;
  function swapBlocks(from, to, after) {
    var seq = ++swapBlockSeq;
    function reset(el) {
      if (!el) return;
      el.style.opacity = "";
      el.style.transform = "";
      el.style.transition = "";
    }
    function finish() {
      if (from) { from.hidden = true; reset(from); }
      if (to) { to.hidden = false; reset(to); }
    }
    if (ANIM.reduced()) {
      finish();
      if (typeof after === "function") after();
      return;
    }
    var t1 = 0, outStep = 0, inStep = 0, afterDone = false;
    /* 旧页按帧数淡出（8 帧 ≈ 130ms）：即使某一帧卡顿也不会一帧跳完变硬切 */
    function outFrame() {
      if (seq !== swapBlockSeq) return;
      outStep++;
      var q = Math.min(1, outStep / 8);
      if (from) from.style.opacity = String(1 - q);
      if (q < 1) { requestAnimationFrame(outFrame); return; }
      if (from) { from.hidden = true; reset(from); }
      if (to) {
        to.hidden = false;
        to.style.opacity = "0";
        to.style.transform = "translateY(10px)";
      }
      if (!afterDone && typeof after === "function") { afterDone = true; after(); }
      function inFrame(now2) {
        if (seq !== swapBlockSeq) return;
        if (!t1) t1 = now2;
        inStep++;
        var p = Math.min(1, Math.max(inStep / 14, (now2 - t1) / 240));
        var e = 1 - Math.pow(1 - p, 3);
        if (to) {
          to.style.opacity = String(e);
          to.style.transform = "translateY(" + ((1 - e) * 10).toFixed(2) + "px)";
        }
        if (p < 1) { requestAnimationFrame(inFrame); return; }
        reset(to);
      }
      requestAnimationFrame(inFrame);
    }
    requestAnimationFrame(outFrame);
    /* rAF 被挂起（窗口最小化等）时的兜底：直接回终态 */
    setTimeout(function () {
      if (seq !== swapBlockSeq) return;
      finish();
      if (!afterDone && typeof after === "function") { afterDone = true; after(); }
    }, 900);
  }

  var openBookSeq = 0;   /* 打开书的请求序号：快速连点两本书 / 搜索结果时，晚到的旧响应一律丢弃 */
  function openBook(id, chap) {
    var b = null, i;
    for (i = 0; i < books.length; i++) {
      if (String(books[i].id) === String(id)) b = books[i];
    }
    if (!b) return;
    var openSeq = ++openBookSeq;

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
        if (openSeq !== openBookSeq) return;     /* 过期响应：已经点了别的书 / 别的章 */
        if (!r || !r.ok) {
          flashStatus("没能打开：" + ((r && r.error) || "未知错误"), "err");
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
        flashStatus("没能打开：" + e.message, "err");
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
    swapBlocks($("#library"), $("#readerView"), function () {
      /* 阅读器真正显示出来之后再算一次分页 / 插图高度（rAF 过渡下 320ms 定时器可能还赶在显示之前） */
      if (typeof paginate === "function") paginate();
    });
    ANIM.listIn($("#readTree"), ".chap");
    renderChapter();
    /* 视图动画完成后补一次分页，避免刚进入阅读器时尺寸为 0 导致空白 */
    setTimeout(function () { paginate(); }, 320);
  }
