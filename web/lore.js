/* 自动生成：源码在 src/lore/，改完运行 npm run build:bundles */
/* ===== src/lore/01-base.js ===== */
/* ============================================================================
   lore.js —— 设定集 · 动感关系星图 · 分类书架 · 糖刀时间线（第四视图）
   完全自包含；对 app.js 只暴露 window.WSLore = { load, refresh }。
   ============================================================================ */
(function () {
  "use strict";

  var LORE_LS_KEY = "ws.lore.v2";
  var LORE_LS_OLD = "ws.lore.v1";
  var COLORS = [
    "#d99b52", "#7aa2f7", "#4fd1a5", "#b48ef7", "#ef7d6a", "#9fb0c7",
    "#c3b49a", "#8fa893", "#c8a2a0", "#a7b8c8", "#c6b7d2", "#bfa57b"
  ];
  var ENTRY_CATS = ["力量体系", "地理区域", "势力组织", "关键物品", "历史年表", "名词解释"];
  var REL_TYPES = {
    bond: "羁绊 / CP",
    mentor: "师徒 / 家族",
    rival: "敌对 / 发刀",
    secret: "暗线 / 执念"
  };
  var TONE_TYPES = {
    setup: "铺垫",
    sugar: "发糖",
    hype: "高燃",
    twist: "转折",
    knife: "刀子"
  };
  var OUTLINE_STATUS = { idea: "构思中", writing: "写作中", done: "已完成" };

  var data = { id: "w_default", name: "我的第一部作品", updated: "", characters: [], entries: [], outlines: [], relations: [], trash: [], snapshots: [], ideas: [] };
  var works = [data];
  var activeWorkId = "w_default";
  var activeTab = "characters";   /* characters | entries | outlines */
  var charView = "graph";         /* 默认星图为主，卡片为次 */
  var activeFilter = "all";
  var searchQuery = "";
  var selectedId = "";
  var hoverNodeId = "";
  var saveTimer = 0;
  var importMode = "merge";
  var focusTarget = null;

  /* 星图逻辑坐标系与视口平移缩放（节点与 SVG 共用 900x600 像素平面，永不错位） */
  var STAGE_W = 900;
  var STAGE_H = 600;
  var gPanX = 0;
  var gPanY = 0;
  var gZoom = 1;

  function uid(prefix) {
    return prefix + "_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6);
  }

  function nowStr() {
    var d = new Date();
    function p(n) { return n < 10 ? "0" + n : String(n); }
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes());
  }

  function parseTags(str) {
    return String(str || "").split(/[,，、\s]+/).map(function (s) { return s.trim(); }).filter(Boolean).slice(0, 12);
  }

  function setStatus(txt) {
    var el = $("#loreSaveState");
    if (el) el.textContent = txt;
  }

  function ensureArrays(obj) {
    if (!obj || typeof obj !== "object") obj = {};
    if (!Array.isArray(obj.characters)) obj.characters = [];
    if (!Array.isArray(obj.entries)) obj.entries = [];
    if (!Array.isArray(obj.outlines)) obj.outlines = [];
    if (!Array.isArray(obj.relations)) obj.relations = [];
    if (!Array.isArray(obj.trash)) obj.trash = [];
    if (!Array.isArray(obj.snapshots)) obj.snapshots = [];
    if (!Array.isArray(obj.ideas)) obj.ideas = [];
    return obj;
  }

  function loreDoc() {
    return { v: 2, active: activeWorkId, updated: data.updated || "", works: works };
  }

  function saveLocal() {
    try { localStorage.setItem(LORE_LS_KEY, JSON.stringify(loreDoc())); } catch (e) { wsLog("lore.ls", e); }
  }

  function persistSoon() {
    setStatus("保存中…");
    saveLocal();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      if (window.WSAPI && window.WSAPI.available && window.WSAPI.saveLore) {
        window.WSAPI.saveLore(loreDoc()).then(function (r) {
          if (r && r.ok) {
            if (r.lore && r.lore.updated) data.updated = r.lore.updated;
            setStatus("已自动保存 · " + (data.updated ? data.updated.slice(11, 16) : nowStr().slice(11)));
          }
        }).catch(function (e) {
          wsLog("lore.save", e);
          setStatus("仅暂存本地");
        });
      } else {
        setStatus("已存本地 · " + nowStr().slice(11));
      }
    }, 450);
  }

  function currentList() { return data[activeTab] || []; }

  function updateCounts() {
    if ($("#loreCntChar")) $("#loreCntChar").textContent = String(data.characters.length);
    if ($("#loreCntEntry")) $("#loreCntEntry").textContent = String(data.entries.length);
    if ($("#loreCntOutline")) $("#loreCntOutline").textContent = String(data.outlines.length);
  }

  function renderFilters() {
    var box = $("#loreFilterBar");
    var shelf = $("#loreShelf");
    if (!box) return;

    if (activeTab === "entries" && shelf) {
      shelf.hidden = false;
      var pinnedCnt = data.entries.filter(function (e) { return !!e.pinned; }).length;
      var canonCnt = data.entries.filter(function (e) { return e.sourceType !== "fanon"; }).length;
      var fanonCnt = data.entries.filter(function (e) { return e.sourceType === "fanon"; }).length;
      var catCounts = {};
      data.entries.forEach(function (e) {
        var c = e.category || ENTRY_CATS[0];
        catCounts[c] = (catCounts[c] || 0) + 1;
      });
      var sHtml = '<div class="ls-group">快速视图</div>' +
        '<button class="ls-item' + (activeFilter === "all" ? " on" : "") + '" data-lf="all"><span>全部词条</span><b>' + data.entries.length + "</b></button>" +
        '<button class="ls-item' + (activeFilter === "__pinned" ? " on" : "") + '" data-lf="__pinned"><span>★ 置顶常用</span><b>' + pinnedCnt + "</b></button>" +
        '<button class="ls-item' + (activeFilter === "__canon" ? " on" : "") + '" data-lf="__canon"><span>原作考据</span><b>' + canonCnt + "</b></button>" +
        '<button class="ls-item' + (activeFilter === "__fanon" ? " on" : "") + '" data-lf="__fanon"><span>本篇私设</span><b>' + fanonCnt + "</b></button>" +
        '<div class="ls-group">设定分类</div>';
      ENTRY_CATS.forEach(function (cat) {
        sHtml += '<button class="ls-item' + (activeFilter === cat ? " on" : "") + '" data-lf="' + esc(cat) + '"><span>' + esc(cat) + "</span><b>" + (catCounts[cat] || 0) + "</b></button>";
      });
      shelf.innerHTML = sHtml;
      box.innerHTML = '<span class="lore-status">提示：拖拽词条卡片可直接排序，点「引用」一键复制到剪贴板</span>';
      return;
    }

    if (shelf) shelf.hidden = true;
    var chips = [];
    if (activeTab === "characters") {
      var factions = {};
      data.characters.forEach(function (c) {
        if (c.faction && c.faction.trim()) factions[c.faction.trim()] = true;
      });
      chips.push({ k: "all", label: "全部角色" });
      Object.keys(factions).forEach(function (f) { chips.push({ k: f, label: f }); });
    } else {
      chips.push({ k: "all", label: "全部时间点" });
      chips.push({ k: "unresolved", label: "未回收伏笔" });
      chips.push({ k: "resolved", label: "已回收伏笔" });
      chips.push({ k: "tone:sugar", label: "发糖" });
      chips.push({ k: "tone:knife", label: "刀子" });
      chips.push({ k: "tone:hype", label: "高燃" });
    }
    if (!chips.some(function (c) { return c.k === activeFilter; })) activeFilter = "all";
    box.innerHTML = chips.map(function (c) {
      return '<button class="lore-chip' + (activeFilter === c.k ? " on" : "") + '" data-lf="' + esc(c.k) + '">' + esc(c.label) + "</button>";
    }).join("");
  }

  function matchesSearch(item) {
    var kw = searchQuery.trim().toLowerCase();
    if (!kw) return true;
    var hay = Object.keys(item).map(function (k) {
      if (k === "avatar") return "";
      var v = item[k];
      return Array.isArray(v) ? v.join(" ") : String(v || "");
    }).join(" ").toLowerCase();
    return (window.wsNameMatch ? window.wsNameMatch(hay, kw) : hay.indexOf(kw) >= 0);
  }

  function filteredItems() {
    var list = currentList().filter(function (it) {
      if (!matchesSearch(it)) return false;
      if (activeFilter === "all") return true;
      if (activeTab === "characters") return (it.faction || "").trim() === activeFilter;
      if (activeTab === "entries") {
        if (activeFilter === "__pinned") return !!it.pinned;
        if (activeFilter === "__canon") return it.sourceType !== "fanon";
        if (activeFilter === "__fanon") return it.sourceType === "fanon";
        return (it.category || "") === activeFilter;
      }
      if (activeTab === "outlines") {
        if (activeFilter === "unresolved") return !!(it.foreshadow && it.foreshadow.trim()) && !it.resolved;
        if (activeFilter === "resolved") return !!(it.foreshadow && it.foreshadow.trim()) && !!it.resolved;
        if (activeFilter.indexOf("tone:") === 0) return (it.tone || "setup") === activeFilter.slice(5);
      }
      return true;
    });
    if (activeTab === "entries" && activeFilter === "all") {
      list = list.slice().sort(function (a, b) { return (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0); });
    }
    return list;
  }

  function syncModeContainers() {
    var hud = $("#loreCharHud");
    var seg = $("#loreCharViewSeg");
    var hudZoom = $("#lgHudZoom");
    var hudSep = $("#lgHudSep");
    var graphWrap = $("#loreGraphWrap");
    var listEl = $("#loreList");
    var tlStrip = $("#loreTimelineStrip");
    var edCol = $("#loreEditorCol");

    var isChar = activeTab === "characters";
    var showGraph = (isChar && charView === "graph");
    if (hud) hud.hidden = !isChar;
    if (seg) {
      $$(".seg-btn", seg).forEach(function (b) {
        b.classList.toggle("on", b.dataset.lview === charView);
      });
    }
    if (hudZoom) hudZoom.hidden = !showGraph;
    if (hudSep) hudSep.hidden = !showGraph;
    if (graphWrap) graphWrap.hidden = !showGraph;
    if (listEl) listEl.hidden = showGraph;
    if (tlStrip) tlStrip.hidden = activeTab !== "outlines";
    if (edCol) edCol.classList.toggle("kind-char", isChar);
  }

  function applyGraphTransform() {
    var stage = $("#loreGraphStage");
    var pct = $("#lgZoomVal");
    var canvas = $("#loreGraphCanvas");
    if (stage) {
      stage.style.transform = "translate(" + gPanX.toFixed(1) + "px," + gPanY.toFixed(1) + "px) scale(" + gZoom.toFixed(3) + ")";
    }
    if (pct) pct.textContent = Math.round(gZoom * 100) + "%";
    if (canvas) {
      canvas.style.backgroundPosition = gPanX.toFixed(1) + "px " + gPanY.toFixed(1) + "px";
      canvas.style.backgroundSize = (24 * gZoom).toFixed(1) + "px " + (24 * gZoom).toFixed(1) + "px";
    }
  }

  function ensureCharCoords() {
    var n = data.characters.length;
    data.characters.forEach(function (c, i) {
      if (typeof c.gx !== "number" || typeof c.gy !== "number") {
        var ang = (i / Math.max(1, n)) * Math.PI * 2 - Math.PI / 2;
        var rx = n <= 1 ? 0 : 26;
        var ry = n <= 1 ? 0 : 26;
        c.gx = Math.round(50 + Math.cos(ang) * rx);
        c.gy = Math.round(50 + Math.sin(ang) * ry);
      }
    });
  }

  function renderGraph() {
    var svg = $("#loreGraphSvg");
    var nodesBox = $("#loreGraphNodes");
    var canvas = $("#loreGraphCanvas");
    if (!svg || !nodesBox || !canvas) return;

    applyGraphTransform();
    ensureCharCoords();
    var chars = filteredItems();
    var byId = {};
    chars.forEach(function (c) { byId[c.id] = c; });

    var focusId = hoverNodeId || selectedId;
    var connected = {};
    if (focusId) connected[focusId] = true;

    var defs = '<defs>' +
      '<marker id="lgArr-bond" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,1 L9,5 L0,9 z" fill="#d99b52"/></marker>' +
      '<marker id="lgArr-rival" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,1 L9,5 L0,9 z" fill="#ef7d6a"/></marker>' +
      '<marker id="lgArr-mentor" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,1 L9,5 L0,9 z" fill="#4fd1a5"/></marker>' +
      '<marker id="lgArr-secret" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,1 L9,5 L0,9 z" fill="#b48ef7"/></marker>' +
      "</defs>";

    var edgeHtml = [defs];
    (data.relations || []).forEach(function (rel) {
      var a = byId[rel.from];
      var b = byId[rel.to];
      if (!a || !b) return;
      var x1 = (a.gx / 100) * STAGE_W;
      var y1 = (a.gy / 100) * STAGE_H;
      var x2 = (b.gx / 100) * STAGE_W;
      var y2 = (b.gy / 100) * STAGE_H;
      var dx = x2 - x1;
      var dy = y2 - y1;
      var dist = Math.hypot(dx, dy) || 1;
      /* 端点缩进 30px，让箭头正好停在星球外缘 */
      var pad = Math.min(30, dist * 0.35);
      var sx = x1 + (dx / dist) * pad;
      var sy = y1 + (dy / dist) * pad;
      var ex = x2 - (dx / dist) * pad;
      var ey = y2 - (dy / dist) * pad;

      var rtype = REL_TYPES[rel.type] ? rel.type : "bond";
      var dir = rel.dir === "both" ? "both" : "oneway";
      var hi = focusId && (rel.from === focusId || rel.to === focusId);
      if (hi) { connected[rel.from] = true; connected[rel.to] = true; }
      var markerAttr = ' marker-end="url(#lgArr-' + rtype + ')"' + (dir === "both" ? (' marker-start="url(#lgArr-' + rtype + ')"') : "");

      edgeHtml.push('<line class="lg-edge-hit" data-rel-id="' + esc(rel.id || "") + '" x1="' + sx.toFixed(1) + '" y1="' + sy.toFixed(1) + '" x2="' + ex.toFixed(1) + '" y2="' + ey.toFixed(1) + '"/>');
      edgeHtml.push('<line class="lg-edge t-' + rtype + (hi ? " hi" : "") + '" data-rel-id="' + esc(rel.id || "") + '" x1="' + sx.toFixed(1) + '" y1="' + sy.toFixed(1) + '" x2="' + ex.toFixed(1) + '" y2="' + ey.toFixed(1) + '"' + markerAttr + "/>");
      if (rel.label) {
        var mx = (sx + ex) / 2;
        var my = (sy + ey) / 2 - 7;
        edgeHtml.push('<text class="lg-edge-label' + (hi ? " hi" : "") + '" data-rel-id="' + esc(rel.id || "") + '" x="' + mx.toFixed(1) + '" y="' + my.toFixed(1) + '">' + esc(rel.label) + "</text>");
      }
    });
    svg.innerHTML = edgeHtml.join("");

    canvas.classList.toggle("has-focus", !!(focusId && byId[focusId]));

    if (!chars.length) {
      nodesBox.innerHTML = '<div class="lore-empty-list" style="margin:36px">暂无角色节点，点右上角「＋ 新建」添加第一位角色</div>';
      return;
    }
    nodesBox.innerHTML = chars.map(function (c) {
      var initial = (c.name || "?").trim().slice(0, 1);
      var isFocus = !focusId || !!connected[c.id];
      var avaHtml = c.avatar ? ('<img src="' + esc(c.avatar) + '" alt="">') : esc(initial);
      var nx = ((c.gx / 100) * STAGE_W).toFixed(1);
      var ny = ((c.gy / 100) * STAGE_H).toFixed(1);
      return '<div class="lg-node' + (c.id === selectedId ? " on" : "") + (isFocus ? " focus" : "") + '" data-lid="' + esc(c.id) + '" style="left:' + nx + 'px;top:' + ny + 'px;--node-color:' + esc(c.color || COLORS[0]) + '">' +
        (c.role ? ('<span class="lg-role">' + esc(c.role) + "</span>") : "") +
        '<div class="lg-planet">' + avaHtml + "</div>" +
        '<span class="lg-connect-handle" title="拖到另一个角色建立关系">＋</span>' +
        '<div class="lg-name">' + esc(c.name || "未命名") + "</div>" +
        (c.faction ? ('<div class="lg-sub">' + esc(c.faction) + "</div>") : "") +
        "</div>";
    }).join("");
  }

  function renderTimelineStrip(items) {
    var strip = $("#loreTimelineStrip");
    if (!strip || activeTab !== "outlines") return;
    if (!items.length) {
      strip.innerHTML = '<div class="lore-status" style="padding:6px 0">暂无时间点，点右上角「＋ 新建」添加剧情节点</div>';
      return;
    }
    strip.innerHTML = items.map(function (o) {
      var tone = o.tone || "setup";
      var hasFore = !!(o.foreshadow && o.foreshadow.trim());
      return '<button class="lt-node' + (o.id === selectedId ? " on" : "") + '" data-lid="' + esc(o.id) + '">' +
        '<div class="lt-time"><span>' + esc(o.volume || "未分卷") + '</span><i class="lt-dot tone-' + esc(tone) + '"></i></div>' +
        '<div class="lt-title">' + esc(o.title || "未命名节点") + "</div>" +
        '<div class="lt-fore">' + (hasFore ? ((o.resolved ? "✓ " : "伏笔：") + esc(o.foreshadow)) : esc(TONE_TYPES[tone] || "铺垫")) + "</div>" +
        "</button>";
    }).join("");
  }

  function renderList(animate) {
    updateCounts();
    renderFilters();
    syncModeContainers();

    var items = filteredItems();
    if (activeTab === "outlines") renderTimelineStrip(items);
    if (activeTab === "characters" && charView === "graph") {
      renderGraph();
      return;
    }

    var box = $("#loreList");
    if (!box) return;
    box.classList.toggle("single-col", activeTab === "outlines");
    if (!items.length) {
      var emptyMsg = searchQuery
        ? "没有找到匹配「" + esc(searchQuery) + "」的条目"
        : (activeTab === "characters"
          ? "还没有角色卡呢，点右上角「＋ 新建」让第一个角色登场吧"
          : (activeTab === "entries"
            ? "世界观还是空的，点右上角「＋ 新建」记下体系、地理或势力吧"
            : "还没搭大纲呢，点右上角「＋ 新建」安排卷章和伏笔吧"));
      box.innerHTML = '<div class="lore-empty-list">' + emptyMsg + "</div>";
      return;
    }

    if (activeTab === "characters") {
      box.innerHTML = items.map(function (c) {
        var tags = (c.tags || []).slice(0, 4).map(function (t) {
          return '<span class="lc-tag">' + esc(t) + "</span>";
        }).join("");
        var ava = c.avatar ? ('<img src="' + esc(c.avatar) + '" alt="">') : esc((c.name || "?").trim().slice(0, 1));
        return '<div class="lore-card' + (c.id === selectedId ? " on" : "") + '" data-lid="' + esc(c.id) + '" style="--card-accent:' + esc(c.color || COLORS[0]) + '">' +
          '<div class="lc-top"><div class="lc-title-wrap"><span class="lc-mini-ava" style="background:' + esc(c.color || COLORS[0]) + '">' + ava + '</span><div class="lc-title">' + esc(c.name || "未命名角色") +
          (c.alias ? ('<span class="lc-alias">' + esc(c.alias) + "</span>") : "") +
          "</div></div>" + (c.role ? ('<span class="lc-badge">' + esc(c.role) + "</span>") : "") + "</div>" +
          '<div class="lc-desc">' + esc(c.traits || c.summary || c.notes || "暂无简介") + "</div>" +
          '<div class="lc-foot"><div class="lc-tags">' + (tags || '<span class="lc-tag">' + esc(c.faction || "未分阵营") + "</span>") +
          "</div><span>" + esc((c.updated || "").slice(5, 16)) + "</span></div></div>";
      }).join("");
    } else if (activeTab === "entries") {
      box.innerHTML = items.map(function (e) {
        var tags = (e.tags || []).slice(0, 3).map(function (t) {
          return '<span class="lc-tag">' + esc(t) + "</span>";
        }).join("");
        var isFanon = e.sourceType === "fanon";
        return '<div class="lore-card kind-entry' + (e.id === selectedId ? " on" : "") + '" data-lid="' + esc(e.id) + '" style="--card-accent:' + (isFanon ? "#d99b52" : "#7aa2f7") + '">' +
          '<div class="lc-top"><div class="lc-title">' + (e.pinned ? "★ " : "") + esc(e.title || "未命名设定") + "</div>" +
          '<span class="lc-badge ' + (isFanon ? "fanon" : "canon") + '">' + (isFanon ? "私设" : "考据") + "</span></div>" +
          '<div class="lc-desc">' + esc(e.content || "暂无正文") + "</div>" +
          '<div class="lc-foot"><div class="lc-tags"><span class="lc-tag">' + esc(e.category || "名词解释") + "</span>" + tags +
          '</div><div class="lc-ops">' +
          '<button class="lc-op-btn pin' + (e.pinned ? " on" : "") + '" data-lop="pin" data-lid="' + esc(e.id) + '" title="置顶">★</button>' +
          '<button class="lc-op-btn" data-lop="copy" data-lid="' + esc(e.id) + '" title="复制名称与正文">引用</button>' +
          "</div></div></div>";
      }).join("");
    } else {
      box.innerHTML = items.map(function (o, idx) {
        var tone = o.tone || "setup";
        var toneText = TONE_TYPES[tone] || "铺垫";
        var hasFore = !!(o.foreshadow && o.foreshadow.trim());
        var accent = tone === "knife" ? "#ef7d6a" : (tone === "sugar" ? "#ff8fa3" : (tone === "hype" ? "#d99b52" : (tone === "twist" ? "#b48ef7" : "var(--accent)")));
        return '<div class="lore-card kind-outline' + (o.id === selectedId ? " on" : "") + '" data-lid="' + esc(o.id) + '" style="--card-accent:' + accent + '">' +
          '<div class="lc-top"><div class="lc-title">' +
          (o.volume ? ('<span class="lc-alias" style="margin:0 6px 0 0">[' + esc(o.volume) + "]</span>") : "") +
          esc(o.title || "未命名节点") + '</div><div class="lc-ops">' +
          '<span class="lc-badge tone-' + esc(tone) + '">' + esc(toneText) + "</span>" +
          '<span class="lc-badge' + (o.status === "done" ? " ok" : "") + '">' + esc(OUTLINE_STATUS[o.status] || "构思中") + "</span></div></div>" +
          '<div class="lc-desc">' + esc(o.notes || "暂无大纲备忘") + "</div>" +
          '<div class="lc-foot"><div class="lc-tags">' +
          (hasFore
            ? ('<span class="lc-badge ' + (o.resolved ? "ok" : "warn") + '">' + (o.resolved ? "✓ 已回收：" : "伏笔：") + esc(o.foreshadow) + "</span>")
            : '<span class="lc-tag">可拖拽卡片排序</span>') +
          '</div><div class="lc-ops">' +
          (hasFore ? ('<button class="lc-op-btn' + (o.resolved ? " done" : "") + '" data-lop="toggle" data-lid="' + esc(o.id) + '">' + (o.resolved ? "已回收" : "标记回收") + "</button>") : "") +
          (idx > 0 ? ('<button class="lc-op-btn" data-lop="up" data-lid="' + esc(o.id) + '" title="上移">↑</button>') : "") +
          (idx < items.length - 1 ? ('<button class="lc-op-btn" data-lop="down" data-lid="' + esc(o.id) + '" title="下移">↓</button>') : "") +
          "</div></div></div>";
      }).join("");
    }

    if (animate && typeof ANIM !== "undefined" && ANIM.listIn) {
      ANIM.listIn(box, ".lore-card");
    }
  }

