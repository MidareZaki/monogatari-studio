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
    /* 换文档后旧的匹配位置全部失效：查找栏开着就重算 */
    if (fbOpen && !isReadMode() && findQuery) refreshFind();
  }

  /* 每日统计：侧栏「今日」卡 + 仪表「今日已写」+ 近 7 天柱状图 */
  function paintStats(s) {
    if (!s) return;
    lastStats = s;
    if (!s) return;
    var today = Number(s.today) || 0;
    var goal = Math.max(100, Number(dailyGoal) || 12000);
    if ($("#todayGoalLabel")) $("#todayGoalLabel").textContent = "/ " + goal.toLocaleString("zh-CN") + " 字";
    if ($("#todayChars")) $("#todayChars").textContent = today.toLocaleString("zh-CN");
    var pct = Math.max(0, Math.min(1, today / goal));
    if ($("#todayBar")) {
      $("#todayBar").style.width = (pct * 100).toFixed(1) + "%";
    }
    if ($("#todayRing")) {
      $("#todayRing").style.strokeDashoffset = String((100 - pct * 100).toFixed(1));
    }
    if ($("#gaugeToday")) $("#gaugeToday").textContent = today.toLocaleString("zh-CN");

    var rawDays = s.last7 || [];
    var days = rawDays.map(function (d) { return Number(d && d.chars) || 0; });
    var max = Math.max.apply(null, days.concat([1]));
    var bars = $("#sparkBars");
    if (bars) {
      bars.innerHTML = rawDays.map(function (d, i) {
        var v = Number(d && d.chars) || 0;
        var date = String((d && d.date) || "");
        var md = date.length >= 10 ? date.slice(5).replace("-", "/") : date;
        var pct = Math.max(4, Math.round((v / max) * 100));
        var lbl = v >= 10000 ? ((v / 10000).toFixed(1).replace(/\.0$/, "") + "万")
          : (v >= 1000 ? ((v / 1000).toFixed(1).replace(/\.0$/, "") + "k") : String(v));
        return '<div class="spark-col' + (i === rawDays.length - 1 ? " today" : "") +
          '" title="' + esc(date + "：" + v.toLocaleString("zh-CN") + " 字") + '">' +
          '<span class="spark-val">' + esc(lbl) + "</span>" +
          '<div class="spark-track"><i style="height:' + pct + '%"></i></div>' +
          '<span class="spark-date">' + esc(md) + "</span></div>";
      }).join("");
    }
    if ($("#streakText")) {
      $("#streakText").textContent = (s.streak || 0) > 0 ? ("连更 " + s.streak + " 天") : "今天还没写";
    }
  }

  function loadStats() {
    if (!window.WSAPI || !window.WSAPI.available) return;
    window.WSAPI.stats().then(function (r) {
      if (r && r.ok) paintStats(r.stats);
    }).catch(wsCatch("app"));
  }

  function showSerialEditor(p) {
    $("#wbTitle").textContent = p.title;
    $("#wbMeta").textContent =
      "已写 " + p.done + "/" + p.ch + " 章 · " + p.words + " 字";
    paintSerialSide(p);
    paintSerialLore();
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

  if ($("#btnSerialLore")) $("#btnSerialLore").addEventListener("click", function (e) {
    e.stopPropagation();
    if (!serialProject || !serialProject.dir) { flashStatus("先进一个项目", "warn"); return; }
    if (!window.WSAPI || !window.WSAPI.lore) return;
    window.WSAPI.lore().then(function (r) {
      var ws = (r && r.lore && r.lore.works) || [];
      var items = ws.map(function (w) {
        return { label: (w.id === serialProject.loreWorkId ? "✓ " : "") + (w.name || "未命名作品"), act: function () {
          window.WSAPI.projectBind(serialProject.dir, w.id).then(function (rr) {
            if (!rr || !rr.ok) throw new Error((rr && rr.error) || "绑定失败");
            serialProject.loreWorkId = w.id; paintSerialLore(); renderSerialLoreLinks();
            flashStatus("已绑定设定作品：" + (w.name || "未命名作品"), "ok");
          }).catch(function (err) { flashStatus("绑定失败：" + err.message, "err"); });
        } };
      });
      if (serialProject.loreWorkId) {
        items.push({ sep: true });
        items.push({ label: "前往设定集", act: function () { if (window.WSJump) window.WSJump.openLore(serialProject.loreWorkId, "characters", ""); } });
        items.push({ label: "取消绑定", act: function () {
          window.WSAPI.projectBind(serialProject.dir, "").then(function () {
            serialProject.loreWorkId = ""; paintSerialLore(); renderSerialLoreLinks(); flashStatus("已取消设定作品绑定", "ok");
          }).catch(wsCatch("app"));
        } });
      }
      openMenu(items, { anchor: e.currentTarget });
    }).catch(wsCatch("app"));
  });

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
    if ($("#pdLore") && window.WSAPI && window.WSAPI.lore) {
      window.WSAPI.lore().then(function (r) {
        var ws = (r && r.lore && r.lore.works) || [];
        $("#pdLore").innerHTML = '<option value="">不绑定设定作品</option>' + ws.map(function (w) {
          return '<option value="' + esc(w.id || "") + '">' + esc(w.name || "未命名作品") + "</option>";
        }).join("");
      }).catch(wsCatch("app"));
    }
  });
  $("#pdCancel").addEventListener("click", function () { pd.hidden = true; });
  pd.addEventListener("click", function (e) { if (e.target === pd) pd.hidden = true; });

  $("#pdOk").addEventListener("click", function () {
    var name = ($("#pdName").value || "").trim() || "未命名新书";
    var goal = Number($("#pdGoal").value) || 3000;
    var loreWork = ($("#pdLore") && $("#pdLore").value) || "";

    /* 有本地服务：真的在磁盘上建项目目录 */
    if (window.WSAPI && window.WSAPI.available) {
      flashStatus("正在创建项目…", "warn");
      window.WSAPI.createProject(name, goal, loreWork).then(function (r) {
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
  /* ---------- 通用输入弹层（新建 / 重命名章节）：askText 见 util.js ---------- */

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
  function newChapterAction(asVolume) {
    if (!serialProject || !serialProject.dir) return;
    askText(asVolume ? "新卷名称（例如：第七卷 青年期 「xxx篇」）"
                     : "新章节名称（留空自动编号）", "", true).then(function (name) {
      if (name === null) return;          /* 只有「取消」才返回 null，留空会返回 "" */
      if (asVolume && !name) {
        flashStatus("卷名不能为空", "warn");
        return;
      }
      /* 新建卷：卷名写进 volume，章节名固定「卷首」；
         新建章节：不传 volume，交给后端默认并进最后一卷 */
      var chapName = asVolume ? "卷首" : name;
      var volName = asVolume ? name : undefined;
      return window.WSAPI.projectAppend(serialProject.dir, chapName, volName).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.error) || "新建失败");
        renderSerialChapters(r.chapters, r.index, r.volumes || []);
        loadSerialChapter();
        flashStatus((asVolume ? "已新建卷：" : "已新建：") + (asVolume ? volName : r.title), "ok");
      });
    }).catch(function (e) {
      flashStatus("新建失败：" + e.message, "err");
    });
  }

  $("#btnNewChapter").addEventListener("click", function (e) {
    e.stopPropagation();
    if (!serialProject || !serialProject.dir) {
      flashStatus("先进一个项目", "warn");
      return;
    }
    if (menuIsOpen()) { closeMenu(); return; }
    openMenu([
      { id: "chapter", label: "新建章节", act: function () { newChapterAction(false); } },
      { id: "volume", label: "新建卷", act: function () { newChapterAction(true); } }
    ], { anchor: e.currentTarget });
  });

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
      { id: "book", label: "导出整本（txt）", act: withDir(function () {
          runExport(undefined).catch(function (err) {
            flashStatus("导出失败：" + err.message, "err");
          });
        }) },
      { id: "chapter", label: "导出当前章（txt）", act: withDir(function () {
          runExport(serialChapter).catch(function (err) {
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
        title: rec && rec.path ? rec.path : "这次运行还没导出过",
        act: withDir(function () {
          var r = lastExport(serialProject.dir);
          if (!r || !r.path) {
            flashStatus("还没导出过，先导出一次", "warn");
            return;
          }
          runExport(r.index === null ? undefined : r.index,
                    { mode: "overwrite", path: r.path })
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
      flashStatus("先进一个项目", "warn");
      return;
    }
    if (!cmSerial) {
      flashStatus("编辑器还没准备好", "warn");
      return;
    }
    var text = cmSerial.state.doc.toString();
    if (!text.trim()) {
      flashStatus("本章还是空的", "warn");
      return;
    }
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
        flashStatus("先进一个项目", "warn");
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
        askConfirm("彻底删除？", "会从磁盘永久移除这份章节备份，无法再恢复。")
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
      askConfirm("清空回收站？", "会永久删除该项目回收站里的所有章节备份。")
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

  /* ---------- 章节右键菜单：上移 / 下移 / 重命名 / 删除到回收 / 导出本章 ---------- */
  var ctxIndex = 0;

  function chapterAction(act) {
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
      askConfirm("删除这一章？", "会移到项目里的「回收」目录，不会真删文件。")
        .then(function (yes) {
          if (!yes) return;
          return window.WSAPI.projectDelete(serialProject.dir, ctxIndex).then(function (r) {
            if (!r || !r.ok) throw new Error((r && r.error) || "删除失败");
            renderSerialChapters(r.chapters, r.index, r.volumes || []);
            loadSerialChapter();
            flashStatus("已移到项目里的「回收」目录", "ok");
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
    item.classList.add("cur");
    ctxIndex = Number(item.dataset.i || 0);
    openMenu([
      { id: "up", label: "上移", act: function () { chapterAction("up"); } },
      { id: "down", label: "下移", act: function () { chapterAction("down"); } },
      { id: "rename", label: "重命名", act: function () { chapterAction("rename"); } },
      { id: "delete", label: "删除到回收", danger: true,
        act: function () { chapterAction("delete"); } },
      { id: "export", label: "导出本章", act: function () { chapterAction("export"); } }
    ], { x: e.clientX, y: e.clientY });
  });

