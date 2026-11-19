# -*- coding: utf-8 -*-
"""乱崎的无职工作台 · Web 版外壳 + 本地文件服务（M1）

绿色目录运行：
    python app.py                    源码运行（开发）
    WritingStudio.exe                 PyInstaller 打包后

重要：pywebview 的 edgechromium 后端依赖 pythonnet / .NET Framework，
      程序目录必须是纯 ASCII 路径（含中文会导致 CLR 加载失败）。
"""
import ctypes
import functools
import json
import os
import shutil
import sys
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

import webview

APP_ID = "Luanqi.WritingStudio"
MUTEX_NAME = "Local\\LuanqiWritingStudio"

# 主稿：用户确认过继续放在 D:\aiwriting；可用环境变量 WS_MAIN_DOC 临时指向别的稿子（测试用）
MAIN_DOC = os.environ.get("WS_MAIN_DOC") or r"D:\aiwriting\Re：无职转生 作者：乱崎 .txt"

# 只允许在这几个目录里读写，避免误伤别的文件
ALLOW_ROOTS = [
    r"D:\aiwriting",
    r"D:\Mushoku Tensei Relife",
]

ENCODINGS = ("utf-8-sig", "utf-8", "gb18030")


# --------------------------------------------------------------------------- #
# 文件工具
# --------------------------------------------------------------------------- #
def app_dir():
    """程序目录（打包后是 exe 所在目录，源码运行时是脚本目录）。"""
    if getattr(sys, "frozen", False):
        return os.path.dirname(sys.executable)
    return os.path.dirname(os.path.abspath(__file__))


def web_root():
    """web 目录：打包前在 ./web，PyInstaller 后在 _MEIPASS/web。"""
    if getattr(sys, "frozen", False):
        base = getattr(sys, "_MEIPASS", os.path.dirname(sys.executable))
    else:
        base = os.path.dirname(os.path.abspath(__file__))
    return os.path.join(base, "web")


def backup_dir():
    d = os.path.join(app_dir(), "data", "backups")
    os.makedirs(d, exist_ok=True)
    return d


def path_allowed(path):
    """限制只能读写允许目录内的文件（跨盘比较不能直接用 commonpath）。"""
    try:
        p = os.path.normcase(os.path.abspath(path))
    except Exception:
        return False
    for root in ALLOW_ROOTS:
        try:
            r = os.path.normcase(os.path.abspath(root))
        except Exception:
            continue
        if p == r or p.startswith(r + os.sep):
            return True
    return False


def detect_newline(raw):
    """探测原文件换行风格，保存时原样还原（否则 CRLF 会被写成 LF）。"""
    if b"\r\n" in raw:
        return "\r\n"
    if b"\r" in raw:
        return "\r"
    return "\n"


def read_text(path):
    """读文件：返回 (统一为 \\n 的文本, 编码, 原换行风格)。

    编码按 utf-8-sig → utf-8 → gb18030 依次尝试；
    文本里的 CRLF/CR 统一换成 \\n 交给编辑器，保存时再换回去。
    """
    with open(path, "rb") as f:
        raw = f.read()
    newline = detect_newline(raw)
    for enc in ENCODINGS:
        try:
            text = raw.decode(enc)
            return text.replace("\r\n", "\n").replace("\r", "\n"), enc, newline
        except UnicodeDecodeError:
            continue
    return (raw.decode("utf-8", "replace").replace("\r\n", "\n"),
            "utf-8", newline)


def atomic_write(path, text, enc, newline="\r\n"):
    """原子写：先写临时文件再替换，避免写一半断电把稿子弄坏。

    text 是规范化过的（\\n）；这里按 newline 还原成原文件的换行风格。
    """
    if newline != "\n":
        text = text.replace("\r\n", "\n").replace("\n", newline)
    tmp = path + ".writing.tmp"
    with open(tmp, "w", encoding=enc, newline="") as f:
        f.write(text)
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, path)


def make_backup(path):
    """保存前留一份带时间戳的副本（同目录 data/backups）。"""
    try:
        name = os.path.basename(path)
        stamp = time.strftime("%Y%m%d-%H%M%S")
        dst = os.path.join(backup_dir(), "%s.%s.bak" % (name, stamp))
        shutil.copy2(path, dst)
        return dst
    except Exception:
        return None


