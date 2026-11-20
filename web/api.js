/* ============================================================================
   api.js —— 本地后端（app.py 的 /api）薄封装
   浏览器直接打开 file:// 时没有这个服务，WSAPI.available 会保持 false，
   页面自动退回 localStorage 模式，不会报错。
   ============================================================================ */
(function () {
  "use strict";

  function req(path, opt) {
    return fetch(path, opt).then(function (r) {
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

    importTxt: function (path) {
      return req("/api/import", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({ path: path })
      });
    },

    /* 「打开方式」转交的文件：前端轮询这个接口 */
    openFile: function () {
      return req("/api/openfile");
    },

    book: function (path, i) {
      return req("/api/book?path=" + encodeURIComponent(path) + "&i=" + (i || 0));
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

    createProject: function (title, goal) {
      return req("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({ title: title, goal: goal })
      });
    },

    project: function (dir, i) {
      var url = "/api/project?dir=" + encodeURIComponent(dir);
      if (i != null) url += "&i=" + i;      /* 不传 i 时由后端返回上次编辑的章节 */
      return req(url);
    },

    saveChapter: function (dir, index, text) {
      return req("/api/project/chapter", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({ dir: dir, index: index, text: text })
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
      return req("/api/export", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify(body)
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

    openFolder: function () {
      return req("/api/openfolder", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: "{}"
      });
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
