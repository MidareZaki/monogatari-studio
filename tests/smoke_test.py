"""接口冒烟测试：在临时目录起一份隔离服务，把全部 HTTP 接口跑一遍。

不依赖 pytest，只用标准库：
    python -m unittest tests.smoke_test -v
    python tests/smoke_test.py          # 也可以直接跑

设计要点
- 程序（app.py + web/）会被复制到临时目录，data/ 也在临时目录里，
  因此**永远不会碰到真实的书库、设置与主稿**。
- 用 WS_MAIN_DOC / WS_PROJECTS / WS_EXPORTS / WS_MUSIC 指向临时路径。
- 测试方法按 01、02… 编号，保证 import → 书库 → 项目 → 导出的顺序依赖。
"""

import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.error
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_API_TOKEN = ""


def _fetch_token(base):
    import re
    with urllib.request.urlopen(base + "/index.html", timeout=10) as r:
        html = r.read().decode("utf-8", "replace")
    m = re.search(r'<meta\s+name="ws-token"\s+content="([^"]+)"', html)
    return m.group(1) if m else ""


def call(url, data=None, method=None, token=None):
    """发请求。data 为 dict 时按 JSON POST；返回 (状态码, JSON 或 bytes)。"""
    body = None
    headers = {}
    tok = _API_TOKEN if token is None else token
    if tok:
        headers["X-WS-Token"] = tok
    if data is not None:
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        headers["Content-Type"] = "application/json; charset=utf-8"
    req = urllib.request.Request(
        url, data=body, headers=headers,
        method=method or ("POST" if data is not None else "GET"),
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            raw, code = r.read(), r.getcode()
    except urllib.error.HTTPError as exc:
        raw, code = exc.read(), exc.code
    try:
        return code, json.loads(raw.decode("utf-8"))
    except Exception:
        return code, raw


class SmokeTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.mkdtemp(prefix="ws-smoke-")
        shutil.copy(os.path.join(ROOT, "app.py"), cls.tmp)
        shutil.copy(os.path.join(ROOT, "store.py"), cls.tmp)
        shutil.copy(os.path.join(ROOT, "exporter.py"), cls.tmp)
        shutil.copy(os.path.join(ROOT, "epub.py"), cls.tmp)
        for _rf in ("routes_daily.py", "routes_library.py", "routes_lore.py", "routes_misc.py", "routes_project.py", "routes_themes.py"):
            shutil.copy(os.path.join(ROOT, _rf), cls.tmp)
        shutil.copytree(os.path.join(ROOT, "web"), os.path.join(cls.tmp, "web"))

        cls.dir_data = os.path.join(cls.tmp, "data")
        cls.dir_music = os.path.join(cls.tmp, "music")
        cls.dir_projects = os.path.join(cls.tmp, "projects")
        cls.dir_exports = os.path.join(cls.tmp, "exports")
        for d in (cls.dir_data, cls.dir_music, cls.dir_projects, cls.dir_exports):
            os.makedirs(d, exist_ok=True)

        cls.main = os.path.join(cls.tmp, "main.txt")
        with open(cls.main, "w", encoding="utf-8") as f:
            f.write("序章\r\n第一章 起\r\n正文一\r\n第二章 承\r\n正文二\r\n")

        env = dict(os.environ)
        env.update({
            "WS_MAIN_DOC": cls.main,
            "WS_PROJECTS": cls.dir_projects,
            "WS_EXPORTS": cls.dir_exports,
            "WS_MUSIC": cls.dir_music,
        })
        cls.proc = subprocess.Popen(
            [sys.executable, "app.py", "--serve-only"],
            cwd=cls.tmp, env=env,
            stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
            text=True, encoding="utf-8", errors="replace",
        )

        cls.base = ""
        deadline = time.time() + 30
        while time.time() < deadline:
            line = cls.proc.stdout.readline()
            if not line:
                break
            s = line.strip()
            if s.startswith("http://"):
                cls.base = s.rstrip("/")
                break
        if not cls.base:
            cls.proc.kill()
            raise RuntimeError("服务没能在 30 秒内启动")
        global _API_TOKEN
        _API_TOKEN = _fetch_token(cls.base)

    @classmethod
    def tearDownClass(cls):
        try:
            cls.proc.terminate()
            cls.proc.wait(timeout=5)
        except Exception:
            cls.proc.kill()
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def url(self, _p, **qs):
        u = self.base + _p
        if qs:
            u += "?" + urllib.parse.urlencode(qs)
        return u

    # ---------------------------------------------------------------- 基础

    def test_01_health(self):
        code, j = call(self.url("/api/health"))
        self.assertEqual(code, 200)
        self.assertTrue(j["ok"])
        self.assertEqual(j["app"], "WritingStudio")

    def test_02_doc_read_and_save(self):
        code, j = call(self.url("/api/doc"))
        self.assertEqual(code, 200)
        self.assertTrue(j["ok"])
        self.assertIn("序章", j["text"])

        path = os.path.join(self.tmp, "main.txt")
        # 后端 read_text 会把 CRLF 归一成 \n，这里也用 \n，才能验证 skipped 分支
        code, j = call(self.url("/api/save"), {"path": path, "text": "序章 改\n第一章 起\n"})
        self.assertEqual(code, 200)
        self.assertTrue(j["ok"])
        self.assertFalse(j.get("skipped"))

        # 内容没变时应该 skipped，不写盘
        code, j = call(self.url("/api/save"), {"path": path, "text": "序章 改\n第一章 起\n"})
        self.assertTrue(j.get("skipped"), "内容相同应返回 skipped")

    def test_03_saveas(self):
        target = os.path.join(self.tmp, "out", "saveas.txt")
        os.makedirs(os.path.dirname(target), exist_ok=True)
        code, j = call(self.url("/api/saveas"), {"path": target, "text": "另存为内容"})
        self.assertEqual(code, 200)
        self.assertTrue(j["ok"])
        self.assertTrue(os.path.isfile(target))

        # 另存为过的路径，后续 save 应放行
        code, j = call(self.url("/api/save"), {"path": target, "text": "另存为内容2"})
        self.assertTrue(j["ok"], "另存为后的路径应可再次保存")

    def test_04_import_and_library(self):
        code, j = call(self.url("/api/import"), {"path": self.main})
        self.assertEqual(code, 200)
        self.assertTrue(j["ok"])
        SmokeTest.book = j["book"]
        self.assertGreaterEqual(self.book["chapters"], 2)

        code, lib = call(self.url("/api/library"))
        self.assertTrue(lib["ok"])
        titles = [b["title"] for b in lib["books"]]
        self.assertIn(self.book["title"], titles)

        code, j = call(self.url("/api/book", path=self.main, i=0))
        self.assertEqual(code, 200)
        self.assertTrue(j["ok"])
        self.assertTrue(j["titles"])

    def test_05_library_meta(self):
        bid = SmokeTest.book["id"]
        path = SmokeTest.book["path"]

        code, j = call(self.url("/api/library/tags"), {"id": bid, "tags": ["喜欢", "奇幻"], "path": path})
        self.assertTrue(j["ok"])
        self.assertEqual(j["tags"], ["喜欢", "奇幻"])

        code, j = call(self.url("/api/library/note"), {"id": bid, "note": "测试批注", "path": path})
        self.assertTrue(j["ok"])
        self.assertEqual(j["note"], "测试批注")

        code, j = call(self.url("/api/library/favorite"), {"id": bid, "favorite": False, "path": path})
        self.assertTrue(j["ok"])

        code, j = call(self.url("/api/library/rename"), {"id": bid, "title": "改名后", "path": path})
        self.assertTrue(j["ok"])
        self.assertEqual(j["title"], "改名后")

        # 换封面：给一个不存在的图片应被拒绝
        code, j = call(self.url("/api/library/cover"), {"id": bid, "src": os.path.join(self.tmp, "nope.jpg")})
        self.assertFalse(j["ok"])

    def test_06_book_progress(self):
        code, j = call(self.url("/api/book/progress"), {"path": self.main, "chap": 1, "ratio": 0.5})
        self.assertEqual(code, 200)
        self.assertTrue(j["ok"])

        code, lib = call(self.url("/api/library"))
        hit = [b for b in lib["books"] if b["path"] == self.main][0]
        self.assertEqual(hit["progress"]["chap"], 1)

    def test_07_project_lifecycle(self):
        code, j = call(self.url("/api/projects"), {"name": "冒烟项目"})
        self.assertTrue(j["ok"], j)
        pdir = j["dir"]
        self.assertTrue(os.path.isdir(pdir))
        # 新建项目自带一个占位章节
        self.assertEqual(len(j["project"]["chapters"]), 1)

        code, j = call(self.url("/api/project/append"), {"dir": pdir, "name": "第一章 甲"})
        self.assertTrue(j["ok"])
        self.assertEqual(len(j["chapters"]), 2)
        self.assertIn("第一章 甲", j["chapters"])

        code, j = call(self.url("/api/project/append"), {"dir": pdir, "name": "第一章 乙", "volume": "第二卷"})
        self.assertTrue(j["ok"])
        self.assertEqual(len(j["chapters"]), 3)
        self.assertEqual(j["volumes"][-1], "第二卷")

        idx = j["chapters"].index("第一章 乙")
        code, j = call(self.url("/api/project/chapter"), {"dir": pdir, "index": idx, "text": "乙的正文"})
        self.assertTrue(j["ok"])

        code, j = call(self.url("/api/project", dir=pdir))
        self.assertTrue(j["ok"])
        self.assertEqual(j["index"], idx, "不带 i 时应回到 lastIndex 那一章")
        self.assertEqual(j["title"], "第一章 乙")

        # 拖到任意位置：把这一章移到最前面
        code, j = call(self.url("/api/project/move"), {"dir": pdir, "from": idx, "to": 0})
        self.assertTrue(j["ok"])
        self.assertEqual(j["chapters"][0], "第一章 乙")

        # 改名
        code, j = call(self.url("/api/project/rename"), {"dir": pdir, "index": 0, "name": "改名章"})
        self.assertTrue(j["ok"])

        # 放进回收站（不真删文件）：回收目录在项目根下
        code, j = call(self.url("/api/project/delete"), {"dir": pdir, "index": 1})
        self.assertTrue(j["ok"])
        self.assertTrue(os.path.isdir(os.path.join(pdir, "回收")))
        self.assertEqual(len(j["chapters"]), 2)

        self.pdir = pdir

    def test_07b_project_remove(self):
        code, j = call(self.url("/api/projects"), {"name": "待删项目"})
        self.assertTrue(j["ok"], j)
        pdir = j["dir"]
        self.assertTrue(os.path.isdir(pdir))
        # 不是项目库里的路径不让删
        code, j = call(self.url("/api/project/remove"), {"dir": self.tmp})
        self.assertFalse(j.get("ok"))
        self.assertTrue(os.path.isdir(pdir))
        # 正常删除：整个项目文件夹都没了
        code, j = call(self.url("/api/project/remove"), {"dir": pdir})
        self.assertTrue(j.get("ok"), j)
        self.assertFalse(os.path.exists(pdir))

    def test_08_project_import_and_export(self):
        src = os.path.join(self.tmp, "import-src.txt")
        with open(src, "w", encoding="utf-8") as f:
            f.write("第一卷\r\n第一章 起\r\n正文一\r\n第二章 承\r\n正文二\r\n")
        code, j = call(self.url("/api/project/import"), {"path": src, "name": "导入项目", "volume": "第一卷"})
        self.assertTrue(j["ok"], j)
        pdir = j.get("dir") or j.get("project")

        code, j = call(self.url("/api/export"), {"dir": pdir, "index": -1})
        self.assertTrue(j["ok"])
        self.assertFalse(j["overwritten"])
        exported = j["path"]
        self.assertTrue(os.path.isfile(exported))

        # 覆盖上次导出
        code, j = call(self.url("/api/export"), {"dir": pdir, "index": -1, "mode": "overwrite", "path": exported})
        self.assertTrue(j["ok"])
        self.assertTrue(j["overwritten"])

        # 越界的覆盖路径应回落成新文件，而不是写到外面
        outside = os.path.join(self.tmp, "hijack.txt")
        code, j = call(self.url("/api/export"), {"dir": pdir, "index": -1, "mode": "overwrite", "path": outside})
        self.assertFalse(os.path.isfile(outside), "不该写到导出目录之外")

    def test_09_settings(self):
        payload = {"settings": {"theme": "teal", "uiZoom": 110, "libCardSize": 200, "lineWidth": 50}}
        code, j = call(self.url("/api/settings"), payload)
        self.assertTrue(j["ok"])

        code, j = call(self.url("/api/settings"))
        self.assertEqual(j["settings"]["theme"], "teal")
        self.assertEqual(j["settings"]["libCardSize"], 200)

        # 非对象应被拒绝
        code, j = call(self.url("/api/settings"), {"settings": "not-an-object"})
        self.assertFalse(j["ok"])

    def test_10_stats(self):
        code, j = call(self.url("/api/stats"))
        self.assertEqual(code, 200)
        self.assertTrue(j["ok"])
        self.assertIn("today", j["stats"])
        self.assertEqual(len(j["stats"]["last7"]), 7)

    def test_11_music(self):
        code, j = call(self.url("/api/music"))
        self.assertTrue(j["ok"])
        self.assertEqual(j["items"], [], "空音乐目录应返回空列表")

        code, j = call(self.url("/api/music/state"))
        self.assertTrue(j["ok"])
        self.assertFalse(j["state"]["playing"])

        # 播放不存在的文件要报错，而不是静默
        code, j = call(self.url("/api/music"), {"action": "play", "path": os.path.join(self.dir_music, "nope.mp3")})
        self.assertFalse(j["ok"])

        # 不支持的动作
        code, j = call(self.url("/api/music"), {"action": "嗯"})
        self.assertFalse(j["ok"])

    def test_12_openfile(self):
        code, j = call(self.url("/api/openfile"))
        self.assertTrue(j["ok"])
        self.assertEqual(j["path"], "")

    def test_13_security(self):
        """白名单之外不能写；导入（只读源文件）不受限。"""
        evil = os.path.join(tempfile.gettempdir(), "ws-evil.txt")
        code, j = call(self.url("/api/save"), {"path": evil, "text": "x"})
        self.assertEqual(code, 403)
        self.assertFalse(j["ok"])

        # 越界的 doc 读取也应拒绝
        code, j = call(self.url("/api/doc", path=evil))
        self.assertEqual(code, 403)

    def test_14_history(self):
        code, j = call(self.url("/api/history"))
        self.assertEqual(code, 200)
        self.assertTrue(j["ok"])
        self.assertIn("items", j)

    def test_15_backup_rotation(self):
        """备份不能无限膨胀：同名文件留最近 20 份，总数兜底 300 份。"""
        backups = os.path.join(self.dir_data, "backups")
        # 每次先改文件再保存，保证内容确实变了（否则 /api/save 返回 skipped）
        for i in range(25):
            with open(self.main, "w", encoding="utf-8") as f:
                f.write("旧内容 %d\r\n" % i)
            code, j = call(self.url("/api/save"),
                           {"path": self.main, "text": "新内容 %d\r\n" % i})
            self.assertEqual(code, 200, j)
            self.assertFalse(j.get("skipped"), j)
        names = [fn for fn in os.listdir(backups) if fn.startswith("main.txt.")]
        self.assertLessEqual(len(names), 20, "同名备份没有轮转：%d 份" % len(names))
        self.assertGreaterEqual(len(names), 10, names)

        # 同一个文件在同一秒内连存两次也不能互相覆盖
        before = len([fn for fn in os.listdir(backups) if fn.startswith("main.txt.")])
        with open(self.main, "w", encoding="utf-8") as f:
            f.write("同一秒 A\r\n")
        call(self.url("/api/save"), {"path": self.main, "text": "同一秒 B\r\n"})
        with open(self.main, "w", encoding="utf-8") as f:
            f.write("同一秒 C\r\n")
        call(self.url("/api/save"), {"path": self.main, "text": "同一秒 D\r\n"})
        after = len([fn for fn in os.listdir(backups) if fn.startswith("main.txt.")])
        self.assertEqual(after, min(20, before + 2), (before, after))

        # 总量上限：造 320 份别的备份，再保存一次应被压回 300 以内
        for i in range(320):
            p = os.path.join(backups, "other-%03d.txt.20260101-000000-%06d.bak" % (i, i))
            with open(p, "w", encoding="utf-8") as f:
                f.write("x")
        with open(self.main, "w", encoding="utf-8") as f:
            f.write("触发清理\r\n")
        call(self.url("/api/save"), {"path": self.main, "text": "触发清理后\r\n"})
        total = len([fn for fn in os.listdir(backups) if fn.endswith(".bak")])
        self.assertLessEqual(total, 300, "总备份数没有上限：%d" % total)

    def test_16_library_search(self):
        """书库正文搜索：命中总数、章节归属、大小写、空词。"""
        p = os.path.join(self.tmp, "searchbook.txt")
        with open(p, "w", encoding="utf-8") as f:
            f.write("第一章 起\r\n风穿过树林，剑光一闪。\r\n"
                    "第二章 承\r\n又是一把剑，剑柄上刻着字。\r\n")
        code, j = call(self.url("/api/import"), {"path": p})
        self.assertTrue(j["ok"], j)

        code, j = call(self.url("/api/library/search", q="剑"))
        self.assertEqual(code, 200)
        self.assertTrue(j["ok"])
        self.assertEqual(j["total"], 3, j)
        self.assertEqual(len(j["items"]), 3)
        self.assertEqual(j["items"][0]["chapter"], "第一章 起")
        self.assertEqual(j["items"][0]["hit"], "剑")
        self.assertTrue(j["items"][0]["before"] or j["items"][0]["after"])
        self.assertIn("第二章 承", [it["chapter"] for it in j["items"]])

        # limit 生效
        code, j = call(self.url("/api/library/search", q="剑", limit=1))
        self.assertEqual(len(j["items"]), 1)
        self.assertEqual(j["total"], 3)

        # 空词不扫、不报错
        code, j = call(self.url("/api/library/search", q=""))
        self.assertEqual(j["total"], 0)
        self.assertEqual(j["items"], [])

        # 英文大小写无关
        p2 = os.path.join(self.tmp, "searchbook2.txt")
        with open(p2, "w", encoding="utf-8") as f:
            f.write("alpha Beta gamma\r\n")
        call(self.url("/api/import"), {"path": p2})
        code, j = call(self.url("/api/library/search", q="beta"))
        self.assertTrue(j["ok"])
        self.assertGreaterEqual(j["total"], 1)
        self.assertEqual(j["items"][0]["hit"], "Beta")

    def test_17_export_epub_and_image(self):
        """EPUB 结构与长图落盘：zip 头必须是 mimetype、特殊字符要转义。"""
        import zipfile as _zip
        code, j = call(self.url("/api/projects"), {"title": "导出测试项目"})
        self.assertTrue(j["ok"], j)
        pdir = j["dir"]
        call(self.url("/api/project/append"), {"dir": pdir, "name": "第一章 甲"})
        call(self.url("/api/project/append"), {"dir": pdir, "name": "第二章 乙"})
        code, j = call(self.url("/api/project", dir=pdir))
        chaps = j["chapters"]
        for i, name in enumerate(chaps):
            call(self.url("/api/project/chapter"),
                 {"dir": pdir, "index": i,
                  "text": "%s 的正文 & <测试>\r\n第二段。" % name})

        code, j = call(self.url("/api/export/epub"), {"dir": pdir})
        self.assertTrue(j["ok"], j)
        out = j["path"]
        self.assertTrue(os.path.isfile(out))
        self.assertTrue(out.lower().endswith(".epub"))
        self.assertGreater(j["chapters"], 0)
        with _zip.ZipFile(out) as z:
            names = z.namelist()
            self.assertEqual(names[0], "mimetype")
            self.assertEqual(z.getinfo("mimetype").compress_type, _zip.ZIP_STORED)
            self.assertEqual(z.read("mimetype"), b"application/epub+zip")
            for must in ("META-INF/container.xml", "OEBPS/content.opf",
                         "OEBPS/nav.xhtml", "OEBPS/toc.ncx", "OEBPS/style.css"):
                self.assertIn(must, names)
            opf = z.read("OEBPS/content.opf").decode("utf-8")
            self.assertIn("导出测试项目", opf)
            first = [n for n in names if n.startswith("OEBPS/ch")][0]
            body = z.read(first).decode("utf-8")
            self.assertIn("&amp;", body)
            self.assertIn("&lt;测试&gt;", body)

        code, j = call(self.url("/api/export/epub"), {"dir": pdir, "index": 0})
        self.assertTrue(j["ok"], j)
        self.assertEqual(j["chapters"], 1)

        code, j = call(self.url("/api/export/epub"),
                       {"dir": os.path.join(self.tmp, "nope")})
        self.assertEqual(code, 404)

        png = ("data:image/png;base64,"
               "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==")
        code, j = call(self.url("/api/export/image"), {"name": "测试长图", "data": png})
        self.assertTrue(j["ok"], j)
        self.assertTrue(os.path.isfile(j["path"]))
        with open(j["path"], "rb") as f:
            self.assertEqual(f.read(8), b"\x89PNG\r\n\x1a\n")

        code, j = call(self.url("/api/export/image"),
                       {"name": "x", "data": "data:text/plain;base64,aGk="})
        self.assertEqual(code, 400)
        code, j = call(self.url("/api/export/image"),
                       {"name": "x", "data": "data:image/png;base64,aGk="})
        self.assertEqual(code, 400)

    def test_18_unknown_post_route(self):
        """未知 POST 路由必须 404；/api/music 也只能写一次响应。

        曾经的 bug：`return` 和兜底 404 挤在同一行，导致 /api/music 在正常
        响应之后又写一个 404，前端拿到两个 JSON；同时未知路由反而不返回 404。
        """
        code, j = call(self.url("/api/nope"), {})
        self.assertEqual(code, 404)
        self.assertFalse(j["ok"])

        code, j = call(self.url("/api/music"), {})
        self.assertIn(code, (200, 400))
        self.assertIsInstance(j, dict)

    def test_19_book_cache(self):
        """同一本书连读走缓存；文件一改必须立刻读到新内容。"""
        p = os.path.join(self.tmp, "cachebook.txt")
        with open(p, "w", encoding="utf-8") as f:
            f.write("第一章 甲\r\n旧内容 A\r\n")
        call(self.url("/api/import"), {"path": p})

        code, a = call(self.url("/api/book", path=p, i=0))
        self.assertTrue(a["ok"], a)
        self.assertIn("旧内容 A", a["text"])
        code, b = call(self.url("/api/book", path=p, i=0))
        self.assertEqual(a["text"], b["text"])
        self.assertEqual(a["chars"], b["chars"])
        self.assertEqual(a["titles"], b["titles"])

        time.sleep(0.05)
        with open(p, "w", encoding="utf-8") as f:
            f.write("第一章 甲\r\n新内容 B\r\n")
        os.utime(p, None)
        code, c = call(self.url("/api/book", path=p, i=0))
        self.assertIn("新内容 B", c["text"])
        self.assertNotIn("旧内容 A", c["text"])

    def test_20_backup_snapshot_independent(self):
        """备份快照不能被后续保存改掉（硬链接与拷贝两种实现都必须满足）。"""
        backups = os.path.join(self.dir_data, "backups")
        with open(self.main, "w", encoding="utf-8") as f:
            f.write("第一版内容\r\n")
        before = set(os.listdir(backups))
        code, j = call(self.url("/api/save"),
                       {"path": self.main, "text": "第一版内容改\r\n"})
        self.assertTrue(j["ok"], j)
        # 用「保存后新增的那一份」定位快照：前面测试留下的同名文件很多，
        # 按文件名排序取最后一份并不可靠（prune 会删旧文件、同一微秒还可能加后缀）
        fresh = [fn for fn in os.listdir(backups)
                 if fn not in before and fn.startswith("main.txt.")]
        self.assertEqual(len(fresh), 1, fresh)
        snap = os.path.join(backups, fresh[0])
        with open(snap, "r", encoding="utf-8-sig") as f:
            self.assertIn("第一版内容", f.read())

        with open(self.main, "w", encoding="utf-8") as f:
            f.write("第二版\r\n")
        call(self.url("/api/save"), {"path": self.main, "text": "第二版改\r\n"})
        with open(snap, "r", encoding="utf-8-sig") as f:
            self.assertIn("第一版内容", f.read(), "旧快照被后续保存改掉了")

    def test_21_library_search_scope(self):
        """搜索回报扫描范围；传入 current 时那本书必须排第一。"""
        paths = []
        for k in range(4):
            p = os.path.join(self.tmp, "scope%d.txt" % k)
            with open(p, "w", encoding="utf-8") as f:
                f.write("第一章 起\r\nscope关键字 %d\r\n" % k)
            call(self.url("/api/import"), {"path": p})
            paths.append(p)
            time.sleep(0.02)

        code, j = call(self.url("/api/library/search", q="scope关键字", limit=10))
        self.assertTrue(j["ok"], j)
        self.assertEqual(j["total"], 4)
        self.assertGreaterEqual(j["books"], 4)
        self.assertEqual(j["scanned"], j["books"], j)
        self.assertFalse(j["truncated"])

        code, j = call(self.url("/api/library/search", q="scope关键字",
                                current=paths[0], limit=10))
        self.assertTrue(j["ok"], j)
        self.assertEqual(j["items"][0]["path"], paths[0],
                         "current 书没有优先扫描")

    def test_21b_library_search_two_groups(self):
        """limit 是每组上限：当前书命中再多，其他书的命中也排在前面那组之后。"""
        big = os.path.join(self.tmp, "bigcur.txt")
        with open(big, "w", encoding="utf-8") as f:
            f.write("第一章\r\n" + "\r\n".join("第%d句 潮汐" % i for i in range(8)) + "\r\n")
        other = os.path.join(self.tmp, "otherold.txt")
        with open(other, "w", encoding="utf-8") as f:
            f.write("第一章\r\n别处的潮汐\r\n")
        for p in (other, big):
            call(self.url("/api/import"), {"path": p})
            time.sleep(0.02)

        code, j = call(self.url("/api/library/search", q="潮汐", current=big, limit=3))
        self.assertTrue(j["ok"], j)
        self.assertEqual(j["curTotal"], 8, j)
        self.assertEqual(j["otherTotal"], 1, j)
        self.assertEqual(j["total"], 9, j)
        self.assertEqual(len(j["items"]), 4, j)          # 当前书 3 条 + 其他书 1 条
        self.assertEqual([it["cur"] for it in j["items"]], [True, True, True, False])
        self.assertTrue(all(it["path"] == big for it in j["items"][:3]))
        self.assertEqual(j["items"][-1]["path"], other)

        # 不传 current：回到单组上限，curTotal 为 0
        code, j = call(self.url("/api/library/search", q="潮汐", limit=3))
        self.assertTrue(j["ok"], j)
        self.assertEqual(j["curTotal"], 0, j)
        self.assertEqual(j["otherTotal"], 9, j)
        self.assertEqual(len(j["items"]), 3, j)

    def test_22_music_strip_id3(self):
        """带 ID3v2 标签的 mp3：MCI 回退会剥掉标签、只保留音频帧。"""
        import sys as _sys
        _sys.path.insert(0, self.tmp)
        try:
            import app as appmod
        finally:
            _sys.path.pop(0)

        p = os.path.join(self.dir_music, "tagged.mp3")
        frame = b"\xff\xfb\x90\x64" + b"\x00" * 400
        body = b"\x00" * 20
        id3 = b"ID3\x04\x00\x00" + bytes([0, 0, 0, len(body)]) + body
        with open(p, "wb") as f:
            f.write(id3 + frame)

        out = appmod._strip_id3_to_cache(p)
        self.assertTrue(out and os.path.isfile(out), out)
        with open(out, "rb") as f:
            self.assertEqual(f.read(), frame)

        # 第二次应直接命中缓存（同一路径）
        self.assertEqual(appmod._strip_id3_to_cache(p), out)

        # 没有 ID3 的文件：内容原样复制
        plain = os.path.join(self.dir_music, "plain.mp3")
        with open(plain, "wb") as f:
            f.write(frame)
        out2 = appmod._strip_id3_to_cache(plain)
        with open(out2, "rb") as f:
            self.assertEqual(f.read(), frame)

    def test_23_project_trash_restore_purge(self):
        """连载回收站：删除进回收、列表可读、还原回目录末尾、彻底删除清理。"""
        code, j = call(self.url("/api/projects"), {"name": "回收站测试书", "goal": 3000})
        self.assertTrue(j["ok"], j)
        pdir = j["dir"]

        code, j = call(self.url("/api/project/append"), {"dir": pdir, "name": "临时章"})
        self.assertTrue(j["ok"], j)
        idx = j["index"]

        code, j = call(self.url("/api/project/delete"), {"dir": pdir, "index": idx})
        self.assertTrue(j["ok"], j)

        code, j = call(self.url("/api/project/trash", dir=pdir))
        self.assertTrue(j["ok"], j)
        self.assertEqual(len(j["items"]), 1)
        fn = j["items"][0]["file"]

        code, j = call(self.url("/api/project/trash/restore"), {"dir": pdir, "file": fn})
        self.assertTrue(j["ok"], j)
        self.assertIn("临时章", j["chapters"])

        # 再删一次并彻底清空
        code, j = call(self.url("/api/project/delete"), {"dir": pdir, "index": j["index"]})
        self.assertTrue(j["ok"], j)
        code, j = call(self.url("/api/project/trash/purge"), {"dir": pdir, "all": True})
        self.assertTrue(j["ok"], j)
        code, j = call(self.url("/api/project/trash", dir=pdir))
        self.assertEqual(j["items"], [])

    def test_24_lore_crud_export_import(self):
        """设定集 v2 多作品：保存读取、导出 json/md、导入（合并/新建/替换）。"""
        lore = {
            "v": 2,
            "active": "w_a",
            "works": [
                {
                    "id": "w_a", "name": "第一本",
                    "characters": [{"id": "c1", "name": "顾清和", "alias": "行舟", "role": "主角",
                                    "faction": "格雷拉特家", "tags": ["魔法"], "summary": "转生者"}],
                    "entries": [{"id": "e1", "title": "无咏唱魔术", "category": "力量体系", "content": "幼年习得"}],
                    "outlines": [{"id": "o1", "volume": "第一卷", "title": "启程", "status": "writing",
                                  "foreshadow": "魔眼", "resolved": False}],
                    "relations": [],
                },
                {"id": "w_b", "name": "第二本", "characters": [], "entries": [], "outlines": [],
                 "relations": []},
            ],
        }
        code, j = call(self.url("/api/lore"), {"lore": lore})
        self.assertTrue(j["ok"], j)
        self.assertEqual(j["lore"]["v"], 2)
        self.assertEqual(len(j["lore"]["works"]), 2)
        self.assertEqual(j["lore"]["active"], "w_a")

        code, j = call(self.url("/api/lore"))
        self.assertTrue(j["ok"], j)
        self.assertEqual(len(j["lore"]["works"]), 2)
        cur = next(w for w in j["lore"]["works"] if w["id"] == "w_a")
        self.assertEqual(len(cur["characters"]), 1)

        code, j_exp = call(self.url("/api/lore/export"), {"format": "json"})
        self.assertTrue(j_exp["ok"] and os.path.isfile(j_exp["path"]), j_exp)
        with open(j_exp["path"], encoding="utf-8") as f:
            bundle = json.load(f)
        self.assertEqual(bundle.get("v"), 2)
        self.assertEqual(bundle["work"]["name"], "第一本")
        code, md_exp = call(self.url("/api/lore/export"), {"format": "md"})
        self.assertTrue(md_exp["ok"] and os.path.isfile(md_exp["path"]), md_exp)
        with open(md_exp["path"], encoding="utf-8-sig") as f:
            md = f.read()
        self.assertIn("第一本", md)
        self.assertIn("无咏唱魔术", md)

        # 合并导入到当前作品（w_a）
        inc = {"work": {"name": "外来", "characters": [{"id": "c2", "name": "沈知微", "role": "导师"}]}}
        code, j_imp = call(self.url("/api/lore/import"), {"data": inc, "mode": "merge"})
        self.assertTrue(j_imp["ok"], j_imp)
        cur = next(w for w in j_imp["lore"]["works"] if w["id"] == "w_a")
        self.assertEqual(len(cur["characters"]), 2)

        # 导入为新作品
        code, j_new = call(self.url("/api/lore/import"), {"data": inc, "mode": "new"})
        self.assertTrue(j_new["ok"], j_new)
        self.assertEqual(len(j_new["lore"]["works"]), 3)
        new_id = j_new["lore"]["active"]
        nw = next(w for w in j_new["lore"]["works"] if w["id"] == new_id)
        self.assertEqual(len(nw["characters"]), 1)

        # 切回 w_a 后替换当前作品
        doc = j_new["lore"]
        doc["active"] = "w_a"
        call(self.url("/api/lore"), {"lore": doc})
        inc2 = {"work": {"name": "改名后", "characters": [{"id": "c9", "name": "某人"}],
                         "entries": [], "outlines": [], "relations": []}}
        code, j_rep = call(self.url("/api/lore/import"), {"data": inc2, "mode": "replace"})
        self.assertTrue(j_rep["ok"], j_rep)
        cur = next(w for w in j_rep["lore"]["works"] if w["id"] == "w_a")
        self.assertEqual([c["name"] for c in cur["characters"]], ["某人"])
        self.assertEqual(cur["name"], "改名后")
        self.assertEqual(len(j_rep["lore"]["works"]), 3)

    def test_25_selfcheck(self):
        """一键自检：目录/主稿/项目/导出/备份/音乐/WebView2 各项齐备，health 带工作区路径。"""
        code, j = call(self.url("/api/selfcheck"))
        self.assertEqual(code, 200)
        self.assertTrue(j["ok"], j)
        items = j["items"]
        keys = [it["key"] for it in items]
        for k in ("data_dir", "workspace", "doc", "projects", "exports", "backup", "music", "webview"):
            self.assertIn(k, keys)
        for it in items:
            self.assertIn(it["status"], ("ok", "bad", "skip"))
            self.assertTrue(it["label"])
        code, h = call(self.url("/api/health"))
        self.assertTrue(h["ok"], h)
        self.assertIn("workspace", h)
        self.assertIn("data_dir", h)


    def test_26_lore_v1_migration(self):
        """旧 v1 lore.json（单本）自动迁移为 v2 第一本作品，不丢内容。"""
        p = os.path.join(self.dir_data, "lore.json")
        with open(p, "w", encoding="utf-8") as f:
            json.dump({"v": 1, "updated": "2026-01-01 10:00:00",
                       "characters": [{"id": "c1", "name": "旧角色"}],
                       "entries": [], "outlines": [], "relations": []}, f, ensure_ascii=False)
        code, j = call(self.url("/api/lore"))
        self.assertTrue(j["ok"], j)
        lore = j["lore"]
        self.assertEqual(lore["v"], 2)
        self.assertEqual(len(lore["works"]), 1)
        w = lore["works"][0]
        self.assertEqual(w["id"], lore["active"])
        self.assertEqual(w["characters"][0]["name"], "旧角色")
        self.assertEqual(w["name"], "我的第一部作品")


    def test_27_default_save_dir(self):
        """默认保存文件夹：设置后立即放行工作区外路径的 /api/save；清空后恢复拒绝；自检包含该项。"""
        d = os.path.join(self.tmp, "default-save")
        os.makedirs(d, exist_ok=True)
        target = os.path.join(d, "新稿.txt")
        code, j = call(self.url("/api/save"), {"path": target, "text": "旧"})
        self.assertEqual(code, 403, j)
        code, j = call(self.url("/api/settings"), {"settings": {"defaultSaveDir": d}})
        self.assertTrue(j.get("ok"), j)
        code, j = call(self.url("/api/save"), {"path": target, "text": "内容甲"})
        self.assertTrue(j.get("ok"), j)
        self.assertTrue(os.path.isfile(target))
        with open(target, encoding="utf-8") as f:
            self.assertIn("内容甲", f.read())
        code, sc = call(self.url("/api/selfcheck"))
        keys = [it["key"] for it in sc.get("items", [])]
        self.assertIn("default_save", keys)
        # 换成另一个目录后旧目录应重新被拒绝
        d2 = os.path.join(self.tmp, "default-save-2")
        os.makedirs(d2, exist_ok=True)
        call(self.url("/api/settings"), {"settings": {"defaultSaveDir": d2}})
        code, j = call(self.url("/api/save"), {"path": target, "text": "内容乙"})
        self.assertEqual(code, 403, j)


    def test_28_epub_library(self):
        """EPUB：导入、元数据/目录/章节、净化 HTML、插图资源、正文搜索、异常文件。"""
        import base64
        import zipfile

        png = base64.b64decode(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=")
        epub_path = os.path.join(self.tmp, "测试之书.epub")
        container = (
            '<?xml version="1.0" encoding="utf-8"?>'
            '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">'
            '<rootfiles><rootfile full-path="OEBPS/content.opf" '
            'media-type="application/oebps-package+xml"/></rootfiles></container>')
        opf = (
            '<?xml version="1.0" encoding="utf-8"?>'
            '<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bid">'
            '<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">'
            '<dc:identifier id="bid">urn:uuid:test</dc:identifier>'
            '<dc:title>测试之书</dc:title><dc:creator>测试作者</dc:creator>'
            '<dc:language>zh-CN</dc:language>'
            '<meta name="cover" content="cover-img"/>'
            '</metadata><manifest>'
            '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>'
            '<item id="cover-img" href="cover.png" media-type="image/png"/>'
            '<item id="pic" href="img/pic.png" media-type="image/png"/>'
            '<item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/>'
            '<item id="ch2" href="ch2.xhtml" media-type="application/xhtml+xml"/>'
            '</manifest><spine><itemref idref="ch1"/><itemref idref="ch2"/></spine></package>')
        nav = (
            '<?xml version="1.0" encoding="utf-8"?>'
            '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">'
            '<body><nav epub:type="toc"><ol>'
            '<li><a href="ch1.xhtml">第一章 开始</a></li>'
            '<li><a href="ch2.xhtml">第二章 继续</a></li>'
            '</ol></nav></body></html>')
        ch1 = (
            '<?xml version="1.0" encoding="utf-8"?>'
            '<html xmlns="http://www.w3.org/1999/xhtml"><body>'
            '<h1>第一章 开始</h1>'
            '<p>正文第一段 &amp; 符号</p>'
            '<script>window.__evil = 1;</script>'
            '<p onclick="alert(1)">危险属性文本</p>'
            '<img src="img/pic.png" alt="插图" onerror="alert(2)"/>'
            '<p><a href="ch2.xhtml">去第二章</a> '
            '<a href="https://example.com/x">外链</a> '
            '<a href="#fn1">脚注</a></p>'
            '<p id="fn1">脚注内容</p>'
            '</body></html>')
        ch2 = (
            '<?xml version="1.0" encoding="utf-8"?>'
            '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:xlink="http://www.w3.org/1999/xlink"><body>'
            '<div class="wrap"><header class="hdr"><h1>第二章 继续</h1><p>第二章正文</p>'
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1">'
            '<image xlink:href="img/pic.png" width="1" height="1"/></svg>'
            '</header></div></body></html>')
        with zipfile.ZipFile(epub_path, "w") as z:
            z.writestr("mimetype", "application/epub+zip", compress_type=zipfile.ZIP_STORED)
            z.writestr("META-INF/container.xml", container)
            z.writestr("OEBPS/content.opf", opf)
            z.writestr("OEBPS/nav.xhtml", nav)
            z.writestr("OEBPS/ch1.xhtml", ch1)
            z.writestr("OEBPS/ch2.xhtml", ch2)
            z.writestr("OEBPS/cover.png", png)
            z.writestr("OEBPS/img/pic.png", png)

        code, j = call(self.url("/api/import"), {"path": epub_path})
        self.assertTrue(j.get("ok"), j)
        self.assertEqual(j["book"]["format"], "epub")
        self.assertEqual(j["book"]["title"], "测试之书")
        self.assertEqual(j["book"]["author"], "测试作者")
        self.assertEqual(j["book"]["chapters"], 2)
        self.assertEqual(j["book"]["epub_cover"], "OEBPS/cover.png")
        self.assertEqual(j["titles"], ["第一章 开始", "第二章 继续"])

        code, lib = call(self.url("/api/library"))
        hit = [b for b in lib["books"] if b["path"] == epub_path]
        self.assertTrue(hit and hit[0]["format"] == "epub" and hit[0]["epub_cover"] == "OEBPS/cover.png", hit)

        code, j = call(self.url("/api/epub") + "?" + urllib.parse.urlencode({"path": epub_path, "i": 0}))
        self.assertTrue(j.get("ok"), j)
        self.assertEqual(j["book_title"], "测试之书")
        self.assertEqual(j["title"], "第一章 开始")
        self.assertEqual(j["titles"], ["第一章 开始", "第二章 继续"])
        self.assertEqual(len(j["toc"]), 2)
        self.assertEqual(j["toc"][1]["chapter"], 1)
        html = j["chapter_html"]
        self.assertIn("正文第一段", html)
        self.assertIn("危险属性文本", html)
        self.assertNotIn("<script", html.lower())
        self.assertNotIn("onclick", html.lower())
        self.assertNotIn("onerror", html.lower())
        self.assertNotIn("https://example.com", html)
        self.assertIn("/api/epub/asset?path=", html)
        self.assertIn('data-chapter="1"', html)
        self.assertIn('id="fn1"', html)
        self.assertNotIn("<h1>第一章 开始</h1>", html)      # 重复标题被去掉
        self.assertIn("脚注内容", j["chapter_text"])

        code, j2 = call(self.url("/api/epub") + "?" + urllib.parse.urlencode({"path": epub_path, "i": 1}))
        self.assertTrue(j2.get("ok"), j2)
        self.assertEqual(j2["title"], "第二章 继续")
        self.assertIn("第二章正文", j2["chapter_html"])
        # 真实 EPUB 常见：章标题嵌在开头 <div> 里 → 与章名相同的 h1 也要去掉
        self.assertNotIn("<h1>第二章 继续</h1>", j2["chapter_html"])
        # 真实 EPUB 常见：<svg><image xlink:href=.../></svg> 包插图 → 转成 <img>
        self.assertIn('/api/epub/asset?path=', j2["chapter_html"])
        self.assertIn("<img ", j2["chapter_html"])

        code, data = call(self.url("/api/epub/asset") + "?" + urllib.parse.urlencode(
            {"path": epub_path, "href": "OEBPS/img/pic.png"}))
        self.assertEqual(code, 200)
        self.assertTrue(isinstance(data, bytes) and data.startswith(b"\x89PNG"), type(data))

        code, bad = call(self.url("/api/epub/asset") + "?" + urllib.parse.urlencode(
            {"path": epub_path, "href": "../evil.png"}))
        self.assertNotEqual(code, 200, bad)
        code, bad2 = call(self.url("/api/epub/asset") + "?" + urllib.parse.urlencode(
            {"path": epub_path, "href": "OEBPS/content.opf"}))
        self.assertNotEqual(code, 200, bad2)

        # 书库全文搜索也能搜到 EPUB 章节
        code, sr = call(self.url("/api/library/search") + "?" + urllib.parse.urlencode({"q": "第二章正文"}))
        self.assertTrue(sr.get("ok"), sr)
        items = [it for it in sr.get("items", []) if it.get("path") == epub_path]
        self.assertTrue(items, sr)
        self.assertEqual(items[0]["index"], 1)
        self.assertEqual(items[0]["chapter"], "第二章 继续")

        # 真实书常见：多章共用同一个 <title> 且没有标题标签 → 回退成「第 N 章」，目录补齐
        dup_path = os.path.join(self.tmp, "无标题.epub")
        dup_opf = (
            '<?xml version="1.0" encoding="utf-8"?>'
            '<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bid">'
            '<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">'
            '<dc:identifier id="bid">urn:uuid:dup</dc:identifier>'
            '<dc:title>无标题书</dc:title><dc:creator>某作者</dc:creator></metadata>'
            '<manifest>'
            '<item id="a" href="a.xhtml" media-type="application/xhtml+xml"/>'
            '<item id="b" href="b.xhtml" media-type="application/xhtml+xml"/>'
            '</manifest><spine><itemref idref="a"/><itemref idref="b"/></spine></package>')
        dup_a = ('<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml">'
                 '<head><title>无标题书</title></head><body><p>甲章正文</p></body></html>')
        dup_b = ('<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml">'
                 '<head><title>无标题书</title></head><body><p>乙章正文</p></body></html>')
        with zipfile.ZipFile(dup_path, "w") as z:
            z.writestr("mimetype", "application/epub+zip", compress_type=zipfile.ZIP_STORED)
            z.writestr("META-INF/container.xml", container)
            z.writestr("OEBPS/content.opf", dup_opf)
            z.writestr("OEBPS/a.xhtml", dup_a)
            z.writestr("OEBPS/b.xhtml", dup_b)
        code, jdup = call(self.url("/api/import"), {"path": dup_path})
        self.assertTrue(jdup.get("ok"), jdup)
        self.assertEqual(jdup["titles"], ["第 1 章", "第 2 章"])
        code, jd = call(self.url("/api/epub") + "?" + urllib.parse.urlencode({"path": dup_path, "i": 0}))
        self.assertTrue(jd.get("ok"), jd)
        self.assertEqual(jd["titles"], ["第 1 章", "第 2 章"])
        self.assertEqual(len(jd["toc"]), 2)

        # 损坏的 EPUB：导入给出明确错误，不影响服务
        bad_path = os.path.join(self.tmp, "坏书.epub")
        with open(bad_path, "w", encoding="utf-8") as f:
            f.write("not a zip")
        code, err = call(self.url("/api/import"), {"path": bad_path})
        self.assertEqual(code, 400, err)
        self.assertFalse(err.get("ok"))
        self.assertTrue(err.get("error"))


    def test_29_stats_serial(self):
        """连载章节首次保存计入今日字数；关闭开关后不计；last7 带日期和字数。"""
        code, st0 = call(self.url("/api/stats"))
        before = int(st0["stats"]["today"])
        code, j = call(self.url("/api/projects"), {"title": "统计测试项目", "goal": 3000})
        self.assertTrue(j.get("ok"), j)
        d = j["dir"]
        text = "统计测试连载正文内容"
        code, j2 = call(self.url("/api/project/chapter"), {"dir": d, "index": 0, "text": text})
        self.assertTrue(j2.get("ok"), j2)
        code, st1 = call(self.url("/api/stats"))
        after = int(st1["stats"]["today"])
        self.assertEqual(after - before, len(text), (before, after))
        days = st1["stats"]["last7"]
        self.assertEqual(len(days), 7)
        self.assertTrue(all("date" in x and "chars" in x for x in days))
        self.assertGreaterEqual(int(days[-1]["chars"]), len(text))
        call(self.url("/api/settings"), {"settings": {"statsIncludeSerial": False}})
        code, j3 = call(self.url("/api/project/chapter"), {"dir": d, "index": 0, "text": text + "新增内容"})
        self.assertTrue(j3.get("ok"), j3)
        code, st2 = call(self.url("/api/stats"))
        self.assertEqual(int(st2["stats"]["today"]), after)
        call(self.url("/api/settings"), {"settings": {"statsIncludeSerial": True}})



    def test_30_backup_restore(self):
        """整库备份/恢复：zip 生成、覆盖恢复、自动安全备份、坏文件/路径穿越拒绝。"""
        call(self.url("/api/settings"), {"settings": {"workshopName": "备份原值", "statsIncludeSerial": True}})
        code, s0 = call(self.url("/api/settings"))
        old_name = (s0.get("settings") or {}).get("workshopName")
        self.assertEqual(old_name, "备份原值")
        code, j = call(self.url("/api/backup/all"), {})
        self.assertEqual(code, 200, j)
        self.assertTrue(j.get("ok"), j)
        zpath = j.get("path") or ""
        self.assertTrue(os.path.isfile(zpath), zpath)
        self.assertGreater(j.get("files", 0), 0)
        import zipfile
        with zipfile.ZipFile(zpath) as zf:
            names = zf.namelist()
            self.assertIn("settings.json", names)
            self.assertTrue(all(not n.startswith(("webview/", "exports/", "backups/")) for n in names), names[:8])
        call(self.url("/api/settings"), {"settings": {"workshopName": "备份测试改名"}})
        code, s1 = call(self.url("/api/settings"))
        self.assertEqual((s1.get("settings") or {}).get("workshopName"), "备份测试改名")
        code, r = call(self.url("/api/backup/restore"), {"path": zpath})
        self.assertEqual(code, 200, r)
        self.assertTrue(r.get("ok"), r)
        self.assertIn("settings.json", r.get("restored") or [])
        self.assertTrue(os.path.isfile(r.get("safety_backup") or ""))
        code, s2 = call(self.url("/api/settings"))
        self.assertEqual((s2.get("settings") or {}).get("workshopName"), old_name)
        # 坏路径 / 非 zip
        code, bad = call(self.url("/api/backup/restore"), {"path": os.path.join(self.tmp, "不存在.zip")})
        self.assertEqual(code, 400, bad)
        badzip = os.path.join(self.tmp, "坏备份.zip")
        with open(badzip, "wb") as f:
            f.write(b"not a zip")
        code, bad2 = call(self.url("/api/backup/restore"), {"path": badzip})
        self.assertEqual(code, 400, bad2)
        # zip 路径穿越拒绝
        evil = os.path.join(self.tmp, "evil.zip")
        with zipfile.ZipFile(evil, "w") as zf:
            zf.writestr("../escape.txt", "x")
        code, bad3 = call(self.url("/api/backup/restore"), {"path": evil})
        self.assertEqual(code, 400, bad3)

    def test_31_export_markdown_and_import(self):
        """TXT 拆章导入 + Markdown 导出 / 覆盖。"""
        src = os.path.join(self.tmp, "拆章导入测试.txt")
        with open(src, "w", encoding="utf-8") as f:
            f.write("第一章 初遇\n正文甲\n\n第二章 再会\n正文乙\n")
        code, j = call(self.url("/api/project/import"), {"path": src})
        self.assertEqual(code, 200, j)
        self.assertTrue(j.get("ok"), j)
        self.assertEqual(j.get("chapters"), 2)
        d = j.get("dir") or ""
        self.assertTrue(os.path.isdir(d), d)
        code, r = call(self.url("/api/export"), {"dir": d, "format": "md"})
        self.assertEqual(code, 200, r)
        self.assertTrue(r.get("ok"), r)
        mp = r.get("path") or ""
        self.assertTrue(mp.lower().endswith(".md"), mp)
        with open(mp, encoding="utf-8") as f:
            text = f.read()
        self.assertIn("# ", text)
        self.assertIn("## 第一章 初遇", text)
        self.assertIn("正文乙", text)
        code, r2 = call(self.url("/api/export"), {"dir": d, "format": "md", "mode": "overwrite", "path": mp})
        self.assertTrue(r2.get("overwritten"), r2)
        code, bad = call(self.url("/api/export"), {"dir": d, "format": "pdf"})
        self.assertEqual(code, 400, bad)

    def test_32_lore_trash_snapshots_roundtrip(self):
        """设定的回收站与里程碑快照字段随 lore.json 保存并读回。"""
        code, j = call(self.url("/api/lore"))
        self.assertTrue(j.get("ok"), j)
        doc = j["lore"]
        work = doc["works"][0]
        work["trash"] = [{"id": "t_test", "kind": "character", "deletedAt": "2026-01-01 10:00",
                          "item": {"id": "c_test", "name": "回收角色"}}]
        work["snapshots"] = [{"id": "sn_test", "name": "里程碑一", "time": "2026-01-01 10:05",
                              "data": {"characters": [], "entries": [], "outlines": [], "relations": []}}]
        code, saved = call(self.url("/api/lore"), {"lore": doc})
        self.assertEqual(code, 200, saved)
        self.assertTrue(saved.get("ok"), saved)
        code, j2 = call(self.url("/api/lore"))
        w2 = j2["lore"]["works"][0]
        self.assertEqual(len(w2.get("trash") or []), 1)
        self.assertEqual(w2["trash"][0]["item"]["name"], "回收角色")
        self.assertEqual(len(w2.get("snapshots") or []), 1)
        self.assertEqual(w2["snapshots"][0]["name"], "里程碑一")

    def test_33_json_fallback(self):
        """数据文件损坏时回退 data/backups 里能解析的最新 .bak（settings / lore）。"""
        code, _ = call(self.url("/api/settings"), {"settings": {"workshopName": "回退前工坊", "onboarded": True}})
        self.assertEqual(code, 200)
        code, _ = call(self.url("/api/settings"), {"settings": {"workshopName": "回退后工坊", "onboarded": True}})
        self.assertEqual(code, 200)
        bdir = os.path.join(self.dir_data, "backups")
        self.assertTrue([fn for fn in os.listdir(bdir) if fn.startswith("settings.json.")],
                        "写入 settings.json 前应留一份 .bak")
        with open(os.path.join(self.dir_data, "settings.json"), "w", encoding="utf-8") as f:
            f.write("{ 这不是合法 JSON")
        code, j = call(self.url("/api/settings"))
        self.assertEqual(code, 200)
        self.assertEqual(j["settings"].get("workshopName"), "回退前工坊", j["settings"])
        code, j = call(self.url("/api/selfcheck"))
        self.assertIn("fallback", [it.get("key") for it in j.get("items", [])])
        code, _ = call(self.url("/api/settings"), {"settings": {"workshopName": "物语工坊", "onboarded": True}})
        self.assertEqual(code, 200)

        # lore：改个名字保存一次（写前会把上一份留成 .bak）→ 破坏主文件 → 读回退到上一份
        code, j = call(self.url("/api/lore"))
        doc = j["lore"]
        old_name = doc["works"][0]["name"]
        doc["works"][0]["name"] = "回退测试作品"
        code, _ = call(self.url("/api/lore"), {"lore": doc})
        self.assertEqual(code, 200)
        with open(os.path.join(self.dir_data, "lore.json"), "w", encoding="utf-8") as f:
            f.write("{坏掉")
        code, j = call(self.url("/api/lore"))
        self.assertTrue(j.get("ok"))
        self.assertEqual(j["lore"]["works"][0]["name"], old_name)

    def test_34_fonts(self):
        """系统字体列表 /api/fonts：返回 ok + 字体数组，第二次走缓存。"""
        code, j = call(self.url("/api/fonts"))
        self.assertEqual(code, 200)
        self.assertTrue(j.get("ok"))
        fonts = j.get("fonts") or []
        self.assertIsInstance(fonts, list)
        self.assertGreaterEqual(len(fonts), 4, fonts[:10])
        self.assertTrue(all(isinstance(x, str) and x and not x.startswith("@") for x in fonts))
        code, j2 = call(self.url("/api/fonts"))
        self.assertEqual(code, 200)
        self.assertTrue(j2.get("cached"), j2)

    def test_35_export_docx(self):
        """导出 DOCX：最小 OOXML 包（Content_Types / rels / document / styles）。"""
        import zipfile as _zip
        src = os.path.join(self.tmp, "docx测试.txt")
        with open(src, "w", encoding="utf-8") as f:
            f.write("第一章 起笔\n春江潮水连海平\n\n海上明月共潮生\n第二章 续笔\n云想衣裳花想容\n")
        code, j = call(self.url("/api/project/import"), {"path": src})
        self.assertEqual(code, 200, j)
        d = j.get("dir") or ""
        code, r = call(self.url("/api/export"), {"dir": d, "format": "docx"})
        self.assertEqual(code, 200, r)
        self.assertTrue(r.get("ok"), r)
        p = r.get("path") or ""
        self.assertTrue(p.lower().endswith(".docx"), p)
        self.assertTrue(os.path.isfile(p))
        with _zip.ZipFile(p) as z:
            names = z.namelist()
            self.assertIn("[Content_Types].xml", names)
            self.assertIn("_rels/.rels", names)
            self.assertIn("word/document.xml", names)
            self.assertIn("word/styles.xml", names)
            self.assertIn("word/_rels/document.xml.rels", names)
            doc = z.read("word/document.xml").decode("utf-8")
        self.assertIn("docx测试", doc)
        self.assertIn("第一章 起笔", doc)
        self.assertIn("春江潮水连海平", doc)
        self.assertIn('w:val="Heading1"', doc)
        self.assertIn("w:firstLine=", doc)
        code, r2 = call(self.url("/api/export"), {"dir": d, "format": "docx", "index": 0})
        self.assertEqual(code, 200, r2)
        self.assertTrue(r2.get("ok"), r2)
        code, r3 = call(self.url("/api/export"), {"dir": d, "format": "docx", "mode": "overwrite", "path": p})
        self.assertTrue(r3.get("overwritten"), r3)

    def test_36_custom_themes(self):
        """自定义配色主题：空 → 保存 → 读取 → 更新 → 校验拒绝 → 导入 → 删除。"""
        code, j = call(self.url("/api/themes"))
        self.assertEqual(code, 200, j)
        self.assertTrue(j["ok"], j)
        self.assertEqual(j.get("themes"), {})

        theme = {
            "name": "测试主题",
            "dark": True,
            "base": "voyage",
            "seeds": {"bg": "#0E1524", "text": "#E8EDF8", "accent": "#FF9F43", "bogus": "x"},
            "vars": {
                "--bg": "#0e1524", "--text": "#e8edf8", "--accent": "#ff9f43", "--on-accent": "#1a1400",
                "--evil": "red; } body { display:none",
                "--sub": "rgba(1,2,3,.5);} evil",
            },
        }
        code, r = call(self.url("/api/themes"), {"theme": theme})
        self.assertEqual(code, 200, r)
        self.assertTrue(r["ok"], r)
        tid = r["id"]
        self.assertTrue(tid.startswith("custom-"), tid)
        self.assertEqual(r["theme"]["name"], "测试主题")
        # 白名单外的键 / 含分号花括号的值被丢掉
        self.assertEqual(
            r["theme"]["vars"],
            {"--bg": "#0e1524", "--text": "#e8edf8", "--accent": "#ff9f43", "--on-accent": "#1a1400"},
        )
        # seeds 只留 6 位 hex，并转小写
        self.assertEqual(r["theme"]["seeds"], {"bg": "#0e1524", "text": "#e8edf8", "accent": "#ff9f43"})

        code, j = call(self.url("/api/themes"))
        self.assertIn(tid, j["themes"])

        # 更新已有主题（带 id）
        theme2 = {"id": tid, "name": "改名了", "dark": False,
                  "vars": {"--bg": "#ffffff", "--text": "#111111", "--accent": "#0088ff"}}
        code, r2 = call(self.url("/api/themes"), {"theme": theme2})
        self.assertEqual(code, 200, r2)
        self.assertEqual(r2["id"], tid)
        self.assertEqual(r2["theme"]["name"], "改名了")
        self.assertFalse(r2["theme"]["dark"])

        # 缺基础色 / 非法 id / 不存在的 id，全部拒绝
        code, _ = call(self.url("/api/themes"), {"theme": {"name": "x", "vars": {"--bg": "#111111"}}})
        self.assertEqual(code, 400)
        code, _ = call(self.url("/api/themes"), {"theme": {"id": "../evil", "name": "x",
                                                          "vars": {"--bg": "#111111", "--text": "#eeeeee", "--accent": "#ff0000"}}})
        self.assertEqual(code, 400)
        code, _ = call(self.url("/api/themes"), {"theme": {"id": "custom-nope", "name": "x",
                                                          "vars": {"--bg": "#111111", "--text": "#eeeeee", "--accent": "#ff0000"}}})
        self.assertEqual(code, 404)

        # 导入：合法条目合并（换成新的 custom id），非法条目跳过
        code, imp = call(self.url("/api/themes/import"), {"themes": {
            "x1": {"name": "导入主题", "dark": True,
                   "vars": {"--bg": "#101010", "--text": "#f0f0f0", "--accent": "#00ffaa"}},
            "bad": {"name": "缺色", "vars": {"--bg": "#101010"}},
        }})
        self.assertEqual(code, 200, imp)
        self.assertEqual(imp["added"], 1)
        self.assertEqual(imp["skipped"], 1)
        imported = [k for k, v in imp["themes"].items() if v.get("name") == "导入主题"]
        self.assertEqual(len(imported), 1)
        self.assertTrue(imported[0].startswith("custom-"), imported[0])

        # 数据落盘 + 写前留 .bak
        self.assertTrue(os.path.isfile(os.path.join(self.dir_data, "themes.json")))
        self.assertTrue(os.path.isdir(os.path.join(os.path.dirname(self.dir_data), "data")))

        # 删除
        code, d = call(self.url("/api/themes/delete"), {"id": tid})
        self.assertEqual(code, 200, d)
        self.assertTrue(d["ok"], d)
        code, j = call(self.url("/api/themes"))
        self.assertNotIn(tid, j["themes"])
        self.assertIn(imported[0], j["themes"])
        code, _ = call(self.url("/api/themes/delete"), {"id": tid})
        self.assertEqual(code, 404)

    def test_37_lore_chronicle_roundtrip(self):
        """剧情时间线（chronicle：纪年 + 独立时间点）随 lore.json 保存并读回。"""
        code, j = call(self.url("/api/lore"))
        self.assertTrue(j.get("ok"), j)
        doc = j["lore"]
        work = doc["works"][0]
        work["chronicle"] = {
            "calendar": {"name": "甲龙历", "origin": {"y": 1, "m": 1, "d": 1}, "months": [30, 29]},
            "points": [{"id": "mark_1", "kind": "story-mark", "title": "开篇", "notes": "",
                        "tone": "jade", "precision": "day",
                        "at": {"y": 1, "m": 1, "d": 2, "minute": 0}, "updated": "2026-01-01 10:00"}],
            "customized": True,
        }
        code, saved = call(self.url("/api/lore"), {"lore": doc})
        self.assertEqual(code, 200, saved)
        self.assertTrue(saved.get("ok"), saved)
        code, j2 = call(self.url("/api/lore"))
        w2 = j2["lore"]["works"][0]
        ch = w2.get("chronicle") or {}
        self.assertEqual((ch.get("calendar") or {}).get("name"), "甲龙历")
        self.assertEqual((ch.get("calendar") or {}).get("months"), [30, 29])
        self.assertEqual(len(ch.get("points") or []), 1)
        self.assertEqual(ch["points"][0]["title"], "开篇")
        self.assertEqual(ch["points"][0]["kind"], "story-mark")


class JsonFallbackUnitTest(unittest.TestCase):
    """store.py 的容错读：主文件坏 → 回退 .bak；坏掉的 .bak 跳过继续往前找。"""

    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="ws-fallback-")
        os.makedirs(os.path.join(self.tmp, "data", "backups"), exist_ok=True)
        if ROOT not in sys.path:
            sys.path.insert(0, ROOT)
        import store as store_mod
        self.store = store_mod
        self._orig_app_dir = store_mod.app_dir
        store_mod.app_dir = lambda: self.tmp
        store_mod.FALLBACK_NOTES.clear()

    def tearDown(self):
        self.store.app_dir = self._orig_app_dir
        self.store.FALLBACK_NOTES.clear()
        shutil.rmtree(self.tmp, ignore_errors=True)

    def _write(self, rel, text):
        p = os.path.join(self.tmp, rel)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, "w", encoding="utf-8") as f:
            f.write(text)
        return p

    def test_library_falls_back_to_backup(self):
        self.store.save_library({"v": 2, "books": [{"id": "b1", "title": "旧书", "path": "D:/x/旧书.txt"}]})
        self.store.save_library({"v": 2, "books": []})      # 写前把上一份留成 .bak
        self._write("data/library.json", "{坏")
        got = self.store.load_library()
        self.assertEqual(len(got.get("books") or []), 1)
        self.assertEqual(got["books"][0]["title"], "旧书")
        self.assertTrue(any("library.json" in n for n in self.store.FALLBACK_NOTES))

    def test_stats_falls_back_and_skips_broken_backups(self):
        self.store.save_stats({"days": {"2026-01-01": 120}, "baseline": {}})
        self.store.save_stats({"days": {"2026-01-02": 240}, "baseline": {}})   # .bak = 01-01 那份
        self._write("data/backups/stats.json.99991231-235959-999999.bak", "{坏")
        self._write("data/stats.json", "{坏")
        got = self.store.load_stats()
        self.assertEqual(got["days"].get("2026-01-01"), 120)

    def test_missing_file_is_not_a_fallback(self):
        got = self.store.load_json_fallback(os.path.join(self.tmp, "data", "nope.json"), "nope.json")
        self.assertEqual(got, (None, False))

