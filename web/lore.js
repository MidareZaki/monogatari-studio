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
  var timelineOpen = false;       /* 设定第四视图：剧情时间线 */
  var mapOpen = false;            /* 设定第五视图：世界地图 */
  var charView = "graph";         /* 默认星图为主，卡片为次 */
  var activeFilter = "all";
  var activeRelType = "all";      /* 星图连线类型筛选：all | bond | mentor | rival | secret */
  var searchQuery = "";
  var selectedId = "";
  var hoverNodeId = "";
  var saveTimer = 0;
  var importMode = "merge";
  var focusTarget = null;
  var entryTabs = [];             /* 多词条对照标签：[{ id, pinned }] */

  function ensureEntryConfig() {
    if (!data.entryConfig || typeof data.entryConfig !== "object") {
      data.entryConfig = { customCats: [], customFields: {}, hiddenFields: {} };
    }
    if (!Array.isArray(data.entryConfig.customCats)) data.entryConfig.customCats = [];
    if (!data.entryConfig.customFields || typeof data.entryConfig.customFields !== "object") data.entryConfig.customFields = {};
    if (!data.entryConfig.hiddenFields || typeof data.entryConfig.hiddenFields !== "object") data.entryConfig.hiddenFields = {};
    return data.entryConfig;
  }

  function allEntryCats() {
    var cfg = ensureEntryConfig();
    var out = ENTRY_CATS.slice();
    cfg.customCats.forEach(function (cc) {
      if (cc && cc.name && out.indexOf(cc.name) < 0) out.push(cc.name);
    });
    return out;
  }

  function getEntrySchema(cat) {
    var cfg = ensureEntryConfig();
    var base = (typeof ENTRY_SCHEMAS !== "undefined" && ENTRY_SCHEMAS[cat]) || null;
    if (!base) {
      var cc = cfg.customCats.find(function (x) { return x && x.name === cat; });
      base = cc ? {
        icon: cc.icon || "🧬",
        color: cc.color || "#7aa2f7",
        kicker: "CUSTOM MODULE",
        sub: cc.sub || "自定义词条档案",
        custom: true,
        fields: Array.isArray(cc.fields) ? cc.fields.slice() : []
      } : ((typeof ENTRY_SCHEMAS !== "undefined" && ENTRY_SCHEMAS["名词解释"]) || { icon: "📖", color: "#5cb8b2", kicker: "GLOSSARY", sub: "词条档案", fields: [] });
    }
    var hiddenList = Array.isArray(cfg.hiddenFields[cat]) ? cfg.hiddenFields[cat] : [];
    var extraList = Array.isArray(cfg.customFields[cat]) ? cfg.customFields[cat] : [];
    var visibleBuiltins = (base.fields || []).filter(function (f) { return hiddenList.indexOf(f.key) < 0; });
    return {
      icon: base.icon,
      color: base.color,
      kicker: base.kicker,
      sub: base.sub,
      custom: !!base.custom,
      builtinFields: base.fields || [],
      hiddenFields: hiddenList,
      extraFields: extraList,
      fields: visibleBuiltins.concat(extraList)
    };
  }

  function renderEntryTabs() {
    var bar = $("#loreEntryTabs");
    if (!bar) return;
    var byId = {};
    (data.entries || []).forEach(function (e) { byId[e.id] = e; });
    entryTabs = entryTabs.filter(function (t) { return !!byId[t.id]; });
    var show = activeTab === "entries" && !timelineOpen && !mapOpen && entryTabs.length > 0;
    bar.hidden = !show;
    if (!show) { bar.innerHTML = ""; return; }

    bar.innerHTML = entryTabs.map(function (t) {
      var e = byId[t.id];
      var cat = e.category || ENTRY_CATS[0];
      var sch = getEntrySchema(cat);
      var active = t.id === selectedId;
      var cls = "let-tab" + (active ? " on" : "") + (t.pinned ? "" : " is-preview");
      var tip = t.pinned ? (cat + " · 已固定（中键或点 ✕ 关闭）") : (cat + " · 预览态（双击或编辑即可固定）");
      return '<div class="' + cls + '" data-etab="' + esc(t.id) + '" style="--tab-accent:' + esc(sch.color) + '" title="' + esc(tip) + '">' +
        '<span class="let-ico">' + sch.icon + '</span>' +
        '<span class="let-title">' + esc(e.title || "未命名设定") + '</span>' +
        '<button type="button" class="let-close" data-etab-close="' + esc(t.id) + '" title="关闭标签" aria-label="关闭标签">✕</button>' +
      '</div>';
    }).join("");
  }

  function openEntryTab(id, pin) {
    if (!id) return;
    var existing = entryTabs.find(function (t) { return t.id === id; });
    if (existing) {
      if (pin) existing.pinned = true;
    } else {
      var previewIdx = entryTabs.findIndex(function (t) { return !t.pinned; });
      if (!pin && previewIdx >= 0) {
        entryTabs[previewIdx] = { id: id, pinned: false };
      } else {
        entryTabs.push({ id: id, pinned: !!pin });
      }
    }
    renderEntryTabs();
  }

  function pinEntryTab(id) {
    if (!id) return;
    var t = entryTabs.find(function (x) { return x.id === id; });
    if (t) {
      if (!t.pinned) { t.pinned = true; renderEntryTabs(); }
    } else {
      openEntryTab(id, true);
    }
  }

  function closeEntryTab(id) {
    var idx = entryTabs.findIndex(function (t) { return t.id === id; });
    if (idx < 0) return;
    entryTabs.splice(idx, 1);
    if (selectedId === id) {
      var next = entryTabs[idx] || entryTabs[idx - 1] || null;
      selectedId = next ? next.id : "";
      renderList(false);
      renderEditor();
    } else {
      renderEntryTabs();
    }
  }

  /* 星图逻辑坐标系与视口平移缩放（节点与 SVG 共用 900x600 像素平面，永不错位） */
  var STAGE_W = 900;
  var STAGE_H = 600;
  var gPanX = 0;
  var gPanY = 0;
  var gZoom = 1;
  var graphSnapGuide = null;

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
    if (mapOpen) {
      if (shelf) shelf.hidden = true;
      box.innerHTML = "";
      return;
    }

    if (activeTab === "entries" && shelf) {
      renderEntryTabs();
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
      allEntryCats().forEach(function (cat) {
        var sch = getEntrySchema(cat);
        var isCustom = ENTRY_CATS.indexOf(cat) < 0;
        sHtml += '<button class="ls-item' + (activeFilter === cat ? " on" : "") + '" data-lf="' + esc(cat) + '"' + (isCustom ? ' data-custom-cat="1"' : '') + '><span>' + sch.icon + " " + esc(cat) + "</span><b>" + (catCounts[cat] || 0) + "</b></button>";
      });
      sHtml += '<button type="button" class="ls-add-cat" id="btnNewCustomCat">＋ 新建自定义分类</button>';
      shelf.innerHTML = sHtml;
      box.innerHTML = '<span class="lore-status">提示：右键词条或点「⋯」可打开专属菜单（模板 / 分类 / 复制 / 删除），拖拽可排序</span>';
      return;
    }

    if (activeTab === "outlines" && !timelineOpen && !mapOpen && shelf) {
      shelf.hidden = false;
      var unresolvedCnt = data.outlines.filter(function (o) { return !!(o.foreshadow && o.foreshadow.trim()) && !o.resolved; }).length;
      var resolvedCnt = data.outlines.filter(function (o) { return !!(o.foreshadow && o.foreshadow.trim()) && !!o.resolved; }).length;
      var sugarCnt = data.outlines.filter(function (o) { return (o.tone || "setup") === "sugar"; }).length;
      var knifeCnt = data.outlines.filter(function (o) { return (o.tone || "setup") === "knife"; }).length;
      var hypeCnt = data.outlines.filter(function (o) { return (o.tone || "setup") === "hype"; }).length;
      var draftChars = String(data.outlineText || "").replace(/\s+/g, "").length;
      if (["__draft", "all", "unresolved", "resolved", "tone:sugar", "tone:knife", "tone:hype"].indexOf(activeFilter) < 0) {
        activeFilter = "__draft";
      }
      shelf.innerHTML =
        '<div class="ls-group">总纲</div>' +
        '<button class="ls-item' + (activeFilter === "__draft" ? " on" : "") + '" data-lf="__draft"><span>大纲书写</span><b>' + draftChars + ' 字</b></button>' +
        '<div class="ls-group">节点与伏笔</div>' +
        '<button class="ls-item' + (activeFilter === "all" ? " on" : "") + '" data-lf="all"><span>全部时间点</span><b>' + data.outlines.length + '</b></button>' +
        '<button class="ls-item' + (activeFilter === "unresolved" ? " on" : "") + '" data-lf="unresolved"><span>未回收伏笔</span><b>' + unresolvedCnt + '</b></button>' +
        '<button class="ls-item' + (activeFilter === "resolved" ? " on" : "") + '" data-lf="resolved"><span>已回收伏笔</span><b>' + resolvedCnt + '</b></button>' +
        '<div class="ls-group">情绪基调</div>' +
        '<button class="ls-item' + (activeFilter === "tone:sugar" ? " on" : "") + '" data-lf="tone:sugar"><span>发糖</span><b>' + sugarCnt + '</b></button>' +
        '<button class="ls-item' + (activeFilter === "tone:knife" ? " on" : "") + '" data-lf="tone:knife"><span>刀子</span><b>' + knifeCnt + '</b></button>' +
        '<button class="ls-item' + (activeFilter === "tone:hype" ? " on" : "") + '" data-lf="tone:hype"><span>高燃</span><b>' + hypeCnt + '</b></button>';
      var totalFore = unresolvedCnt + resolvedCnt;
      var forePct = totalFore ? Math.round((resolvedCnt / totalFore) * 100) : 0;
      var foreDash = (50.26 * (1 - (totalFore ? resolvedCnt / totalFore : 0))).toFixed(1);
      box.innerHTML =
        '<span class="lore-status">提示：左侧「大纲书写」可直接编写总纲，下方依次管理全部时间点与未回收伏笔</span>' +
        '<span class="lt-fore-ring" title="伏笔回收进度：' + resolvedCnt + ' / ' + totalFore + '">' +
          '<svg viewBox="0 0 20 20" aria-hidden="true"><circle class="fr-bg" cx="10" cy="10" r="8"/><circle class="fr-fg" cx="10" cy="10" r="8" stroke-dasharray="50.26" stroke-dashoffset="' + foreDash + '"/></svg>' +
          '<b>伏笔回收 ' + resolvedCnt + '/' + totalFore + (totalFore ? (' (' + forePct + '%)') : '') + '</b>' +
        '</span>';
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
    if (activeTab === "characters" && charView === "graph") {
      var relChips = [
        { k: "all", label: "全部连线" },
        { k: "bond", label: "羁绊/CP" },
        { k: "mentor", label: "师徒/家族" },
        { k: "rival", label: "敌对/发刀" },
        { k: "secret", label: "暗线/执念" }
      ];
      box.insertAdjacentHTML("beforeend",
        '<span class="lh-sep" style="height:14px;margin:0 4px"></span>' +
        relChips.map(function (rc) {
          return '<button class="lore-chip' + (activeRelType === rc.k ? " on" : "") + '" data-lrel="' + esc(rc.k) + '">' + esc(rc.label) + "</button>";
        }).join(""));
    }
  }

  function matchesSearch(item) {
    var kw = searchQuery.trim().toLowerCase();
    if (!kw) return true;
    var hay = Object.keys(item).map(function (k) {
      if (k === "avatar" || k === "storyTime" || k === "bubbleX" || k === "bubbleY" || k === "links") return "";
      var v = item[k];
      if (Array.isArray(v)) return v.join(" ");
      if (v && typeof v === "object") {
        return Object.keys(v).map(function (subK) { return String(v[subK] || ""); }).join(" ");
      }
      return String(v || "");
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

    var isChar = activeTab === "characters" && !mapOpen && !timelineOpen;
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
    if (listEl) listEl.hidden = showGraph || timelineOpen || mapOpen;
    if ($("#loreEntryTabs")) $("#loreEntryTabs").hidden = (activeTab !== "entries" || timelineOpen || mapOpen || !entryTabs.length);
    if (timeline) timeline.show(timelineOpen);
    if (typeof worldMap !== "undefined" && worldMap) worldMap.show(mapOpen);
    var loreHead = $("#view-lore .lore-head");
    if (loreHead) loreHead.hidden = mapOpen;
    var subbar = $("#view-lore .lore-subbar");
    if (subbar) subbar.hidden = mapOpen;
    if ($("#btnLoreAdd")) $("#btnLoreAdd").hidden = timelineOpen || mapOpen;
    if (tlStrip) tlStrip.hidden = activeTab !== "outlines" || timelineOpen || mapOpen || activeFilter === "__draft";
    if (edCol) edCol.classList.toggle("kind-char", isChar);
  }

  function renderGraphMinimap() {
    var mc = $("#lgMiniCanvas");
    var canvas = $("#loreGraphCanvas");
    if (!mc || !canvas) return;
    var wrap = $("#loreGraphWrap");
    if (wrap && wrap.hidden) return;
    var mw = mc.width, mh = mc.height;
    var mctx = mc.getContext("2d");
    mctx.clearRect(0, 0, mw, mh);

    var cs = getComputedStyle(document.body);
    mctx.fillStyle = (cs.getPropertyValue("--face-2") || "#181a1c").trim();
    mctx.fillRect(0, 0, mw, mh);

    var sx = mw / STAGE_W, sy = mh / STAGE_H;
    var chars = data.characters || [];
    var byId = {};
    chars.forEach(function (c) { byId[c.id] = c; });

    mctx.strokeStyle = (cs.getPropertyValue("--line-strong") || "rgba(255,255,255,.2)").trim();
    mctx.lineWidth = 1;
    (data.relations || []).forEach(function (r) {
      var a = byId[r.from], b = byId[r.to];
      if (!a || !b) return;
      mctx.beginPath();
      mctx.moveTo((a.gx / 100) * mw, (a.gy / 100) * mh);
      mctx.lineTo((b.gx / 100) * mw, (b.gy / 100) * mh);
      mctx.stroke();
    });

    chars.forEach(function (c) {
      var x = (c.gx / 100) * mw, y = (c.gy / 100) * mh;
      mctx.fillStyle = c.color || COLORS[0];
      mctx.beginPath();
      mctx.arc(x, y, c.id === selectedId ? 4 : 2.8, 0, Math.PI * 2);
      mctx.fill();
    });

    /* 取景框 */
    var cw = canvas.clientWidth || 900, ch = canvas.clientHeight || 600;
    var vx = (-gPanX / gZoom) * sx;
    var vy = (-gPanY / gZoom) * sy;
    var vw = (cw / gZoom) * sx;
    var vh = (ch / gZoom) * sy;
    var acc = (cs.getPropertyValue("--accent") || "#d97757").trim();
    mctx.fillStyle = "rgba(217, 119, 87, 0.14)";
    mctx.fillRect(vx, vy, vw, vh);
    mctx.strokeStyle = acc;
    mctx.lineWidth = 1.5;
    mctx.strokeRect(vx, vy, vw, vh);
  }

  (function bindGraphMinimap() {
    var mc = $("#lgMiniCanvas");
    if (!mc || mc.dataset.bound) return;
    mc.dataset.bound = "1";
    var dragging = false;
    function jumpTo(e) {
      var canvas = $("#loreGraphCanvas");
      if (!canvas) return;
      var r = mc.getBoundingClientRect();
      var uz = 1;
      try { uz = parseFloat(document.body.style.zoom) || 1; } catch (err) { uz = 1; }
      if (!(uz > 0.1)) uz = 1;
      var nx = ((e.clientX - r.left) / uz) / mc.width;
      var ny = ((e.clientY - r.top) / uz) / mc.height;
      var cw = canvas.clientWidth || 900, ch = canvas.clientHeight || 600;
      gPanX = cw / 2 - nx * STAGE_W * gZoom;
      gPanY = ch / 2 - ny * STAGE_H * gZoom;
      applyGraphTransform();
    }
    mc.addEventListener("pointerdown", function (e) { e.stopPropagation(); dragging = true; jumpTo(e); });
    window.addEventListener("pointermove", function (e) { if (dragging) jumpTo(e); });
    window.addEventListener("pointerup", function () { dragging = false; });
  })();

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
    renderGraphMinimap();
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
    var pairSeen = {};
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
      var ux = dx / dist;
      var uy = dy / dist;
      var nx = -uy;
      var ny = ux;

      /* 端点按角色球缩放比例缩进，箭头停在星球外缘 */
      var padA = Math.min(34 * (Number(a.size) || 1), dist * 0.35);
      var padB = Math.min(34 * (Number(b.size) || 1), dist * 0.35);
      var sx = x1 + ux * padA;
      var sy = y1 + uy * padA;
      var ex = x2 - ux * padB;
      var ey = y2 - uy * padB;

      /* 与时间线完全一致的贝塞尔公式：M sx,sy C sx,bend ex,bend ex,ey */
      var pk = a.id < b.id ? (a.id + "|" + b.id) : (b.id + "|" + a.id);
      var idx = pairSeen[pk] || 0;
      pairSeen[pk] = idx + 1;
      var bend = (sy + ey) * 0.5;
      if (idx > 0) {
        var sign = (idx % 2 === 1 ? 1 : -1) * (a.id === rel.from ? 1 : -1);
        bend += 26 * Math.ceil(idx / 2) * sign;
      }
      var c1x = sx, c1y = bend;
      var c2x = ex, c2y = bend;
      var dPath = "M" + sx.toFixed(1) + "," + sy.toFixed(1) +
        " C" + c1x.toFixed(1) + "," + c1y.toFixed(1) +
        " " + c2x.toFixed(1) + "," + c2y.toFixed(1) +
        " " + ex.toFixed(1) + "," + ey.toFixed(1);

      var rtype = REL_TYPES[rel.type] ? rel.type : "bond";
      if (activeRelType !== "all" && rtype !== activeRelType) return;
      var dir = rel.dir === "both" ? "both" : "oneway";
      var hi = focusId && (rel.from === focusId || rel.to === focusId);
      if (hi) { connected[rel.from] = true; connected[rel.to] = true; }
      var markerAttr = ' marker-end="url(#lgArr-' + rtype + ')"' + (dir === "both" ? (' marker-start="url(#lgArr-' + rtype + ')"') : "");

      edgeHtml.push('<path class="lg-edge-hit" data-rel-id="' + esc(rel.id || "") + '" d="' + dPath + '"/>');
      edgeHtml.push('<path class="lg-edge t-' + rtype + (hi ? " hi" : "") + '" data-rel-id="' + esc(rel.id || "") + '" d="' + dPath + '"' + markerAttr + "/>");
      if (rel.label) {
        /* 三次贝塞尔 t=0.5 处中点 */
        var mx = 0.125 * sx + 0.375 * c1x + 0.375 * c2x + 0.125 * ex;
        var my = 0.125 * sy + 0.375 * c1y + 0.375 * c2y + 0.125 * ey - 6;
        edgeHtml.push('<text class="lg-edge-label' + (hi ? " hi" : "") + '" data-rel-id="' + esc(rel.id || "") + '" x="' + mx.toFixed(1) + '" y="' + my.toFixed(1) + '">' + esc(rel.label) + "</text>");
      }
    });
    if (graphSnapGuide) {
      if (typeof graphSnapGuide.x === "number") {
        var gxPx = ((graphSnapGuide.x / 100) * STAGE_W).toFixed(1);
        edgeHtml.push('<line class="lg-snap-line" x1="' + gxPx + '" y1="-200" x2="' + gxPx + '" y2="' + (STAGE_H + 200) + '"/>');
      }
      if (typeof graphSnapGuide.y === "number") {
        var gyPx = ((graphSnapGuide.y / 100) * STAGE_H).toFixed(1);
        edgeHtml.push('<line class="lg-snap-line" x1="-200" y1="' + gyPx + '" x2="' + (STAGE_W + 200) + '" y2="' + gyPx + '"/>');
      }
    }
    svg.innerHTML = edgeHtml.join("");

    canvas.classList.toggle("has-focus", !!(focusId && byId[focusId]));

    if (!chars.length) {
      nodesBox.innerHTML = window.emptyHTML
        ? window.emptyHTML({ icon: "pen", title: "还没有角色节点", desc: "在画布空白处双击，或点右上角「＋ 新建」添加第一位角色", btnText: "＋ 新建角色", btnTarget: "#btnLoreAdd" })
        : '<div class="lore-empty-list" style="margin:36px">暂无角色节点，点右上角「＋ 新建」添加第一位角色</div>';
      return;
    }
    nodesBox.innerHTML = chars.map(function (c) {
      var initial = (c.name || "?").trim().slice(0, 1);
      var isFocus = !focusId || !!connected[c.id];
      var avaHtml = c.avatar ? ('<img src="' + esc(c.avatar) + '" alt="">') : esc(initial);
      var nx = ((c.gx / 100) * STAGE_W).toFixed(1);
      var ny = ((c.gy / 100) * STAGE_H).toFixed(1);
      var scale = Number(c.size) || 1;
      var hiColor = c.highlightColor || c.color || COLORS[0];
      return '<div class="lg-node' + (c.id === selectedId ? " on" : "") + (c.highlight ? " is-hi" : "") + (isFocus ? " focus" : "") + '" data-lid="' + esc(c.id) + '" style="left:' + nx + 'px;top:' + ny + 'px;--node-color:' + esc(c.color || COLORS[0]) + ';--node-scale:' + scale + ';--hi-color:' + esc(hiColor) + '">' +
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

  function exportGraphPng() {
    ensureCharCoords();
    var chars = filteredItems();
    if (!chars.length) { flashStatus("星图上还没有角色可导出", "warn"); return; }
    var scale = 2;
    var cvs = document.createElement("canvas");
    cvs.width = STAGE_W * scale;
    cvs.height = STAGE_H * scale;
    var ctx = cvs.getContext("2d");
    var cs = getComputedStyle(document.body);
    var bgCol = (cs.getPropertyValue("--bg") || "#1e1d1b").trim();
    var textCol = (cs.getPropertyValue("--text") || "#eceae4").trim();
    var subCol = (cs.getPropertyValue("--sub") || "#9e998e").trim();
    ctx.scale(scale, scale);
    ctx.fillStyle = bgCol;
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);

    var byId = {};
    chars.forEach(function (c) { byId[c.id] = c; });
    var relColors = { bond: "#d99b52", rival: "#ef7d6a", mentor: "#4fd1a5", secret: "#b48ef7" };
    var pairSeen = {};
    (data.relations || []).forEach(function (rel) {
      var a = byId[rel.from], b = byId[rel.to];
      if (!a || !b) return;
      var rtype = REL_TYPES[rel.type] ? rel.type : "bond";
      if (activeRelType !== "all" && rtype !== activeRelType) return;
      var x1 = (a.gx / 100) * STAGE_W, y1 = (a.gy / 100) * STAGE_H;
      var x2 = (b.gx / 100) * STAGE_W, y2 = (b.gy / 100) * STAGE_H;
      var dx = x2 - x1, dy = y2 - y1, dist = Math.hypot(dx, dy) || 1;
      var ux = dx / dist, uy = dy / dist;
      var padA = Math.min(34 * (Number(a.size) || 1), dist * 0.35);
      var padB = Math.min(34 * (Number(b.size) || 1), dist * 0.35);
      var sx = x1 + ux * padA, sy = y1 + uy * padA;
      var ex = x2 - ux * padB, ey = y2 - uy * padB;
      var pk = a.id < b.id ? (a.id + "|" + b.id) : (b.id + "|" + a.id);
      var idx = pairSeen[pk] || 0; pairSeen[pk] = idx + 1;
      var bend = (sy + ey) * 0.5;
      if (idx > 0) bend += 26 * Math.ceil(idx / 2) * ((idx % 2 === 1 ? 1 : -1) * (a.id === rel.from ? 1 : -1));
      ctx.save();
      ctx.strokeStyle = relColors[rtype] || "#d99b52";
      ctx.lineWidth = 2;
      if (rtype === "rival") ctx.setLineDash([6, 4]);
      else if (rtype === "secret") ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.bezierCurveTo(sx, bend, ex, bend, ex, ey);
      ctx.stroke();
      ctx.restore();
      if (rel.label) {
        var mx = 0.5 * (sx + ex), my = 0.125 * sy + 0.75 * bend + 0.125 * ey - 6;
        ctx.save();
        ctx.font = "11px sans-serif";
        ctx.textAlign = "center";
        ctx.strokeStyle = bgCol;
        ctx.lineWidth = 5;
        ctx.strokeText(rel.label, mx, my);
        ctx.fillStyle = textCol;
        ctx.fillText(rel.label, mx, my);
        ctx.restore();
      }
    });

    chars.forEach(function (c) {
      var cx = (c.gx / 100) * STAGE_W, cy = (c.gy / 100) * STAGE_H;
      var r = 30 * (Number(c.size) || 1);
      var col = c.color || COLORS[0];
      if (c.highlight) {
        ctx.save();
        ctx.strokeStyle = c.highlightColor || col;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(cx, cy, r + 5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      ctx.save();
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold " + Math.round(16 * (Number(c.size) || 1)) + "px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText((c.name || "?").trim().slice(0, 1), cx, cy);
      ctx.font = "600 12px sans-serif";
      ctx.fillStyle = c.highlight ? (c.highlightColor || col) : textCol;
      ctx.fillText(c.name || "未命名", cx, cy + r + 15);
      if (c.faction) {
        ctx.font = "11px sans-serif";
        ctx.fillStyle = subCol;
        ctx.fillText(c.faction, cx, cy + r + 30);
      }
      ctx.restore();
    });

    var a = document.createElement("a");
    a.download = (data.name || "关系星图") + "_星图.png";
    a.href = cvs.toDataURL("image/png");
    a.click();
    flashStatus("已导出关系星图 PNG", "ok");
  }

  function renderList(animate) {
    updateCounts();
    renderFilters();
    syncModeContainers();

    var items = filteredItems();
    if (mapOpen) {
      if (typeof worldMap !== "undefined" && worldMap) worldMap.render();
      return;
    }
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
    if (activeTab === "outlines" && activeFilter === "__draft") {
      var txt = String(data.outlineText || "");
      var cnt = txt.replace(/\s+/g, "").length;
      box.innerHTML =
        '<div class="lore-outline-pad">' +
          '<div class="lore-op-head">' +
            '<div><b>大纲书写</b><span>自由撰写主线脉络、分卷规划与核心冲突，随当前作品自动保存</span></div>' +
            '<div style="display:flex;align-items:center;gap:8px">' +
              '<button type="button" class="btn ghost" id="btnOutlineFocus" style="height:26px;padding:0 10px;font-size:12px">专注放大</button>' +
              '<span class="lore-op-cnt" id="loreOutlineCnt">' + cnt + ' 字</span>' +
            '</div>' +
          '</div>' +
          '<textarea class="lore-outline-ta" id="loreOutlineText" placeholder="在这里直接写整部作品的总纲、卷章规划、角色弧光……">' + esc(txt) + '</textarea>' +
        '</div>';
      var ta = $("#loreOutlineText");
      if ($("#btnOutlineFocus")) {
        $("#btnOutlineFocus").addEventListener("click", function () {
          if (typeof openFocusEditor === "function") {
            openFocusEditor(data, "outlineText", "大纲书写 · 专注编辑", function (val) {
              if (ta) ta.value = val;
              var cNow = String(val || "").replace(/\s+/g, "").length;
              if ($("#loreOutlineCnt")) $("#loreOutlineCnt").textContent = cNow + " 字";
              var draftBadge = $("#loreShelf .ls-item[data-lf='__draft'] b");
              if (draftBadge) draftBadge.textContent = cNow + " 字";
            });
          }
        });
      }
      if (ta) {
        ta.addEventListener("input", function () {
          data.outlineText = this.value;
          data.updated = nowStr();
          var cNow = this.value.replace(/\s+/g, "").length;
          if ($("#loreOutlineCnt")) $("#loreOutlineCnt").textContent = cNow + " 字";
          var draftBadge = $("#loreShelf .ls-item[data-lf='__draft'] b");
          if (draftBadge) draftBadge.textContent = cNow + " 字";
          persistSoon();
        });
      }
      return;
    }
    if (!items.length) {
      if (window.emptyHTML) {
        if (searchQuery) {
          box.innerHTML = window.emptyHTML({ icon: "search", title: "没有找到匹配的条目", desc: "换个关键词试试：「" + searchQuery + "」" });
        } else if (activeTab === "characters") {
          box.innerHTML = window.emptyHTML({ icon: "pen", title: "还没有角色卡", desc: "点右上角「＋ 新建」让第一位角色登场", btnText: "＋ 新建角色", btnTarget: "#btnLoreAdd" });
        } else if (activeTab === "entries") {
          box.innerHTML = window.emptyHTML({ icon: "book", title: "世界观还是空的", desc: "记下力量体系、地理城邦、势力设定或私设规则", btnText: "＋ 新建词条", btnTarget: "#btnLoreAdd" });
        } else {
          box.innerHTML = window.emptyHTML({ icon: "pen", title: "还没有大纲节点", desc: "点右上角「＋ 新建」添加剧情节点与伏笔追踪", btnText: "＋ 新建节点", btnTarget: "#btnLoreAdd" });
        }
      } else {
        box.innerHTML = '<div class="lore-empty-list">暂无条目</div>';
      }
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
        var cat = e.category || "名词解释";
        var sch = getEntrySchema(cat);
        var extraVals = e.extra && typeof e.extra === "object"
          ? Object.keys(e.extra).map(function (k) {
              if (k === "tiers" && Array.isArray(e.extra.tiers) && e.extra.tiers.length) {
                return e.extra.tiers.map(function (t) { return (t && t.name) || ""; }).filter(Boolean).join(" → ");
              }
              if (Array.isArray(e.extra[k]) || (e.extra[k] && typeof e.extra[k] === "object")) return "";
              if (k === "orgEmblem" || k === "timelineId") return "";
              return String(e.extra[k] || "").trim();
            }).filter(Boolean)
          : [];
        var preview = (e.content || "").trim() || extraVals.join(" · ") || "暂无正文";
        var emblemPrefix = (cat === "势力组织" && e.extra && e.extra.orgEmblem) ? (e.extra.orgEmblem + " ") : "";
        var hasMapLink = (data.worldMaps || []).some(function (m) {
          return (m.landmarks || []).some(function (l) { return l.entryId === e.id; }) ||
                 (m.regions || []).some(function (r) { return r.entryId === e.id; });
        });
        var outLinks = Array.isArray(e.links) ? e.links.filter(function (id) {
          return data.entries.some(function (x) { return x.id === id; });
        }).length : 0;
        var inLinks = data.entries.filter(function (x) {
          return x.id !== e.id && Array.isArray(x.links) && x.links.indexOf(e.id) >= 0;
        }).length;
        var linkCount = outLinks + inLinks;
        return '<div class="lore-card kind-entry' + (e.id === selectedId ? " on" : "") + '" data-lid="' + esc(e.id) + '" style="--card-accent:' + esc(sch.color) + '">' +
          '<div class="lc-top"><div class="lc-title">' + (e.pinned ? "★ " : "") + emblemPrefix + esc(e.title || "未命名设定") + "</div>" +
          '<span class="lc-badge ' + (isFanon ? "fanon" : "canon") + '">' + (isFanon ? "私设" : "考据") + "</span></div>" +
          '<div class="lc-desc">' + esc(preview) + "</div>" +
          '<div class="lc-foot"><div class="lc-tags"><span class="lc-tag">' + sch.icon + " " + esc(cat) + "</span>" +
          (linkCount ? '<span class="lc-tag" title="关联词条与反向引用">🔗 ' + linkCount + "</span>" : "") +
          (hasMapLink ? '<span class="lc-tag" title="已在世界地图中关联">🗺 地图</span>' : "") + tags +
          '</div><div class="lc-ops">' +
          '<button class="lc-op-btn pin' + (e.pinned ? " on" : "") + '" data-lop="pin" data-lid="' + esc(e.id) + '" title="置顶">★</button>' +
          '<button class="lc-op-btn" data-lop="copy" data-lid="' + esc(e.id) + '" title="复制名称与正文">引用</button>' +
          '<button class="lc-op-btn" data-lop="menu" data-lid="' + esc(e.id) + '" title="词条专属菜单">⋯</button>' +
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
            ? ('<span class="lc-badge ' + (o.resolved ? "ok is-resolved" : "warn") + '">' + (o.resolved ? "✓ 已回收：" : "伏笔：") + esc(o.foreshadow) + "</span>")
            : '<span class="lc-tag">可拖拽卡片排序</span>') +
          '</div><div class="lc-ops">' +
          (hasFore ? ('<button class="lc-op-btn lt-chk-btn' + (o.resolved ? " done" : "") + '" data-lop="toggle" data-lid="' + esc(o.id) + '"><i class="lt-chk" aria-hidden="true"></i><span>' + (o.resolved ? "已回收" : "标记回收") + "</span></button>") : "") +
          (idx > 0 ? ('<button class="lc-op-btn" data-lop="up" data-lid="' + esc(o.id) + '" title="上移">↑</button>') : "") +
          (idx < items.length - 1 ? ('<button class="lc-op-btn" data-lop="down" data-lid="' + esc(o.id) + '" title="下移">↓</button>') : "") +
          "</div></div></div>";
      }).join("");
    }

    if (animate && typeof ANIM !== "undefined" && ANIM.listIn) {
      ANIM.listIn(box, ".lore-card");
    }
  }

/* ===== src/lore/01b-entry-schemas.js ===== */
  var ENTRY_SCHEMAS = {
    "力量体系": {
      icon: "⚡", color: "#b48ef7", kicker: "POWER SYSTEM",
      sub: "体系规则与代价档案",
      fields: [
        { key: "powerSource", label: "体系来源 / 媒介", placeholder: "如：灵气、魔力回路、神明赐福…" },
        { key: "powerTiers", type: "textarea", rows: 2, label: "等级 / 境界阶梯", placeholder: "每行或箭头列出阶段，如：\n一阶·启灵 → 二阶·凝脉 → 三阶·破境" },
        { key: "powerRule", type: "textarea", rows: 3, label: "核心规则 / 运作机制", placeholder: "详细写清能量运转、共鸣条件或战斗方式…" },
        { key: "powerCost", type: "textarea", rows: 2, label: "代价与禁忌限制", placeholder: "如：过度使用会反噬寿元、失控异化…" }
      ]
    },
    "地理区域": {
      icon: "🗺", color: "#4da885", kicker: "GEOGRAPHY & REALM",
      sub: "风貌、势力与物产档案",
      fields: [
        { key: "geoParent", label: "所属大陆 / 上级区域", placeholder: "如：北境霜原、东海群岛…" },
        { key: "geoClimate", type: "textarea", rows: 2, label: "气候与地貌特征", placeholder: "如：终年积雪、火山峡谷、四季变化与危险地形…" },
        { key: "geoRuler", type: "textarea", rows: 2, label: "控制势力 / 主要住民", placeholder: "如：帝国北境军驻守，原住民为银月精灵…" },
        { key: "geoSpecialty", type: "textarea", rows: 2, label: "特产资源与交通要道", placeholder: "如：秘银矿脉、跨海传送阵、商路枢纽…" }
      ]
    },
    "势力组织": {
      icon: "⚑", color: "#e07b53", kicker: "FACTION & ORDER",
      sub: "立场、架构与外交档案",
      fields: [
        { key: "orgAlign", type: "select", label: "组织立场 / 性质", options: ["", "中立阵营", "守序 / 官方", "隐秘结社", "敌对 / 反派", "商业行会", "学术 / 宗教"], half: true },
        { key: "orgLeader", label: "首领与核心成员", placeholder: "如：现任大导师、三席长老…", half: true },
        { key: "orgBase", type: "textarea", rows: 2, label: "主要驻地与人员规模", placeholder: "如：王都白塔，下辖三个分部，约两千名正式成员…" },
        { key: "orgRelations", type: "textarea", rows: 2, label: "盟友与敌对关系", placeholder: "如：盟友：炼金协会；敌对：暗影议会…" }
      ]
    },
    "关键物品": {
      icon: "❖", color: "#d99b52", kicker: "ARTIFACT & RELIC",
      sub: "形制、能力与流转档案",
      fields: [
        { key: "itemGrade", type: "select", label: "品级 / 类别", options: ["", "普通器物", "精良装备", "稀有遗物", "传世秘宝", "神代造物", "禁忌之物"], half: true },
        { key: "itemOwner", label: "当前持有者 / 下落", placeholder: "如：主角贴身携带 / 封印于王陵", half: true },
        { key: "itemLook", type: "textarea", rows: 2, label: "外观与材质特征", placeholder: "如：暗金纹路、掌心大小的黑曜石八面体…" },
        { key: "itemEffect", type: "textarea", rows: 3, label: "核心能力与使用代价", placeholder: "如：可逆转十秒时间，每次触发消耗一段重要记忆…" }
      ]
    },
    "历史年表": {
      icon: "⏳", color: "#7aa2f7", kicker: "CHRONICLE & ERA",
      sub: "纪元、因果与真相档案",
      fields: [
        { key: "eraTime", label: "纪元 / 发生时间", placeholder: "如：新历 412 年秋 / 第一次大灾变前夕", half: true },
        { key: "eraActors", label: "涉事关键方", placeholder: "如：初代圣女、北方诸侯联军", half: true },
        { key: "eraImpact", type: "textarea", rows: 2, label: "直接后果与历史余波", placeholder: "如：帝国分裂为南北两朝，魔法被列为禁忌…" },
        { key: "eraTruth", type: "textarea", rows: 2, label: "正史记载与隐秘真相", placeholder: "如：史书称天灾，实为高塔献祭引发…" }
      ]
    },
    "名词解释": {
      icon: "📖", color: "#5cb8b2", kicker: "GLOSSARY & TERM",
      sub: "词义、语境与忌讳档案",
      fields: [
        { key: "termKind", label: "词性 / 使用语境", placeholder: "如：黑话俗语、古代官职、学术术语…" },
        { key: "termBrief", type: "textarea", rows: 2, label: "通俗释义", placeholder: "用一两句话说清它是什么意思、在什么场合使用…" },
        { key: "termTaboo", type: "textarea", rows: 2, label: "常见误区 / 忌讳", placeholder: "如：在平民面前提及会招致忌惮…" }
      ]
    }
  };

  var ORG_EMBLEMS = ["⚔", "🛡", "👑", "🌙", "☀", "🐉", "👁", "⚖", "🔥", "🌿"];
  var tierCompareOn = false;

  var ENTRY_TEMPLATES = {
    "力量体系": "【核心法则与来源】\n\n【等级 / 境界划分】\n\n【代价与限制】\n\n【代表人物 / 招式】",
    "地理区域": "【地理风貌与气候】\n\n【所属势力与住民】\n\n【重要地标】\n\n【特产与交通】",
    "势力组织": "【组织宗旨与立场】\n\n【首领与阶层架构】\n\n【主要驻地与规模】\n\n【盟友与敌对关系】",
    "关键物品": "【外观与材质】\n\n【核心能力与用途】\n\n【当前持有者与流转】\n\n【使用代价或禁忌】",
    "历史年表": "【时间 / 纪元】\n\n【关键人物与势力】\n\n【事件起因与经过】\n\n【深远影响】",
    "名词解释": "【词条释义】\n\n【常见误区 / 忌讳】\n\n【关联设定】"
  };

/* ===== src/lore/02-graph.js ===== */

  var tierCmpA = 0;
  var tierCmpB = 1;

  function renderPowerTiersStage(item) {
    var extra = item.extra || {};
    var tiers = Array.isArray(extra.tiers) ? extra.tiers : [];
    var hasRaw = !!(extra.powerTiers && extra.powerTiers.trim());
    var html = '<div class="lf-stage-sec">' +
      '<div class="lf-label-row"><label>⚡ 可视化境界阶梯（' + tiers.length + ' 阶）</label><div style="display:flex;gap:6px">' +
      (tiers.length >= 2 ? '<button type="button" class="lf-expand-btn' + (tierCompareOn ? " on" : "") + '" id="btnTierCompare">' + (tierCompareOn ? "收起对比" : "并列对比") + '</button>' : '') +
      (tiers.length === 0 && hasRaw ? '<button type="button" class="lf-expand-btn" id="btnTierImport">从文本导入</button>' : '') +
      '<button type="button" class="lf-expand-btn" id="btnTierAdd">＋ 下一阶</button>' +
      '</div></div>';

    if (tierCompareOn && tiers.length >= 2) {
      var idxA = Math.min(tierCmpA, tiers.length - 1);
      var idxB = Math.min(tierCmpB, tiers.length - 1);
      if (idxA === idxB && tiers.length > 1) idxB = idxA === 0 ? 1 : 0;
      var tA = tiers[idxA], tB = tiers[idxB];
      var optList = function (selIdx) {
        return tiers.map(function (t, idx) {
          return '<option value="' + idx + '"' + (idx === selIdx ? ' selected' : '') + '>' + (idx + 1) + '. ' + esc(t.name || ("第" + (idx + 1) + "阶")) + '</option>';
        }).join("");
      };
      var cmpRow = function (lab, key) {
        return '<div class="lf-cmp-row"><b>' + lab + '</b><span>' + esc((tA && tA[key]) || "—") + '</span><span>' + esc((tB && tB[key]) || "—") + '</span></div>';
      };
      html += '<div class="lf-tier-cmp">' +
        '<div class="lf-cmp-head"><span>维度</span><select id="lfTierCmpA">' + optList(idxA) + '</select><select id="lfTierCmpB">' + optList(idxB) + '</select></div>' +
        cmpRow("寿元", "life") + cmpRow("外在表现", "look") + cmpRow("战力参照", "power") + cmpRow("突破代价", "cost") +
        '</div>';
    }

    if (!tiers.length) {
      html += '<div class="lore-status">尚未建立阶梯，点右上角「＋ 下一阶」开始构建境界体系</div>';
    } else {
      html += '<div class="lf-tier-list">' + tiers.map(function (t, i) {
        return '<div class="lf-tier-card" data-tier-i="' + i + '">' +
          '<div class="lf-tier-top">' +
            '<span class="lf-tier-num">' + (i + 1) + '</span>' +
            '<input class="lf-tier-name" data-tk="name" data-ti="' + i + '" value="' + esc(t.name || "") + '" placeholder="境界名称（如：一阶·启灵）">' +
            '<div class="lf-tier-ops">' +
              (i > 0 ? '<button type="button" data-tact="up" data-ti="' + i + '" title="上移">↑</button>' : '') +
              (i < tiers.length - 1 ? '<button type="button" data-tact="down" data-ti="' + i + '" title="下移">↓</button>' : '') +
              '<button type="button" data-tact="del" data-ti="' + i + '" title="删除此阶">✕</button>' +
            '</div>' +
          '</div>' +
          '<div class="lf-tier-grid">' +
            '<input data-tk="life" data-ti="' + i + '" value="' + esc(t.life || "") + '" placeholder="寿元（如：两百载）">' +
            '<input data-tk="power" data-ti="' + i + '" value="' + esc(t.power || "") + '" placeholder="战力参照（如：可敌百人）">' +
            '<input data-tk="look" data-ti="' + i + '" value="' + esc(t.look || "") + '" placeholder="外在表现（如：瞳生金纹）">' +
            '<input data-tk="cost" data-ti="' + i + '" value="' + esc(t.cost || "") + '" placeholder="突破代价 / 失控风险">' +
          '</div>' +
        '</div>';
      }).join("") + '</div>';
    }
    return html + '</div>';
  }

  function renderOrgStage(item) {
    var extra = item.extra || {};
    var curEmblem = extra.orgEmblem || "";
    var manualIds = Array.isArray(extra.orgMembers) ? extra.orgMembers : [];
    var titleTrim = (item.title || "").trim();
    var allChars = data.characters || [];
    var members = [];
    var memberSet = {};
    allChars.forEach(function (c) {
      var byFaction = titleTrim && (c.faction || "").trim() === titleTrim;
      var byManual = manualIds.indexOf(c.id) >= 0;
      if (byFaction || byManual) {
        memberSet[c.id] = true;
        members.push({ ch: c, auto: byFaction && !byManual });
      }
    });
    var candChars = allChars.filter(function (c) { return !memberSet[c.id]; });
    var emblemHtml = ORG_EMBLEMS.map(function (em) {
      return '<button type="button" class="lf-emblem-btn' + (curEmblem === em ? " on" : "") + '" data-emblem="' + em + '" title="设为势力徽章">' + em + '</button>';
    }).join("") + (curEmblem ? '<button type="button" class="lf-emblem-btn clear" data-emblem="" title="清除徽章">✕</button>' : '');

    var memberHtml = members.length
      ? '<div class="lf-member-wall">' + members.map(function (m) {
          var c = m.ch;
          var ava = c.avatar ? ('<img src="' + esc(c.avatar) + '" alt="">') : esc((c.name || "?").trim().slice(0, 1));
          return '<span class="lf-member-chip">' +
            '<button type="button" class="lf-member-go" data-jump-char="' + esc(c.id) + '" title="跳转到角色卡">' +
              '<span class="lf-member-ava" style="background:' + esc(c.color || COLORS[0]) + '">' + ava + '</span>' +
              '<span>' + esc(c.name || "未命名") + (c.role ? ' <em>' + esc(c.role) + '</em>' : '') + '</span>' +
            '</button>' +
            (m.auto ? '' : '<button type="button" class="lf-link-del" data-rm-member="' + esc(c.id) + '" title="移出成员">✕</button>') +
          '</span>';
        }).join("") + '</div>'
      : '<div class="lore-status">暂无成员；角色卡「所属阵营」填「' + esc(titleTrim || "本势力名称") + '」也会自动归入</div>';

    var candOpts = '<option value="">＋ 从角色卡添加成员…</option>' + candChars.map(function (c) {
      return '<option value="' + esc(c.id) + '">' + esc(c.name || "未命名") + (c.role ? " · " + esc(c.role) : "") + '</option>';
    }).join("");

    return '<div class="lf-stage-sec">' +
      '<div class="lf-label-row"><label>⚑ 势力徽章</label></div>' +
      '<div class="lf-emblem-row">' + emblemHtml + '</div>' +
      '<div class="lf-label-row" style="margin-top:10px"><label>👥 势力成员（' + members.length + ' 人）</label></div>' +
      memberHtml +
      (candChars.length ? '<div class="lf-link-add-row" style="margin-top:6px"><select id="lfOrgAddMember">' + candOpts + '</select></div>' : '') +
      '</div>';
  }

  function renderChronicleStage(item) {
    var extra = item.extra || {};
    var tlId = extra.timelineId || "";
    var out = tlId ? (data.outlines || []).find(function (o) { return o.id === tlId; }) : null;
    var html = '<div class="lf-stage-sec"><div class="lf-label-row"><label>⏳ 故事时间线联动</label></div>';
    if (out) {
      var dt = (out.storyTime && out.storyTime.label) || out.volume || "时间线节点";
      html += '<div class="lf-link-chips">' +
        '<span class="lf-link-chip" style="--chip-accent:#7aa2f7">' +
          '<button type="button" class="lf-link-go" id="btnEraJumpTl" title="在时间线画布中定位">📅 ' + esc(out.title || "未命名节点") + ' · ' + esc(dt) + '</button>' +
          '<button type="button" class="lf-link-del" id="btnEraUnlinkTl" title="取消时间线关联">✕</button>' +
        '</span>' +
      '</div>';
    } else {
      var tlOpts = '<option value="">关联已有时间线节点…</option>' + (data.outlines || []).map(function (o) {
        return '<option value="' + esc(o.id) + '">' + esc(o.title || "未命名节点") + (o.volume ? " (" + esc(o.volume) + ")" : "") + '</option>';
      }).join("");
      html += '<div style="display:flex;gap:6px;align-items:center">' +
        '<select id="lfEraLinkTl" style="flex:1">' + tlOpts + '</select>' +
        '<button type="button" class="lf-expand-btn" id="btnEraPushTl" title="直接在故事时间线新建并关联">＋ 推送到时间线</button>' +
      '</div>';
    }
    return html + '</div>';
  }

  function renderEntryTypeFields(item, schema) {
    var extra = item.extra || {};
    var fields = schema.fields || [];
    var rows = [];
    for (var i = 0; i < fields.length; i++) {
      var f = fields[i];
      var next = fields[i + 1];
      var fieldHtml = function (fld) {
        var val = String(extra[fld.key] || "");
        if (fld.type === "textarea") {
          return '<div class="lf-field"><label>' + esc(fld.label) + '</label>' +
            '<textarea data-extra-key="' + esc(fld.key) + '" rows="' + (fld.rows || 2) + '" placeholder="' + esc(fld.placeholder || "") + '">' + esc(val) + '</textarea></div>';
        }
        if (fld.type === "select") {
          var optsHtml = (fld.options || []).map(function (opt) {
            return '<option value="' + esc(opt) + '"' + (val === opt ? ' selected' : '') + '>' + esc(opt || "未指定") + '</option>';
          }).join("");
          return '<div class="lf-field"><label>' + esc(fld.label) + '</label>' +
            '<select data-extra-key="' + esc(fld.key) + '">' + optsHtml + '</select></div>';
        }
        return '<div class="lf-field"><label>' + esc(fld.label) + '</label>' +
          '<input data-extra-key="' + esc(fld.key) + '" value="' + esc(val) + '" placeholder="' + esc(fld.placeholder || "") + '"></div>';
      };
      if (f.half && next && next.half) {
        rows.push('<div class="lf-grid">' + fieldHtml(f) + fieldHtml(next) + '</div>');
        i++;
      } else {
        rows.push(fieldHtml(f));
      }
    }
    var cat = item.category || ENTRY_CATS[0];
    var stageHtml = "";
    if (cat === "力量体系") stageHtml = renderPowerTiersStage(item);
    else if (cat === "势力组织") stageHtml = renderOrgStage(item);
    else if (cat === "历史年表") stageHtml = renderChronicleStage(item);
    var mgrHtml = fieldMgrOpen ? renderFieldManager(cat, schema) : "";
    return '<div class="lf-type-box" style="--type-accent:' + esc(schema.color) + '">' +
      '<div class="lf-type-head"><span>' + schema.icon + ' ' + esc(cat) + '</span><div style="display:flex;align-items:center;gap:6px"><em>' + esc(schema.sub) + '</em><button type="button" class="lf-expand-btn' + (fieldMgrOpen ? ' on' : '') + '" id="btnManageCatFields" title="自定义此分类的字段">⚙ 字段</button></div></div>' +
      mgrHtml + rows.join("") + stageHtml +
      '</div>';
  }

  var fieldMgrOpen = false;
  var CUSTOM_CAT_ICONS = ["🧬", "🐾", "🧪", "📜", "💎", "🏰", "🗡", "🌌", "🔮", "🌿"];

  function renderFieldManager(cat, schema) {
    var builtins = schema.builtinFields || [];
    var hiddenList = schema.hiddenFields || [];
    var extraList = schema.extraFields || [];
    var bHtml = builtins.map(function (f) {
      var isHid = hiddenList.indexOf(f.key) >= 0;
      return '<button type="button" class="lf-fm-pill' + (isHid ? ' is-hid' : '') + '" data-toggle-builtin="' + esc(f.key) + '" title="' + (isHid ? '点击恢复显示' : '点击隐藏（保留已填内容）') + '">' +
        (isHid ? '👁‍🗨 ' : '✓ ') + esc(f.label) + '</button>';
    }).join("");
    var eHtml = extraList.map(function (f, i) {
      return '<div class="lf-fm-row">' +
        '<span>' + esc(f.label) + ' <em>(' + (f.type === "textarea" ? "多行" : "单行") + ')</em></span>' +
        '<div class="lf-tier-ops">' +
          (i > 0 ? '<button type="button" data-cf-act="up" data-cf-i="' + i + '" title="上移">↑</button>' : '') +
          (i < extraList.length - 1 ? '<button type="button" data-cf-act="down" data-cf-i="' + i + '" title="下移">↓</button>' : '') +
          '<button type="button" data-cf-act="del" data-cf-i="' + i + '" title="删除自定义字段">✕</button>' +
        '</div>' +
      '</div>';
    }).join("");
    return '<div class="lf-field-mgr">' +
      (builtins.length ? '<div class="lf-fm-sec"><span class="lf-link-lab">内置字段（点击隐藏/恢复，隐藏不丢数据）</span><div class="lf-fm-pills">' + bHtml + '</div></div>' : '') +
      (extraList.length ? '<div class="lf-fm-sec"><span class="lf-link-lab">自定义字段</span>' + eHtml + '</div>' : '') +
      '<div class="lf-fm-add">' +
        '<input id="cfNewLabel" placeholder="新字段名称（如：弱点 / 产地）" maxlength="18">' +
        '<select id="cfNewType"><option value="text">单行</option><option value="textarea">多行</option></select>' +
        '<button type="button" class="lf-expand-btn" id="btnCfAdd">＋ 添加</button>' +
      '</div>' +
    '</div>';
  }

  function openCustomCatModal() {
    var modal = $("#loreCustomCatModal");
    if (!modal) return;
    var chosenIcon = CUSTOM_CAT_ICONS[0];
    var chosenColor = COLORS[0];
    if ($("#ccName")) $("#ccName").value = "";
    if ($("#ccSub")) $("#ccSub").value = "";
    if ($("#ccFields")) $("#ccFields").value = "核心特征 关联来源 备注";
    var iconsBox = $("#ccIcons");
    if (iconsBox) {
      iconsBox.innerHTML = CUSTOM_CAT_ICONS.map(function (ic, i) {
        return '<button type="button" class="lf-emblem-btn' + (i === 0 ? ' on' : '') + '" data-cc-icon="' + ic + '">' + ic + '</button>';
      }).join("");
      $$("[data-cc-icon]", iconsBox).forEach(function (b) {
        b.addEventListener("click", function () {
          chosenIcon = b.dataset.ccIcon;
          $$("[data-cc-icon]", iconsBox).forEach(function (x) { x.classList.toggle("on", x === b); });
        });
      });
    }
    var colsBox = $("#ccColors");
    if (colsBox) {
      colsBox.innerHTML = COLORS.map(function (c, i) {
        return '<button type="button" class="lf-swatch' + (i === 0 ? ' on' : '') + '" data-cc-col="' + c + '" style="background:' + c + '"></button>';
      }).join("");
      $$("[data-cc-col]", colsBox).forEach(function (b) {
        b.addEventListener("click", function () {
          chosenColor = b.dataset.ccCol;
          $$("[data-cc-col]", colsBox).forEach(function (x) { x.classList.toggle("on", x === b); });
        });
      });
    }
    modal.dataset.icon = chosenIcon;
    modal.dataset.color = chosenColor;
    if (iconsBox) iconsBox.onclick = function (e) {
      var b = e.target.closest("[data-cc-icon]");
      if (b) modal.dataset.icon = b.dataset.ccIcon;
    };
    if (colsBox) colsBox.onclick = function (e) {
      var b = e.target.closest("[data-cc-col]");
      if (b) modal.dataset.color = b.dataset.ccCol;
    };
    modal.hidden = false;
    if ($("#ccName")) $("#ccName").focus();
  }

  if ($("#ccCancel")) $("#ccCancel").addEventListener("click", function () {
    if ($("#loreCustomCatModal")) $("#loreCustomCatModal").hidden = true;
  });
  if ($("#loreCustomCatModal")) $("#loreCustomCatModal").addEventListener("click", function (e) {
    if (e.target === $("#loreCustomCatModal")) $("#loreCustomCatModal").hidden = true;
  });
  if ($("#ccCreate")) $("#ccCreate").addEventListener("click", function () {
    var modal = $("#loreCustomCatModal");
    var name = ($("#ccName") && $("#ccName").value || "").trim();
    if (!name) { flashStatus("请填写分类名称", "err"); if ($("#ccName")) $("#ccName").focus(); return; }
    if (allEntryCats().indexOf(name) >= 0) { flashStatus("分类「" + name + "」已存在", "err"); return; }
    var sub = ($("#ccSub") && $("#ccSub").value || "").trim() || "自定义词条档案";
    var rawFields = ($("#ccFields") && $("#ccFields").value || "").split(/[\s,，、]+/).map(function (s) { return s.trim(); }).filter(Boolean);
    if (!rawFields.length) rawFields = ["核心特征", "备注"];
    var fields = rawFields.map(function (lbl, idx) {
      return { key: "cf_" + Date.now().toString(36) + "_" + idx, label: lbl, type: idx === rawFields.length - 1 ? "textarea" : "text", rows: 2, placeholder: "填写" + lbl + "…" };
    });
    var cfg = ensureEntryConfig();
    cfg.customCats.push({
      name: name,
      icon: (modal && modal.dataset.icon) || "🧬",
      color: (modal && modal.dataset.color) || COLORS[0],
      sub: sub,
      fields: fields
    });
    if (modal) modal.hidden = true;
    activeFilter = name;
    persistSoon();
    renderList(false);
    flashStatus("已创建自定义分类「" + name + "」", "ok");
  });

  var entryJumpHistory = [];

  function entryFullText(ent) {
    var parts = [ent.content || ""];
    if (ent.extra && typeof ent.extra === "object") {
      Object.keys(ent.extra).forEach(function (k) { parts.push(ent.extra[k] || ""); });
    }
    return parts.join("\n");
  }

  function computeEntryRelations(item) {
    var all = data.entries || [];
    var byId = {};
    all.forEach(function (e) { byId[e.id] = e; });

    var linked = [];
    var linkedSet = {};
    (item.links || []).forEach(function (id) {
      if (id !== item.id && byId[id] && !linkedSet[id]) {
        linkedSet[id] = true;
        linked.push(byId[id]);
      }
    });

    var selfText = entryFullText(item);
    var mentioned = [];
    all.forEach(function (other) {
      if (other.id === item.id || linkedSet[other.id]) return;
      var t = (other.title || "").trim();
      if (!t || t.length < 2) return;
      if (selfText.indexOf("@" + t) >= 0 || selfText.indexOf("【" + t + "】") >= 0) {
        mentioned.push(other);
      }
    });

    var backlinks = [];
    var myTitle = (item.title || "").trim();
    all.forEach(function (other) {
      if (other.id === item.id) return;
      var direct = Array.isArray(other.links) && other.links.indexOf(item.id) >= 0;
      var txt = entryFullText(other);
      var ref = myTitle.length >= 2 && (txt.indexOf("@" + myTitle) >= 0 || txt.indexOf("【" + myTitle + "】") >= 0);
      if (direct || ref) {
        backlinks.push({ entry: other, direct: direct, ref: ref });
      }
    });

    var candidates = all.filter(function (other) {
      return other.id !== item.id && !linkedSet[other.id];
    });

    return { linked: linked, mentioned: mentioned, backlinks: backlinks, candidates: candidates };
  }

  function jumpToEntry(targetId, fromId) {
    var target = (data.entries || []).find(function (e) { return e.id === targetId; });
    if (!target) return;
    if (fromId && fromId !== targetId) {
      entryJumpHistory.push(fromId);
      if (entryJumpHistory.length > 20) entryJumpHistory.shift();
    }
    if (activeTab !== "entries") {
      if (typeof window.__wsLoreSwitchSub === "function") window.__wsLoreSwitchSub("entries");
    }
    if (activeFilter !== "all" && (target.category || "") !== activeFilter) {
      activeFilter = "all";
    }
    if (searchQuery.trim()) {
      searchQuery = "";
      if ($("#loreSearch")) $("#loreSearch").value = "";
    }
    selectedId = targetId;
    if (fromId && typeof pinEntryTab === "function") pinEntryTab(fromId);
    if (typeof openEntryTab === "function") openEntryTab(targetId, false);
    renderList(false);
    renderEditor();
    if ($("#loreEditorCol")) $("#loreEditorCol").scrollTop = 0;
  }

  function getEntryTemplate(cat) {
    return ENTRY_TEMPLATES[cat] || ENTRY_TEMPLATES["名词解释"];
  }

  function applyEntryTemplate(item, onSync) {
    if (!item) return;
    var cat = item.category || ENTRY_CATS[0];
    var tpl = ENTRY_TEMPLATES[cat];
    if (!tpl) {
      var sch = getEntrySchema(cat);
      tpl = (sch.fields || []).map(function (f) { return "【" + f.label + "】\n"; }).join("\n") || ENTRY_TEMPLATES["名词解释"];
    }
    var cur = String(item.content || "").trim();
    if (!cur) {
      item.content = tpl;
      item.updated = nowStr();
      if (typeof onSync === "function") onSync(item.content);
      renderList(false);
      persistSoon();
      flashStatus("已套用「" + cat + "」设定模板", "ok");
      return;
    }
    item.content = cur + "\n\n" + tpl;
    item.updated = nowStr();
    if (typeof onSync === "function") onSync(item.content);
    renderList(false);
    persistSoon();
    flashStatus("已在末尾追加「" + cat + "」设定模板", "ok");
  }

  function findMapLinkForEntry(entryId) {
    if (!entryId || !Array.isArray(data.worldMaps)) return null;
    for (var i = 0; i < data.worldMaps.length; i++) {
      var m = data.worldMaps[i];
      var lms = m.landmarks || [];
      for (var j = 0; j < lms.length; j++) {
        if (lms[j].entryId === entryId) return { mapId: m.id, kind: "landmark", id: lms[j].id, label: lms[j].name || m.name || "地图地标" };
      }
      var regs = m.regions || [];
      for (var k = 0; k < regs.length; k++) {
        if (regs[k].entryId === entryId) return { mapId: m.id, kind: "region", id: regs[k].id, label: regs[k].name || m.name || "地图势力" };
      }
    }
    return null;
  }

  function jumpToMapLink(link) {
    if (!link) return;
    if (link.mapId) data.activeMapId = link.mapId;
    if (typeof window.__wsLoreSwitchSub === "function") {
      window.__wsLoreSwitchSub("map");
    }
    if (typeof worldMap !== "undefined" && worldMap && typeof worldMap.focusItem === "function") {
      requestAnimationFrame(function () { worldMap.focusItem(link.kind, link.id); });
    }
  }

  function deleteLoreItem(item, tabOverride) {
    if (!item) return;
    var listKey = tabOverride || activeTab;
    askConfirm("移到回收站？", listKey === "outlines" ? "时间线和大纲共用此节点。删除后两处都会移除，可在设定回收站恢复。" : "删掉后会先在回收站歇着，随时能在顶部「回收站」找回").then(function (ok) {
      if (!ok) return;
      var rels = listKey === "characters"
        ? (data.relations || []).filter(function (r) { return r.from === item.id || r.to === item.id; })
        : [];
      var kind = listKey === "characters" ? "character" : (listKey === "entries" ? "entry" : "outline");
      var recItem = Object.assign({}, item);
      pushTrashRecord(kind, item, rels);
      var tid = data.trash[0] && data.trash[0].id;
      data[listKey] = (data[listKey] || []).filter(function (x) { return x.id !== item.id; });
      if (listKey === "characters") {
        data.relations = (data.relations || []).filter(function (r) { return r.from !== item.id && r.to !== item.id; });
      }
      if (selectedId === item.id) selectedId = "";
      renderList(false);
      renderEditor();
      persistSoon();
      flashStatus("已移到回收站", "ok");
      if (typeof showUndoBar === "function" && tid) {
        showUndoBar("已移入设定回收站", function () {
          data.trash = (data.trash || []).filter(function (t) { return t.id !== tid; });
          data[listKey].push(recItem);
          if (rels.length) data.relations = (data.relations || []).concat(rels);
          selectedId = recItem.id;
          renderList(false); renderEditor(); persistSoon();
          flashStatus("已撤销删除", "ok");
        });
      }
    });
  }

  /* 专注编辑弹窗 */
  /* P0：设定异步拉取序号 —— 晚到的旧响应一律丢弃（切换词条 / 再次查找时） */
  var loreAsyncSeq = 0;    /* 每次 renderEditor 递增：关联项目 / 章节下拉的拉取 */
  var loreAppearSeq = 0;   /* 「查找出场」请求序号 */
  var loreLinkSeq = 0;     /* 关联章节下拉的请求序号 */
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
    var mySeq = ++loreAsyncSeq;
    var edCol = $("#loreEditorCol");
    var form = $("#loreEditorForm");
    if (!edCol || !form) return;
    syncModeContainers();
    if (mapOpen) {
      if (typeof worldMap !== "undefined" && worldMap) worldMap.renderEditor(form, edCol);
      return;
    }
    var list = currentList();
    var item = list.find(function (x) { return x.id === selectedId; });
    if (!item) {
      edCol.classList.remove("open");
      edCol.dataset.lastOpenId = "";
      form.hidden = true;
      form.innerHTML = "";
      return;
    }
    var isNewItem = edCol.dataset.lastOpenId !== (item.id || "");
    edCol.dataset.lastOpenId = item.id || "";
    edCol.classList.add("open");
    form.hidden = false;
    if (isNewItem) {
      edCol.scrollTop = 0;
      requestAnimationFrame(function () { edCol.scrollTop = 0; });
    }
    if (timelineOpen && hasPoint(item)) {
      timeline.pointEditor(item, form);
      return;
    }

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
      var hiColor = item.highlightColor || item.color || COLORS[0];
      var hiSwatches = COLORS.map(function (col) {
        return '<button type="button" class="lf-swatch lf-hi-swatch' + (hiColor === col ? " on" : "") + '" data-hicol="' + col + '" style="background:' + col + '" aria-label="高亮颜色"></button>';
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
        '<div class="lf-hi-box">' +
          '<div class="lf-hi-row"><span>高亮角色球</span><label class="lf-check lf-hi-switch"><input type="checkbox" id="lfHighlight"' + (item.highlight ? " checked" : "") + '></label></div>' +
          '<div class="lf-hi-colors' + (item.highlight ? "" : " is-dim") + '" id="lfHiColors">' +
            hiSwatches +
            '<input type="color" id="lfHiColorPick" class="lf-hi-pick" value="' + esc(hiColor) + '" title="自定义高亮颜色">' +
          '</div>' +
        '</div>' +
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

      if ($("#lfHighlight")) {
        $("#lfHighlight").addEventListener("change", function () {
          item.highlight = !!this.checked;
          if (!item.highlightColor) item.highlightColor = item.color || COLORS[0];
          item.updated = nowStr();
          if ($("#lfHiColors")) $("#lfHiColors").classList.toggle("is-dim", !item.highlight);
          renderList(false);
          persistSoon();
        });
      }
      $$(".lf-hi-swatch", form).forEach(function (sw) {
        sw.addEventListener("click", function () {
          item.highlightColor = sw.dataset.hicol;
          item.highlight = true;
          item.updated = nowStr();
          if ($("#lfHighlight")) $("#lfHighlight").checked = true;
          if ($("#lfHiColors")) $("#lfHiColors").classList.remove("is-dim");
          if ($("#lfHiColorPick")) $("#lfHiColorPick").value = item.highlightColor;
          $$(".lf-hi-swatch", form).forEach(function (x) { x.classList.toggle("on", x === sw); });
          renderList(false);
          persistSoon();
        });
      });
      if ($("#lfHiColorPick")) {
        $("#lfHiColorPick").addEventListener("input", function () {
          item.highlightColor = this.value;
          item.highlight = true;
          item.updated = nowStr();
          if ($("#lfHighlight")) $("#lfHighlight").checked = true;
          if ($("#lfHiColors")) $("#lfHiColors").classList.remove("is-dim");
          $$(".lf-hi-swatch", form).forEach(function (x) { x.classList.toggle("on", x.dataset.hicol === this.value); }.bind(this));
          renderList(false);
          persistSoon();
        });
      }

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
      var curCat = item.category || ENTRY_CATS[0];
      var schema = getEntrySchema(curCat);
      var opts = allEntryCats().map(function (c) {
        return '<option value="' + esc(c) + '"' + (curCat === c ? " selected" : "") + ">" + esc(c) + "</option>";
      }).join("");
      var mapLink = findMapLinkForEntry(item.id);
      var relInfo = computeEntryRelations(item);
      var prevJumpId = entryJumpHistory.length ? entryJumpHistory[entryJumpHistory.length - 1] : "";
      var prevJumpItem = prevJumpId ? (data.entries || []).find(function (e) { return e.id === prevJumpId; }) : null;
      var chipForEntry = function (ent, prefix) {
        var c = ent.category || ENTRY_CATS[0];
        var s = getEntrySchema(c);
        return '<span class="lf-link-chip" style="--chip-accent:' + esc(s.color) + '">' +
          '<button type="button" class="lf-link-go" data-jump-entry="' + esc(ent.id) + '" title="跳转到「' + esc(ent.title || "未命名") + '」">' +
          (prefix ? '<span class="lf-link-pre">' + esc(prefix) + '</span>' : '') + s.icon + ' ' + esc(ent.title || "未命名设定") +
          '</button>' +
          (prefix ? '' : '<button type="button" class="lf-link-del" data-unlink-entry="' + esc(ent.id) + '" title="取消关联">✕</button>') +
          '</span>';
      };
      var candOpts = '<option value="">＋ 选择要关联的其他词条…</option>' + relInfo.candidates.map(function (cEnt) {
        return '<option value="' + esc(cEnt.id) + '">[' + esc(cEnt.category || ENTRY_CATS[0]) + '] ' + esc(cEnt.title || "未命名设定") + '</option>';
      }).join("");
      form.innerHTML =
        '<div class="lf-head"><div><div class="lore-kicker">' + esc(schema.kicker) + '</div><h3>' + schema.icon + ' ' + esc(curCat) + ' · 词条</h3></div><div class="lf-head-ops">' +
        (prevJumpItem ? '<button type="button" class="lf-expand-btn" id="btnEntryBack" title="返回上一个词条">← ' + esc((prevJumpItem.title || "上一词条").slice(0, 8)) + '</button>' : '') +
        (mapLink ? '<button type="button" class="lf-expand-btn" id="btnEntryMapJump" title="跳转到世界地图对应位置">🗺 地图定位</button>' : '') +
        '<button type="button" class="lf-close" id="btnLoreCloseEditor" title="收起详情">✕</button></div></div>' +
        '<div class="lf-field"><label>词条名称</label><input id="lfTitle" value="' + esc(item.title || "") + '" placeholder="设定标题"></div>' +
        '<div class="lf-grid">' +
          '<div class="lf-field"><label>分类（切换改变下方专属菜单）</label><select id="lfCat">' + opts + "</select></div>" +
          '<div class="lf-field"><label>性质</label><select id="lfSource"><option value="canon"' + (item.sourceType !== "fanon" ? " selected" : "") + '>原作考据</option><option value="fanon"' + (item.sourceType === "fanon" ? " selected" : "") + ">本篇私设</option></select></div>" +
        "</div>" +
        renderEntryTypeFields(item, schema) +
        '<div class="lf-link-box">' +
          '<div class="lf-label-row"><label>🔗 词条联动与反向引用</label><span class="lore-status">支持 @词条名 自动识别</span></div>' +
          '<div class="lf-link-add-row"><select id="lfEntryLinkAdd">' + candOpts + '</select></div>' +
          (relInfo.linked.length ? '<div class="lf-link-group"><span class="lf-link-lab">主动关联</span><div class="lf-link-chips">' + relInfo.linked.map(function (x) { return chipForEntry(x, ""); }).join("") + '</div></div>' : '') +
          (relInfo.mentioned.length ? '<div class="lf-link-group"><span class="lf-link-lab">正文提及</span><div class="lf-link-chips">' + relInfo.mentioned.map(function (x) { return chipForEntry(x, "@"); }).join("") + '</div></div>' : '') +
          (relInfo.backlinks.length ? '<div class="lf-link-group"><span class="lf-link-lab">反向引用（被以下词条提及）</span><div class="lf-link-chips">' + relInfo.backlinks.map(function (b) { return chipForEntry(b.entry, "←"); }).join("") + '</div></div>' : '') +
          ((!relInfo.linked.length && !relInfo.mentioned.length && !relInfo.backlinks.length) ? '<div class="lore-status" style="margin-top:4px">暂未与其他词条联动，可在上方下拉选择，或在正文里写 @词条名</div>' : '') +
        '</div>' +
        '<div class="lf-field"><label>标签（空格分隔）</label><input id="lfTags" value="' + esc((item.tags || []).join(" ")) + '" placeholder="关键词"></div>' +
        '<div class="lf-grid">' +
          '<label class="lf-check"><input type="checkbox" id="lfPinned"' + (item.pinned ? " checked" : "") + '> ★ 置顶为常用设定</label>' +
          '<label class="lf-check"><input type="checkbox" id="lfHighlightInText"' + (item.highlightInText !== false ? " checked" : "") + '> ✨ 连载正文标出名称</label>' +
        '</div>' +
        '<div class="lf-field"><label>退场章节（选填，该章之后不再于正文标出与提及）</label><input id="lfRetireChapter" value="' + esc(item.retireChapter || "") + '" placeholder="如：第 24 章 或 章节标题关键词"></div>' +
        '<div class="lf-field"><div class="lf-label-row"><label>详细补充 / 正文</label><div style="display:flex;gap:6px"><button type="button" class="lf-expand-btn" id="btnEntryTpl">套用「' + esc(curCat) + '」模板</button><button type="button" class="lf-expand-btn" data-focus-field="content">专注编辑</button></div></div><textarea id="lfContent" style="min-height:170px" placeholder="记录更细致的设定细节、剧情关联或备忘…支持写 @词条名 自动联动">' + esc(item.content || "") + "</textarea></div>" +
        '<div class="lf-field lf-appear" id="lfAppearBox"><div class="lf-label-row"><label>出场位置（反查章节）</label><button type="button" class="lf-expand-btn" id="btnLoreAppear">查找出场</button></div><div class="lf-appear-list" id="lfAppearList"></div></div>' +
        '<div class="lf-foot"><span class="lore-status">更新于 ' + esc(item.updated || nowStr()) + '</span><button class="btn ghost danger" id="btnLoreDel">删除词条</button></div>';

      if ($("#btnEntryBack") && prevJumpItem) {
        $("#btnEntryBack").addEventListener("click", function () {
          var backId = entryJumpHistory.pop();
          if (backId) jumpToEntry(backId, "");
        });
      }
      if ($("#btnEntryMapJump") && mapLink) {
        $("#btnEntryMapJump").addEventListener("click", function () { jumpToMapLink(mapLink); });
      }
      if ($("#lfEntryLinkAdd")) {
        $("#lfEntryLinkAdd").addEventListener("change", function () {
          var targetId = this.value;
          if (!targetId) return;
          if (!Array.isArray(item.links)) item.links = [];
          if (item.links.indexOf(targetId) < 0) item.links.push(targetId);
          item.updated = nowStr();
          renderList(false);
          renderEditor();
          persistSoon();
        });
      }
      $$("[data-jump-entry]", form).forEach(function (btn) {
        btn.addEventListener("click", function () {
          jumpToEntry(btn.dataset.jumpEntry, item.id);
        });
      });
      $$("[data-unlink-entry]", form).forEach(function (btn) {
        btn.addEventListener("click", function () {
          var rm = btn.dataset.unlinkEntry;
          item.links = (item.links || []).filter(function (id) { return id !== rm; });
          item.updated = nowStr();
          renderList(false);
          renderEditor();
          persistSoon();
        });
      });
      if ($("#btnEntryTpl")) {
        $("#btnEntryTpl").addEventListener("click", function () {
          applyEntryTemplate(item, function (val) {
            if ($("#lfContent")) $("#lfContent").value = val;
          });
        });
      }
      $$("[data-extra-key]", form).forEach(function (inp) {
        var evt = inp.tagName === "SELECT" ? "change" : "input";
        inp.addEventListener(evt, function () {
          if (!item.extra || typeof item.extra !== "object") item.extra = {};
          item.extra[inp.dataset.extraKey] = inp.value;
          item.updated = nowStr();
          if (typeof pinEntryTab === "function") pinEntryTab(item.id);
          renderList(false);
          persistSoon();
        });
      });

      /* 自定义字段管理绑定 */
      if ($("#btnManageCatFields")) {
        $("#btnManageCatFields").addEventListener("click", function () {
          fieldMgrOpen = !fieldMgrOpen;
          renderEditor();
        });
      }
      $$("[data-toggle-builtin]", form).forEach(function (btn) {
        btn.addEventListener("click", function () {
          var cfg = ensureEntryConfig();
          var arr = cfg.hiddenFields[curCat] || [];
          var k = btn.dataset.toggleBuiltin;
          var idx = arr.indexOf(k);
          if (idx >= 0) arr.splice(idx, 1); else arr.push(k);
          cfg.hiddenFields[curCat] = arr;
          persistSoon();
          renderEditor();
        });
      });
      $$("[data-cf-act][data-cf-i]", form).forEach(function (btn) {
        btn.addEventListener("click", function () {
          var cfg = ensureEntryConfig();
          var arr = cfg.customFields[curCat] || [];
          var i = Number(btn.dataset.cfI);
          var act = btn.dataset.cfAct;
          if (!arr[i]) return;
          if (act === "up" && i > 0) { var x1 = arr[i - 1]; arr[i - 1] = arr[i]; arr[i] = x1; }
          else if (act === "down" && i < arr.length - 1) { var x2 = arr[i + 1]; arr[i + 1] = arr[i]; arr[i] = x2; }
          else if (act === "del") { arr.splice(i, 1); }
          cfg.customFields[curCat] = arr;
          persistSoon();
          renderEditor();
        });
      });
      if ($("#btnCfAdd")) {
        $("#btnCfAdd").addEventListener("click", function () {
          var lbl = ($("#cfNewLabel") && $("#cfNewLabel").value || "").trim();
          if (!lbl) { if ($("#cfNewLabel")) $("#cfNewLabel").focus(); return; }
          var tp = ($("#cfNewType") && $("#cfNewType").value) || "text";
          var cfg = ensureEntryConfig();
          if (!Array.isArray(cfg.customFields[curCat])) cfg.customFields[curCat] = [];
          cfg.customFields[curCat].push({
            key: "cf_" + Date.now().toString(36),
            label: lbl,
            type: tp,
            rows: 2,
            placeholder: "填写" + lbl + "…"
          });
          persistSoon();
          renderEditor();
        });
      }

      /* 力量体系：境界阶梯绑定 */
      if ($("#btnTierAdd")) {
        $("#btnTierAdd").addEventListener("click", function () {
          if (!item.extra || typeof item.extra !== "object") item.extra = {};
          if (!Array.isArray(item.extra.tiers)) item.extra.tiers = [];
          item.extra.tiers.push({ name: "第" + (item.extra.tiers.length + 1) + "阶", life: "", look: "", power: "", cost: "" });
          item.updated = nowStr();
          renderList(false); renderEditor(); persistSoon();
        });
      }
      if ($("#btnTierImport")) {
        $("#btnTierImport").addEventListener("click", function () {
          if (!item.extra || typeof item.extra !== "object") item.extra = {};
          var raw = String(item.extra.powerTiers || "");
          var parts = raw.split(/\n|→|->|、|,|，/).map(function (s) { return s.trim(); }).filter(Boolean);
          if (!parts.length) return;
          item.extra.tiers = parts.map(function (nm) { return { name: nm, life: "", look: "", power: "", cost: "" }; });
          item.updated = nowStr();
          renderList(false); renderEditor(); persistSoon();
        });
      }
      if ($("#btnTierCompare")) {
        $("#btnTierCompare").addEventListener("click", function () {
          tierCompareOn = !tierCompareOn;
          renderEditor();
        });
      }
      if ($("#lfTierCmpA")) $("#lfTierCmpA").addEventListener("change", function () { tierCmpA = Number(this.value) || 0; renderEditor(); });
      if ($("#lfTierCmpB")) $("#lfTierCmpB").addEventListener("change", function () { tierCmpB = Number(this.value) || 0; renderEditor(); });
      $$("[data-tk][data-ti]", form).forEach(function (inp) {
        inp.addEventListener("input", function () {
          var ti = Number(inp.dataset.ti);
          var tk = inp.dataset.tk;
          if (!item.extra || !Array.isArray(item.extra.tiers) || !item.extra.tiers[ti]) return;
          item.extra.tiers[ti][tk] = inp.value;
          item.updated = nowStr();
          if (tk === "name") renderList(false);
          persistSoon();
        });
      });
      $$("[data-tact][data-ti]", form).forEach(function (btn) {
        btn.addEventListener("click", function () {
          var ti = Number(btn.dataset.ti);
          var act = btn.dataset.tact;
          var arr = item.extra && item.extra.tiers;
          if (!Array.isArray(arr) || !arr[ti]) return;
          if (act === "up" && ti > 0) { var t1 = arr[ti - 1]; arr[ti - 1] = arr[ti]; arr[ti] = t1; }
          else if (act === "down" && ti < arr.length - 1) { var t2 = arr[ti + 1]; arr[ti + 1] = arr[ti]; arr[ti] = t2; }
          else if (act === "del") { arr.splice(ti, 1); }
          item.updated = nowStr();
          renderList(false); renderEditor(); persistSoon();
        });
      });

      /* 势力组织：徽章与成员联动绑定 */
      $$("[data-emblem]", form).forEach(function (btn) {
        btn.addEventListener("click", function () {
          if (!item.extra || typeof item.extra !== "object") item.extra = {};
          item.extra.orgEmblem = btn.dataset.emblem || "";
          item.updated = nowStr();
          renderList(false); renderEditor(); persistSoon();
        });
      });
      if ($("#lfOrgAddMember")) {
        $("#lfOrgAddMember").addEventListener("change", function () {
          var cid = this.value;
          if (!cid) return;
          if (!item.extra || typeof item.extra !== "object") item.extra = {};
          if (!Array.isArray(item.extra.orgMembers)) item.extra.orgMembers = [];
          if (item.extra.orgMembers.indexOf(cid) < 0) item.extra.orgMembers.push(cid);
          item.updated = nowStr();
          renderEditor(); persistSoon();
        });
      }
      $$("[data-rm-member]", form).forEach(function (btn) {
        btn.addEventListener("click", function () {
          var cid = btn.dataset.rmMember;
          if (!item.extra || !Array.isArray(item.extra.orgMembers)) return;
          item.extra.orgMembers = item.extra.orgMembers.filter(function (x) { return x !== cid; });
          item.updated = nowStr();
          renderEditor(); persistSoon();
        });
      });
      $$("[data-jump-char]", form).forEach(function (btn) {
        btn.addEventListener("click", function () {
          var cid = btn.dataset.jumpChar;
          if (!cid) return;
          if (typeof window.__wsLoreSwitchSub === "function") window.__wsLoreSwitchSub("chars");
          selectedId = cid;
          renderList(false); renderEditor();
        });
      });

      /* 历史年表：故事时间线双向打通 */
      if ($("#lfEraLinkTl")) {
        $("#lfEraLinkTl").addEventListener("change", function () {
          if (!this.value) return;
          if (!item.extra || typeof item.extra !== "object") item.extra = {};
          item.extra.timelineId = this.value;
          item.updated = nowStr();
          renderEditor(); persistSoon();
        });
      }
      if ($("#btnEraPushTl")) {
        $("#btnEraPushTl").addEventListener("click", function () {
          if (!item.extra || typeof item.extra !== "object") item.extra = {};
          var node = {
            id: uid("o"),
            volume: item.extra.eraTime || "历史年表",
            title: item.title || "历史事件",
            status: "idea",
            tone: "setup",
            foreshadow: "",
            resolved: false,
            notes: [item.extra.eraActors ? ("涉事方：" + item.extra.eraActors) : "", item.extra.eraImpact || "", item.content || ""].filter(Boolean).join("\n\n"),
            updated: nowStr()
          };
          if (typeof timeline !== "undefined" && timeline && typeof timeline.place === "function") {
            timeline.place(node);
          }
          data.outlines.push(node);
          item.extra.timelineId = node.id;
          item.updated = nowStr();
          renderEditor(); persistSoon();
          flashStatus("已推送至故事时间线", "ok");
        });
      }
      if ($("#btnEraUnlinkTl")) {
        $("#btnEraUnlinkTl").addEventListener("click", function () {
          if (item.extra) delete item.extra.timelineId;
          item.updated = nowStr();
          renderEditor(); persistSoon();
        });
      }
      if ($("#btnEraJumpTl")) {
        $("#btnEraJumpTl").addEventListener("click", function () {
          var tlId = item.extra && item.extra.timelineId;
          if (!tlId) return;
          if (typeof window.__wsLoreSwitchSub === "function") window.__wsLoreSwitchSub("timeline");
          selectedId = tlId;
          if (typeof timeline !== "undefined" && timeline && typeof timeline.locate === "function") {
            requestAnimationFrame(function () { timeline.locate(tlId, true); });
          }
          renderList(false); renderEditor();
        });
      }
      $("#lfTitle").addEventListener("input", function () { item.title = this.value; item.updated = nowStr(); if (typeof pinEntryTab === "function") pinEntryTab(item.id); renderList(false); persistSoon(); });
      $("#lfCat").addEventListener("change", function () {
        item.category = this.value;
        item.updated = nowStr();
        if (typeof pinEntryTab === "function") pinEntryTab(item.id);
        renderList(false);
        renderEditor();
        persistSoon();
      });
      $("#lfSource").addEventListener("change", function () { item.sourceType = this.value; item.updated = nowStr(); if (typeof pinEntryTab === "function") pinEntryTab(item.id); renderList(false); persistSoon(); });
      $("#lfTags").addEventListener("input", function () { item.tags = parseTags(this.value); item.updated = nowStr(); if (typeof pinEntryTab === "function") pinEntryTab(item.id); renderList(false); persistSoon(); });
      $("#lfPinned").addEventListener("change", function () { item.pinned = this.checked; item.updated = nowStr(); if (typeof pinEntryTab === "function") pinEntryTab(item.id); renderList(false); persistSoon(); });
      if ($("#lfHighlightInText")) $("#lfHighlightInText").addEventListener("change", function () { item.highlightInText = this.checked; item.updated = nowStr(); if (typeof pinEntryTab === "function") pinEntryTab(item.id); persistSoon(); });
      if ($("#lfRetireChapter")) $("#lfRetireChapter").addEventListener("input", function () { item.retireChapter = this.value; item.updated = nowStr(); if (typeof pinEntryTab === "function") pinEntryTab(item.id); persistSoon(); });
      $("#lfContent").addEventListener("input", function () { item.content = this.value; item.updated = nowStr(); if (typeof pinEntryTab === "function") pinEntryTab(item.id); renderList(false); persistSoon(); });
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

      if (timelineOpen) timeline.editor(item, form);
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
        if (listEl) listEl.innerHTML = '<div class="ws-skel"><i class="ws-skel-line" style="width:76%"></i><i class="ws-skel-line" style="width:92%"></i><i class="ws-skel-line" style="width:64%"></i></div>';
        var askSeq = ++loreAppearSeq;
        window.WSAPI.loreAppearances(q).then(function (r) {
          if (askSeq !== loreAppearSeq) return;          /* 过期响应：又点了一次查找 */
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
        if (mySeq !== loreAsyncSeq) return;            /* 已经切到别的词条：丢弃过期响应 */
        var items = (r && r.items) || [];
        selP.innerHTML = '<option value="">不关联</option>' + items.map(function (p) {
          return '<option value="' + esc(p.dir) + '">' + esc(p.title || p.dir) + '</option>';
        }).join("");
        selP.value = item.projectDir || "";
        function loadChaps(dir, wantFile) {
          if (!dir) { selC.innerHTML = '<option value="">选择章节…</option>'; return; }
          var lseq = ++loreLinkSeq;
          window.WSAPI.project(dir).then(function (pr) {
            if (lseq !== loreLinkSeq) return;          /* 过期响应：又换了项目 */
            var files = pr.files || [], names = pr.chapters || [];
            selC.innerHTML = '<option value="">选择章节…</option>' + files.map(function (f, i) {
              return '<option value="' + esc(f) + '">' + esc(names[i] || f) + '</option>';
            }).join("");
            selC.value = wantFile || item.chapterFile || "";
          }).catch(wsCatch("lore"));
        }
        loadChaps(item.projectDir, item.chapterFile);
        selP.addEventListener("change", function () { item.projectDir = selP.value; item.chapterFile = ""; item.chapterName = ""; item.updated = nowStr(); loadChaps(item.projectDir, ""); if (timelineOpen) renderList(false); persistSoon(); });
        selC.addEventListener("change", function () {
          item.chapterFile = selC.value;
          item.chapterName = selC.options[selC.selectedIndex] ? selC.options[selC.selectedIndex].textContent : "";
          item.updated = nowStr(); if (timelineOpen) renderList(false); persistSoon();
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
        deleteLoreItem(item, activeTab);
      });
    }
  }

  function createItem(placement) {
    if (timelineOpen && !(placement && placement.outline)) {
      timeline.newPoint(placement);
      return;
    }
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
      var catsAll = allEntryCats();
      var reqCat = placement && placement.category && catsAll.indexOf(placement.category) >= 0 ? placement.category : "";
      var cat = reqCat || (catsAll.indexOf(activeFilter) >= 0 ? activeFilter : catsAll[0]);
      item = {
        id: uid("e"),
        title: "新" + cat + " " + (data.entries.length + 1),
        category: cat, sourceType: activeFilter === "__fanon" ? "fanon" : "canon",
        pinned: activeFilter === "__pinned", tags: [], content: "", updated: nowStr()
      };
      data.entries.unshift(item);
    } else {
      var initFore = activeFilter === "unresolved" ? "待补充伏笔" : (activeFilter === "resolved" ? "已回收伏笔" : "");
      var initResolved = activeFilter === "resolved";
      var initTone = activeFilter.indexOf("tone:") === 0 ? activeFilter.slice(5) : "setup";
      item = {
        id: uid("o"),
        volume: "第一卷",
        title: "大纲节点 " + (data.outlines.length + 1),
        status: "idea", tone: initTone, foreshadow: initFore, resolved: initResolved, notes: "", updated: nowStr()
      };
      if (!timelineOpen && activeFilter === "__draft") {
        activeFilter = "all";
      }
      if (timelineOpen) {
        activeFilter = "all";
        searchQuery = "";
        $("#loreSearch").value = "";
        timeline.place(item, placement);
      }
      data.outlines.push(item);
    }
    selectedId = item.id;
    if (activeTab === "entries" && typeof openEntryTab === "function") openEntryTab(item.id, true);
    renderList(false);
    renderEditor();
    persistSoon();
    if (timelineOpen) timeline.locate(item.id, false);
    var firstInput = timelineOpen ? $("#lfTitle") : $("#loreEditorForm input:not([type=file])");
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
        var pendingMarks = null;
        if (importMode === "merge") {
          try { pendingMarks = readImportedChronicle(text); } catch (e) { pendingMarks = null; }
        }
        window.WSAPI.importLore(text, importMode).then(function (r) {
          if (!r || !r.ok) throw new Error((r && r.error) || "导入失败");
          adoptLoreDoc(r.lore || {});
          if (pendingMarks) {
            try { mergeChronicle(pendingMarks, data); } catch (e) { flashStatus("时间线未能合并：" + e.message, "warn"); }
            persistSoon();
          }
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
            data.chronicle = inc.chronicle || makeChronicle();
            if (inc.name) data.name = String(inc.name).slice(0, 60);
          } else {
            try { mergeChronicle(inc.chronicle, data); } catch (e) { flashStatus("时间线未能合并：" + e.message, "warn"); }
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

  var lastLoreSubTab = "";
  function switchTab(tab) {
    tab = tab || "characters";
    var changed = (tab !== lastLoreSubTab);
    lastLoreSubTab = tab;
    timelineOpen = tab === "timeline";
    mapOpen = tab === "map";
    activeTab = (timelineOpen || mapOpen) ? "outlines" : tab;
    if (timelineOpen || mapOpen) {
      searchQuery = "";
      if ($("#loreSearch")) $("#loreSearch").value = "";
    }
    activeFilter = (activeTab === "outlines" && !timelineOpen && !mapOpen) ? "__draft" : "all";
    selectedId = "";
    $$(".lore-tab", $("#loreTabs")).forEach(function (x) { x.classList.toggle("on", x.dataset.ltab === tab); });
    $$(".lore-subitem", $("#loreRailSub")).forEach(function (x) { x.classList.toggle("on", x.dataset.lsub === tab); });
    try { localStorage.setItem("ws.loreLastSub", tab); } catch (err) {}
    renderList(true);
    renderEditor();
    if (changed && document.body.dataset.mode === "lore") {
      var lb = $("#view-lore .lore-body");
      if (lb) {
        lb.classList.remove("sub-enter");
        void lb.offsetWidth;
        lb.classList.add("sub-enter");
      }
    }
  }

  /* 事件绑定 */
  if ($("#loreTabs")) {
    $("#loreTabs").addEventListener("click", function (e) {
      var btn = e.target.closest("[data-ltab]");
      if (!btn) return;
      switchTab(btn.dataset.ltab);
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
  if ($("#btnLgExport")) {
    $("#btnLgExport").addEventListener("click", function () {
      if (typeof exportGraphPng === "function") exportGraphPng();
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
      var chCopy = Object.assign({}, ch);
      pushTrashRecord("character", ch, rels);
      var tid = data.trash[0] && data.trash[0].id;
      data.characters = (data.characters || []).filter(function (x) { return x.id !== id; });
      data.relations = (data.relations || []).filter(function (r) { return r.from !== id && r.to !== id; });
      if (selectedId === id) selectedId = "";
      if (hoverNodeId === id) hoverNodeId = "";
      data.updated = nowStr();
      renderList(false);
      renderEditor();
      persistSoon();
      flashStatus("已移到回收站", "ok");
      if (typeof showUndoBar === "function" && tid) {
        showUndoBar("已删除角色「" + (chCopy.name || "未命名") + "」", function () {
          data.trash = (data.trash || []).filter(function (t) { return t.id !== tid; });
          data.characters.push(chCopy);
          if (rels.length) data.relations = (data.relations || []).concat(rels);
          selectedId = chCopy.id;
          renderList(false); renderEditor(); persistSoon();
          flashStatus("已撤销删除", "ok");
        });
      }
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
        if (selectedId !== cid) {
          selectedId = cid;
          $$(".lg-node", $("#loreGraphNodes")).forEach(function (x) {
            x.classList.toggle("on", x.dataset.lid === cid);
          });
        }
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
        var nx = Math.max(-40, Math.min(140, graphDrag.ogx + dxPct));
        var ny = Math.max(-40, Math.min(140, graphDrag.ogy + dyPct));
        var snapX = null, snapY = null, bestDx = 1.25, bestDy = 1.25;
        if (!e.altKey) {
          var candX = [50], candY = [50];
          (data.characters || []).forEach(function (oc) {
            if (oc.id !== graphDrag.id && typeof oc.gx === "number") { candX.push(oc.gx); candY.push(oc.gy); }
          });
          candX.forEach(function (cx) { var d = Math.abs(nx - cx); if (d < bestDx) { bestDx = d; snapX = cx; } });
          candY.forEach(function (cy) { var d = Math.abs(ny - cy); if (d < bestDy) { bestDy = d; snapY = cy; } });
          if (snapX !== null) nx = snapX;
          if (snapY !== null) ny = snapY;
        }
        graphSnapGuide = (snapX !== null || snapY !== null) ? { x: snapX, y: snapY } : null;
        graphDrag.ch.gx = nx;
        graphDrag.ch.gy = ny;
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
        graphSnapGuide = null;
        $$(".lg-node.dragging", $("#loreGraphNodes")).forEach(function (x) { x.classList.remove("dragging"); });
        if (moved) {
          renderGraph();
          persistSoon();
        }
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
        var charObj = charById(cid);
        if (!charObj) return;
        openMenu([
          { type: "slider", label: "角色球大小", min: 0.65, max: 1.75, step: 0.05, value: Number(charObj.size) || 1,
            format: function (v) { return v.toFixed(2).replace(/\.?0+$/, "") + "×"; },
            onInput: function (v) {
              charObj.size = v;
              node.style.setProperty("--node-scale", String(v));
            },
            onChange: function (v) {
              charObj.size = v;
              charObj.updated = nowStr();
              renderGraph();
              persistSoon();
            } },
          { sep: true },
          { label: charObj.highlight ? "取消高亮角色球" : "★ 高亮角色球", act: function () {
            charObj.highlight = !charObj.highlight;
            if (charObj.highlight && !charObj.highlightColor) charObj.highlightColor = charObj.color || COLORS[0];
            charObj.updated = nowStr();
            renderGraph();
            if (selectedId === cid) renderEditor();
            persistSoon();
          } },
          { label: "编辑角色", act: function () {
            selectedId = cid;
            renderGraph();
            renderEditor();
            if ($("#loreEditorCol")) $("#loreEditorCol").scrollTop = 0;
            var inp = $("#lfName");
            if (inp) { try { inp.focus({ preventScroll: true }); } catch (err) { inp.focus(); } inp.select(); }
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
        if ($("#loreEditorCol")) $("#loreEditorCol").scrollTop = 0;
        var inp2 = $("#lfName");
        if (inp2) { try { inp2.focus({ preventScroll: true }); } catch (err) { inp2.focus(); } inp2.select(); }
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
    var relBtn = e.target.closest("[data-lrel]");
    if (relBtn) {
      activeRelType = relBtn.dataset.lrel || "all";
      renderList(false);
      return;
    }
    var btn = e.target.closest("[data-lf]");
    if (!btn) return;
    activeFilter = btn.dataset.lf;
    renderList(false);   /* 切筛选不重播入场动画 */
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
          if (ent) { ent.pinned = !ent.pinned; ent.updated = nowStr(); renderList(false); if (selectedId === lid) renderEditor(); persistSoon(); }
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
        if (lop === "menu") {
          var entM = data.entries.find(function (x) { return x.id === lid; });
          if (entM && typeof openMenu === "function") {
            openMenu(buildEntryMenuItems(entM), { anchor: op, placement: "down" });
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
      if (activeTab === "entries" && typeof openEntryTab === "function") openEntryTab(selectedId, false);
      $$(".lore-card", $("#loreList")).forEach(function (x) { x.classList.toggle("on", x === card); });
      renderEditor();
    });

    $("#loreList").addEventListener("dblclick", function (e) {
      if (activeTab !== "entries") return;
      if (e.target.closest("[data-lop]")) return;
      var card = e.target.closest(".lore-card.kind-entry");
      if (!card) return;
      var lid = card.dataset.lid || "";
      if (!lid) return;
      selectedId = lid;
      if (typeof openEntryTab === "function") openEntryTab(lid, true);
      renderList(false);
      renderEditor();
    });

    var tabBar = $("#loreEntryTabs");
    if (tabBar) {
      tabBar.addEventListener("click", function (e) {
        var closeBtn = e.target.closest("[data-etab-close]");
        if (closeBtn) {
          e.stopPropagation();
          if (typeof closeEntryTab === "function") closeEntryTab(closeBtn.dataset.etabClose);
          return;
        }
        var tab = e.target.closest(".let-tab[data-etab]");
        if (!tab) return;
        var tid = tab.dataset.etab;
        if (!tid || selectedId === tid) return;
        selectedId = tid;
        renderEntryTabs();
        renderList(false);
        renderEditor();
      });
      tabBar.addEventListener("dblclick", function (e) {
        var tab = e.target.closest(".let-tab[data-etab]");
        if (!tab) return;
        if (typeof pinEntryTab === "function") pinEntryTab(tab.dataset.etab);
      });
      tabBar.addEventListener("auxclick", function (e) {
        if (e.button !== 1) return;
        var tab = e.target.closest(".let-tab[data-etab]");
        if (!tab) return;
        e.preventDefault();
        if (typeof closeEntryTab === "function") closeEntryTab(tab.dataset.etab);
      });
      tabBar.addEventListener("wheel", function (e) {
        if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
          tabBar.scrollLeft += e.deltaY;
        }
      }, { passive: true });
      tabBar.addEventListener("contextmenu", function (e) {
        var tab = e.target.closest(".let-tab[data-etab]");
        if (!tab || typeof openMenu !== "function") return;
        e.preventDefault();
        e.stopPropagation();
        var tid = tab.dataset.etab;
        var tObj = entryTabs.find(function (x) { return x.id === tid; });
        openMenu([
          {
            id: "etab-pin",
            label: (tObj && tObj.pinned) ? "取消固定（转为预览态）" : "固定标签页",
            act: function () {
              if (!tObj) return;
              tObj.pinned = !tObj.pinned;
              renderEntryTabs();
            }
          },
          {
            id: "etab-close",
            label: "关闭此标签",
            act: function () { if (typeof closeEntryTab === "function") closeEntryTab(tid); }
          },
          {
            id: "etab-close-other",
            label: "关闭其他标签",
            disabled: entryTabs.length <= 1,
            act: function () {
              entryTabs = entryTabs.filter(function (x) { return x.id === tid; });
              selectedId = tid;
              renderEntryTabs(); renderList(false); renderEditor();
            }
          },
          {
            id: "etab-close-all",
            label: "关闭全部标签",
            act: function () {
              entryTabs = [];
              selectedId = "";
              renderEntryTabs(); renderList(false); renderEditor();
            }
          }
        ], { x: e.clientX, y: e.clientY });
      });
    }

    function buildEntryMenuItems(ent) {
      var cat = ent.category || ENTRY_CATS[0];
      var isFanon = ent.sourceType === "fanon";
      var mapLink = typeof findMapLinkForEntry === "function" ? findMapLinkForEntry(ent.id) : null;
      var items = [
        {
          id: "entry-edit",
          label: "编辑「" + (ent.title || "未命名设定").slice(0, 14) + "」",
          hint: cat,
          act: function () {
            selectedId = ent.id;
            renderList(false);
            renderEditor();
            var inp = $("#lfTitle");
            if (inp) { inp.focus(); inp.select(); }
          }
        },
        {
          id: "entry-pin",
          label: ent.pinned ? "取消置顶" : "★ 置顶为常用设定",
          act: function () {
            ent.pinned = !ent.pinned;
            ent.updated = nowStr();
            renderList(false);
            if (selectedId === ent.id) renderEditor();
            persistSoon();
            flashStatus(ent.pinned ? "已置顶常用设定" : "已取消置顶", "ok");
          }
        },
        {
          id: "entry-source",
          label: isFanon ? "切换为「原作考据」" : "切换为「本篇私设」",
          act: function () {
            ent.sourceType = isFanon ? "canon" : "fanon";
            ent.updated = nowStr();
            renderList(false);
            if (selectedId === ent.id) renderEditor();
            persistSoon();
          }
        },
        {
          id: "entry-tpl",
          label: "套用「" + cat + "」设定模板",
          act: function () {
            selectedId = ent.id;
            renderList(false);
            renderEditor();
            if (typeof applyEntryTemplate === "function") {
              applyEntryTemplate(ent, function (val) {
                if ($("#lfContent")) $("#lfContent").value = val;
              });
            }
          }
        }
      ];
      if (mapLink && typeof jumpToMapLink === "function") {
        items.push({
          id: "entry-map",
          label: "🗺 在世界地图中定位",
          hint: mapLink.label,
          act: function () { jumpToMapLink(mapLink); }
        });
      }
      items.push({ sep: true });
      allEntryCats().forEach(function (c) {
        if (c === cat) return;
        items.push({
          id: "entry-cat-" + c,
          label: "移至分类：" + c,
          act: function () {
            ent.category = c;
            ent.updated = nowStr();
            renderList(false);
            if (selectedId === ent.id) renderEditor();
            persistSoon();
            flashStatus("已移至「" + c + "」", "ok");
          }
        });
      });
      items.push(
        { sep: true },
        {
          id: "entry-copy",
          label: "复制词条引用",
          act: function () {
            var txt = "【" + (ent.title || "") + "】" + (ent.content ? ("\n" + ent.content) : "");
            if (navigator.clipboard && navigator.clipboard.writeText) {
              navigator.clipboard.writeText(txt).catch(wsCatch("lore.copy"));
            }
            flashStatus("已复制「" + (ent.title || "词条") + "」到剪贴板", "ok");
          }
        },
        {
          id: "entry-mention",
          label: "复制 @提及标签",
          hint: "@" + (ent.title || "").slice(0, 8),
          act: function () {
            var tag = "@" + (ent.title || "设定");
            if (navigator.clipboard && navigator.clipboard.writeText) {
              navigator.clipboard.writeText(tag).catch(wsCatch("lore.mention"));
            }
            flashStatus("已复制 " + tag, "ok");
          }
        },
        {
          id: "entry-dup",
          label: "创建词条副本",
          act: function () {
            var copy = Object.assign({}, ent, {
              id: uid("e"),
              title: (ent.title || "设定") + " (副本)",
              tags: (ent.tags || []).slice(),
              updated: nowStr()
            });
            var idx = data.entries.findIndex(function (x) { return x.id === ent.id; });
            if (idx >= 0) data.entries.splice(idx + 1, 0, copy);
            else data.entries.unshift(copy);
            selectedId = copy.id;
            renderList(false);
            renderEditor();
            persistSoon();
            flashStatus("已创建词条副本", "ok");
          }
        },
        {
          id: "entry-appear",
          label: "查找正文出场位置",
          act: function () {
            selectedId = ent.id;
            renderList(false);
            renderEditor();
            if ($("#btnLoreAppear")) $("#btnLoreAppear").click();
          }
        },
        { sep: true },
        {
          id: "entry-del",
          label: "删除词条（移入回收站）",
          danger: true,
          act: function () {
            if (typeof deleteLoreItem === "function") deleteLoreItem(ent, "entries");
          }
        }
      );
      return items;
    }

    $("#loreList").addEventListener("contextmenu", function (e) {
      if (typeof openMenu !== "function") return;
      if (activeTab === "outlines" && activeFilter === "__draft") return;
      var card = e.target.closest(".lore-card");
      e.preventDefault();
      e.stopPropagation();

      if (card) {
        var lid = card.dataset.lid || "";
        if (activeTab === "entries") {
          var ent = data.entries.find(function (x) { return x.id === lid; });
          if (ent) openMenu(buildEntryMenuItems(ent), { x: e.clientX, y: e.clientY });
          return;
        }
        if (activeTab === "characters") {
          var ch = data.characters.find(function (x) { return x.id === lid; });
          if (!ch) return;
          openMenu([
            {
              id: "char-edit",
              label: "编辑角色卡「" + (ch.name || "未命名").slice(0, 12) + "」",
              act: function () { selectedId = ch.id; renderList(false); renderEditor(); }
            },
            {
              id: "char-dup",
              label: "创建角色副本",
              act: function () {
                var cp = Object.assign({}, ch, {
                  id: uid("c"),
                  name: (ch.name || "角色") + " (副本)",
                  tags: (ch.tags || []).slice(),
                  gx: Math.min(88, (ch.gx || 40) + 6),
                  gy: Math.min(88, (ch.gy || 40) + 6),
                  updated: nowStr()
                });
                data.characters.unshift(cp);
                selectedId = cp.id;
                renderList(false); renderEditor(); persistSoon();
              }
            },
            { sep: true },
            {
              id: "char-del",
              label: "删除角色（移入回收站）",
              danger: true,
              act: function () { if (typeof deleteLoreItem === "function") deleteLoreItem(ch, "characters"); }
            }
          ], { x: e.clientX, y: e.clientY });
          return;
        }
        if (activeTab === "outlines") {
          var out = data.outlines.find(function (x) { return x.id === lid; });
          if (!out) return;
          var oItems = [
            {
              id: "out-edit",
              label: "编辑节点「" + (out.title || "未命名").slice(0, 12) + "」",
              act: function () { selectedId = out.id; renderList(false); renderEditor(); }
            }
          ];
          if (out.foreshadow && out.foreshadow.trim()) {
            oItems.push({
              id: "out-resolve",
              label: out.resolved ? "取消伏笔已回收" : "✓ 标记伏笔已回收",
              act: function () {
                out.resolved = !out.resolved;
                out.updated = nowStr();
                renderList(false);
                if (selectedId === out.id) renderEditor();
                persistSoon();
              }
            });
          }
          oItems.push(
            { sep: true },
            {
              id: "out-del",
              label: "删除节点（移入回收站）",
              danger: true,
              act: function () { if (typeof deleteLoreItem === "function") deleteLoreItem(out, "outlines"); }
            }
          );
          openMenu(oItems, { x: e.clientX, y: e.clientY });
          return;
        }
        return;
      }

      /* 空白区域右键 */
      if (activeTab === "entries") {
        var blankItems = [
          { id: "new-entry", label: "＋ 新建词条", act: function () { createItem(); } },
          { sep: true }
        ];
        allEntryCats().forEach(function (c) {
          blankItems.push({
            id: "new-cat-" + c,
            label: "＋ 新建" + c,
            act: function () { createItem({ category: c }); }
          });
        });
        if (activeFilter !== "all" || searchQuery.trim()) {
          blankItems.push(
            { sep: true },
            {
              id: "clear-filter",
              label: "显示全部词条（清空筛选）",
              act: function () {
                activeFilter = "all";
                searchQuery = "";
                if ($("#loreSearch")) $("#loreSearch").value = "";
                renderList(false);
              }
            }
          );
        }
        openMenu(blankItems, { x: e.clientX, y: e.clientY });
      } else if (activeTab === "characters") {
        openMenu([{ id: "new-char", label: "＋ 新建角色", act: function () { createItem(); } }], { x: e.clientX, y: e.clientY });
      } else if (activeTab === "outlines") {
        openMenu([{ id: "new-out", label: "＋ 新建大纲节点", act: function () { createItem(); } }], { x: e.clientX, y: e.clientY });
      }
    });

    if ($("#loreShelf")) {
      $("#loreShelf").addEventListener("click", function (e) {
        if (e.target.closest("#btnNewCustomCat") && typeof openCustomCatModal === "function") {
          e.stopPropagation();
          openCustomCatModal();
        }
      });
      $("#loreShelf").addEventListener("contextmenu", function (e) {
        var btn = e.target.closest(".ls-item[data-custom-cat='1']");
        if (!btn || typeof openMenu !== "function") return;
        e.preventDefault();
        e.stopPropagation();
        var catName = btn.dataset.lf;
        openMenu([
          {
            id: "cc-del",
            label: "删除自定义分类「" + catName + "」",
            danger: true,
            act: function () {
              askConfirm("删除自定义分类「" + catName + "」？", "该分类下的词条不会丢失，将自动归入「名词解释」").then(function (ok) {
                if (!ok) return;
                var cfg = ensureEntryConfig();
                cfg.customCats = cfg.customCats.filter(function (x) { return x.name !== catName; });
                (data.entries || []).forEach(function (ent) {
                  if (ent.category === catName) ent.category = "名词解释";
                });
                if (activeFilter === catName) activeFilter = "all";
                persistSoon();
                renderList(false);
                renderEditor();
                flashStatus("已删除自定义分类", "ok");
              });
            }
          }
        ], { x: e.clientX, y: e.clientY });
      });
    }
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
    if (copy.chronicle) copy.chronicle.points.forEach(function (p) { p.id = uid("mark"); });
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
    if (kind === "story-mark") return "独立时间点";
    return kind === "character" ? "角色" : kind === "entry" ? "词条" : kind === "outline" ? "大纲" : kind === "relation" ? "关系" : "条目";
  }
  function trashItemTitle(rec) {
    var it = (rec && rec.item) || {};
    if (rec && rec.kind === "story-mark") return it.title || dateText(it, 0);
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
    if (rec.kind === "story-mark") {
      var marks = chron().points;
      if (!validDate(rec.item.at, chron().calendar)) {
        flashStatus("当前历法没有这个日期，请先恢复原月长再试", "warn");
        return false;
      }
      if (!marks.some(function (o) { return o.id === rec.item.id; })) marks.push(rec.item);
      data.trash = (data.trash || []).filter(function (x) { return x.id !== rec.id; });
      data.updated = nowStr();
      return;
    }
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
    if (!list.length) {
      box.innerHTML = window.emptyHTML
        ? window.emptyHTML({ icon: "book", title: "设定回收站是空的", desc: "删除的角色、世界观词条、大纲节点与时间点会暂存到这里" })
        : '<div class="lore-bin-empty">回收站是空的</div>';
      return;
    }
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
    return "角色 " + ((d.characters || []).length) + " · 词条 " + ((d.entries || []).length) + " · 大纲 " + ((d.outlines || []).length) + (d.chronicle ? " · 时间点 " + d.chronicle.points.length : "");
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
        outlines: data.outlines || [], relations: data.relations || [], chronicle: chron()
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
    askConfirm("恢复快照「" + (sn.name || "") + "」？", sn.data && sn.data.chronicle ? "将恢复角色、词条、大纲、关系、独立时间点和纪年设置。" : "此旧快照仅恢复角色、词条、大纲和关系，保留独立时间点与纪年设置。", { danger: true, okLabel: "恢复" }).then(function (ok) {
      if (!ok) return;
      var d = sn.data || {};
      data.characters = JSON.parse(JSON.stringify(d.characters || []));
      data.entries = JSON.parse(JSON.stringify(d.entries || []));
      data.outlines = JSON.parse(JSON.stringify(d.outlines || []));
      data.relations = JSON.parse(JSON.stringify(d.relations || []));
      if (d.chronicle) data.chronicle = JSON.parse(JSON.stringify(d.chronicle));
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

  var loreLoadSeq = 0;
  function loadLore() {
    try {
      var raw = localStorage.getItem(LORE_LS_KEY) || localStorage.getItem(LORE_LS_OLD);
      if (raw) {
        if (adoptLoreDoc(JSON.parse(raw))) renderWorkButton();
      }
    } catch (e) { wsLog("lore.ls", e); }

    if (window.WSAPI && window.WSAPI.available && window.WSAPI.lore) {
      var loadSeq = ++loreLoadSeq;
      window.WSAPI.lore().then(function (r) {
        if (loadSeq !== loreLoadSeq) return;          /* 过期响应：又触发过一次加载 */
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
      timelineOpen = tab === "timeline";
      mapOpen = tab === "map";
      activeTab = (timelineOpen || mapOpen) ? "outlines" : tab;
      activeFilter = (activeTab === "outlines" && !timelineOpen && !mapOpen) ? "__draft" : "all";
      $$(".lore-tab", $("#loreTabs")).forEach(function (x) { x.classList.toggle("on", x.dataset.ltab === tab); });
      $$(".lore-subitem", $("#loreRailSub")).forEach(function (x) { x.classList.toggle("on", x.dataset.lsub === tab); });
      try { localStorage.setItem("ws.loreLastSub", tab); } catch (err) {}
    }
    selectedId = itemId || "";
    renderList(true);
    renderEditor();
  }
  function isEntryActiveForContext(entry, ctx) {
    if (!entry) return false;
    if (entry.highlightInText === false) return false;
    var retire = String(entry.retireChapter || "").trim();
    if (!retire || !ctx || !Array.isArray(ctx.chapters) || typeof ctx.chapterIndex !== "number") return true;
    var rLower = retire.toLowerCase();
    var rIdx = -1;
    for (var i = 0; i < ctx.chapters.length; i++) {
      var ct = String(ctx.chapters[i] || "").toLowerCase();
      if (ct === rLower || ct.indexOf(rLower) >= 0) { rIdx = i; break; }
    }
    if (rIdx >= 0 && ctx.chapterIndex > rIdx) return false;
    return true;
  }

  function matchLoreAt(text, offset, ctx) {
    var best = null;
    var bestLen = 0;
    (data.characters || []).forEach(function (c) {
      var nm = String(c.name || "").trim();
      if (nm.length < 2) return;
      var idx = text.indexOf(nm);
      while (idx >= 0) {
        if (offset >= idx && offset <= idx + nm.length && nm.length > bestLen) {
          bestLen = nm.length;
          best = {
            kind: "character", id: c.id, workId: activeWorkId, name: nm,
            role: c.role || "", faction: c.faction || "", traits: c.traits || "",
            notes: String(c.notes || "").slice(0, 90)
          };
        }
        idx = text.indexOf(nm, idx + 1);
      }
    });
    (data.entries || []).forEach(function (e) {
      if (!isEntryActiveForContext(e, ctx)) return;
      var nm = String(e.title || e.name || "").trim();
      if (nm.length < 2) return;
      var idx = text.indexOf(nm);
      while (idx >= 0) {
        if (offset >= idx && offset <= idx + nm.length && nm.length > bestLen) {
          bestLen = nm.length;
          var cat = e.category || ENTRY_CATS[0];
          var sch = getEntrySchema(cat);
          var fields = [];
          if (e.extra && typeof e.extra === "object") {
            (sch.fields || []).forEach(function (f) {
              var v = String(e.extra[f.key] || "").trim();
              if (v) fields.push({ label: f.label, val: v.slice(0, 48) });
            });
          }
          best = {
            kind: "entry", id: e.id, workId: activeWorkId, name: nm,
            category: cat, icon: sch.icon || "📖", color: sch.color || "#7aa2f7",
            sourceType: e.sourceType === "fanon" ? "本篇私设" : "原作考据",
            fields: fields.slice(0, 4),
            notes: String(e.content || "").trim().slice(0, 90)
          };
        }
        idx = text.indexOf(nm, idx + 1);
      }
    });
    return best;
  }

  function matchCharacterAt(text, offset) {
    var h = matchLoreAt(text, offset, null);
    return (h && h.kind === "character") ? h : null;
  }
  /* 设定右侧检查器可拖宽（适配 Lucian #101 分栏工作区） */
  (function bindLoreSplitter() {
    var grip = $("#loreSplitGrip");
    var col = $("#loreEditorCol");
    if (!grip || !col || grip.dataset.bound) return;
    grip.dataset.bound = "1";
    var LS_EDW = "ws.loreEdWidth";
    try {
      var savedW = parseInt(localStorage.getItem(LS_EDW), 10);
      if (savedW >= 300 && savedW <= 680) document.documentElement.style.setProperty("--lore-ed-w", savedW + "px");
    } catch (e) {}
    grip.addEventListener("mousedown", function (e) {
      if (e.button !== 0 || !col.classList.contains("open")) return;
      e.preventDefault();
      var z = 1;
      try { z = parseFloat(document.body.style.zoom) || 1; } catch (err) { z = 1; }
      if (!(z > 0.1)) z = 1;
      var sx = e.clientX;
      var sw = col.getBoundingClientRect().width / z;
      grip.classList.add("is-drag");
      function onMove(ev) {
        var nw = Math.round(Math.max(300, Math.min(680, sw + (sx - ev.clientX) / z)));
        document.documentElement.style.setProperty("--lore-ed-w", nw + "px");
      }
      function onUp() {
        grip.classList.remove("is-drag");
        document.removeEventListener("mousemove", onMove);
        document.removeEventListener("mouseup", onUp);
        try {
          var cur = parseInt(getComputedStyle(document.documentElement).getPropertyValue("--lore-ed-w"), 10);
          if (cur >= 300) localStorage.setItem(LS_EDW, String(cur));
        } catch (err) {}
      }
      document.addEventListener("mousemove", onMove);
      document.addEventListener("mouseup", onUp);
    });
  })();

  window.WSLore = {
    load: loadLore,
    refresh: function () { renderList(true); renderEditor(); },
    switchTab: switchTab,
    closeRelDialog: closeRelDialog,
    linkedOutlines: linkedOutlines,
    openWork: openWork,
    matchCharacterAt: matchCharacterAt,
    matchLoreAt: matchLoreAt,
    listMentions: function (ctx) {
      var out = [];
      (data.characters || []).forEach(function (c) {
        if (c && c.name) out.push({ kind: "角色", name: c.name, sub: c.role || c.faction || "", id: c.id });
      });
      (data.entries || []).forEach(function (e) {
        if (!isEntryActiveForContext(e, ctx)) return;
        var nm = e && (e.title || e.name);
        if (nm) out.push({ kind: "词条", name: nm, sub: e.category || "", id: e.id });
      });
      return out;
    },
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
      if (restoreTrashRecord(rec) === false) return;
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

/* ===== src/lore/06-story-timeline.js ===== */
  var timeline = initStoryTimeline();
  renderList(false);
  /* 相对故事日与独立纪年共用一条分钟轴，不改章节或大纲顺序。 */
  function initStoryTimeline() {
    const DAY = 1440, UNIT = 168, WIDTH = 202, HEIGHT = 108;
    const MIN = -1000000 * DAY, MAX = 999999 * DAY - 1;
    const calendar = () => chron().calendar;
    const bound = t => {
      const c=calendar();
      return clamp(Math.round(t),minutesOf({y:-999999,m:1,d:1},c),minutesOf({y:1000000,m:1,d:1},c)-1);
    };
    const clamp = (x, lo, hi) => Math.max(lo, Math.min(x, hi));
    const valid = Number.isFinite;
    const tab = document.createElement("button");
    tab.className = "lore-tab";
    tab.type = "button";
    tab.dataset.ltab = "timeline";
    tab.innerHTML = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12h3m4 0h6m4 0h3M7 10V4h5m5 10v6h-5"/><circle cx="7" cy="12" r="2"/><circle cx="17" cy="12" r="2"/></svg>时间线';
    $("#loreTabs").appendChild(tab);
    const pane = document.createElement("div");
    pane.className = "st-pane";
    pane.hidden = true;
    pane.innerHTML = `
      <div class="st-tools">
        <label class="st-nav" title="按时间定位节点">
          <svg class="ico" viewBox="0 0 24 24"><use href="#i-list"/></svg>
          <span id="stCount">0 个节点</span><i></i>
          <select id="stJump" aria-label="按时间定位节点"></select>
        </label>
        <span class="st-sep"></span>
        <button data-cmd="calendar" class="st-cal-name" id="stName" title="打开纪年设置"></button>
        <div class="st-scales" aria-label="切换时间刻度"><button data-cmd="year">年</button><button data-cmd="month">月</button><button data-cmd="day">日</button></div>
        <div class="st-grow"></div>
        <div class="st-add-grp" role="group" aria-label="新建时间线条目">
          <button type="button" class="st-add-btn" data-cmd="newPoint" title="添加独立时间点">＋ 独立时间点</button>
          <button type="button" class="st-add-btn" data-cmd="newOutline" title="添加大纲节点（同步到大纲与伏笔）">＋ 大纲节点</button>
        </div>
        <span class="st-sep"></span>
        <button data-cmd="undo" title="撤销时间或布局调整" aria-label="撤销时间或布局调整"><svg class="ico" viewBox="0 0 24 24"><use href="#i-undo"/></svg></button>
        <button data-cmd="redo" title="重做时间或布局调整" aria-label="重做时间或布局调整"><svg class="ico" viewBox="0 0 24 24"><use href="#i-redo"/></svg></button>
        <span class="st-sep"></span>
        <button data-cmd="tidy" title="按时间重新排列气泡，保留事件时间和原大纲顺序" aria-label="整理布局"><svg class="ico" viewBox="0 0 24 24"><path d="M3 12h18M7 9V6m10 9v3"/><rect x="3" y="2" width="8" height="4" rx="1"/><rect x="13" y="18" width="8" height="4" rx="1"/></svg><span>整理布局</span></button>
        <span class="st-sep"></span>
        <button data-cmd="minus" title="缩小" aria-label="缩小">−</button>
        <button data-cmd="one" id="stPct" title="还原至 100%">100%</button>
        <button data-cmd="plus" title="放大" aria-label="放大">＋</button>
        <button data-cmd="fit" title="显示全部节点" aria-label="显示全部节点"><svg class="ico" viewBox="0 0 24 24"><path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/><circle cx="12" cy="12" r="2"/></svg><span>全览</span></button>
      </div>
      <div id="stCanvas" class="st-canvas" tabindex="0" role="region" aria-label="剧情时间线，双击空白处添加，拖动气泡排版，拖动箭头改时间">
        <svg class="st-lines" width="100%" height="100%"></svg>
        <div class="st-bubbles"></div>
        <div id="stEmpty" class="st-empty" hidden>
          <button data-cmd="first"><b>＋</b><span>添加第一个时间点</span></button>
          <small>时间点单独保存，也可以只标记一个年份</small>
        </div>
        <div id="stTip" class="st-tip" hidden></div>
      </div>
      <div class="st-overview" id="stOverview" title="拖动或点击快速定位时间段"><canvas id="stOverviewCvs"></canvas></div>
      <div class="st-hint"><span>滚轮缩放 · 拖动空白平移 · 双击添加</span><span>单击编辑 · 拖气泡排版 · 拖箭头改时间</span></div>`;
    $("#loreLeftCol").prepend(pane);
    const surface = $("#stCanvas"), svg = $(".st-lines", pane), cards = $(".st-bubbles", pane);
    const picker = $("#stJump"), hint = $("#stTip"), empty = $("#stEmpty");
    let rows = [], source = null, book = null;
    let blankPress = true, lastBlank = true;
    const positions = new Map();
    let lastFilter = "", drag = null, frame = 0, undo = [], redo = [];
    let zoom = 1, middle = DAY / 2, panY = 0, autoFit = true, follow = "";
    let width = 0, height = 0;
    const unit = () => UNIT * zoom / DAY;
    const size = () => clamp(zoom,.86,1.18);
    const axis = () => height / 2 + panY;
    const toX = t => width / 2 + (t - middle) * unit();
    const toTime = x => middle + (x - width / 2) / unit();
    const day = t => Math.floor(t / DAY) + 1;
    const clock = t => {
      const m = ((t % DAY) + DAY) % DAY;
      return String(Math.floor(m / 60)).padStart(2,"0") + ":" + String(m % 60).padStart(2,"0");
    };
    const stamp = (t,o) => labelDate(atDate(t,calendar()),hasPoint(o)?o.precision:"minute",calendar());
    const time = (item,i) => hasPoint(item) ? minutesOf(item.at,calendar()) : valid(item.storyTime) ? Math.round(item.storyTime) : i * DAY + DAY / 2;
    function snapMark(o,t,fine) {
      const c=calendar(),p=o.precision;
      if(p==="minute") return bound(snapped(t,fine));
      const a=normalizeAt(atDate(bound(t),c),p);
      const start=minutesOf(a,c);
      const len=p==="year" ? jan(a.y+1,c)-jan(a.y,c) : p==="month" ? monthLen(a.y,a.m,c) : 1;
      if(t-start < len*720) return start;
      return bound(start+len*1440)===start+len*1440 ? start+len*1440 : start;
    }
    const snapped = (t, fine) => {
      const step = fine ? 1 : zoom >= 5 ? 5 : zoom >= .45 ? 15 : zoom >= .12 ? 60 : 360;
      return bound(Math.round(t / step) * step);
    };
    const toneKey = o => hasPoint(o) && o.tone==="jade" ? "jade" : Object.prototype.hasOwnProperty.call(TONE_TYPES, o.tone) ? o.tone : "setup";
    const state = o => [hasPoint(o)?time(o,0):o.storyTime,o.bubbleX,o.bubbleY,hasPoint(o)?o.precision:undefined];
    function apply(o,values) {
      if (hasPoint(o)) {
        o.precision=values[3];
        o.at=normalizeAt(atDate(values[0],calendar()),o.precision);
      } else if (valid(values[0])) o.storyTime=values[0];
      else delete o.storyTime;
      if(valid(values[1])) o.bubbleX=values[1]; else delete o.bubbleX;
      if(valid(values[2])) o.bubbleY=values[2]; else delete o.bubbleY;
      o.updated=nowStr();
    }
    function commit(changes) {
      const edits = changes.map(([o, next]) => ({ o, old:state(o), next }))
        .filter(x => x.old.some((v,i) => v !== x.next[i]));
      if (!edits.length) return;
      edits.forEach(x => apply(x.o,x.next));
      undo.push(edits);
      if (undo.length > 60) undo.shift();
      redo = [];
      changed();
    }
    function replay(forward) {
      const a = forward ? redo : undo, b = forward ? undo : redo;
      const edits = a.pop();
      if (!edits) return;
      edits.forEach(x => apply(x.o, forward ? x.next : x.old));
      b.push(edits);
      changed();
      fit();
    }
    function changed() {
      data.updated = nowStr();
      renderList(false);
      syncEditor();
      persistSoon();
    }
    function show(on) {
      if (pane.hidden === !on) return;
      if (drag) finish(null, true);
      pane.hidden = !on;
      $("#btnLoreAdd").textContent = on ? "＋ 添加时间点" : "＋ 新建";
      $("#loreSearch").placeholder = on ? "搜索时间、事件…" : "搜索角色、设定、伏笔…";
      $("#loreLeftCol").classList.toggle("st-active",on);
      if (!on) follow = "";
    }

    // Compute in unscaled logical pixels. The same coordinates drive hit regions, cards and lines.
    function layout(items) {
      const index = new Map(currentList().map((o,i) => [o,i]));
      const result = items.map(o => {
        const i = index.get(o);
        const t = time(o,i);
        return { o, i, t, x:t * UNIT / DAY, dx:0, y:0, manual: valid(o.bubbleX) && valid(o.bubbleY) };
      }).sort((a,b) => a.t-b.t || a.i-b.i);
      const occupied = new Map();
      function laneKey(x) { return Math.floor(x/(WIDTH+14)); }
      function reserve(r) {
        const k = laneKey(r.x + r.dx);
        if (!occupied.has(k)) occupied.set(k,[]);
        occupied.get(k).push(r);
      }
      result.forEach(r => {
        if (!r.manual) return;
        r.dx = clamp(r.o.bubbleX,-10000000,10000000);
        r.y = (r.o.bubbleY < 0 ? -1 : 1) * clamp(Math.abs(r.o.bubbleY), HEIGHT/2+42,10000000);
        reserve(r);
      });
      result.forEach((r,j) => {
        if (r.manual) return;
        r.dx = j % 2 ? -21 : 21;
        const x = r.x+r.dx, k = laneKey(x);
        const near = [k-1,k,k+1].flatMap(l => occupied.get(l) || []).filter(a => Math.abs(a.x+a.dx-x)<WIDTH+14);
        const blocked = new Set();
        for (const other of near) {
          const n = Math.round((Math.abs(other.y)-120)/(HEIGHT+18));
          for(let m=Math.max(0,n-1); m<=n+1; m++) {
            if (Math.abs(120+m*(HEIGHT+18)-Math.abs(other.y))<HEIGHT+12)
              blocked.add((m+1)*Math.sign(other.y));
          }
        }
        const sign = j % 2 ? 1 : -1;
        let lane = 1;
        while (blocked.has(lane) && blocked.has(-lane)) lane++;
        r.y = (blocked.has(sign*lane) ? -sign : sign) * (120+(lane-1)*(HEIGHT+18));
        reserve(r);
      });
      return result;
    }
    function render(items) {
      if (drag) finish(null,true);
      const context = activeFilter + "\n" + searchQuery;
      if (book !== data || source !== data.outlines || context !== lastFilter) {
        autoFit = true;
        follow = "";
        if (book !== data || source !== data.outlines) {
          undo = []; redo = [];
        }
      }
      book = data;
      source = data.outlines;
      lastFilter = context;
      rows = layout(items);
      if (!rows.length) autoFit = true;
      $("#stCount").textContent = items.length + " 项";
      $("#stName").textContent = calendar().name+" ▾";
      picker.innerHTML = '<option value="">按时间定位…</option>' + rows.map(r =>
        '<option value="' + esc(r.o.id) + '">' + esc(stamp(r.t,r.o)) + '　' + esc(r.o.title || (hasPoint(r.o)?"独立时间点":"未命名节点")) + '</option>'
      ).join("");
      picker.disabled = !rows.length;
      $('[data-cmd="undo"]',pane).disabled = !undo.length;
      $('[data-cmd="redo"]',pane).disabled = !redo.length;
      $('[data-cmd="tidy"]',pane).disabled = !rows.some(r => r.manual);
      const filtered = currentList().length>0 && (activeFilter!=="onlyPoints" || !!chron().points.length || !!searchQuery.trim());
      empty.dataset.create = filtered ? "no" : "yes";
      empty.hidden = !!rows.length;
      $("button span",empty).textContent = filtered ? "清除筛选" : "添加第一个时间点";
      $("small",empty).textContent = filtered ? "当前没有符合条件的节点" : "时间点单独保存，也可以只标记一个年份";
      resize();
    }
    function resize() {
      if (pane.hidden) return;
      width = surface.clientWidth;
      height = surface.clientHeight;
      if (!width || !height) return;
      if (autoFit) fit();
      else {
        if (follow) ensureVisible(follow);
        draw();
      }
    }
    function fit() {
      autoFit = true;
      follow = "";
      if (!width || !height) return;
      let lo = Infinity, hi = -Infinity, top = 0, bottom = 0;
      for (const r of rows) {
        lo = Math.min(lo, r.x, r.x+r.dx-WIDTH/2);
        hi = Math.max(hi, r.x, r.x+r.dx+WIDTH/2);
        top = Math.min(top,r.y-HEIGHT/2);
        bottom = Math.max(bottom,r.y+HEIGHT/2);
      }
      zoom = rows.length ? clamp(Math.min((width-42)/(hi-lo), (height-40)/(bottom-top+65)), .0000001, 1) : 1;
      middle = rows.length ? (lo+hi)/2*DAY/UNIT : DAY/2;
      // Keep a lone year or month draggable when returning to the timeline.
      if (rows.length && rows.every(r=>hasPoint(r.o) && r.o.precision==="year")) {
        zoom=Math.min(zoom,zoomLevel("year"));
      } else if (rows.length && rows.every(r=>hasPoint(r.o) && ["year","month"].includes(r.o.precision))) {
        zoom=Math.min(zoom,zoomLevel("month"));
      }
      if (zoom<.68 && rows.length>1) {
        const t1=rows[0].t, t2=rows[rows.length-1].t;
        const margin=Math.min(width*.32,115);
        if(t2>t1) zoom=Math.min(zoom,Math.max(.00000000001,(width-margin*2)/(t2-t1)*DAY/UNIT));
        middle=(t1+t2)/2;
      }
      panY = zoom<.68 ? 0 : -(top+bottom)/2*zoom;
      draw();
    }
    function ensureVisible(id) {
      const r = rows.find(x => x.o.id === id);
      if (!r) return;
      const s = size(), ax = toX(r.t), cx = ax+r.dx*s, cy = axis()+r.y*s;
      const left = Math.min(ax-12,cx-WIDTH*s/2)-14, right = Math.max(ax+12,cx+WIDTH*s/2)+14;
      let shift = left<0 ? left : right>width ? right-width : 0;
      if (right-left>width) shift = cx-width/2;
      middle += shift/unit();
      const pad = HEIGHT*s/2+12;
      if (cy < pad || cy > height-pad) panY += clamp(cy,pad,height-pad)-cy;
      if (Math.abs(r.y*s)+pad+25<=height) panY = clamp(panY,-height/2+25,height/2-25);
    }
    function locate(id, center) {
      const r = rows.find(x => x.o.id === id);
      if (!r) return;
      follow = id;
      autoFit = false;
      if (center) { middle = r.t; zoom = zoomLevel(hasPoint(r.o)?r.o.precision:"day"); panY=0; }
      else if (Math.abs(toX(r.t)-width/2)>width) middle=r.t;
      ensureVisible(id);
      draw();
    }
    function select(id, center) {
      if (id === selectedId && !center) {
        if (!id) return;
        locate(id,false);
        return;
      }
      selectedId = id;
      renderEditor();
      if (id) locate(id, center);
      else { follow = ""; draw(); }
    }
    function zoomAt(next, x, y) {
      const t = toTime(x), prev = size(), offset = y - axis();
      autoFit = false;
      follow = "";
      zoom = clamp(next, .00000000001, 24);
      middle = t - (x-width/2)/unit();
      panY = y - height/2 - offset*size()/prev;
      draw();
    }
    function place(item, target) {
      let t = 720;
      if (target && valid(target.minute)) t = target.minute;
      else if (data.outlines.length) t = data.outlines.reduce((end,o,i) => Math.max(end,time(o,i)),MIN) + DAY;
      item.storyTime = clamp(Math.round(t),MIN,MAX);
      autoFit = false;
    }
    function zoomLevel(period) {
      const c=calendar();
      if (period==="year") return 1/yearDays(c);
      if (period==="month") return numMonths(c)/yearDays(c);
      return 1;
    }
    function goScale(period,t=middle) {
      zoom=zoomLevel(period);middle=t;panY=0;
      autoFit=false;follow="";draw();
    }
    function ticks(y) {
      const c=calendar(),start=toTime(0),end=toTime(width);
      const pixels=DAY*unit(), yd=yearDays(c), count=numMonths(c), md=yd/count;
      let d="",labels="",last=-Infinity;
      function mark(t,big,label) {
        const x=toX(t);
        if (x<0 || x>width) return;
        const h=big?6:2.5;
        d+='M'+x+','+(y-h)+'v'+(h*2);
        if (!big || x<33 || x>width-33 || x-last<68) return;
        const shift = rows.some(r=>r.y>0 && Math.abs(toX(r.t)-x)<32) ? -17 : 23;
        labels+='<text x="'+x+'" y="'+(y+shift)+'">'+esc(label)+'</text>';
        last=x;
      }
      const first=atDate(Math.floor(start),c);
      if (pixels*yd < 240 || (pixels*md<52 && pixels*yd<340)) {
        let step=1;
        while (step*pixels*yd<86) step*=10;
        if (step>=10 && step*pixels*yd/5>=86) step/=5;
        else if (step>=10 && step*pixels*yd/2>=86) step/=2;
        let year= Math.floor(first.y/step)*step;
        for (let n=0;n<400;n++,year+=step) {
          const t=minutesOf({y:year,m:1,d:1},c);
          if(t>end) break;
          const dt=minutesOf({y:year+step,m:1,d:1},c)-t;
          mark(t,true,year+"年");
          for(let j=1;j<4;j++) mark(t+dt*j/4,false);
        }
      } else if (pixels*md<340 && pixels<56) {
        const stride=[1,2,3,4,6,12,24].find(v=>pixels*md*v>=82)||count;
        let a={...first,d:1,minute:0};
        for (let i=0;i<1800;i++) {
          const t=minutesOf(a,c);
          if (t>end) break;
          mark(t,(a.m-1)%stride===0, a.y+"年"+a.m+"月");
          if (++a.m>count){a.m=1;a.y++;}
        }
      } else {
        const step=[30,60,120,180,360,720,DAY,2*DAY,5*DAY,10*DAY,15*DAY,30*DAY,60*DAY,120*DAY].find(v=>v*unit()>=94)||365*DAY;
        const base=Math.floor(start/step)*step;
        for(let n=0;n<2000;n++){
          const t=base+n*step/4;
          if(t>end)break;
          const a=atDate(Math.floor(t),c);
          const label=a.minute ? clock(t) : (a.m+"月"+a.d+"日");
          mark(t,n%4===0,label);
        }
      }
      return '<path class="st-ruler" d="M0,'+y+'H'+width+'"/><path class="st-ticks" d="'+d+'"/>'+labels;
    }
    function paintBubble(r,x,y,s,cls,small) {
      const o=r.o, isPoint=hasPoint(o), tone=toneKey(o);
      const fore=String(o.foreshadow||"").trim();
      const sub=isPoint ? o.notes || "" : fore ? ((o.resolved ? "已回收 · " : "伏笔 · ")+fore) : o.notes || o.chapterName || o.volume || "点击写下剧情";
      const when=stamp(r.t,o);
      const label=o.title || (isPoint ? when : "未命名节点");
      const autoDate=isPoint || valid(o.storyTime) || (drag && drag.kind==="arrow" && drag.preview===r) ? "" : ' class="st-est" title="未指定时间，暂按大纲顺序显示"';
      const tag=isPoint ? "独立时间点" : "大纲 · "+TONE_TYPES[tone];
      const extra=isPoint ? ({year:"仅年份",month:"精确到月",day:"精确到日",minute:"精确到时分"}[o.precision]) : o.chapterName || o.volume || "未分卷";
      const dateOnly=isPoint && !o.title;
      return '<button type="button" data-node="'+esc(o.id)+'" class="st-card '+cls+(small?' compact':'')+(isPoint?' st-mark':'')+'" style="left:'+x+'px;top:'+y+'px;--st-s:'+s+'" title="'+esc(label+(dateOnly?"":" ｜ "+when)+"\n"+String(sub).slice(0,120)+"\n单击编辑 · 拖动排版")+'">'+
        '<span class="st-row"><span class="st-tone"><i></i></span><time'+autoDate+'>'+esc(dateOnly ? "独立时间点" : when)+'</time></span>'+
        '<strong>'+esc(label)+'</strong><span class="st-summary'+(fore?" fore":"")+'">'+esc(String(sub).slice(0,180))+'</span>'+
        '<span class="st-foot"><span>'+esc(tag)+'</span><span>'+esc(extra)+'</span></span></button>';
    }
    function paintArrow(r, x, cx, edge, y, cls, small) {
      const sign = r.y<0 ? -1 : 1;
      const id = esc(r.o.id);
      const end = y + sign * 12;
      const bend = (edge+end)*.5;
      const path = 'M'+cx+','+edge+'C'+cx+','+bend+' '+x+','+bend+' '+x+','+end;
      const triangle = 'M'+(x-5.5)+','+(y+sign*17)+'h11L'+x+','+(y+sign*6)+'Z';
      const title = esc((r.o.title || "未命名节点")+" · "+stamp(r.t,r.o)+" ｜ 左右拖动箭头调整时间");
      return '<g data-arrow="'+id+'" class="st-wire '+cls+'"><title>'+title+'</title>'+
        '<path class="st-link" d="'+path+'"/><path class="st-grip" d="'+path+'"/>'+
        '<circle class="st-base" cx="'+cx+'" cy="'+edge+'" r="3"/>'+
        '<path class="st-head" d="'+triangle+'"/><circle class="st-pin" cx="'+x+'" cy="'+y+'" r="'+(small?3.7:5)+'"/>'+
        '<circle class="st-target" cx="'+x+'" cy="'+(y+sign*7)+'" r="14"/></g>';
    }
    function draw() {
      if (pane.hidden || !width || !height) return;
      positions.clear();
      const s = size(), y = axis(), small = zoom<.68;
      const c=calendar(), focusDate=atDate(Math.round(middle),c);
      const view=zoom*yearDays(c)<Math.min(4,Math.sqrt(numMonths(c)))? "year":zoom<.18?"month":"day";
      const pct=zoom/zoomLevel(view)*100;
      $("#stName").textContent=c.name+(view==="year"?"":" "+focusDate.y+"年")+" ▾";
      $$(".st-scales button",pane).forEach(b=>b.classList.toggle("on",b.dataset.cmd===view));
      $("#stPct").dataset.view=view;
      $("#stPct").textContent = (pct<1 ? "<1" : Math.round(pct))+"%";
      surface.style.backgroundPosition = (toX(0)%22)+"px "+(y%22)+"px";
      let wires = "", bubbles = "", hotWire = "", hotCard = "";
      const hot = drag && drag.row ? drag.row.o.id : selectedId;
      const lanes = [[],[]];
      const overview = new Map();
      if (small) {
        // At small scales, use extra rows first. Only collapse labels once all rows are full.
        const byPriority = rows.slice().sort((a,b) => Number(b.o.id===hot)-Number(a.o.id===hot));
        for (const orig of byPriority) {
          const r = drag && drag.row === orig ? drag.preview : orig;
          const x = toX(r.t), sign = Math.sign(r.y), cx = x+r.dx*s;
          if (Math.max(x,cx)<-60 || Math.min(x,cx)>width+60) continue;
          const snappedX = clamp(cx,85,width-85);
          const occupied = lanes[sign<0?0:1];
          const count = Math.max(1,Math.min(8,Math.floor(((sign<0?y:height-y)-36)/56)));
          const maxY = Math.max(65, (sign<0?y:height-y)-32);
          const preferred = Math.min(autoFit?maxY:Infinity,Math.max(65,Math.abs(r.y*s)));
          let chosen = null;
          for(let n=0;n<count;n++){
            const yy = n && preferred+n*56>maxY ? 65+(n-1)*56 : preferred+n*56;
            if (occupied.every(a => Math.abs(a[0]-snappedX)>=169 || Math.abs(a[1]-yy)>=47)) {
              chosen = yy;
              break;
            }
          }
          if (chosen !== null) {
            occupied.push([snappedX,chosen]);
            overview.set(orig,[snappedX,y+sign*chosen]);
          }
        }
      }
      for (const orig of rows) {
        const r = drag && drag.row === orig ? drag.preview : orig;
        const x = toX(r.t);
        let cx = x+r.dx*s, cy = y+r.y*s, sign = r.y<0 ? -1 : 1;
        let drawScale = s;
        if (Math.max(cx,x)<-140 || Math.min(cx,x)>width+140) continue;
        const on = hot===r.o.id;
        const cls = "st-"+toneKey(r.o)+(on?" picked":"");
        if (small) {
          // At overview scale retain all the time pins, but collapse mutually occluding labels.
          drawScale = .82;
          if (!overview.has(orig)) {
            wires += '<g data-arrow="'+esc(r.o.id)+'" class="st-wire '+cls+'"><title>'+esc(stamp(r.t,r.o)+" "+r.o.title)+'</title><circle class="st-pin" cx="'+x+'" cy="'+y+'" r="4"/><circle class="st-target" cx="'+x+'" cy="'+y+'" r="9"/></g>';
            continue;
          }
          [cx,cy] = overview.get(orig);
        }
        const edge = cy-sign*(small ? 25 : HEIGHT/2)*drawScale;
        positions.set(orig,{cx,cy});
        const line = paintArrow(r,x,cx,edge,y,cls,small);
        const card = paintBubble(r,cx,cy,drawScale,cls,small);
        if (on) { hotWire = line; hotCard = card; }
        else { wires += line; bubbles += card; }
      }
      svg.innerHTML = ticks(y)+wires+hotWire;
      cards.innerHTML = bubbles+hotCard;
      hint.hidden = !(drag && drag.moved && drag.row);
      if (!hint.hidden) {
        hint.textContent = drag.kind==="arrow" ? stamp(drag.preview.t,drag.row.o) : "仅调整气泡位置";
        hint.style.left = clamp(drag.p.x,74,width-74)+"px";
        hint.style.top = clamp(drag.p.y-46,6,height-35)+"px";
      }
      drawOverview();
    }
    function drawOverview() {
      const ov = $("#stOverview", pane), cvs = $("#stOverviewCvs", pane);
      if (!ov || !cvs || pane.hidden) return;
      const w = ov.clientWidth || width || 600, h = ov.clientHeight || 26;
      if (cvs.width !== w || cvs.height !== h) { cvs.width = w; cvs.height = h; }
      const c2 = cvs.getContext("2d");
      c2.clearRect(0, 0, w, h);
      if (!rows.length) return;
      let minT = rows[0].t, maxT = rows[0].t;
      for (const r of rows) { if (r.t < minT) minT = r.t; if (r.t > maxT) maxT = r.t; }
      const span = Math.max(DAY, maxT - minT);
      minT -= span * 0.08; maxT += span * 0.08;
      const fullSpan = Math.max(1, maxT - minT);
      c2.strokeStyle = "rgba(150,150,150,0.28)";
      c2.lineWidth = 1;
      c2.beginPath(); c2.moveTo(0, h / 2); c2.lineTo(w, h / 2); c2.stroke();
      for (const r of rows) {
        const px = ((r.t - minT) / fullSpan) * w;
        c2.fillStyle = hasPoint(r.o) ? "#7aa2f7" : (r.o.tone === "knife" ? "#ef7d6a" : (r.o.tone === "sugar" ? "#ff8fa3" : "#d99b52"));
        c2.beginPath(); c2.arc(px, h / 2, r.o.id === selectedId ? 3.5 : 2.3, 0, Math.PI * 2); c2.fill();
      }
      const vt0 = toTime(0), vt1 = toTime(width);
      const vx0 = clamp(((vt0 - minT) / fullSpan) * w, 0, w);
      const vx1 = clamp(((vt1 - minT) / fullSpan) * w, 0, w);
      const vw = Math.max(12, vx1 - vx0);
      c2.fillStyle = "rgba(217, 119, 87, 0.16)";
      c2.fillRect(vx0, 2, vw, h - 4);
      c2.strokeStyle = "#d97757";
      c2.lineWidth = 1.5;
      c2.strokeRect(vx0, 2, vw, h - 4);
    }
    (function bindOverview() {
      const ov = $("#stOverview", pane);
      if (!ov) return;
      let draggingOv = false;
      function scrub(e) {
        if (!rows.length) return;
        let minT = rows[0].t, maxT = rows[0].t;
        for (const r of rows) { if (r.t < minT) minT = r.t; if (r.t > maxT) maxT = r.t; }
        const span = Math.max(DAY, maxT - minT);
        minT -= span * 0.08; maxT += span * 0.08;
        const rect = ov.getBoundingClientRect();
        const frac = clamp((e.clientX - rect.left) / Math.max(1, rect.width), 0, 1);
        autoFit = false; follow = "";
        middle = minT + frac * (maxT - minT);
        schedule();
      }
      ov.addEventListener("pointerdown", e => { if (e.button !== 0) return; draggingOv = true; ov.setPointerCapture(e.pointerId); scrub(e); });
      ov.addEventListener("pointermove", e => { if (draggingOv) scrub(e); });
      ov.addEventListener("pointerup", () => { draggingOv = false; });
    })();
    function schedule() {
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; draw(); });
    }
    // WebView2's UI zoom also affects clientX/clientY. Convert once before all hit testing.
    function point(e) {
      const rect = surface.getBoundingClientRect();
      return { x:(e.clientX-rect.left)*width/rect.width, y:(e.clientY-rect.top)*height/rect.height };
    }
    surface.addEventListener("wheel",e => {
      e.preventDefault();
      e.stopPropagation();
      if (drag) return;
      const p = point(e);
      if (e.shiftKey || Math.abs(e.deltaX)>Math.abs(e.deltaY)) {
        follow = ""; autoFit = false;
        middle += (e.deltaX || e.deltaY) / unit();
        schedule();
      } else {
        const delta = e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?height:1);
        zoomAt(zoom*Math.exp(-clamp(delta,-160,160)*.00165),p.x,p.y);
      }
    }, { passive:false });
    surface.addEventListener("pointerdown",e => {
      if (drag || e.button!==0 || e.target.closest("[data-cmd]")) return;
      const card = e.target.closest("[data-node]"), arrow = e.target.closest("[data-arrow]");
      const id = card ? card.dataset.node : arrow ? arrow.dataset.arrow : "";
      const row = id && rows.find(r => r.o.id===id);
      const kind = !row ? "pan" : card ? "card" : "arrow";
      const p = point(e);
      lastBlank = blankPress;
      blankPress = !row;
      const pos = positions.get(row);
      const compact = pos && zoom < .68;
      const dx0 = compact ? (pos.cx - toX(row.t))/size() : row && row.dx;
      const y0 = compact ? (pos.cy - axis())/size() : row && row.y;
      drag = { kind, row, dx0, y0, preview:row && {...row}, p, start:p, id:e.pointerId, moved:false, middle, panY, prevFit:autoFit, prevFollow:follow };
      surface.setPointerCapture(e.pointerId);
      e.preventDefault();
      surface.focus({preventScroll:true});
    });
    surface.addEventListener("pointermove",e => {
      if (!drag || drag.id!==e.pointerId) return;
      const d = drag, p = point(e);
      const dx = p.x-d.start.x, dy = p.y-d.start.y;
      if (!d.moved && (d.kind==="arrow" ? Math.abs(dx) : Math.hypot(dx,dy))<3) return;
      d.moved = true;
      d.p = p;
      autoFit = false; follow = "";
      surface.dataset.drag = d.kind;
      if (!d.row) {
        middle = d.middle-dx/unit();
        panY = d.panY+dy;
      } else if (d.kind==="arrow") {
        const candidate=d.row.t+dx/unit();
        const t=hasPoint(d.row.o)?snapMark(d.row.o,candidate,e.shiftKey):clamp(snapped(candidate,e.shiftKey),MIN,MAX);
        d.preview.t = t;
        // Keep the bubble fixed as the arrow moves, even when time snaps to a tick.
        d.preview.dx = d.dx0+(d.row.t-t)*unit()/size();
        d.preview.y = d.y0;
      } else {
        const ny = d.y0+dy/size();
        d.preview.dx = d.dx0+dx/size();
        d.preview.y = (ny<0?-1:1)*Math.max(HEIGHT/2+42,Math.abs(ny));
      }
      schedule();
    });
    function finish(e,cancel) {
      if (!drag || (e && drag.id!==e.pointerId)) return;
      const d = drag;
      drag = null;
      delete surface.dataset.drag;
      if (surface.hasPointerCapture(d.id)) surface.releasePointerCapture(d.id);
      if (cancel) {
        middle = d.middle; panY = d.panY;
        autoFit = d.prevFit; follow = d.prevFollow;
      } else if (d.moved && d.row) {
        const o = d.row.o, r = d.preview;
        if (d.kind !== "arrow" || r.t!==d.row.t) {
          commit([[o,[d.kind==="arrow" ? r.t : state(o)[0],r.dx,r.y,state(o)[3]]]]);
        }
      } else if (!d.moved && d.row) {
        select(d.row.o.id, zoom<.68);
      }
      draw();
    }
    surface.addEventListener("pointerup", e => finish(e,false));
    surface.addEventListener("lostpointercapture",e => finish(e,true));
    surface.addEventListener("pointercancel",e => finish(e,true));
    window.addEventListener("blur", () => finish(null,true));
    document.addEventListener("keydown",e => {
      if (e.key==="Escape" && drag) {
        e.stopPropagation(); e.preventDefault(); finish(null,true);
      }
    },true);
    surface.addEventListener("dblclick",e => {
      if (!blankPress || !lastBlank || e.target.closest("[data-node],[data-arrow],[data-cmd]")) return;
      // Pointer capture retargets clicks to the canvas. Inspect the actual hit as well.
      const hit = document.elementFromPoint(e.clientX,e.clientY);
      if (hit && hit.closest("[data-node],[data-arrow],[data-cmd]")) return;
      e.preventDefault();
      createItem({minute:snapped(toTime(point(e).x),e.shiftKey)});
    });
    surface.addEventListener("click",e => {
      const b = e.target.closest("[data-node]");
      if (b && !e.detail) select(b.dataset.node,false);
    });
    /* 右键菜单：空白处按右键位置的时间新建节点；节点上可编辑或删除 */
    surface.addEventListener("contextmenu", e => {
      e.preventDefault();
      e.stopPropagation();
      if (drag) finish(null, true);
      const card = e.target.closest("[data-node]");
      const arrow = card ? null : e.target.closest("[data-arrow]");
      const id = card ? card.dataset.node : arrow ? arrow.dataset.arrow : "";
      const row = id ? rows.find(x => x.o.id === id) : null;
      const minute = snapped(toTime(point(e).x), e.shiftKey);
      const items = [];
      if (row) {
        const o = row.o;
        items.push({ id: "edit", label: hasPoint(o) ? "编辑这个时间点" : "编辑这个大纲节点", act: () => select(o.id, false) });
        items.push({ sep: true });
        items.push({
          id: "del", label: hasPoint(o) ? "删除这个时间点…" : "删除这个大纲节点…", danger: true,
          act: () => {
            const work = data;
            askConfirm(hasPoint(o) ? "删除这个独立时间点？" : "删除这个大纲节点？",
              hasPoint(o) ? "将移入设定回收站，不影响任何大纲或章节。" : "时间线和大纲共用此节点，删除后两处都会移除，可在设定回收站恢复。")
              .then(ok => {
                if (!ok || data !== work) return;
                if (hasPoint(o)) {
                  pushTrashRecord("story-mark", o, []);
                  chron().points = chron().points.filter(p => p !== o);
                } else {
                  pushTrashRecord("outline", o, []);
                  data.outlines = data.outlines.filter(x => x !== o);
                }
                if (selectedId === o.id) selectedId = "";
                undo = []; redo = []; follow = "";
                renderList(false); renderEditor(); persistSoon();
                flashStatus("已移入设定回收站", "ok");
              });
          }
        });
      } else {
        items.push({ id: "new-point", label: "在此新建时间点", act: () => newPoint({ minute }) });
        items.push({ id: "new-outline", label: "在此新建大纲节点", act: () => createItem({ outline: true, minute }) });
        items.push({ sep: true });
        items.push({ id: "calendar", label: "纪年设置…", act: openCalendar });
      }
      openMenu(items, { x: e.clientX, y: e.clientY });
    });
    pane.addEventListener("click",e => {
      const b = e.target.closest("[data-cmd]");
      if (!b || drag) return;
      switch (b.dataset.cmd) {
        case "first":
          if (empty.dataset.create==="yes") createItem();
          else {
            activeFilter = "all"; searchQuery = ""; $("#loreSearch").value="";
            renderList(false); fit();
          }
          break;
        case "calendar": openCalendar();break;
        case "year": case "month": case "day": {
          const current=rows.find(r=>r.o.id===selectedId);
          goScale(b.dataset.cmd,current?current.t:middle);break;
        }
        case "newPoint": newPoint(); break;
        case "newOutline": createItem({ outline: true }); break;
        case "undo": replay(false); break;
        case "redo": replay(true); break;
        case "tidy":
          commit(rows.filter(r => r.manual).map(r => [r.o,[state(r.o)[0],undefined,undefined,state(r.o)[3]]]));
          fit(); break;
        case "fit": fit(); break;
        case "one": goScale($("#stPct").dataset.view); break;
        case "minus": zoomAt(zoom/1.25,width/2,axis()); break;
        case "plus": zoomAt(zoom*1.25,width/2,axis()); break;
      }
    });
    picker.addEventListener("change", () => {
      const id = picker.value;
      picker.value = "";
      if (id) select(id,true);
    });
    function syncEditor() {
      const mk=chron().points.find(o=>o.id===selectedId);
      if (mk) {syncPoint(mk);return;}
      const input = $("#stDay"), field = $("#stClock");
      if (!input || !field) return;
      const idx = data.outlines.findIndex(o => o.id===selectedId);
      if (idx<0) return;
      const o = data.outlines[idx], t = time(o,idx);
      input.value = day(t);
      $("#stOutlineDate").textContent=stamp(t,o);
      field.value = clock(t);
      $("#stAuto").textContent = valid(o.storyTime) ? "按大纲顺序" : "随大纲顺序";
      $("#stAuto").disabled = !valid(o.storyTime);
    }
    function editor(o,form) {
      const header = $(".lf-head",form);
      $("h3",header).textContent = "时间线节点";
      const block = document.createElement("div");
      block.className = "st-fields";
      block.innerHTML = `<div class="lf-grid">
        <div class="lf-field"><label for="stDay">故事日（第几天）</label><input id="stDay" type="number" min="-999999" max="999999" step="1" required></div>
        <div class="lf-field"><label for="stClock">时刻</label><input id="stClock" type="time" step="60" required></div>
        </div><div class="st-auto"><span>第 1 天之前可填 0 或负数</span><button id="stAuto" type="button" title="取消固定时间，按大纲顺序排布">按大纲顺序</button></div>`;
      block.insertAdjacentHTML("beforeend",'<div id="stOutlineDate" class="st-outline-date"></div>');
      header.after(block);
      syncEditor();
      function changeTime() {
        const field = $("#stClock"), input = $("#stDay");
        if (!field || !input) return;
        if (!input.validity.valid || !field.validity.valid || !field.value) {
          syncEditor();
          flashStatus("请填写整数天数和有效时刻", "warn");
          return;
        }
        const [h,m] = field.value.split(":").map(Number);
        const t = (Number(input.value)-1)*DAY+h*60+m;
        if (!valid(t)) { syncEditor(); return; }
        commit([[o,[t,o.bubbleX,o.bubbleY]]]);
        locate(o.id,false);
      }
      for (const field of [$("#stDay"),$("#stClock")]) {
        field.addEventListener("change",changeTime);
        field.addEventListener("keydown",e => { if (e.key==="Enter") field.blur(); });
      }
      $("#stAuto").addEventListener("click",() => {
        commit([[o,[undefined,o.bubbleX,o.bubbleY]]]);
        locate(o.id,false);
      });
    }
    const dialog = document.createElement("div");
    dialog.id = "stCalendar";
    dialog.className = "modal";
    dialog.hidden=true;
    dialog.innerHTML=`<form id="stCalForm" class="modalbox st-cal" aria-label="纪年设置" novalidate>
      <div class="lf-head"><div><div class="lore-kicker">当前作品 · 时间线</div><h3>纪年设置</h3></div>
        <button type="button" class="lf-close" id="stCalClose" aria-label="关闭纪年设置">✕</button></div>
      <div class="lf-field"><label for="stEra">纪年名称</label><input id="stEra" maxlength="24" placeholder="甲龙历、星海纪元、公元…" required></div>
      <div class="lf-field"><label for="stRule">每月天数</label>
        <select id="stRule"><option value="solar">常用月份 · 按公历规则计算闰年</option><option value="fixed">每月等长 · 自定月数和天数</option><option value="custom">逐月指定天数 · 每年相同</option></select>
      </div>
      <div id="stFixed" class="lf-grid" hidden>
        <div class="lf-field"><label for="stCountMonths">每年几个月</label><input id="stCountMonths" type="number" min="1" max="24"></div>
        <div class="lf-field"><label for="stMonthDays">每月多少天</label><input id="stMonthDays" type="number" min="1" max="366"></div>
      </div>
      <div id="stCustom" class="lf-field" hidden><label for="stLengths">按顺序填写每月天数，用逗号分隔（最多 24 个月）</label><input id="stLengths" maxlength="120" placeholder="30, 29, 30, 29, …"></div>
      <div><div class="st-date-label">故事第 1 天对应的日期</div>
        <div class="st-ymd">
          <label><input type="number" id="stOriginY" step="1" min="-999999" max="999999">年</label>
          <label><input type="number" id="stOriginM" min="1" max="24">月</label>
          <label><input type="number" id="stOriginD" min="1" max="366">日</label>
        </div>
      </div>
      <div class="st-preview"><span>故事起点</span><b id="stCalPreview"></b></div>
      <p class="st-note">只应用于当前作品。修改起点时，大纲仍按故事日换算，独立时间点保留填写的年月日。</p>
      <div class="modalfoot"><button class="btn ghost" id="stCalCancel" type="button">取消</button><button class="btn accent" id="stCalSave" type="submit">保存纪年</button></div>
    </form>`;
    document.body.appendChild(dialog);
    function calPreview() {
      const rule=$("#stRule").value;
      $("#stFixed").hidden=rule!=="fixed";
      $("#stCustom").hidden=rule!=="custom";
      const name=$("#stEra").value.trim();
      const origin={y:$("#stOriginY").valueAsNumber,m:$("#stOriginM").valueAsNumber,d:$("#stOriginD").valueAsNumber};
      let months=null,error="";
      if (rule==="fixed") {
        const n=$("#stCountMonths").valueAsNumber,days=$("#stMonthDays").valueAsNumber;
        if (!Number.isInteger(n)||n<1||n>24) error="每年的月份数应为 1 到 24。";
        else months=Array(n).fill(days);
      } else if (rule==="custom") {
        months=$("#stLengths").value.trim().split(/[，,、\s]+/).map(Number);
      }
      const c={name,origin,months};
      if (!name) error="请填写纪年名称。";
      else if (months && (!months.length || months.length>24 || months.some(n=>!Number.isInteger(n)||n<1||n>366)))
        error="可设 1 至 24 个月，每月 1 至 366 天。";
      if (!error && !validDate(origin,c)) error="起始日期无效，请检查年、月、日。";
      if (!error) {
        const bad=chron().points.find(o=>!validDate(o.at,c));
        if (bad) error="新历法中没有 "+dateText(bad,0)+"，请先调整这条记录或修改月长。";
      }
      $("#stCalPreview").textContent=error || labelDate(origin,"day",c);
      $(".st-preview",dialog).classList.toggle("st-invalid",!!error);
      $("#stCalSave").disabled=!!error;
      return error ? null : c;
    }
    function openCalendar() {
      const c=calendar(), a=c.origin;
      $("#stEra").value=c.name;
      $("#stRule").value=!c.months ? "solar" : c.months.every(x=>x===c.months[0]) ? "fixed":"custom";
      $("#stOriginY").value=a.y; $("#stOriginM").value=a.m; $("#stOriginD").value=a.d;
      $("#stCountMonths").value=numMonths(c);
      $("#stMonthDays").value=c.months?c.months[0]:30;
      $("#stLengths").value=(c.months||GREGORIAN).join(", ");
      dialog.hidden=false;
      calPreview();
      $("#stEra").focus(); $("#stEra").select();
    }
    $("#stCalForm").addEventListener("input",calPreview);
    $("#stCalForm").addEventListener("change",calPreview);
    $("#stCalCancel").onclick=$("#stCalClose").onclick=()=>{dialog.hidden=true;};
    dialog.addEventListener("click",e=>{ if (e.target===dialog) dialog.hidden=true; });
    $("#stCalForm").addEventListener("submit", e=>{
      e.preventDefault();
      const c=calPreview();
      if (!c) return;
      chron().calendar=c; chron().customized=true; data.updated=nowStr();
      dialog.hidden=true;
      undo=[];redo=[];follow="";autoFit=true;
      renderList(false); renderEditor(); persistSoon();
      flashStatus("已应用当前作品的纪年设置","ok");
    });
    function newPoint(where) {
      const marks=chron().points;
      let t,precision="day";
      if (where && valid(where.minute)) {
        t=where.minute;
        const scale=$("#stPct").dataset.view;
        precision=scale==="year" || scale==="month" ? scale : zoom>1.7 ? "minute" : "day";
      } else if (marks.length) {
        const prev=marks[marks.length-1];
        precision=prev.precision;
        const at={...prev.at};
        if (precision==="year") { at.y++;t=minutesOf(at,calendar()); }
        else if (precision==="month") {
          if (++at.m>numMonths(calendar())) {at.m=1; at.y++;}
          t=minutesOf(at,calendar());
        } else t=time(prev,0)+(precision==="minute"?60:DAY);
      } else {
        t=0;
        if (!autoFit && $("#stPct").dataset.view==="year") precision="year";
        else if (!autoFit && $("#stPct").dataset.view==="month") precision="month";
      }
      const at=normalizeAt(atDate(bound(t),calendar()),precision);
      const item={id:uid("mark"),kind:"story-mark",title:"",notes:"",tone:"jade",precision,at,updated:nowStr()};
      marks.push(item);
      if (activeFilter!=="onlyPoints") activeFilter="all";
      searchQuery=""; $("#loreSearch").value="";
      selectedId=item.id;
      data.updated=nowStr();
      renderList(false);renderEditor();persistSoon();locate(item.id,false);
      $("#lfTitle").focus();
    }
    const palette = {jade:"青碧",setup:"静蓝",sugar:"桃粉",twist:"紫藤",hype:"琥珀",knife:"朱红"};
    function pointEditor(o,form) {
      form.innerHTML=`
        <div class="lf-head"><div><div class="lore-kicker">时间线 · 独立记录</div><h3>独立时间点</h3></div>
        <button class="lf-close" type="button" id="btnLoreCloseEditor" title="收起详情">✕</button></div>
        <div class="lf-field"><label for="lfTitle">事件名称（可留空）</label>
          <input id="lfTitle" placeholder="留空时仅标记日期" value="${esc(o.title||"")}"></div>
        <div class="st-fields">
          <div class="st-precision"><button id="stEditCal" title="修改当前作品的纪年设置">${esc(calendar().name)} ▾</button>
          <select id="stPrecision" aria-label="记录精度"><option value="year">仅年份</option><option value="month">年、月</option><option value="day">年、月、日</option><option value="minute">精确到时分</option></select></div>
          <div class="st-ymd" id="stDateParts">
            <label><input id="stYear" aria-label="年份" type="number" step="1" min="-999999" max="999999" required>年</label>
            <label id="stMfield"><input id="stMonth" aria-label="月份" type="number" min="1" required>月</label>
            <label id="stDfield"><input id="stDate" aria-label="日期" type="number" min="1" required>日</label>
          </div>
          <div class="lf-field" id="stClockBox"><input id="stClock" aria-label="时分" type="time" step="60"></div>
          <div class="st-auto"><span id="stPretty"></span><button id="stLocate" title="定位此时间点">定位</button></div>
        </div>
        <div class="st-colors"><span>标记颜色</span>${Object.entries(palette).map(([key,label])=>'<button class="st-'+key+'" data-tint="'+key+'" title="'+label+'" aria-label="'+label+'" aria-pressed="'+(key===o.tone)+'"></button>').join("")}</div>
        <div class="lf-field"><label for="lfNotes">事件备注</label><textarea id="lfNotes" placeholder="可以只标年份，也可以写下这一天发生的事。">${esc(o.notes||"")}</textarea></div>
        <div class="lf-foot"><span class="st-note">只在时间线中显示</span><button class="btn ghost danger" id="btnLoreDel">删除时间点</button></div>`;
      $("#loreEditorCol").scrollTop=0;
      $("#btnLoreCloseEditor").onclick=()=>{selectedId="";renderList(false);renderEditor();};
      $("#stEditCal").onclick=openCalendar;
      $("#stLocate").onclick=()=>locate(o.id,true);
      $("#btnLoreDel").onclick=()=>{
        const work=data;
        askConfirm("删除这个独立时间点？","将移入设定回收站，不影响任何大纲或章节。").then(ok=>{
          if (!ok || data!==work) return;
          pushTrashRecord("story-mark",o,[]);
          chron().points=chron().points.filter(p=>p!==o); selectedId=""; undo=[];redo=[];
          renderList(false);renderEditor();persistSoon();flashStatus("已移入设定回收站","ok");
        });
      };
      for (const [id,k] of [["#lfTitle","title"],["#lfNotes","notes"]]) {
        $(id).addEventListener("input",e=>{o[k]=e.target.value;o.updated=data.updated=nowStr();renderList(false);persistSoon();});
      }
      $$("[data-tint]",form).forEach(btn=>btn.onclick=()=>{
        o.tone=btn.dataset.tint;
        $$("[data-tint]",form).forEach(b=>b.setAttribute("aria-pressed",String(b===btn)));
        o.updated=data.updated=nowStr();renderList(false);persistSoon();
      });
      syncPoint(o);
      function updatePointDate(e) {
        const c=calendar(), precision=$("#stPrecision").value;
        const a=normalizeAt({
          y:$("#stYear").valueAsNumber,m:$("#stMonth").valueAsNumber,d:$("#stDate").valueAsNumber,
          minute:$("#stClock").valueAsNumber/60000
        },precision);
        if (!validDate(a,c)||!Number.isInteger(a.minute)||a.minute<0||a.minute>=DAY) {
          // Allow changing from e.g. January 31 to February without getting stuck on day 31.
          if (["stYear","stMonth"].includes(e.target.id) && validDate({...a,d:1},c) && a.d>monthLen(a.y,a.m,c)) {
            a.d=monthLen(a.y,a.m,c);
            flashStatus("已调整到所选月份的最后一天","warn");
          } else {
            syncPoint(o);flashStatus("该日期无效，已保留原时间","warn");return;
          }
        }
        const t=minutesOf(a,c);
        commit([[o,[t,o.bubbleX,o.bubbleY,precision]]]);
        if (e.target.id==="stPrecision") goScale(precision,t);
        locate(o.id,false);
      }
      for(const id of ["#stYear","#stMonth","#stDate","#stPrecision","#stClock"]) {
        $(id).addEventListener("change",updatePointDate);
        $(id).addEventListener("keydown",e=>{if(e.key==="Enter") e.target.blur();});
      }
    }
    function syncPoint(o) {
      if (!$("#stPrecision")) return;
      const a=o.at, prec=o.precision;
      $("#stPrecision").value=prec;
      $("#stYear").value=a.y;
      $("#stMonth").value=a.m;
      $("#stMonth").max=numMonths(calendar());
      $("#stDate").value=a.d;
      $("#stDate").max=monthLen(a.y,a.m,calendar());
      $("#stClock").value=clock(a.minute);
      $("#stMfield").hidden=prec==="year";
      $("#stDfield").hidden=prec==="year" || prec==="month";
      $("#stClockBox").hidden=prec!=="minute";
      $("#stPretty").textContent=dateText(o,0);
    }

    if (typeof ResizeObserver !== "undefined") new ResizeObserver(resize).observe(surface);
    else window.addEventListener("resize",resize);
    return { show, render, editor, locate, place, openCalendar, pointEditor, newPoint };
  }

/* ===== src/lore/07a-map-presets.js ===== */
  /* 世界地图皮肤、地标与图章预设 */
  var WM_SKINS = {
      parchment: {
        name: "羊皮纸古图",
        seaDeep: "#8ea6ac", sea: "#b2c8ca", shoal: "#cfe0da",
        coast: "#e2d7b2", land: "#c7d3a2", land2: "#d8c28d", high: "#b69670", peak: "#eee8da",
        ink: "#4a3826", grid: "rgba(74,56,38,.12)", frame: "#7a5c3e"
      },
      celadon: {
        name: "青瓷水墨",
        seaDeep: "#93b4ae", sea: "#b7d3cc", shoal: "#d6e7e1",
        coast: "#e2ecdd", land: "#c1dbc3", land2: "#9ec2ad", high: "#7d9f8d", peak: "#eff5f1",
        ink: "#243b30", grid: "rgba(36,59,48,.11)", frame: "#3d6b56"
      },
      night: {
        name: "暗夜海图",
        seaDeep: "#09101a", sea: "#111e2e", shoal: "#1b3046",
        coast: "#243544", land: "#2b424d", land2: "#394f59", high: "#4f606a", peak: "#8095aa",
        ink: "#c9d7e8", grid: "rgba(201,215,232,.10)", frame: "#5e7fa3"
      },
      theme: {
        name: "跟随主题",
        seaDeep: "", sea: "", shoal: "", coast: "", land: "", land2: "", high: "", peak: "",
        ink: "", grid: "", frame: ""
      }
    };
  var WM_PIN_TYPES = {
      capital: { label: "王都", ch: "♛" },
      town:    { label: "城镇", ch: "⌂" },
      port:    { label: "港口", ch: "⚓" },
      fort:    { label: "关隘", ch: "⛨" },
      tower:   { label: "高塔", ch: "▲" },
      ruin:    { label: "秘境", ch: "✦" },
      mine:    { label: "矿脉", ch: "◆" },
      camp:    { label: "营地", ch: "⛺" },
      battle:  { label: "战场", ch: "⚔" },
      temple:  { label: "神殿", ch: "✚" }
    };
  var WM_STAMP_TYPES = {
      capital:   "王都",
      castle:    "城邦",
      town:      "集镇",
      village:   "村庄",
      port:      "海港",
      fort:      "要塞",
      temple:    "神殿",
      tower:     "高塔",
      ship:      "帆船",
      ruin:      "古迹",
      farm:      "农庄",
      camp:      "营地",
      mountain:  "山脉",
      forest:    "针叶林",
      broadleaf: "阔叶林",
      volcano:   "火山",
      island:    "岛屿",
      wave:      "海浪",
      whirlpool: "漩涡",
      swamp:     "沼泽"
    };

    var pane = document.createElement("div");
    pane.className = "wm-pane";

/* ===== src/lore/07b-map-render.js ===== */
﻿  /* ================================================================
     设定第五视图 · 世界地图渲染层（底图生成 / 地形笔刷 / 图章与势力图层绘制）
     ================================================================ */
  var WM_MAP_W = 1400, WM_MAP_H = 900;
  var WM_STAMP_GROUPS = {
    capital: "human", castle: "human", town: "human", village: "human",
    port: "human", fort: "human", temple: "human", tower: "human",
    ship: "human", ruin: "human", farm: "human", camp: "human",
    mountain: "nature", forest: "nature", broadleaf: "nature", volcano: "nature",
    island: "nature", wave: "nature", whirlpool: "nature", swamp: "nature"
  };
  var WM_STAMP_CUSTOM_KEY = "ws.mapCustomStamps.v1";

  function attachWorldMapRender(S) {
    var MAP_W = WM_MAP_W, MAP_H = WM_MAP_H;
    var SKINS = WM_SKINS, PIN_TYPES = WM_PIN_TYPES, STAMP_TYPES = WM_STAMP_TYPES;
    var STAMP_CUSTOM_KEY = WM_STAMP_CUSTOM_KEY;
    function hexToRgb(col) {
      if (!col) return [128, 128, 128];
      var s = String(col).trim();
      if (s.charAt(0) === "#") {
        s = s.slice(1);
        if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
        var n = parseInt(s, 16);
        if (!isNaN(n)) return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
      }
      var m = s.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
      if (m) return [Math.round(+m[1]), Math.round(+m[2]), Math.round(+m[3])];
      return [128, 128, 128];
    }

    function mixRgb(a, b, t) {
      t = t < 0 ? 0 : (t > 1 ? 1 : t);
      return [
        Math.round(a[0] + (b[0] - a[0]) * t),
        Math.round(a[1] + (b[1] - a[1]) * t),
        Math.round(a[2] + (b[2] - a[2]) * t)
      ];
    }

    function skinPalette(m) {
      var sk = SKINS[m.skin] || SKINS.parchment;
      if (m.skin !== "theme") return sk;
      var cs = getComputedStyle(document.body);
      var sea = (cs.getPropertyValue("--bg") || "#1e1d1b").trim();
      var seaDeep = (cs.getPropertyValue("--face-2") || "#161514").trim();
      var land = (cs.getPropertyValue("--face-3") || "#2b2926").trim();
      var land2 = (cs.getPropertyValue("--face") || "#242220").trim();
      var frame = (cs.getPropertyValue("--accent") || "#d97757").trim();
      var ink = (cs.getPropertyValue("--text") || "#eceae4").trim();
      var sRgb = hexToRgb(sea), lRgb = hexToRgb(land), l2Rgb = hexToRgb(land2), fRgb = hexToRgb(frame), iRgb = hexToRgb(ink);
      var shoal = mixRgb(sRgb, lRgb, 0.32);
      var coast = mixRgb(lRgb, fRgb, 0.14);
      var high = mixRgb(l2Rgb, iRgb, 0.18);
      var peak = mixRgb(l2Rgb, iRgb, 0.42);
      return {
        name: "跟随主题",
        sea: sea,
        seaDeep: seaDeep,
        shoal: "rgb(" + shoal.join(",") + ")",
        coast: "rgb(" + coast.join(",") + ")",
        land: land,
        land2: land2,
        high: "rgb(" + high.join(",") + ")",
        peak: "rgb(" + peak.join(",") + ")",
        ink: ink,
        grid: (cs.getPropertyValue("--line") || "rgba(255,255,255,.12)").trim(),
        frame: frame
      };
    }

    /* 轻量确定性 2D 噪声地形生成器（用于程序化大陆） */
    function hash2(ix, iy, seed) {
      var n = Math.sin(ix * 127.1 + iy * 311.7 + seed * 74.7) * 43758.5453123;
      return n - Math.floor(n);
    }
    function smoothNoise(x, y, seed) {
      var ix = Math.floor(x), iy = Math.floor(y);
      var fx = x - ix, fy = y - iy;
      var ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
      var a = hash2(ix, iy, seed), b = hash2(ix + 1, iy, seed);
      var c = hash2(ix, iy + 1, seed), d = hash2(ix + 1, iy + 1, seed);
      return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
    }
    function fbm(x, y, seed) {
      var v = 0, amp = 0.5, freq = 1;
      for (var i = 0; i < 4; i++) {
        v += amp * smoothNoise(x * freq, y * freq, seed + i * 19);
        freq *= 2.02; amp *= 0.5;
      }
      return v;
    }

    function brushKey(bs) {
      if (!bs || !bs.length) return "0";
      var n = 0, last = "";
      for (var i = 0; i < bs.length; i++) {
        var st = bs[i];
        n += ((st.points ? st.points.length : 0) * 131) + (st.mode === "sea" ? 7 : 3) + Math.round((st.radius || 0) * 17);
        if (st.points && st.points.length) {
          var lp = st.points[st.points.length - 1];
          last = st.mode + st.radius + ":" + lp[0] + "," + lp[1];
        }
      }
      return bs.length + ":" + n + ":" + last;
    }

    function buildProceduralBase(m, pal) {
      var bs = (m.brushStrokes || []);
      var key = [m.id, m.seed, m.seaLevel, m.skin, pal.sea, pal.land, brushKey(bs)].join("|");
      if (S.bgCache.key === key && S.bgCache.canvas) return S.bgCache.canvas;
      var off = document.createElement("canvas");
      off.width = MAP_W; off.height = MAP_H;
      var octx = off.getContext("2d");

      var cell = 3;
      var cols = Math.ceil(MAP_W / cell), rows = Math.ceil(MAP_H / cell);
      var seaLv = Number(m.seaLevel) || 0.46;
      var seed = m.seed || 1042;
      var noiseKey = seed + "|" + cols + "|" + rows;
      var baseGrid;
      if (S.baseNoiseCache.key === noiseKey && S.baseNoiseCache.data) {
        baseGrid = S.baseNoiseCache.data;
      } else {
        baseGrid = new Float32Array(cols * rows);
        for (var r = 0; r < rows; r++) {
          var ny = (r / rows) * 2 - 1;
          for (var c = 0; c < cols; c++) {
            var nx = (c / cols) * 2 - 1;
            var distEdge = Math.max(Math.abs(nx), Math.abs(ny));
            var falloff = Math.pow(Math.max(0, distEdge - 0.15) / 0.85, 1.8) * 0.58;
            baseGrid[r * cols + c] = fbm((c / cols) * 4.4, (r / rows) * 3.1, seed) - falloff;
          }
        }
        S.baseNoiseCache = { key: noiseKey, cols: cols, rows: rows, data: baseGrid };
      }

      var grid = new Float32Array(baseGrid);

      /* 地形笔刷：按线段连续插值叠加到细网格，支持自然大陆（与随机大陆同款噪声）、平原、高地、山脉、浅海、深海 */
      for (var si = 0; si < bs.length; si++) {
        var st = bs[si];
        var spts = st.points || [];
        if (!spts.length) continue;
        var rad = Math.max(3, Number(st.radius) || 20);
        var rad2 = rad * rad;
        var bmode = st.mode || "land";
        for (var pi = 0; pi < spts.length; pi++) {
          var p0 = pi === 0 ? spts[0] : spts[pi - 1];
          var p1 = spts[pi];
          var x0 = p0[0], y0 = p0[1], x1 = p1[0], y1 = p1[1];
          var vx = x1 - x0, vy = y1 - y0;
          var segLen2 = vx * vx + vy * vy;
          var cc0 = Math.max(0, Math.floor((Math.min(x0, x1) - rad) / cell));
          var cc1 = Math.min(cols - 1, Math.ceil((Math.max(x0, x1) + rad) / cell));
          var rr0 = Math.max(0, Math.floor((Math.min(y0, y1) - rad) / cell));
          var rr1 = Math.min(rows - 1, Math.ceil((Math.max(y0, y1) + rad) / cell));
          for (var rr = rr0; rr <= rr1; rr++) {
            var cyp = rr * cell + cell * 0.5;
            for (var cc = cc0; cc <= cc1; cc++) {
              var cxp = cc * cell + cell * 0.5;
              var pr = segLen2 > 0 ? Math.max(0, Math.min(1, ((cxp - x0) * vx + (cyp - y0) * vy) / segLen2)) : 0;
              var dxp = cxp - (x0 + pr * vx), dyp = cyp - (y0 + pr * vy);
              var d2 = dxp * dxp + dyp * dyp;
              if (d2 > rad2) continue;
              var tEdge = 1 - Math.sqrt(d2) / rad;
              var smoothFall = tEdge * tEdge * (3 - 2 * tEdge);
              var jit = hash2(cc, rr, seed + si * 13);
              var idx = rr * cols + cc;
              if (bmode === "sea") {
                grid[idx] = Math.min(grid[idx], seaLv - 0.015 - 0.13 * smoothFall - 0.02 * jit);
              } else if (bmode === "shoal") {
                var shoalH = seaLv - 0.042 + 0.028 * smoothFall + 0.008 * jit;
                grid[idx] = grid[idx] > seaLv ? Math.min(grid[idx], shoalH) : Math.max(grid[idx], shoalH);
              } else if (bmode === "plain") {
                grid[idx] = Math.max(grid[idx], seaLv + 0.022 + 0.048 * smoothFall + 0.012 * jit);
              } else if (bmode === "highland") {
                grid[idx] = Math.max(grid[idx], seaLv + 0.045 + 0.145 * smoothFall + 0.025 * jit);
              } else if (bmode === "peak") {
                grid[idx] = Math.max(grid[idx], seaLv + 0.08 + 0.24 * smoothFall + 0.035 * jit);
              } else {
                /* "land"：使用与随机大陆完全一致的 FBM 噪声纹理，平滑抬升到陆地层，不出现深色硬芯 */
                var natNoise = fbm((cc / cols) * 4.4, (rr / rows) * 3.1, seed);
                var natH = seaLv + 0.02 + Math.max(0.015, (natNoise - 0.36) * 0.24) * (0.45 + 0.55 * smoothFall) + 0.01 * jit;
                grid[idx] = Math.max(grid[idx], natH);
              }
            }
          }
        }
      }

      /* 分层设色渲染到 cols×rows ImageData，再平滑放大至 MAP_W×MAP_H */
      var seaDeepRgb = hexToRgb(pal.seaDeep);
      var seaRgb = hexToRgb(pal.sea);
      var shoalRgb = hexToRgb(pal.shoal || pal.sea);
      var coastRgb = hexToRgb(pal.coast || pal.land);
      var landRgb = hexToRgb(pal.land);
      var land2Rgb = hexToRgb(pal.land2);
      var highRgb = hexToRgb(pal.high || pal.land2);
      var peakRgb = hexToRgb(pal.peak || pal.land2);

      var tmp = document.createElement("canvas");
      tmp.width = cols; tmp.height = rows;
      var tctx = tmp.getContext("2d");
      var imgData = tctx.createImageData(cols, rows);
      var buf = imgData.data;

      for (var r1 = 0; r1 < rows; r1++) {
        for (var c1 = 0; c1 < cols; c1++) {
          var h = grid[r1 * cols + c1];
          var d = h - seaLv;
          var rgb;
          if (d <= 0) {
            if (d < -0.14) rgb = seaDeepRgb;
            else if (d < -0.05) rgb = mixRgb(seaDeepRgb, seaRgb, (d + 0.14) / 0.09);
            else rgb = mixRgb(seaRgb, shoalRgb, (d + 0.05) / 0.05);
          } else {
            if (d < 0.035) rgb = mixRgb(coastRgb, landRgb, d / 0.035);
            else if (d < 0.13) rgb = mixRgb(landRgb, land2Rgb, (d - 0.035) / 0.095);
            else if (d < 0.24) rgb = mixRgb(land2Rgb, highRgb, (d - 0.13) / 0.11);
            else rgb = mixRgb(highRgb, peakRgb, Math.min(1, (d - 0.24) / 0.12));
          }
          var off4 = (r1 * cols + c1) * 4;
          buf[off4] = rgb[0];
          buf[off4 + 1] = rgb[1];
          buf[off4 + 2] = rgb[2];
          buf[off4 + 3] = 255;
        }
      }
      tctx.putImageData(imgData, 0, 0);
      octx.imageSmoothingEnabled = true;
      octx.imageSmoothingQuality = "high";
      octx.drawImage(tmp, 0, 0, MAP_W, MAP_H);

      /* 精细海岸线手绘墨线描边 */
      octx.fillStyle = pal.ink;
      octx.globalAlpha = 0.58;
      for (var r2 = 1; r2 < rows - 1; r2++) {
        for (var c2 = 1; c2 < cols - 1; c2++) {
          var h2 = grid[r2 * cols + c2];
          if (h2 > seaLv) {
            if (grid[(r2 - 1) * cols + c2] <= seaLv || grid[(r2 + 1) * cols + c2] <= seaLv ||
                grid[r2 * cols + (c2 - 1)] <= seaLv || grid[r2 * cols + (c2 + 1)] <= seaLv) {
              octx.fillRect(c2 * cell, r2 * cell, 1.8, 1.8);
            }
          }
        }
      }
      octx.globalAlpha = 1;
      S.bgCache = { key: key, canvas: off, imgUrl: S.bgCache.imgUrl, imgObj: S.bgCache.imgObj };
      return off;
    }

    function saveCustomStamps() {
      try { localStorage.setItem(STAMP_CUSTOM_KEY, JSON.stringify(S.customStamps)); } catch (e) { /* */ }
    }

    function getStampImg(src) {
      if (!src) return null;
      var entry = S.stampImgCache[src];
      if (entry) return entry;
      var im = new Image();
      entry = { img: im, ok: false, w: 0, h: 0 };
      S.stampImgCache[src] = entry;
      im.onload = function () {
        entry.ok = true;
        entry.w = im.naturalWidth || im.width || 64;
        entry.h = im.naturalHeight || im.height || 64;
        S.render();
      };
      im.src = src;
      return entry;
    }

    function allPngStamps() {
      return S.manifestStamps.concat(S.customStamps);
    }

    if (typeof fetch === "function") {
      fetch("assets/map-stamps/manifest.json").then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
        if (j && Array.isArray(j.items)) {
          S.manifestStamps = j.items;
          if (S.tool === "stamp") S.syncHud();
        }
      }).catch(function () { /* ignore */ });
    }

    function drawStampShape(c2, st, pal, isSel, mapSkin) {
      c2.save();
      c2.translate(st.x, st.y);
      var sc = st.scale || 1;
      c2.scale(sc, sc);
      var ink = isSel ? "#d97757" : pal.ink;

      if (st.kind === "png" && st.imgSrc) {
        var entry = getStampImg(st.imgSrc);
        if (entry && entry.ok && entry.w && entry.h) {
          var maxSide = Math.max(entry.w, entry.h) || 64;
          var base = 64 / maxSide;
          var dw = entry.w * base, dh = entry.h * base;
          c2.save();
          if (st.invertDark && mapSkin === "night") c2.filter = "invert(1) brightness(1.15)";
          c2.imageSmoothingEnabled = true;
          c2.imageSmoothingQuality = "high";
          c2.drawImage(entry.img, -dw / 2, -dh / 2, dw, dh);
          c2.restore();
          if (isSel) {
            c2.strokeStyle = "#d97757";
            c2.lineWidth = 1.6;
            c2.setLineDash([4, 3]);
            c2.strokeRect(-dw / 2 - 4, -dh / 2 - 4, dw + 8, dh + 8);
            c2.setLineDash([]);
          }
          if (st.label) {
            c2.font = "600 12px sans-serif";
            c2.textAlign = "center";
            c2.strokeStyle = pal.land || "#fff";
            c2.lineWidth = 3.5;
            c2.strokeText(st.label, 0, dh / 2 + 14);
            c2.fillStyle = ink;
            c2.fillText(st.label, 0, dh / 2 + 14);
          }
        } else {
          c2.strokeStyle = ink;
          c2.strokeRect(-16, -16, 32, 32);
        }
        c2.restore();
        return;
      }

      c2.strokeStyle = ink;
      c2.fillStyle = pal.land2 || "#d8c28d";
      c2.lineWidth = isSel ? 1.85 : 1.15;
      c2.lineCap = "round";
      c2.lineJoin = "round";

      /* 细部排线阴影小助手（模拟铜版画刻线） */
      function shadeRect(x, y, w, h) {
        c2.save();
        c2.globalAlpha *= 0.24;
        c2.fillStyle = ink;
        c2.fillRect(x, y, w, h);
        c2.globalAlpha *= 1.6;
        c2.lineWidth = 0.65;
        c2.beginPath();
        for (var sy = y + 2.5; sy < y + h; sy += 3) {
          c2.moveTo(x + 1, sy); c2.lineTo(x + w - 1, sy);
        }
        c2.stroke();
        c2.restore();
      }
      function fineLine(x1, y1, x2, y2) {
        c2.save();
        c2.globalAlpha *= 0.65;
        c2.lineWidth = 0.7;
        c2.beginPath(); c2.moveTo(x1, y1); c2.lineTo(x2, y2); c2.stroke();
        c2.restore();
      }
      function drawGround(hw) {
        c2.save();
        c2.globalAlpha *= 0.5;
        c2.lineWidth = 0.8;
        c2.beginPath();
        c2.moveTo(-hw, 15); c2.lineTo(hw, 15);
        c2.moveTo(-hw * 0.65, 17.5); c2.lineTo(hw * 0.55, 17.5);
        c2.stroke();
        c2.restore();
      }

      function drawPeak(px, py, w, h) {
        var lx = px - w * 0.5, rx = px + w * 0.5, by = py + h * 0.5, ty = py - h * 0.5;
        c2.beginPath();
        c2.moveTo(lx, by); c2.lineTo(px, ty); c2.lineTo(rx, by); c2.closePath();
        c2.fillStyle = pal.high || pal.land2;
        c2.fill();
        /* 右坡阴影 + 细密刻线 */
        c2.beginPath();
        c2.moveTo(px, ty); c2.lineTo(px + 2, ty + h * 0.42); c2.lineTo(px - 2, ty + h * 0.65); c2.lineTo(px + 3, by);
        c2.lineTo(rx, by); c2.closePath();
        c2.save();
        c2.globalAlpha *= 0.30;
        c2.fillStyle = ink;
        c2.fill();
        c2.clip();
        c2.globalAlpha *= 1.8;
        c2.lineWidth = 0.65;
        c2.beginPath();
        for (var k = -h; k < w; k += 3.2) {
          c2.moveTo(px + k, ty); c2.lineTo(px + k + h * 0.55, by);
        }
        c2.stroke();
        c2.restore();
        /* 雪顶 */
        c2.beginPath();
        c2.moveTo(px, ty);
        c2.lineTo(px - w * 0.16, ty + h * 0.32);
        c2.lineTo(px - w * 0.04, ty + h * 0.25);
        c2.lineTo(px + w * 0.06, ty + h * 0.34);
        c2.lineTo(px + w * 0.18, ty + h * 0.28);
        c2.closePath();
        c2.fillStyle = pal.peak || "#f5f0e4";
        c2.fill();
        c2.beginPath();
        c2.moveTo(lx, by); c2.lineTo(px, ty); c2.lineTo(rx, by);
        c2.moveTo(px, ty); c2.lineTo(px + 1.5, ty + h * 0.42); c2.lineTo(px - 1.5, ty + h * 0.68); c2.lineTo(px + 2, by);
        c2.stroke();
      }

      if (st.kind === "mountain") {
        drawPeak(-15, 4, 22, 20);
        drawPeak(15, 5, 21, 18);
        drawPeak(-5, 0, 26, 26);
        drawPeak(4, -2, 28, 29);
      } else if (st.kind === "forest") {
        var trees = [[-15, 4, 0.78], [15, 5, 0.78], [-8, -5, 0.9], [8, -4, 0.88], [0, 6, 0.98], [-3, 1, 0.86]];
        trees.forEach(function (tr) {
          var tx = tr[0], ty = tr[1], ts = tr[2];
          c2.save();
          c2.translate(tx, ty); c2.scale(ts, ts);
          c2.beginPath(); c2.moveTo(0, 4); c2.lineTo(0, 12); c2.stroke();
          c2.fillStyle = pal.land || "#9ec2ad";
          [[9, 6, -4], [7.5, 1, -9], [5.2, -4, -13.5]].forEach(function (lv) {
            c2.beginPath(); c2.moveTo(-lv[0], lv[1]); c2.lineTo(0, lv[2]); c2.lineTo(lv[0], lv[1]); c2.closePath(); c2.fill(); c2.stroke();
            /* 右侧树冠阴影 */
            c2.save(); c2.globalAlpha *= 0.22; c2.fillStyle = ink;
            c2.beginPath(); c2.moveTo(0, lv[2]); c2.lineTo(lv[0], lv[1]); c2.lineTo(0, lv[1]); c2.closePath(); c2.fill(); c2.restore();
          });
          c2.restore();
        });
        drawGround(20);
      } else if (st.kind === "broadleaf") {
        var crowns = [[-14, 4, 7.5], [14, 5, 7], [-6, -5, 9], [7, -3, 8.2], [0, 6, 8.5]];
        crowns.forEach(function (cr) {
          c2.beginPath(); c2.moveTo(cr[0], cr[1] + cr[2] - 2); c2.lineTo(cr[0], cr[1] + cr[2] + 6); c2.stroke();
        });
        crowns.forEach(function (cr) {
          c2.fillStyle = pal.land || "#c7d3a2";
          c2.beginPath(); c2.arc(cr[0], cr[1], cr[2], 0, Math.PI * 2); c2.fill(); c2.stroke();
          /* 右下叶簇阴影弧线 */
          c2.save(); c2.globalAlpha *= 0.26; c2.fillStyle = ink;
          c2.beginPath(); c2.arc(cr[0], cr[1], cr[2] - 0.5, -0.3, Math.PI * 0.65); c2.fill(); c2.restore();
          c2.save(); c2.lineWidth = 0.7; c2.globalAlpha *= 0.65;
          c2.beginPath(); c2.arc(cr[0] - 1.5, cr[1] - 1.5, cr[2] * 0.5, Math.PI * 1.1, Math.PI * 1.75); c2.stroke(); c2.restore();
        });
        drawGround(20);
      } else if (st.kind === "capital") {
        /* 宏伟王都：三重城郭 + 两侧角楼 + 中央高塔 + 飞檐 + 旗帜 + 阴影排线 */
        c2.fillStyle = pal.land2 || "#d8c28d";
        c2.beginPath(); c2.rect(-23, 5, 46, 10); c2.fill(); c2.stroke();
        shadeRect(6, 5, 17, 10);
        for (var wx = -21; wx < 21; wx += 6) fineLine(wx, 5, wx, 15);
        c2.beginPath(); c2.rect(-19, -5, 8, 20); c2.rect(11, -5, 8, 20); c2.fill(); c2.stroke();
        shadeRect(-14.5, -5, 3.5, 20); shadeRect(15.5, -5, 3.5, 20);
        c2.beginPath(); c2.rect(-8, -14, 16, 29); c2.fill(); c2.stroke();
        shadeRect(1, -14, 7, 29);
        /* 尖顶与旗帜 */
        c2.fillStyle = pal.frame || ink;
        c2.beginPath(); c2.moveTo(-10, -14); c2.lineTo(0, -26); c2.lineTo(10, -14); c2.closePath(); c2.fill(); c2.stroke();
        c2.beginPath(); c2.moveTo(-21, -5); c2.lineTo(-15, -13); c2.lineTo(-9, -5); c2.closePath(); c2.fill(); c2.stroke();
        c2.beginPath(); c2.moveTo(9, -5); c2.lineTo(15, -13); c2.lineTo(21, -5); c2.closePath(); c2.fill(); c2.stroke();
        c2.beginPath(); c2.moveTo(0, -26); c2.lineTo(0, -32); c2.lineTo(9, -29.5); c2.lineTo(0, -27); c2.stroke();
        /* 拱门与塔窗 */
        c2.fillStyle = ink;
        c2.beginPath(); c2.arc(0, 10, 3.5, Math.PI, 0); c2.lineTo(3.5, 15); c2.lineTo(-3.5, 15); c2.closePath(); c2.fill();
        c2.beginPath(); c2.arc(-3, -6, 1.3, 0, Math.PI * 2); c2.arc(3, -6, 1.3, 0, Math.PI * 2); c2.fill();
        drawGround(25);
      } else if (st.kind === "castle") {
        c2.fillStyle = pal.land2 || "#d8c28d";
        c2.beginPath(); c2.rect(-18, -3, 10, 17); c2.rect(8, -3, 10, 17); c2.rect(-10, 2, 20, 12); c2.fill(); c2.stroke();
        shadeRect(13, -3, 5, 17); shadeRect(2, 2, 6, 12);
        c2.beginPath(); c2.rect(-7, -11, 14, 25); c2.fill(); c2.stroke();
        shadeRect(1, -11, 6, 25);
        c2.fillStyle = pal.frame || ink;
        c2.beginPath(); c2.moveTo(-9, -11); c2.lineTo(0, -21); c2.lineTo(9, -11); c2.closePath(); c2.fill(); c2.stroke();
        c2.beginPath(); c2.moveTo(-20, -3); c2.lineTo(-13, -10); c2.lineTo(-6, -3); c2.closePath(); c2.fill(); c2.stroke();
        c2.beginPath(); c2.moveTo(6, -3); c2.lineTo(13, -10); c2.lineTo(20, -3); c2.closePath(); c2.fill(); c2.stroke();
        c2.beginPath(); c2.moveTo(0, -21); c2.lineTo(0, -27); c2.lineTo(8, -24.5); c2.lineTo(0, -22); c2.stroke();
        c2.fillStyle = ink;
        c2.beginPath(); c2.arc(0, 10, 3.2, Math.PI, 0); c2.lineTo(3.2, 14); c2.lineTo(-3.2, 14); c2.closePath(); c2.fill();
        fineLine(-4, -5, -4, -1); fineLine(4, -5, 4, -1);
        drawGround(22);
      } else if (st.kind === "town") {
        var houses = [[-14, 4, 11, 10], [11, 5, 11, 9], [-1, -3, 14, 12]];
        houses.forEach(function (hs) {
          var hx = hs[0], hy = hs[1], hw = hs[2], hh = hs[3];
          c2.fillStyle = pal.land2 || "#d8c28d";
          c2.beginPath(); c2.rect(hx - hw / 2, hy, hw, hh); c2.fill(); c2.stroke();
          shadeRect(hx + 1, hy, hw / 2 - 1, hh);
          c2.fillStyle = pal.high || pal.frame;
          c2.beginPath(); c2.moveTo(hx - hw / 2 - 2, hy); c2.lineTo(hx, hy - hh * 0.65); c2.lineTo(hx + hw / 2 + 2, hy); c2.closePath(); c2.fill(); c2.stroke();
          fineLine(hx - 2, hy + 4, hx - 2, hy + 7);
        });
        drawGround(22);
      } else if (st.kind === "village") {
        [[-11, 5, 9, 8], [9, 6, 9, 7], [-1, -1, 10, 9]].forEach(function (hs) {
          var hx = hs[0], hy = hs[1], hw = hs[2], hh = hs[3];
          c2.fillStyle = pal.coast || pal.land;
          c2.beginPath(); c2.rect(hx - hw / 2, hy, hw, hh); c2.fill(); c2.stroke();
          shadeRect(hx + 0.5, hy, hw / 2 - 0.5, hh);
          c2.fillStyle = pal.land2 || "#d8c28d";
          c2.beginPath(); c2.moveTo(hx - hw / 2 - 1.5, hy); c2.lineTo(hx, hy - hh * 0.72); c2.lineTo(hx + hw / 2 + 1.5, hy); c2.closePath(); c2.fill(); c2.stroke();
        });
        /* 栅栏与炊烟 */
        c2.beginPath(); c2.moveTo(2, -7); c2.quadraticCurveTo(5, -12, 1, -16); c2.stroke();
        fineLine(-18, 13, -18, 9); fineLine(-15, 13, -15, 9); fineLine(-19, 11, -14, 11);
        drawGround(20);
      } else if (st.kind === "port") {
        c2.fillStyle = pal.land2 || "#d8c28d";
        c2.beginPath(); c2.moveTo(-16, 12); c2.lineTo(-14, -12); c2.lineTo(-8, -12); c2.lineTo(-6, 12); c2.closePath(); c2.fill(); c2.stroke();
        shadeRect(-11, -11, 4, 22);
        c2.fillStyle = pal.frame || ink;
        c2.beginPath(); c2.moveTo(-15, -12); c2.lineTo(-11, -20); c2.lineTo(-7, -12); c2.closePath(); c2.fill(); c2.stroke();
        fineLine(-14, -15, -19, -17); fineLine(-14, -13, -20, -13);
        c2.beginPath(); c2.moveTo(-6, 10); c2.lineTo(19, 10); c2.moveTo(1, 10); c2.lineTo(1, 15); c2.moveTo(9, 10); c2.lineTo(9, 15); c2.moveTo(16, 10); c2.lineTo(16, 15); c2.stroke();
        c2.fillStyle = pal.peak || "#fff";
        c2.beginPath(); c2.moveTo(4, 6); c2.lineTo(16, 6); c2.lineTo(14, 10); c2.lineTo(6, 10); c2.closePath(); c2.fill(); c2.stroke();
        c2.beginPath(); c2.moveTo(10, 6); c2.lineTo(10, -4); c2.lineTo(17, 3); c2.closePath(); c2.fill(); c2.stroke();
        fineLine(-16, 15, 20, 15);
      } else if (st.kind === "fort") {
        c2.fillStyle = pal.high || pal.land2;
        c2.beginPath(); c2.rect(-19, -2, 38, 16); c2.fill(); c2.stroke();
        shadeRect(4, -2, 15, 16);
        for (var fx = -19; fx < 18; fx += 7.5) {
          c2.beginPath(); c2.rect(fx, -6, 4.5, 4); c2.fill(); c2.stroke();
        }
        fineLine(-15, 4, 15, 4); fineLine(-15, 9, 15, 9);
        c2.fillStyle = ink;
        c2.beginPath(); c2.arc(0, 10, 3, Math.PI, 0); c2.lineTo(3, 14); c2.lineTo(-3, 14); c2.closePath(); c2.fill();
        c2.beginPath(); c2.moveTo(0, -2); c2.lineTo(0, -18); c2.lineTo(10, -14); c2.lineTo(0, -10); c2.stroke();
        drawGround(23);
      } else if (st.kind === "temple") {
        c2.fillStyle = pal.land2 || "#d8c28d";
        c2.beginPath(); c2.rect(-19, 10, 38, 4); c2.fill(); c2.stroke();
        c2.beginPath(); c2.rect(-15, 7, 30, 3); c2.fill(); c2.stroke();
        [-11, -3.5, 3.5, 11].forEach(function (cx) {
          c2.beginPath(); c2.rect(cx - 1.8, -5, 3.6, 12); c2.fill(); c2.stroke();
          fineLine(cx + 0.5, -5, cx + 0.5, 7);
        });
        c2.fillStyle = pal.frame || ink;
        c2.beginPath(); c2.moveTo(-20, -5); c2.lineTo(0, -19); c2.lineTo(20, -5); c2.closePath(); c2.fill(); c2.stroke();
        c2.fillStyle = pal.peak || "#fff";
        c2.beginPath(); c2.arc(0, -10, 2.2, 0, Math.PI * 2); c2.fill();
        drawGround(22);
      } else if (st.kind === "tower") {
        c2.fillStyle = pal.land2 || "#d8c28d";
        c2.beginPath(); c2.moveTo(-9, 15); c2.lineTo(-6, -10); c2.lineTo(6, -10); c2.lineTo(9, 15); c2.closePath(); c2.fill(); c2.stroke();
        shadeRect(1, -9, 5, 23);
        fineLine(-7, 0, 7, 0); fineLine(-8, 7, 8, 7);
        c2.fillStyle = pal.frame || ink;
        c2.beginPath(); c2.moveTo(-9, -10); c2.lineTo(0, -25); c2.lineTo(9, -10); c2.closePath(); c2.fill(); c2.stroke();
        c2.fillStyle = ink;
        c2.beginPath(); c2.arc(0, -4, 1.8, 0, Math.PI * 2); c2.arc(0, 3.5, 1.8, 0, Math.PI * 2); c2.fill();
        drawGround(15);
      } else if (st.kind === "farm") {
        c2.fillStyle = pal.land2 || "#d8c28d";
        c2.beginPath(); c2.moveTo(-11, 14); c2.lineTo(-7, -7); c2.lineTo(1, -7); c2.lineTo(5, 14); c2.closePath(); c2.fill(); c2.stroke();
        shadeRect(-2, -6, 4, 19);
        c2.beginPath(); c2.moveTo(-13, -14); c2.lineTo(7, 4); c2.moveTo(7, -14); c2.lineTo(-13, 4); c2.stroke();
        fineLine(-11, -12, -8, -15); fineLine(5, -12, 8, -9);
        c2.beginPath(); c2.moveTo(7, 7); c2.lineTo(20, 7); c2.moveTo(7, 10.5); c2.lineTo(22, 10.5); c2.moveTo(7, 14); c2.lineTo(21, 14); c2.stroke();
      } else if (st.kind === "camp") {
        [[-10, 12, 10], [8, 12, 9]].forEach(function (tp) {
          c2.fillStyle = pal.coast || pal.land2;
          c2.beginPath(); c2.moveTo(tp[0] - tp[2], tp[1]); c2.lineTo(tp[0], tp[1] - tp[2] * 1.35); c2.lineTo(tp[0] + tp[2], tp[1]); c2.closePath();
          c2.fill(); c2.stroke();
          fineLine(tp[0], tp[1] - tp[2] * 1.35, tp[0] + tp[2] * 0.35, tp[1]);
          c2.fillStyle = ink;
          c2.beginPath(); c2.moveTo(tp[0] - 2.2, tp[1]); c2.lineTo(tp[0], tp[1] - 5); c2.lineTo(tp[0] + 2.2, tp[1]); c2.closePath(); c2.fill();
        });
        c2.beginPath(); c2.moveTo(0, 1); c2.quadraticCurveTo(-3, -4, 0, -9); c2.quadraticCurveTo(3, -4, 0, 1); c2.stroke();
        drawGround(22);
      } else if (st.kind === "whirlpool") {
        c2.beginPath();
        for (var a = 0; a < Math.PI * 5.2; a += 0.22) {
          var rr = 1.8 + a * 1.25;
          var wx = Math.cos(a) * rr, wy = Math.sin(a) * rr * 0.62;
          if (a === 0) c2.moveTo(wx, wy); else c2.lineTo(wx, wy);
        }
        c2.stroke();
        c2.beginPath(); c2.arc(-16, -6, 1.1, 0, Math.PI * 2); c2.arc(17, 5, 1.1, 0, Math.PI * 2); c2.fillStyle = ink; c2.fill();
      } else if (st.kind === "swamp") {
        c2.beginPath(); c2.ellipse(0, 8, 19, 5, 0, 0, Math.PI * 2); c2.stroke();
        fineLine(-12, 8, 12, 8);
        [-11, -4, 3, 10].forEach(function (rx) {
          c2.beginPath(); c2.moveTo(rx, 8); c2.lineTo(rx - 2.5, -7); c2.moveTo(rx, 8); c2.lineTo(rx + 2, -4.5); c2.stroke();
        });
      } else if (st.kind === "wave") {
        c2.beginPath();
        c2.moveTo(-22, -2); c2.quadraticCurveTo(-13, -10, -4, -3); c2.quadraticCurveTo(3, 2, 9, -4); c2.quadraticCurveTo(16, -9, 22, -2);
        c2.moveTo(-18, 6); c2.quadraticCurveTo(-9, -1, 0, 5); c2.quadraticCurveTo(9, 10, 18, 4);
        c2.moveTo(-11, 13); c2.quadraticCurveTo(-2, 8, 8, 13);
        c2.stroke();
        c2.beginPath(); c2.arc(-14, -7, 1.1, 0, Math.PI * 2); c2.arc(13, -6, 1.1, 0, Math.PI * 2); c2.arc(0, 1, 1, 0, Math.PI * 2); c2.fillStyle = ink; c2.fill();
      } else if (st.kind === "ship") {
        c2.fillStyle = pal.high || pal.land2;
        c2.beginPath(); c2.moveTo(-18, 5); c2.quadraticCurveTo(-12, 15, 0, 14); c2.quadraticCurveTo(14, 14, 20, 4); c2.closePath();
        c2.fill(); c2.stroke();
        fineLine(-13, 9, 15, 8.5);
        c2.beginPath(); c2.moveTo(-1, 5); c2.lineTo(-1, -19); c2.moveTo(9, 5); c2.lineTo(9, -11); c2.stroke();
        c2.fillStyle = pal.peak || "#f5f0e4";
        c2.beginPath(); c2.moveTo(-1, -16); c2.quadraticCurveTo(10, -10, 8, 2); c2.quadraticCurveTo(2, 0, -1, 2); c2.closePath(); c2.fill(); c2.stroke();
        c2.beginPath(); c2.moveTo(-1, -13); c2.quadraticCurveTo(-11, -8, -11, 1); c2.quadraticCurveTo(-5, 0, -1, 1); c2.closePath(); c2.fill(); c2.stroke();
        c2.beginPath(); c2.moveTo(9, -9); c2.quadraticCurveTo(16, -5, 15, 2); c2.quadraticCurveTo(11, 1, 9, 2); c2.closePath(); c2.fill(); c2.stroke();
        c2.beginPath(); c2.moveTo(-1, -19); c2.lineTo(7, -21); c2.lineTo(-1, -17); c2.stroke();
        c2.beginPath(); c2.moveTo(-21, 16); c2.quadraticCurveTo(-10, 13, 0, 16); c2.quadraticCurveTo(10, 19, 22, 15); c2.stroke();
      } else if (st.kind === "volcano") {
        c2.fillStyle = pal.high || pal.land2;
        c2.beginPath(); c2.moveTo(-22, 14); c2.quadraticCurveTo(-10, 2, -6, -11); c2.lineTo(6, -11); c2.quadraticCurveTo(10, 2, 22, 14); c2.closePath();
        c2.fill(); c2.stroke();
        fineLine(-2, -10, -9, 13); fineLine(3, -10, 11, 13);
        c2.beginPath(); c2.ellipse(0, -11, 6, 2.2, 0, 0, Math.PI * 2); c2.fillStyle = "#c94a38"; c2.fill(); c2.stroke();
        c2.beginPath(); c2.moveTo(-2, -14); c2.quadraticCurveTo(-7, -20, -1, -24); c2.quadraticCurveTo(5, -27, 10, -24); c2.stroke();
        c2.beginPath(); c2.moveTo(2, -14); c2.quadraticCurveTo(6, -18, 3, -21); c2.stroke();
      } else if (st.kind === "ruin") {
        c2.fillStyle = pal.land2 || "#d8c28d";
        c2.beginPath(); c2.rect(-14, -6, 5, 20); c2.rect(9, -2, 5, 16); c2.rect(-3, -10, 5, 24); c2.fill(); c2.stroke();
        shadeRect(-11, -5, 2, 18); shadeRect(0, -9, 2, 22);
        c2.beginPath(); c2.rect(-16, -11, 19, 4.5); c2.fill(); c2.stroke();
        drawGround(20);
      } else {
        c2.fillStyle = pal.coast || pal.land;
        c2.beginPath(); c2.ellipse(0, 6, 22, 8.5, 0, 0, Math.PI * 2); c2.fill(); c2.stroke();
        c2.fillStyle = pal.land || "#c7d3a2";
        c2.beginPath(); c2.moveTo(-12, 4); c2.quadraticCurveTo(-3, -6, 8, 2); c2.quadraticCurveTo(13, 5, 15, 7); c2.closePath(); c2.fill(); c2.stroke();
        fineLine(-6, 1, 5, 2);
        c2.beginPath(); c2.moveTo(-18, 12); c2.quadraticCurveTo(0, 16, 18, 12); c2.moveTo(-12, 15); c2.quadraticCurveTo(0, 18, 12, 15); c2.stroke();
      }
      if (st.label) {
        c2.font = "600 12px sans-serif";
        c2.textAlign = "center";
        c2.strokeStyle = pal.land || "#fff";
        c2.lineWidth = 3.5;
        c2.strokeText(st.label, 0, 30);
        c2.fillStyle = ink;
        c2.fillText(st.label, 0, 30);
      }
      c2.restore();
    }

    function drawCompass(c2, pal) {
      var cx = MAP_W - 76, cy = MAP_H - 86;
      c2.save();
      c2.translate(cx, cy);
      c2.strokeStyle = pal.frame;
      c2.fillStyle = pal.ink;
      c2.globalAlpha = 0.78;
      c2.lineWidth = 1.4;
      c2.beginPath(); c2.arc(0, 0, 26, 0, Math.PI * 2); c2.stroke();
      c2.beginPath(); c2.arc(0, 0, 20, 0, Math.PI * 2); c2.stroke();
      for (var i = 0; i < 4; i++) {
        c2.save();
        c2.rotate((i * Math.PI) / 2);
        c2.beginPath(); c2.moveTo(0, -28); c2.lineTo(5, -6); c2.lineTo(0, 0); c2.closePath();
        c2.fill();
        c2.beginPath(); c2.moveTo(0, -28); c2.lineTo(-5, -6); c2.lineTo(0, 0); c2.closePath();
        c2.stroke();
        c2.restore();
      }
      c2.font = "bold 11px serif";
      c2.textAlign = "center";
      c2.fillText("N", 0, -33);
      c2.restore();
    }

    /* 鼠标落点预览（只画在屏幕渲染上；导出 PNG 不画） */
    function drawGhostPreview(c2, pal, mapSkin) {
      var hp = S.hoverPt;
      if (!hp) return;
      c2.save();
      if (S.tool === "pin") {
        var gh = PIN_TYPES.town || { ch: "⌂" };
        c2.globalAlpha = 0.42;
        c2.fillStyle = "#c93d37";
        c2.beginPath(); c2.arc(hp.x, hp.y, 12, 0, Math.PI * 2); c2.fill();
        c2.globalAlpha = 0.8;
        c2.strokeStyle = "#ffffff"; c2.lineWidth = 2; c2.stroke();
        c2.fillStyle = "#ffffff"; c2.font = "bold 12px sans-serif";
        c2.textAlign = "center"; c2.textBaseline = "middle";
        c2.fillText(gh.ch, hp.x, hp.y + 0.5);
      } else if (S.tool === "stamp") {
        c2.globalAlpha = 0.55;
        if (S.stampPng) {
          drawStampShape(c2, { x: hp.x, y: hp.y, kind: "png", imgSrc: S.stampPng.src, invertDark: S.stampInvertDark, scale: 1, label: "" }, pal, false, mapSkin);
        } else {
          drawStampShape(c2, { x: hp.x, y: hp.y, kind: S.stampKind, scale: 1, label: "" }, pal, false, mapSkin);
        }
      } else if (S.tool === "region" && S.regionToolMode === "brush") {
        var rcol = "#7557b8";
        if (S.sel && S.sel.kind === "region") {
          (S.curMap().regions || []).forEach(function (rg) { if (rg.id === S.sel.id && rg.color) rcol = rg.color; });
        }
        c2.globalAlpha = 0.88;
        c2.strokeStyle = S.regionBrushMode === "erase" ? pal.ink : rcol;
        c2.fillStyle = c2.strokeStyle;
        c2.lineWidth = 1.8;
        if (S.regionBrushMode === "erase") c2.setLineDash([5, 4]); else c2.setLineDash([]);
        c2.beginPath(); c2.arc(hp.x, hp.y, S.regionBrushSize, 0, Math.PI * 2); c2.stroke();
        c2.setLineDash([]);
        c2.beginPath(); c2.arc(hp.x, hp.y, 2, 0, Math.PI * 2); c2.fill();
      } else if (S.tool === "route" || S.tool === "region") {
        var col = S.tool === "region" ? "#7557b8" : "#c07a24";
        c2.globalAlpha = 0.85;
        c2.strokeStyle = col; c2.fillStyle = col; c2.lineWidth = 1.8;
        c2.setLineDash([5, 5]);
        if (S.draftPts.length) {
          var last = S.draftPts[S.draftPts.length - 1];
          c2.beginPath();
          c2.moveTo(last[0], last[1]); c2.lineTo(hp.x, hp.y);
          if (S.tool === "region") { c2.moveTo(hp.x, hp.y); c2.lineTo(S.draftPts[0][0], S.draftPts[0][1]); }
          c2.stroke();
        } else {
          c2.beginPath(); c2.arc(hp.x, hp.y, 4, 0, Math.PI * 2); c2.fill();
        }
        c2.setLineDash([]);
      } else if (S.tool === "brush") {
        c2.globalAlpha = 0.9;
        var bCol = "#d97757";
        if (S.brushMode === "sea") bCol = pal.ink;
        else if (S.brushMode === "shoal") bCol = "#5ea4c4";
        else if (S.brushMode === "highland") bCol = "#b87a4b";
        else if (S.brushMode === "peak") bCol = "#d8cfc2";
        c2.strokeStyle = bCol;
        c2.fillStyle = c2.strokeStyle;
        c2.lineWidth = 1.6;
        if (S.brushMode === "sea" || S.brushMode === "shoal") c2.setLineDash([5, 4]); else c2.setLineDash([]);
        c2.beginPath(); c2.arc(hp.x, hp.y, S.brushSize, 0, Math.PI * 2); c2.stroke();
        c2.setLineDash([]);
        c2.beginPath(); c2.arc(hp.x, hp.y, 2, 0, Math.PI * 2); c2.fill();
      }
      c2.restore();
    }

    function regionCacheKey(reg) {
      var pts = reg.points || [];
      var bs = reg.brushStrokes || [];
      return [
        reg.id, reg.color || "#7557b8", reg.fillStyle || "solid",
        pts.length, pts.length ? (pts[0][0] + "," + pts[0][1] + ":" + pts[pts.length - 1][0]) : "",
        brushKey(bs)
      ].join("|");
    }

    function getRegionLayer(reg) {
      var key = regionCacheKey(reg);
      var cached = S.regionMaskCache[reg.id];
      if (cached && cached.key === key) return cached;

      var sc = 0.5;
      var mw = Math.round(MAP_W * sc), mh = Math.round(MAP_H * sc);
      var mask = document.createElement("canvas");
      mask.width = mw; mask.height = mh;
      var mctx = mask.getContext("2d");
      mctx.save();
      mctx.scale(sc, sc);
      mctx.fillStyle = "#ffffff";
      mctx.strokeStyle = "#ffffff";

      var pts = reg.points || [];
      var minX = MAP_W, minY = MAP_H, maxX = 0, maxY = 0, hasBox = false;
      if (pts.length >= 3) {
        mctx.beginPath();
        pts.forEach(function (pt, idx) {
          if (idx === 0) mctx.moveTo(pt[0], pt[1]); else mctx.lineTo(pt[0], pt[1]);
          if (pt[0] < minX) minX = pt[0]; if (pt[0] > maxX) maxX = pt[0];
          if (pt[1] < minY) minY = pt[1]; if (pt[1] > maxY) maxY = pt[1];
          hasBox = true;
        });
        mctx.closePath();
        mctx.fill();
      }

      var bs = reg.brushStrokes || [];
      for (var i = 0; i < bs.length; i++) {
        var st = bs[i];
        var spts = st.points || [];
        if (!spts.length) continue;
        var rad = Math.max(4, Number(st.radius) || 36);
        mctx.globalCompositeOperation = st.mode === "erase" ? "destination-out" : "source-over";
        if (spts.length === 1) {
          mctx.beginPath();
          mctx.arc(spts[0][0], spts[0][1], rad, 0, Math.PI * 2);
          mctx.fill();
        } else {
          mctx.lineWidth = rad * 2;
          mctx.lineCap = "round";
          mctx.lineJoin = "round";
          mctx.beginPath();
          spts.forEach(function (p, pi) { if (pi === 0) mctx.moveTo(p[0], p[1]); else mctx.lineTo(p[0], p[1]); });
          mctx.stroke();
        }
        if (st.mode !== "erase") {
          spts.forEach(function (p) {
            if (p[0] < minX) minX = p[0]; if (p[0] > maxX) maxX = p[0];
            if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1];
            hasBox = true;
          });
        }
      }
      mctx.restore();

      var col = reg.color || "#7557b8";
      var fillStyle = reg.fillStyle || "solid";
      var fillCanvas = document.createElement("canvas");
      fillCanvas.width = mw; fillCanvas.height = mh;
      var fctx = fillCanvas.getContext("2d");
      if (fillStyle !== "outline") {
        if (fillStyle === "hatch") {
          fctx.strokeStyle = col;
          fctx.lineWidth = 1.6;
          fctx.beginPath();
          for (var d = -mh; d < mw + mh; d += 7) {
            fctx.moveTo(d, 0); fctx.lineTo(d - mh, mh);
          }
          fctx.stroke();
        } else {
          fctx.fillStyle = col;
          fctx.fillRect(0, 0, mw, mh);
        }
        fctx.globalCompositeOperation = "destination-in";
        fctx.drawImage(mask, 0, 0);
      }

      var borderCanvas = document.createElement("canvas");
      borderCanvas.width = mw; borderCanvas.height = mh;
      var bctx = borderCanvas.getContext("2d");
      var offs = [[-1.5, 0], [1.5, 0], [0, -1.5], [0, 1.5], [-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.1, 1.1]];
      for (var oi = 0; oi < offs.length; oi++) bctx.drawImage(mask, offs[oi][0], offs[oi][1]);
      bctx.globalCompositeOperation = "destination-out";
      bctx.drawImage(mask, 0, 0);
      bctx.globalCompositeOperation = "source-in";
      bctx.fillStyle = col;
      bctx.fillRect(0, 0, mw, mh);

      var cx = hasBox ? (minX + maxX) * 0.5 : MAP_W * 0.5;
      var cy = hasBox ? (minY + maxY) * 0.5 : MAP_H * 0.5;
      var out = { key: key, mask: mask, fillCanvas: fillCanvas, borderCanvas: borderCanvas, cx: cx, cy: cy };
      S.regionMaskCache[reg.id] = out;
      return out;
    }

    function renderMapTo(targetCtx, w, h, m, withViewport, interactive) {
      var pal = skinPalette(m);
      targetCtx.save();
      targetCtx.clearRect(0, 0, w, h);
      targetCtx.fillStyle = pal.seaDeep || "#12151a";
      targetCtx.fillRect(0, 0, w, h);
      if (withViewport) {
        targetCtx.translate(S.panX, S.panY);
        targetCtx.scale(S.zoom, S.zoom);
      }

      /* 1. 底图 */
      if (m.bgImage) {
        if (S.bgCache.imgUrl !== m.bgImage) {
          S.bgCache.imgUrl = m.bgImage;
          S.bgCache.imgObj = new Image();
          S.bgCache.imgObj.onload = function () { S.render(); };
          S.bgCache.imgObj.src = m.bgImage;
        }
        targetCtx.fillStyle = pal.sea;
        targetCtx.fillRect(0, 0, MAP_W, MAP_H);
        if (S.bgCache.imgObj && S.bgCache.imgObj.complete && S.bgCache.imgObj.naturalWidth) {
          var iw = S.bgCache.imgObj.naturalWidth, ih = S.bgCache.imgObj.naturalHeight;
          var s = Math.min(MAP_W / iw, MAP_H / ih);
          var dw = iw * s, dh = ih * s;
          targetCtx.drawImage(S.bgCache.imgObj, (MAP_W - dw) / 2, (MAP_H - dh) / 2, dw, dh);
        }
      } else {
        targetCtx.drawImage(buildProceduralBase(m, pal), 0, 0);
      }

      /* 2. 经纬网格 */
      if (m.layers.grid) {
        targetCtx.save();
        targetCtx.strokeStyle = pal.grid;
        targetCtx.lineWidth = 1;
        for (var gx = 140; gx < MAP_W; gx += 140) {
          targetCtx.beginPath(); targetCtx.moveTo(gx, 0); targetCtx.lineTo(gx, MAP_H); targetCtx.stroke();
        }
        for (var gy = 150; gy < MAP_H; gy += 150) {
          targetCtx.beginPath(); targetCtx.moveTo(0, gy); targetCtx.lineTo(MAP_W, gy); targetCtx.stroke();
        }
        targetCtx.restore();
      }

      /* 3. 势力版图（支持多边形 + 势力笔刷合成国界线） */
      var rc = (typeof window.rough !== "undefined" && window.rough.canvas) ? window.rough.canvas(targetCtx.canvas) : null;
      if (m.layers.regions) {
        (m.regions || []).forEach(function (reg) {
          var pts = reg.points || [];
          var bs = reg.brushStrokes || [];
          if (pts.length < 3 && !bs.length) return;
          var isSel = S.sel && S.sel.kind === "region" && S.sel.id === reg.id;
          var useMask = bs.length > 0 || (reg.fillStyle && reg.fillStyle !== "solid");
          targetCtx.save();
          if (useMask) {
            var gl = getRegionLayer(reg);
            if (reg.fillStyle !== "outline") {
              targetCtx.globalAlpha = typeof reg.alpha === "number" ? reg.alpha : 0.24;
              targetCtx.drawImage(gl.fillCanvas, 0, 0, MAP_W, MAP_H);
            }
            targetCtx.globalAlpha = isSel ? 0.96 : 0.78;
            targetCtx.drawImage(gl.borderCanvas, 0, 0, MAP_W, MAP_H);
            if (reg.name) {
              targetCtx.globalAlpha = 0.92;
              targetCtx.font = "bold 14px sans-serif";
              targetCtx.textAlign = "center";
              targetCtx.strokeStyle = pal.land;
              targetCtx.lineWidth = 4;
              targetCtx.strokeText(reg.name, gl.cx, gl.cy);
              targetCtx.fillStyle = pal.ink;
              targetCtx.fillText(reg.name, gl.cx, gl.cy);
              if (reg.polity) {
                targetCtx.globalAlpha = 0.78;
                targetCtx.font = "600 10.5px sans-serif";
                targetCtx.lineWidth = 3;
                targetCtx.strokeText(reg.polity, gl.cx, gl.cy + 15);
                targetCtx.fillText(reg.polity, gl.cx, gl.cy + 15);
              }
            }
          } else {
            targetCtx.globalAlpha = typeof reg.alpha === "number" ? reg.alpha : 0.24;
            targetCtx.fillStyle = reg.color || "#7557b8";
            targetCtx.beginPath();
            pts.forEach(function (pt, idx) { if (idx === 0) targetCtx.moveTo(pt[0], pt[1]); else targetCtx.lineTo(pt[0], pt[1]); });
            targetCtx.closePath();
            targetCtx.fill();
            targetCtx.globalAlpha = isSel ? 0.95 : 0.72;
            targetCtx.strokeStyle = reg.color || "#7557b8";
            targetCtx.lineWidth = isSel ? 3 : 1.8;
            targetCtx.setLineDash([7, 5]);
            targetCtx.stroke();
            targetCtx.setLineDash([]);
            if (reg.name) {
              var cx = 0, cy = 0;
              pts.forEach(function (pt) { cx += pt[0]; cy += pt[1]; });
              cx /= pts.length; cy /= pts.length;
              targetCtx.globalAlpha = 0.92;
              targetCtx.font = "bold 14px sans-serif";
              targetCtx.textAlign = "center";
              targetCtx.strokeStyle = pal.land;
              targetCtx.lineWidth = 4;
              targetCtx.strokeText(reg.name, cx, cy);
              targetCtx.fillStyle = pal.ink;
              targetCtx.fillText(reg.name, cx, cy);
              if (reg.polity) {
                targetCtx.globalAlpha = 0.78;
                targetCtx.font = "600 10.5px sans-serif";
                targetCtx.lineWidth = 3;
                targetCtx.strokeText(reg.polity, cx, cy + 15);
                targetCtx.fillText(reg.polity, cx, cy + 15);
              }
            }
          }
          targetCtx.restore();
        });
      }

      /* 4. 图章 */
      if (m.layers.stamps) {
        (m.stamps || []).forEach(function (st) {
          drawStampShape(targetCtx, st, pal, S.sel && S.sel.kind === "stamp" && S.sel.id === st.id, m.skin);
        });
      }

      /* 5. 剧情 / 行军路线 */
      if (m.layers.routes) {
        (m.routes || []).forEach(function (rt) {
          var pts = rt.points || [];
          if (pts.length < 2) return;
          var isSel = S.sel && S.sel.kind === "route" && S.sel.id === rt.id;
          targetCtx.save();
          targetCtx.strokeStyle = rt.color || "#c07a24";
          targetCtx.lineWidth = isSel ? 3.5 : 2.4;
          targetCtx.lineCap = "round";
          if (rt.dashed !== false) targetCtx.setLineDash([8, 6]);
          targetCtx.beginPath();
          targetCtx.moveTo(pts[0][0], pts[0][1]);
          for (var i = 1; i < pts.length; i++) {
            var p0 = pts[i - 1], p1 = pts[i];
            var bend = (p0[1] + p1[1]) * 0.5;
            targetCtx.bezierCurveTo(p0[0], bend, p1[0], bend, p1[0], p1[1]);
          }
          targetCtx.stroke();
          targetCtx.setLineDash([]);
          /* 终点箭头 */
          var a = pts[pts.length - 2], b = pts[pts.length - 1];
          var ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
          targetCtx.fillStyle = rt.color || "#c07a24";
          targetCtx.beginPath();
          targetCtx.moveTo(b[0], b[1]);
          targetCtx.lineTo(b[0] - 11 * Math.cos(ang - 0.4), b[1] - 11 * Math.sin(ang - 0.4));
          targetCtx.lineTo(b[0] - 11 * Math.cos(ang + 0.4), b[1] - 11 * Math.sin(ang + 0.4));
          targetCtx.closePath();
          targetCtx.fill();
          if (rt.name) {
            var mid = pts[Math.floor(pts.length / 2)];
            targetCtx.font = "600 12px sans-serif";
            targetCtx.textAlign = "center";
            targetCtx.strokeStyle = pal.land;
            targetCtx.lineWidth = 4;
            targetCtx.strokeText(rt.name, mid[0], mid[1] - 8);
            targetCtx.fillStyle = pal.ink;
            targetCtx.fillText(rt.name, mid[0], mid[1] - 8);
          }
          targetCtx.restore();
        });
      }

      /* 6. 地标图钉（图标 / 圆半径 / 字号按 pin.size 缩放） */
      if (m.layers.pins) {
        (m.pins || []).forEach(function (pin) {
          var isSel = S.sel && S.sel.kind === "pin" && S.sel.id === pin.id;
          var ptMeta = PIN_TYPES[pin.type] || PIN_TYPES.town;
          var col = pin.color || "#c93d37";
          var psz = Math.max(0.4, Number(pin.size) || 1);
          targetCtx.save();
          if (isSel) {
            targetCtx.strokeStyle = col;
            targetCtx.lineWidth = 3;
            targetCtx.beginPath(); targetCtx.arc(pin.x, pin.y, 17 * psz, 0, Math.PI * 2); targetCtx.stroke();
          }
          targetCtx.fillStyle = col;
          targetCtx.beginPath(); targetCtx.arc(pin.x, pin.y, 12 * psz, 0, Math.PI * 2); targetCtx.fill();
          targetCtx.strokeStyle = "#ffffff"; targetCtx.lineWidth = 2; targetCtx.stroke();
          targetCtx.fillStyle = "#ffffff";
          targetCtx.font = "bold " + Math.max(7, Math.round(12 * psz)) + "px sans-serif";
          targetCtx.textAlign = "center"; targetCtx.textBaseline = "middle";
          targetCtx.fillText(ptMeta.ch, pin.x, pin.y + 0.5);
          if (pin.name) {
            targetCtx.font = "600 " + Math.max(9, Math.round(12.5 * psz)) + "px sans-serif";
            targetCtx.textBaseline = "top";
            targetCtx.strokeStyle = pal.land;
            targetCtx.lineWidth = 4.5;
            targetCtx.strokeText(pin.name, pin.x, pin.y + 15 * psz);
            targetCtx.fillStyle = pal.ink;
            targetCtx.fillText(pin.name, pin.x, pin.y + 15 * psz);
          }
          targetCtx.restore();
        });
      }

      /* 7. 正在绘制中的预览线 */
      if (S.draftPts.length) {
        targetCtx.save();
        targetCtx.strokeStyle = S.tool === "region" ? "#7557b8" : "#c07a24";
        targetCtx.lineWidth = 2;
        targetCtx.setLineDash([5, 5]);
        targetCtx.beginPath();
        S.draftPts.forEach(function (pt, idx) { if (idx === 0) targetCtx.moveTo(pt[0], pt[1]); else targetCtx.lineTo(pt[0], pt[1]); });
        if (S.tool === "region" && S.draftPts.length > 2) targetCtx.closePath();
        targetCtx.stroke();
        S.draftPts.forEach(function (pt) {
          targetCtx.fillStyle = "#fff"; targetCtx.beginPath(); targetCtx.arc(pt[0], pt[1], 4, 0, Math.PI * 2); targetCtx.fill();
        });
        targetCtx.restore();
      }

      /* 7b. 选中路线 / 势力的顶点控制点（屏幕渲染时可拖） */
      if (interactive && S.sel && (S.sel.kind === "route" || S.sel.kind === "region")) {
        var vList = (S.sel.kind === "route" ? m.routes : m.regions) || [];
        var vItem = null;
        for (var vi = 0; vi < vList.length; vi++) if (vList[vi].id === S.sel.id) vItem = vList[vi];
        if (vItem) {
          (vItem.points || []).forEach(function (pt) {
            targetCtx.save();
            targetCtx.beginPath(); targetCtx.arc(pt[0], pt[1], 6, 0, Math.PI * 2);
            targetCtx.fillStyle = "#ffffff"; targetCtx.fill();
            targetCtx.lineWidth = 2; targetCtx.strokeStyle = "#d97757"; targetCtx.stroke();
            targetCtx.restore();
          });
        }
      }

      /* 7c. 搜索定位后的脉冲高亮圈 */
      if (interactive && S.pulse) {
        var nowT = Date.now();
        if (nowT >= S.pulse.until) {
          S.pulse = null;
        } else {
          var pp = null;
          (m.pins || []).forEach(function (p) { if (p.id === S.pulse.id) pp = p; });
          if (pp) {
            var pt01 = 1 - (S.pulse.until - nowT) / 1200;
            pt01 = Math.max(0, Math.min(1, pt01));
            targetCtx.save();
            targetCtx.globalAlpha = Math.max(0, 0.85 * (1 - pt01));
            targetCtx.strokeStyle = "#d97757";
            targetCtx.lineWidth = 3;
            targetCtx.beginPath(); targetCtx.arc(pp.x, pp.y, 18 + 30 * pt01, 0, Math.PI * 2); targetCtx.stroke();
            targetCtx.restore();
          } else {
            S.pulse = null;
          }
        }
      }

      /* 7d. 鼠标落点预览（Ghost Preview） */
      if (interactive && S.hoverPt && !S.dragState) drawGhostPreview(targetCtx, pal, m.skin);

      /* 8. 古地图双线外框 + 罗盘 */
      if (rc) {
        rc.rectangle(8, 8, MAP_W - 16, MAP_H - 16, { stroke: pal.frame, strokeWidth: 1.5, roughness: 0.9, seed: 7 });
      } else {
        targetCtx.strokeStyle = pal.frame; targetCtx.lineWidth = 2;
        targetCtx.strokeRect(8, 8, MAP_W - 16, MAP_H - 16);
      }
      if (m.layers.compass) drawCompass(targetCtx, pal);
      targetCtx.restore();
    }

    S.hexToRgb = hexToRgb;
    S.mixRgb = mixRgb;
    S.skinPalette = skinPalette;
    S.hash2 = hash2;
    S.smoothNoise = smoothNoise;
    S.fbm = fbm;
    S.brushKey = brushKey;
    S.buildProceduralBase = buildProceduralBase;
    S.saveCustomStamps = saveCustomStamps;
    S.getStampImg = getStampImg;
    S.allPngStamps = allPngStamps;
    S.drawStampShape = drawStampShape;
    S.drawCompass = drawCompass;
    S.drawGhostPreview = drawGhostPreview;
    S.regionCacheKey = regionCacheKey;
    S.getRegionLayer = getRegionLayer;
    S.renderMapTo = renderMapTo;
  }

/* ===== src/lore/07c-map-tools.js ===== */
﻿  /* ================================================================
     设定第五视图 · 世界地图工具与交互逻辑（命中检测 / 撤销重做 / 右键菜单 / 搜索）
     ================================================================ */
  function attachWorldMapTools(S) {
    var MAP_W = WM_MAP_W, MAP_H = WM_MAP_H;
    var PIN_TYPES = WM_PIN_TYPES, STAMP_TYPES = WM_STAMP_TYPES;
    function normMap(m) {
      if (!Array.isArray(m.pins)) m.pins = [];
      if (!Array.isArray(m.routes)) m.routes = [];
      if (!Array.isArray(m.regions)) m.regions = [];
      if (!Array.isArray(m.stamps)) m.stamps = [];
      if (!Array.isArray(m.brushStrokes)) m.brushStrokes = [];
      if (!m.layers || typeof m.layers !== "object") m.layers = { regions: true, routes: true, pins: true, stamps: true, grid: true, compass: true };
      if (typeof m.seaLevel !== "number" || !isFinite(m.seaLevel)) m.seaLevel = 0.46;
      if (!m.seed) m.seed = 1042;
      return m;
    }

    function snapshotOf(m) {
      return JSON.stringify({
        pins: m.pins || [], routes: m.routes || [], regions: m.regions || [],
        stamps: m.stamps || [], brushStrokes: m.brushStrokes || [],
        seed: m.seed, seaLevel: m.seaLevel
      });
    }

    function ensureMaps() {
      if (!Array.isArray(data.worldMaps) || !data.worldMaps.length) {
        data.worldMaps = [{
          id: uid("m"),
          name: "全大陆总图",
          skin: "parchment",
          seed: 1042,
          seaLevel: 0.46,
          bgImage: "",
          unit: "里",
          unitScale: 100,
          layers: { regions: true, routes: true, pins: true, stamps: true, grid: true, compass: true },
          pins: [],
          routes: [],
          regions: [],
          stamps: [],
          brushStrokes: []
        }];
      }
      if (!data.activeMapId || !data.worldMaps.some(function (m) { return m.id === data.activeMapId; })) {
        data.activeMapId = data.worldMaps[0].id;
      }
      return data.worldMaps;
    }

    function curMap() {
      var list = ensureMaps();
      var m = list[0];
      for (var i = 0; i < list.length; i++) if (list[i].id === data.activeMapId) m = list[i];
      normMap(m);
      if (S.histMapId !== m.id) {
        /* 切换地图：历史栈重置（当前状态作为第 0 步） */
        S.histMapId = m.id;
        S.mapHist = [snapshotOf(m)];
        S.histIdx = 0;
      }
      return m;
    }


    function screenToMap(e) {
      var r = S.canvas.getBoundingClientRect();
      var uf = S.uiZoomFactor();
      return { x: ((e.clientX - r.left) / uf - S.panX) / S.zoom, y: ((e.clientY - r.top) / uf - S.panY) / S.zoom };
    }

    function pointInPoly(x, y, pts) {
      var inside = false;
      for (var i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        var xi = pts[i][0], yi = pts[i][1], xj = pts[j][0], yj = pts[j][1];
        if (((yi > y) !== (yj > y)) && (x < ((xj - xi) * (y - yi)) / ((yj - yi) || 1e-6) + xi)) inside = !inside;
      }
      return inside;
    }

    function distToSeg(px, py, x1, y1, x2, y2) {
      var dx = x2 - x1, dy = y2 - y1;
      var l2 = dx * dx + dy * dy || 1e-6;
      var t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / l2));
      return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
    }

    function hitTest(mx, my) {
      var m = curMap();
      if (m.layers.pins) {
        for (var i = (m.pins || []).length - 1; i >= 0; i--) {
          var p = m.pins[i];
          var psz = Math.max(0.4, Number(p.size) || 1);
          var pr = Math.max(18 / Math.max(0.6, S.zoom), 12 * psz + 4);
          if (Math.hypot(mx - p.x, my - p.y) <= pr) return { kind: "pin", id: p.id, item: p };
        }
      }
      if (m.layers.stamps) {
        for (var j = (m.stamps || []).length - 1; j >= 0; j--) {
          var s = m.stamps[j];
          var sc = Number(s.scale) || 1;
          if (s.kind === "png" && s.imgSrc && S.stampImgCache[s.imgSrc] && S.stampImgCache[s.imgSrc].ok) {
            var en = S.stampImgCache[s.imgSrc];
            var base = 64 / (Math.max(en.w, en.h) || 64);
            var hw = Math.max(20, en.w * base * sc * 0.5);
            var hh = Math.max(20, en.h * base * sc * 0.5);
            if (Math.abs(mx - s.x) <= hw && Math.abs(my - s.y) <= hh) return { kind: "stamp", id: s.id, item: s };
          } else {
            var sr = Math.max(22, 22 * sc);
            if (Math.hypot(mx - s.x, my - s.y) <= sr) return { kind: "stamp", id: s.id, item: s };
          }
        }
      }
      if (m.layers.routes) {
        /* 路线是贝塞尔曲线：分段采样后测点到曲线段的距离 */
        var rTol = Math.max(9, 12 / Math.max(0.45, S.zoom));
        for (var k = (m.routes || []).length - 1; k >= 0; k--) {
          var rt = m.routes[k], pts = rt.points || [];
          for (var t = 1; t < pts.length; t++) {
            var x0 = pts[t - 1][0], y0 = pts[t - 1][1], x1 = pts[t][0], y1 = pts[t][1];
            var bend = (y0 + y1) * 0.5;
            var prevX = x0, prevY = y0;
            for (var stp = 1; stp <= 16; stp++) {
              var tt = stp / 16, it = 1 - tt;
              var bx = it * it * it * x0 + 3 * it * it * tt * x0 + 3 * it * tt * tt * x1 + tt * tt * tt * x1;
              var by = it * it * it * y0 + 3 * it * it * tt * bend + 3 * it * tt * tt * bend + tt * tt * tt * y1;
              if (distToSeg(mx, my, prevX, prevY, bx, by) <= rTol) return { kind: "route", id: rt.id, item: rt };
              prevX = bx; prevY = by;
            }
          }
        }
      }
      if (m.layers.regions) {
        for (var q = (m.regions || []).length - 1; q >= 0; q--) {
          var rg = m.regions[q];
          var rbs = rg.brushStrokes || [];
          if (rbs.length) {
            var gl = S.getRegionLayer(rg);
            var rx = Math.max(0, Math.min(gl.mask.width - 1, Math.round(mx * 0.5)));
            var ry = Math.max(0, Math.min(gl.mask.height - 1, Math.round(my * 0.5)));
            var px = gl.mask.getContext("2d").getImageData(rx, ry, 1, 1).data;
            if (px[3] > 10) return { kind: "region", id: rg.id, item: rg };
          } else if ((rg.points || []).length >= 3 && pointInPoly(mx, my, rg.points)) {
            return { kind: "region", id: rg.id, item: rg };
          }
        }
      }
      return null;
    }

    function finishDraft() {
      var m = curMap();
      var made = false;
      if (S.tool === "route" && S.draftPts.length >= 2) {
        var rt = { id: uid("mr"), name: "路线 " + ((m.routes || []).length + 1), color: "#c07a24", dashed: true, points: S.draftPts.slice(), notes: "" };
        m.routes.push(rt);
        S.sel = { kind: "route", id: rt.id };
        S.tool = "select";
        made = true;
      } else if (S.tool === "region" && S.draftPts.length >= 3) {
        var rg = { id: uid("mg"), name: "势力范围 " + ((m.regions || []).length + 1), color: "#7557b8", alpha: 0.24, points: S.draftPts.slice(), notes: "" };
        m.regions.push(rg);
        S.sel = { kind: "region", id: rg.id };
        S.tool = "select";
        made = true;
      }
      S.draftPts = [];
      if (made) { pushHistory(); persistSoon(); }
      S.render();
      S.renderEditor();
    }

    /* ---------- 地图历史（撤销 / 重做） ---------- */
    function pushHistory() {
      var snap = snapshotOf(curMap());
      if (S.histIdx >= 0 && S.mapHist[S.histIdx] === snap) return;
      S.mapHist = S.mapHist.slice(0, S.histIdx + 1);
      S.mapHist.push(snap);
      if (S.mapHist.length > 80) S.mapHist.shift();
      S.histIdx = S.mapHist.length - 1;
    }
    function applyHistory(idx) {
      if (idx < 0 || idx >= S.mapHist.length) return false;
      S.histIdx = idx;
      var snap;
      try { snap = JSON.parse(S.mapHist[idx]); } catch (e) { return false; }
      var m = curMap();
      m.pins = snap.pins || []; m.routes = snap.routes || []; m.regions = snap.regions || [];
      m.stamps = snap.stamps || []; m.brushStrokes = snap.brushStrokes || [];
      if (typeof snap.seed === "number") m.seed = snap.seed;
      if (typeof snap.seaLevel === "number") m.seaLevel = snap.seaLevel;
      if (m.bgImage) m.bgImage = "";        /* 改种子 / 海平面时切回程序底图 */
      S.draftPts = [];
      if (S.sel) {
        var lk = mapListKey(S.sel.kind);
        if (!(m[lk] || []).some(function (x) { return x.id === S.sel.id; })) S.sel = null;
      }
      persistSoon(); S.render(); S.renderEditor();
      return true;
    }
    function mapUndo() { return S.histIdx > 0 ? applyHistory(S.histIdx - 1) : false; }
    function mapRedo() { return S.histIdx < S.mapHist.length - 1 ? applyHistory(S.histIdx + 1) : false; }

    /* ---------- 通用小操作 ---------- */
    function mapListKey(kind) {
      return kind === "pin" ? "pins" : kind === "route" ? "routes" : kind === "region" ? "regions" : "stamps";
    }
    function deleteMapItem(kind, id) {
      var m = curMap();
      var key = mapListKey(kind);
      var lbl = kind === "pin" ? "地标" : (kind === "route" ? "路线" : (kind === "region" ? "势力" : "图章"));
      m[key] = (m[key] || []).filter(function (x) { return x.id !== id; });
      if (S.sel && S.sel.id === id) S.sel = null;
      pushHistory(); persistSoon(); S.render(); S.renderEditor();
      if (typeof showUndoBar === "function") showUndoBar("已删除" + lbl, mapUndo);
    }
    function addPinAt(x, y) {
      var m = curMap();
      var np = { id: uid("mp"), x: Math.round(x), y: Math.round(y), name: "新地标", type: "town", color: "#c93d37", size: 1, entryId: "", notes: "" };
      m.pins.push(np);
      S.sel = { kind: "pin", id: np.id };
      pushHistory(); persistSoon(); S.render(); S.renderEditor();
    }
    function addStampAt(x, y) {
      var m = curMap();
      var st = S.stampPng
        ? { id: uid("ms"), x: Math.round(x), y: Math.round(y), kind: "png", imgSrc: S.stampPng.src, invertDark: S.stampInvertDark, scale: 1, label: "" }
        : { id: uid("ms"), x: Math.round(x), y: Math.round(y), kind: S.stampKind, scale: 1, label: "" };
      m.stamps.push(st);
      S.sel = { kind: "stamp", id: st.id };
      pushHistory(); persistSoon(); S.render(); S.renderEditor();
    }
    function clearMapElements() {
      askConfirm("清空当前地图元素？", "地标、路线、势力、图章和地形笔刷都会清掉（可用 Ctrl+Z 撤销）", { danger: true, hold: true, okLabel: "清空" }).then(function (ok) {
        if (!ok) return;
        var m = curMap();
        m.pins = []; m.routes = []; m.regions = []; m.stamps = []; m.brushStrokes = [];
        S.draftPts = []; S.sel = null;
        pushHistory(); persistSoon(); S.render(); S.renderEditor();
        flashStatus("已清空当前地图元素", "ok");
      });
    }
    function focusInspectorName() {
      S.renderEditor();
      setTimeout(function () {
        var el = $("#wmEdName");
        if (el) { el.focus(); try { el.select(); } catch (e2) { /* */ } }
      }, 30);
    }

    /* ---------- 右键菜单（地标 / 图章 / 路线 / 势力 / 空白） ---------- */
    function openHitContextMenu(e, hit) {
      var item = hit.item;
      S.sel = { kind: hit.kind, id: hit.id };
      S.render(); S.renderEditor();
      var items = [];
      var sizeFmt = function (v) { return v.toFixed(2).replace(/\.?0+$/, "") + "×"; };
      if (hit.kind === "pin") {
        items.push({ type: "slider", label: "地标大小", min: 0.6, max: 2.0, step: 0.05, value: Number(item.size) || 1,
          format: sizeFmt,
          onInput: function (v) { item.size = v; S.render(); },
          onChange: function (v) { item.size = v; pushHistory(); persistSoon(); S.render(); } });
        items.push({ sep: true });
        items.push({ label: "重命名", act: function () { focusInspectorName(); } });
        items.push({ label: "编辑详情", act: function () { S.renderEditor(); } });
        items.push({ sep: true });
        items.push({ label: "删除地标", danger: true, act: function () { deleteMapItem("pin", item.id); } });
      } else if (hit.kind === "stamp") {
        items.push({ type: "slider", label: "图章大小", min: 0.6, max: 2.2, step: 0.05, value: Number(item.scale) || 1,
          format: sizeFmt,
          onInput: function (v) { item.scale = v; S.render(); },
          onChange: function (v) { item.scale = v; pushHistory(); persistSoon(); S.render(); } });
        items.push({ sep: true });
        items.push({ label: "改标注", act: function () { focusInspectorName(); } });
        items.push({ sep: true });
        items.push({ label: "删除图章", danger: true, act: function () { deleteMapItem("stamp", item.id); } });
      } else if (hit.kind === "route") {
        items.push({ label: "改名 / 编辑", act: function () { focusInspectorName(); } });
        items.push({ sep: true });
        items.push({ label: "删除路线", danger: true, act: function () { deleteMapItem("route", item.id); } });
      } else {
        items.push({ label: "改名 / 编辑", act: function () { focusInspectorName(); } });
        items.push({ sep: true });
        items.push({ label: "删除势力", danger: true, act: function () { deleteMapItem("region", item.id); } });
      }
      openMenu(items, { x: e.clientX, y: e.clientY });
    }

    function openBlankContextMenu(e, pt) {
      var m = curMap();
      openMenu([
        { label: "在此处插地标", act: function () { addPinAt(pt.x, pt.y); } },
        { label: "在此处放图章", act: function () { addStampAt(pt.x, pt.y); } },
        { sep: true },
        { label: "居中适应画布", act: function () { S.fitMap(); S.render(); } },
        { label: (m.layers.grid ? "✓ " : "　 ") + "经纬网格", act: function () { m.layers.grid = !m.layers.grid; persistSoon(); S.render(); } },
        { sep: true },
        { label: "清空当前地图元素", danger: true, act: function () { clearMapElements(); } }
      ], { x: e.clientX, y: e.clientY });
    }

    /* ---------- 笔刷 / 地形 ---------- */
    function undoBrushStroke() {
      var m = curMap();
      if (!m.brushStrokes || !m.brushStrokes.length) { flashStatus("还没有笔刷记录", "warn"); return; }
      m.brushStrokes.pop();
      pushHistory(); persistSoon(); S.render();
    }
    function clearBrushStrokes() {
      var m = curMap();
      if (!m.brushStrokes || !m.brushStrokes.length) return;
      askConfirm("清空地形笔刷？", "会移除这张地图上所有「画陆地 / 擦为海」的笔刷痕迹（可用 Ctrl+Z 撤销）", { danger: true, hold: true, okLabel: "清空" }).then(function (ok) {
        if (!ok) return;
        var mm = curMap();
        mm.brushStrokes = [];
        pushHistory(); persistSoon(); S.render();
      });
    }

    /* ---------- 地标快速定位搜索 ---------- */
    function pinMatches(q) {
      q = String(q || "").trim().toLowerCase();
      if (!q) return [];
      var toks = q.split(/\s+/);
      var pins = curMap().pins || [];
      var out = [];
      for (var i = 0; i < pins.length; i++) {
        var p = pins[i];
        var hay = ((p.name || "") + " " + (p.notes || "")).toLowerCase();
        var okAll = true;
        for (var t = 0; t < toks.length; t++) if (hay.indexOf(toks[t]) < 0) { okAll = false; break; }
        if (okAll) out.push(p);
        if (out.length >= 10) break;
      }
      return out;
    }
    function renderPinHits() {
      var inp = $("#wmPinSearch", S.pane), box = $("#wmPinHits", S.pane);
      if (!inp || !box) return;
      var hits = pinMatches(inp.value);
      if (!hits.length) { box.hidden = true; box.innerHTML = ""; return; }
      box.hidden = false;
      box.innerHTML = hits.map(function (p) {
        return '<button type="button" class="wm-hit" data-wmpin="' + esc(p.id) + '"><b>' + esc(p.name || "未命名地标") +
          "</b><span>" + esc(String(p.notes || "").slice(0, 26)) + "</span></button>";
      }).join("");
    }
    function hidePinHits() {
      var box = $("#wmPinHits", S.pane);
      if (box) { box.hidden = true; box.innerHTML = ""; }
    }
    function focusMapPin(pin) {
      if (!pin || !S.canvas) return;
      var cw = S.canvas.clientWidth || 900, ch = S.canvas.clientHeight || 600;
      S.panX = Math.round(cw / 2 - pin.x * S.zoom);
      S.panY = Math.round(ch / 2 - pin.y * S.zoom);
      S.sel = { kind: "pin", id: pin.id };
      S.pulse = { id: pin.id, until: Date.now() + 1200 };
      hidePinHits();
      var inp = $("#wmPinSearch", S.pane);
      if (inp) { inp.value = pin.name || ""; inp.blur(); }
      S.render(); S.renderEditor();
    }

    /* 鼠标交互 */
    function scheduleRender() {
      if (S.hoverRaf) return;
      S.hoverRaf = requestAnimationFrame(function () { S.hoverRaf = 0; if (!S.pane.hidden) S.render(); });
    }

    S.normMap = normMap;
    S.snapshotOf = snapshotOf;
    S.ensureMaps = ensureMaps;
    S.curMap = curMap;
    S.screenToMap = screenToMap;
    S.pointInPoly = pointInPoly;
    S.distToSeg = distToSeg;
    S.hitTest = hitTest;
    S.finishDraft = finishDraft;
    S.pushHistory = pushHistory;
    S.applyHistory = applyHistory;
    S.mapUndo = mapUndo;
    S.mapRedo = mapRedo;
    S.mapListKey = mapListKey;
    S.deleteMapItem = deleteMapItem;
    S.addPinAt = addPinAt;
    S.addStampAt = addStampAt;
    S.clearMapElements = clearMapElements;
    S.focusInspectorName = focusInspectorName;
    S.openHitContextMenu = openHitContextMenu;
    S.openBlankContextMenu = openBlankContextMenu;
    S.undoBrushStroke = undoBrushStroke;
    S.clearBrushStrokes = clearBrushStrokes;
    S.pinMatches = pinMatches;
    S.renderPinHits = renderPinHits;
    S.hidePinHits = hidePinHits;
    S.focusMapPin = focusMapPin;
    S.scheduleRender = scheduleRender;
  }

/* ===== src/lore/07d-map-ui.js ===== */
﻿  /* ================================================================
     设定第五视图 · 世界地图 UI 与事件绑定（HUD / 画布指针交互 / 右侧属性面板）
     ================================================================ */
  function initWorldMap() {
        pane.hidden = true;
    pane.innerHTML =
      '<div class="wm-hud-top">' +
        '<div class="wm-hud-top-row">' +
          '<div class="wm-hud-tl">' +
            '<button type="button" class="wm-btn wm-sel-map" id="wmMapSwitch" title="切换 / 管理地图"><span id="wmMapName">全大陆总图</span> ▾</button>' +
            '<button type="button" class="wm-btn wm-btn-accent" id="wmMapNew" title="新建一张地图">＋ 新地图</button>' +
            '<button type="button" class="wm-btn wm-btn-warn" id="wmGenLand" title="用随机种子生成手绘大陆">生成大陆</button>' +
            '<button type="button" class="wm-btn wm-btn-ok" id="wmImportBg" title="导入本地地图图片作为底图">导入底图</button>' +
            '<input type="file" id="wmBgFile" accept="image/*" hidden>' +
            '<input type="file" id="wmStampFile" accept="image/png,image/webp,image/svg+xml,image/*" multiple hidden>' +
          '</div>' +
          '<div class="wm-hud-tc" role="toolbar" aria-label="地图工具">' +
            '<button type="button" class="wm-tool on" data-wtool="select" title="选择与拖拽（也可拖动画布）">↖ 选择</button>' +
            '<button type="button" class="wm-tool" data-wtool="pin" title="点击地图放置地标">📍 地标</button>' +
            '<button type="button" class="wm-tool" data-wtool="route" title="依次点击绘制路线，双击结束">〰 路线</button>' +
            '<button type="button" class="wm-tool" data-wtool="region" title="依次点击围合势力版图，双击闭合">⬡ 势力</button>' +
            '<button type="button" class="wm-tool" data-wtool="stamp" title="点击放置山脉/森林/海浪图章">⛰ 图章</button>' +
            '<button type="button" class="wm-tool" data-wtool="brush" title="地形笔刷：画陆地 / 擦为海，海岸线随笔画实时重绘">🖌 地形</button>' +
          '</div>' +
          '<div class="wm-hud-tr">' +
            '<input class="wm-search" id="wmPinSearch" placeholder="搜索地标…" aria-label="搜索地标" spellcheck="false" autocomplete="off">' +
            '<div class="wm-search-hits" id="wmPinHits" hidden></div>' +
          '</div>' +
        '</div>' +
        '<div class="wm-subpill" id="wmSubPill" hidden></div>' +
      '</div>' +
      '<div class="wm-hud-bl">' +
        '<button type="button" class="wm-btn" id="wmSkinBtn" title="切换地图风格">风格：<span id="wmSkinName">羊皮纸</span> ▾</button>' +
        '<button type="button" class="wm-btn" id="wmLayerBtn" title="显示或隐藏图层">图层 ▾</button>' +
        '<div class="wm-zoom-grp">' +
          '<button type="button" class="wm-btn" id="wmZoomOut" title="缩小">－</button>' +
          '<span class="wm-pct" id="wmZoomVal">100%</span>' +
          '<button type="button" class="wm-btn" id="wmZoomIn" title="放大">＋</button>' +
        '</div>' +
        '<button type="button" class="wm-btn" id="wmCenterBtn" title="居中适应画布">居中</button>' +
        '<button type="button" class="wm-btn wm-btn-ok" id="wmExportPng" title="导出 2× 高清地图 PNG">导出 PNG</button>' +
      '</div>' +
      '<div class="wm-hud-br">' +
        '<div class="wm-scale" id="wmScaleBar"><i class="wm-scale-line"></i><span id="wmScaleTxt">100 里</span></div>' +
      '</div>' +
      '<div class="wm-hud-seed" role="group" aria-label="底图参数">' +
        '<label class="wm-ctl"><span>海平面</span><input type="range" id="wmSeaLvl" min="0.25" max="0.72" step="0.01" value="0.46"><b id="wmSeaLvlVal">0.46</b></label>' +
        '<label class="wm-ctl"><span>种子</span><input type="number" id="wmSeed" min="1" max="999999" step="1"></label>' +
      '</div>' +
      '<div class="wm-minimap" id="wmMiniWrap" title="拖动或点击取景框快速定位">' +
        '<canvas id="wmMiniCanvas" width="168" height="108"></canvas>' +
      '</div>' +
      '<canvas class="wm-canvas" id="wmCanvas"></canvas>';
    if ($("#loreLeftCol")) $("#loreLeftCol").prepend(pane);
    var MAP_W = WM_MAP_W, MAP_H = WM_MAP_H;
    var SKINS = WM_SKINS, PIN_TYPES = WM_PIN_TYPES, STAMP_TYPES = WM_STAMP_TYPES;
    var STAMP_GROUPS = WM_STAMP_GROUPS, STAMP_CUSTOM_KEY = WM_STAMP_CUSTOM_KEY;
    var S = {
      tool: "select",
      subCollapsed: false,
      stampKind: "mountain",
      stampGroup: "all",
      stampPng: null,
      stampInvertDark: false,
      manifestStamps: [],
      customStamps: [],
      stampImgCache: {},
      zoom: 0.72, panX: 0, panY: 0, didFit: false,
      sel: null,
      draftPts: [],
      dragState: null,
      bgCache: { key: "", canvas: null, imgUrl: "", imgObj: null },
      baseNoiseCache: { key: "", cols: 0, rows: 0, data: null },
      hoverPt: null,
      hoverRaf: 0,
      brushMode: "land",
      brushSize: 20,
      brushStroke: null,
      regionToolMode: "poly",
      regionBrushMode: "add",
      regionBrushSize: 36,
      regionBrushStroke: null,
      regionMaskCache: {},
      mapHist: [],
      histIdx: -1,
      histMapId: "",
      pulse: null,
      pulseRaf: 0,
      pane: pane,
      canvas: null,
      ctx: null
    };
    try {
      var rawCs = localStorage.getItem(STAMP_CUSTOM_KEY);
      if (rawCs) S.customStamps = JSON.parse(rawCs) || [];
    } catch (e) { S.customStamps = []; }
    S.canvas = $("#wmCanvas", pane);
    S.ctx = S.canvas ? S.canvas.getContext("2d") : null;
    attachWorldMapRender(S);
    attachWorldMapTools(S);
    S.uiZoomFactor = uiZoomFactor;
    S.buildStampSubHtml = buildStampSubHtml;

    function uiZoomFactor() {
      var z = 1;
      try { z = parseFloat(document.body.style.zoom) || 1; } catch (e) { z = 1; }
      return z > 0.1 ? z : 1;
    }
    S.openSubPill = openSubPill;
    S.closeSubPill = closeSubPill;
    S.syncHud = syncHud;
    S.fitMap = fitMap;
    S.renderWorldMinimap = renderWorldMinimap;
    S.render = render;
    S.show = show;
    S.renderEditor = renderEditor;

    function buildStampSubHtml() {
      var groups = [["all", "全部"], ["human", "人文"], ["nature", "自然"], ["custom", "自定义"]];
      var head = '<div class="wm-st-head">' +
        groups.map(function (g) {
          return '<button type="button" class="wm-subbtn' + (S.stampGroup === g[0] ? " on" : "") + '" data-stgrp="' + g[0] + '">' + g[1] + "</button>";
        }).join("") +
        '<span class="wm-st-sep"></span>' +
        '<button type="button" class="wm-subbtn' + (S.stampInvertDark ? " on" : "") + '" id="wmStampInv" title="暗夜海图底图时反色显示（适合黑线透明PNG）">暗夜反色</button>' +
        '<button type="button" class="wm-subbtn on" id="wmImportStamp" title="导入本地透明 PNG/SVG 图章（可多选）">＋ 导入 PNG</button>' +
        "</div>";
      var pngs = S.allPngStamps().filter(function (p) {
        if (S.stampGroup === "all") return true;
        if (S.stampGroup === "custom") return p.group === "custom";
        return p.group === S.stampGroup;
      });
      var vecs = S.stampGroup === "custom" ? [] : Object.keys(STAMP_TYPES).filter(function (k) {
        return S.stampGroup === "all" || STAMP_GROUPS[k] === S.stampGroup;
      });
      var itemsHtml = pngs.map(function (p) {
        var on = S.stampPng && S.stampPng.id === p.id;
        return '<button type="button" class="wm-subbtn wm-st-png' + (on ? " on" : "") + '" data-stpng="' + esc(p.id) + '" title="' + esc(p.name) + (p.group === "custom" ? "（右键可移除）" : "") + '">' +
          '<img src="' + esc(p.src) + '" alt=""><span>' + esc(p.name) + "</span></button>";
      }).join("") + vecs.map(function (k) {
        var on = !S.stampPng && S.stampKind === k;
        return '<button type="button" class="wm-subbtn' + (on ? " on" : "") + '" data-stkind="' + k + '">' + STAMP_TYPES[k] + "</button>";
      }).join("");
      if (!itemsHtml) itemsHtml = '<span class="wm-st-empty">暂无自定义 PNG，点右上角「＋ 导入 PNG」添加</span>';
      return head + '<div class="wm-st-list">' + itemsHtml + "</div>";
    }

    var subHideTimer = 0;

    function openSubPill(sub) {
      clearTimeout(subHideTimer);
      var wasHidden = sub.hidden;
      sub.hidden = false;
      if (wasHidden) {
        sub.classList.remove("open");
        requestAnimationFrame(function () {
          if (!sub.hidden) sub.classList.add("open");
        });
      } else {
        sub.classList.add("open");
      }
    }

    function closeSubPill(sub) {
      if (sub.hidden) return;
      sub.classList.remove("open");
      clearTimeout(subHideTimer);
      if (document.body.classList.contains("no-anim") || (window.ANIM && ANIM.reduced && ANIM.reduced())) {
        sub.hidden = true;
        sub.innerHTML = "";
        return;
      }
      subHideTimer = setTimeout(function () {
        if (!sub.classList.contains("open")) {
          sub.hidden = true;
          sub.innerHTML = "";
        }
      }, 190);
    }

    function syncHud() {
      var m = S.curMap();
      if ($("#wmMapName", S.pane)) $("#wmMapName", S.pane).textContent = m.name || "未命名地图";
      if ($("#wmSkinName", S.pane)) $("#wmSkinName", S.pane).textContent = (SKINS[m.skin] || SKINS.parchment).name;
      if ($("#wmZoomVal", S.pane)) $("#wmZoomVal", S.pane).textContent = Math.round(S.zoom * 100) + "%";
      if ($("#wmScaleTxt", S.pane)) $("#wmScaleTxt", S.pane).textContent = Math.max(1, Math.round((m.unitScale || 100) / S.zoom)) + " " + (m.unit || "里");
      $$(".wm-tool", S.pane).forEach(function (b) { b.classList.toggle("on", b.dataset.wtool === S.tool); });
      var sub = $("#wmSubPill", S.pane);
      if (sub) {
        var wmode = S.subCollapsed ? "" : (S.tool === "stamp" ? "stamp" : S.tool === "brush" ? "brush" : (S.tool === "region" ? "region" : (S.tool === "route" && S.draftPts.length ? "draft" : "")));
        sub.classList.toggle("is-stamp", wmode === "stamp");
        var needRebuild = (wmode !== sub.dataset.wmode) ||
          (wmode === "region" && (sub.dataset.regmode !== S.regionToolMode || S.regionToolMode === "poly")) ||
          wmode === "draft" || wmode === "stamp";
        if (needRebuild) {
          sub.dataset.wmode = wmode;
          sub.dataset.regmode = wmode === "region" ? S.regionToolMode : "";
          if (wmode === "stamp") {
            sub.innerHTML = buildStampSubHtml();
            openSubPill(sub);
          } else if (wmode === "region") {
            var rHtml =
              '<button type="button" class="wm-subbtn' + (S.regionToolMode === "poly" ? " on" : "") + '" data-regmode="poly">⬡ 多边形</button>' +
              '<button type="button" class="wm-subbtn' + (S.regionToolMode === "brush" ? " on" : "") + '" data-regmode="brush">🖌 涂抹疆域</button>';
            if (S.regionToolMode === "brush") {
              var curReg = (S.sel && S.sel.kind === "region") ? (m.regions || []).find(function (x) { return x.id === S.sel.id; }) : null;
              rHtml += '<span class="wm-st-sep"></span>' +
                '<button type="button" class="wm-subbtn' + (S.regionBrushMode === "add" ? " on" : "") + '" data-rbrush="add">涂抹扩张</button>' +
                '<button type="button" class="wm-subbtn' + (S.regionBrushMode === "erase" ? " on" : "") + '" data-rbrush="erase">擦除领土</button>' +
                '<label class="wm-subrange"><span>笔刷</span><input type="range" id="wmRegBrushSize" min="8" max="90" step="2" value="' + S.regionBrushSize + '"><b id="wmRegBrushSizeVal">' + S.regionBrushSize + 'px</b></label>' +
                '<button type="button" class="wm-subbtn" id="wmRegNewBrush">＋ 新建势力</button>' +
                '<span class="wm-st-empty" id="wmRegCurLabel">' + (curReg ? ('当前：' + esc(curReg.name || "未命名")) : "涂抹即自动新建") + "</span>";
            } else if (S.draftPts.length) {
              rHtml += '<span class="wm-st-sep"></span><span>已点 ' + S.draftPts.length + ' 个点</span><button type="button" class="wm-subbtn on" id="wmFinishDraft">闭合势力</button><button type="button" class="wm-subbtn" id="wmCancelDraft">取消</button>';
            }
            sub.innerHTML = rHtml;
            openSubPill(sub);
          } else if (wmode === "brush") {
            sub.innerHTML =
              '<button type="button" class="wm-subbtn' + (S.brushMode === "land" ? " on" : "") + '" data-brushmode="land" title="与随机大陆同款噪声纹理">自然大陆</button>' +
              '<button type="button" class="wm-subbtn' + (S.brushMode === "plain" ? " on" : "") + '" data-brushmode="plain" title="平缓低地草原">平原</button>' +
              '<button type="button" class="wm-subbtn' + (S.brushMode === "highland" ? " on" : "") + '" data-brushmode="highland" title="丘陵与高地">高地</button>' +
              '<button type="button" class="wm-subbtn' + (S.brushMode === "peak" ? " on" : "") + '" data-brushmode="peak" title="隆起山脉与峰脊">山脉</button>' +
              '<button type="button" class="wm-subbtn' + (S.brushMode === "shoal" ? " on" : "") + '" data-brushmode="shoal" title="浅海与近岸滩涂">浅海</button>' +
              '<button type="button" class="wm-subbtn' + (S.brushMode === "sea" ? " on" : "") + '" data-brushmode="sea" title="擦除为深海">深海</button>' +
              '<label class="wm-subrange"><span>笔刷</span><input type="range" id="wmBrushSize" min="4" max="60" step="2" value="' + S.brushSize + '"><b id="wmBrushSizeVal">' + S.brushSize + 'px</b></label>' +
              '<button type="button" class="wm-subbtn" id="wmBrushUndo">撤销一笔</button>' +
              '<button type="button" class="wm-subbtn" id="wmBrushClear">清空笔刷</button>';
            openSubPill(sub);
          } else if (wmode === "draft") {
            sub.innerHTML = '<span>已点 ' + S.draftPts.length + ' 个点</span><button type="button" class="wm-subbtn on" id="wmFinishDraft">' + (S.tool === "route" ? "完成路线" : "闭合势力") + '</button><button type="button" class="wm-subbtn" id="wmCancelDraft">取消</button>';
            openSubPill(sub);
          } else {
            closeSubPill(sub);
          }
        } else if (wmode === "region" && S.regionToolMode === "brush") {
          /* 势力笔刷模式下不重建 DOM，避免打断滑块拖动 */
          $$(".wm-subbtn[data-rbrush]", sub).forEach(function (b) { b.classList.toggle("on", b.dataset.rbrush === S.regionBrushMode); });
          var rbr = $("#wmRegBrushSize", sub);
          if (rbr && document.activeElement !== rbr) rbr.value = String(S.regionBrushSize);
          if ($("#wmRegBrushSizeVal", sub)) $("#wmRegBrushSizeVal", sub).textContent = S.regionBrushSize + "px";
          var curReg2 = (S.sel && S.sel.kind === "region") ? (m.regions || []).find(function (x) { return x.id === S.sel.id; }) : null;
          if ($("#wmRegCurLabel", sub)) $("#wmRegCurLabel", sub).textContent = curReg2 ? ("当前：" + (curReg2.name || "未命名")) : "涂抹即自动新建";
        } else if (wmode === "brush") {
          /* 笔刷模式下不重建子条（避免打断滑块拖动），只同步选中态与数值 */
          $$(".wm-subbtn[data-brushmode]", sub).forEach(function (b) { b.classList.toggle("on", b.dataset.brushmode === S.brushMode); });
          var br = $("#wmBrushSize", sub);
          if (br && document.activeElement !== br) br.value = String(S.brushSize);
          if ($("#wmBrushSizeVal", sub)) $("#wmBrushSizeVal", sub).textContent = S.brushSize + "px";
        }
      }
      var seaEl = $("#wmSeaLvl", S.pane);
      if (seaEl && document.activeElement !== seaEl) seaEl.value = String(Number(m.seaLevel) || 0.46);
      if ($("#wmSeaLvlVal", S.pane)) $("#wmSeaLvlVal", S.pane).textContent = (Number(m.seaLevel) || 0.46).toFixed(2);
      var seedEl = $("#wmSeed", S.pane);
      if (seedEl && document.activeElement !== seedEl) seedEl.value = String(m.seed || 1042);
    }

    function fitMap() {
      if (!S.canvas) return;
      var cw = S.canvas.clientWidth || 900, ch = S.canvas.clientHeight || 600;
      S.zoom = Math.max(0.35, Math.min(1.2, Math.min((cw - 60) / MAP_W, (ch - 90) / MAP_H)));
      S.panX = Math.round((cw - MAP_W * S.zoom) / 2);
      S.panY = Math.round((ch - MAP_H * S.zoom) / 2);
      S.didFit = true;
    }

    function renderWorldMinimap(cw, ch) {
      var mc = $("#wmMiniCanvas", S.pane);
      if (!mc || S.pane.hidden) return;
      var m = S.curMap();
      var pal = S.skinPalette(m);
      var mw = mc.width, mh = mc.height;
      var mctx = mc.getContext("2d");
      mctx.clearRect(0, 0, mw, mh);
      mctx.fillStyle = pal.seaDeep || "#12151a";
      mctx.fillRect(0, 0, mw, mh);

      if (m.bgImage && S.bgCache.imgObj && S.bgCache.imgObj.complete && S.bgCache.imgObj.naturalWidth) {
        var iw = S.bgCache.imgObj.naturalWidth, ih = S.bgCache.imgObj.naturalHeight;
        var s = Math.min(mw / iw, mh / ih);
        mctx.drawImage(S.bgCache.imgObj, (mw - iw * s) / 2, (mh - ih * s) / 2, iw * s, ih * s);
      } else if (S.bgCache.canvas) {
        mctx.drawImage(S.bgCache.canvas, 0, 0, mw, mh);
      }

      var sx = mw / MAP_W, sy = mh / MAP_H;
      if (m.layers.pins) {
        (m.pins || []).forEach(function (p) {
          mctx.fillStyle = p.color || "#c93d37";
          mctx.beginPath();
          mctx.arc(p.x * sx, p.y * sy, (S.sel && S.sel.kind === "pin" && S.sel.id === p.id) ? 3.2 : 2, 0, Math.PI * 2);
          mctx.fill();
        });
      }

      var vx = (-S.panX / S.zoom) * sx;
      var vy = (-S.panY / S.zoom) * sy;
      var vw = (cw / S.zoom) * sx;
      var vh = (ch / S.zoom) * sy;
      mctx.fillStyle = "rgba(217, 119, 87, 0.16)";
      mctx.fillRect(vx, vy, vw, vh);
      mctx.strokeStyle = "#d97757";
      mctx.lineWidth = 1.5;
      mctx.strokeRect(vx, vy, vw, vh);
    }

    (function bindWorldMinimap() {
      var mc = $("#wmMiniCanvas", S.pane);
      if (!mc) return;
      var dragging = false;
      function jumpTo(e) {
        if (!S.canvas) return;
        var r = mc.getBoundingClientRect();
        var uf = uiZoomFactor();
        var nx = ((e.clientX - r.left) / uf) / mc.width;
        var ny = ((e.clientY - r.top) / uf) / mc.height;
        var cw = S.canvas.clientWidth || 900, ch = S.canvas.clientHeight || 600;
        S.panX = Math.round(cw / 2 - nx * MAP_W * S.zoom);
        S.panY = Math.round(ch / 2 - ny * MAP_H * S.zoom);
        render();
      }
      mc.addEventListener("mousedown", function (e) { if (e.button !== 0) return; e.stopPropagation(); dragging = true; jumpTo(e); });
      window.addEventListener("mousemove", function (e) { if (dragging) jumpTo(e); });
      window.addEventListener("mouseup", function () { dragging = false; });
    })();

    function render() {
      if (S.pane.hidden || !S.canvas || !S.ctx) return;
      var cw = S.canvas.clientWidth || 900, ch = S.canvas.clientHeight || 600;
      var dpr = window.devicePixelRatio || 1;
      if (S.canvas.width !== Math.round(cw * dpr) || S.canvas.height !== Math.round(ch * dpr)) {
        S.canvas.width = Math.round(cw * dpr);
        S.canvas.height = Math.round(ch * dpr);
      }
      if (!S.didFit) fitMap();
      S.ctx.save();
      S.ctx.scale(dpr, dpr);
      S.renderMapTo(S.ctx, cw, ch, S.curMap(), true, true);
      S.ctx.restore();
      syncHud();
      renderWorldMinimap(cw, ch);
      if (S.pulse && !S.pulseRaf) {
        S.pulseRaf = requestAnimationFrame(function () {
          S.pulseRaf = 0;
          if (S.pulse && !S.pane.hidden) render();
        });
      }
    }

    function show(on) {
      S.pane.hidden = !on;
      if (on) {
        S.didFit = false;
        requestAnimationFrame(render);
      }
    }


    if (S.canvas) {
      S.canvas.addEventListener("wheel", function (e) {
        e.preventDefault();
        var r = S.canvas.getBoundingClientRect();
        var uf = uiZoomFactor();
        var ox = (e.clientX - r.left) / uf, oy = (e.clientY - r.top) / uf;
        var nextZ = Math.max(0.35, Math.min(3.0, S.zoom * (e.deltaY < 0 ? 1.12 : 0.89)));
        var ratio = nextZ / S.zoom;
        S.panX = ox - (ox - S.panX) * ratio;
        S.panY = oy - (oy - S.panY) * ratio;
        S.zoom = nextZ;
        render();
      }, { passive: false });

      S.canvas.addEventListener("mousemove", function (e) {
        if (S.dragState || S.brushStroke) return;
        S.hoverPt = S.screenToMap(e);
        if (S.tool === "pin" || S.tool === "stamp" || S.tool === "route" || S.tool === "region" || S.tool === "brush") S.scheduleRender();
      });
      S.canvas.addEventListener("mouseleave", function () {
        if (!S.hoverPt) return;
        S.hoverPt = null;
        S.scheduleRender();
      });

      S.canvas.addEventListener("contextmenu", function (e) {
        e.preventDefault();
        if ((S.tool === "route" || S.tool === "region") && S.draftPts.length) {
          S.draftPts.pop();
          render();
          return;
        }
        var pt = S.screenToMap(e);
        var hit = S.hitTest(pt.x, pt.y);
        if (hit) { S.openHitContextMenu(e, hit); return; }
        S.sel = null; render(); renderEditor();
        S.openBlankContextMenu(e, pt);
      });

      S.canvas.addEventListener("mousedown", function (e) {
        if (e.button !== 0) return;
        var pt = S.screenToMap(e);
        var m = S.curMap();
        if (S.tool === "pin") {
          S.addPinAt(pt.x, pt.y);
          S.tool = "select";
          return;
        }
        if (S.tool === "stamp") {
          S.addStampAt(pt.x, pt.y);
          return;
        }
        if (S.tool === "region" && S.regionToolMode === "brush") {
          var targetReg = (S.sel && S.sel.kind === "region") ? (m.regions || []).find(function (x) { return x.id === S.sel.id; }) : null;
          if (!targetReg) {
            if (S.regionBrushMode === "erase") { flashStatus("请先选中一个势力再擦除领土", "warn"); return; }
            targetReg = {
              id: uid("mg"),
              name: "势力范围 " + ((m.regions || []).length + 1),
              color: COLORS[(m.regions || []).length % COLORS.length] || "#7557b8",
              alpha: 0.24,
              fillStyle: "solid",
              points: [],
              brushStrokes: [],
              notes: ""
            };
            m.regions.push(targetReg);
            S.sel = { kind: "region", id: targetReg.id };
          }
          if (!Array.isArray(targetReg.brushStrokes)) targetReg.brushStrokes = [];
          var rst = { mode: S.regionBrushMode, radius: S.regionBrushSize, points: [[Math.round(pt.x), Math.round(pt.y)]] };
          targetReg.brushStrokes.push(rst);
          S.regionBrushStroke = { target: targetReg, stroke: rst };
          render(); renderEditor();
          return;
        }
        if (S.tool === "route" || S.tool === "region") {
          var lastD = S.draftPts[S.draftPts.length - 1];
          if (!lastD || Math.hypot(lastD[0] - pt.x, lastD[1] - pt.y) > 2) {
            S.draftPts.push([Math.round(pt.x), Math.round(pt.y)]);
          }
          render();
          return;
        }
        if (S.tool === "brush") {
          var st = { mode: S.brushMode, radius: S.brushSize, points: [[Math.round(pt.x), Math.round(pt.y)]] };
          m.brushStrokes.push(st);
          S.brushStroke = st;
          render();
          return;
        }
        /* 选中路线 / 势力时，先检测顶点控制点（拖拽微调） */
        if (S.sel && (S.sel.kind === "route" || S.sel.kind === "region")) {
          var vk = S.mapListKey(S.sel.kind);
          var vItem = null;
          (m[vk] || []).forEach(function (it) { if (it.id === S.sel.id) vItem = it; });
          if (vItem) {
            var vpts = vItem.points || [];
            var vTol = Math.max(7, 10 / Math.max(0.5, S.zoom));
            for (var vj = 0; vj < vpts.length; vj++) {
              if (Math.hypot(pt.x - vpts[vj][0], pt.y - vpts[vj][1]) <= vTol) {
                S.dragState = { mode: "vertex", item: vItem, idx: vj, sx: e.clientX, sy: e.clientY, ox: vpts[vj][0], oy: vpts[vj][1], moved: false };
                e.preventDefault();
                return;
              }
            }
          }
        }
        var hit = S.hitTest(pt.x, pt.y);
        if (hit && (hit.kind === "pin" || hit.kind === "stamp")) {
          S.sel = { kind: hit.kind, id: hit.id };
          S.dragState = { mode: hit.kind, item: hit.item, sx: e.clientX, sy: e.clientY, ox: hit.item.x, oy: hit.item.y, moved: false };
        } else if (hit) {
          S.sel = { kind: hit.kind, id: hit.id };
          S.dragState = { mode: "pan", sx: e.clientX, sy: e.clientY, ox: S.panX, oy: S.panY, moved: false };
        } else {
          S.sel = null;
          S.dragState = { mode: "pan", sx: e.clientX, sy: e.clientY, ox: S.panX, oy: S.panY, moved: false };
        }
        render(); renderEditor();
      });

      window.addEventListener("mousemove", function (e) {
        if (S.regionBrushStroke) {
          var rbp = S.screenToMap(e);
          var rpts = S.regionBrushStroke.stroke.points;
          var rlast = rpts[rpts.length - 1];
          if (!rlast || Math.hypot(rbp.x - rlast[0], rbp.y - rlast[1]) >= 4) {
            rpts.push([Math.round(rbp.x), Math.round(rbp.y)]);
            S.scheduleRender();
          }
          return;
        }
        if (S.brushStroke) {
          var bp = S.screenToMap(e);
          var lastP = S.brushStroke.points[S.brushStroke.points.length - 1];
          if (!lastP || Math.hypot(bp.x - lastP[0], bp.y - lastP[1]) >= 3) {
            S.brushStroke.points.push([Math.round(bp.x), Math.round(bp.y)]);
            S.scheduleRender();
          }
          return;
        }
        if (!S.dragState) return;
        var uf = uiZoomFactor();
        var rdx = (e.clientX - S.dragState.sx) / uf, rdy = (e.clientY - S.dragState.sy) / uf;
        if (Math.hypot(rdx, rdy) > 3) S.dragState.moved = true;
        if (S.dragState.mode === "pan") {
          S.panX = S.dragState.ox + rdx; S.panY = S.dragState.oy + rdy;
          render();
        } else if (S.dragState.mode === "vertex") {
          S.dragState.item.points[S.dragState.idx] = [Math.round(S.dragState.ox + rdx / S.zoom), Math.round(S.dragState.oy + rdy / S.zoom)];
          render();
        } else {
          S.dragState.item.x = Math.round(S.dragState.ox + rdx / S.zoom);
          S.dragState.item.y = Math.round(S.dragState.oy + rdy / S.zoom);
          render();
        }
      });

      window.addEventListener("mouseup", function () {
        if (S.regionBrushStroke) {
          var rst0 = S.regionBrushStroke.stroke;
          S.regionBrushStroke = null;
          if (rst0.points && rst0.points.length) { S.pushHistory(); persistSoon(); }
          render();
          return;
        }
        if (S.brushStroke) {
          var st0 = S.brushStroke;
          S.brushStroke = null;
          if (st0.points && st0.points.length) { S.pushHistory(); persistSoon(); }
          render();
          return;
        }
        if (!S.dragState) return;
        if (S.dragState.moved && S.dragState.mode !== "pan") { S.pushHistory(); persistSoon(); }
        S.dragState = null;
      });

      S.canvas.addEventListener("dblclick", function () {
        if ((S.tool === "route" || S.tool === "region") && S.draftPts.length >= 2) S.finishDraft();
      });
    }

    /* 键盘：Ctrl+Z 撤销 / Ctrl+Y 重做 / Delete 删除选中 / Esc 取消 */
    window.addEventListener("keydown", function (e) {
      if (S.pane.hidden) return;
      var t = e.target;
      if (t && t.tagName) {
        var tag = t.tagName.toUpperCase();
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || t.isContentEditable) return;
      }
      var key = e.key || "";
      var mod = e.ctrlKey || e.metaKey;
      if (mod && !e.altKey && (key === "z" || key === "Z")) {
        e.preventDefault();
        if (e.shiftKey) S.mapRedo(); else S.mapUndo();
        return;
      }
      if (mod && !e.altKey && (key === "y" || key === "Y")) {
        e.preventDefault();
        S.mapRedo();
        return;
      }
      if (key === "Delete" || key === "Backspace") {
        if (S.sel) { e.preventDefault(); S.deleteMapItem(S.sel.kind, S.sel.id); }
        return;
      }
      if (key === "Escape") {
        if (S.draftPts.length) { e.preventDefault(); S.draftPts = []; render(); return; }
        if (S.sel) { e.preventDefault(); S.sel = null; render(); renderEditor(); }
      }
    });

    /* HUD 事件绑定 */
    S.pane.addEventListener("click", function (e) {
      var tb = e.target.closest(".wm-tool[data-wtool]");
      if (tb) {
        var nextTool = tb.dataset.wtool;
        if (nextTool === S.tool) {
          S.subCollapsed = !S.subCollapsed;
        } else {
          S.tool = nextTool;
          S.draftPts = [];
          S.subCollapsed = false;
        }
        render();
        return;
      }
      var sg = e.target.closest(".wm-subbtn[data-stgrp]");
      if (sg) { S.stampGroup = sg.dataset.stgrp; syncHud(); return; }
      var sp = e.target.closest(".wm-subbtn[data-stpng]");
      if (sp) {
        var pid = sp.dataset.stpng;
        S.stampPng = S.allPngStamps().find(function (x) { return x.id === pid; }) || null;
        if (S.stampPng) S.getStampImg(S.stampPng.src);
        syncHud(); render();
        return;
      }
      var sb = e.target.closest(".wm-subbtn[data-stkind]");
      if (sb) { S.stampPng = null; S.stampKind = sb.dataset.stkind; syncHud(); render(); return; }
      if (e.target.closest("#wmStampInv")) { S.stampInvertDark = !S.stampInvertDark; syncHud(); render(); return; }
      if (e.target.closest("#wmImportStamp")) { if ($("#wmStampFile", S.pane)) $("#wmStampFile", S.pane).click(); return; }
      var bm = e.target.closest(".wm-subbtn[data-brushmode]");
      if (bm) { S.brushMode = bm.dataset.brushmode; syncHud(); render(); return; }
      var rm = e.target.closest(".wm-subbtn[data-regmode]");
      if (rm) { S.regionToolMode = rm.dataset.regmode; S.draftPts = []; syncHud(); render(); return; }
      var rb = e.target.closest(".wm-subbtn[data-rbrush]");
      if (rb) { S.regionBrushMode = rb.dataset.rbrush; syncHud(); render(); return; }
      if (e.target.closest("#wmRegNewBrush")) {
        S.sel = null;
        S.regionBrushMode = "add";
        syncHud(); render(); renderEditor();
        flashStatus("已准备新建势力，在画布涂抹即可生成", "ok");
        return;
      }
      if (e.target.closest("#wmFinishDraft")) { S.finishDraft(); return; }
      if (e.target.closest("#wmCancelDraft")) { S.draftPts = []; render(); return; }
      if (e.target.closest("#wmBrushUndo")) { S.undoBrushStroke(); return; }
      if (e.target.closest("#wmBrushClear")) { S.clearBrushStrokes(); return; }
      var hitBtn = e.target.closest(".wm-hit[data-wmpin]");
      if (hitBtn) {
        var hp = null;
        (S.curMap().pins || []).forEach(function (p) { if (p.id === hitBtn.dataset.wmpin) hp = p; });
        if (hp) S.focusMapPin(hp);
        return;
      }
    });

    S.pane.addEventListener("input", function (e) {
      var t = e.target;
      if (!t || !t.id) return;
      if (t.id === "wmBrushSize") {
        S.brushSize = Math.max(4, Math.min(60, parseInt(t.value, 10) || 20));
        var bv = $("#wmBrushSizeVal", S.pane);
        if (bv) bv.textContent = S.brushSize + "px";
        S.scheduleRender();
        return;
      }
      if (t.id === "wmRegBrushSize") {
        S.regionBrushSize = Math.max(8, Math.min(90, parseInt(t.value, 10) || 36));
        var rbv = $("#wmRegBrushSizeVal", S.pane);
        if (rbv) rbv.textContent = S.regionBrushSize + "px";
        S.scheduleRender();
        return;
      }
      if (t.id === "wmSeaLvl") {
        var m = S.curMap();
        m.seaLevel = Math.max(0.25, Math.min(0.72, parseFloat(t.value) || 0.46));
        if ($("#wmSeaLvlVal", S.pane)) $("#wmSeaLvlVal", S.pane).textContent = m.seaLevel.toFixed(2);
        if (m.bgImage) { m.bgImage = ""; flashStatus("已切回程序自动底图（海平面 / 种子只对自动底图生效）", "ok"); }
        persistSoon();
        S.scheduleRender();
        return;
      }
      if (t.id === "wmSeed") {
        var v = parseInt(t.value, 10);
        if (!isFinite(v)) return;
        var m2 = S.curMap();
        v = Math.max(1, Math.min(999999, v));
        m2.seed = v;
        if (m2.bgImage) { m2.bgImage = ""; flashStatus("已切回程序自动底图（海平面 / 种子只对自动底图生效）", "ok"); }
        persistSoon();
        S.scheduleRender();
        return;
      }
      if (t.id === "wmPinSearch") { S.renderPinHits(); return; }
    });

    S.pane.addEventListener("change", function (e) {
      var t = e.target;
      if (!t || !t.id) return;
      if (t.id === "wmSeaLvl" || t.id === "wmSeed") {
        S.pushHistory();
        persistSoon();
        render();
      }
    });

    S.pane.addEventListener("keydown", function (e) {
      var t = e.target;
      if (!t || t.id !== "wmPinSearch") return;
      if (e.key === "Enter") {
        e.preventDefault();
        var hits = S.pinMatches(t.value);
        if (hits.length) S.focusMapPin(hits[0]);
      } else if (e.key === "Escape") {
        e.stopPropagation();
        S.hidePinHits();
        t.blur();
      }
    });

    if ($("#wmZoomIn", S.pane)) $("#wmZoomIn", S.pane).addEventListener("click", function () { S.zoom = Math.min(3, S.zoom * 1.2); render(); });
    if ($("#wmZoomOut", S.pane)) $("#wmZoomOut", S.pane).addEventListener("click", function () { S.zoom = Math.max(0.35, S.zoom / 1.2); render(); });
    if ($("#wmCenterBtn", S.pane)) $("#wmCenterBtn", S.pane).addEventListener("click", function () { fitMap(); render(); });
    if ($("#wmGenLand", S.pane)) $("#wmGenLand", S.pane).addEventListener("click", function () {
      var m = S.curMap();
      m.bgImage = "";
      m.seed = Math.floor(Math.random() * 90000) + 100;
      S.pushHistory(); persistSoon(); render();
      flashStatus("已生成新的手绘大陆", "ok");
    });
    if ($("#wmImportBg", S.pane) && $("#wmBgFile", S.pane)) {
      $("#wmImportBg", S.pane).addEventListener("click", function () { $("#wmBgFile", S.pane).click(); });
      $("#wmBgFile", S.pane).addEventListener("change", function () {
        var f = this.files && this.files[0];
        if (!f) return;
        var rd = new FileReader();
        rd.onload = function () {
          var im = new Image();
          im.onload = function () {
            var s = Math.min(1, 1920 / Math.max(im.width, im.height));
            var c = document.createElement("canvas");
            c.width = Math.round(im.width * s); c.height = Math.round(im.height * s);
            c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
            S.curMap().bgImage = c.toDataURL("image/jpeg", 0.88);
            persistSoon(); render();
            flashStatus("已导入自定义地图底图", "ok");
          };
          im.src = String(rd.result || "");
        };
        rd.readAsDataURL(f);
        this.value = "";
      });
    }
    if ($("#wmStampFile", S.pane)) {
      $("#wmStampFile", S.pane).addEventListener("change", function () {
        var files = Array.prototype.slice.call(this.files || []);
        if (!files.length) return;
        var doneCnt = 0;
        files.forEach(function (f) {
          var rd = new FileReader();
          rd.onload = function () {
            var im = new Image();
            im.onload = function () {
              var maxSide = Math.max(im.width, im.height) || 1;
              var s = Math.min(1, 256 / maxSide);
              var c = document.createElement("canvas");
              c.width = Math.max(1, Math.round(im.width * s));
              c.height = Math.max(1, Math.round(im.height * s));
              c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
              var src = c.toDataURL("image/png");
              var baseName = String(f.name || "图章").replace(/\.[^.]+$/, "").slice(0, 24);
              var item = { id: uid("cst"), name: baseName, group: "custom", src: src };
              S.customStamps.push(item);
              S.stampPng = item;
              S.stampGroup = "custom";
              S.getStampImg(src);
              doneCnt++;
              if (doneCnt === files.length) {
                S.saveCustomStamps();
                syncHud(); render();
                flashStatus("已导入 " + doneCnt + " 枚 PNG 图章", "ok");
              }
            };
            im.src = String(rd.result || "");
          };
          rd.readAsDataURL(f);
        });
        this.value = "";
      });
    }
    if ($("#wmSubPill", S.pane)) {
      $("#wmSubPill", S.pane).addEventListener("contextmenu", function (e) {
        var sp = e.target.closest(".wm-subbtn[data-stpng]");
        if (!sp) return;
        var pid = sp.dataset.stpng;
        var idx = S.customStamps.findIndex(function (x) { return x.id === pid; });
        if (idx < 0) return;
        e.preventDefault();
        e.stopPropagation();
        openMenu([
          { label: "移除此自定义图章", danger: true, act: function () {
            if (S.stampPng && S.stampPng.id === pid) S.stampPng = null;
            S.customStamps.splice(idx, 1);
            S.saveCustomStamps();
            syncHud(); render();
          } }
        ], { x: e.clientX, y: e.clientY });
      });
    }
    if ($("#wmSkinBtn", S.pane)) $("#wmSkinBtn", S.pane).addEventListener("click", function (e) {
      e.stopPropagation();
      var btn = this;
      openMenu(Object.keys(SKINS).map(function (k) {
        return { label: (S.curMap().skin === k ? "✓ " : "") + SKINS[k].name, act: function () { S.curMap().skin = k; persistSoon(); render(); } };
      }), { anchor: btn, placement: "up" });
    });
    if ($("#wmLayerBtn", S.pane)) $("#wmLayerBtn", S.pane).addEventListener("click", function (e) {
      e.stopPropagation();
      var btn = this, m = S.curMap();
      var names = [["regions", "势力版图"], ["routes", "剧情路线"], ["pins", "地标图钉"], ["stamps", "地形图章"], ["grid", "经纬网格"], ["compass", "指南针"]];
      openMenu(names.map(function (pair) {
        return { label: (m.layers[pair[0]] ? "✓ " : "　 ") + pair[1], act: function () { m.layers[pair[0]] = !m.layers[pair[0]]; persistSoon(); render(); } };
      }), { anchor: btn, placement: "up" });
    });
    if ($("#wmMapSwitch", S.pane)) $("#wmMapSwitch", S.pane).addEventListener("click", function (e) {
      e.stopPropagation();
      var btn = this, list = S.ensureMaps();
      var items = list.map(function (mp) {
        return { label: (mp.id === data.activeMapId ? "✓ " : "") + (mp.name || "未命名"), act: function () {
          data.activeMapId = mp.id; S.sel = null; S.draftPts = []; S.pulse = null; S.hidePinHits(); S.didFit = false; render(); renderEditor();
        } };
      });
      items.push({ sep: true });
      items.push({ label: "清空当前地图元素", danger: true, act: function () { S.clearMapElements(); } });
      if (list.length > 1) {
        items.push({ sep: true });
        items.push({ label: "删除当前地图", danger: true, act: function () {
          data.worldMaps = data.worldMaps.filter(function (x) { return x.id !== data.activeMapId; });
          data.activeMapId = data.worldMaps[0].id;
          S.sel = null; S.draftPts = []; S.pulse = null; S.hidePinHits(); S.didFit = false; persistSoon(); render(); renderEditor();
        } });
      }
      openMenu(items, { anchor: btn, placement: "down" });
    });
    if ($("#wmMapNew", S.pane)) $("#wmMapNew", S.pane).addEventListener("click", function () {
      var list = S.ensureMaps();
      var nm = { id: uid("m"), name: "新地图 " + (list.length + 1), skin: S.curMap().skin || "parchment", seed: Math.floor(Math.random() * 90000) + 100, seaLevel: 0.46, bgImage: "", unit: "里", unitScale: 100, layers: { regions: true, routes: true, pins: true, stamps: true, grid: true, compass: true }, pins: [], routes: [], regions: [], stamps: [], brushStrokes: [] };
      list.push(nm);
      data.activeMapId = nm.id;
      S.sel = null; S.draftPts = []; S.pulse = null; S.hidePinHits(); S.didFit = false; persistSoon(); render(); renderEditor();
      flashStatus("已新建地图「" + nm.name + "」", "ok");
    });
    if ($("#wmExportPng", S.pane)) $("#wmExportPng", S.pane).addEventListener("click", function () {
      var m = S.curMap();
      var out = document.createElement("canvas");
      out.width = MAP_W * 2; out.height = MAP_H * 2;
      var octx = out.getContext("2d");
      octx.scale(2, 2);
      S.renderMapTo(octx, MAP_W, MAP_H, m, false, false);
      var a = document.createElement("a");
      a.download = (data.name || "世界") + "_" + (m.name || "地图") + ".png";
      a.href = out.toDataURL("image/png");
      a.click();
      flashStatus("已导出 2× 高清地图 PNG", "ok");
    });

    /* 右侧检查器 */
    function renderEditor(form, edCol) {
      form = form || $("#loreEditorForm");
      edCol = edCol || $("#loreEditorCol");
      if (!form || !edCol) return;
      var m = S.curMap();
      if (!S.sel) {
        edCol.classList.remove("open");
        form.hidden = true;
        form.innerHTML = "";
        return;
      }
      var listKey = S.sel.kind === "pin" ? "pins" : S.sel.kind === "route" ? "routes" : S.sel.kind === "region" ? "regions" : "stamps";
      var item = (m[listKey] || []).find(function (x) { return x.id === S.sel.id; });
      if (!item) {
        S.sel = null;
        edCol.classList.remove("open");
        form.hidden = true;
        form.innerHTML = "";
        return;
      }
      edCol.classList.add("open");
      form.hidden = false;

      if (S.sel.kind === "pin") {
        var typeOpts = Object.keys(PIN_TYPES).map(function (k) {
          return '<option value="' + k + '"' + (item.type === k ? " selected" : "") + ">" + PIN_TYPES[k].ch + " " + PIN_TYPES[k].label + "</option>";
        }).join("");
        var entryOpts = '<option value="">（不关联词条）</option>' + (data.entries || []).map(function (en) {
          return '<option value="' + esc(en.id) + '"' + (item.entryId === en.id ? " selected" : "") + ">" + esc(en.title || "未命名设定") + "</option>";
        }).join("");
        var pSz = Number(item.size) || 1;
        var pSzTxt = pSz.toFixed(2).replace(/\.?0+$/, "") + "×";
        form.innerHTML =
          '<div class="lf-head"><div><div class="lore-kicker">MAP PIN INSPECTOR</div><h3>地标详情</h3></div><div class="lf-head-ops"><button type="button" class="lf-close" id="wmCloseEd">✕</button></div></div>' +
          '<div class="lf-grid"><div class="lf-field"><label>地标名称</label><input id="wmEdName" value="' + esc(item.name || "") + '"></div>' +
          '<div class="lf-field"><label>地标类型</label><select id="wmEdType">' + typeOpts + "</select></div></div>" +
          '<div class="lf-field"><label>地标颜色</label><div class="lf-colors">' + COLORS.map(function (c) {
            return '<button type="button" class="lf-swatch' + (item.color === c ? " on" : "") + '" data-wmcol="' + c + '" style="background:' + c + '"></button>';
          }).join("") + "</div></div>" +
          '<div class="lf-field"><label>地标大小</label><div style="display:flex;align-items:center;gap:8px"><input type="range" id="wmEdSize" min="0.6" max="2" step="0.05" value="' + pSz + '" style="flex:1"><b id="wmEdSizeVal" style="min-width:36px;text-align:right">' + pSzTxt + "</b></div></div>" +
          '<div class="lf-field"><label>关联世界观词条</label><div style="display:flex;gap:6px"><select id="wmEdEntry" style="flex:1">' + entryOpts + '</select><button type="button" class="btn ghost" id="wmJumpEntry" style="height:30px;padding:0 10px"' + (item.entryId ? "" : " disabled") + '>跳转词条</button></div></div>' +
          '<div class="lf-field"><label>地点备注</label><textarea id="wmEdNotes" placeholder="地理特征、剧情事件、势力归属…">' + esc(item.notes || "") + "</textarea></div>" +
          '<div class="lf-foot"><span></span><button type="button" class="btn ghost danger" id="wmDelItem">删除地标</button></div>';
        $("#wmEdName").addEventListener("input", function () { item.name = this.value; persistSoon(); render(); });
        $("#wmEdType").addEventListener("change", function () { item.type = this.value; persistSoon(); render(); });
        $("#wmEdSize").addEventListener("input", function () {
          item.size = Math.max(0.6, Math.min(2, parseFloat(this.value) || 1));
          var sv = $("#wmEdSizeVal");
          if (sv) sv.textContent = item.size.toFixed(2).replace(/\.?0+$/, "") + "×";
          persistSoon(); render();
        });
        $("#wmEdEntry").addEventListener("change", function () { item.entryId = this.value; if ($("#wmJumpEntry")) $("#wmJumpEntry").disabled = !this.value; persistSoon(); });
        if ($("#wmJumpEntry")) $("#wmJumpEntry").addEventListener("click", function () {
          if (!item.entryId) return;
          switchTab("entries");
          selectedId = item.entryId;
          renderList(false);
          renderEditor();
        });
        $("#wmEdNotes").addEventListener("input", function () { item.notes = this.value; persistSoon(); });
      } else if (S.sel.kind === "route") {
        form.innerHTML =
          '<div class="lf-head"><div><div class="lore-kicker">MAP ROUTE</div><h3>路线详情</h3></div><div class="lf-head-ops"><button type="button" class="lf-close" id="wmCloseEd">✕</button></div></div>' +
          '<div class="lf-field"><label>路线名称</label><input id="wmEdName" value="' + esc(item.name || "") + '"></div>' +
          '<div class="lf-field"><label>线条样式</label><label class="lf-check"><input type="checkbox" id="wmEdDash"' + (item.dashed !== false ? " checked" : "") + '> 虚线行军轨迹</label></div>' +
          '<div class="lf-field"><label>路线颜色</label><div class="lf-colors">' + COLORS.map(function (c) {
            return '<button type="button" class="lf-swatch' + (item.color === c ? " on" : "") + '" data-wmcol="' + c + '" style="background:' + c + '"></button>';
          }).join("") + "</div></div>" +
          '<div class="lf-field"><label>路线说明</label><textarea id="wmEdNotes">' + esc(item.notes || "") + "</textarea></div>" +
          '<div class="lf-foot"><span></span><button type="button" class="btn ghost danger" id="wmDelItem">删除路线</button></div>';
        $("#wmEdName").addEventListener("input", function () { item.name = this.value; persistSoon(); render(); });
        $("#wmEdDash").addEventListener("change", function () { item.dashed = !!this.checked; persistSoon(); render(); });
        $("#wmEdNotes").addEventListener("input", function () { item.notes = this.value; persistSoon(); });
      } else if (S.sel.kind === "region") {
        var rAlpha = typeof item.alpha === "number" ? item.alpha : 0.24;
        var rFill = item.fillStyle || "solid";
        var polities = ["", "帝国", "王国", "城邦", "联盟", "教国", "共和国", "部落", "商会", "秘密结社"];
        var polityOpts = polities.map(function (p) {
          return '<option value="' + esc(p) + '"' + ((item.polity || "") === p ? " selected" : "") + ">" + (p || "（未指定政体）") + "</option>";
        }).join("");
        var capOpts = '<option value="">（未指定首都/据点）</option>' + (m.pins || []).map(function (pn) {
          return '<option value="' + esc(pn.id) + '"' + (item.capitalPinId === pn.id ? " selected" : "") + ">" + esc(pn.name || "未命名地标") + "</option>";
        }).join("");
        var rEntryOpts = '<option value="">（不关联词条）</option>' + (data.entries || []).map(function (en) {
          return '<option value="' + esc(en.id) + '"' + (item.entryId === en.id ? " selected" : "") + ">" + esc(en.title || "未命名设定") + "</option>";
        }).join("");
        form.innerHTML =
          '<div class="lf-head"><div><div class="lore-kicker">NATION / FACTION</div><h3>国家与势力档案</h3></div><div class="lf-head-ops"><button type="button" class="lf-close" id="wmCloseEd">✕</button></div></div>' +
          '<div class="lf-grid">' +
            '<div class="lf-field"><label>国号 / 势力名称</label><input id="wmEdName" value="' + esc(item.name || "") + '"></div>' +
            '<div class="lf-field"><label>政体类型</label><select id="wmEdPolity">' + polityOpts + '</select></div>' +
          '</div>' +
          '<div class="lf-grid">' +
            '<div class="lf-field"><label>疆域填充样式</label><select id="wmEdFillStyle">' +
              '<option value="solid"' + (rFill === "solid" ? " selected" : "") + '>半透明填充</option>' +
              '<option value="hatch"' + (rFill === "hatch" ? " selected" : "") + '>斜线影线</option>' +
              '<option value="outline"' + (rFill === "outline" ? " selected" : "") + '>仅国界线</option>' +
            '</select></div>' +
            '<div class="lf-field"><label>透明度（' + Math.round(rAlpha * 100) + '%）</label><input type="range" id="wmEdAlpha" min="0.08" max="0.55" step="0.02" value="' + rAlpha + '"></div>' +
          '</div>' +
          '<div class="lf-field"><label>领地颜色</label><div class="lf-colors">' + COLORS.map(function (c) {
            return '<button type="button" class="lf-swatch' + (item.color === c ? " on" : "") + '" data-wmcol="' + c + '" style="background:' + c + '"></button>';
          }).join("") + "</div></div>" +
          '<div class="lf-field"><button type="button" class="btn ghost" id="wmEdRegBrush" style="width:100%">🖌 用势力笔刷涂抹 / 修改此疆域</button></div>' +
          '<div class="lf-field"><label>首都 / 核心据点</label><div style="display:flex;gap:6px"><select id="wmEdCapital" style="flex:1">' + capOpts + '</select><button type="button" class="btn ghost" id="wmJumpCapital" style="height:30px;padding:0 10px"' + (item.capitalPinId ? "" : " disabled") + '>定位</button></div></div>' +
          '<div class="lf-field"><label>关联世界观词条</label><div style="display:flex;gap:6px"><select id="wmEdRegEntry" style="flex:1">' + rEntryOpts + '</select><button type="button" class="btn ghost" id="wmJumpRegEntry" style="height:30px;padding:0 10px"' + (item.entryId ? "" : " disabled") + '>跳转词条</button></div></div>' +
          '<div class="lf-grid">' +
            '<div class="lf-field"><label>统治者 / 领袖</label><input id="wmEdRuler" value="' + esc(item.ruler || "") + '" placeholder="如：初代皇帝、议长"></div>' +
            '<div class="lf-field"><label>立国纪年</label><input id="wmEdFounded" value="' + esc(item.founded || "") + '" placeholder="如：甲龙历 102 年"></div>' +
          '</div>' +
          '<div class="lf-grid">' +
            '<div class="lf-field"><label>国力 / 军事规模</label><input id="wmEdPower" value="' + esc(item.power || "") + '" placeholder="如：常备军十万、魔法师团"></div>' +
            '<div class="lf-field"><label>文化 / 信仰</label><input id="wmEdCulture" value="' + esc(item.culture || "") + '" placeholder="如：太阳教廷、海洋贸易"></div>' +
          '</div>' +
          '<div class="lf-field"><label>外交关系（盟友 / 宿敌）</label><input id="wmEdDiplomacy" value="' + esc(item.diplomacy || "") + '" placeholder="如：与南港同盟，与北境帝国对峙"></div>' +
          '<div class="lf-field"><label>国家简介与历史沿革</label><textarea id="wmEdNotes" placeholder="地理疆域、政治制度、核心冲突、历史变迁…">' + esc(item.notes || "") + "</textarea></div>" +
          '<div class="lf-foot"><span></span><button type="button" class="btn ghost danger" id="wmDelItem">删除势力</button></div>';
        $("#wmEdName").addEventListener("input", function () { item.name = this.value; persistSoon(); render(); });
        $("#wmEdPolity").addEventListener("change", function () { item.polity = this.value; persistSoon(); render(); });
        $("#wmEdFillStyle").addEventListener("change", function () { item.fillStyle = this.value; persistSoon(); render(); });
        $("#wmEdAlpha").addEventListener("input", function () { item.alpha = parseFloat(this.value) || 0.24; persistSoon(); render(); });
        $("#wmEdRegBrush").addEventListener("click", function () {
          S.tool = "region"; S.regionToolMode = "brush";
          syncHud(); render();
        });
        $("#wmEdCapital").addEventListener("change", function () {
          item.capitalPinId = this.value;
          if ($("#wmJumpCapital")) $("#wmJumpCapital").disabled = !this.value;
          persistSoon();
        });
        if ($("#wmJumpCapital")) $("#wmJumpCapital").addEventListener("click", function () {
          var cp = (m.pins || []).find(function (p) { return p.id === item.capitalPinId; });
          if (cp) S.focusMapPin(cp);
        });
        $("#wmEdRegEntry").addEventListener("change", function () {
          item.entryId = this.value;
          if ($("#wmJumpRegEntry")) $("#wmJumpRegEntry").disabled = !this.value;
          persistSoon();
        });
        if ($("#wmJumpRegEntry")) $("#wmJumpRegEntry").addEventListener("click", function () {
          if (!item.entryId) return;
          switchTab("entries");
          selectedId = item.entryId;
          renderList(false);
          renderEditor();
        });
        $("#wmEdRuler").addEventListener("input", function () { item.ruler = this.value; persistSoon(); });
        $("#wmEdFounded").addEventListener("input", function () { item.founded = this.value; persistSoon(); });
        $("#wmEdPower").addEventListener("input", function () { item.power = this.value; persistSoon(); });
        $("#wmEdCulture").addEventListener("input", function () { item.culture = this.value; persistSoon(); });
        $("#wmEdDiplomacy").addEventListener("input", function () { item.diplomacy = this.value; persistSoon(); });
        $("#wmEdNotes").addEventListener("input", function () { item.notes = this.value; persistSoon(); });
      } else {
        form.innerHTML =
          '<div class="lf-head"><div><div class="lore-kicker">MAP STAMP</div><h3>地形图章</h3></div><div class="lf-head-ops"><button type="button" class="lf-close" id="wmCloseEd">✕</button></div></div>' +
          '<div class="lf-field"><label>标注文字（可选）</label><input id="wmEdName" value="' + esc(item.label || "") + '" placeholder="如：北境雪山、王都城邦"></div>' +
          '<div class="lf-field"><label>图章大小</label><input type="range" id="wmEdScale" min="0.3" max="3.0" step="0.05" value="' + (item.scale || 1) + '"></div>' +
          (item.kind === "png" ? '<div class="lf-field"><label class="lf-check"><input type="checkbox" id="wmEdInvertDark"' + (item.invertDark ? " checked" : "") + '> 暗夜海图自动反色（适合黑线图章）</label></div>' : "") +
          '<div class="lf-foot"><span></span><button type="button" class="btn ghost danger" id="wmDelItem">删除图章</button></div>';
        $("#wmEdName").addEventListener("input", function () { item.label = this.value; persistSoon(); render(); });
        $("#wmEdScale").addEventListener("input", function () { item.scale = parseFloat(this.value) || 1; persistSoon(); render(); });
        if ($("#wmEdInvertDark")) $("#wmEdInvertDark").addEventListener("change", function () { item.invertDark = !!this.checked; persistSoon(); render(); });
      }

      $$("[data-wmcol]", form).forEach(function (sw) {
        sw.addEventListener("click", function () {
          item.color = sw.dataset.wmcol;
          $$("[data-wmcol]", form).forEach(function (x) { x.classList.toggle("on", x === sw); });
          persistSoon(); render();
        });
      });
      if ($("#wmCloseEd")) $("#wmCloseEd").addEventListener("click", function () { S.sel = null; render(); renderEditor(); });
      if ($("#wmDelItem")) $("#wmDelItem").addEventListener("click", function () {
        m[listKey] = (m[listKey] || []).filter(function (x) { return x.id !== item.id; });
        S.sel = null; persistSoon(); render(); renderEditor();
      });
    }

    if (typeof ResizeObserver !== "undefined") new ResizeObserver(function () { if (!S.pane.hidden) render(); }).observe(S.pane);
    return { show: show, render: render, renderEditor: renderEditor };
  }

  var worldMap = initWorldMap();

})();
