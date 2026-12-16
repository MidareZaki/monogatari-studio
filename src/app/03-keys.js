  /* ---------------------------------------------------------- 快捷键 */
  /* 全局 Esc：先关查找栏，再关弹层与抽屉 */
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    var handled = false;
    ["#helpModal", "#textPrompt", "#projectDialog", "#importModal", "#trashModal", "#diffModal", "#typoModal", "#readTypoPop", "#loreFocusModal"].forEach(function (sel) {
      var el = $(sel);
      if (el && !el.hidden) { el.hidden = true; handled = true; }
    });
    if (findbar && !findbar.hidden) {
      closeFind();
      handled = true;
    }
    if (settingsOpen) {
      closeSettings();
      handled = true;
    }
    var hd = $("#historyDrawer");
    if (hd && !hd.hidden) { closeSideDrawer(); handled = true; }
    if (document.body.classList.contains("pure-read")) {
      setPureRead(false);
      handled = true;
    }
    if (handled) e.preventDefault();
  });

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

  /* 鼠标点击后主动 blur：桌面应用不需要点击残留焦点环；键盘 Tab 仍保留焦点 */
  document.addEventListener("click", function (e) {
    if (e.detail > 0 && e.target && e.target.closest) {
      var b = e.target.closest("button");
      if (b) b.blur();
    }
  });

