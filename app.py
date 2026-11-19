# -*- coding: utf-8 -*-
"""乱崎的无职工作台 · Web 版外壳（pywebview + WebView2）

绿色目录运行：
    python app.py                    源码运行（开发）
    WritingStudio.exe                 PyInstaller 打包后（M4）

重要：pywebview 的 edgechromium 后端依赖 pythonnet / .NET Framework，
      程序目录必须是纯 ASCII 路径（含中文会导致 CLR 加载失败，
      MangaNest 就在这个坑里翻过车）。
"""
import functools
import os
import sys
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

import webview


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


def main():
    root = web_root()
    if not os.path.isdir(root):
        print("找不到 web 目录：", root)
        return 1

    httpd, port = start_server(root)
    url = "http://127.0.0.1:%d/index.html" % port

    framed = "--framed" in sys.argv          # 调试时用系统边框，便于移动窗口
    window = webview.create_window(
        "乱崎的无职工作台",
        url,
        width=1280,
        height=820,
        min_size=(980, 640),
        frameless=not framed,
        easy_drag=not framed,                # 无边框时允许按住空白处拖动
        background_color="#12161c",
    )
    window  # noqa: B018 - 持有引用，防止被回收

    try:
        webview.start(debug=bool(os.environ.get("WS_DEBUG")))
    finally:
        httpd.shutdown()
    return 0


if __name__ == "__main__":
    sys.exit(main())
