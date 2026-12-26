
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