# --------------------------------------------------------------------------- #
# HTTP 服务：静态文件 + /api
# --------------------------------------------------------------------------- #
class QuietHandler(SimpleHTTPRequestHandler):
    """静态文件服务：不打印每条请求，避免控制台噪声。"""

    def log_message(self, *args):  # noqa: D401 - 故意静默
        pass


class AppHandler(QuietHandler):
    """在静态服务旁边挂三个只服务本机的 API。"""

    server_version = "WritingStudio/1.0"

    # ---------- 工具 ----------
    def _json(self, obj, code=200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _body(self):
        """读请求体；解析失败返回 (None, 错误信息)。"""
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            length = 0
        if length <= 0:
            return None, "请求体为空"
        raw = self.rfile.read(length)
        try:
            data = json.loads(raw.decode("utf-8") or "{}")
        except Exception:
            return None, "请求体不是合法 JSON"
        if not isinstance(data, dict):
            return None, "请求体必须是 JSON 对象"
        return data, None

    # ---------- 路由 ----------
    def do_GET(self):
        route = urlparse(self.path).path
        if route == "/api/health":
            self._json({
                "ok": True,
                "app": "WritingStudio",
                "doc": MAIN_DOC,
                "doc_exists": os.path.isfile(MAIN_DOC),
                "time": time.strftime("%H:%M:%S"),
            })
            return
        if route == "/api/doc":
            self._api_doc()
            return
        if route == "/api/history":
            self._api_history()
            return
        if route == "/api/history/content":
            self._api_history_content()
            return
        super().do_GET()

    def do_POST(self):
        route = urlparse(self.path).path
        if route == "/api/save":
            self._api_save()
            return
        self._json({"ok": False, "error": "未知接口"}, 404)

    # ---------- 具体接口 ----------
    def _api_doc(self):
        path = MAIN_DOC
        if not os.path.isfile(path):
            self._json({"ok": False, "error": "找不到主稿：%s" % path}, 404)
            return
        try:
            text, enc, newline = read_text(path)
            st = os.stat(path)
            self._json({
                "ok": True,
                "path": path,
                "name": os.path.basename(path),
                "encoding": enc,
                "newline": "CRLF" if newline == "\r\n" else ("CR" if newline == "\r" else "LF"),
                "size": st.st_size,
                "mtime": time.strftime("%H:%M:%S", time.localtime(st.st_mtime)),
                "chars": len(text),
                "text": text,
            })
        except Exception as exc:                      # pragma: no cover - 兜底
            self._json({"ok": False, "error": str(exc)}, 500)

    def _api_save(self):
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        path = payload.get("path") or MAIN_DOC
        text = payload.get("text")
        if text is None:
            self._json({"ok": False, "error": "缺少 text"}, 400)
            return
        if not path_allowed(path):
            self._json({"ok": False, "error": "路径不在允许范围内：%s" % path}, 403)
            return
        try:
            enc = "utf-8-sig"
            newline = "\r\n"
            if os.path.isfile(path):
                cur, enc, newline = read_text(path)
                # 内容没变就不写：避免无意义地改 mtime、刷备份、动换行
                if cur == text:
                    st = os.stat(path)
                    self._json({
                        "ok": True,
                        "skipped": True,
                        "path": path,
                        "encoding": enc,
                        "size": st.st_size,
                        "chars": len(text),
                        "time": time.strftime("%H:%M:%S"),
                    })
                    return
                make_backup(path)
            atomic_write(path, text, enc, newline)
            st = os.stat(path)
            self._json({
                "ok": True,
                "path": path,
                "encoding": enc,
                "size": st.st_size,
                "chars": len(text),
                "time": time.strftime("%H:%M:%S"),
            })
        except Exception as exc:                      # pragma: no cover - 兜底
            self._json({"ok": False, "error": str(exc)}, 500)

    def _api_history(self):
        """列出快照：data/backups 下的 .bak，按文件名（含时间戳）倒序。"""
        try:
            d = backup_dir()
            items = []
            for fn in os.listdir(d):
                if not fn.endswith(".bak"):
                    continue
                p = os.path.join(d, fn)
                try:
                    st = os.stat(p)
                except OSError:
                    continue
                items.append({
                    "name": fn,
                    "size": st.st_size,
                    "mtime": time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(st.st_mtime)),
                })
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        items.sort(key=lambda it: it["name"], reverse=True)
        self._json({"ok": True, "dir": d, "total": len(items), "items": items[:100]})

    def _api_history_content(self):
        """按文件名读一份快照（只允许 data/backups 里的 .bak，挡路径穿越）。"""
        qs = parse_qs(urlparse(self.path).query)
        name = (qs.get("name") or [""])[0]
        if (not name or not name.endswith(".bak")
                or "/" in name or "\\" in name or ".." in name):
            self._json({"ok": False, "error": "非法快照名"}, 400)
            return
        p = os.path.join(backup_dir(), name)
        if not os.path.isfile(p):
            self._json({"ok": False, "error": "找不到快照"}, 404)
            return
        try:
            text, enc, _ = read_text(p)
            self._json({
                "ok": True, "name": name, "encoding": enc,
                "chars": len(text), "text": text,
            })
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)


