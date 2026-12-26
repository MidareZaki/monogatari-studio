  /* 功能联动：命令面板 + 全局搜索 / 跨模块跳转 / Ctrl+点击角色卡 */
  (function bindInterlinkUI() {
    var gsActIdx = 0;
    var gsLastRes = null;

    function buildCommands() {
      var cmds = [
        { title: "切换到：阅读模式", sub: "打开书库与阅读器", kw: "yuedu read 书库 阅读", act: function () { setMode("read"); } },
        { title: "切换到：日常写作", sub: "随笔与每日文档", kw: "richang daily 日常 写作", act: function () { setMode("daily"); } },
        { title: "切换到：连载写作", sub: "长篇项目与章节目录", kw: "lianzai serial 连载 小说", act: function () { setMode("serial"); } },
        { title: "设定：人物关系星图", sub: "角色卡与关系连线", kw: "sheding lore 星图 角色 人物", act: function () { setMode("lore"); if (window.WSLore && window.WSLore.switchTab) window.WSLore.switchTab("characters"); } },
        { title: "设定：世界观词条", sub: "力量体系 / 地理 / 势力设定", kw: "shijieguan entries 世界观 词条", act: function () { setMode("lore"); if (window.WSLore && window.WSLore.switchTab) window.WSLore.switchTab("entries"); } },
        { title: "设定：大纲与伏笔", sub: "总纲书写与伏笔追踪", kw: "dagang fubi outlines 大纲 伏笔", act: function () { setMode("lore"); if (window.WSLore && window.WSLore.switchTab) window.WSLore.switchTab("outlines"); } },
        { title: "设定：剧情时间线", sub: "纪年与时间点编排", kw: "shijianxian timeline 时间线", act: function () { setMode("lore"); if (window.WSLore && window.WSLore.switchTab) window.WSLore.switchTab("timeline"); } },
        { title: "设定：世界地图", sub: "手绘大陆、地标、势力疆域与图章", kw: "ditu map 世界地图 势力 国家", act: function () { setMode("lore"); if (window.WSLore && window.WSLore.switchTab) window.WSLore.switchTab("map"); } },
        { title: "打开 / 关闭悬浮番茄钟", sub: "25 分钟专注计时小窗", kw: "fanqie pomodoro 番茄钟 计时", act: function () { if ($("#btnPomodoro")) $("#btnPomodoro").click(); } },
        { title: "切换笔记本横线", sub: "日常 / 连载编辑区横线底纹", kw: "hengxian notebook 横线", act: function () { if ($("#btnNotebookLines")) $("#btnNotebookLines").click(); } },
        { title: "切换打字音效", sub: "开启或关闭键盘敲击音效", kw: "dazi yinxiao typing sound 打字 音效", act: function () { if ($("#btnTypeSound")) $("#btnTypeSound").click(); } },
        { title: "切换写作氛围音", sub: "雨声 / 壁炉 / 微风白噪音", kw: "fenwei ambient rain 雨声 氛围音", act: function () { if ($("#btnAmbientSound")) $("#btnAmbientSound").click(); } },
        { title: "切换专注模式", sub: "隐藏多余界面专心写作", kw: "zhuanzhu focus 专注", act: function () { if ($("#btnFocus") || $(".stfocus")) ($("#btnFocus") || $(".stfocus")).click(); } },
        { title: "打开设置", sub: "主题配色、字体、导出与备份", kw: "shezhi settings 设置 主题", act: function () { if ($("#btnTheme")) $("#btnTheme").click(); } },
        { title: "打开回收站", sub: "恢复已删除的文档或章节", kw: "huishouzhan trash 回收站", act: function () { if ($("#btnRecycle")) $("#btnRecycle").click(); } }
      ];
      [
        ["clay", "主题：暖炭陶土（默认）"],
        ["celadon", "主题：青瓷松绿"],
        ["night", "主题：夜阑诸色"],
        ["parchment", "主题：羊皮卷"]
      ].forEach(function (pair) {
        var chip = $('.theme-chip[data-theme="' + pair[0] + '"]');
        if (chip) {
          cmds.push({
            title: pair[1], sub: "一键切换界面配色", kw: "zhuti theme 主题 " + pair[0] + " " + pair[1],
            act: function () { chip.click(); }
          });
        }
      });
      return cmds;
    }

    function hlText(txt, kw) {
      var s = String(txt || "");
      if (!kw) return esc(s);
      var i = s.toLowerCase().indexOf(kw.toLowerCase());
      if (i < 0) return esc(s);
      return esc(s.slice(0, i)) + "<mark>" + esc(s.slice(i, i + kw.length)) + "</mark>" + esc(s.slice(i + kw.length));
    }

    function openGS(initial) {
      var m = $("#globalSearchModal"); if (!m) return;
      m.hidden = false;
      gsActIdx = 0;
      renderGS({ q: "" });
      setTimeout(function () {
        var i = $("#gsInput");
        if (i) {
          if (typeof initial === "string") i.value = initial;
          i.focus(); i.select();
        }
      }, 30);
    }
    function closeGS() { var m = $("#globalSearchModal"); if (m) m.hidden = true; }
    function hitLine(it) { return esc(it.before || "") + "<mark>" + esc(it.hit || "") + "</mark>" + esc(it.after || ""); }

    function setActiveHit(idx) {
      var box = $("#gsResults"); if (!box) return;
      var btns = $$(".gs-hit", box);
      if (!btns.length) { gsActIdx = 0; return; }
      gsActIdx = ((idx % btns.length) + btns.length) % btns.length;
      btns.forEach(function (b, i) { b.classList.toggle("on", i === gsActIdx); });
      if (btns[gsActIdx] && btns[gsActIdx].scrollIntoView) {
        btns[gsActIdx].scrollIntoView({ block: "nearest" });
      }
    }

    function renderGS(r) {
      gsLastRes = r;
      var box = $("#gsResults"); if (!box) return;
      var rawQ = ($("#gsInput") ? $("#gsInput").value : (r && r.q) || "").trim();
      var cmdOnly = rawQ.charAt(0) === ">";
      var cmdKw = (cmdOnly ? rawQ.slice(1) : rawQ).trim().toLowerCase();

      var allCmds = buildCommands();
      var matchedCmds = !cmdKw ? allCmds.slice(0, 8) : allCmds.filter(function (c) {
        return (c.title + " " + c.sub + " " + c.kw).toLowerCase().indexOf(cmdKw) >= 0;
      }).slice(0, 8);

      var store = { cmd: [], library: [], projects: [], daily: [], lore: [] };
      var html = "";
      if (matchedCmds.length) {
        html += '<div class="gs-group"><div class="gs-group-title">快捷命令 <span>' + matchedCmds.length + "</span></div>" +
          matchedCmds.map(function (c) {
            store.cmd.push(c);
            var idx = store.cmd.length - 1;
            return '<button type="button" class="gs-hit gs-cmd" data-g="cmd" data-i="' + idx + '"><b>' + hlText(c.title, cmdKw) + '</b><span>' + esc(c.sub) + "</span></button>";
          }).join("") + "</div>";
      }

      if (!cmdOnly && r && r.q) {
        function blk(title, key, titleFn) {
          var arr = r[key] || []; if (!arr.length) return "";
          return '<div class="gs-group"><div class="gs-group-title">' + title + ' <span>' + arr.length + "</span></div>" +
            arr.map(function (it) { store[key].push(it); var i = store[key].length - 1; return '<button type="button" class="gs-hit" data-g="' + key + '" data-i="' + i + '"><b>' + titleFn(it) + "</b><span>" + hitLine(it) + "</span></button>"; }).join("") + "</div>";
        }
        html += blk("书库", "library", function (it) { return esc(it.title) + " <em>" + esc(it.chapter || "") + "</em>"; }) +
          blk("连载", "projects", function (it) { return esc(it.projectTitle) + " <em>" + esc(it.chapter || "") + "</em>"; }) +
          blk("日常", "daily", function (it) { return esc(it.title) + " <em>" + esc(it.chapter || "") + "</em>"; }) +
          blk("设定", "lore", function (it) { return esc(it.label || "设定") + " · " + esc(it.title) + " <em>" + esc(it.workName || "") + "</em>"; });
      }

      box.innerHTML = html || '<div class="gs-empty">没有找到匹配的内容或命令</div>';
      $$(".gs-hit", box).forEach(function (btn, bi) {
        btn.addEventListener("mouseenter", function () { setActiveHit(bi); });
        btn.addEventListener("click", function () {
          var grp = btn.dataset.g;
          var it = store[grp][Number(btn.dataset.i)];
          if (!it) return;
          closeGS();
          if (grp === "cmd") { if (typeof it.act === "function") it.act(); return; }
          if (!window.WSJump) return;
          var J = window.WSJump;
          if (grp === "library") J.openLibraryBook(it.id, it.index);
          else if (grp === "projects") J.openSerialChapter(it.dir, it.chapterFile);
          else if (grp === "daily") J.openDaily(it.path);
          else J.openLore(it.workId, it.itemType === "character" ? "characters" : (it.itemType === "entry" ? "entries" : "outlines"), it.itemId);
        });
      });
      setActiveHit(0);
    }

    var gsT = 0, gsSeq = 0;
    if ($("#btnGlobalSearch")) $("#btnGlobalSearch").addEventListener("click", function () { openGS(); });
    if ($("#gsInput")) {
      $("#gsInput").addEventListener("input", function () {
        var q = this.value.trim(); clearTimeout(gsT);
        renderGS({ q: "" });
        if (!q || q.charAt(0) === ">") return;
        gsT = setTimeout(function () {
          var seq = ++gsSeq;
          if (window.WSAPI && window.WSAPI.globalSearch) {
            window.WSAPI.globalSearch(q).then(function (r) { if (seq === gsSeq) renderGS(r); }).catch(wsCatch("app"));
          }
        }, 200);
      });
      $("#gsInput").addEventListener("keydown", function (e) {
        var k = e.key || "";
        if (k === "ArrowDown") { e.preventDefault(); setActiveHit(gsActIdx + 1); }
        else if (k === "ArrowUp") { e.preventDefault(); setActiveHit(gsActIdx - 1); }
        else if (k === "Enter") {
          var btns = $$(".gs-hit", $("#gsResults"));
          if (btns[gsActIdx]) { e.preventDefault(); btns[gsActIdx].click(); }
        } else if (k === "Escape") { e.preventDefault(); closeGS(); }
      });
    }
    if ($("#gsClose")) $("#gsClose").addEventListener("click", closeGS);
    if ($("#globalSearchModal")) $("#globalSearchModal").addEventListener("click", function (e) { if (e.target === this) closeGS(); });
    document.addEventListener("keydown", function (e) {
      var k = (e.key || "").toLowerCase();
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (k === "k" || (e.shiftKey && k === "f"))) {
        e.preventDefault();
        var m = $("#globalSearchModal");
        if (m && !m.hidden) closeGS(); else openGS();
      }
    }, true);

    window.WSJump = {
      openLibraryBook: function (id, chap) { setMode("read"); openBook(id, chap); },
      openSerialChapter: function (dir, target) {
        setMode("serial");
        function go() {
          var p = null; projects.forEach(function (x) { if (x.dir === dir) p = x; });
          if (!p) { flashStatus("没找到这个连载项目", "warn"); return; }
          if (typeof target === "string" && target) {
            window.WSAPI.project(dir).then(function (r) { var idx = ((r && r.files) || []).indexOf(target); openSerialBook(p.id, idx >= 0 ? idx : undefined); }).catch(wsCatch("app"));
          } else openSerialBook(p.id, typeof target === "number" ? target : undefined);
        }
        if (projects.some(function (x) { return x.dir === dir; })) go();
        else window.WSAPI.projects().then(function (r) { projects = (r.items || []).map(mapProject); go(); }).catch(wsCatch("app"));
      },
      openDaily: function (path) { setMode("daily"); if (typeof openDailyFile === "function") openDailyFile(path); },
      openLore: function (workId, tab, itemId) { setMode("lore"); if (window.WSLore && window.WSLore.openWork) window.WSLore.openWork(workId, tab || "characters", itemId || ""); }
    };

    function getSerialCtx(view) {
      if (view !== cmSerial) return null;
      return {
        chapters: (typeof serialChapTitles !== "undefined" && Array.isArray(serialChapTitles)) ? serialChapTitles : [],
        chapterIndex: (typeof serialChapter === "number") ? serialChapter : -1
      };
    }

    var card = $("#loreHoverCard");
    function hideCard() { if (card) card.hidden = true; }
    document.addEventListener("click", function (e) {
      if (card && !card.hidden && !(e.target.closest && e.target.closest("#loreHoverCard"))) hideCard();
      if (!(e.ctrlKey || e.metaKey)) return;
      var content = e.target.closest && e.target.closest("#dailyEditor .cm-content, #serialEditorBody .cm-content");
      if (!content) return;
      var view = content.closest("#dailyEditor") ? cmDaily : cmSerial;
      if (!view || !view.posAtCoords) return;
      var pos = view.posAtCoords({ x: e.clientX, y: e.clientY }); if (pos == null) return;
      var ctx = getSerialCtx(view);
      var hit = (window.WSLore && window.WSLore.matchLoreAt)
        ? window.WSLore.matchLoreAt(view.state.doc.toString(), pos, ctx)
        : ((window.WSLore && window.WSLore.matchCharacterAt) ? window.WSLore.matchCharacterAt(view.state.doc.toString(), pos) : null);
      if (!hit || !card) return;
      e.preventDefault(); e.stopPropagation();
      if (hit.kind === "entry") {
        var fHtml = (hit.fields || []).map(function (f) {
          return '<div class="lhc-sub"><b>' + esc(f.label) + '：</b>' + esc(f.val) + '</div>';
        }).join("");
        card.innerHTML = '<div class="lhc-head"><b>' + esc(hit.icon + " " + hit.name) + '</b><span style="color:' + esc(hit.color) + '">' + esc(hit.category) + '</span></div>' +
          fHtml +
          (hit.notes ? '<div class="lhc-note">' + esc(hit.notes) + '</div>' : '') +
          '<button type="button" class="btn ghost lhc-open" id="lhcOpen">打开词条详情</button>';
      } else {
        card.innerHTML = '<div class="lhc-head"><b>' + esc(hit.name) + "</b>" + (hit.role ? "<span>" + esc(hit.role) + "</span>" : "") + "</div>" +
          (hit.faction ? '<div class="lhc-sub">阵营：' + esc(hit.faction) + "</div>" : "") +
          (hit.traits ? '<div class="lhc-sub">' + esc(hit.traits) + "</div>" : "") +
          (hit.notes ? '<div class="lhc-note">' + esc(hit.notes) + "</div>" : "") +
          '<button type="button" class="btn ghost lhc-open" id="lhcOpen">打开角色卡</button>';
      }
      var zoom = 1; try { zoom = parseFloat(document.body.style.zoom) || 1; } catch (err) { zoom = 1; }
      card.style.left = Math.min(window.innerWidth / zoom - 270, Math.max(8, e.clientX / zoom + 14)) + "px";
      card.style.top = Math.min(window.innerHeight / zoom - 190, Math.max(8, e.clientY / zoom + 14)) + "px";
      card.hidden = false;
      var b = $("#lhcOpen"); if (b) b.addEventListener("click", function () { hideCard(); window.WSJump.openLore(hit.workId, hit.kind === "entry" ? "entries" : "characters", hit.id); });
    }, true);
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") hideCard(); }, true);
  })();

  /* ================================================================
     资料速查抽屉：写作页右侧可拖宽，搜设定里的角色 / 词条 / 大纲，
     点条目把名字插到当前编辑器的光标处。
     ================================================================ */
  (function bindQuickRef() {
    var qrDrawer = $("#quickRefDrawer");
    if (!qrDrawer) return;
    var qrAll = [];                       /* 当前设定作品拍平后的条目 */

    function qrFlatten(lore) {
      var out = [];
      var works = (lore && lore.works) || [];
      var w = null;
      for (var i = 0; i < works.length; i++) if (works[i].id === lore.active) w = works[i];
      if (!w && works.length) w = works[0];
      if (!w) return out;
      (w.characters || []).forEach(function (c) {
        out.push({ kind: "角色", title: c.name || "未命名",
          sub: [c.role, c.faction, c.traits, c.catchphrase].filter(Boolean).join(" · "), insert: c.name || "" });
      });
      (w.entries || []).forEach(function (e) {
        var snippet = String(e.content || "").replace(/\s+/g, " ").trim().slice(0, 48);
        out.push({ kind: "词条", title: e.title || e.name || "未命名",
          sub: [e.category].concat(e.tags || []).concat(snippet ? [snippet] : []).filter(Boolean).join(" · "), insert: e.title || e.name || "" });
      });
      (w.outlines || []).forEach(function (o) {
        out.push({ kind: "大纲", title: o.title || "未命名",
          sub: [o.volume, o.foreshadow, o.notes].filter(Boolean).join(" · ").slice(0, 60), insert: o.title || "" });
      });
      return out;
    }

    function qrRender() {
      var box = $("#qrList");
      if (!box) return;
      if (!qrAll.length) {
        box.innerHTML = '<div class="qr-empty">还没有设定。先到「设定」里写角色、词条或大纲。</div>';
        return;
      }
      var q = (($("#qrSearch") || {}).value || "").trim();
      var hits = qrAll.filter(function (it) {
        if (!q) return true;
        var hay = it.title + " " + it.sub + " " + it.kind;
        return window.wsNameMatch ? window.wsNameMatch(hay, q) : hay.toLowerCase().indexOf(q.toLowerCase()) >= 0;
      });
      if (!hits.length) { box.innerHTML = '<div class="qr-empty">没有匹配的设定</div>'; return; }
      box.innerHTML = hits.slice(0, 80).map(function (it) {
        var idx = qrAll.indexOf(it);
        return '<button type="button" class="qr-item" data-qr-i="' + idx + '" title="点击插入到光标">' +
          '<span class="qr-kind">' + esc(it.kind) + "</span>" +
          "<b>" + esc(it.title) + "</b>" +
          (it.sub ? "<em>" + esc(it.sub) + "</em>" : "") +
          "</button>";
      }).join("");
    }

    function qrLoad() {
      if (!window.WSAPI || !window.WSAPI.available || !window.WSAPI.lore) { qrAll = []; qrRender(); return; }
      window.WSAPI.lore().then(function (r) {
        qrAll = qrFlatten((r && r.lore) || null);
        qrRender();
      }).catch(function () { qrAll = []; qrRender(); });
    }

    function qrClose() { assistClose(); }
    window.__assistOpenHook = window.__assistOpenHook || {};
    window.__assistOpenHook.ref = function () {
      qrRender();
      qrLoad();
      var inp = $("#qrSearch");
      if (inp) setTimeout(function () { try { inp.focus(); } catch (err) { /* 忽略 */ } }, 60);
    };

    function qrInsert(text) {
      if (!text) return false;
      var v = (typeof currentCM === "function") ? currentCM() : null;
      if (!v) return false;
      var sel = v.state.selection.main;
      v.dispatch({
        changes: { from: sel.from, to: sel.to, insert: text },
        selection: { anchor: sel.from + text.length },
        effects: window.CM6.EditorView.scrollIntoView(sel.from + text.length, { y: "center" })
      });
      v.focus();
      return true;
    }
    window.__wsInsertText = qrInsert;   /* 灵感卡片等也复用它插入到光标 */

    if ($("#btnQuickRef")) {
      $("#btnQuickRef").addEventListener("click", function () { assistToggle("ref"); });
    }
    if ($("#qrClose")) $("#qrClose").addEventListener("click", qrClose);
    if ($("#qrSearch")) $("#qrSearch").addEventListener("input", qrRender);
    if ($("#qrList")) {
      $("#qrList").addEventListener("click", function (e) {
        var item = e.target.closest("[data-qr-i]");
        if (!item) return;
        var it = qrAll[Number(item.dataset.qrI)];
        if (!it) return;
        if (qrInsert(it.insert)) flashStatus("已插入「" + it.insert + "」", "ok");
      });
    }
  })();

  /* ================================================================
     灵感卡片：随手记句子 / 画面 / 桥段，挂在当前设定作品（WSLore.ideas），
     可置顶、搜索、删除，点「插入」把内容放进正文光标处。
     ================================================================ */
  (function bindIdeas() {
    var ideasModal = $("#ideasModal");
    if (!ideasModal) return;

    function ideasApi() {
      return (window.WSLore && window.WSLore.ideas) ? window.WSLore.ideas : null;
    }

    function renderIdeas() {
      var box = $("#ideaList");
      if (!box) return;
      var A = ideasApi();
      if (!A) { box.innerHTML = '<div class="trash-empty">设定数据还没准备好</div>'; return; }
      if ($("#ideaWorkName")) $("#ideaWorkName").textContent = "· " + (A.workName ? (A.workName() || "未命名作品") : "");
      var q = (($("#ideaSearch") || {}).value || "").trim().toLowerCase();
      var list = A.list().slice();
      list.sort(function (a, b) {
        if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1;
        return String(b.created || "").localeCompare(String(a.created || ""));
      });
      if (q) list = list.filter(function (it) { return (it.text || "").toLowerCase().indexOf(q) >= 0; });
      if (!list.length) {
        box.innerHTML = '<div class="trash-empty">' + (q ? "没找到符合的灵感，换个词试试" : "还没记过灵感，抓到什么先写下来吧") + "</div>";
        return;
      }
      box.innerHTML = list.map(function (it) {
        return '<div class="trash-item" data-idea-id="' + esc(it.id) + '">' +
          '<div class="trash-meta"><div class="idea-text">' + esc(it.text || "") + "</div>" +
          "<span>" + esc(it.created || "") + (it.pinned ? " · 已置顶" : "") + "</span></div>" +
          '<div class="trash-ops">' +
          '<button class="btn ghost" data-idea-insert="1">插入</button>' +
          '<button class="btn ghost' + (it.pinned ? " idea-pin-on" : "") + '" data-idea-pin="1">' +
          (it.pinned ? "取消置顶" : "置顶") + "</button>" +
          '<button class="btn ghost danger" data-idea-del="1">删除</button>' +
          "</div></div>";
      }).join("");
    }

    function syncIdeaInput() {
      var inp = $("#ideaInput");
      if (!inp) return;
      inp.style.height = "auto";
      inp.style.height = Math.min(120, Math.max(32, inp.scrollHeight)) + "px";
      var arc = $("#ideaRingArc");
      if (arc) {
        var len = String(inp.value || "").length;
        var ratio = Math.min(1, len / 200);
        arc.style.strokeDashoffset = (56.5 * (1 - ratio)).toFixed(1);
        arc.style.stroke = len >= 200 ? "var(--danger)" : (len >= 150 ? "var(--warn)" : "var(--accent)");
      }
    }

    function addIdea() {
      var A = ideasApi();
      var inp = $("#ideaInput");
      if (!A || !inp) return;
      var t = String(inp.value || "").trim();
      if (!t) { flashStatus("先写点什么再加吧", "warn"); return; }
      A.add(t);
      inp.value = "";
      syncIdeaInput();
      renderIdeas();
      flashStatus("已记下一条灵感", "ok");
    }

    if ($("#btnIdeas")) {
      $("#btnIdeas").addEventListener("click", function () { assistToggle("idea"); });
    }
    window.__assistOpenHook = window.__assistOpenHook || {};
    window.__assistOpenHook.idea = function () {
      if ($("#ideaSearch")) $("#ideaSearch").value = "";
      renderIdeas();
      syncIdeaInput();
      var inp = $("#ideaInput");
      if (inp) setTimeout(function () { try { inp.focus(); } catch (e) { /* 忽略 */ } }, 60);
    };
    if ($("#ideasClose")) $("#ideasClose").addEventListener("click", function () { assistClose(); });
    if ($("#ideaAdd")) $("#ideaAdd").addEventListener("click", addIdea);
    if ($("#ideaInput")) {
      $("#ideaInput").addEventListener("input", syncIdeaInput);
      $("#ideaInput").addEventListener("keydown", function (e) {
        if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); addIdea(); }
      });
    }
    if ($("#ideaSearch")) $("#ideaSearch").addEventListener("input", renderIdeas);
    if ($("#ideaList")) {
      $("#ideaList").addEventListener("click", function (e) {
        var item = e.target.closest("[data-idea-id]");
        if (!item) return;
        var id = item.dataset.ideaId;
        var A = ideasApi();
        if (!A) return;
        var it = A.list().filter(function (x) { return x.id === id; })[0];
        if (!it) return;
        if (e.target.closest("[data-idea-pin]")) { A.togglePin(id); renderIdeas(); return; }
        if (e.target.closest("[data-idea-del]")) {
          A.remove(id);
          renderIdeas();
          flashStatus("已删除这条灵感", "ok");
          return;
        }
        if (e.target.closest("[data-idea-insert]")) {
          var mode = document.body.dataset.mode || "";
          var writing = mode === "daily" || mode === "serial";
          if (!writing && typeof setMode === "function") setMode("daily");
          setTimeout(function () {
            if (window.__wsInsertText && window.__wsInsertText(it.text)) {
              assistClose();
              flashStatus("灵感已经插进正文啦", "ok");
            }
          }, writing ? 0 : 140);
        }
      });
    }
  })();

  /* @ 设定提及补全（日常 / 连载正文输入 @ 触发，适配 Lucian #451） */
  (function initLoreMentions() {
    var box = document.createElement("div");
    box.id = "loreMentionMenu";
    box.className = "mention-pop";
    box.hidden = true;
    document.body.appendChild(box);

    var state = null; /* { view, from, to, items, idx } */

    function hide() {
      state = null;
      box.hidden = true;
      box.innerHTML = "";
    }

    function activeCMView() {
      var modeNow = document.body.dataset.mode;
      if (modeNow === "daily" && typeof cmDaily !== "undefined") return cmDaily;
      if (modeNow === "serial" && typeof cmSerial !== "undefined") return cmSerial;
      return null;
    }

    function pick(idx) {
      if (!state || !state.items.length) return;
      var n = state.items.length;
      state.idx = ((idx % n) + n) % n;
      $$(".mention-item", box).forEach(function (el, i) { el.classList.toggle("on", i === state.idx); });
    }

    function commit(i) {
      if (!state) return;
      var it = state.items[typeof i === "number" ? i : state.idx];
      if (!it || !state.view) { hide(); return; }
      state.view.dispatch({
        changes: { from: state.from, to: state.to, insert: it.name },
        selection: { anchor: state.from + it.name.length }
      });
      state.view.focus();
      hide();
    }

    function check() {
      var v = activeCMView();
      if (!v || !v.hasFocus || !v.state) { hide(); return; }
      if (!window.WSLore || typeof window.WSLore.listMentions !== "function") { hide(); return; }
      var sel = v.state.selection.main;
      if (!sel || !sel.empty) { hide(); return; }
      var line = v.state.doc.lineAt(sel.head);
      var before = line.text.slice(0, sel.head - line.from);
      var m = before.match(/@([^\s@]{0,18})$/);
      if (!m) { hide(); return; }
      var kw = m[1].toLowerCase();
      var mentionCtx = (v === cmSerial) ? {
        chapters: (typeof serialChapTitles !== "undefined" && Array.isArray(serialChapTitles)) ? serialChapTitles : [],
        chapterIndex: (typeof serialChapter === "number") ? serialChapter : -1
      } : null;
      var all = window.WSLore.listMentions(mentionCtx);
      var hits = !kw ? all.slice(0, 8) : all.filter(function (x) {
        var hay = (x.name + " " + x.sub).toLowerCase();
        return window.wsNameMatch ? window.wsNameMatch(hay, kw) : hay.indexOf(kw) >= 0;
      }).slice(0, 8);
      if (!hits.length) { hide(); return; }

      var atPos = sel.head - m[0].length;
      var coords = v.coordsAtPos ? v.coordsAtPos(sel.head) : null;
      if (!coords) { hide(); return; }
      var z = 1;
      try { z = parseFloat(document.body.style.zoom) || 1; } catch (err) { z = 1; }
      if (!(z > 0.1)) z = 1;

      state = { view: v, from: atPos, to: sel.head, items: hits, idx: 0 };
      box.innerHTML = hits.map(function (it, i) {
        return '<button type="button" class="mention-item' + (i === 0 ? " on" : "") + '" data-mi="' + i + '">' +
          '<span class="mi-kind">' + esc(it.kind) + '</span>' +
          '<b>' + esc(it.name) + '</b>' +
          (it.sub ? ('<em>' + esc(it.sub) + "</em>") : "") +
          "</button>";
      }).join("");
      box.hidden = false;
      var bw = box.offsetWidth || 230, bh = box.offsetHeight || 180;
      var x = Math.max(10, Math.min(coords.left / z, window.innerWidth / z - bw - 10));
      var y = (coords.bottom / z) + 6;
      if (y + bh > window.innerHeight / z - 12) y = (coords.top / z) - bh - 6;
      box.style.left = x.toFixed(1) + "px";
      box.style.top = y.toFixed(1) + "px";
    }

    box.addEventListener("mousedown", function (e) { e.preventDefault(); });
    box.addEventListener("click", function (e) {
      var btn = e.target.closest(".mention-item[data-mi]");
      if (btn) commit(parseInt(btn.dataset.mi, 10));
    });
    document.addEventListener("keydown", function (e) {
      if (!state || box.hidden) return;
      var k = e.key || "";
      if (k === "ArrowDown") { e.preventDefault(); e.stopPropagation(); pick(state.idx + 1); }
      else if (k === "ArrowUp") { e.preventDefault(); e.stopPropagation(); pick(state.idx - 1); }
      else if (k === "Enter" || k === "Tab") { e.preventDefault(); e.stopPropagation(); commit(); }
      else if (k === "Escape") { e.preventDefault(); e.stopPropagation(); hide(); }
    }, true);
    document.addEventListener("keyup", function (e) {
      var k = e.key || "";
      if (k === "ArrowDown" || k === "ArrowUp" || k === "Enter" || k === "Tab" || k === "Escape") return;
      setTimeout(check, 10);
    });
    document.addEventListener("click", function (e) {
      if (!box.hidden && !e.target.closest("#loreMentionMenu")) hide();
    });
  })();
