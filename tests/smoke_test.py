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


def call(url, data=None, method=None):
    """发请求。data 为 dict 时按 JSON POST；返回 (状态码, JSON 或 bytes)。"""
    body = None
    headers = {}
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

        # 删除到回收（不真删文件）：回收目录在项目根下
        code, j = call(self.url("/api/project/delete"), {"dir": pdir, "index": 1})
        self.assertTrue(j["ok"])
        self.assertTrue(os.path.isdir(os.path.join(pdir, "回收")))
        self.assertEqual(len(j["chapters"]), 2)

        self.pdir = pdir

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


if __name__ == "__main__":
    unittest.main(verbosity=2)
