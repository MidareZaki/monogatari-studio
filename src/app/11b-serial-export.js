
  function exportMenuItems() {
    var rec = serialProject && serialProject.dir ? lastExport(serialProject.dir) : null;
    function withDir(fn) {
      return function () {
        if (!serialProject || !serialProject.dir) return;
        fn();
      };
    }
    function epubThen(index, opts) {
      return function () {
        window.WSAPI.exportEpub(serialProject.dir, index, opts).then(function (r) {
          if (!r || !r.ok) throw new Error((r && r.error) || "导出失败");
          flashStatus("已导出 EPUB（" + r.chapters + " 章" + (opts && opts.loreAppendix ? " · 含设定附录" : "") + "）：" + r.path, "ok");
        }).catch(function (err) {
          flashStatus("导出 EPUB 失败：" + err.message, "err");
        });
      };
    }
    return [
      { id: "book", label: "导出整本（TXT）", act: withDir(function () {
          runExport(undefined).catch(function (err) {
            flashStatus("导出失败：" + err.message, "err");
          });
        }) },
      { id: "chapter", label: "导出当前章（TXT）", act: withDir(function () {
          runExport(serialChapter).catch(function (err) {
            flashStatus("导出失败：" + err.message, "err");
          });
        }) },
      { id: "book-md", label: "导出整本（Markdown）", act: withDir(function () {
          runExport(undefined, { format: "md" }).catch(function (err) {
            flashStatus("导出失败：" + err.message, "err");
          });
        }) },
      { id: "chapter-md", label: "导出当前章（Markdown）", act: withDir(function () {
          runExport(serialChapter, { format: "md" }).catch(function (err) {
            flashStatus("导出失败：" + err.message, "err");
          });
        }) },
      { id: "book-docx", label: "导出整本（DOCX）", act: withDir(function () {
          runExport(undefined, { format: "docx" }).catch(function (err) {
            flashStatus("导出失败：" + err.message, "err");
          });
        }) },
      { id: "chapter-docx", label: "导出当前章（DOCX）", act: withDir(function () {
          runExport(serialChapter, { format: "docx" }).catch(function (err) {
            flashStatus("导出失败：" + err.message, "err");
          });
        }) },
      { sep: true },
      { id: "epub-book", label: "导出整本（EPUB）", act: withDir(epubThen(undefined)) },
      { id: "epub-chapter", label: "导出本章（EPUB）", act: withDir(epubThen(serialChapter)) },
      { id: "epub-lore", label: "导出整本（EPUB + 设定附录）", act: withDir(epubThen(undefined, { loreAppendix: true })) },
      { id: "image", label: "导出本章长图", act: withDir(exportChapterImage) },
      { sep: true },
      { id: "overwrite",
        label: rec && rec.path
          ? "覆盖上次导出（" + shortExportName(rec.path) + "）"
          : "覆盖上次导出",
        disabled: !rec || !rec.path,
        title: rec && rec.path ? rec.path : "这次打开还没导出过呢",
        act: withDir(function () {
          var r = lastExport(serialProject.dir);
          if (!r || !r.path) {
            flashStatus("还没导出过，先导一次再覆盖吧", "warn");
            return;
          }
          runExport(r.index === null ? undefined : r.index,
                    { mode: "overwrite", path: r.path, format: r.format || "txt" })
            .catch(function (err) { flashStatus("覆盖失败：" + err.message, "err"); });
        }) }
    ];
  }

  /* ---------- 导出本章长图：原生 canvas 排版，不引第三方库 ---------- */
  function wrapCanvasLines(ctx, text, maxWidth) {
    var lines = [];
    String(text || "").split(/\r?\n/).forEach(function (para) {
      var t = para.trim();
      if (!t) { lines.push(""); return; }
      var cur = "";
      for (var i = 0; i < t.length; i++) {
        var next = cur + t[i];
        if (cur && ctx.measureText(next).width > maxWidth) {
          lines.push(cur);
          cur = t[i];
        } else {
          cur = next;
        }
      }
      if (cur) lines.push(cur);
    });
    return lines;
  }

  function buildChapterImages(title, text) {
    var W = 1080, PAD = 72, FONT = 28, LH = 54, HEAD = 160;
    var font = FONT + 'px "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
    var measure = document.createElement("canvas").getContext("2d");
    measure.font = font;
    var lines = wrapCanvasLines(measure, text, W - PAD * 2);
    /* 单张 PNG 太高会撞浏览器画布上限，超过 16000px 自动接下一张 */
    var perPage = Math.max(20, Math.floor((16000 - HEAD - PAD) / LH));
    var total = Math.max(1, Math.ceil(lines.length / perPage));
    var pages = [];
    for (var p = 0; p < total; p++) {
      var chunk = lines.slice(p * perPage, (p + 1) * perPage);
      var h = HEAD + Math.max(1, chunk.length) * LH + PAD;
      var c = document.createElement("canvas");
      c.width = W;
      c.height = h;
      var g = c.getContext("2d");
      g.fillStyle = "#f5efe3";
      g.fillRect(0, 0, W, h);
      g.fillStyle = "#2a2118";
      g.font = '600 40px "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
      g.fillText(title || "", PAD, 86);
      g.fillStyle = "#8a7c6a";
      g.font = '20px "Microsoft YaHei", sans-serif';
      g.fillText((workshopName || "物语工坊"), PAD, 126);
      g.fillStyle = "#4a3f33";
      g.font = font;
      chunk.forEach(function (line, i) {
        if (line) g.fillText(line, PAD, HEAD + i * LH);
      });
      g.fillStyle = "#8a7c6a";
      g.font = '18px "Microsoft YaHei", sans-serif';
      g.fillText((p + 1) + " / " + total, W - PAD - 44, h - 30);
      pages.push(c.toDataURL("image/png"));
    }
    return pages;
  }

  function exportChapterImage() {
    if (!serialProject || !serialProject.dir) {
      flashStatus("先打开一个连载项目吧", "warn");
      return;
    }
    if (!cmSerial) {
      flashStatus("编辑器还在准备，稍等一秒", "warn");
      return;
    }
    var text = cmSerial.state.doc.toString();
    if (!text.trim()) {
      flashStatus("这一章还没写内容呢", "warn");
      return;
    }
    var dv = String(typeof dividerStyle === "string" ? dividerStyle : "").trim() || "★   ★   ★";
    text = text.split("\n").map(function (ln) {
      return ln.trim() === dv ? "————————" + dv + "————————" : ln;
    }).join("\n");
    var title = ($("#wbTitle").textContent || serialProject.title || "导出").trim();
    flashStatus("正在生成长图…", "warn");
    var pages;
    try {
      pages = buildChapterImages(title, text);
    } catch (e) {
      flashStatus("生成长图失败：" + e.message, "err");
      return;
    }
    var base = (serialProject.title || "长图") + "_" + title;
    var chain = Promise.resolve();
    var saved = [];
    pages.forEach(function (dataUrl, i) {
      var name = pages.length > 1 ? base + "_" + (i + 1) : base;
      chain = chain.then(function () {
        return window.WSAPI.exportImage(name, dataUrl).then(function (r) {
          if (!r || !r.ok) throw new Error((r && r.error) || "保存失败");
          saved.push(r.path);
        });
      });
    });
    chain.then(function () {
      flashStatus("已导出长图" + (pages.length > 1 ? "（" + pages.length + " 张）" : "") +
        "：" + saved[0], "ok");
    }).catch(function (e) {
      flashStatus("导出长图失败：" + e.message, "err");
    });
  }

  function flashExportCheck() {
    var btn = $("#btnExportChapter");
    if (!btn) return;
    if (!btn.dataset.origSvg) btn.dataset.origSvg = btn.innerHTML;
    btn.classList.add("is-ok-done");
    btn.innerHTML = '<svg class="ico" viewBox="0 0 24 24"><path d="M5 13l4 4L19 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    clearTimeout(btn._okTimer);
    btn._okTimer = setTimeout(function () {
      btn.classList.remove("is-ok-done");
      if (btn.dataset.origSvg) btn.innerHTML = btn.dataset.origSvg;
    }, 1600);
  }

  function runExport(index, opts) {
    var fmt = (opts && opts.format) || "txt";
    var label = (fmt === "md" ? "Markdown " : (fmt === "docx" ? "DOCX " : "")) + (index === undefined ? "整本" : "本章");
    return window.WSAPI.exportBook(serialProject.dir, index, opts).then(function (r) {
      if (!r || !r.ok) throw new Error((r && r.error) || "导出失败");
      rememberExport(serialProject.dir, index, r.path, r.format || fmt);
      flashExportCheck();
      flashStatus((r.overwritten ? "已覆盖上次导出：" : "已导出" + label + "：") + r.path, "ok");
      return r;
    });
  }

  $("#btnExportChapter").addEventListener("click", function (e) {
    if (!serialProject || !serialProject.dir) {
      flashStatus("先打开一个连载项目吧", "warn");
      return;
    }
    e.stopPropagation();
    if (menuIsOpen()) { closeMenu(); return; }
    openMenu(exportMenuItems(), { anchor: e.currentTarget });
  });

  /* ---------- 连载回收站：列出 / 还原 / 彻底删除 ---------- */
  function loadTrashList() {
    var box = $("#trashList");
    if (!box || !serialProject || !serialProject.dir) return;
    box.innerHTML = '<div class="trash-empty">正在读取…</div>';
    window.WSAPI.projectTrash(serialProject.dir).then(function (r) {
      if (!r || !r.ok) throw new Error((r && r.error) || "读取失败");
      var items = r.items || [];
      if ($("#trashClearAll")) $("#trashClearAll").disabled = !items.length;
      if (!items.length) {
        box.innerHTML = '<div class="trash-empty">回收站是空的</div>';
        return;
      }
      box.innerHTML = items.map(function (it) {
        return '<div class="trash-item" data-file="' + esc(it.file) + '">' +
          '<div class="trash-meta"><b>' + esc(it.name) + '</b><span>' +
          esc(it.mtime) + " · " + Math.max(1, Math.round((it.size || 0) / 1024)) + " KB</span></div>" +
          '<div class="trash-ops">' +
          '<button class="btn ghost" data-trash-op="restore">还原</button>' +
          '<button class="btn ghost danger" data-trash-op="purge">彻底删除</button>' +
          "</div></div>";
      }).join("");
    }).catch(function (e) {
      box.innerHTML = '<div class="trash-empty">' + esc(e.message) + "</div>";
    });
  }

  if ($("#btnSerialTrash")) {
    $("#btnSerialTrash").addEventListener("click", function () {
      if (!serialProject || !serialProject.dir) {
        flashStatus("先打开一个连载项目吧", "warn");
        return;
      }
      if ($("#trashModal")) {
        $("#trashModal").hidden = false;
        loadTrashList();
      }
    });
  }
  if ($("#trashClose")) {
    $("#trashClose").addEventListener("click", function () {
      if ($("#trashModal")) $("#trashModal").hidden = true;
    });
  }
  if ($("#trashModal")) {
    $("#trashModal").addEventListener("click", function (e) {
      if (e.target === $("#trashModal")) $("#trashModal").hidden = true;
    });
  }
  if ($("#trashList")) {
    $("#trashList").addEventListener("click", function (e) {
      var btn = e.target.closest("[data-trash-op]");
      if (!btn || !serialProject || !serialProject.dir) return;
      var row = btn.closest(".trash-item");
      var file = row && row.dataset.file;
      if (!file) return;
      if (btn.dataset.trashOp === "restore") {
        window.WSAPI.projectTrashRestore(serialProject.dir, file).then(function (r) {
          if (!r || !r.ok) throw new Error((r && r.error) || "还原失败");
          reloadSerialChapters(r.index);
          loadTrashList();
          flashStatus("已还原章节", "ok");
        }).catch(function (err) { flashStatus("还原失败：" + err.message, "err"); });
      } else if (btn.dataset.trashOp === "purge") {
        askConfirm("彻底删除？", "这份章节备份会被彻底删掉，删完就找不回了", { danger: true, hold: true, okLabel: "删除" })
          .then(function (ok) {
            if (!ok) return;
            return window.WSAPI.projectTrashPurge(serialProject.dir, file, false).then(function (r) {
              if (!r || !r.ok) throw new Error((r && r.error) || "删除失败");
              loadTrashList();
              flashStatus("已彻底删除", "ok");
            });
          }).catch(function (err) { flashStatus("删除失败：" + err.message, "err"); });
      }
    });
  }
  if ($("#trashClearAll")) {
    $("#trashClearAll").addEventListener("click", function () {
      if (!serialProject || !serialProject.dir) return;
      askConfirm("清空回收站？", "这个项目回收站里的章节备份都会彻底删掉，删完就找不回了", { danger: true, hold: true, okLabel: "清空" })
        .then(function (ok) {
          if (!ok) return;
          return window.WSAPI.projectTrashPurge(serialProject.dir, "", true).then(function (r) {
            if (!r || !r.ok) throw new Error((r && r.error) || "清空失败");
            loadTrashList();
            flashStatus("回收站已清空", "ok");
          });
        }).catch(function (err) { flashStatus("清空失败：" + err.message, "err"); });
    });
  }

  /* ---------- 章节右键菜单：上移 / 下移 / 重命名 / 放进回收站 / 导出本章 ---------- */
  var ctxIndex = 0;

  function chapterAction(act) {
    if (!serialProject || !serialProject.dir) return;
    var chapList = currentChapterTitles();

    if (act === "up" || act === "down") {
      var mvDir = serialProject.dir;
      var mvDelta = act === "up" ? -1 : 1;
      ensureSerialSaved().then(function (ok) {
        if (!ok) { flashStatus("当前章保存失败，先没移动", "warn"); return; }
        return window.WSAPI.projectMove(mvDir, ctxIndex, mvDelta).then(function (r) {
          if (!r || !r.ok) throw new Error((r && r.error) || "移动失败");
          renderSerialChapters(r.chapters, r.index, r.volumes || []);
          loadSerialChapter();
          flashStatus(act === "up" ? "已上移" : "已下移", "ok");
        });
      }).catch(function (err) {
        flashStatus("移动失败：" + err.message, "err");
      });
      return;
    }

    if (act === "rename") {
      askText("重命名章节", chapList[ctxIndex] || "").then(function (name) {
        if (!name) return;
        window.WSAPI.projectRename(serialProject.dir, ctxIndex, name).then(function (r) {
          if (!r || !r.ok) throw new Error((r && r.error) || "重命名失败");
          renderSerialChapters(r.chapters, serialChapter, r.volumes || []);
          if (ctxIndex === serialChapter) setSerialPaperTitle(name);
          flashStatus("已重命名为：" + name, "ok");
        }).catch(function (err) {
          flashStatus("重命名失败：" + err.message, "err");
        });
      });
      return;
    }

    if (act === "delete") {
      askConfirm("删除这一章？", "会先放进项目里的「回收」目录，不会真的删掉")
        .then(function (yes) {
          if (!yes) return;
          return ensureSerialSaved().then(function (ok) {
            if (!ok) throw new Error("当前章保存失败，先没删除");
            return window.WSAPI.projectDelete(serialProject.dir, ctxIndex).then(function (r) {
              if (!r || !r.ok) throw new Error((r && r.error) || "删除失败");
              renderSerialChapters(r.chapters, r.index, r.volumes || []);
              loadSerialChapter();
              flashStatus("已放进项目里的「回收」目录", "ok");
            });
          });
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
  }

  $("#serialList").addEventListener("contextmenu", function (e) {
    var item = e.target.closest(".citem");
    if (!item || !serialProject) return;
    e.preventDefault();
    $$("#serialList .citem").forEach(function (x) { x.classList.remove("cur"); });
    ctxIndex = Number(item.dataset.i || 0);
    openMenu([
      { id: "up", label: "上移", act: function () { chapterAction("up"); } },
      { id: "down", label: "下移", act: function () { chapterAction("down"); } },
      { id: "rename", label: "重命名", act: function () { chapterAction("rename"); } },
      { id: "delete", label: "放进回收站", danger: true,
        act: function () { chapterAction("delete"); } },
      { id: "export", label: "导出本章", act: function () { chapterAction("export"); } }
    ], { x: e.clientX, y: e.clientY });
  });

