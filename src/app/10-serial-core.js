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
      c1: c[0], c2: c[1], c3: c[2], art: c[3], real: true,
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
        serialGrid.innerHTML = window.emptyHTML({ icon: "pen", title: "还没有连载项目", desc: "建一部作品，分卷管理章节、大纲、设定集与每日字数", btnText: "＋ 新建项目", btnTarget: "#btnNewProj" });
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

  /* 把当前章节（.citem.on，也就是最后一次打开 / 选中的那章）滚到目录列表中间：
     进入连载模式、重新渲染目录（换项目 / 排序 / 增删章 / 展开卷）后都会调用。 */
  function scrollSerialListToCurrent() {
    var box = $("#serialList");
    if (!box || !box.clientHeight) return;
    var cur = box.querySelector(".citem.on") || box.querySelector(".citem.cur");
    if (!cur) return;
    var br = box.getBoundingClientRect();
    var cr = cur.getBoundingClientRect();
    var target = box.scrollTop + (cr.top - br.top) - (box.clientHeight - cr.height) / 2;
    var max = Math.max(0, box.scrollHeight - box.clientHeight);
    box.scrollTop = Math.max(0, Math.min(max, target));
  }

  var serialChapTitles = [];
  var serialChapVolumes = [];

  function renderSerialChapters(chapTitles, cur, volumes, opts) {
    var box = $("#serialList");
    if (!box) return;
    serialChapter = cur || 0;
    volumes = volumes || [];
    serialChapTitles = chapTitles.slice();
    serialChapVolumes = volumes.slice();

    /* 仅在非手动折叠（切章/新建/重开）时确保当前章所在卷展开，避免手动点卷标题收起被瞬间顶回 */
    if (chapTitles.length && !(opts && opts.keepFold)) {
      var curVol = volumes[serialChapter] || "";
      collapsedVols[curVol] = false;
    }

    var volCounts = {};
    chapTitles.forEach(function (_t, i) {
      var v = volumes[i] || "";
      volCounts[v] = (volCounts[v] || 0) + 1;
    });

    var html = "";
    var lastVol = null;
    chapTitles.forEach(function (t, i) {
      var v = volumes[i] || "";
      if (v !== lastVol) {
        if (lastVol !== null) html += "</div></div></div>";
        var folded = !!collapsedVols[v];
        html += '<div class="vol-group' + (folded ? "" : " open") + '" data-vol-group="' + esc(v) + '">' +
          '<button class="vol vtoggle" type="button" data-vol="' + esc(v) + '" aria-expanded="' + (!folded) + '">' +
          '<span class="vcaret" aria-hidden="true"><svg viewBox="0 0 12 12"><path d="M4 2.5L8 6L4 9.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span>' +
          '<span class="vtitle">' + (v ? esc(v) : "未分卷") + '</span>' +
          '<span class="vcnt">' + (volCounts[v] || 0) + '</span></button>' +
          '<div class="vol-branch"' + (folded ? " inert" : "") + '><div class="vol-branch-inner">';
        lastVol = v;
      }
      var cleanName = String(t || "").replace(/^\d{3}\s+/, "");
      html += '<div class="citem' + (i === serialChapter ? " on" : "") + '" data-i="' + i + '"' +
        ' draggable="true" data-tip="' + esc(cleanName) + '">' +
        '<span class="cnum">' + String(i + 1).padStart(3, "0") + '</span>' +
        '<span class="cname" data-raw="' + esc(t) + '">' + esc(cleanName) + '</span>' +
        '<span class="cops">' +
          '<button data-op="del" title="放进回收站">✕</button>' +
        '</span></div>';
    });
    if (lastVol !== null) html += "</div></div></div>";
    box.innerHTML = html;
    syncPaperEndNav();

    /* 点卷标题平滑折叠 / 展开这一卷（原地切换 DOM，保留 CSS Grid 高度动画） */
    $$(".vtoggle", box).forEach(function (el) {
      el.addEventListener("click", function (e) {
        e.stopPropagation();
        var key = el.dataset.vol || "";
        var nextFolded = !collapsedVols[key];
        collapsedVols[key] = nextFolded;
        var grp = el.closest(".vol-group");
        if (grp) {
          grp.classList.toggle("open", !nextFolded);
          el.setAttribute("aria-expanded", nextFolded ? "false" : "true");
          var br = grp.querySelector(".vol-branch");
          if (br) br.inert = nextFolded;
        } else {
          renderSerialChapters(chapTitles, serialChapter, volumes, { keepFold: true });
        }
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
        var wantIdx = Number(el.dataset.i);
        if (wantIdx === serialChapter) return;   /* 点的是当前章：不动，免得把没保存的改动刷掉 */
        ensureSerialSaved().then(function (ok) {
          if (!ok) { flashStatus("当前章保存失败，先留在这一章（5 秒后自动重试）", "warn"); return; }
          serialChapter = wantIdx;
          $$(".citem", box).forEach(function (x) {
            x.classList.remove("cur");
            x.classList.toggle("on", x === el);
          });
          syncPaperEndNav();
          loadSerialChapter();
        });
      });
      el.addEventListener("dblclick", function (e) {
        if (e.target.closest && e.target.closest(".cops")) return;
        if (!serialProject || !serialProject.dir) return;
        var idx = Number(el.dataset.i);
        var curName = serialChapTitles[idx] || "";
        askText("重命名章节", curName).then(function (name) {
          if (!name || name === curName) return;
          window.WSAPI.projectRename(serialProject.dir, idx, name).then(function (r) {
            if (!r || !r.ok) throw new Error((r && r.error) || "重命名失败");
            renderSerialChapters(r.chapters, serialChapter, r.volumes || []);
            if (idx === serialChapter) setSerialPaperTitle(name);
            flashStatus("已重命名为：" + name, "ok");
          }).catch(function (err) {
            flashStatus("重命名失败：" + err.message, "err");
          });
        });
      });
    });
    scrollSerialListToCurrent();
  }

  /* 章节标题就地编辑（点击 #wbTitle 直接改当前章名，适配 Lucian #033） */
  (function bindInlineChapTitle() {
    var wb = $("#wbTitle");
    if (!wb || wb.dataset.inlineBound) return;
    wb.dataset.inlineBound = "1";
    wb.title = "点击直接修改当前章节标题";
    wb.classList.add("wb-title-editable");
    wb.addEventListener("click", function () {
      if (!serialProject || !serialProject.dir || wb.querySelector("input")) return;
      var idx = serialChapter;
      var curName = serialChapTitles[idx] || "";
      if (!curName) return;
      var origHtml = wb.textContent;
      var inp = document.createElement("input");
      inp.type = "text";
      inp.className = "wb-inline-title";
      inp.value = curName;
      wb.textContent = "";
      wb.appendChild(inp);
      inp.focus();
      inp.select();
      var done = false;
      function finish(commit) {
        if (done) return;
        done = true;
        var next = (inp.value || "").trim();
        if (!commit || !next || next === curName) {
          wb.textContent = origHtml;
          return;
        }
        window.WSAPI.projectRename(serialProject.dir, idx, next).then(function (r) {
          if (!r || !r.ok) throw new Error((r && r.error) || "重命名失败");
          renderSerialChapters(r.chapters, serialChapter, r.volumes || []);
          setSerialPaperTitle(next);
          wb.classList.remove("title-saved-flash");
          void wb.offsetWidth;
          wb.classList.add("title-saved-flash");
          flashStatus("章节已重命名为：" + next, "ok");
        }).catch(function (err) {
          wb.textContent = origHtml;
          flashStatus("重命名失败：" + err.message, "err");
        });
      }
      inp.addEventListener("keydown", function (e) {
        if (e.key === "Enter") { e.preventDefault(); finish(true); }
        else if (e.key === "Escape") { e.preventDefault(); finish(false); }
      });
      inp.addEventListener("blur", function () { finish(true); });
    });
  })();

  function syncPaperEndNav() {
    var box = $("#paperEnd");
    var prev = $("#btnPrevChap");
    var next = $("#btnNextChap");
    if (!box || !prev || !next) return;
    var n = serialChapTitles.length;
    box.hidden = n <= 1;
    prev.disabled = serialChapter <= 0;
    next.disabled = serialChapter >= n - 1;
  }

  function stepSerialChapter(delta) {
    if (!serialProject || !serialProject.dir) return;
    var want = serialChapter + delta;
    if (want < 0 || want >= serialChapTitles.length) return;
    var dir = serialProject.dir;
    ensureSerialSaved().then(function (ok) {
      if (!ok) { flashStatus("当前章保存失败，先没切过去", "warn"); return; }
      if (!serialProject || serialProject.dir !== dir) return;
      serialChapter = want;
      renderSerialChapters(serialChapTitles, serialChapter, serialChapVolumes);
      loadSerialChapter();
    });
  }

  if ($("#btnPrevChap")) $("#btnPrevChap").addEventListener("click", function () { stepSerialChapter(-1); });
  if ($("#btnNextChap")) $("#btnNextChap").addEventListener("click", function () { stepSerialChapter(1); });
  document.addEventListener("keydown", function (e) {
    if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (document.body.dataset.mode !== "serial") return;
    var ed = $("#serialEditor");
    if (!ed || ed.hidden) return;
    if (e.key === "ArrowUp") { e.preventDefault(); stepSerialChapter(-1); }
    else if (e.key === "ArrowDown") { e.preventDefault(); stepSerialChapter(1); }
  });

  /* 章节操作后统一重新拉一次目录（带卷信息）。
     P0：先确保当前章未保存的改动落盘（保存失败就先不动），再拉新目录，避免晚来的整章重载把刚打的字冲掉 */
  function reloadSerialChapters(index) {
    if (!serialProject || !serialProject.dir) return;
    var dir = serialProject.dir;
    ensureSerialSaved().then(function (ok) {
      if (!ok) { flashStatus("当前章保存失败，先没刷新目录", "warn"); return; }
      if (!serialProject || serialProject.dir !== dir) return;
      return window.WSAPI.project(dir, index || 0).then(function (r) {
        if (!r || !r.ok) return;
        if (!serialProject || serialProject.dir !== dir) return;
        renderSerialChapters(r.chapters, r.index, r.volumes || []);
        loadSerialChapter();
      });
    }).catch(wsCatch("app"));
  }

  function doMoveChapter(index, delta) {
    if (!serialProject || !serialProject.dir) return;
    var dir = serialProject.dir;
    ensureSerialSaved().then(function (ok) {
      if (!ok) { flashStatus("当前章保存失败，先没移动", "warn"); return; }
      return window.WSAPI.projectMove(dir, index, delta).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.error) || "移动失败");
        reloadSerialChapters(index + delta);
        flashStatus(delta < 0 ? "已上移" : "已下移", "ok");
      });
    }).catch(function (e) {
      flashStatus("移动失败：" + e.message, "err");
    });
  }

  /* 拖拽后按新顺序重排：正文不动，只更新目录与当前章节下标 */
  function moveChapterTo(from, to) {
    if (!serialProject || !serialProject.dir) return;
    var prevTitle = currentChapterTitles()[serialChapter] || "";
    var dir = serialProject.dir;
    ensureSerialSaved().then(function (ok) {
      if (!ok) { flashStatus("当前章保存失败，先没排序", "warn"); return; }
      return window.WSAPI.projectMoveTo(dir, from, to).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.error) || "排序失败");
        var list = r.chapters || [];
        var cur = list.indexOf(prevTitle);
        if (cur < 0) cur = 0;
        serialChapter = cur;
        renderSerialChapters(list, cur, r.volumes || []);
        flashStatus("已移动到第 " + (r.index + 1) + " 章", "ok");
      });
    }).catch(function (e) {
      flashStatus("排序失败：" + e.message, "err");
    });
  }

  function doDeleteChapter(index) {
    if (!serialProject || !serialProject.dir) return;
    var dir = serialProject.dir;
    ensureSerialSaved().then(function (ok) {
      if (!ok) { flashStatus("当前章保存失败，先没删除", "warn"); return; }
      return window.WSAPI.projectDelete(dir, index).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.error) || "删除失败");
        reloadSerialChapters(Math.max(0, index - 1));
        flashStatus("已放进项目里的「回收」目录", "ok");
      });
    }).catch(function (e) {
      flashStatus("删除失败：" + e.message, "err");
    });
  }

  function paintSerialLore() {
    var btn = $("#btnSerialLore");
    if (!btn) return;
    function apply(hit) {
      /* 这个按钮不是开关：不常亮（进界面时不应带 .on）；绑定状态只写在 title / aria-label 里 */
      btn.classList.remove("on");
      if (hit) {
        btn.title = "设定：" + (hit.name || "未命名") + "（点击打开设定集 · 右键更换绑定）";
        btn.setAttribute("aria-label", "设定：" + (hit.name || "未命名"));
      } else {
        btn.title = "设定：未绑定（点击提示 · 右键绑定设定作品）";
        btn.setAttribute("aria-label", "设定：未绑定");
      }
    }
    if (!window.WSAPI || !window.WSAPI.available || !window.WSAPI.lore) { apply(null); return; }
    window.WSAPI.lore().then(function (r) {
      var doc = r && r.lore, ws = (doc && doc.works) || [], hit = null;
      if (!Array.isArray(ws) && ws && typeof ws === "object") ws = Object.keys(ws).map(function (k) { return ws[k]; });
      ws.forEach(function (w) { if (serialProject && w.id === serialProject.loreWorkId) hit = w; });
      apply(hit);
    }).catch(function () { apply(null); });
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
  /* 纸页页眉：左 = 项目名，右 = 当前章名（读 #wbTitle 的「项目 · 章」） */
  function paintSerialPaperHead() {
    var l = $("#paperHeadLeft"), r = $("#paperHeadRight");
    if (!l || !r) return;
    var raw = ($("#wbTitle") && $("#wbTitle").textContent) || "";
    var parts = raw.split(" · ");
    l.textContent = parts[0] || "";
    r.textContent = parts.length > 1 ? parts.slice(1).join(" · ") : "";
  }

  /* ---------- 纸页第一行：大号宋体章节标题（改这里 = 改章节名，目录跟着变） ---------- */
  function setSerialPaperTitle(title) {
    var el = $("#paperTitle");
    var t = String(title || "").replace(/^\d{3}\s+/, "");
    if (el && document.activeElement !== el) el.textContent = t;
    if (!serialProject) return;
    if ($("#wbTitle")) $("#wbTitle").textContent = serialProject.title + " · " + t;
    if ($("#wintitle")) $("#wintitle").textContent = "连载 · " + serialProject.title + " · " + t;
    paintSerialPaperHead();
  }

  function initPaperTitle() {
    var el = $("#paperTitle");
    if (!el || el.__wsBound) return;
    el.__wsBound = true;
    var before = "";
    el.addEventListener("focus", function () { before = (el.textContent || "").trim(); });
    el.addEventListener("keydown", function (e) {
      if (e.isComposing) return;
      if (e.key === "Enter") {
        e.preventDefault();
        el.blur();
        if (cmSerial) {
          try {
            cmSerial.dispatch({ selection: { anchor: 0 } });
            cmSerial.focus();
          } catch (_err) { /* 忽略 */ }
        }
      }
      else if (e.key === "Escape") { e.preventDefault(); el.textContent = before; el.blur(); }
    });
    el.addEventListener("paste", function (e) {
      var cd = e.clipboardData || window.clipboardData;
      var txt = cd ? String(cd.getData("text") || "").replace(/\s+/g, " ").trim() : "";
      e.preventDefault();
      if (!txt) return;
      if (document.execCommand) document.execCommand("insertText", false, txt);
      else el.textContent = (el.textContent || "") + txt;
    });
    el.addEventListener("input", function () {
      if ((el.textContent || "").indexOf("\n") >= 0) el.textContent = el.textContent.replace(/\s+/g, " ");
    });
    el.addEventListener("blur", function () {
      if (!serialProject || !serialProject.dir || !window.WSAPI || !window.WSAPI.available) return;
      var name = (el.textContent || "").replace(/\s+/g, " ").trim();
      if (!name) { name = before || "未命名章节"; el.textContent = name; }
      if (name === before) return;
      var dir = serialProject.dir, idx = serialChapter;
      window.WSAPI.projectRename(dir, idx, name).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.error) || "重命名失败");
        if (!serialProject || serialProject.dir !== dir || serialChapter !== idx) return;
        renderSerialChapters(r.chapters || [], serialChapter, r.volumes || []);
        setSerialPaperTitle(name);
        flashStatus("已重命名为：" + name, "ok");
      }).catch(function (err) {
        el.textContent = before || "";
        flashStatus("重命名失败：" + err.message, "err");
      });
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initPaperTitle);
  else initPaperTitle();

  /* P0：切换章节 / 项目、重排、删除、新建之前，先把当前章还没存的改动落盘（走 saveNow 串行队列）。
     保存失败（dirty 还在）时返回 false，调用方先别切，等 5 秒自动重试或手动 Ctrl+S */
  function ensureSerialSaved() {
    if (!dirty) return Promise.resolve(true);
    if (!(document.body.dataset.mode === "serial" && serialProject && serialProject.dir &&
          cmSerial && window.WSAPI && window.WSAPI.available)) return Promise.resolve(true);
    return Promise.resolve(saveNow(true)).then(function () { return !dirty; }, function () { return !dirty; });
  }

  var serialLoadSeq = 0;   /* 连载章节加载序号：晚到的旧响应一律丢弃，避免把别的章灌进当前正文 */
  var serialOpenSeq = 0;   /* 打开项目的请求序号：快速连点两张卡时，晚到的旧响应一律丢弃 */
  function loadSerialChapter() {
    if (!serialProject || !serialProject.dir || !window.WSAPI || !window.WSAPI.available) return;
    var seq = ++serialLoadSeq;
    var dir = serialProject.dir, chIdx = serialChapter, proj = serialProject;
    window.WSAPI.project(dir, chIdx).then(function (r) {
      if (seq !== serialLoadSeq) return;                                   /* 已点了别的章 / 别的项目 */
      if (!serialProject || serialProject !== proj || serialProject.dir !== dir || serialChapter !== chIdx) return;
      if (!r || !r.ok || !cmSerial) return;
      serialChapterFile = (r.files || [])[chIdx] || "";
      serialChapterChars = (r.text || "").replace(/\s/g, "").length;
      renderSerialLoreLinks();
      setDocText(cmSerial, r.text);
      if (typeof applySerialStyleData === "function") applySerialStyleData(r.styles || []);
      dirty = false;
      clearAutosave();
      setSaveState("已打开 " + r.title);
      setSerialPaperTitle(r.title);
      paintSerialGauge((r.text || "").replace(/\s/g, "").length);
      paintWordCount();
      syncPaperEndNav();
      var desk = document.querySelector("#view-serial .paper-desk");
      if (desk) desk.scrollTop = 0;
      var paper = $("#serialPaper");
      if (paper && !ANIM.reduced()) {
        paper.style.opacity = "0.45";
        paper.style.transform = "translateY(4px)";
        requestAnimationFrame(function () {
          paper.style.transition = "opacity 140ms cubic-bezier(.16,1,.3,1), transform 140ms cubic-bezier(.16,1,.3,1)";
          paper.style.opacity = "1";
          paper.style.transform = "none";
          setTimeout(function () {
            paper.style.transition = "";
            paper.style.opacity = "";
            paper.style.transform = "";
          }, 160);
        });
      }
      if (window.__wsFocusPaperTitle) {
        window.__wsFocusPaperTitle = false;
        var pt = $("#paperTitle");
        if (pt) {
          pt.focus();
          try {
            var rg = document.createRange();
            rg.selectNodeContents(pt);
            var sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(rg);
          } catch (_err) { /* 忽略 */ }
        }
      }
    }).catch(wsCatch("app"));
  }

  function projectCardHTML(p) {
    var pct = p.ch ? Math.round((p.done / p.ch) * 100) : 0;
    var inner = p.cover
      ? '<img class="cover-img" src="' + esc(p.cover) + '" alt="">' +
        '<i class="cv-progress" style="width:' + pct + '%"></i>' +
        '<span class="cvhover">继续写 →</span>'
      : '<i class="cv-art" aria-hidden="true"></i>' +
        '<span class="cv-wm" aria-hidden="true">' + esc(coverMark(p.title)) + '</span>' +
        '<span class="cv-top">' + esc(p.sub) + '</span>' +
        '<span class="cv-title">' + esc(p.title) + '</span>' +
        '<span class="cv-meta">已写 ' + p.done + ' / ' + p.ch + ' 章</span>' +
        '<i class="cv-progress" style="width:' + pct + '%"></i>' +
        '<span class="cvhover">继续写 →</span>';
    return '<button class="bookcard" data-id="' + esc(String(p.id)) + '" aria-label="打开项目 ' + esc(p.title) + '">' +
      '<span class="cover' + (p.cover ? " has-img" : "") + '"' +
        (p.cover ? "" : ' data-art="' + (p.art || 0) + '"') +
        ' style="--c1:' + p.c1 + ';--c2:' + p.c2 + ';--c3:' + (p.c3 || "#7f9cf5") + '">' +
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
      : window.emptyHTML({ icon: "pen", title: "还没有连载项目", desc: "建一部作品，分卷管理章节、大纲、设定集与每日字数", btnText: "＋ 新建项目", btnTarget: "#btnNewProj" });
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

  /* 删掉整个项目（右键项目卡 → 删除项目）：后端 rmtree 整个项目文件夹，二次确认 */
  function removeProject(proj) {
    if (!proj || !proj.dir) return;
    askConfirm("删除项目「" + (proj.title || "未命名") + "」？",
      "整个项目文件夹都会被删掉：章节、回收站里的备份、封面记录一起没，找不回来。想留着的话请先导出",
      { danger: true, okLabel: "删除项目" }).then(function (ok) {
      if (!ok) return;
      window.WSAPI.projectRemove(proj.dir).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.error) || "删除失败");
        flashStatus("已删除项目：" + (proj.title || ""), "ok");
        loadProjects();
      }).catch(function (err) {
        flashStatus("删除项目失败：" + err.message, "err");
      });
    });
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
        { label: "恢复默认封面", act: function () { projAction(hit, "cover-reset"); } },
        { sep: true },
        { label: "删除项目…", danger: true, act: function () { removeProject(hit); } }
      ], { x: e.clientX, y: e.clientY });
    });
  }

  function openSerialBook(id, startIndex) {
    var p = null, i;
    for (i = 0; i < projects.length; i++) {
      if (String(projects[i].id) === String(id)) p = projects[i];
    }
    if (!p) return;
    var openSeq = ++serialOpenSeq;

    /* 真实项目：先拉 project.json 与最后一章正文（-1 = 最后一章） */
    if (p.real && p.dir && window.WSAPI && window.WSAPI.available) {
      var reqDir = p.dir;
      ensureSerialSaved().then(function (ok) {
        if (openSeq !== serialOpenSeq) return;
        if (!ok) { flashStatus("当前章保存失败，先没切换项目", "warn"); return; }
        return window.WSAPI.project(reqDir, startIndex).then(function (r) {
          if (openSeq !== serialOpenSeq) return;                 /* 过期响应：又点开了别的项目 */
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
        });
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


  /* ================================================================
     连载发布页快捷跳转圆球：左键打开当前站点，右键配置多站点
     ================================================================ */
  var pubDraftSites = null;
  var pubDraftCurrentId = "";

  function pubNormalizeUrl(raw) {
    var u = String(raw || "").trim();
    if (!u) return "";
    if (!/^https?:\/\//i.test(u)) {
      if (/^[\w.-]+\.[a-z]{2,}(?:[/:?#].*)?$/i.test(u)) u = "https://" + u;
      else return "";
    }
    try {
      var parsed = new URL(u);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
      return parsed.href;
    } catch (e) {
      return "";
    }
  }

  function pubActiveSite() {
    var hit = null;
    (publishSites || []).forEach(function (x) { if (x && x.id === publishActiveId) hit = x; });
    return hit;
  }

  function renderPubBall() {
    var ball = $("#serialPubBall");
    var btn = $("#btnPubPage");
    var active = pubActiveSite();
    var label = active
      ? ("发布页：" + (active.name || "发布页") + "（左键打开 / 右键设置）")
      : "发布页：还没设置，点一下就能配好";
    var aria = active ? ("打开发布页：" + (active.name || "发布页")) : "配置发布页";
    [ball, btn].forEach(function (el) {
      if (!el) return;
      el.title = label;
      el.setAttribute("aria-label", aria);
      el.classList.toggle("is-empty", !active);
    });
  }

  function openExternalUrl(url) {
    var clean = pubNormalizeUrl(url);
    if (!clean) { flashStatus("这个链接好像不太对，要带上 http:// 或 https:// 开头", "warn"); return false; }
    if (window.pywebview && window.pywebview.api && typeof window.pywebview.api.open_external === "function") {
      try {
        window.pywebview.api.open_external(clean).then(function (r) {
          if (r && r.ok === false) flashStatus("打开失败：" + (r.error || "未知错误"), "err");
        }).catch(function (e) { flashStatus("打开失败：" + ((e && e.message) || e), "err"); });
      } catch (e) {
        flashStatus("打开失败：" + ((e && e.message) || e), "err");
      }
    } else {
      try {
        window.open(clean, "_blank", "noopener,noreferrer");
      } catch (e) {
        flashStatus("打开失败：" + ((e && e.message) || e), "err");
        return false;
      }
    }
    return true;
  }

  function openPubBallLink() {
    var active = pubActiveSite();
    if (!active) {
      flashStatus("还没加过发布页链接，右键圆球就能添上", "warn");
      openPubLinkModal();
      return;
    }
    if (openExternalUrl(active.url)) flashStatus("已打开发布页：" + (active.name || "发布页"), "ok");
  }

  function pubDraftGet(id) {
    var hit = null;
    (pubDraftSites || []).forEach(function (x) { if (x && x.id === id) hit = x; });
    return hit;
  }

  function renderPubModal() {
    var sel = $("#pubSiteSelect");
    var nameInp = $("#pubSiteName");
    var urlInp = $("#pubSiteUrl");
    var hint = $("#pubSiteHint");
    if (!sel || !nameInp || !urlInp) return;
    pubDraftSites = pubDraftSites || [];
    if (!pubDraftSites.length) pubDraftCurrentId = "";
    var cur = pubDraftGet(pubDraftCurrentId);
    if (!cur && pubDraftSites.length) {
      pubDraftCurrentId = pubDraftSites[0].id;
      cur = pubDraftSites[0];
    }
    sel.innerHTML = pubDraftSites.length
      ? pubDraftSites.map(function (s) {
          return '<option value="' + esc(s.id) + '">' + esc(s.name || "未命名站点") + "</option>";
        }).join("")
      : '<option value="">还没有站点</option>';
    sel.value = pubDraftCurrentId;
    sel.disabled = !pubDraftSites.length;
    nameInp.value = cur ? (cur.name || "") : "";
    urlInp.value = cur ? (cur.url || "") : "";
    nameInp.disabled = !cur;
    urlInp.disabled = !cur;
    if ($("#pubSiteDelete")) $("#pubSiteDelete").disabled = !cur;
    if (hint) {
      hint.className = "pub-link-tip";
      hint.textContent = cur
        ? "记得带上 http:// 或 https:// 开头，左键点圆球就能打开当前站点"
        : "还没有发布页呢，点「＋ 新建站点」加上第一个吧";
    }
  }

  function openPubLinkModal() {
    var m = $("#pubLinkModal");
    if (!m) return;
    pubDraftSites = (publishSites || []).map(function (x) {
      return { id: String(x.id || ""), name: String(x.name || ""), url: String(x.url || "") };
    });
    pubDraftCurrentId = pubDraftSites.some(function (x) { return x.id === publishActiveId; })
      ? publishActiveId : (pubDraftSites[0] ? pubDraftSites[0].id : "");
    renderPubModal();
    m.hidden = false;
    setTimeout(function () {
      var cur = pubDraftGet(pubDraftCurrentId);
      var focusEl = cur ? $("#pubSiteName") : $("#pubSiteAdd");
      if (focusEl) { try { focusEl.focus(); } catch (e) { /* 忽略 */ } }
    }, 40);
  }

  function closePubLinkModal() {
    var m = $("#pubLinkModal");
    if (m) m.hidden = true;
    pubDraftSites = null;
    pubDraftCurrentId = "";
  }

  (function bindSerialPubBall() {
    var ball = $("#serialPubBall");
    if (ball) {
      ball.addEventListener("click", function (e) {
        e.preventDefault();
        openPubBallLink();
      });
      ball.addEventListener("contextmenu", function (e) {
        e.preventDefault();
        e.stopPropagation();
        openPubLinkModal();
      });
    }
    /* 项目库顶部「发布页」按钮：左键打开发布页 / 右键设置（和旧悬浮球同一套行为） */
    var pubBtn = $("#btnPubPage");
    if (pubBtn) {
      pubBtn.addEventListener("click", function (e) {
        e.preventDefault();
        openPubBallLink();
      });
      pubBtn.addEventListener("contextmenu", function (e) {
        e.preventDefault();
        e.stopPropagation();
        openPubLinkModal();
      });
    }
    var sel = $("#pubSiteSelect");
    if (sel) sel.addEventListener("change", function () {
      pubDraftCurrentId = this.value;
      var cur = pubDraftGet(this.value);
      if ($("#pubSiteName")) $("#pubSiteName").value = cur ? (cur.name || "") : "";
      if ($("#pubSiteUrl")) $("#pubSiteUrl").value = cur ? (cur.url || "") : "";
      if ($("#pubSiteDelete")) $("#pubSiteDelete").disabled = !cur;
    });
    function syncPubDraftField(field, value) {
      var cur = pubDraftGet(pubDraftCurrentId);
      if (!cur) return;
      cur[field] = value;
      if (field === "name" && sel && sel.options[sel.selectedIndex]) {
        sel.options[sel.selectedIndex].textContent = String(value || "").trim() || "未命名站点";
      }
    }
    if ($("#pubSiteName")) $("#pubSiteName").addEventListener("input", function () {
      syncPubDraftField("name", this.value);
    });
    if ($("#pubSiteUrl")) $("#pubSiteUrl").addEventListener("input", function () {
      syncPubDraftField("url", this.value);
      if ($("#pubSiteHint")) {
        $("#pubSiteHint").className = "pub-link-tip";
        $("#pubSiteHint").textContent = "记得带上 http:// 或 https:// 开头，左键点圆球就能打开当前站点";
      }
    });
    if ($("#pubSiteAdd")) $("#pubSiteAdd").addEventListener("click", function () {
      if (!Array.isArray(pubDraftSites)) pubDraftSites = [];
      var id = "p_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6);
      var item = { id: id, name: "我的发布页", url: "" };
      pubDraftSites.push(item);
      pubDraftCurrentId = id;
      renderPubModal();
      var nameEl = $("#pubSiteName");
      if (nameEl) { nameEl.focus(); nameEl.select(); }
    });
    if ($("#pubSiteDelete")) $("#pubSiteDelete").addEventListener("click", function () {
      if (!pubDraftSites || !pubDraftCurrentId) return;
      var idx = -1;
      pubDraftSites.forEach(function (x, i) { if (x.id === pubDraftCurrentId) idx = i; });
      if (idx < 0) return;
      pubDraftSites.splice(idx, 1);
      var next = pubDraftSites[Math.min(idx, pubDraftSites.length - 1)];
      pubDraftCurrentId = next ? next.id : "";
      renderPubModal();
    });
    if ($("#pubSiteCancel")) $("#pubSiteCancel").addEventListener("click", closePubLinkModal);
    var pubModalEl = $("#pubLinkModal");
    if (pubModalEl) pubModalEl.addEventListener("click", function (e) {
      if (e.target === pubModalEl) closePubLinkModal();
    });
    if ($("#pubSiteSave")) $("#pubSiteSave").addEventListener("click", function () {
      var list = pubDraftSites || [];
      var nextSites = [];
      for (var i = 0; i < list.length; i++) {
        var s = list[i] || {};
        var name = String(s.name || "").trim().slice(0, 24) || ("发布页 " + (i + 1));
        var raw = String(s.url || "").trim();
        var url = pubNormalizeUrl(raw);
        if (!url) {
          if ($("#pubSiteSelect")) $("#pubSiteSelect").value = s.id || "";
          pubDraftCurrentId = s.id || "";
          if ($("#pubSiteName")) $("#pubSiteName").value = name;
          if ($("#pubSiteUrl")) $("#pubSiteUrl").value = raw;
          if ($("#pubSiteHint")) {
            $("#pubSiteHint").className = "pub-link-tip err";
            $("#pubSiteHint").textContent = "「" + name + "」的链接好像不太对，要填 http:// 或 https:// 开头的网址";
          }
          return;
        }
        nextSites.push({ id: String(s.id || ("p_" + (i + 1))), name: name, url: url });
      }
      publishSites = nextSites;
      if (!publishSites.some(function (x) { return x.id === pubDraftCurrentId; })) {
        publishActiveId = publishSites.length ? publishSites[0].id : "";
      } else {
        publishActiveId = pubDraftCurrentId;
      }
      renderPubBall();
      closePubLinkModal();
      if (typeof saveSettings === "function") saveSettings();
      flashStatus(publishSites.length ? ("已保存发布页：" + (pubActiveSite() ? pubActiveSite().name : "发布页")) : "已清空发布页链接", "ok");
    });
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Enter") return;
      var m = $("#pubLinkModal");
      if (!m || m.hidden) return;
      if (document.activeElement && document.activeElement.id && document.activeElement.id.indexOf("pubSite") === 0) {
        e.preventDefault();
        var sv = $("#pubSiteSave");
        if (sv) sv.click();
      } else if (document.activeElement && document.activeElement.id === "pubSiteAdd") {
        e.preventDefault();
        $("#pubSiteAdd").click();
      }
    });
    renderPubBall();
  })();
