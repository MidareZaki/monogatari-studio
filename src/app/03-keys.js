  /* ---------------------------------------------------------- 快捷键 */
  /* 全局 Esc：先关查找栏，再关弹层与抽屉 */
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    /* 叠层栈：只关最上层（z-index 最高；同层取 DOM 靠后的那个） */
    if (window.menuIsOpen && menuIsOpen()) return;   /* 菜单由 util.js 自己处理 */
    var cmdMask = $("#cmdPalMask");
    if (cmdMask && !cmdMask.hidden) {
      if (typeof window.closeCommandPalette === "function") window.closeCommandPalette();
      e.preventDefault();
      return;
    }
    var lbEl = $("#imgLightbox");
    if (lbEl && !lbEl.hidden) {
      if (typeof closeImageLightbox === "function") closeImageLightbox();
      e.preventDefault();
      return;
    }
    var handled = false;
    var layers = $$(".modal:not([hidden]), .sidedrawer:not([hidden]), #readerDrawer:not([hidden]), #readTypoPop:not([hidden])");
    if (layers.length) {
      var top = layers[0], topZ = -1;
      layers.forEach(function (el) {
        var z = parseInt(getComputedStyle(el).zIndex, 10);
        if (!isFinite(z)) z = 0;
        if (z >= topZ) { topZ = z; top = el; }
      });
      if (top.id === "onboardModal") {
        if (typeof finishOnboarding === "function") finishOnboarding("", "");
      } else if (top.id === "guideModal") {
        if (typeof closeGuide === "function") closeGuide(); else top.hidden = true;
      } else if (top.id === "confirmPrompt") {
        var cfCancel = $("#cfCancel"); if (cfCancel) cfCancel.click(); else top.hidden = true;
      } else if (top.id === "textPrompt") {
        var tpCancel = $("#tpCancel"); if (tpCancel) tpCancel.click(); else top.hidden = true;
      } else if (top.id === "lgRelModal") {
        if (window.WSLore && typeof window.WSLore.closeRelDialog === "function") window.WSLore.closeRelDialog(); else top.hidden = true;
      } else if (top.id === "pubLinkModal") {
        if (typeof closePubLinkModal === "function") closePubLinkModal(); else top.hidden = true;
      } else if (top.id === "defaultDirModal") {
        if (typeof dismissDefaultDir === "function") dismissDefaultDir(); else top.hidden = true;
      } else if (top.id === "readerDrawer") {
        if (typeof closeDrawer === "function") closeDrawer(); else top.hidden = true;
      } else if (top.classList.contains("sidedrawer")) {
        closeSideDrawer();
      } else {
        top.hidden = true;
      }
      e.preventDefault();
      return;
    }
    if (findbar && !findbar.hidden) {
      closeFind();
      handled = true;
    }
    if (settingsOpen) {
      closeSettings();
      handled = true;
    }
    if (trashPageOpen) {
      closeTrashPage();
      handled = true;
    }
    if (document.body.classList.contains("pure-read")) {
      setPureRead(false);
      handled = true;
    }
    /* 辅助区放在其他浮层之后：设置页 / 回收站开着时 Esc 先关它们，再按一次才收辅助区 */
    if (!handled && typeof assistIsOpen === "function" && assistIsOpen()) {
      assistClose();
      handled = true;
    }
    if (handled) e.preventDefault();
  });

  document.addEventListener("keydown", function (e) {
    var k = (e.key || "").toLowerCase();

    if (e.ctrlKey && !e.shiftKey && !e.altKey && k === "p") {
      e.preventDefault();
      if (typeof window.toggleCommandPalette === "function") window.toggleCommandPalette();
      return;
    }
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
      setMode(["read", "daily", "serial"][Number(e.key) - 1]);
    }
  });

  /* ---------------------------------------------------------- 状态栏日期与时钟 */
  function clock() {
    var d = new Date();
    $("#stRight").textContent =
      ("0" + (d.getMonth() + 1)).slice(-2) + "/" + ("0" + d.getDate()).slice(-2) + " " +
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