/* ===== src/lore/02-graph.js ===== */

  /* 专注编辑弹窗 */
  function openFocusEditor(item, field, label, onSync) {
    var modal = $("#loreFocusModal");
    var ta = $("#loreFocusInput");
    if (!modal || !ta) return;
    focusTarget = { item: item, field: field, label: label, onSync: onSync };
    if ($("#loreFocusTitle")) $("#loreFocusTitle").textContent = label || "专注编辑";
    ta.value = String(item[field] || "");
    if ($("#loreFocusChars")) $("#loreFocusChars").textContent = ta.value.replace(/\s+/g, "").length + " 字";
    modal.hidden = false;
    ta.focus();
  }

  function closeFocusEditor() {
    var modal = $("#loreFocusModal");
    if (modal) modal.hidden = true;
    focusTarget = null;
  }

  if ($("#loreFocusInput")) {
    $("#loreFocusInput").addEventListener("input", function () {
      if ($("#loreFocusChars")) $("#loreFocusChars").textContent = this.value.replace(/\s+/g, "").length + " 字";
      if (!focusTarget) return;
      focusTarget.item[focusTarget.field] = this.value;
      focusTarget.item.updated = nowStr();
      if (typeof focusTarget.onSync === "function") focusTarget.onSync(this.value);
      renderList(false);
      persistSoon();
    });
  }
  if ($("#loreFocusDone")) $("#loreFocusDone").addEventListener("click", closeFocusEditor);
  if ($("#loreFocusModal")) {
    $("#loreFocusModal").addEventListener("click", function (e) {
      if (e.target === $("#loreFocusModal")) closeFocusEditor();
    });
  }

  function resizeAvatarFile(file, cb) {
    var reader = new FileReader();
    reader.onload = function () {
      var img = new Image();
      img.onload = function () {
        var c = document.createElement("canvas");
        c.width = 160; c.height = 160;
        var ctx = c.getContext("2d");
        var side = Math.min(img.width, img.height);
        var sx = (img.width - side) / 2;
        var sy = (img.height - side) / 2;
        ctx.drawImage(img, sx, sy, side, side, 0, 0, 160, 160);
        cb(c.toDataURL("image/jpeg", 0.85));
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  }

  function renderEditor() {
    var edCol = $("#loreEditorCol");
    var form = $("#loreEditorForm");
    if (!edCol || !form) return;
    syncModeContainers();
    var list = currentList();
    var item = list.find(function (x) { return x.id === selectedId; });
    if (!item) {
      edCol.classList.remove("open");
      form.hidden = true;
      form.innerHTML = "";
      return;
    }
    edCol.classList.add("open");
    form.hidden = false;

    if (activeTab === "characters") {
      var swatches = COLORS.map(function (col) {
        return '<button type="button" class="lf-swatch' + ((item.color || COLORS[0]) === col ? " on" : "") + '" data-lcol="' + col + '" style="background:' + col + '" aria-label="星球颜色"></button>';
      }).join("");
      var otherChars = data.characters.filter(function (c) { return c.id !== item.id; });
      var targetOpts = otherChars.map(function (c) {
        return '<option value="' + esc(c.id) + '">' + esc(c.name || "未命名") + "</option>";
      }).join("");
      var myRels = (data.relations || []).filter(function (r) {
        return r.from === item.id || r.to === item.id;
      });
      var byId = {};
      data.characters.forEach(function (c) { byId[c.id] = c; });
      var relChips = myRels.map(function (r) {
        var isOut = r.from === item.id;
        var other = byId[isOut ? r.to : r.from];
        var arrow = r.dir === "both" ? " ↔ " : (isOut ? " → " : " ← ");
        var txt = (isOut ? "我" : (other ? other.name : "未知")) + arrow + (isOut ? (other ? other.name : "未知") : "我") + (r.label ? (" · " + r.label) : "");
        return '<span class="lf-rel-chip">' + esc(txt) + '<button type="button" data-del-rel="' + esc(r.id) + '" title="移除关系">✕</button></span>';
      }).join("");
      var avaHtml = item.avatar ? ('<img src="' + esc(item.avatar) + '" alt="">') : esc((item.name || "?").trim().slice(0, 1));

      form.innerHTML =
        '<div class="lf-head"><div><div class="lore-kicker">CHARACTER INSPECTOR</div><h3>角色卡详情</h3></div><div class="lf-head-ops"><button type="button" class="lf-close" id="btnLoreCloseEditor" title="收起详情">✕</button></div></div>' +
        '<div class="lf-ava-row">' +
          '<div class="lf-ava-preview" id="lfAvaPreview" style="background:' + esc(item.color || COLORS[0]) + '">' + avaHtml + "</div>" +
          '<div style="flex:1;display:flex;flex-direction:column;gap:6px">' +
            '<div class="lf-colors">' + swatches + "</div>" +
            '<div style="display:flex;gap:6px"><button type="button" class="btn ghost" id="btnLfPickAva" style="height:26px;padding:0 10px;font-size:12px">换头像</button>' +
            (item.avatar ? '<button type="button" class="btn ghost" id="btnLfClearAva" style="height:26px;padding:0 8px;font-size:12px">清除</button>' : "") +
            '<input type="file" id="lfAvaFile" accept="image/*" hidden></div>' +
          "</div>" +
        "</div>" +
        '<div class="lf-grid">' +
          '<div class="lf-field"><label>姓名</label><input id="lfName" value="' + esc(item.name || "") + '" placeholder="角色名"></div>' +
          '<div class="lf-field"><label>别名 / 称号</label><input id="lfAlias" value="' + esc(item.alias || "") + '" placeholder="外号、昵称"></div>' +
        "</div>" +
        '<div class="lf-grid">' +
          '<div class="lf-field"><label>定位 / 身份</label><input id="lfRole" value="' + esc(item.role || "") + '" placeholder="主角 / 配角 / 反派"></div>' +
          '<div class="lf-field"><label>阵营 / 所属</label><input id="lfFaction" value="' + esc(item.faction || "") + '" placeholder="家族、学院、势力"></div>' +
        "</div>" +
        '<div class="lf-field"><label>外貌萌点 / 雷点</label><input id="lfTraits" value="' + esc(item.traits || "") + '" placeholder="银发红瞳、嘴硬心软、怕黑…"></div>' +
        '<div class="lf-grid">' +
          '<div class="lf-field"><label>口癖 / 名台词</label><input id="lfCatch" value="' + esc(item.catchphrase || "") + '" placeholder="常挂嘴边的话"></div>' +
          '<div class="lf-field"><label>标签（空格分隔）</label><input id="lfTags" value="' + esc((item.tags || []).join(" ")) + '" placeholder="魔法 剑术"></div>' +
        "</div>" +
        '<div class="lf-field"><label>建立有向关系（同步到关系星图）</label><div class="lf-rel-box">' +
          (otherChars.length
            ? ('<div class="lf-rel-row"><select id="lfRelTarget">' + targetOpts + '</select><select id="lfRelDir" style="max-width:78px"><option value="oneway">单向 →</option><option value="both">双向 ↔</option></select></div>' +
               '<div class="lf-rel-row"><select id="lfRelType" style="max-width:110px"><option value="bond">羁绊/CP</option><option value="mentor">师徒/家族</option><option value="rival">敌对/发刀</option><option value="secret">暗线/执念</option></select><input id="lfRelLabel" placeholder="关系词（如：单向暗恋）"><button type="button" class="btn ghost" id="btnRelAdd" style="height:30px;padding:0 10px">连线</button></div>')
            : '<span class="lore-status">再新建一位角色后即可建立关系连线</span>') +
          (relChips ? ('<div class="lf-rel-list">' + relChips + "</div>") : "") +
        "</div></div>" +
        '<div class="lf-field"><div class="lf-label-row"><label>背景故事与人物弧光</label><button type="button" class="lf-expand-btn" data-focus-field="notes">专注编辑</button></div><textarea id="lfNotes" placeholder="人物经历、性格反差、关键成长节点…">' + esc(item.notes || "") + "</textarea></div>" +
        '<div class="lf-field"><div class="lf-label-row"><label>隐藏设定（暗线 / 未揭晓秘密）</label><button type="button" class="lf-expand-btn" data-focus-field="hiddenNotes">专注编辑</button></div><textarea id="lfHiddenNotes" style="min-height:80px" placeholder="读者暂不知晓的秘密、真实目的、后期反转…">' + esc(item.hiddenNotes || "") + "</textarea></div>" +
        '<div class="lf-field lf-appear" id="lfAppearBox"><div class="lf-label-row"><label>出场位置（反查章节）</label><button type="button" class="lf-expand-btn" id="btnLoreAppear">查找出场</button></div><div class="lf-appear-list" id="lfAppearList"></div></div>' +
        '<div class="lf-foot"><span class="lore-status">更新于 ' + esc(item.updated || nowStr()) + '</span><button class="btn ghost danger" id="btnLoreDel">删除角色</button></div>';

      function bindChar(id, field, isTags) {
        var el = $(id);
        if (!el) return;
        el.addEventListener("input", function () {
          item[field] = isTags ? parseTags(this.value) : this.value;
          item.updated = nowStr();
          renderList(false);
          persistSoon();
        });
      }
      bindChar("#lfName", "name");
      bindChar("#lfAlias", "alias");
      bindChar("#lfRole", "role");
      bindChar("#lfFaction", "faction");
      bindChar("#lfTraits", "traits");
      bindChar("#lfCatch", "catchphrase");
      bindChar("#lfTags", "tags", true);
      bindChar("#lfNotes", "notes");
      bindChar("#lfHiddenNotes", "hiddenNotes");

      if ($("#btnLfPickAva") && $("#lfAvaFile")) {
        $("#btnLfPickAva").addEventListener("click", function () { $("#lfAvaFile").click(); });
        $("#lfAvaFile").addEventListener("change", function () {
          if (this.files && this.files[0]) {
            resizeAvatarFile(this.files[0], function (url) {
              item.avatar = url;
              item.updated = nowStr();
              renderList(false);
              renderEditor();
              persistSoon();
            });
          }
        });
      }
      if ($("#btnLfClearAva")) {
        $("#btnLfClearAva").addEventListener("click", function () {
          item.avatar = "";
          item.updated = nowStr();
          renderList(false);
          renderEditor();
          persistSoon();
        });
      }

      $$(".lf-swatch", form).forEach(function (sw) {
        sw.addEventListener("click", function () {
          item.color = sw.dataset.lcol;
          item.updated = nowStr();
          $$(".lf-swatch", form).forEach(function (x) { x.classList.toggle("on", x === sw); });
          if ($("#lfAvaPreview")) $("#lfAvaPreview").style.background = item.color;
          renderList(false);
          persistSoon();
        });
      });

      if ($("#btnRelAdd")) {
        $("#btnRelAdd").addEventListener("click", function () {
          var targetId = $("#lfRelTarget") && $("#lfRelTarget").value;
          var dir = ($("#lfRelDir") && $("#lfRelDir").value) || "oneway";
          var rtype = ($("#lfRelType") && $("#lfRelType").value) || "bond";
          var label = ($("#lfRelLabel") && $("#lfRelLabel").value || "").trim();
          if (!targetId) return;
          data.relations.push({ id: uid("r"), from: item.id, to: targetId, dir: dir, type: rtype, label: label });
          renderList(false);
          renderEditor();
          persistSoon();
        });
      }
      $$("[data-del-rel]", form).forEach(function (btn) {
        btn.addEventListener("click", function () {
          var rid = btn.dataset.delRel;
          data.relations = (data.relations || []).filter(function (r) { return r.id !== rid; });
          renderList(false);
          renderEditor();
          persistSoon();
        });
      });
      $$("[data-focus-field]", form).forEach(function (btn) {
        btn.addEventListener("click", function () {
          var f = btn.dataset.focusField;
          var ta = f === "hiddenNotes" ? $("#lfHiddenNotes") : $("#lfNotes");
          openFocusEditor(item, f, (item.name || "角色") + " · " + (f === "hiddenNotes" ? "隐藏设定" : "背景故事"), function (val) {
            if (ta) ta.value = val;
          });
        });
      });
    } else if (activeTab === "entries") {
      var opts = ENTRY_CATS.map(function (c) {
        return '<option value="' + esc(c) + '"' + ((item.category || ENTRY_CATS[0]) === c ? " selected" : "") + ">" + esc(c) + "</option>";
      }).join("");
      form.innerHTML =
        '<div class="lf-head"><div><div class="lore-kicker">WORLDBUILDING INSPECTOR</div><h3>世界观词条</h3></div><div class="lf-head-ops"><button type="button" class="lf-close" id="btnLoreCloseEditor" title="收起详情">✕</button></div></div>' +
        '<div class="lf-field"><label>词条名称</label><input id="lfTitle" value="' + esc(item.title || "") + '" placeholder="设定标题"></div>' +
        '<div class="lf-grid">' +
          '<div class="lf-field"><label>分类</label><select id="lfCat">' + opts + "</select></div>" +
          '<div class="lf-field"><label>性质</label><select id="lfSource"><option value="canon"' + (item.sourceType !== "fanon" ? " selected" : "") + '>原作考据</option><option value="fanon"' + (item.sourceType === "fanon" ? " selected" : "") + ">本篇私设</option></select></div>" +
        "</div>" +
        '<div class="lf-field"><label>标签（空格分隔）</label><input id="lfTags" value="' + esc((item.tags || []).join(" ")) + '" placeholder="关键词"></div>' +
        '<label class="lf-check"><input type="checkbox" id="lfPinned"' + (item.pinned ? " checked" : "") + "> ★ 置顶为常用设定</label>" +
        '<div class="lf-field"><div class="lf-label-row"><label>设定正文</label><button type="button" class="lf-expand-btn" data-focus-field="content">专注编辑</button></div><textarea id="lfContent" style="min-height:220px" placeholder="记录规则、地理风貌、组织架构或专有名词…">' + esc(item.content || "") + "</textarea></div>" +
        '<div class="lf-field lf-appear" id="lfAppearBox"><div class="lf-label-row"><label>出场位置（反查章节）</label><button type="button" class="lf-expand-btn" id="btnLoreAppear">查找出场</button></div><div class="lf-appear-list" id="lfAppearList"></div></div>' +
        '<div class="lf-foot"><span class="lore-status">更新于 ' + esc(item.updated || nowStr()) + '</span><button class="btn ghost danger" id="btnLoreDel">删除词条</button></div>';

      $("#lfTitle").addEventListener("input", function () { item.title = this.value; item.updated = nowStr(); renderList(false); persistSoon(); });
      $("#lfCat").addEventListener("change", function () { item.category = this.value; item.updated = nowStr(); renderList(false); persistSoon(); });
      $("#lfSource").addEventListener("change", function () { item.sourceType = this.value; item.updated = nowStr(); renderList(false); persistSoon(); });
      $("#lfTags").addEventListener("input", function () { item.tags = parseTags(this.value); item.updated = nowStr(); renderList(false); persistSoon(); });
      $("#lfPinned").addEventListener("change", function () { item.pinned = this.checked; item.updated = nowStr(); renderList(false); persistSoon(); });
      $("#lfContent").addEventListener("input", function () { item.content = this.value; item.updated = nowStr(); renderList(false); persistSoon(); });
      $$("[data-focus-field]", form).forEach(function (btn) {
        btn.addEventListener("click", function () {
          openFocusEditor(item, "content", (item.title || "设定词条") + " · 设定正文", function (val) {
            if ($("#lfContent")) $("#lfContent").value = val;
          });
        });
      });
    } else {
      var toneOpts = Object.keys(TONE_TYPES).map(function (tk) {
        return '<option value="' + tk + '"' + ((item.tone || "setup") === tk ? " selected" : "") + ">" + esc(TONE_TYPES[tk]) + "</option>";
      }).join("");
      form.innerHTML =
        '<div class="lf-head"><div><div class="lore-kicker">TIMELINE INSPECTOR</div><h3>大纲与伏笔节点</h3></div><div class="lf-head-ops"><button type="button" class="lf-close" id="btnLoreCloseEditor" title="收起详情">✕</button></div></div>' +
        '<div class="lf-grid">' +
          '<div class="lf-field"><label>所属卷 / 时间点</label><input id="lfVol" value="' + esc(item.volume || "") + '" placeholder="如：第一卷 · 幼年期"></div>' +
          '<div class="lf-field"><label>糖刀情绪</label><select id="lfTone">' + toneOpts + "</select></div>" +
        "</div>" +
        '<div class="lf-grid">' +
          '<div class="lf-field"><label>节点标题</label><input id="lfTitle" value="' + esc(item.title || "") + '" placeholder="核心事件"></div>' +
          '<div class="lf-field"><label>进度状态</label><select id="lfStatus"><option value="idea"' + (item.status === "idea" ? " selected" : "") + '>构思中</option><option value="writing"' + (item.status === "writing" ? " selected" : "") + '>写作中</option><option value="done"' + (item.status === "done" ? " selected" : "") + ">已完成</option></select></div>" +
        "</div>" +
        '<div class="lf-grid">' +
          '<div class="lf-field"><label>关联连载项目</label><select id="lfLinkProject"><option value="">不关联</option></select></div>' +
          '<div class="lf-field"><label>关联章节</label><select id="lfLinkChapter"><option value="">选择章节…</option></select></div>' +
        '</div>' +
        '<div class="lf-field"><button type="button" class="btn ghost" id="btnLoreJumpChapter" style="height:30px;padding:0 10px">打开关联章节</button> <span class="lore-status" id="lfLinkState"></span></div>' +
        '<div class="lf-field"><label>埋设伏笔（选填）</label><input id="lfFore" value="' + esc(item.foreshadow || "") + '" placeholder="要在这里埋下或呼应的伏笔"></div>' +
        '<label class="lf-check"><input type="checkbox" id="lfResolved"' + (item.resolved ? " checked" : "") + "> 该伏笔已回收</label>" +
        '<div class="lf-field"><div class="lf-label-row"><label>分场大纲与剧情备忘</label><button type="button" class="lf-expand-btn" data-focus-field="notes">专注编辑</button></div><textarea id="lfNotes" style="min-height:190px" placeholder="起承转合、出场人物、节奏提醒…">' + esc(item.notes || "") + "</textarea></div>" +
        '<div class="lf-foot"><span class="lore-status">更新于 ' + esc(item.updated || nowStr()) + '</span><button class="btn ghost danger" id="btnLoreDel">删除节点</button></div>';

      $("#lfVol").addEventListener("input", function () { item.volume = this.value; item.updated = nowStr(); renderList(false); persistSoon(); });
      $("#lfTone").addEventListener("change", function () { item.tone = this.value; item.updated = nowStr(); renderList(false); persistSoon(); });
      $("#lfStatus").addEventListener("change", function () { item.status = this.value; item.updated = nowStr(); renderList(false); persistSoon(); });
      $("#lfTitle").addEventListener("input", function () { item.title = this.value; item.updated = nowStr(); renderList(false); persistSoon(); });
      $("#lfFore").addEventListener("input", function () { item.foreshadow = this.value; item.updated = nowStr(); renderList(false); persistSoon(); });
      $("#lfResolved").addEventListener("change", function () { item.resolved = this.checked; item.updated = nowStr(); renderList(false); persistSoon(); });
      $("#lfNotes").addEventListener("input", function () { item.notes = this.value; item.updated = nowStr(); renderList(false); persistSoon(); });
      $$("[data-focus-field]", form).forEach(function (btn) {
        btn.addEventListener("click", function () {
          openFocusEditor(item, "notes", (item.title || "大纲节点") + " · 分场备忘", function (val) {
            if ($("#lfNotes")) $("#lfNotes").value = val;
          });
        });
      });
    }

    if ($("#btnLoreAppear")) {
      $("#btnLoreAppear").addEventListener("click", function () {
        var q = activeTab === "characters" ? (item.name || "") : (item.title || "");
        var listEl = $("#lfAppearList");
        if (!q.trim()) { if (listEl) listEl.innerHTML = '<span class="lore-status">先填写名字/标题</span>'; return; }
        if (!window.WSAPI || !window.WSAPI.loreAppearances) return;
        if (listEl) listEl.innerHTML = '<span class="lore-status">正在查找…</span>';
        window.WSAPI.loreAppearances(q).then(function (r) {
          if (!listEl) return;
          var rows = [];
          (r.library || []).forEach(function (h) { rows.push({ kind: "library", id: h.id, index: h.index, text: "书库 · " + h.title + " · " + h.chapter, sub: "…" + h.before + "【" + h.hit + "】" + h.after + "…" }); });
          (r.projects || []).forEach(function (h) { rows.push({ kind: "serial", dir: h.dir, file: h.chapterFile, index: h.index, text: "连载 · " + h.projectTitle + " · " + h.chapter, sub: "…" + h.before + "【" + h.hit + "】" + h.after + "…" }); });
          (r.daily || []).forEach(function (h) { rows.push({ kind: "daily", path: h.path, text: "日常 · " + h.chapter, sub: "…" + h.before + "【" + h.hit + "】" + h.after + "…" }); });
          if (!rows.length) { listEl.innerHTML = '<span class="lore-status">没有找到「' + esc(q) + '」的出场记录</span>'; return; }
          listEl.innerHTML = rows.map(function (x, i) {
            return '<button type="button" class="lf-appear-hit" data-i="' + i + '"><b>' + esc(x.text) + '</b><span>' + esc(x.sub) + '</span></button>';
          }).join("");
          $$(".lf-appear-hit", listEl).forEach(function (btn) {
            btn.addEventListener("click", function () {
              var x = rows[Number(btn.dataset.i)];
              if (!x || !window.WSJump) return;
              if (x.kind === "library") window.WSJump.openLibraryBook(x.id, x.index);
              else if (x.kind === "serial") window.WSJump.openSerialChapter(x.dir, x.file);
              else window.WSJump.openDaily(x.path);
            });
          });
        }).catch(function () { if (listEl) listEl.innerHTML = '<span class="lore-status">查找失败</span>'; });
      });
    }
    if ($("#lfLinkProject")) {
      var selP = $("#lfLinkProject"), selC = $("#lfLinkChapter");
      if (window.WSAPI && window.WSAPI.projects) window.WSAPI.projects().then(function (r) {
        var items = (r && r.items) || [];
        selP.innerHTML = '<option value="">不关联</option>' + items.map(function (p) {
          return '<option value="' + esc(p.dir) + '">' + esc(p.title || p.dir) + '</option>';
        }).join("");
        selP.value = item.projectDir || "";
        function loadChaps(dir, wantFile) {
          if (!dir) { selC.innerHTML = '<option value="">选择章节…</option>'; return; }
          window.WSAPI.project(dir).then(function (pr) {
            var files = pr.files || [], names = pr.chapters || [];
            selC.innerHTML = '<option value="">选择章节…</option>' + files.map(function (f, i) {
              return '<option value="' + esc(f) + '">' + esc(names[i] || f) + '</option>';
            }).join("");
            selC.value = wantFile || item.chapterFile || "";
          }).catch(wsCatch("lore"));
        }
        loadChaps(item.projectDir, item.chapterFile);
        selP.addEventListener("change", function () { item.projectDir = selP.value; item.chapterFile = ""; item.chapterName = ""; item.updated = nowStr(); loadChaps(item.projectDir, ""); persistSoon(); });
        selC.addEventListener("change", function () {
          item.chapterFile = selC.value;
          item.chapterName = selC.options[selC.selectedIndex] ? selC.options[selC.selectedIndex].textContent : "";
          item.updated = nowStr(); persistSoon();
        });
        if ($("#btnLoreJumpChapter")) $("#btnLoreJumpChapter").addEventListener("click", function () {
          if (item.projectDir && item.chapterFile && window.WSJump) window.WSJump.openSerialChapter(item.projectDir, item.chapterFile);
          else flashStatus("先选一下关联的项目和章节", "warn");
        });
      }).catch(wsCatch("lore"));
    }
    if ($("#btnLoreCloseEditor")) {
      $("#btnLoreCloseEditor").addEventListener("click", function () {
        selectedId = "";
        renderList(false);
        renderEditor();
      });
    }

    var delBtn = $("#btnLoreDel");
    if (delBtn) {
      delBtn.addEventListener("click", function () {
        askConfirm("移到回收站？", "删掉后会先在回收站歇着，随时能在顶部「回收站」找回").then(function (ok) {
          if (!ok) return;
          var rels = activeTab === "characters"
            ? (data.relations || []).filter(function (r) { return r.from === item.id || r.to === item.id; })
            : [];
          var kind = activeTab === "characters" ? "character" : (activeTab === "entries" ? "entry" : "outline");
          pushTrashRecord(kind, item, rels);
          data[activeTab] = currentList().filter(function (x) { return x.id !== item.id; });
          if (activeTab === "characters") {
            data.relations = (data.relations || []).filter(function (r) { return r.from !== item.id && r.to !== item.id; });
          }
          selectedId = "";
          renderList(false);
          renderEditor();
          persistSoon();
          flashStatus("已移到回收站", "ok");
        });
      });
    }
  }

  function createItem() {
    var item;
    if (activeTab === "characters") {
      item = {
        id: uid("c"),
        name: "新角色 " + (data.characters.length + 1),
        alias: "", role: "重要角色", faction: "", traits: "", catchphrase: "",
        tags: [], notes: "", hiddenNotes: "", avatar: "",
        color: COLORS[data.characters.length % COLORS.length],
        gx: 24 + ((data.characters.length * 19) % 54),
        gy: 24 + ((data.characters.length * 23) % 50),
        updated: nowStr()
      };
      data.characters.unshift(item);
    } else if (activeTab === "entries") {
      var cat = ENTRY_CATS.indexOf(activeFilter) >= 0 ? activeFilter : ENTRY_CATS[0];
      item = {
        id: uid("e"),
        title: "新设定词条 " + (data.entries.length + 1),
        category: cat, sourceType: activeFilter === "__fanon" ? "fanon" : "canon",
        pinned: false, tags: [], content: "", updated: nowStr()
      };
      data.entries.unshift(item);
    } else {
      item = {
        id: uid("o"),
        volume: "第一卷",
        title: "大纲节点 " + (data.outlines.length + 1),
        status: "idea", tone: "setup", foreshadow: "", resolved: false, notes: "", updated: nowStr()
      };
      data.outlines.push(item);
    }
    selectedId = item.id;
    renderList(false);
    renderEditor();
    persistSoon();
    var firstInput = $("#loreEditorForm input:not([type=file])");
    if (firstInput) { firstInput.focus(); firstInput.select(); }
  }

  function doExport(fmt) {
    if (window.WSAPI && window.WSAPI.available && window.WSAPI.exportLore) {
      window.WSAPI.saveLore(loreDoc()).then(function () {
        return window.WSAPI.exportLore(fmt);
      }).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.error) || "导出失败");
        flashStatus("已导出：" + r.path, "ok");
      }).catch(function (e) {
        flashStatus("导出失败：" + e.message, "err");
      });
    } else {
      var blob = new Blob([JSON.stringify({ type: "wuyu-lore-work-pack", v: 2, exportedAt: nowStr(), work: data }, null, 2)], { type: "application/json" });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = (data.name || "设定") + "_设定同步包.json";
      a.click();
      flashStatus("已下载同步包", "ok");
    }
  }