# --------------------------------------------------------------------------- #
# 外壳
# --------------------------------------------------------------------------- #
def start_server(root):
    handler = functools.partial(AppHandler, directory=root)
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, httpd.server_address[1]


def set_app_id():
    """让任务栏用我们自己的图标/分组，而不是 python.exe。"""
    try:
        ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID(APP_ID)
    except Exception:
        pass


def single_instance():
    """命名互斥体：已经有一个实例在跑就返回 False。"""
    try:
        handle = ctypes.windll.kernel32.CreateMutexW(None, False, MUTEX_NAME)
        if not handle:
            return True
        return ctypes.windll.kernel32.GetLastError() != 183  # ERROR_ALREADY_EXISTS
    except Exception:
        return True


def work_area():
    """屏幕工作区（考虑任务栏），返回 (w, h)。"""
    try:
        user32 = ctypes.windll.user32
        return user32.GetSystemMetrics(0), user32.GetSystemMetrics(1)
    except Exception:
        return 1280, 800


class Api:
    """暴露给前端的窗口控制（自绘标题栏用）。"""

    def __init__(self):
        self.maxed = False

    def _win(self):
        return webview.windows[0] if webview.windows else None

    def minimize(self):
        w = self._win()
        if w:
            w.minimize()

    def toggle_max(self):
        w = self._win()
        if not w:
            return False
        if self.maxed:
            w.restore()
        else:
            w.maximize()
        self.maxed = not self.maxed
        return self.maxed

    def close(self):
        w = self._win()
        if w:
            w.destroy()

    def pos(self):
        w = self._win()
        return {"x": w.x, "y": w.y} if w else {"x": 0, "y": 0}

    def move(self, x, y):
        w = self._win()
        if w:
            w.move(int(x), int(y))
        return True


def main():
    set_app_id()
    serve_only = "--serve-only" in sys.argv

    # 只跑 HTTP 服务时不受单实例限制（调试 / 自动化测试用）
    if not serve_only and not single_instance():
        print("乱崎的无职工作台已经在运行了。")
        return 0

    root = web_root()
    if not os.path.isdir(root):
        print("找不到 web 目录：", root)
        return 1

    httpd, port = start_server(root)
    url = "http://127.0.0.1:%d/index.html" % port

    # 只跑 HTTP 服务、不开窗口（调试 API / 自动化测试用）
    if "--serve-only" in sys.argv:
        print("http://127.0.0.1:%d/" % port, flush=True)
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            pass
        return 0

    framed = "--framed" in sys.argv          # 调试时用系统边框，便于移动窗口
    sw, sh = work_area()
    width = min(1560, int(sw * 0.72))
    height = min(1040, int(sh * 0.80))
    x = max(0, (sw - width) // 2)
    y = max(0, (sh - height) // 2)

    window = webview.create_window(
        "乱崎的无职工作台",
        url,
        width=width,
        height=height,
        x=x,
        y=y,
        min_size=(980, 640),
        frameless=not framed,
        easy_drag=False,                      # 自己实现标题栏拖动，避免干扰正文选择
        background_color="#12161c",
        js_api=Api(),
    )
    window  # noqa: B018 - 持有引用，防止被回收

    try:
        webview.start(debug=bool(os.environ.get("WS_DEBUG")))
    finally:
        httpd.shutdown()
    return 0


if __name__ == "__main__":
    sys.exit(main())
