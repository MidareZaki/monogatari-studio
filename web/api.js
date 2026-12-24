/* ============================================================================
   api.js —— 本地后端（app.py 的 /api）薄封装
   浏览器直接打开 file:// 时没有这个服务，WSAPI.available 会保持 false，
   页面自动退回 localStorage 模式，不会报错。
   ============================================================================ */
(function () {
  "use strict";

  function getToken() {
    var m = document.querySelector('meta[name="ws-token"]');
    return m ? (m.getAttribute("content") || "") : "";
  }

  function req(path, opt) {
    var tok = getToken();
    var opts = opt ? Object.assign({}, opt) : {};
    if (tok) {
      opts.headers = Object.assign({}, opts.headers || {}, { "X-WS-Token": tok });
    }
    return fetch(path, opts).then(function (r) {
      if (!r.ok) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          throw new Error((j && j.error) || ("HTTP " + r.status));
        });
      }
      return r.json();
    });
  }

  window.WSAPI = {
    available: false,

    health: function () {
      return req("/api/health");
    },

    /* 系统字体列表（设置里的写作 / 阅读字体选择器） */
    listFonts: function (force) {
      return req("/api/fonts" + (force ? "?force=1" : ""));
    },

    /* 读主稿：{ ok, path, name, encoding, size, mtime, chars, text } */
    doc: function (path) {
      return req("/api/doc" + (path ? "?path=" + encodeURIComponent(path) : ""));
    },

    /* 保存：原子写 + 保存前自动备份 */
    save: function (path, text) {
      return req("/api/save", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({ path: path, text: text })
      });
    },

    /* 另存为：写到用户选定的绝对路径（不受允许目录限制） */
    saveas: function (path, text) {
      return req("/api/saveas", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({ path: path, text: text })
      });
    },

    /* 历史快照：列出 / 读取某一份 */
    history: function () {
      return req("/api/history");
    },

    historyContent: function (name) {
      return req("/api/history/content?name=" + encodeURIComponent(name));
    },

    /* 书库：列表 / 导入 / 读章节 / 进度 */
    library: function () {
      return req("/api/library");
    },

    readHistory: function () {
      return req("/api/readhistory");
    },

    readHistoryAdd: function (entry) {
      return req("/api/readhistory", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify(entry || {})
      });
    },

    importTxt: function (path) {
      return req("/api/import", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({ path: path })
      });
    },

    /* 书库正文搜索（只读登记过的书）；current 传当前正在读的书，会被优先扫描 */
    searchLibrary: function (q, current) {
      return req("/api/library/search?q=" + encodeURIComponent(q) +
        (current ? "&current=" + encodeURIComponent(current) : ""));
    },

    /* 「打开方式」转交的文件：前端轮询这个接口 */
    openFile: function () {
      return req("/api/openfile");
    },

    book: function (path, i) {
      return req("/api/book?path=" + encodeURIComponent(path) + "&i=" + (i || 0));
    },

    /* EPUB 阅读：元数据 + 目录 + 指定章节的净化 HTML（i 为章节序号） */
    epub: function (path, i) {
      return req("/api/epub?path=" + encodeURIComponent(path) + "&i=" + (i || 0));
    },

    /* 书库管理：改显示名 / 移出书库（都不动磁盘上的 txt） */
    libraryRename: function (id, title, path) {
      return req("/api/library/rename", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({ id: id, title: title, path: path })
      });
    },

    libraryRemove: function (id, path) {
      return req("/api/library/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({ id: id, path: path })
      });
    },

    /* 书卡封面：src 为空表示恢复默认文字封面 */
    libraryCover: function (id, src, path) {
      return req("/api/library/cover", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({ id: id, src: src || "", path: path })
      });
    },

    /* 喜欢 / 取消喜欢（只写书库登记） */
    libraryFavorite: function (id, favorite, path) {
      return req("/api/library/favorite", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({ id: id, favorite: !!favorite, path: path })
      });
    },

    /* 标签：整组覆盖 */
    libraryTags: function (id, tags, path) {
      return req("/api/library/tags", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({ id: id, tags: tags || [], path: path })
      });
    },

    /* 批注 */
    libraryNote: function (id, note, path) {
      return req("/api/library/note", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({ id: id, note: note || "", path: path })
      });
    },

    progress: function (path, chap, ratio, marks) {
      return req("/api/book/progress", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({ path: path, chap: chap, ratio: ratio, bookmarks: marks })
      });
    },

    /* 连载项目 */
    projects: function () {
      return req("/api/projects");
    },

    createProject: function (title, goal, loreWorkId) {
      var body = { title: title, goal: goal };
      if (loreWorkId) body.loreWorkId = loreWorkId;
      return req("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify(body)
      });
    },

    projectImport: function (path, title) {
      var body = { path: path };
      if (title) body.title = title;
      return req("/api/project/import", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify(body)
      });
    },

    projectBind: function (dir, loreWorkId) {
      return req("/api/project/bind", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({ dir: dir, loreWorkId: loreWorkId || "" })
      });
    },

    loreAppearances: function (name) {
      return req("/api/lore/appearances?name=" + encodeURIComponent(name || ""));
    },

    globalSearch: function (q) {
      return req("/api/globalsearch?q=" + encodeURIComponent(q || ""));
    },

    project: function (dir, i) {
      var url = "/api/project?dir=" + encodeURIComponent(dir);
      if (i != null) url += "&i=" + i;      /* 不传 i 时由后端返回上次编辑的章节 */
      return req(url);
    },

    saveChapter: function (dir, index, text, styles) {
      var body = { dir: dir, index: index, text: text };
      if (Array.isArray(styles)) body.styles = styles;
      return req("/api/project/chapter", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify(body)
      });
    },

    projectAppend: function (dir, name, volume) {
      /* 只有明确给了卷名才带 volume 字段：后端据此区分「没指定（继承最后一卷）」
         和「显式空串（故意未分卷）」。写成 volume || "" 会把两者混成一谈。 */
      var body = { dir: dir, name: name };
      if (volume !== undefined && volume !== null) body.volume = volume;
      return req("/api/project/append", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify(body)
      });
    },

    projectRename: function (dir, index, name) {
      return req("/api/project/rename", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({ dir: dir, index: index, name: name })
      });
    },

    projectDelete: function (dir, index) {
      return req("/api/project/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({ dir: dir, index: index })
      });
    },

    projectRemove: function (dir) {
      return req("/api/project/remove", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({ dir: dir })
      });
    },

    projectTrash: function (dir) {
      return req("/api/project/trash?dir=" + encodeURIComponent(dir));
    },

    projectTrashRestore: function (dir, file) {
      return req("/api/project/trash/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({ dir: dir, file: file })
      });
    },

    projectTrashPurge: function (dir, file, all) {
      return req("/api/project/trash/purge", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({ dir: dir, file: file || "", all: !!all })
      });
    },

    projectMove: function (dir, index, delta) {
      return req("/api/project/move", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({ dir: dir, index: index, delta: delta })
      });
    },

    /* 拖拽排序：把 from 位置的章节放到 to 位置 */
    projectMoveTo: function (dir, from, to) {
      return req("/api/project/move", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({ dir: dir, from: from, to: to })
      });
    },

    /* 连载项目封面：src 为空表示恢复默认文字封面 */
    setProjectCover: function (dir, src) {
      return req("/api/project/cover", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({ dir: dir, src: src || "" })
      });
    },

    /* 导出：index 省略为整本；opts 可带 mode/path 表示覆盖上次导出 */
    exportBook: function (dir, index, opts) {
      var body = { dir: dir, index: index };
      if (opts && opts.mode) body.mode = opts.mode;
      if (opts && opts.path) body.path = opts.path;
      if (opts && opts.format) body.format = opts.format;
      return req("/api/export", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify(body)
      });
    },

    /* 导出 EPUB：index 省略为整本 */
    exportEpub: function (dir, index, opts) {
      var body = { dir: dir };
      if (index !== undefined && index !== null) body.index = index;
      if (opts && opts.loreAppendix) body.loreAppendix = true;
      return req("/api/export/epub", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify(body)
      });
    },

    /* 导出长图：前端 canvas 生成 PNG dataURL，后端落盘 */
    exportImage: function (name, dataUrl) {
      return req("/api/export/image", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({ name: name, data: dataUrl })
      });
    },

    settings: function () {
      return req("/api/settings");
    },

    stats: function () {
      return req("/api/stats");
    },

    saveSettings: function (settings) {
      return req("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({ settings: settings })
      });
    },

    /* 自定义配色主题：读取 / 保存 / 删除 / 导入（data/themes.json） */
    themesGet: function () {
      return req("/api/themes");
    },

    themeSave: function (theme) {
      return req("/api/themes", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({ theme: theme })
      });
    },

    themeDelete: function (id) {
      return req("/api/themes/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({ id: id })
      });
    },

    themesImport: function (themes) {
      return req("/api/themes/import", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({ themes: themes })
      });
    },

    lore: function () {
      return req("/api/lore");
    },

    saveLore: function (lore) {
      return req("/api/lore", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({ lore: lore })
      });
    },

    exportLore: function (format) {
      return req("/api/lore/export", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({ format: format || "json" })
      });
    },

    importLore: function (data, mode) {
      return req("/api/lore/import", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({ data: data, mode: mode || "merge" })
      });
    },

    /* 音乐：列表 / 状态 / 控制 */
    music: function () {
      return req("/api/music");
    },

    musicState: function () {
      return req("/api/music/state");
    },

    /* 音乐播放偏好（上次听到哪首 / 模式 / 音量 / 位置），后端独立存一份 */
    musicPrefs: function () {
      return req("/api/music/prefs");
    },

    saveMusicPrefs: function (prefs) {
      return req("/api/music/prefs", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({ prefs: prefs })
      });
    },

    openFolder: function (what) {
      return req("/api/openfolder", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify(what ? { what: what } : {})
      });
    },

    backupAll: function () {
      return req("/api/backup/all", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: "{}"
      });
    },

    backupRestore: function (path) {
      return req("/api/backup/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({ path: path })
      });
    },

    selfcheck: function () {
      return req("/api/selfcheck");
    },

    musicControl: function (body) {
      return req("/api/music", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify(body)
      });
    }
  };
})();
