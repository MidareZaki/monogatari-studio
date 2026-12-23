/* ============================================================================
   anim.js — ANIM 原型引擎（思路照搬 MangaNest 的 anim.js）
   ----------------------------------------------------------------------------
   为什么手写 rAF 而不是 CSS transition / animation：
     1) WebView2 里用 CSS 驱动透明度并不可靠 —— 图片解码/排版忙碌的那几帧
        会被合并，实测出现「类挂上了但 opacity 从 0 直接跳到 1」。
     2) 只动 transform / opacity，不触发布局，合成层就能做完。
     3) prefers-reduced-motion（以及 Ctrl+Shift+M 的强制开关）时全部退化为瞬时。
     4) 拿不到元素就同步执行原逻辑 —— 动效永远不许是单点故障。
   ============================================================================ */
(function () {
  "use strict";

  var ANIM = window.ANIM = window.ANIM || {};

  var DUR = 240;        /* 统一进入时长 */
  var SWITCH_MS = 280;  /* 切页：新旧两页交叉淡入淡出（新页淡入 + 上浮，旧页同时淡出） */
  var STAGGER = 18;     /* 列表逐项间隔 */
  var CLOSE_MS = 180;   /* 关闭比进入快 */

  var forcedReduce = false;

  function prefersReduce() {
    return !!(window.matchMedia &&
              window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }
  function reduced() { return forcedReduce || prefersReduce(); }

  function now() {
    return (window.performance && performance.now) ? performance.now() : Date.now();
  }
  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
  function easeOutExpo(t) { return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t); }

  /* 三次贝塞尔缓动（CSS cubic-bezier(0.22, 1, 0.36, 1) 等价）：开头果断、尾巴软着落 */
  function cubicBezier(p1x, p1y, p2x, p2y) {
    var cx = 3 * p1x, bx = 3 * (p2x - p1x) - cx, ax = 1 - cx - bx;
    var cy = 3 * p1y, by = 3 * (p2y - p1y) - cy, ay = 1 - cy - by;
    function sx(t) { return ((ax * t + bx) * t + cx) * t; }
    function sy(t) { return ((ay * t + by) * t + cy) * t; }
    function dx(t) { return (3 * ax * t + 2 * bx) * t + cx; }
    function tx(x) {
      var t = x;
      for (var i = 0; i < 8; i++) {
        var d = sx(t) - x;
        if (Math.abs(d) < 1e-4) return t;
        var dd = dx(t);
        if (Math.abs(dd) < 1e-6) break;
        t -= d / dd;
      }
      var lo = 0, hi = 1; t = x;
      while (lo < hi) {
        var v = sx(t);
        if (Math.abs(v - x) < 1e-4) break;
        if (v < x) lo = t; else hi = t;
        t = (lo + hi) / 2;
      }
      return t;
    }
    return function (p) { return p <= 0 ? 0 : (p >= 1 ? 1 : sy(tx(p))); };
  }
  var easeSwitch = cubicBezier(0.22, 1, 0.36, 1);

  function tick(dur, ease, onFrame, done) {
    var start = now();
    function frame() {
      var t = Math.min(1, (now() - start) / dur);
      onFrame(ease(t), t);
      if (t < 1) requestAnimationFrame(frame);
      else if (done) done();
    }
    requestAnimationFrame(frame);
  }

  ANIM.setReduce = function (v) {
    forcedReduce = !!v;
    document.body.classList.toggle("no-anim", forcedReduce);
  };
  ANIM.reduced = reduced;
  ANIM.DUR = DUR;
  ANIM.STAGGER = STAGGER;

  /* ---------------------------------------------------------------- 列表入场
     首屏最多 24 项、每项 18ms 错开（总时长约 0.7s，看得到逐条浮起又不拖沓）；
     兜底定时器直接把终态写上，避免 rAF 被后台标签页暂停后列表停在 opacity:0。 */
  ANIM.listIn = function (box, sel) {
    if (!box || reduced()) return;
    var nodes = box.querySelectorAll(sel || ".chap, .citem");
    if (!nodes.length) return;
    var n = Math.min(nodes.length, 24);
    var els = [], i;
    for (i = 0; i < n; i++) {
      els.push(nodes[i]);
      nodes[i].style.opacity = "0";
      nodes[i].style.transform = "translateY(18px)";
    }
    var start = now();
    function frame() {
      var t = now() - start, alive = 0, j;
      for (j = 0; j < els.length; j++) {
        var el = els[j];
        if (!el || !el.parentNode) continue;
        var q = (t - j * STAGGER) / DUR;
        if (q < 0) { alive++; continue; }
        if (q > 1) q = 1;
        var e = easeSwitch(q);
        el.style.opacity = String(e);
        el.style.transform = "translateY(" + ((1 - e) * 18).toFixed(2) + "px)";
        if (q >= 1) { el.style.opacity = ""; el.style.transform = ""; }
        else alive++;
      }
      if (alive > 0) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
    setTimeout(function () {
      for (var k = 0; k < els.length; k++) {
        if (els[k] && els[k].parentNode) {
          els[k].style.opacity = "";
          els[k].style.transform = "";
        }
      }
    }, (n - 1) * STAGGER + DUR + 600);
  };

  /* ---------------------------------------------------------------- 视图切换
     交叉淡入淡出：新页立刻叠在上面淡入 + 上浮 18px（280ms，缓出曲线）；
     旧页同时留在下面更快淡出（前 2/3 就淡完），不再先等 120ms 淡出才换页，
     也不是"170ms 一闪就没"。每次切换给目标页编号，旧 rAF / 兜底定时器自动作废。 */
  function swReset(v) {
    if (!v) return;
    v.style.opacity = "";
    v.style.transform = "";
    v.style.zIndex = "";
  }
  ANIM.switchView = function (from, to) {
    if (!to) return;
    /* 清理上一轮没播完的切页（快速连点时） */
    var stale = document.querySelectorAll(".view.leaving");
    for (var i = 0; i < stale.length; i++) {
      var sv = stale[i];
      if (sv === from) continue;
      sv.classList.remove("leaving");
      sv.classList.remove("on");
      swReset(sv);
    }
    if (!from || from === to || reduced()) {
      if (from) {
        from.classList.remove("on");
        from.classList.remove("leaving");
        swReset(from);
      }
      to.classList.remove("leaving");
      to.classList.add("on");
      swReset(to);
      return;
    }
    from.__swSeq = (from.__swSeq || 0) + 1;   /* 让上一轮把 from 当 to 在播的旧动画作废 */
    to.__swSeq = (to.__swSeq || 0) + 1;
    var seq = to.__swSeq;
    /* 旧页留在下面（.leaving 让它保持显示但不接收点击），新页叠在上面 */
    from.classList.add("leaving");
    from.style.zIndex = "1";
    from.style.opacity = "1";
    from.style.transform = "translateY(0px)";
    to.classList.add("on");
    to.style.zIndex = "2";
    to.style.opacity = "0";
    to.style.transform = "translateY(18px)";
    tick(SWITCH_MS, easeSwitch, function (e) {
      if (to.__swSeq !== seq) return;
      to.style.opacity = String(e);
      to.style.transform = "translateY(" + ((1 - e) * 18).toFixed(2) + "px)";
      var out = 1 - Math.min(1, e * 1.9);        /* 旧页前 2/3 就淡完 */
      from.style.opacity = String(out);
      from.style.transform = "translateY(" + (-6 * e).toFixed(2) + "px)";
    }, function () {
      if (to.__swSeq !== seq) return;
      from.classList.remove("on");
      from.classList.remove("leaving");
      swReset(from);
      swReset(to);
    });
    /* rAF 被后台挂起 / 极少帧时兜底回终态 */
    setTimeout(function () {
      if (to.__swSeq !== seq) return;
      from.classList.remove("on");
      from.classList.remove("leaving");
      swReset(from);
      swReset(to);
    }, SWITCH_MS + 600);
  };

  /* ------------------------------------------------------------ 高度折叠（文件组）
     open: 0 → scrollHeight；close: 高度 → 0。结束后清掉内联高度，交还给布局。 */
  ANIM.collapse = function (el, open, ms, done) {
    if (!el) { if (done) done(); return; }
    var dur = ms || (open ? 180 : 120);
    if (reduced()) {
      el.style.height = open ? "" : "0px";
      el.style.opacity = open ? "" : "0";
      el.style.overflow = open ? "" : "hidden";
      if (done) done();
      return;
    }
    var h0 = open ? 0 : el.scrollHeight;
    var h1 = open ? el.scrollHeight : 0;
    el.style.overflow = "hidden";
    el.style.height = h0 + "px";
    el.style.opacity = open ? "0" : "1";
    tick(dur, easeOutExpo, function (e) {
      el.style.height = (h0 + (h1 - h0) * e).toFixed(1) + "px";
      el.style.opacity = String(open ? e : 1 - e);
    }, function () {
      el.style.height = open ? "" : "0px";
      el.style.opacity = open ? "" : "0";
      el.style.overflow = open ? "" : "hidden";
      if (done) done();
    });
  };

  /* ---------------------------------------------------------------- 浮条 dock */
  ANIM.dockIn = function (el) {
    if (!el) return;
    el.hidden = false;
    if (reduced()) {
      el.style.opacity = "";
      el.style.transform = "";
      return;
    }
    el.style.opacity = "0";
    el.style.transform = "translateX(-50%) translateY(14px)";
    tick(DUR, easeOutExpo, function (e) {
      el.style.opacity = String(e);
      el.style.transform = "translateX(-50%) translateY(" + ((1 - e) * 14).toFixed(2) + "px)";
    }, function () {
      el.style.opacity = "";
      el.style.transform = "";
    });
  };

  ANIM.dockOut = function (el, done) {
    if (!el) return;
    if (reduced()) { el.hidden = true; if (done) done(); return; }
    tick(CLOSE_MS, easeOutCubic, function (e) {
      el.style.opacity = String(1 - e);
      el.style.transform = "translateX(-50%) translateY(" + (14 * e).toFixed(2) + "px)";
    }, function () {
      el.hidden = true;
      el.style.opacity = "";
      el.style.transform = "";
      if (done) done();
    });
  };
})();