/* ===== src/lore/03-editor.js ===== */

  function handleImportFile(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var text = String(reader.result || "");
      if (window.WSAPI && window.WSAPI.available && window.WSAPI.importLore) {
        window.WSAPI.importLore(text, importMode).then(function (r) {
          if (!r || !r.ok) throw new Error((r && r.error) || "导入失败");
          adoptLoreDoc(r.lore || {});
          saveLocal();
          selectedId = "";
          activeFilter = "all";
          renderWorkButton();
          renderList(true);
          renderEditor();
          flashStatus(importMode === "replace" ? "已用同步包替换当前作品"
            : (importMode === "new" ? "已导入为新作品" : "已合并到当前作品"), "ok");
        }).catch(function (e) {
          flashStatus("导入失败：" + e.message, "err");
        });
      } else {
        try {
          var parsed = JSON.parse(text);
          var inc = parsed.work || parsed.lore || parsed;
          if (Array.isArray(parsed.works) && parsed.works.length) {
            var pickW = null;
            parsed.works.forEach(function (w) { if (w && w.id === parsed.active) pickW = w; });
            inc = pickW || parsed.works[0];
          }
          inc = ensureArrays(inc);
          if (importMode === "new") {
            var nw = cloneWork(inc);
            nw.name = String(inc.name || "导入的作品").slice(0, 60) || "导入的作品";
            works.push(nw);
            activeWorkId = nw.id;
            data = nw;
          } else if (importMode === "replace") {
            ["characters", "entries", "outlines", "relations"].forEach(function (k) { data[k] = inc[k]; });
            if (inc.name) data.name = String(inc.name).slice(0, 60);
          } else {
            ["characters", "entries", "outlines", "relations"].forEach(function (k) {
              var curList = data[k] || [];
              var seen = {};
              curList.forEach(function (it) { if (it && it.id) seen[it.id] = true; });
              (inc[k] || []).forEach(function (it) {
                if (!it || typeof it !== "object") return;
                if (!it.id) it.id = uid(k.charAt(0));
                if (!seen[it.id]) {
                  curList.push(it);
                  seen[it.id] = true;
                } else {
                  for (var i = 0; i < curList.length; i++) {
                    if (curList[i].id === it.id) { curList[i] = it; break; }
                  }
                }
              });
              data[k] = curList;
            });
          }
          saveLocal();
          selectedId = "";
          renderWorkButton();
          renderList(true);
          renderEditor();
          flashStatus("已导入同步包", "ok");
        } catch (e) {
          flashStatus("这个同步包的格式不太对，没法导入", "err");
        }
      }
    };
    reader.readAsText(file, "utf-8");
  }

  /* 事件绑定 */
  if ($("#loreTabs")) {
    $("#loreTabs").addEventListener("click", function (e) {
      var btn = e.target.closest("[data-ltab]");
      if (!btn) return;
      activeTab = btn.dataset.ltab;
      activeFilter = "all";
      selectedId = "";
      $$(".lore-tab", $("#loreTabs")).forEach(function (x) { x.classList.toggle("on", x === btn); });
      renderList(true);
      renderEditor();
    });
  }

  if ($("#loreCharViewSeg")) {
    $("#loreCharViewSeg").addEventListener("click", function (e) {
      var btn = e.target.closest("[data-lview]");
      if (!btn) return;
      charView = btn.dataset.lview;
      renderList(true);
    });
  }

  function setGraphZoom(nextZ, cx, cy) {
    var canvas = $("#loreGraphCanvas");
    var z = Math.max(0.4, Math.min(2.4, nextZ));
    if (canvas && cx !== undefined && cy !== undefined) {
      var r = canvas.getBoundingClientRect();
      var ox = cx - r.left;
      var oy = cy - r.top;
      var ratio = z / gZoom;
      gPanX = ox - (ox - gPanX) * ratio;
      gPanY = oy - (oy - gPanY) * ratio;
    }
    gZoom = z;
    applyGraphTransform();
  }

  function centerGraph() {
    var canvas = $("#loreGraphCanvas");
    var cw = (canvas && canvas.clientWidth) || STAGE_W;
    var ch = (canvas && canvas.clientHeight) || STAGE_H;
    gZoom = 1;
    gPanX = Math.round((cw - STAGE_W) / 2);
    gPanY = Math.round((ch - STAGE_H) / 2);
    applyGraphTransform();
  }

  if ($("#btnLgZoomIn")) $("#btnLgZoomIn").addEventListener("click", function () { setGraphZoom(gZoom + 0.2); });
  if ($("#btnLgZoomOut")) $("#btnLgZoomOut").addEventListener("click", function () { setGraphZoom(gZoom - 0.2); });
  if ($("#btnLgCenter")) $("#btnLgCenter").addEventListener("click", centerGraph);
  if ($("#btnLgLayout")) {
    $("#btnLgLayout").addEventListener("click", function () {
      layoutRingGraph();
    });
  }

  /* ================================================================
     星图鼠标手势：右键菜单 / 悬停连接点拖线 / Shift 拖线 / 双击新建
     ================================================================ */
  var linkDrag = null;        /* { fromId, targetId, sx, sy, moved } 按住拖线 */
  var connectMode = null;     /* { fromId, targetId } 右键「从此角色开始连线」点选模式 */
  var relDialog = null;       /* { mode, editId, fromId, toId, type, dir } */

  function charById(id) {
    var hit = null;
    (data.characters || []).forEach(function (c) { if (c.id === id) hit = c; });
    return hit;
  }

  function findRelation(id) {
    var hit = null;
    (data.relations || []).forEach(function (r) { if (r.id === id) hit = r; });
    return hit;
  }

  function pointerInCanvas(e) {
    var c = $("#loreGraphCanvas");
    if (!c) return false;
    var r = c.getBoundingClientRect();
    return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
  }

  function graphPointFromEvent(e) {
    var c = $("#loreGraphCanvas");
    var r = c ? c.getBoundingClientRect() : { left: 0, top: 0 };
    /* body 的界面缩放（uiZoom，CSS zoom）会让 getBoundingClientRect/clientX 变成放大后的坐标，
       而 gPanX/gZoom/舞台尺寸都是未缩放的逻辑像素 → 先除回 zoom，预览线端点才能紧贴鼠标。 */
    var uiZoom = 1;
    try { uiZoom = parseFloat(document.body.style.zoom) || 1; } catch (err) { uiZoom = 1; }
    if (!(uiZoom > 0.1)) uiZoom = 1;
    var lx = ((e.clientX - r.left) / uiZoom - gPanX) / gZoom;
    var ly = ((e.clientY - r.top) / uiZoom - gPanY) / gZoom;
    return {
      lx: lx,
      ly: ly,
      gx: Math.max(0, Math.min(100, Math.round((lx / STAGE_W) * 1000) / 10)),
      gy: Math.max(0, Math.min(100, Math.round((ly / STAGE_H) * 1000) / 10))
    };
  }

  function nodeIdAtPoint(x, y) {
    var el = document.elementFromPoint(x, y);
    if (!el || !el.closest) return "";
    var n = el.closest("#loreGraphNodes .lg-node");
    return n ? (n.dataset.lid || "") : "";
  }

  function edgeRelId(el) {
    if (!el || !el.closest) return "";
    var n = el.closest("[data-rel-id]");
    return n ? (n.getAttribute("data-rel-id") || "") : "";
  }

  function createCharacterAt(pos, opts) {
    opts = opts || {};
    if (!pos) return null;
    var item = {
      id: uid("c"),
      name: opts.name || ("新角色 " + ((data.characters || []).length + 1)),
      alias: "", role: "重要角色", faction: "", traits: "", catchphrase: "",
      tags: [], notes: "", hiddenNotes: "", avatar: "",
      color: COLORS[(data.characters || []).length % COLORS.length],
      gx: Math.max(0, Math.min(100, Number(pos.gx) || 0)),
      gy: Math.max(0, Math.min(100, Number(pos.gy) || 0)),
      updated: nowStr()
    };
    data.characters.unshift(item);
    data.updated = nowStr();
    selectedId = item.id;
    searchQuery = "";
    activeFilter = "all";
    if ($("#loreSearch")) $("#loreSearch").value = "";
    renderList(false);
    renderEditor();
    persistSoon();
    if (opts.focus !== false) {
      var inp = $("#lfName");
      if (inp) { inp.focus(); inp.select(); }
    }
    flashStatus("已新建角色", "ok");
    return item;
  }

  function deleteCharacterById(id) {
    var ch = charById(id);
    if (!ch) return;
    askConfirm("删除角色「" + (ch.name || "未命名") + "」？", "角色和 TA 的关系会一起先放进回收站，随时能从顶部找回").then(function (ok) {
      if (!ok) return;
      var rels = (data.relations || []).filter(function (r) { return r.from === id || r.to === id; });
      pushTrashRecord("character", ch, rels);
      data.characters = (data.characters || []).filter(function (x) { return x.id !== id; });
      data.relations = (data.relations || []).filter(function (r) { return r.from !== id && r.to !== id; });
      if (selectedId === id) selectedId = "";
      if (hoverNodeId === id) hoverNodeId = "";
      data.updated = nowStr();
      renderList(false);
      renderEditor();
      persistSoon();
      flashStatus("已移到回收站", "ok");
    });
  }

  function layoutRingGraph() {
    var n = data.characters.length;
    data.characters.forEach(function (c, i) {
      var ang = (i / Math.max(1, n)) * Math.PI * 2 - Math.PI / 2;
      c.gx = Math.round(50 + Math.cos(ang) * (n <= 1 ? 0 : 28));
      c.gy = Math.round(50 + Math.sin(ang) * (n <= 1 ? 0 : 28));
    });
    centerGraph();
    renderGraph();
    persistSoon();
  }

  /* ---------- 连线预览层（独立 SVG，不随悬停重绘被清掉） ---------- */
  function ensureLinkLayer() {
    var stage = $("#loreGraphStage");
    if (!stage) return null;
    var svg = $("#lgLinkSvg");
    if (svg) return svg;
    svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("id", "lgLinkSvg");
    svg.setAttribute("class", "lg-link-svg");
    svg.setAttribute("viewBox", "0 0 " + STAGE_W + " " + STAGE_H);
    svg.innerHTML = '<defs><marker id="lgLinkArr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">' +
      '<path d="M0,1 L9,5 L0,9 z" fill="currentColor"/></marker></defs>' +
      '<line id="lgLinkLine" class="lg-link-line" x1="0" y1="0" x2="0" y2="0" marker-end="url(#lgLinkArr)"/>' +
      '<circle id="lgLinkDot" class="lg-link-dot" cx="0" cy="0" r="5"/>';
    var nodesBox = $("#loreGraphNodes");
    if (nodesBox && nodesBox.parentNode === stage) stage.insertBefore(svg, nodesBox);
    else stage.appendChild(svg);
    return svg;
  }

  function updateLinkPreview(fromId, lx, ly, targetId) {
    var svg = ensureLinkLayer();
    if (!svg) return;
    var from = charById(fromId);
    if (!from) { clearLinkPreview(); return; }
    var x1 = (from.gx / 100) * STAGE_W;
    var y1 = (from.gy / 100) * STAGE_H;
    var line = svg.querySelector("#lgLinkLine");
    if (line) {
      line.setAttribute("x1", x1.toFixed(1));
      line.setAttribute("y1", y1.toFixed(1));
      line.setAttribute("x2", lx.toFixed(1));
      line.setAttribute("y2", ly.toFixed(1));
    }
    var dot = svg.querySelector("#lgLinkDot");
    if (dot) {
      dot.setAttribute("cx", lx.toFixed(1));
      dot.setAttribute("cy", ly.toFixed(1));
      dot.classList.toggle("on-target", !!targetId);
    }
    svg.classList.add("on");
    $$("#loreGraphNodes .lg-node").forEach(function (el) {
      var id = el.dataset.lid || "";
      el.classList.toggle("link-source", id === fromId);
      el.classList.toggle("link-target", !!targetId && id === targetId);
    });
  }

  function clearLinkPreview() {
    var svg = $("#lgLinkSvg");
    if (svg) svg.classList.remove("on");
    $$("#loreGraphNodes .lg-node").forEach(function (el) {
      el.classList.remove("link-source", "link-target");
    });
  }

  function setLinkHint(txt) {
    var el = $("#lgLinkHint");
    if (!el) return;
    if (!txt) { el.hidden = true; el.textContent = ""; return; }
    el.textContent = txt;
    el.hidden = false;
  }

  function cancelLinkInteraction() {
    var was = !!(linkDrag || connectMode);
    linkDrag = null;
    connectMode = null;
    var canvas = $("#loreGraphCanvas");
    if (canvas) canvas.classList.remove("linking");
    clearLinkPreview();
    setLinkHint("");
    return was;
  }

  function startLinkDrag(fromId, e) {
    if (!charById(fromId)) return;
    cancelLinkInteraction();
    linkDrag = { fromId: fromId, targetId: "", sx: e.clientX, sy: e.clientY, moved: false };
    var canvas = $("#loreGraphCanvas");
    if (canvas) canvas.classList.add("linking");
    var pt = graphPointFromEvent(e);
    updateLinkPreview(fromId, pt.lx, pt.ly, "");
  }

  function startConnectMode(fromId) {
    if (!charById(fromId)) return;
    cancelLinkInteraction();
    connectMode = { fromId: fromId, targetId: "" };
    var canvas = $("#loreGraphCanvas");
    if (canvas) canvas.classList.add("linking");
    setLinkHint("正在连线：点目标角色就能连上，点空白、Esc 或右键取消");
    var from = charById(fromId);
    updateLinkPreview(fromId, (from.gx / 100) * STAGE_W, (from.gy / 100) * STAGE_H, "");
    flashStatus("正在连线：点目标角色就能连上", "ok");
  }

  /* ---------- 关系编辑弹窗 ---------- */
  function syncRelDialogSub() {
    if (!relDialog) return;
    var from = charById(relDialog.fromId);
    var to = charById(relDialog.toId);
    if (!from || !to) return;
    var sub = $("#lgRelSub");
    if (sub) sub.textContent = (from.name || "未命名") + (relDialog.dir === "both" ? " ↔ " : " → ") + (to.name || "未命名");
  }

  function openRelDialog(opts) {
    var m = $("#lgRelModal");
    if (!m) return;
    var from = charById(opts.fromId);
    var to = charById(opts.toId);
    if (!from || !to) return;
    relDialog = {
      mode: opts.mode === "edit" ? "edit" : "new",
      editId: opts.editId || "",
      fromId: opts.fromId,
      toId: opts.toId,
      type: REL_TYPES[opts.type] ? opts.type : "bond",
      dir: opts.dir === "both" ? "both" : "oneway"
    };
    var title = $("#lgRelTitle");
    if (title) title.textContent = relDialog.mode === "edit" ? "编辑关系" : "建立关系";
    syncRelDialogSub();
    if ($("#lgRelLabel")) $("#lgRelLabel").value = opts.label || "";
    if ($("#lgRelDel")) $("#lgRelDel").hidden = relDialog.mode !== "edit";
    $$("#lgRelTypes .lg-rel-type").forEach(function (b) {
      b.classList.toggle("on", b.dataset.rtype === relDialog.type);
    });
    $$("#lgRelDir .seg-btn").forEach(function (b) {
      b.classList.toggle("on", b.dataset.rdir === relDialog.dir);
    });
    m.classList.remove("out");
    m.hidden = false;
    setTimeout(function () {
      var inp = $("#lgRelLabel");
      if (inp) inp.focus();
    }, 60);
  }

  function closeRelDialog() {
    var m = $("#lgRelModal");
    if (!m || m.hidden) return;
    relDialog = null;
    if (!window.ANIM || !ANIM.reduced || ANIM.reduced()) {
      m.hidden = true;
      m.classList.remove("out");
      return;
    }
    if (m.classList.contains("out")) return;
    m.classList.add("out");
    setTimeout(function () {
      m.hidden = true;
      m.classList.remove("out");
    }, 180);
  }

  function openRelationEdit(rid) {
    var rel = findRelation(rid);
    if (!rel) return;
    openRelDialog({
      mode: "edit", editId: rid,
      fromId: rel.from, toId: rel.to,
      type: rel.type || "bond",
      dir: rel.dir === "both" ? "both" : "oneway",
      label: rel.label || ""
    });
  }

  function reverseRelation(rid) {
    var rel = findRelation(rid);
    if (!rel) return;
    var tmp = rel.from;
    rel.from = rel.to;
    rel.to = tmp;
    data.updated = nowStr();
    renderList(false);
    renderEditor();
    persistSoon();
    flashStatus("已反转关系方向", "ok");
  }

