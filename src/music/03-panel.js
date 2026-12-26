  function closePanel() {
    /* 只摘掉 .open：CSS 里 visibility 带 140ms 延迟隐藏，
       收起动画才播得完；不能再靠 hidden/display 硬切。 */
    panel.classList.remove("open");
  }

  /* ================================================================
     音乐球（对齐 Qt 版 BallPlayer）
     侧栏音乐块右上角「◯」→ 球化；球可拖动 / 悬停展开 / 双击回侧栏
     ================================================================ */
  var ballEl = document.querySelector("#musicBall");
  var toBallBtn = document.querySelector("#btnToBall");
  var musicWrap = document.querySelector(".musicwrap");
  var mbIcon = document.querySelector("#mbIcon");
  var mbProg = document.querySelector("#mbProg");
  var RING_LEN = 182.2;            /* 2πr，r=29 */

  /* 界面缩放（body zoom）下，fixed 元素的 left/top 也会被缩放；
     统一换成「逻辑像素」再计算，避免音乐球被推到视口外点不到。 */
  function zoomFactor() {
    var z = parseFloat(document.body.style.zoom || "1");
    return isFinite(z) && z > 0 ? z : 1;
  }
  function viewSize() {
    var z = zoomFactor();
    return { w: window.innerWidth / z, h: window.innerHeight / z };
  }

  function placeBall(left, top) {
    if (!ballEl) return;
    var v = viewSize();
    var w = 64, h = 64;
    left = Math.max(4, Math.min(left, v.w - w - 4));
    top = Math.max(4, Math.min(top, v.h - h - 4));
    ballEl.style.left = left + "px";
    ballEl.style.top = top + "px";
    ballEl.style.right = "auto";
    ballEl.style.bottom = "auto";
    ballPos = { left: Math.round(left), top: Math.round(top) };
  }

  /* 松手后吸附到最近的屏幕边缘（Qt 版 snap()） */
  function snapBall() {
    if (!ballEl || !ballPos) return;
    var v = viewSize();
    var m = 16, w = 64, h = 64;
    var d = [
      ballPos.left - m,
      v.w - ballPos.left - w - m,
      ballPos.top - m,
      v.h - ballPos.top - h - m
    ].map(function (x) { return Math.abs(x); });
    var i = d.indexOf(Math.min.apply(null, d));
    var left = ballPos.left, top = ballPos.top;
    if (i === 0) left = m;
    else if (i === 1) left = v.w - w - m;
    else if (i === 2) top = m;
    else top = v.h - h - m;
    placeBall(left, top);
  }

  /* 球的图标与进度环 */
  function paintBall() {
    if (!ballEl || ballEl.hidden) return;
    if (mbIcon) mbIcon.textContent = playing ? "❚❚" : "▶";
    if (mbProg) {
      var frac = Math.max(0, Math.min(100, prog)) / 100;
      mbProg.style.strokeDashoffset = (RING_LEN * (1 - frac)).toFixed(1);
    }
  }

  /* 展开面板：贴在球的左侧，放不下就放右侧（Qt 版 expand()） */
  function openBallPanel() {
    if (!ballEl || ballEl.hidden) return;
    var z = zoomFactor();
    var v = viewSize();
    var r = ballEl.getBoundingClientRect();
    panel.hidden = false;
    panel.classList.add("open");
    loadMusic(false);
    var pw = panel.offsetWidth || 300;
    var ph = panel.offsetHeight || 320;
    var bl = r.left / z, br = r.right / z, bt = r.top / z;
    var left = bl - pw - 10;
    if (left < 8) left = br + 10;
    if (left + pw > v.w - 8) left = v.w - pw - 8;
    var top = Math.max(8, Math.min(bt, v.h - ph - 8));
    panel.style.left = left + "px";
    panel.style.top = top + "px";
    panel.style.right = "auto";
    panel.style.bottom = "auto";
  }

  function clearPanelAnchor() {
    panel.style.left = "";
    panel.style.top = "";
    panel.style.right = "";
    panel.style.bottom = "";
  }

  function toBall(silent) {
    if (!ballEl || !musicWrap) return;
    var block = document.querySelector("#musicBlock");
    if (block) block.hidden = true;   /* 只隐藏音乐条：球化按钮留着，再点一次能回侧栏 */
    if (toBallBtn) {
      toBallBtn.textContent = "▣";
      toBallBtn.title = "回到侧栏模式";
    }
    ballEl.hidden = false;
    if (ballPos) placeBall(ballPos.left, ballPos.top);
    else {
      var v = viewSize();
      placeBall(v.w - 88, v.h - 200);
    }
    playerMode = "ball";
    closePanel();
    clearPanelAnchor();
    paintBall();
    if (!silent) saveMusicState();
  }

  function toInline(silent) {
    if (!ballEl || !musicWrap) return;
    ballEl.hidden = true;
    var block = document.querySelector("#musicBlock");
    if (block) block.hidden = false;
    if (toBallBtn) {
      toBallBtn.textContent = "◯";
      toBallBtn.title = "收成悬浮音乐球";
    }
    playerMode = "inline";
    closePanel();
    clearPanelAnchor();
    if (!silent) saveMusicState();
  }

  function applyPlayerMode() {
    if (playerMode === "ball") toBall(true);
    else toInline(true);
  }

  /* ---- 球交互：拖动移动 / 单击播放暂停 / 双击回侧栏 / 右键菜单 ---- */
  var ballDown = null;
  var ballMoved = false;
  var hoverIn = 0;
  var hoverOut = 0;

  function cancelHover() {
    if (hoverIn) { clearTimeout(hoverIn); hoverIn = 0; }
    if (hoverOut) { clearTimeout(hoverOut); hoverOut = 0; }
  }

  /* 焦点还在面板里的输入框（比如搜索歌名）时，不要因为 hover 抖动把面板收起 */
  function focusInPanel() {
    var ae = document.activeElement;
    return !!(ae && panel && panel.contains(ae) &&
      (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA" || ae.isContentEditable));
  }

  if (ballEl) {
    ballEl.addEventListener("pointerdown", function (e) {
      if (e.button !== 0) return;
      cancelHover();
      closePanel();
      /* getBoundingClientRect / clientX 是界面缩放（body zoom）后的视觉像素，
         而球的 left/top 是逻辑像素 —— 一律先除以 zoom 再算，拖动才跟手 */
      var z = zoomFactor();
      var r = ballEl.getBoundingClientRect();
      ballDown = {
        x: (e.clientX - r.left) / z, y: (e.clientY - r.top) / z,
        ox: r.left / z, oy: r.top / z
      };
      ballMoved = false;
      ballEl.classList.add("dragging");
      try { ballEl.setPointerCapture(e.pointerId); } catch (err) { wsLog("music", err); }
      e.preventDefault();
    });

    ballEl.addEventListener("pointermove", function (e) {
      if (!ballDown) return;
      var z = zoomFactor();
      var left = e.clientX / z - ballDown.x;
      var top = e.clientY / z - ballDown.y;
      if (!ballMoved &&
          (Math.abs(left - ballDown.ox) > 3 || Math.abs(top - ballDown.oy) > 3)) {
        ballMoved = true;
      }
      placeBall(left, top);
    });

    ballEl.addEventListener("pointerup", function (e) {
      if (!ballDown) return;
      ballDown = null;
      ballEl.classList.remove("dragging");
      try { ballEl.releasePointerCapture(e.pointerId); } catch (err) { wsLog("music", err); }
      if (ballMoved) {
        snapBall();
        saveMusicState();             /* 记住球的位置 */
      } else {
        setPlaying(!playing);         /* 没拖动就是单击：播放 / 暂停 */
        paintBall();
      }
    });

    ballEl.addEventListener("dblclick", function (e) {
      e.stopPropagation();
      toInline();
      flashStatus("已放回侧栏", "ok");
    });

    ballEl.addEventListener("mouseenter", function () {
      if (ballDown) return;
      cancelHover();
      hoverIn = setTimeout(function () { hoverIn = 0; openBallPanel(); }, 280);
    });

    ballEl.addEventListener("mouseleave", function () {
      if (hoverIn) { clearTimeout(hoverIn); hoverIn = 0; }
      if (panel && !panel.hidden) {
        hoverOut = setTimeout(function () {
          hoverOut = 0;
          if (focusInPanel()) return;
          closePanel();
        }, 650);
      }
    });

    ballEl.addEventListener("contextmenu", function (e) {
      e.preventDefault();
      e.stopPropagation();
      openBallMenu(e.clientX, e.clientY);
    });
  }

  /* 鼠标移到面板上时不要收起 */
  if (panel) {
    panel.addEventListener("mouseenter", function () {
      if (hoverOut) { clearTimeout(hoverOut); hoverOut = 0; }
    });
    panel.addEventListener("mouseleave", function () {
      if (playerMode === "ball" && !panel.hidden) {
        hoverOut = setTimeout(function () {
          hoverOut = 0;
          if (focusInPanel()) return;
          closePanel();
        }, 650);
      }
    });
  }

  if (toBallBtn) {
    toBallBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      e.preventDefault();
      /* 同一个按钮切换两种形态：球化 ↔ 回侧栏 */
      if (playerMode === "ball") {
        toInline();
        flashStatus("已放回侧栏", "ok");
      } else {
        toBall();
        flashStatus("变成悬浮音乐球了，双击就能放回侧栏", "ok");
      }
    });
  }

  /* 球的右键菜单（Qt 版四项：展开面板 / 播放暂停 / 下一首 / 放回侧栏） */
  var ballMenu = null;

  function closeBallMenu() {
    if (ballMenu) { ballMenu.remove(); ballMenu = null; }
  }

  function openBallMenu(x, y) {
    closeBallMenu();
    ballMenu = document.createElement("div");
    ballMenu.className = "ctxmenu open";
    ballMenu.innerHTML =
      '<button data-b="expand">展开面板</button>' +
      '<button data-b="toggle">播放 / 暂停</button>' +
      '<button data-b="next">下一首</button>' +
      '<button data-b="inline">放回侧栏</button>';
    document.body.appendChild(ballMenu);
    var w = 136, h = 4 * 30 + 8;
    ballMenu.style.left = Math.max(4, Math.min(x, window.innerWidth - w - 8)) + "px";
    ballMenu.style.top = Math.max(4, Math.min(y, window.innerHeight - h - 8)) + "px";
    ballMenu.addEventListener("click", function (e) {
      var b = e.target.closest("[data-b]");
      if (!b) return;
      e.stopPropagation();
      var act = b.dataset.b;
      closeBallMenu();
      if (act === "expand") openBallPanel();
      else if (act === "toggle") { setPlaying(!playing); paintBall(); }
      else if (act === "next") { playIdx(trackIdx + 1); }
      else if (act === "inline") toInline();
    });
  }

  document.addEventListener("click", closeBallMenu);

  $("#musicBlock").addEventListener("click", function () {
    /* 显隐现在由 visibility/.open 控制，panel.hidden 不再变化，
       所以这里必须看 .open 类，否则第一次点开之后再点就永远走「关闭」分支（点了没反应） */
    if (panel.classList.contains("open")) closePanel();
    else openPanel();
  });
