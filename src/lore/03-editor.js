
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