/* ===== src/lore/04-timeline.js ===== */

  function deleteRelation(rid) {
    var rel = findRelation(rid);
    if (!rel) return;
    pushTrashRecord("relation", rel, []);
    data.relations = (data.relations || []).filter(function (r) { return r.id !== rid; });
    data.updated = nowStr();
    renderList(false);
    renderEditor();
    persistSoon();
    flashStatus("已移到回收站", "ok");
  }

  (function bindRelDialog() {
    var m = $("#lgRelModal");
    if (!m) return;
    var types = $("#lgRelTypes");
    if (types) types.addEventListener("click", function (e) {
      var b = e.target.closest(".lg-rel-type");
      if (!b || !relDialog) return;
      relDialog.type = b.dataset.rtype || "bond";
      $$(".lg-rel-type", types).forEach(function (x) { x.classList.toggle("on", x === b); });
    });
    var dirBox = $("#lgRelDir");
    if (dirBox) dirBox.addEventListener("click", function (e) {
      var b = e.target.closest(".seg-btn");
      if (!b || !relDialog) return;
      relDialog.dir = b.dataset.rdir === "both" ? "both" : "oneway";
      $$(".seg-btn", dirBox).forEach(function (x) { x.classList.toggle("on", x === b); });
      syncRelDialogSub();
    });
    if ($("#lgRelCancel")) $("#lgRelCancel").addEventListener("click", closeRelDialog);
    m.addEventListener("click", function (e) { if (e.target === m) closeRelDialog(); });
    if ($("#lgRelOk")) $("#lgRelOk").addEventListener("click", function () {
      if (!relDialog) return;
      var ctx = relDialog;
      if (!charById(ctx.fromId) || !charById(ctx.toId)) { closeRelDialog(); return; }
      var label = (($("#lgRelLabel") && $("#lgRelLabel").value) || "").trim().slice(0, 20);
      if (ctx.mode === "edit" && ctx.editId) {
        var rel = findRelation(ctx.editId);
        if (rel) { rel.type = ctx.type; rel.dir = ctx.dir; rel.label = label; }
      } else {
        data.relations.push({ id: uid("r"), from: ctx.fromId, to: ctx.toId, dir: ctx.dir, type: ctx.type, label: label });
      }
      data.updated = nowStr();
      closeRelDialog();
      renderList(false);
      renderEditor();
      persistSoon();
      flashStatus(ctx.mode === "edit" ? "关系已更新" : "已建立关系", "ok");
    });
    if ($("#lgRelDel")) $("#lgRelDel").addEventListener("click", function () {
      if (!relDialog || !relDialog.editId) return;
      var rid = relDialog.editId;
      data.relations = (data.relations || []).filter(function (r) { return r.id !== rid; });
      data.updated = nowStr();
      closeRelDialog();
      renderList(false);
      renderEditor();
      persistSoon();
      flashStatus("已删除连线", "ok");
    });
  })();

  /* 星图滚轮缩放 + 画布局部拖拽平移 + 星球拖拽 + 悬停聚光灯 */
  var graphDrag = null;
  var panDrag = null;
  if ($("#loreGraphCanvas")) {
    $("#loreGraphCanvas").addEventListener("wheel", function (e) {
      e.preventDefault();
      var factor = e.deltaY < 0 ? 1.1 : 0.9;
      setGraphZoom(gZoom * factor, e.clientX, e.clientY);
    }, { passive: false });

    $("#loreGraphCanvas").addEventListener("pointerdown", function (e) {
      if (e.button !== 0) return;
      var canvas = $("#loreGraphCanvas");
      var node = e.target.closest(".lg-node");
      /* 连线点选模式：左键点角色 = 完成；点自己/空白 = 取消 */
      if (connectMode) {
        if (node) {
          var toId = node.dataset.lid || "";
          var fromId = connectMode.fromId;
          if (toId === fromId) {
            cancelLinkInteraction();
          } else if (toId && charById(toId)) {
            cancelLinkInteraction();
            openRelDialog({ mode: "new", fromId: fromId, toId: toId });
          }
        } else {
          cancelLinkInteraction();
        }
        e.preventDefault();
        return;
      }
      /* 连接点（＋）直接拖线 */
      var handle = e.target.closest(".lg-connect-handle");
      if (handle) {
        var hNode = handle.closest(".lg-node");
        if (hNode && hNode.dataset.lid) {
          e.preventDefault();
          startLinkDrag(hNode.dataset.lid, e);
          return;
        }
      }
      if (node) {
        var cid = node.dataset.lid;
        var ch = data.characters.find(function (x) { return x.id === cid; });
        if (!ch) return;
        /* Shift + 拖动节点 = 连线，不移动节点 */
        if (e.shiftKey) {
          e.preventDefault();
          startLinkDrag(cid, e);
          return;
        }
        var r = canvas.getBoundingClientRect();
        graphDrag = { id: cid, ch: ch, rect: r, sx: e.clientX, sy: e.clientY, ogx: ch.gx, ogy: ch.gy, moved: false };
        node.classList.add("dragging");
        selectedId = cid;
        renderGraph();
        renderEditor();
        return;
      }
      panDrag = { sx: e.clientX, sy: e.clientY, ox: gPanX, oy: gPanY, moved: false };
      canvas.classList.add("panning");
    });

    $("#loreGraphNodes").addEventListener("pointerover", function (e) {
      if (linkDrag || connectMode) return;
      var n = e.target.closest(".lg-node");
      var nid = n ? (n.dataset.lid || "") : "";
      if (nid !== hoverNodeId) { hoverNodeId = nid; renderGraph(); }
    });
    $("#loreGraphNodes").addEventListener("pointerout", function (e) {
      if (linkDrag || connectMode) return;
      var to = e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest(".lg-node");
      if (!to && hoverNodeId) { hoverNodeId = ""; renderGraph(); }
    });

    document.addEventListener("pointermove", function (e) {
      if (linkDrag) {
        var ptL = graphPointFromEvent(e);
        var tidL = pointerInCanvas(e) ? nodeIdAtPoint(e.clientX, e.clientY) : "";
        if (tidL === linkDrag.fromId) tidL = "";
        linkDrag.targetId = tidL;
        if (Math.abs(e.clientX - linkDrag.sx) > 5 || Math.abs(e.clientY - linkDrag.sy) > 5) linkDrag.moved = true;
        updateLinkPreview(linkDrag.fromId, ptL.lx, ptL.ly, tidL);
        return;
      }
      if (connectMode) {
        if (pointerInCanvas(e)) {
          var ptC = graphPointFromEvent(e);
          var tidC = nodeIdAtPoint(e.clientX, e.clientY);
          if (tidC === connectMode.fromId) tidC = "";
          connectMode.targetId = tidC;
          updateLinkPreview(connectMode.fromId, ptC.lx, ptC.ly, tidC);
        }
        return;
      }
      if (graphDrag) {
        if (!graphDrag.moved && Math.abs(e.clientX - graphDrag.sx) < 4 && Math.abs(e.clientY - graphDrag.sy) < 4) return;
        graphDrag.moved = true;
        var dxPct = ((e.clientX - graphDrag.sx) / gZoom / STAGE_W) * 100;
        var dyPct = ((e.clientY - graphDrag.sy) / gZoom / STAGE_H) * 100;
        graphDrag.ch.gx = Math.max(-40, Math.min(140, graphDrag.ogx + dxPct));
        graphDrag.ch.gy = Math.max(-40, Math.min(140, graphDrag.ogy + dyPct));
        renderGraph();
        return;
      }
      if (panDrag) {
        if (!panDrag.moved && Math.abs(e.clientX - panDrag.sx) < 4 && Math.abs(e.clientY - panDrag.sy) < 4) return;
        panDrag.moved = true;
        gPanX = panDrag.ox + (e.clientX - panDrag.sx);
        gPanY = panDrag.oy + (e.clientY - panDrag.sy);
        applyGraphTransform();
      }
    });

    document.addEventListener("pointerup", function (e) {
      if (linkDrag) {
        var ld = linkDrag;
        linkDrag = null;
        var lc = $("#loreGraphCanvas");
        if (lc) lc.classList.remove("linking");
        var ptU = graphPointFromEvent(e);
        var tidU = nodeIdAtPoint(e.clientX, e.clientY);
        if (tidU === ld.fromId) tidU = "";
        var movedU = Math.abs(e.clientX - ld.sx) > 5 || Math.abs(e.clientY - ld.sy) > 5;
        clearLinkPreview();
        if (tidU && charById(tidU)) {
          openRelDialog({ mode: "new", fromId: ld.fromId, toId: tidU });
        } else if (movedU && pointerInCanvas(e) && charById(ld.fromId)) {
          /* 拖到空白：在落点新建角色并立即连线 */
          var nc = createCharacterAt(ptU, { focus: false });
          if (nc) openRelDialog({ mode: "new", fromId: ld.fromId, toId: nc.id });
        }
        return;
      }
      if (graphDrag) {
        var moved = graphDrag.moved;
        graphDrag = null;
        $$(".lg-node.dragging", $("#loreGraphNodes")).forEach(function (x) { x.classList.remove("dragging"); });
        if (moved) persistSoon();
      }
      if (panDrag) {
        var pMoved = panDrag.moved;
        panDrag = null;
        if ($("#loreGraphCanvas")) $("#loreGraphCanvas").classList.remove("panning");
        if (!pMoved && selectedId) {
          selectedId = "";
          renderGraph();
          renderEditor();
        }
      }
    });

    $("#loreGraphCanvas").addEventListener("contextmenu", function (e) {
      if (linkDrag || connectMode) {
        e.preventDefault();
        cancelLinkInteraction();
        return;
      }
      e.preventDefault();
      var node = e.target.closest(".lg-node");
      var edgeEl = e.target.closest(".lg-edge-hit, .lg-edge, .lg-edge-label");
      if (node) {
        var cid = node.dataset.lid || "";
        if (!charById(cid)) return;
        openMenu([
          { label: "编辑角色", act: function () {
            selectedId = cid;
            renderGraph();
            renderEditor();
            var inp = $("#lfName");
            if (inp) { inp.focus(); inp.select(); }
          } },
          { label: "从此角色开始连线…", act: function () {
            selectedId = cid;
            renderGraph();
            renderEditor();
            startConnectMode(cid);
          } },
          { sep: true },
          { label: "删除角色", danger: true, act: function () { deleteCharacterById(cid); } }
        ], { x: e.clientX, y: e.clientY });
        return;
      }
      if (edgeEl) {
        var rid = edgeRelId(edgeEl);
        var rel = findRelation(rid);
        if (!rel) return;
        openMenu([
          { label: "编辑关系…", act: function () { openRelationEdit(rid); } },
          { label: "反转方向", act: function () { reverseRelation(rid); } },
          { sep: true },
          { label: "删除连线", danger: true, act: function () { deleteRelation(rid); } }
        ], { x: e.clientX, y: e.clientY });
        return;
      }
      var ptM = graphPointFromEvent(e);
      openMenu([
        { label: "＋ 新建角色（在此处）", act: function () { createCharacterAt(ptM); } },
        { sep: true },
        { label: "居中重置视角", act: centerGraph },
        { label: "环形排布", act: layoutRingGraph }
      ], { x: e.clientX, y: e.clientY });
    });

    $("#loreGraphCanvas").addEventListener("dblclick", function (e) {
      if (linkDrag || connectMode) return;
      var node = e.target.closest(".lg-node");
      if (node) {
        var cid2 = node.dataset.lid || "";
        if (!charById(cid2)) return;
        e.preventDefault();
        selectedId = cid2;
        renderGraph();
        renderEditor();
        var inp2 = $("#lfName");
        if (inp2) { inp2.focus(); inp2.select(); }
        return;
      }
      var edgeEl2 = e.target.closest(".lg-edge-hit, .lg-edge, .lg-edge-label");
      if (edgeEl2) {
        var rid2 = edgeRelId(edgeEl2);
        if (rid2) { e.preventDefault(); openRelationEdit(rid2); }
        return;
      }
      e.preventDefault();
      createCharacterAt(graphPointFromEvent(e));
    });

    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      if (linkDrag || connectMode) {
        cancelLinkInteraction();
        e.preventDefault();
        e.stopPropagation();
      }
    }, true);
  }

  if ($("#loreTimelineStrip")) {
    $("#loreTimelineStrip").addEventListener("click", function (e) {
      var node = e.target.closest(".lt-node");
      if (!node) return;
      selectedId = node.dataset.lid || "";
      renderList(false);
      renderEditor();
    });
  }

  function handleFilterClick(e) {
    var btn = e.target.closest("[data-lf]");
    if (!btn) return;
    activeFilter = btn.dataset.lf;
    renderList(true);
  }
  if ($("#loreFilterBar")) $("#loreFilterBar").addEventListener("click", handleFilterClick);
  if ($("#loreShelf")) $("#loreShelf").addEventListener("click", handleFilterClick);

  if ($("#loreSearch")) {
    $("#loreSearch").addEventListener("input", function () {
      searchQuery = this.value;
      renderList(false);
    });
  }

  if ($("#btnLoreAdd")) $("#btnLoreAdd").addEventListener("click", createItem);

  if ($("#btnLoreSync")) {
    $("#btnLoreSync").addEventListener("click", function (e) {
      e.stopPropagation();
      if (typeof openMenu !== "function") return;
      openMenu([
        { id: "exp-json", label: "导出当前作品同步包 (.json)", act: function () { doExport("json"); } },
        { id: "exp-md", label: "导出当前作品合集 (.md)", act: function () { doExport("md"); } },
        { sep: true },
        {
          id: "imp-new",
          label: "导入为新作品 (.json)…",
          act: function () {
            importMode = "new";
            if ($("#loreFileInput")) { $("#loreFileInput").value = ""; $("#loreFileInput").click(); }
          }
        },
        {
          id: "imp-merge",
          label: "导入并合并到当前作品 (.json)…",
          act: function () {
            importMode = "merge";
            if ($("#loreFileInput")) { $("#loreFileInput").value = ""; $("#loreFileInput").click(); }
          }
        },
        {
          id: "imp-replace",
          label: "导入并覆盖当前作品 (.json)…",
          danger: true,
          act: function () {
            askConfirm("覆盖当前作品？", "这会用同步包把当前作品的角色卡、词条和大纲整个换掉，其他作品不受影响", { danger: true, okLabel: "覆盖" }).then(function (ok) {
              if (!ok) return;
              importMode = "replace";
              if ($("#loreFileInput")) { $("#loreFileInput").value = ""; $("#loreFileInput").click(); }
            });
          }
        }
      ], { anchor: e.currentTarget });
    });
  }

  if ($("#loreFileInput")) {
    $("#loreFileInput").addEventListener("change", function () {
      if (this.files && this.files[0]) handleImportFile(this.files[0]);
    });
  }

  /* 三栏卡片流：iOS 桌面图标式拖拽。
     克隆体只用 translate / scale 独立属性 + 每帧指数平滑（lerp）跟手，
     不走 CSS transition（旧版 .lore-card 的 transform transition 会让克隆体拖尾/突跳）；
     松手后同一个循环把克隆体连续飞回虚线框，抵达后无缝交还给真实卡片。 */
  var cardDrag = null;
  var suppressCardClick = false;
  var dragLoopId = 0;
  var dragState = null;   /* { drag, cx, cy, dropping } 当前克隆体实际位移 */

  function dragLoop() {
    dragLoopId = 0;
    var st = dragState;
    if (!st) return;
    var d = st.drag;
    var ghost = d.ghost;
    if (!ghost) return;

    var tx, ty, k;
    if (st.dropping) {
      var pr = d.el.getBoundingClientRect();
      tx = pr.left - d.startRect.left;
      ty = pr.top - d.startRect.top;
      k = 0.2;
    } else {
      tx = d.px - d.sx;
      ty = d.py - d.sy;
      k = 0.42;
    }
    st.cx += (tx - st.cx) * k;
    st.cy += (ty - st.cy) * k;
    ghost.style.translate = st.cx.toFixed(2) + "px " + st.cy.toFixed(2) + "px";

    if (st.dropping) {
      if (Math.abs(tx - st.cx) < 0.6 && Math.abs(ty - st.cy) < 0.6) {
        /* 到位：先让真实卡片显形，再移除克隆体，肉眼无缝 */
        d.el.classList.remove("drag-placeholder");
        if (ghost.parentNode) ghost.parentNode.removeChild(ghost);
        dragState = null;
        document.body.classList.remove("lore-dragging");
        return;
      }
    } else {
      trySwap(d);
    }
    dragLoopId = requestAnimationFrame(dragLoop);
  }

