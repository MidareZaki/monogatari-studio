
  function backToLibrary() {
    closeImageLightbox(true);
    swapBlocks($("#readerView"), $("#library"));
    $("#wintitle").textContent = titles.read;
    if (window.WSAPI && window.WSAPI.available) loadLibrary();
  }

  $("#btnBack").addEventListener("click", backToLibrary);
  /* ---------- 书库搜索：输入只过滤书名；点「搜正文」才去书的正文里找 ---------- */
  var libSearchSeq = 0;

  function hideLibHits() {
    var box = $("#libHits");
    if (!box) return;
    box.hidden = true;
    box.innerHTML = "";
  }

  function paintLibHits(r, kw) {
    var box = $("#libHits");
    if (!box) return;
    if (!r || !r.ok) {
      hideLibHits();
      return;
    }
    if (!r.items || !r.items.length) {
      box.innerHTML = '<div class="lh-head">正文里没有找到「' + esc(kw) + '」</div>';
      box.hidden = false;
      return;
    }
    var head = '<div class="lh-head">正文命中「' + esc(kw) + '」' + r.total + (r.truncated ? "+" : "") + " 处" +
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
      if (seq === libSearchSeq) paintLibHits(r, kw);      /* 只认最后一次请求 */
    }).catch(function () {
      if (seq === libSearchSeq) hideLibHits();
    });
  }

  $("#libSearch").addEventListener("input", function () {
    /* 输入只过滤书名；正文命中是上一次「搜正文」留下的旧结果，立刻收起 */
    libSearchSeq++;
    hideLibHits();
    renderLibrary(this.value);
  });

  var btnLibFulltext = $("#btnLibFulltext");
  if (btnLibFulltext) {
    btnLibFulltext.addEventListener("click", function () {
      var kw = ($("#libSearch").value || "").trim();
      if (!kw) { $("#libSearch").focus(); return; }
      runLibSearch(kw);
    });
  }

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
      askConfirm("移出书库？", "《" + book.title + "》只会从书库列表里收起来，电脑里的 TXT 不会删掉，想看随时能再导回来")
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
      flashStatus("还没连上本地服务，暂时没法导入", "err");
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
      flashStatus("还没连上本地服务，暂时没法导入", "err");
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
    if (!raw) { flashStatus("先贴一个 TXT 文件路径吧", "warn"); return; }
    /* 支持一次粘贴多行路径 */
    var paths = raw.split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
    modal.hidden = true;
    if (paths.length > 1) importMany(paths);
    else doImport(paths[0]);
  });
  $("#importCancel").addEventListener("click", function () { modal.hidden = true; });
  modal.addEventListener("click", function (e) { if (e.target === modal) modal.hidden = true; });

  function addBook(title, chapCount, words, c1, c2) {
    var bar = $("#chapterizing");
    $("#chapText").textContent = "正在识别章节…";
    bar.hidden = false;
    setTimeout(function () {
      $("#chapText").textContent = "识别到 " + chapCount + " 章，已加入书库";
      setTimeout(function () {
        bar.hidden = true;
        books.unshift({
          id: nextId++, title: title, sub: "导入", ch: chapCount,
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


