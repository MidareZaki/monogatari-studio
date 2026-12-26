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
