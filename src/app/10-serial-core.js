  /* ================================================================
     连载项目库：与阅读书库是两套数据（阅读=导入的 txt，连载=写作项目）
     ================================================================ */
  var projects = [];
  var nextProjectId = 5;
  var serialGrid = $("#serialGrid");
  var serialProject = null;
  var serialChapter = 0;
  var serialChapterFile = "";
  var serialChapterChars = 0;

  /* 后端项目 → 卡片数据（id 用目录路径，保证能在磁盘上定位） */
  function mapProject(p) {
    var c = coverFor(p.dir || p.title);
    return {
      id: p.dir, dir: p.dir, title: p.title, sub: "连载项目",
      ch: p.chapters, done: p.done, words: fmtWords(p.chars),
      chars: Number(p.chars) || 0,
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
    }).catch(wsCatch("app"));
  }

  /* 用真实章节目录重建左侧章节列表 */
  /* 卷折叠状态（内存里记，重新打开界面保留） */
  var collapsedVols = {};
  /* 正在拖拽的章节序号（−1 = 没在拖） */
  var dragChapIdx = -1;

  function renderSerialChapters(chapTitles, cur, volumes) {
    var box = $("#serialList");
    if (!box) return;
    serialChapter = cur || 0;
    volumes = volumes || [];

    var html = "";
    var lastVol = null;
    chapTitles.forEach(function (t, i) {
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
        '<span class="cname" data-raw="' + esc(t) + '">' + esc(String(t || "").replace(/^\d{3}\s+/, "")) + '</span>' +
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
        renderSerialChapters(chapTitles, serialChapter, volumes);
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
        } catch (err) { wsLog("app", err); }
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
        try { e.dataTransfer.dropEffect = "move"; } catch (err) { wsLog("app", err); }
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
    }).catch(wsCatch("app"));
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

  function paintSerialLore() {
    var btn = $("#btnSerialLore");
    if (!btn) return;
    if (!window.WSAPI || !window.WSAPI.available || !window.WSAPI.lore) { btn.textContent = "设定：未连接"; return; }
    window.WSAPI.lore().then(function (r) {
      var doc = r && r.lore, ws = (doc && doc.works) || [], hit = null;
      ws.forEach(function (w) { if (serialProject && w.id === serialProject.loreWorkId) hit = w; });
      btn.textContent = hit ? ("设定：" + (hit.name || "未命名")) : "设定：未绑定";
    }).catch(function () { btn.textContent = "设定：未绑定"; });
  }
  function renderSerialLoreLinks() {
    var box = $("#serialLoreLinks");
    if (!box) return;
    var links = (window.WSLore && window.WSLore.linkedOutlines && serialProject && serialProject.dir && serialChapterFile)
      ? window.WSLore.linkedOutlines(serialProject.dir, serialChapterFile) : [];
    if (!links.length) { box.hidden = true; box.innerHTML = ""; return; }
    box.hidden = false;
    box.innerHTML = '<span class="sll-title">本章关联大纲：</span>' + links.map(function (x) {
      return '<button type="button" class="sll-chip' + (x.resolved ? " done" : "") + '" data-wid="' + esc(x.workId || "") + '" data-oid="' + esc(x.id || "") + '">' +
        (x.resolved ? "✓ " : (x.foreshadow ? "伏笔·" : "")) + esc(x.title || "未命名") + "</button>";
    }).join("");
    $$(".sll-chip", box).forEach(function (b) {
      b.addEventListener("click", function () { if (window.WSJump) window.WSJump.openLore(b.dataset.wid, "outlines", b.dataset.oid); });
    });
  }
  function loadSerialChapter() {
    if (!serialProject || !serialProject.dir || !window.WSAPI || !window.WSAPI.available) return;
    window.WSAPI.project(serialProject.dir, serialChapter).then(function (r) {
      if (!r || !r.ok || !cmSerial) return;
      serialChapterFile = (r.files || [])[serialChapter] || "";
      serialChapterChars = (r.text || "").replace(/\s/g, "").length;
      renderSerialLoreLinks();
      setDocText(cmSerial, r.text);
      dirty = false;
      clearAutosave();
      setSaveState("已打开 " + r.title);
      $("#wbTitle").textContent = serialProject.title + " · " + r.title;
      $("#wintitle").textContent = "连载 · " + serialProject.title + " · " + r.title;
      paintSerialGauge((r.text || "").replace(/\s/g, "").length);
      paintWordCount();
    }).catch(wsCatch("app"));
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
      if (!kw) return true;
      if (window.wsNameMatch) return window.wsNameMatch((p.title || "") + " " + (p.sub || ""), kw);
      return p.title.indexOf(kw) >= 0 || p.sub.indexOf(kw) >= 0;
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
  function projAction(proj, act) {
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
  }

  if (serialGrid) {
    serialGrid.addEventListener("contextmenu", function (e) {
      var card = e.target.closest(".bookcard");
      if (!card || !window.WSAPI || !window.WSAPI.available) return;
      var hit = null;
      projects.forEach(function (p) { if (String(p.id) === String(card.dataset.id)) hit = p; });
      if (!hit || !hit.real) return;
      e.preventDefault();
      openMenu([
        { label: "更换封面…", act: function () { projAction(hit, "cover"); } },
        { label: "恢复默认封面", act: function () { projAction(hit, "cover-reset"); } }
      ], { x: e.clientX, y: e.clientY });
    });
  }

  function openSerialBook(id, startIndex) {
    var p = null, i;
    for (i = 0; i < projects.length; i++) {
      if (String(projects[i].id) === String(id)) p = projects[i];
    }
    if (!p) return;

    /* 真实项目：先拉 project.json 与最后一章正文（-1 = 最后一章） */
    if (p.real && p.dir && window.WSAPI && window.WSAPI.available) {
      window.WSAPI.project(p.dir, startIndex).then(function (r) {
        if (!r || !r.ok) {
          flashStatus("打不开项目：" + ((r && r.error) || "未知错误"), "err");
          return;
        }
        serialProject = p;
        serialProject.goal = (r.project && r.project.goal) || 3000;
        serialProject.loreWorkId = (r.project && r.project.loreWorkId) || p.loreWorkId || "";
        serialChapterFile = (r.files && r.files[r.index]) || "";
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

  /* ---------- 每日字数统计：侧栏今日卡 + 连载仪表 + 7 天柱状图 ----------
     （只保留下面这一份 loadStats；以前这里还有一份同名函数，被后者覆盖成死代码） */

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