/* ===== src/lore/05-sync.js ===== */

  function trySwap(d) {
    var now = Date.now();
    if (now < d.swapLockUntil) return;
    var listEl = $("#loreList");
    var listRect = listEl.getBoundingClientRect();
    var cards = $$(".lore-card", listEl);
    var over = null;
    for (var i = 0; i < cards.length; i++) {
      if (cards[i] === d.el) continue;
      /* 只用不含 transform 的布局坐标判定，FLIP 动画中不会反跳 */
      var bl = listRect.left + cards[i].offsetLeft - listEl.scrollLeft;
      var bt = listRect.top + cards[i].offsetTop - listEl.scrollTop;
      var bw = cards[i].offsetWidth;
      var bh = cards[i].offsetHeight;
      var padX = bw * 0.18;
      var padY = bh * 0.18;
      if (d.px >= bl + padX && d.px <= bl + bw - padX && d.py >= bt + padY && d.py <= bt + bh - padY) {
        over = cards[i];
        break;
      }
    }
    if (!over) return;

    var arr = currentList();
    var fromIdx = arr.findIndex(function (x) { return x.id === d.lid; });
    var toIdx = arr.findIndex(function (x) { return x.id === over.dataset.lid; });
    if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return;

    /* FIRST：用真实视觉位置，兼容上一次 FLIP 动画尚未结束 */
    var before = cards.map(function (c) {
      var r = c.getBoundingClientRect();
      return { el: c, x: r.left, y: r.top };
    });
    var moved = arr.splice(fromIdx, 1)[0];
    arr.splice(toIdx, 0, moved);
    if (fromIdx < toIdx) listEl.insertBefore(d.el, over.nextSibling);
    else listEl.insertBefore(d.el, over);

    /* INVERT：先清掉旧过渡再测量，避免把进行中的位移重复计入 */
    before.forEach(function (it) {
      it.el.style.transition = "none";
      it.el.style.transform = "";
    });
    void listEl.offsetHeight;
    var play = [];
    before.forEach(function (it) {
      var nr = it.el.getBoundingClientRect();
      var ddx = it.x - nr.left;
      var ddy = it.y - nr.top;
      if (Math.abs(ddx) < 0.5 && Math.abs(ddy) < 0.5) return;
      it.el.style.transform = "translate3d(" + ddx.toFixed(1) + "px," + ddy.toFixed(1) + "px,0)";
      play.push(it.el);
    });
    void listEl.offsetHeight;
    /* PLAY */
    play.forEach(function (el) {
      el.style.transition = "transform 320ms cubic-bezier(.22, 1, .36, 1)";
      el.style.transform = "";
    });
    d.swapLockUntil = now + 120;
  }

  if ($("#loreList")) {
    $("#loreList").addEventListener("pointerdown", function (e) {
      if (e.button !== 0 || e.target.closest("[data-lop]")) return;
      if (activeFilter !== "all" || searchQuery.trim()) return;
      if (dragState) return;
      var card = e.target.closest(".lore-card");
      if (!card) return;
      cardDrag = {
        el: card,
        lid: card.dataset.lid,
        sx: e.clientX,
        sy: e.clientY,
        px: e.clientX,
        py: e.clientY,
        startRect: null,
        ghost: null,
        swapLockUntil: 0,
        active: false
      };
    });

    document.addEventListener("pointermove", function (e) {
      if (!cardDrag) return;
      cardDrag.px = e.clientX;
      cardDrag.py = e.clientY;
      if (cardDrag.active) return;
      if (Math.abs(e.clientX - cardDrag.sx) < 5 && Math.abs(e.clientY - cardDrag.sy) < 5) return;

      /* 激活：以「按下点」为锚点创建克隆体，起始位移为 0，
         随后由 lerp 平滑追上指针，不会在第一帧突跳 */
      cardDrag.active = true;
      var el = cardDrag.el;
      /* 克隆体必须与原卡片「眼下看到的位置」严格重合（含悬停上浮），否则起手会跳 */
      var sr = el.getBoundingClientRect();
      cardDrag.startRect = sr;
      var ghost = el.cloneNode(true);
      ghost.className = el.className.replace(/\bon\b/, "") + " lore-drag-ghost";
      ghost.style.left = sr.left + "px";
      ghost.style.top = sr.top + "px";
      ghost.style.width = sr.width + "px";
      ghost.style.height = sr.height + "px";
      ghost.style.translate = "0px 0px";
      document.body.appendChild(ghost);
      cardDrag.ghost = ghost;
      el.classList.add("drag-placeholder");
      document.body.classList.add("lore-dragging");
      /* 下一帧再放大：scale 走 CSS transition，形成「被拎起」的弹性手感 */
      requestAnimationFrame(function () { ghost.classList.add("lifted"); });

      dragState = { drag: cardDrag, cx: 0, cy: 0, dropping: false };
      if (!dragLoopId) dragLoopId = requestAnimationFrame(dragLoop);
    });

    function endDrag() {
      if (!cardDrag) return;
      var drag = cardDrag;
      cardDrag = null;
      if (!drag.active) return;

      suppressCardClick = true;
      setTimeout(function () { suppressCardClick = false; }, 60);

      if (dragState && dragState.drag === drag) {
        dragState.dropping = true;
        if (drag.ghost) drag.ghost.classList.remove("lifted");   /* scale 平滑回到 1 */
        if (!dragLoopId) dragLoopId = requestAnimationFrame(dragLoop);
      } else {
        drag.el.classList.remove("drag-placeholder");
      }
      if (activeTab === "outlines") renderTimelineStrip(filteredItems());
      persistSoon();
    }
    document.addEventListener("pointerup", endDrag);
    document.addEventListener("pointercancel", endDrag);

    $("#loreList").addEventListener("click", function (e) {
      if (suppressCardClick) return;
      var op = e.target.closest("[data-lop]");
      if (op) {
        e.stopPropagation();
        var lid = op.dataset.lid;
        var lop = op.dataset.lop;
        if (lop === "pin") {
          var ent = data.entries.find(function (x) { return x.id === lid; });
          if (ent) { ent.pinned = !ent.pinned; renderList(false); persistSoon(); }
          return;
        }
        if (lop === "copy") {
          var ent2 = data.entries.find(function (x) { return x.id === lid; });
          if (ent2) {
            var txt = "【" + (ent2.title || "") + "】" + (ent2.content ? ("\n" + ent2.content) : "");
            if (navigator.clipboard && navigator.clipboard.writeText) {
              navigator.clipboard.writeText(txt).catch(wsCatch("lore.copy"));
            }
            flashStatus("已复制「" + (ent2.title || "词条") + "」到剪贴板", "ok");
          }
          return;
        }
        var list = data.outlines;
        var idx = list.findIndex(function (x) { return x.id === lid; });
        if (idx < 0) return;
        if (lop === "toggle") {
          list[idx].resolved = !list[idx].resolved;
          list[idx].updated = nowStr();
        } else if (lop === "up" && idx > 0) {
          var tmp1 = list[idx - 1]; list[idx - 1] = list[idx]; list[idx] = tmp1;
        } else if (lop === "down" && idx < list.length - 1) {
          var tmp2 = list[idx + 1]; list[idx + 1] = list[idx]; list[idx] = tmp2;
        }
        renderList(false);
        if (selectedId === lid) renderEditor();
        persistSoon();
        return;
      }
      var card = e.target.closest(".lore-card");
      if (!card) return;
      selectedId = card.dataset.lid || "";
      $$(".lore-card", $("#loreList")).forEach(function (x) { x.classList.toggle("on", x === card); });
      renderEditor();
    });
  }


  /* ================================================================
     多作品（一本设定集 = 一个作品）：v2 文档 { v, active, works: [...] }
     全局 data 始终指向当前作品对象（works 里的同一引用），其余逻辑不变。
     ================================================================ */
  function normalizeLoreDoc(raw) {
    if (!raw || typeof raw !== "object") return null;
    var doc = null;
    if (Array.isArray(raw.works)) {
      var list = [];
      raw.works.forEach(function (w) {
        if (!w || typeof w !== "object") return;
        w = ensureArrays(w);
        if (!w.id) w.id = uid("w");
        w.name = String(w.name || "未命名作品").slice(0, 60) || "未命名作品";
        list.push(w);
      });
      if (!list.length) return null;
      var active = String(raw.active || "");
      var found = list.some(function (w) { return w.id === active; });
      doc = { v: 2, active: found ? active : list[0].id, updated: raw.updated || "", works: list };
    } else if (Array.isArray(raw.characters)) {
      /* v1 旧本地缓存 / 旧文件：自动迁移成第一本作品 */
      var legacy = ensureArrays(raw);
      legacy.id = legacy.id || "w_default";
      legacy.name = legacy.name || "我的第一部作品";
      doc = { v: 2, active: legacy.id, updated: raw.updated || "", works: [legacy] };
    }
    return doc;
  }

  function adoptLoreDoc(raw) {
    var doc = normalizeLoreDoc(raw);
    if (!doc) return false;
    works = doc.works;
    activeWorkId = doc.active;
    data = works[0];
    works.forEach(function (w) { if (w.id === activeWorkId) data = w; });
    return true;
  }

  function renderWorkButton() {
    var el = $("#loreWorkName");
    if (el) el.textContent = (data && data.name) || "未命名作品";
    var btn = $("#loreWorkSwitch");
    if (btn) btn.title = "当前设定作品：" + ((data && data.name) || "未命名作品") + "（点击切换 / 管理）";
  }

  function afterWorkChange(animate) {
    selectedId = "";
    activeFilter = "all";
    renderWorkButton();
    renderList(animate !== false);
    renderEditor();
  }

  function switchWork(id) {
    if (!id || id === activeWorkId) return;
    var w = null;
    works.forEach(function (x) { if (x.id === id) w = x; });
    if (!w) return;
    activeWorkId = w.id;
    data = w;
    saveLocal();
    afterWorkChange(true);
    setStatus("已切换到「" + (w.name || "未命名作品") + "」");
    persistSoon();
    flashStatus("已切换到作品「" + (w.name || "未命名作品") + "」", "ok");
  }

  function newWorkAction() {
    askText("新建设定作品", "", true).then(function (v) {
      if (v === null) return;
      var name = String(v || "").trim().slice(0, 60) || ("新作品 " + (works.length + 1));
      var w = { id: uid("w"), name: name, updated: nowStr(), characters: [], entries: [], outlines: [], relations: [], ideas: [] };
      works.push(w);
      activeWorkId = w.id;
      data = w;
      saveLocal();
      afterWorkChange(true);
      persistSoon();
      flashStatus("已新建作品「" + name + "」", "ok");
    });
  }

  function renameWorkAction() {
    askText("重命名当前作品", (data && data.name) || "", false).then(function (v) {
      if (v === null) return;
      var name = String(v).trim().slice(0, 60);
      if (!name) return;
      data.name = name;
      data.updated = nowStr();
      renderWorkButton();
      saveLocal();
      persistSoon();
      flashStatus("已重命名为「" + name + "」", "ok");
    });
  }

  function cloneWork(src) {
    var copy = JSON.parse(JSON.stringify(src));
    copy.id = uid("w");
    copy.name = String((src && src.name) || "未命名作品") + " · 副本";
    copy.updated = nowStr();
    var idMap = {};
    ["characters", "entries", "outlines"].forEach(function (k) {
      (copy[k] || []).forEach(function (it) {
        if (!it || typeof it !== "object") return;
        var old = it.id || "";
        it.id = uid(k.charAt(0));
        if (old) idMap[old] = it.id;
      });
    });
    (copy.relations || []).forEach(function (r) {
      if (!r || typeof r !== "object") return;
      if (idMap[r.from]) r.from = idMap[r.from];
      if (idMap[r.to]) r.to = idMap[r.to];
    });
    return ensureArrays(copy);
  }

  function duplicateWorkAction() {
    var copy = cloneWork(data);
    works.push(copy);
    activeWorkId = copy.id;
    data = copy;
    saveLocal();
    afterWorkChange(true);
    persistSoon();
    flashStatus("已复制为「" + copy.name + "」", "ok");
  }

  function deleteWorkAction() {
    if (works.length <= 1) {
      flashStatus("至少得留一本设定作品哦", "warn");
      return;
    }
    var cur = data;
    askConfirm("删除作品「" + (cur.name || "未命名作品") + "」？",
      "这本作品的全部角色卡、世界观设定、大纲和关系都会删掉，以后找不回了",
      { danger: true, okLabel: "删除作品" }).then(function (ok) {
      if (!ok) return;
      var idx = works.indexOf(cur);
      if (idx < 0) return;
      works.splice(idx, 1);
      var next = works[Math.min(idx, works.length - 1)];
      activeWorkId = next.id;
      data = next;
      saveLocal();
      afterWorkChange(true);
      persistSoon();
      flashStatus("已删除作品", "ok");
    });
  }

  function openWorkMenu(anchor) {
    if (typeof openMenu !== "function") return;
    var items = works.map(function (w) {
      var cur = w.id === activeWorkId;
      return {
        label: (cur ? "✓ " : "") + (w.name || "未命名作品"),
        hint: (w.characters || []).length + " 角色 · " + (w.entries || []).length + " 词条",
        act: function () { switchWork(w.id); }
      };
    });
    items.push({ sep: true });
    items.push({ label: "＋ 新建作品…", act: newWorkAction });
    items.push({ label: "重命名当前作品…", act: renameWorkAction });
    items.push({ label: "复制当前作品", act: duplicateWorkAction });
    items.push({ sep: true });
    items.push({ label: "删除当前作品…", danger: true, act: deleteWorkAction });
    openMenu(items, { anchor: anchor });
  }


  /* ================================================================
     设定回收站 + 里程碑快照
     ================================================================ */
  function trashKindLabel(kind) {
    return kind === "character" ? "角色" : kind === "entry" ? "词条" : kind === "outline" ? "大纲" : kind === "relation" ? "关系" : "条目";
  }
  function trashItemTitle(rec) {
    var it = (rec && rec.item) || {};
    if (rec && rec.kind === "relation") {
      var from = null, to = null;
      (data.characters || []).forEach(function (c) { if (c.id === it.from) from = c; if (c.id === it.to) to = c; });
      return (from && from.name ? from.name : "角色") + " → " + (to && to.name ? to.name : "角色") + (it.label ? " · " + it.label : "");
    }
    return it.name || it.title || it.label || "未命名";
  }
  function pushTrashRecord(kind, item, relations) {
    if (!Array.isArray(data.trash)) data.trash = [];
    var rec = { id: uid("t"), kind: kind, deletedAt: nowStr(), item: JSON.parse(JSON.stringify(item || {})) };
    if (relations && relations.length) rec.relations = JSON.parse(JSON.stringify(relations));
    data.trash.unshift(rec);
    if (data.trash.length > 300) data.trash.length = 300;
    data.updated = nowStr();
    return rec;
  }
  function restoreTrashRecord(rec) {
    var key = rec.kind === "character" ? "characters" : rec.kind === "entry" ? "entries" : rec.kind === "outline" ? "outlines" : "relations";
    if (!Array.isArray(data[key])) data[key] = [];
    var it = rec.item || {};
    if (!it.id || !data[key].some(function (x) { return x.id === it.id; })) data[key].push(it);
    (rec.relations || []).forEach(function (r) {
      if (!Array.isArray(data.relations)) data.relations = [];
      if (!data.relations.some(function (x) { return x.id === r.id; })) data.relations.push(r);
    });
    data.trash = (data.trash || []).filter(function (x) { return x.id !== rec.id; });
    data.updated = nowStr();
  }
  function renderLoreTrash() {
    var box = $("#loreTrashList");
    if (!box) return;
    var list = data.trash || [];
    if (!list.length) { box.innerHTML = '<div class="lore-bin-empty">回收站是空的</div>'; return; }
    box.innerHTML = list.map(function (rec) {
      return '<div class="lore-bin-item" data-tid="' + esc(rec.id || "") + '">' +
        '<div class="lore-bin-main"><b>' + esc(trashItemTitle(rec)) + '</b>' +
        '<span>' + esc(trashKindLabel(rec.kind)) + (rec.deletedAt ? " · " + esc(rec.deletedAt) : "") + '</span></div>' +
        '<div class="lore-bin-acts">' +
        '<button type="button" class="btn ghost" data-bin-act="restore">恢复</button>' +
        '<button type="button" class="btn ghost danger" data-bin-act="purge">彻底删除</button>' +
        '</div></div>';
    }).join("");
  }
  function openLoreTrashModal() {
    renderLoreTrash();
    var m = $("#loreTrashModal");
    if (m) m.hidden = false;
  }
  function snapshotCounts(sn) {
    var d = (sn && sn.data) || {};
    return "角色 " + ((d.characters || []).length) + " · 词条 " + ((d.entries || []).length) + " · 大纲 " + ((d.outlines || []).length);
  }
  function renderLoreSnaps() {
    var box = $("#loreSnapList");
    if (!box) return;
    var list = data.snapshots || [];
    if (!list.length) { box.innerHTML = '<div class="lore-bin-empty">还没有快照</div>'; return; }
    box.innerHTML = list.map(function (sn) {
      return '<div class="lore-bin-item" data-sid="' + esc(sn.id || "") + '">' +
        '<div class="lore-bin-main"><b>' + esc(sn.name || "未命名快照") + '</b>' +
        '<span>' + esc(sn.time || "") + " · " + esc(snapshotCounts(sn)) + '</span></div>' +
        '<div class="lore-bin-acts">' +
        '<button type="button" class="btn ghost" data-snap-act="restore">恢复</button>' +
        '<button type="button" class="btn ghost danger" data-snap-act="del">删除</button>' +
        '</div></div>';
    }).join("");
  }
  function createLoreSnapshot() {
    var inp = $("#loreSnapName");
    var raw = inp ? String(inp.value || "").trim() : "";
    if (!Array.isArray(data.snapshots)) data.snapshots = [];
    var name = raw.slice(0, 40) || ("里程碑 " + (data.snapshots.length + 1));
    var sn = {
      id: uid("sn"), name: name, time: nowStr(),
      data: JSON.parse(JSON.stringify({
        characters: data.characters || [], entries: data.entries || [],
        outlines: data.outlines || [], relations: data.relations || []
      }))
    };
    data.snapshots.unshift(sn);
    if (data.snapshots.length > 30) data.snapshots.length = 30;
    if (inp) inp.value = "";
    data.updated = nowStr();
    persistSoon();
    renderLoreSnaps();
    flashStatus("已保存快照「" + name + "」", "ok");
  }
  function restoreLoreSnapshot(sn) {
    askConfirm("恢复快照「" + (sn.name || "") + "」？", "现在的角色、词条、大纲和关系会回到这份快照的样子", { danger: true, okLabel: "恢复" }).then(function (ok) {
      if (!ok) return;
      var d = sn.data || {};
      data.characters = JSON.parse(JSON.stringify(d.characters || []));
      data.entries = JSON.parse(JSON.stringify(d.entries || []));
      data.outlines = JSON.parse(JSON.stringify(d.outlines || []));
      data.relations = JSON.parse(JSON.stringify(d.relations || []));
      selectedId = "";
      activeFilter = "all";
      data.updated = nowStr();
      renderList(true);
      renderEditor();
      persistSoon();
      renderLoreSnaps();
      flashStatus("已恢复到快照「" + (sn.name || "") + "」", "ok");
    });
  }
  function deleteLoreSnapshot(sn) {
    data.snapshots = (data.snapshots || []).filter(function (x) { return x.id !== sn.id; });
    data.updated = nowStr();
    persistSoon();
    renderLoreSnaps();
  }

  function loadLore() {
    try {
      var raw = localStorage.getItem(LORE_LS_KEY) || localStorage.getItem(LORE_LS_OLD);
      if (raw) {
        if (adoptLoreDoc(JSON.parse(raw))) renderWorkButton();
      }
    } catch (e) { wsLog("lore.ls", e); }

    if (window.WSAPI && window.WSAPI.available && window.WSAPI.lore) {
      window.WSAPI.lore().then(function (r) {
        if (r && r.ok && r.lore) {
          if (adoptLoreDoc(r.lore)) {
            saveLocal();
            selectedId = "";
            renderWorkButton();
            renderList(false);
            renderEditor();
            setStatus(data.updated ? ("已同步 · " + data.updated.slice(5, 16)) : "本地就绪");
          }
        }
      }).catch(wsCatch("lore"));
    } else {
      renderWorkButton();
      renderList(false);
      renderEditor();
    }
  }

  function linkedOutlines(dir, file) {
    var out = [];
    (works || []).forEach(function (w) {
      (w.outlines || []).forEach(function (o) {
        if (o.projectDir === dir && o.chapterFile === file) {
          var copy = {};
          for (var k in o) copy[k] = o[k];
          copy.workId = w.id; copy.workName = w.name || "";
          out.push(copy);
        }
      });
    });
    return out;
  }
  function openWork(workId, tab, itemId) {
    if (workId && workId !== activeWorkId) switchWork(workId);
    if (tab) {
      activeTab = tab;
      activeFilter = "all";
      $$(".lore-tab", $("#loreTabs")).forEach(function (x) { x.classList.toggle("on", x.dataset.ltab === tab); });
    }
    selectedId = itemId || "";
    renderList(true);
    renderEditor();
  }
  function matchCharacterAt(text, offset) {
    var hit = null;
    (data.characters || []).forEach(function (c) {
      var nm = String(c.name || "").trim();
      if (nm.length < 2) return;
      var idx = text.indexOf(nm);
      while (idx >= 0) {
        if (offset >= idx && offset <= idx + nm.length && (!hit || nm.length > hit.name.length)) {
          hit = { id: c.id, workId: activeWorkId, name: nm, role: c.role || "", faction: c.faction || "", traits: c.traits || "", notes: String(c.notes || "").slice(0, 80) };
        }
        idx = text.indexOf(nm, idx + 1);
      }
    });
    return hit;
  }
  window.WSLore = {
    load: loadLore,
    refresh: function () { renderList(true); renderEditor(); },
    closeRelDialog: closeRelDialog,
    linkedOutlines: linkedOutlines,
    openWork: openWork,
    matchCharacterAt: matchCharacterAt,
    /* 灵感卡片：挂在当前设定作品的 ideas 数组里（随作品切换 / 备份 / 同步包走） */
    ideas: {
      list: function () {
        return (data.ideas || []).map(function (it) {
          return { id: it.id, text: it.text || "", pinned: !!it.pinned, created: it.created || "" };
        });
      },
      add: function (text) {
        var t = String(text || "").trim();
        if (!t) return null;
        var it = {
          id: "id_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
          text: t.slice(0, 2000), pinned: false, created: nowStr()
        };
        if (!Array.isArray(data.ideas)) data.ideas = [];
        data.ideas.unshift(it);
        data.updated = nowStr();
        persistSoon();
        return it;
      },
      togglePin: function (id) {
        (data.ideas || []).forEach(function (it) { if (it.id === id) it.pinned = !it.pinned; });
        data.updated = nowStr();
        persistSoon();
      },
      remove: function (id) {
        data.ideas = (data.ideas || []).filter(function (it) { return it.id !== id; });
        data.updated = nowStr();
        persistSoon();
      },
      workName: function () { return (data && data.name) || ""; }
    }
  };
  window.addEventListener("resize", function () {
    if (activeTab === "characters" && charView === "graph") renderGraph();
  });

  if ($("#loreWorkSwitch")) {
    $("#loreWorkSwitch").addEventListener("click", function (e) {
      e.stopPropagation();
      openWorkMenu(this);
    });
  }
  renderWorkButton();

  (function bindLoreBinAndSnaps() {
    var trashBtn = $("#btnLoreTrash");
    if (trashBtn) trashBtn.addEventListener("click", openLoreTrashModal);
    var trashClose = $("#loreTrashClose");
    if (trashClose) trashClose.addEventListener("click", function () { var m = $("#loreTrashModal"); if (m) m.hidden = true; });
    var trashModal = $("#loreTrashModal");
    if (trashModal) trashModal.addEventListener("click", function (e) { if (e.target === trashModal) trashModal.hidden = true; });
    var trashClear = $("#loreTrashClear");
    if (trashClear) trashClear.addEventListener("click", function () {
      if (!(data.trash || []).length) return;
      askConfirm("清空回收站？", "回收站里的内容都会被彻底删掉，以后找不回了", { danger: true, okLabel: "清空" }).then(function (ok) {
        if (!ok) return;
        data.trash = [];
        persistSoon();
        renderLoreTrash();
        flashStatus("已清空回收站", "ok");
      });
    });
    var trashList = $("#loreTrashList");
    if (trashList) trashList.addEventListener("click", function (e) {
      var btn = e.target.closest ? e.target.closest("[data-bin-act]") : null;
      if (!btn) return;
      var row = btn.closest ? btn.closest(".lore-bin-item") : null;
      if (!row) return;
      var rec = null;
      (data.trash || []).forEach(function (x) { if (x.id === row.dataset.tid) rec = x; });
      if (!rec) return;
      if (btn.dataset.binAct === "purge") {
        data.trash = (data.trash || []).filter(function (x) { return x.id !== rec.id; });
        persistSoon();
        renderLoreTrash();
        return;
      }
      restoreTrashRecord(rec);
      renderLoreTrash();
      renderList(false);
      renderEditor();
      persistSoon();
      flashStatus("已恢复" + trashKindLabel(rec.kind), "ok");
    });
    var snapBtn = $("#btnLoreSnap");
    if (snapBtn) snapBtn.addEventListener("click", function () {
      renderLoreSnaps();
      var m = $("#loreSnapModal");
      if (m) m.hidden = false;
    });
    var snapClose = $("#loreSnapClose");
    if (snapClose) snapClose.addEventListener("click", function () { var m = $("#loreSnapModal"); if (m) m.hidden = true; });
    var snapModal = $("#loreSnapModal");
    if (snapModal) snapModal.addEventListener("click", function (e) { if (e.target === snapModal) snapModal.hidden = true; });
    var snapSave = $("#loreSnapSave");
    if (snapSave) snapSave.addEventListener("click", createLoreSnapshot);
    var snapName = $("#loreSnapName");
    if (snapName) snapName.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); createLoreSnapshot(); } });
    var snapList = $("#loreSnapList");
    if (snapList) snapList.addEventListener("click", function (e) {
      var btn = e.target.closest ? e.target.closest("[data-snap-act]") : null;
      if (!btn) return;
      var row = btn.closest ? btn.closest(".lore-bin-item") : null;
      if (!row) return;
      var sn = null;
      (data.snapshots || []).forEach(function (x) { if (x.id === row.dataset.sid) sn = x; });
      if (!sn) return;
      if (btn.dataset.snapAct === "del") {
        askConfirm("删除快照「" + (sn.name || "") + "」？", "删掉就找不回来了", { danger: true, okLabel: "删除" }).then(function (ok) {
          if (!ok) return;
          deleteLoreSnapshot(sn);
          flashStatus("已删除快照", "ok");
        });
        return;
      }
      restoreLoreSnapshot(sn);
    });
  })();

  renderList(false);
})();
