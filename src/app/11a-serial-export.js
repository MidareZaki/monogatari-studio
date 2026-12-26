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
    if ($("#stToday")) $("#stToday").textContent = "今日 " + today.toLocaleString("zh-CN") + " / " + goal.toLocaleString("zh-CN");

    var rawDays = s.last7 || [];
    var days = rawDays.map(function (d) { return Number(d && d.chars) || 0; });
    var max = Math.max.apply(null, days.concat([1]));
    var bars = $("#sparkBars");
    if (bars) {
      bars.innerHTML = rawDays.map(function (d, i) {
        var v = Number(d && d.chars) || 0;
        var date = String((d && d.date) || "");
        var md = date.length >= 10 ? date.slice(5).replace("-", "/") : date;
        var barPct = Math.max(4, Math.round((v / max) * 100));
        var lbl = v >= 10000 ? ((v / 10000).toFixed(1).replace(/\.0$/, "") + "万")
          : (v >= 1000 ? ((v / 1000).toFixed(1).replace(/\.0$/, "") + "k") : String(v));
        return '<div class="spark-col' + (i === rawDays.length - 1 ? " today" : "") +
          '" title="' + esc(date + "：" + v.toLocaleString("zh-CN") + " 字") + '">' +
          '<span class="spark-val">' + esc(lbl) + "</span>" +
          '<div class="spark-track"><i style="height:' + barPct + '%"></i></div>' +
          '<span class="spark-date">' + esc(md) + "</span></div>";
      }).join("");
    }
    if ($("#streakText")) {
      $("#streakText").textContent = (s.streak || 0) > 0 ? ("连更 " + s.streak + " 天") : "今天还没动笔呢";
    }

    var raw84 = s.last84 || [];
    var grid = $("#heatGrid");
    if (grid && raw84.length) {
      var total84 = 0, active84 = 0, max84 = 0;
      raw84.forEach(function (d) {
        var v = Number(d && d.chars) || 0;
        total84 += v;
        if (v > 0) active84++;
        if (v > max84) max84 = v;
      });
      var scaleRef = Math.max(goal, max84, 1000);
      var weeks = ["日", "一", "二", "三", "四", "五", "六"];
      grid.innerHTML = raw84.map(function (d, i) {
        var v = Number(d && d.chars) || 0;
        var date = String((d && d.date) || "");
        var lv = v <= 0 ? 0 : (v >= scaleRef * 0.75 ? 4 : (v >= scaleRef * 0.4 ? 3 : (v >= scaleRef * 0.15 ? 2 : 1)));
        var wd = "";
        if (date.length === 10) {
          var dt = new Date(date + "T00:00:00");
          if (!isNaN(dt.getTime())) wd = "（周" + weeks[dt.getDay()] + "）";
        }
        var tip = date + wd + "：" + v.toLocaleString("zh-CN") + " 字";
        return '<button type="button" class="hm-cell lv-' + lv + (i === raw84.length - 1 ? " today on" : "") + '" data-tip="' + esc(tip) + '" title="' + esc(tip) + '" aria-label="' + esc(tip) + '"></button>';
      }).join("");
      if ($("#heatSum")) {
        var sumLbl = total84 >= 10000 ? ((total84 / 10000).toFixed(1).replace(/\.0$/, "") + " 万字") : (total84.toLocaleString("zh-CN") + " 字");
        $("#heatSum").textContent = active84 + " 天 · " + sumLbl;
      }
      var lastTip = grid.lastElementChild ? grid.lastElementChild.getAttribute("data-tip") : "";
      if ($("#heatDetail") && lastTip) $("#heatDetail").textContent = lastTip;
      if (!grid.dataset.bound) {
        grid.dataset.bound = "1";
        grid.addEventListener("mouseover", function (e) {
          var cell = e.target.closest(".hm-cell");
          if (!cell) return;
          if ($("#heatDetail")) $("#heatDetail").textContent = cell.getAttribute("data-tip") || "";
        });
        grid.addEventListener("click", function (e) {
          var cell = e.target.closest(".hm-cell");
          if (!cell) return;
          $$(".hm-cell.on", grid).forEach(function (x) { x.classList.remove("on"); });
          cell.classList.add("on");
          if ($("#heatDetail")) $("#heatDetail").textContent = cell.getAttribute("data-tip") || "";
        });
      }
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
    if (typeof paintSerialPaperHead === "function") paintSerialPaperHead();
    paintSerialSide(p);
    paintSerialLore();
    $("#wintitle").textContent = "连载 · " + p.title;
    /* 项目库 ↔ 写作界面：和阅读器「书库 ↔ 阅读器」同一套 swapBlocks（旧页 120ms 淡出，新页 240ms 淡入上浮） */
    function reveal() {
      document.body.classList.add("writing-serial");   /* 底部工具条只在这里出现 */
      /* 进入项目默认：目录展开（进度在右侧辅助区按需打开） */
      serialCols.classList.remove("collapsed");
      $("#btnSerialSide").classList.add("on");            /* 目录展开着，按钮亮起 */
      $("#btnSerialSide").title = "收起目录（Ctrl+[）";
      if (typeof scrollSerialListToCurrent === "function") scrollSerialListToCurrent();
      ANIM.listIn($("#serialList"), ".citem");
    }
    if (typeof swapBlocks === "function") swapBlocks($("#serialLibrary"), $("#serialEditor"), reveal);
    else { $("#serialLibrary").hidden = true; $("#serialEditor").hidden = false; reveal(); }
  }

  function backToSerialLibrary() {
    function reveal() {
      document.body.classList.remove("writing-serial");
      $("#wintitle").textContent = "连载 · 项目库";
      /* 写作界面里字数/进度会变：回列表时重新拉一次项目，卡片才不会还停在旧数字 */
      if (typeof loadProjects === "function") loadProjects();
    }
    if (typeof swapBlocks === "function") swapBlocks($("#serialEditor"), $("#serialLibrary"), reveal);
    else { $("#serialEditor").hidden = true; $("#serialLibrary").hidden = false; reveal(); }
  }

  /* 连载底部「设定」按钮：
     左键 = 已绑定就直接跳到设定集对应作品 / 未绑定就弹提示去绑定；
     右键 = 弹出菜单更换绑定（含「前往设定集」「取消绑定」）。 */
  function serialLoreWorks() {
    if (!window.WSAPI || !window.WSAPI.lore) return Promise.resolve([]);
    return window.WSAPI.lore().then(function (r) {
      var ws = (r && r.lore && r.lore.works) || [];
      return Array.isArray(ws) ? ws : Object.keys(ws).map(function (k) { return ws[k]; });
    }).catch(function () { return []; });
  }

  function bindSerialLore(w) {
    if (!serialProject || !serialProject.dir || !w || !w.id) return;
    window.WSAPI.projectBind(serialProject.dir, w.id).then(function (rr) {
      if (!rr || !rr.ok) throw new Error((rr && rr.error) || "绑定失败");
      serialProject.loreWorkId = w.id; paintSerialLore(); renderSerialLoreLinks();
      flashStatus("已绑定设定作品：" + (w.name || "未命名作品") + "（点击「设定」可直达）", "ok");
    }).catch(function (err) { flashStatus("绑定失败：" + err.message, "err"); });
  }

  function openSerialLoreBindMenu(anchor) {
    if (!serialProject || !serialProject.dir) { flashStatus("先打开一个连载项目吧", "warn"); return; }
    serialLoreWorks().then(function (ws) {
      var cur = serialProject ? (serialProject.loreWorkId || "") : "";
      var items = ws.map(function (w) {
        return { label: (w.id === cur ? "✓ " : "") + (w.name || "未命名作品"), act: function () { bindSerialLore(w); } };
      });
      if (!items.length) items.push({ label: "还没有设定作品：先到设定模式新建一部", disabled: true });
      if (cur) {
        items.push({ sep: true });
        items.push({ label: "前往设定集", act: function () { if (window.WSJump) window.WSJump.openLore(cur, "characters", ""); } });
        items.push({ label: "取消绑定", act: function () {
          window.WSAPI.projectBind(serialProject.dir, "").then(function () {
            serialProject.loreWorkId = ""; paintSerialLore(); renderSerialLoreLinks(); flashStatus("已取消设定作品绑定", "ok");
          }).catch(wsCatch("app"));
        } });
      }
      openMenu(items, { anchor: anchor, placement: "up" });
    }).catch(wsCatch("app"));
  }

  if ($("#btnSerialLore")) {
    $("#btnSerialLore").addEventListener("click", function (e) {
      e.stopPropagation();
      if (!serialProject || !serialProject.dir) { flashStatus("先打开一个连载项目吧", "warn"); return; }
      if (!window.WSAPI || !window.WSAPI.lore) return;
      var dir = serialProject.dir;
      var wid = serialProject.loreWorkId || "";
      if (!wid) {
        /* 还没绑定：提示去绑定（右键按钮选作品） */
        flashStatus("还没绑定设定作品——右键「设定」按钮选一部作品绑定", "warn");
        if (window.osd) window.osd("还没绑定设定作品 · 右键「设定」按钮选一部绑定");
        return;
      }
      serialLoreWorks().then(function (ws) {
        if (!serialProject || serialProject.dir !== dir) return;
        var hit = null;
        ws.forEach(function (w) { if (w.id === wid) hit = w; });
        if (!hit) {
          serialProject.loreWorkId = ""; paintSerialLore(); renderSerialLoreLinks();
          flashStatus("之前绑定的设定作品不在了——右键「设定」按钮重新绑定", "warn");
          return;
        }
        if (window.WSJump) window.WSJump.openLore(wid, "characters", "");
      });
    });
    $("#btnSerialLore").addEventListener("contextmenu", function (e) {
      e.preventDefault();
      e.stopPropagation();
      /* 事件回调返回后 e.currentTarget 会变成 null：异步 openMenu 之前先接住按钮引用 */
      var anchor = e.currentTarget;
      openSerialLoreBindMenu(anchor);
    });
  }

  $("#btnSerialBack").addEventListener("click", backToSerialLibrary);

  /* 导入 TXT 拆章：一个或多个 txt/md → 每个按章拆成连载项目 */
  function importProjectsFromPaths(paths) {
    paths = (paths || []).filter(function (p) { return /\.(txt|md)$/i.test(String(p || "")); });
    if (!paths.length) { flashStatus("挑一个 .txt 或 .md 文件", "warn"); return; }
    var i = 0, okCount = 0, failCount = 0, firstErr = "";
    function step() {
      if (i >= paths.length) {
        if (window.WSAPI && window.WSAPI.available) loadProjects();
        flashStatus("已导入 " + okCount + " 个项目" + (failCount ? "，失败 " + failCount + "（" + firstErr + "）" : ""), failCount ? "warn" : "ok");
        return;
      }
      var p = paths[i++];
      flashStatus("正在导入 " + i + "/" + paths.length + " …", "warn");
      window.WSAPI.projectImport(p).then(function (r) {
        if (r && r.ok) okCount++; else { failCount++; if (!firstErr) firstErr = (r && r.error) || "导入失败"; }
      }).catch(function (e) {
        failCount++; if (!firstErr) firstErr = e.message || "导入失败";
      }).then(step);
    }
    step();
  }
  if ($("#btnImportProject")) {
    $("#btnImportProject").addEventListener("click", function () {
      if (window.WSAPI && window.WSAPI.available && window.pywebview && window.pywebview.api && window.pywebview.api.pick_files) {
        window.pywebview.api.pick_files().then(function (list) { if (list && list.length) importProjectsFromPaths(list); });
        return;
      }
      askText("导入 TXT 拆章（粘贴 .txt 或 .md 文件路径）", "", false).then(function (v) {
        if (v == null) return;
        importProjectsFromPaths([String(v).trim()]);
      });
    });
  }
  /* 项目库顶栏：打开导出文件夹 */
  var btnExportFolder = $("#btnExportFolder");
  if (btnExportFolder) {
    btnExportFolder.addEventListener("click", function () {
      if (!window.WSAPI || !window.WSAPI.openFolder) return;
      window.WSAPI.openFolder("exports").then(function (r) {
        if (r && r.ok) flashStatus("已打开导出文件夹", "ok");
      }).catch(wsCatch("app"));
    });
  }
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
      ch: 1, done: 0, words: "0", c1: c[0], c2: c[1], c3: c[2], art: c[3]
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
      out.push(n ? (n.dataset.raw || n.textContent) : "");
    });
    return out;
  }

  /* ---------- 连载：新建 / 导出整本 ---------- */
  /* ---------- 新建：先选「新建卷 / 新建章节」 ---------- */
  function newChapterAction(asVolume) {
    if (!serialProject || !serialProject.dir) return;
    /* 新建章节：不再弹命名框，直接建一个「未命名章节」，标题到纸页第一行里改 */
    if (!asVolume) {
      var appendDir = serialProject.dir;
      ensureSerialSaved().then(function (ok) {
        if (!ok) { flashStatus("当前章保存失败，先没新建", "warn"); return; }
        return window.WSAPI.projectAppend(appendDir, "未命名章节").then(function (r) {
          if (!r || !r.ok) throw new Error((r && r.error) || "新建失败");
          renderSerialChapters(r.chapters, r.index, r.volumes || []);
          window.__wsFocusPaperTitle = true;
          loadSerialChapter();
          flashStatus("已新建：未命名章节", "ok");
        });
      }).catch(function (e) {
        flashStatus("新建失败：" + e.message, "err");
      });
      return;
    }
    askText("新卷名称（例如：第七卷 青年期 「xxx篇」）", "", true).then(function (name) {
      if (name === null) return;          /* 只有「取消」才返回 null，留空会返回 "" */
      if (!name) {
        flashStatus("卷名不能为空", "warn");
        return;
      }
      /* 新建卷：卷名写进 volume，章节名固定「卷首」 */
      return ensureSerialSaved().then(function (ok) {
        if (!ok) throw new Error("当前章保存失败，先没新建");
        return window.WSAPI.projectAppend(serialProject.dir, "卷首", name).then(function (r) {
          if (!r || !r.ok) throw new Error((r && r.error) || "新建失败");
          renderSerialChapters(r.chapters, r.index, r.volumes || []);
          window.__wsFocusPaperTitle = true;
          loadSerialChapter();
          flashStatus("已新建卷：" + name, "ok");
        });
      });
    }).catch(function (e) {
      flashStatus("新建失败：" + e.message, "err");
    });
  }

  $("#btnNewChapter").addEventListener("click", function (e) {
    e.stopPropagation();
    if (!serialProject || !serialProject.dir) {
      flashStatus("先打开一个连载项目吧", "warn");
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

  function rememberExport(dir, index, path, fmt) {
    try {
      var m = readExportMap();
      m[String(dir || "")] = { path: path, index: (index === undefined ? null : index), format: fmt || "txt" };
      localStorage.setItem(EXPORT_KEY, JSON.stringify(m));
    } catch (e) { /* 隐私模式等场景静默 */ }
  }

  function shortExportName(p) {
    var s = String(p || "").split("\\").pop();
    return s.length > 22 ? s.slice(0, 20) + "…" : s;
  }
