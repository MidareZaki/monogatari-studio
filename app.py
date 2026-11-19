# -*- coding: utf-8 -*-
"""乱崎的无职工作台 · Web 版外壳（pywebview + WebView2）

绿色目录运行：
    python app.py                    源码运行（开发）
    WritingStudio.exe                 PyInstaller 打包后

重要：pywebview 的 edgechromium 后端依赖 pythonnet / .NET Framework，
      程序目录必须是纯 ASCII 路径（含中文会导致 CLR 加载失败）。
"""
import ctypes
import functools
import os
import sys
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

import webview

APP_ID = "Luanqi.WritingStudio"
MUTEX_NAME = "Local\\LuanqiWritingStudio"


class QuietHandler(SimpleHTTPRequestHandler):
    """静态文件服务：不打印每条请求，避免控制台噪声。"""

    def log_message(self, *args):  # noqa: D401 - 故意静默
        pass


def web_root():
    """web 目录：打包前在 ./web，PyInstaller 后在 _MEIPASS/web。"""
    if getattr(sys, "frozen", False):
        base = getattr(sys, "_MEIPASS", os.path.dirname(sys.executable))
    else:
        base = os.path.dirname(os.path.abspath(__file__))
    return os.path.join(base, "web")


def start_server(root):
    handler = functools.partial(QuietHandler, directory=root)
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
        self.dragging = False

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
    if not single_instance():
        print("乱崎的无职工作台已经在运行了。")
        return 0

    root = web_root()
    if not os.path.isdir(root):
        print("找不到 web 目录：", root)
        return 1

    httpd, port = start_server(root)
    url = "http://127.0.0.1:%d/index.html" % port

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
