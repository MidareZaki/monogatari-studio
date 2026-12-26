  /* ================================================================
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
