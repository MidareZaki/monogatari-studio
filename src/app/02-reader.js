  /* ---------------------------------------------------------- 阅读器：章节 / 抽屉 / 底色
     版式照主流网文阅读器：单章一页 + 底部翻章 + 覆盖式目录抽屉 + 三档底色。 */
  var chapEls = $$("#readTree .chap");
  var chapters = chapEls.map(function (el) { return el.textContent.trim(); });
  var chapIdx = Math.max(0, chapters.indexOf("第七章 启程"));
  var currentBook = null;

  function renderChapterEnd() {
    var box = $("#chapEnd");
    if (!box) return;
    var hasNext = chapIdx < chapters.length - 1;
    var sub = $("#chapEndSub");
    if (sub) {
      sub.textContent = hasNext
        ? ("下一章：" + (chapters[chapIdx + 1] || ""))
        : "已经读到最后一章啦";
    }
    var nextBtn = $("#ceNext");
    if (nextBtn) {
      nextBtn.hidden = !hasNext;
      nextBtn.disabled = !hasNext;
    }
    box.hidden = false;
  }

  function updateReadProgressUI() {
    var body = $("#readerBody");
    var chapRatio = 0;
    if (document.body.classList.contains("read-paged")) {
      chapRatio = readPages > 1 ? (pageIdx / (readPages - 1)) : 1;
    } else if (body) {
      var maxScroll = body.scrollHeight - body.clientHeight;
      chapRatio = maxScroll > 4 ? Math.max(0, Math.min(1, body.scrollTop / maxScroll)) : 1;
    }
    var totalChaps = Math.max(1, chapters.length);
    var bookRatio = Math.max(0, Math.min(1, (chapIdx + chapRatio) / totalChaps));
    var pct = Math.round(bookRatio * 100);

    var progEl = $("#readProgress");
    if (progEl) progEl.style.width = (bookRatio * 100).toFixed(1) + "%";

    var ringFill = $("#readProgRingFill");
    if (ringFill) {
      var circ = 56.5487; /* 2 * PI * 9 */
      ringFill.style.strokeDasharray = String(circ);
      ringFill.style.strokeDashoffset = (circ * (1 - bookRatio)).toFixed(2);
    }
    var pctEl = $("#readProgPct");
    if (pctEl) pctEl.textContent = pct + "%";

    var etaEl = $("#readProgEta");
    if (etaEl) {
      var rtext = $("#rtext");
      var totalChars = (rtext && rtext.textContent) ? rtext.textContent.replace(/\s+/g, "").length : 0;
      var remChars = Math.max(0, Math.round(totalChars * (1 - chapRatio)));
      if (totalChars <= 0) {
        etaEl.textContent = "";
      } else if (remChars < 60 || chapRatio >= 0.98) {
        etaEl.textContent = "本章将完";
      } else {
        var mins = Math.max(1, Math.ceil(remChars / 450));
        etaEl.textContent = "余约 " + mins + " 分钟";
      }
    }

    chapEls.forEach(function (el, i) {
      var isCur = i === chapIdx;
      el.classList.toggle("cur", isCur);
      if (isCur) {
        el.style.setProperty("--chap-prog", (chapRatio * 100).toFixed(1) + "%");
      } else {
        el.style.removeProperty("--chap-prog");
      }
    });
  }
  window.__wsUpdateReadProgress = updateReadProgressUI;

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
    if (drawerOpen) {
      var curChapEl = drawer && drawer.querySelector(".chap.cur");
      if (curChapEl) curChapEl.scrollIntoView({ block: "nearest", behavior: (window.ANIM && ANIM.reduced && ANIM.reduced()) ? "auto" : "smooth" });
    }
    if (pageDir !== 1) {
      /* 普通切章：从第一页开始。
         pageDir === 1 表示「从章首往前翻」，要停在上一章最后一页，不能清掉。 */
      pageDir = 0;
      pageReset = true;
    }
    $("#wintitle").textContent = "阅读 · " + $("#rbName").textContent + " · " + name;
    renderChapterEnd();
    renderBookmarks();
    if (typeof window.__wsNoteReadHistory === "function") window.__wsNoteReadHistory();
    requestAnimationFrame(updateReadProgressUI);

    /* 真实书：拉这一章的正文，并保存阅读进度 */
    if (currentBook && currentBook.real && window.WSAPI && window.WSAPI.available) {
      var want = chapIdx;
      var wantPath = currentBook.path || "";
      if (currentBook.isEpub) {
        window.WSAPI.epub(currentBook.path, want).then(function (r) {
          if (!r || !r.ok || want !== chapIdx) return;
          if (!currentBook || (currentBook.path || "") !== wantPath) return;   /* 已经换了别的书：丢弃过期响应 */
          paintEpubChapter(r);
          $("#rbMeta").textContent = name + " · " + r.chapter_chars.toLocaleString("zh-CN") +
            " 字 · 全书 " + r.chars.toLocaleString("zh-CN") + " 字";
          requestAnimationFrame(updateReadProgressUI);
        }).catch(wsCatch("app"));
      } else {
        window.WSAPI.book(currentBook.path, want).then(function (r) {
          if (!r || !r.ok || want !== chapIdx) return;
          if (!currentBook || (currentBook.path || "") !== wantPath) return;   /* 已经换了别的书：丢弃过期响应 */
          paintText(r.text);
          $("#rbMeta").textContent = name + " · " + r.chars.toLocaleString("zh-CN") + " 字";
          requestAnimationFrame(updateReadProgressUI);
        }).catch(wsCatch("app"));
      }
      if (currentBook.progress) {
        currentBook.progress.chap = chapIdx;
        /* 打开书时保留待恢复位置；手动翻章才从章首开始 */
        if (pendingPageRatio < 0) currentBook.progress.ratio = 0;
      }
      if (pendingPageRatio < 0) saveProgress();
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
      var cur = drawer.querySelector(".chap.cur");
      if (cur) cur.scrollIntoView({ block: "center" });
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

  if ($("#ceNext")) $("#ceNext").addEventListener("click", function () {
    if (chapIdx < chapters.length - 1) { chapIdx++; renderChapter(); }
  });
  if ($("#ceToc")) $("#ceToc").addEventListener("click", function () {
    if (typeof openDrawer === "function") openDrawer();
  });
  if ($("#readProgressLine")) $("#readProgressLine").addEventListener("click", function (e) {
    if (!chapters.length) return;
    var r = this.getBoundingClientRect();
    var frac = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
    var target = Math.min(chapters.length - 1, Math.floor(frac * chapters.length));
    if (target !== chapIdx) { chapIdx = target; renderChapter(); }
  });

  /* 阅读底色：纸 / 米黄 / 夜间 */
  $$(".tbtn").forEach(function (b) {
    b.addEventListener("click", function () {
      $$(".tbtn").forEach(function (x) { x.classList.toggle("on", x === b); });
      $("#readerView").dataset.bg = b.dataset.bg;
    });
  });

  /* ← / → 翻屏（翻页模式）或翻章（滚动模式），Esc 关抽屉。
     必须限定在阅读模式：阅读器 DOM 即使被切走仍留在页面里，
     只看 #readerView.hidden 会把连载/日常里的方向键也吃掉。 */
  document.addEventListener("keydown", function (e) {
    if (document.body.dataset.mode !== "read") return;
    if ($("#readerView").hidden) return;
    if (e.key === "Escape") { closeDrawer(); return; }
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
  var pageReset = false;          /* 切章 / 翻到下一章时置位：分页后回到第一页 */
  var pageStep = 0;
  var pendingPageRatio = -1;      /* 打开书时要恢复的章内位置（0~1），-1 表示不恢复 */
  var posSaveTimer = 0;

  /* 当前位置换算成 0~1 的比例并防抖写盘：
     翻页模式看页序号，滚动模式看 scrollTop 比例。 */
  function rememberReadPos() {
    if (!currentBook || !currentBook.real) return;
    pendingPageRatio = -1;          /* 用户主动改变位置，不再用打开时的旧值覆盖 */
    var ratio = 0;
    if (document.body.classList.contains("read-paged")) {
      ratio = readPages > 1 ? pageIdx / (readPages - 1) : 0;
    } else {
      var body = $("#readerBody");
      if (body) {
        var max = Math.max(1, body.scrollHeight - body.clientHeight);
        ratio = body.scrollTop / max;
      }
    }
    currentBook.progress = currentBook.progress || { chap: chapIdx, ratio: 0 };
    currentBook.progress.ratio = Math.max(0, Math.min(1, ratio));
    clearTimeout(posSaveTimer);
    posSaveTimer = setTimeout(saveProgress, 500);
  }

  /* 按比例恢复位置：只在翻页模式消费 pending。
     滚动模式不抢先消费，否则之后切到翻页就再也恢复不到那一页。 */
  function restoreReadPos() {
    if (pendingPageRatio < 0) return;
    if (!document.body.classList.contains("read-paged")) return;
    var ratio = pendingPageRatio;
    pendingPageRatio = -1;
    pageIdx = Math.round(ratio * Math.max(0, readPages - 1));
    pageIdx = Math.max(0, Math.min(pageIdx, readPages - 1));
    var text = $("#rtext");
    if (text) text.style.transform = "translateX(" + (-pageIdx * pageStep) + "px)";
    if (currentBook && currentBook.progress) currentBook.progress.ratio = ratio;
  }

  function paginate(retry) {
    var body = $("#readerBody");
    var text = $("#rtext");
    if (!body || !text) return;
    if (typeof fitEpubImages === "function") fitEpubImages();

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
      /* 尺寸还没量到时先清掉上一次的位移，否则正文被推到视口外，看起来就是一片空白 */
      text.style.transform = "";
      var n = retry || 0;
      if (n < 8) setTimeout(function () { paginate(n + 1); }, 120);
      return;
    }

    var targetW = Math.round(readLineWidthChars * readFontSize + 52);
    var colW = Math.max(360, Math.min(targetW, W - 72));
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
    var prevPages = readPages;
    var prevIdx = pageIdx;
    readPages = Math.max(1, Math.ceil((text.scrollWidth + 1) / pageStep));
    if (pageDir === 1) {
      pageIdx = readPages - 1;                 /* 上一章：停在末尾 */
    } else if (pageReset) {
      pageIdx = 0;                             /* 切章 / 下一章：从头开始 */
    } else if (prevPages > 1) {
      /* 窗口重排 / 重复分页：按比例保持当前页，别把读者踢回第一页 */
      pageIdx = Math.round((prevIdx / (prevPages - 1)) * (readPages - 1));
    } else {
      pageIdx = 0;
    }
    pageIdx = Math.max(0, Math.min(pageIdx, readPages - 1));
    pageDir = 0;
    pageReset = false;
    text.style.transform = "translateX(" + (-pageIdx * pageStep) + "px)";
    restoreReadPos();
    updateReadProgressUI();
  }

  function goPage(delta) {
    if (!document.body.classList.contains("read-paged")) {
      if (delta > 0) $("#btnNext").click();
      else $("#btnPrev").click();
      return;
    }
    var next = pageIdx + delta;
    if (next < 0) { pageDir = 1; $("#btnPrev").click(); return; }
    if (next >= readPages) { pageDir = 0; pageReset = true; $("#btnNext").click(); return; }
    pageIdx = next;
    $("#rtext").style.transform = "translateX(" + (-pageIdx * pageStep) + "px)";
    rememberReadPos();
    updateReadProgressUI();
  }

  function setReadPaged(v, silent) {
    var wasPaged = document.body.classList.contains("read-paged");
    readPaged = !!v;
    document.body.classList.toggle("read-paged", readPaged);
    /* 从滚动切到翻页、且没有待恢复位置时，用当前进度比例恢复 */
    if (readPaged && !wasPaged && currentBook && currentBook.progress &&
        typeof currentBook.progress.ratio === "number" && pendingPageRatio < 0) {
      pendingPageRatio = currentBook.progress.ratio;
    }
    var b = $("#btnReadMode");
    if (b) {
      b.textContent = readPaged ? "翻页" : "滚动";
      b.title = readPaged ? "左右翻页中，用 ← → 翻屏，读完自动接下一章"
                          : "上下滚动中，点一下就能换成左右翻页";
    }
    /* 切换排版前先清位移，避免旧页偏移把正文留在视口外 */
    var text = $("#rtext");
    if (text) text.style.transform = "";
    requestAnimationFrame(function () { paginate(); });
    if (!silent) scheduleSaveSettings();
  }

  window.addEventListener("resize", function () {
    requestAnimationFrame(function () { paginate(); });
  });

  /* 滚动模式：停下来 500ms 后记一次位置（rememberReadPos 内部防抖） */
  var readerBodyEl = $("#readerBody");
  if (readerBodyEl) {
    readerBodyEl.addEventListener("scroll", function () {
      if (document.body.classList.contains("read-paged")) return;
      rememberReadPos();
      updateReadProgressUI();
    });
    /* 滚动模式跨章连续阅读：到底部后再向下滚一次，自动衔接下一章 */
    readerBodyEl.addEventListener("wheel", function (e) {
      if (document.body.classList.contains("read-paged")) return;
      if (e.deltaY <= 0 || Date.now() < readWheelLock) return;
      var atBottom = readerBodyEl.scrollTop + readerBodyEl.clientHeight >= readerBodyEl.scrollHeight - 8;
      if (!atBottom) { readBottomAt = 0; return; }
      var nextBtn = $("#btnNext");
      if (!nextBtn || nextBtn.disabled) return;
      var now = Date.now();
      if (!readBottomAt || now - readBottomAt > 2500) {
        readBottomAt = now;
        flashStatus("到章末啦，再往下滚就进入下一章", "ok");
        return;
      }
      if (now - readBottomAt >= 180) {
        readBottomAt = 0;
        readWheelLock = now + 700;
        nextBtn.click();
      }
    }, { passive: true });
  }

  function setPureRead(on) {
    var active = !!on;
    document.body.classList.toggle("pure-read", active);
    var exit = $("#pureExit");
    if (exit) exit.hidden = !active;
    if (active) closeDrawer();
    /* 进出纯净模式会改变可用空间，重新分页 */
    requestAnimationFrame(function () { paginate(); });
  }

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

