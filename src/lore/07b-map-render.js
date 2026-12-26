  /* ================================================================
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
