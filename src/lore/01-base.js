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
  var timelineOpen = false;       /* 设定第四视图：剧情时间线 */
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

  /* 时间线数据：chronicle 直接挂在作品上（后端 _lore_work 白名单保留），不占大纲或灵感条目。 */
  const hasPoint = o => o && o.kind === "story-mark";
  const calendarDefaults = () => ({name:"甲龙历", origin:{y:1,m:1,d:1}, months:null});
  const makeChronicle = () => ({calendar:calendarDefaults(),points:[]});
  function chron(w=data) { return w.chronicle || (w.chronicle=makeChronicle()); }
  function readImportedChronicle(text) {
    const raw = JSON.parse(text);
    const w = raw.work || (Array.isArray(raw.works) && (raw.works.find(x=>x.id===raw.active)||raw.works[0])) || raw.lore || raw;
    return ensureArrays(w).chronicle;
  }
  function mergeChronicle(incoming, dest) {
    if (!incoming) return;
    if (!dest.chronicle || (!dest.chronicle.points.length && !dest.chronicle.customized)) {
      dest.chronicle = incoming;
      return;
    }
    const dst = chron(dest);
    if (incoming.points.some(o=>!validDate(o.at,dst.calendar)))
      throw new Error("两部作品的月长不兼容，请将同步包导入为新作品");
    const byId=new Map(dst.points.map(p=>[p.id,p]));
    incoming.points.forEach(p=>byId.set(p.id,p));
    dst.points=Array.from(byId.values());
  }
  const GREGORIAN = [31,28,31,30,31,30,31,31,30,31,30,31];
  const numMonths = cal => (cal.months || GREGORIAN).length;
  const isLeap = y => y%4===0 && (y%100!==0 || y%400===0);
  const monthLen = (y,m,c) => c.months ? c.months[m-1] : m===2 && isLeap(y) ? 29 : GREGORIAN[m-1];
  const yearDays = c => c.months ? c.months.reduce((a,b)=>a+b,0) : 365.2425;
  function validDate(a,c) {
    return a && Number.isInteger(a.y) && Math.abs(a.y)<=999999 && Number.isInteger(a.m) && a.m>0 &&
      a.m<=numMonths(c) && Number.isInteger(a.d) && a.d>0 && a.d<=monthLen(a.y,a.m,c);
  }
  // All calculations use integer days. Year zero and negative years are well defined.
  function jan(y,c) {
    const n=y-1;
    return c.months ? n*yearDays(c) : 365*n+Math.floor(n/4)-Math.floor(n/100)+Math.floor(n/400);
  }
  function serial(a,c) {
    let n=jan(a.y,c)+a.d-1;
    for (let m=1;m<a.m;m++) n+=monthLen(a.y,m,c);
    return n;
  }
  function civil(n,c) {
    let y=Math.floor(n/yearDays(c))+1;
    if (jan(y,c)>n) y--;
    else if (jan(y+1,c)<=n) y++;
    let left=n-jan(y,c), m=1;
    while (m<numMonths(c) && left>=monthLen(y,m,c)) left-=monthLen(y,m++,c);
    return {y,m,d:left+1};
  }
  function atDate(t,c) {
    return {...civil(serial(c.origin,c)+Math.floor(t/1440),c), minute:((t%1440)+1440)%1440};
  }
  function minutesOf(a,c) { return (serial(a,c)-serial(c.origin,c))*1440+(a.minute||0); }
  function labelDate(a,prec,c) {
    let s = c.name+" "+a.y+"年";
    if (prec==="year") return s;
    s+=a.m+"月";
    if (prec==="month") return s;
    s+=a.d+"日";
    if (prec==="day") return s;
    return s+" "+String(Math.floor(a.minute/60)).padStart(2,"0")+":"+String(a.minute%60).padStart(2,"0");
  }
  function normalizeAt(a,prec) {
    return {y:a.y, m:prec==="year"?1:a.m, d:["year","month"].includes(prec)?1:a.d, minute:prec==="minute"?a.minute:0};
  }
  function dateText(o,i) {
    const c=chron().calendar;
    return hasPoint(o) ? labelDate(o.at,o.precision,c) : labelDate(atDate(Number.isFinite(o.storyTime)?o.storyTime:i*1440+720,c),"minute",c);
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

  function currentList() {
    return timelineOpen ? data.outlines.concat(chron().points) : data[activeTab] || [];
  }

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
    if (timelineOpen) {
      chips.push({k:"all", label:"全部"}, {k:"onlyPoints",label:"独立时间点"}, {k:"onlyOutlines", label:"大纲节点"}, {k:"unresolved", label:"未回收伏笔"});
    } else if (activeTab === "characters") {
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
    if (timelineOpen) {
      box.insertAdjacentHTML("beforeend", '<button class="lore-chip st-settings" id="stSettings">纪年设置</button><button class="lore-chip" id="stNewOutline" title="同时新建大纲条目">＋ 大纲节点</button>');
      $("#stSettings").addEventListener("click", timeline.openCalendar);
      $("#stNewOutline").addEventListener("click", function () { createItem({ outline: true }); });
    }
  }

  function matchesSearch(item) {
    var kw = searchQuery.trim().toLowerCase();
    if (!kw) return true;
    var hay = Object.keys(item).map(function (k) {
      if (k === "avatar" || k === "storyTime" || k === "bubbleX" || k === "bubbleY") return "";
      var v = item[k];
      return Array.isArray(v) ? v.join(" ") : String(v || "");
    }).join(" ").toLowerCase();
    return (window.wsNameMatch ? window.wsNameMatch(hay, kw) : hay.indexOf(kw) >= 0);
  }

  function filteredItems() {
    var list = currentList().filter(function (it, i) {
      if (!matchesSearch(it) && !(timelineOpen && dateText(it, i).toLowerCase().includes(searchQuery.trim().toLowerCase()))) return false;
      if (timelineOpen && activeFilter === "onlyPoints") return hasPoint(it);
      if (timelineOpen && activeFilter === "onlyOutlines") return !hasPoint(it);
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
    if (listEl) listEl.hidden = showGraph || timelineOpen;
    if (timeline) timeline.show(timelineOpen);
    if (tlStrip) tlStrip.hidden = activeTab !== "outlines" || timelineOpen;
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
    if (timelineOpen) {
      timeline.render(items);
      return;
    }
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
