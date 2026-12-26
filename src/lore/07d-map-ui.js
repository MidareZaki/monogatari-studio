  /* ================================================================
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