class CleanEnvTest(unittest.TestCase):
    """干净环境启动：不设任何 WS_* 环境变量、空数据目录（全新用户机器）。"""

    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.mkdtemp(prefix="ws-clean-")
        shutil.copy(os.path.join(ROOT, "app.py"), cls.tmp)
        shutil.copy(os.path.join(ROOT, "store.py"), cls.tmp)
        shutil.copy(os.path.join(ROOT, "exporter.py"), cls.tmp)
        shutil.copy(os.path.join(ROOT, "epub.py"), cls.tmp)
        for _rf in ("routes_daily.py", "routes_library.py", "routes_lore.py", "routes_misc.py", "routes_project.py", "routes_themes.py"):
            shutil.copy(os.path.join(ROOT, _rf), cls.tmp)
        shutil.copytree(os.path.join(ROOT, "web"), os.path.join(cls.tmp, "web"))
        os.makedirs(os.path.join(cls.tmp, "data"), exist_ok=True)

        env = {k: v for k, v in os.environ.items() if not k.startswith("WS_")}
        cls.proc = subprocess.Popen(
            [sys.executable, "app.py", "--serve-only"],
            cwd=cls.tmp, env=env,
            stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
            text=True, encoding="utf-8", errors="replace",
        )
        cls.base = ""
        deadline = time.time() + 30
        while time.time() < deadline:
            line = cls.proc.stdout.readline()
            if not line:
                break
            s = line.strip()
            if s.startswith("http://"):
                cls.base = s.rstrip("/")
                break
        if not cls.base:
            cls.proc.kill()
            raise RuntimeError("干净环境服务没能启动")
        global _API_TOKEN
        _API_TOKEN = _fetch_token(cls.base)

    @classmethod
    def tearDownClass(cls):
        try:
            cls.proc.terminate()
            cls.proc.wait(timeout=5)
        except Exception:
            cls.proc.kill()
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def test_01_default_workspace_not_private(self):
        code, j = call(self.base + "/api/health")
        self.assertEqual(code, 200)
        self.assertTrue(j["ok"], j)
        # 默认主稿应落在程序目录 data/workspace 下，而不是旧私人路径
        self.assertIn("workspace", j["doc"].replace("\\", "/"))
        self.assertFalse(j["doc_exists"])
        self.assertNotIn("ai" + "writing", j["doc"])

    def test_02_missing_doc_returns_404(self):
        code, j = call(self.base + "/api/doc")
        self.assertEqual(code, 404)
        self.assertFalse(j["ok"])

    def test_03_empty_settings_and_libraries(self):
        code, j = call(self.base + "/api/settings")
        self.assertEqual(code, 200)
        self.assertEqual(j.get("settings"), {})
        code, j = call(self.base + "/api/library")
        self.assertTrue(j["ok"], j)
        self.assertEqual(len(j.get("books", [])), 0)
        code, j = call(self.base + "/api/projects")
        self.assertTrue(j["ok"], j)
        self.assertEqual(len(j.get("projects", [])), 0)

    def test_04_default_author(self):
        code, j = call(self.base + "/api/settings", {"settings": {
            "workshopName": "测试工坊", "penName": "测试笔名"}})
        self.assertEqual(code, 200)
        # 建一个项目并导出 EPUB，作者应取 settings 里的 penName，而不是写死人名
        code, p = call(self.base + "/api/projects", {"name": "干净环境测试"})
        self.assertTrue(p.get("ok"), p)
        d = p["dir"]
        call(self.base + "/api/project/chapter", {"dir": d, "index": 0, "text": "正文内容"})
        code, ex = call(self.base + "/api/export/epub", {"dir": d})
        self.assertTrue(ex.get("ok"), ex)
        import zipfile
        with zipfile.ZipFile(ex["path"]) as z:
            opf = z.read("OEBPS/content.opf").decode("utf-8")
        self.assertIn("测试笔名", opf)
        self.assertNotIn("乱" + "崎", opf)

    def test_05_security_hardening(self):
        # 1) POST 缺少或错误 X-WS-Token 应被拒绝（403）
        code, j = call(self.base + "/api/settings", {"settings": {"penName": "hack"}}, token="")
        self.assertEqual(code, 403, j)
        code, j = call(self.base + "/api/settings", {"settings": {"penName": "hack"}}, token="wrong-token")
        self.assertEqual(code, 403, j)
        # 2) /index.html 响应带 CSP 与 nosniff
        with urllib.request.urlopen(self.base + "/index.html", timeout=10) as r:
            csp = r.headers.get("Content-Security-Policy") or ""
            nosniff = r.headers.get("X-Content-Type-Options") or ""
        self.assertIn("script-src 'self'", csp)
        self.assertEqual(nosniff.lower(), "nosniff")
        # 3) _validate_project_dir：项目目录在 PROJECTS_ROOT 之外即使有 project.json 也应拒绝（404）
        outside = os.path.join(self.tmp, "outside_proj")
        os.makedirs(outside, exist_ok=True)
        with open(os.path.join(outside, "project.json"), "w", encoding="utf-8") as f:
            json.dump({"title": "越界项目", "chapters": []}, f)
        code, j = call(self.base + "/api/project?dir=" + urllib.parse.quote(outside))
        self.assertEqual(code, 404, j)


if __name__ == "__main__":
    unittest.main(verbosity=2)
