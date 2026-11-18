/* ============================================================================
   app.js — 原型交互接线
   只做「壳层演示」：模式切换、侧栏折叠、文件组、浮条、主题、快捷键、状态栏。
   编辑器与真实数据在后续阶段接入（见 README 的路线图）。
   ============================================================================ */
(function () {
  "use strict";

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  }

  var shell = $("#shell");
  var views = {
    daily: $("#view-daily"),
    read: $("#view-read"),
    serial: $("#view-serial")
  };
  var current = "daily";
  var titles = {
    daily: "日常 · Re：无职转生 作者：乱崎 .txt",
    read: "阅读 · 第三卷 · 第七章 启程",
    serial: "连载 · 第七章 启程"
  };

  /* ---------------------------------------------------------- 模式切换 */
  function setMode(name) {
    if (!views[name] || name === current) return;
    var from = views[current];
    current = name;
    ANIM.switchView(from, views[name]);

    $$(".mode").forEach(function (b) {
      var on = b.dataset.mode === name;
      b.classList.toggle("on", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
    });
    $("#wintitle").textContent = titles[name];

    /* 切到阅读/连载后，让列表错落入场一次（等切换动画走完再播） */
    if (name !== "daily") {
      setTimeout(function () {
        ANIM.listIn(views[name], name === "read" ? ".chap" : ".citem");
      }, ANIM.DUR + 40);
    }
  }

  $$(".mode").forEach(function (b) {
    b.addEventListener("click", function () { setMode(b.dataset.mode); });
  });
  $$(".navitem[data-mode]").forEach(function (b) {
    b.addEventListener("click", function () { setMode(b.dataset.mode); });
  });
  $$(".navsub").forEach(function (b) {
    b.addEventListener("click", function () { setMode(b.dataset.open || "daily"); });
  });

  /* ---------------------------------------------------------- 侧栏折叠 */
  function toggleRail() {
    shell.classList.toggle("compact");
    var folded = shell.classList.contains("compact");
    $("#railfold").title = (folded ? "展开侧栏" : "收起侧栏") + " (Ctrl+B)";
  }
  $("#railfold").addEventListener("click", toggleRail);

  /* ---------------------------------------------------------- 文件组 */
  var filesOpen = true;
  $("#btnFiles").classList.add("on");
  $("#btnFiles").addEventListener("click", function () {
    filesOpen = !filesOpen;
    this.classList.toggle("on", filesOpen);
    ANIM.collapse($("#files"), filesOpen, filesOpen ? 180 : 120);
  });

  /* ---------------------------------------------------------- 主题 */
  $("#btnTheme").addEventListener("click", function () {
    document.body.classList.toggle("dark");
    var dark = document.body.classList.contains("dark");
    this.querySelector(".ico").textContent = dark ? "☾" : "☀";
  });

  /* ---------------------------------------------------------- 浮条 */
  var dock = $("#dock");
  $("#btnDock").addEventListener("click", function () {
    if (dock.hidden) ANIM.dockIn(dock);
    else ANIM.dockOut(dock);
  });
  $("#dockClose").addEventListener("click", function () { ANIM.dockOut(dock); });

  /* ---------------------------------------------------------- 章节点击演示 */
  $$("#readTree .chap").forEach(function (b) {
    b.addEventListener("click", function () {
      $$("#readTree .chap").forEach(function (x) { x.classList.remove("cur"); });
      b.classList.add("cur");
      $("#wintitle").textContent = "阅读 · " + b.textContent.replace(/^✓\s*/, "");
    });
  });
  $$("#serialList .citem").forEach(function (b) {
    b.addEventListener("click", function () {
      $$("#serialList .citem").forEach(function (x) { x.classList.remove("cur"); });
      b.classList.add("cur");
      $("#wintitle").textContent = "连载 · " + b.querySelector(".ct").textContent;
    });
  });

  /* ---------------------------------------------------------- 快捷键 */
  document.addEventListener("keydown", function (e) {
    var k = (e.key || "").toLowerCase();

    if (e.ctrlKey && !e.shiftKey && k === "b") {
      e.preventDefault(); toggleRail(); return;
    }
    /* Ctrl+Shift+M：关/开全部动效（和 Qt 版同一个调试开关） */
    if (e.ctrlKey && e.shiftKey && k === "m") {
      e.preventDefault();
      var off = !document.body.classList.contains("no-anim");
      ANIM.setReduce(off);
      return;
    }
    if (e.ctrlKey && ["1", "2", "3"].indexOf(e.key) >= 0) {
      e.preventDefault();
      setMode(["daily", "read", "serial"][Number(e.key) - 1]);
    }
  });

  /* ---------------------------------------------------------- 状态栏时钟 */
  function clock() {
    var d = new Date();
    $("#stRight").textContent =
      ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
  }
  clock();
  setInterval(clock, 30000);

  /* 首屏：日常模式的标签与正文淡入一次（列表错落留给阅读/连载模式） */
  if (!ANIM.reduced()) {
    $$("#view-daily .tab, #view-daily .doc-p").forEach(function (el, i) {
      el.style.opacity = "0";
      el.style.transform = "translateY(8px)";
      setTimeout(function () {
        el.style.transition = "opacity 240ms cubic-bezier(.16,1,.3,1), transform 240ms cubic-bezier(.16,1,.3,1)";
        el.style.opacity = "";
        el.style.transform = "";
        setTimeout(function () { el.style.transition = ""; }, 300);
      }, 40 * i);
    });
  }
})();
