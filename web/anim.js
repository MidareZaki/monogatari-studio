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
  var TAB_IN = 170;     /* 切页：新页淡入（和旧页收起并行，不再先等淡出） */
  var STAGGER = 14;     /* 列表逐项间隔 */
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
     最多 60 项、每项 20ms 错开；1.2s 兜底直接把终态写上，
     避免 rAF 被后台标签页暂停后列表停在 opacity:0。 */
  ANIM.listIn = function (box, sel) {
    if (!box || reduced()) return;
    var nodes = box.querySelectorAll(sel || ".chap, .citem");
    if (!nodes.length) return;
    var n = Math.min(nodes.length, 8);
    var els = [], i;
    for (i = 0; i < n; i++) {
      els.push(nodes[i]);
      nodes[i].style.opacity = "0";
      nodes[i].style.transform = "translateY(14px)";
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
        var e = easeOutExpo(q);
        el.style.opacity = String(0.12 + 0.88 * e);
        el.style.transform = "translateY(" + ((1 - e) * 14).toFixed(2) + "px)";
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
     并行：新页立刻显示并淡入 170ms，旧页直接收起（以前先等旧页淡出 120ms 才换 class，
     360ms 内点什么都像没反应）。每次切换给目标页一个序号，旧的 rAF / 兜底定时器作废。 */
  ANIM.switchView = function (from, to) {
    if (!to) return;
    if (!from || from === to || reduced()) {
      if (from) {
        from.classList.remove("on");
        from.style.opacity = "";
        from.style.transform = "";
      }
      to.classList.add("on");
      to.style.opacity = "";
      to.style.transform = "";
      return;
    }
    from.classList.remove("on");
    from.style.opacity = "";
    from.style.transform = "";
    to.__swSeq = (to.__swSeq || 0) + 1;
    var seq = to.__swSeq;
    to.classList.add("on");
    to.style.opacity = "0";
    to.style.transform = "translateY(6px)";
    tick(TAB_IN, easeOutExpo, function (e) {
      if (to.__swSeq !== seq) return;
      to.style.opacity = String(e);
      to.style.transform = "translateY(" + ((1 - e) * 6).toFixed(2) + "px)";
    }, function () {
      if (to.__swSeq !== seq) return;
      to.style.opacity = "";
      to.style.transform = "";
    });
    /* rAF 被后台挂起 / 极少帧时兜底回终态 */
    setTimeout(function () {
      if (to.__swSeq === seq) { to.style.opacity = ""; to.style.transform = ""; }
    }, TAB_IN + 600);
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
