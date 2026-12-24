# -*- coding: utf-8 -*-
"""物语工坊 · Web 版外壳 + 本地文件服务（M1）

绿色目录运行：
    python app.py                    源码运行（开发）
    WritingStudio.exe                 PyInstaller 打包后

重要：pywebview 的 edgechromium 后端依赖 pythonnet / .NET Framework，
      程序目录必须是纯 ASCII 路径（含中文会导致 CLR 加载失败）。
"""
import base64
import ctypes
import functools
import hashlib
import json
import os
import queue
import re
import secrets
import shutil
import subprocess
import sys
import threading
import time
import uuid
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, quote, urlparse

import epub as epub_lib
import store
from exporter import write_docx, write_epub
from store import (
    WRITE_LOCK,
    app_dir,
    atomic_write,
    backup_dir,
    book_chapters,
    book_id,
    book_registered,
    book_tags,
    compute_stats,
    count_chars,
    covers_dir,
    load_book_cached,
    load_library,
    make_backup,
    project_cover_name,
    read_text,
    save_library,
    search_sources,
    split_chapters,
    split_title_vol,
    stats_add,
    write_locked,
)


# --windowed 打包后 sys.stdout / sys.stderr 是 None：任何 print 或未捕获异常的
# 回显都会直接让进程静默退出。这里兜底到 data/startup.log，既保命也方便排查。
# 放在 import webview 之前，保证导入阶段崩溃也能留下痕迹。
def _bind_std_streams():
    """打包版一律把 stdout/stderr 落到 data/startup.log。

    --windowed 下它们可能是 None 或无效句柄，任何写入都会让进程静默退出。
    """
    if not getattr(sys, "frozen", False):
        return
    try:
        base = os.path.dirname(sys.executable)
        d = os.path.join(base, "data")
        os.makedirs(d, exist_ok=True)
        f = open(os.path.join(d, "startup.log"), "a", encoding="utf-8", buffering=1)
        sys.stdout = f
        sys.stderr = f
    except Exception:
        pass


_bind_std_streams()

import webview


def _boot_log(msg):
    try:
        base = (os.path.dirname(sys.executable) if getattr(sys, "frozen", False)
                else os.path.dirname(os.path.abspath(__file__)))
        d = os.path.join(base, "data")
        os.makedirs(d, exist_ok=True)
        with open(os.path.join(d, "startup.log"), "a", encoding="utf-8") as f:
            f.write("[%s] %s\n" % (time.strftime("%H:%M:%S"), msg))
    except Exception:
        pass


def _swallow(tag, exc):
    """静默兜底也要在 startup.log 留一行，方便以后排查（自身失败不再抛）。"""
    try:
        _boot_log("%s: %s" % (tag, exc))
    except Exception:
        pass


# 数据层把升级/迁移之类的事件也写进同一份 startup.log
store.set_logger(_boot_log)

APP_ID = "Wuyu.Workshop"
MUTEX_NAME = "Local\\WuyuWorkshop"
APP_NAME = "物语工坊 / Monogatari Studio"
APP_NAME_SHORT = "物语工坊"

# 工作区根：默认在程序目录 data/workspace 下（通用版不预设任何私人目录）。
# 主稿 / 项目 / 导出都由它派生；可用 WS_WORKSPACE / WS_MAIN_DOC / WS_PROJECTS / WS_EXPORTS 覆盖（测试用）。
WORKSPACE_ROOT = os.environ.get("WS_WORKSPACE") or os.path.join(app_dir(), "data", "workspace")

# 主稿：工作区里的 main.txt（不存在时前端走空白/欢迎态）
MAIN_DOC = os.environ.get("WS_MAIN_DOC") or os.path.join(WORKSPACE_ROOT, "main.txt")

# 只允许在用户工作区里读写，避免误伤别的文件
ALLOW_ROOTS = [WORKSPACE_ROOT]

# 「另存为」写过的文件：用户已经用系统对话框明确选过位置，本次运行内放行后续保存
EXTRA_ALLOWED = set()

# WS_MAIN_DOC 指定的主稿可能不在上面的白名单里（临时换稿 / 隔离测试），显式放行它
if os.environ.get("WS_MAIN_DOC"):
    EXTRA_ALLOWED.add(os.path.normcase(os.path.abspath(MAIN_DOC)))

# 项目根（连载）：可用环境变量 WS_PROJECTS 覆盖
PROJECTS_ROOT = os.environ.get("WS_PROJECTS") or os.path.join(WORKSPACE_ROOT, "projects")

# 导出目录
EXPORTS_ROOT = os.environ.get("WS_EXPORTS") or os.path.join(WORKSPACE_ROOT, "exports")


def default_author():
    """导出默认署名：settings.json 的 penName → workshopName → 物语工坊。"""
    try:
        sp = os.path.join(app_dir(), "data", "settings.json")
        with open(sp, "r", encoding="utf-8") as f:
            st = json.load(f)
        if isinstance(st, dict):
            name = str(st.get("penName") or st.get("workshopName") or "").strip()
            if name:
                return name[:32]
    except Exception as exc:
        _swallow("default_author", exc)
    return APP_NAME_SHORT

def _settings_path():
    return os.path.join(app_dir(), "data", "settings.json")


def _stats_include_serial():
    """每日字数是否把连载章节计入（设置页 -> 写作 -> 连载计入每日字数）。"""
    try:
        with open(_settings_path(), "r", encoding="utf-8") as f:
            st = json.load(f)
        return st.get("statsIncludeSerial", True) is not False
    except Exception:
        return True


def _load_lore_doc():
    return store.load_lore_doc()


def _read_default_save_dir():
    """读取 settings.json 里的默认保存文件夹；未设置/读取失败返回空串。"""
    try:
        with open(_settings_path(), "r", encoding="utf-8") as f:
            st = json.load(f)
        if isinstance(st, dict):
            return str(st.get("defaultSaveDir") or "").strip()
    except Exception as exc:
        _swallow("_read_default_save_dir", exc)
    return ""


# 默认保存文件夹（启动时从 settings.json 读取；/api/settings 保存时同步刷新）
DEFAULT_SAVE_DIR = _read_default_save_dir()

# 音乐目录（MCI 只支持 mp3 / wav / wma / mid；flac / ogg 走前端 <audio> 播放）
MUSIC_EXTS = (".mp3", ".wav", ".wma", ".mid", ".midi", ".flac", ".ogg")

# 这两类 MCI 播不了，交给 WebView2（Chromium）自带解码
BROWSER_AUDIO_EXTS = (".flac", ".ogg")

# 书卡自定义封面支持的图片格式
COVER_EXTS = (".jpg", ".jpeg", ".png", ".webp", ".gif")

# --------------------------------------------------------------------------- #
# 文件工具
# --------------------------------------------------------------------------- #
def web_root():
    """web 目录：打包前在 ./web，PyInstaller 后在 _MEIPASS/web。"""
    if getattr(sys, "frozen", False):
        base = getattr(sys, "_MEIPASS", os.path.dirname(sys.executable))
    else:
        base = os.path.dirname(os.path.abspath(__file__))
    return os.path.join(base, "web")


# 「用写作工作台打开 txt」：启动参数接收文件；已有实例时落盘转交
# --------------------------------------------------------------------------- #
PENDING_OPEN = ""          # 本次启动带进来的文件，前端第一次轮询时取走


def pick_open_arg(argv):
    """从命令行里挑出要打开的文本文件（跳过 --serve-only 这类开关）。"""
    for a in argv[1:]:
        if not a or a.startswith("-"):
            continue
        try:
            if os.path.isfile(a) and os.path.splitext(a)[1].lower() in (".txt", ".md", ".markdown"):
                return os.path.abspath(a)
        except Exception:
            continue
    return ""


def open_request_file():
    return os.path.join(app_dir(), "data", "open_request.json")


def queue_open_request(path):
    """已有实例在跑时，把「打开这个文件」的请求写到 data/ 供它取走。"""
    try:
        p = open_request_file()
        os.makedirs(os.path.dirname(p), exist_ok=True)
        tmp = p + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump({"path": path, "ts": time.time()}, f, ensure_ascii=False)
        os.replace(tmp, p)
    except Exception as exc:
        _swallow("queue_open_request", exc)


def take_open_request():
    """取走待处理的打开请求（读后即删）。"""
    p = open_request_file()
    try:
        with open(p, "r", encoding="utf-8") as f:
            data = json.load(f)
        os.remove(p)
        path = (data or {}).get("path") or ""
        if path and os.path.isfile(path):
            return path
    except Exception as exc:
        _swallow("take_open_request", exc)
    return ""


# --------------------------------------------------------------------------- #
# 每日字数统计：按文档记基线，只累加净增
# --------------------------------------------------------------------------- #
# --------------------------------------------------------------------------- #
# 剪贴板：WebView2 里 document.execCommand("paste") 基本被禁，右键菜单走这里
# --------------------------------------------------------------------------- #
CF_UNICODETEXT = 13
GMEM_MOVEABLE = 0x0002


def _clip_handles():
    user32 = ctypes.windll.user32
    kernel32 = ctypes.windll.kernel32
    user32.OpenClipboard.argtypes = [ctypes.c_void_p]
    user32.GetClipboardData.restype = ctypes.c_void_p
    user32.SetClipboardData.argtypes = [ctypes.c_uint, ctypes.c_void_p]
    kernel32.GlobalAlloc.restype = ctypes.c_void_p
    kernel32.GlobalAlloc.argtypes = [ctypes.c_uint, ctypes.c_size_t]
    kernel32.GlobalLock.restype = ctypes.c_void_p
    kernel32.GlobalLock.argtypes = [ctypes.c_void_p]
    kernel32.GlobalUnlock.argtypes = [ctypes.c_void_p]
    return user32, kernel32


def _clipboard_get():
    try:
        user32, kernel32 = _clip_handles()
        if not user32.OpenClipboard(None):
            return ""
        try:
            h = user32.GetClipboardData(CF_UNICODETEXT)
            if not h:
                return ""
            p = kernel32.GlobalLock(h)
            if not p:
                return ""
            try:
                return ctypes.wstring_at(p)
            finally:
                kernel32.GlobalUnlock(h)
        finally:
            user32.CloseClipboard()
    except Exception:
        return ""


def _clipboard_set(text):
    try:
        user32, kernel32 = _clip_handles()
        data = (text or "").encode("utf-16-le") + b"\x00\x00"
        if not user32.OpenClipboard(None):
            return False
        try:
            user32.EmptyClipboard()
            h = kernel32.GlobalAlloc(GMEM_MOVEABLE, len(data))
            if not h:
                return False
            p = kernel32.GlobalLock(h)
            if not p:
                return False
            ctypes.memmove(p, data, len(data))
            kernel32.GlobalUnlock(h)
            return bool(user32.SetClipboardData(CF_UNICODETEXT, h))
        finally:
            user32.CloseClipboard()
    except Exception:
        return False


# --------------------------------------------------------------------------- #
# 音乐：用 Windows MCI 播放本地音频（无额外依赖）
# --------------------------------------------------------------------------- #
def music_dir():
    return os.environ.get("WS_MUSIC") or os.path.join(app_dir(), "data", "music")


def music_display_dir():
    """给界面看的音乐目录：相对程序目录的短路径（默认 data\\music），不把本机的绝对路径露出来。"""
    try:
        d = os.path.abspath(music_dir())
        base = os.path.abspath(app_dir())
        if os.path.normcase(d).startswith(os.path.normcase(base) + os.sep):
            return os.path.relpath(d, base).replace("/", "\\")
    except Exception as exc:
        _swallow("music_display_dir", exc)
    return os.path.join("data", "music")


def music_cache_dir():
    """MCI 兼容缓存：部分 mp3 的 ID3 标签会让 MCI 打不开，剥掉后存这里。"""
    d = os.path.join(app_dir(), "data", "music_cache")
    os.makedirs(d, exist_ok=True)
    return d


def _strip_id3_to_cache(path):
    """把 ID3v2 之后的音频帧复制到缓存文件；失败返回空串。

    MCI 的 mpegvideo 解不开带大 ID3 标签（尤其 v2.4）的 mp3：
    这类文件 open 返回 277，剥掉标签后同一文件能正常播放。
    """
    try:
        st = os.stat(path)
        key = hashlib.sha1(
            ("%s|%d|%d" % (os.path.abspath(path), st.st_mtime_ns, st.st_size)).encode("utf-8")
        ).hexdigest()[:16]
        dst = os.path.join(music_cache_dir(), key + ".mp3")
        if os.path.isfile(dst) and os.path.getsize(dst) > 0:
            return dst
        with open(path, "rb") as f:
            head = f.read(10)
            if head[:3] == b"ID3" and len(head) >= 10:
                size = ((head[6] & 0x7F) << 21) | ((head[7] & 0x7F) << 14) | \
                       ((head[8] & 0x7F) << 7) | (head[9] & 0x7F)
                f.seek(10 + size)
            else:
                f.seek(0)
            tmp = dst + ".tmp"
            with open(tmp, "wb") as out:
                shutil.copyfileobj(f, out, 1024 * 1024)
            os.replace(tmp, dst)
        prune_music_cache()
        return dst
    except Exception as exc:
        _boot_log("剥离 ID3 失败：%s（%s）" % (path, exc))
        return ""


def prune_music_cache(keep=120):
    """缓存最多保留最近 keep 个文件，避免长期占空间。"""
    try:
        d = music_cache_dir()
        items = []
        for fn in os.listdir(d):
            p = os.path.join(d, fn)
            if os.path.isfile(p):
                items.append((os.path.getmtime(p), fn))
        items.sort(reverse=True)
        for _, fn in items[keep:]:
            try:
                os.remove(os.path.join(d, fn))
            except OSError:
                pass
    except Exception as exc:
        _swallow("prune_music_cache", exc)


def mci(cmd):
    try:
        buf = ctypes.create_unicode_buffer(512)
        code = ctypes.windll.winmm.mciSendStringW(cmd, buf, 512, None)
        return code, buf.value
    except Exception:
        return -1, ""


# MCI 设备归属于「打开它的线程」：ThreadingHTTPServer 每个请求一个新线程，
# 直接在请求线程里 open/play 的话，请求一返回设备就被回收（表现为只响一声、
# 之后 status 全是 0）。所以所有 MCI 命令统一投递到这个常驻线程里执行。
_music_q = queue.Queue()
_music_worker = None
_music_worker_lock = threading.Lock()


def _music_loop():
    while True:
        fn, box, ev = _music_q.get()
        try:
            box["value"] = fn()
        except Exception as exc:                 # 单条命令失败不能拖垮线程
            box["error"] = str(exc)
        finally:
            ev.set()


def _mci_run(fn, timeout=5.0):
    """在常驻音乐线程里执行一组 MCI 操作，等它返回结果。"""
    global _music_worker
    with _music_worker_lock:
        if _music_worker is None or not _music_worker.is_alive():
            _music_worker = threading.Thread(
                target=_music_loop, name="ws-mci", daemon=True)
            _music_worker.start()
    box = {}
    ev = threading.Event()
    _music_q.put((fn, box, ev))
    if not ev.wait(timeout):
        raise RuntimeError("音乐播放这边暂时没反应")
    if "error" in box:
        raise RuntimeError(box["error"])
    return box.get("value")


def music_stop():
    try:
        _mci_run(lambda: (mci("stop ws_music"), mci("seek ws_music to start")))
    except Exception as exc:
        _swallow("music_stop", exc)


def music_close():
    try:
        _mci_run(lambda: mci("close ws_music"))
    except Exception as exc:
        _swallow("music_close", exc)


def music_play(path):
    """打开并播放一个音频文件；返回 (ok, error)。"""
    ext = os.path.splitext(path)[1].lower()
    if ext in BROWSER_AUDIO_EXTS:
        return False, "FLAC / OGG 由内核直接播放，不走 MCI"
    if ext not in MUSIC_EXTS:
        return False, "MCI 不支持 %s，换个 MP3 / WAV / WMA / MID 试试" % (ext or "该格式")

    def job():
        mci("close ws_music")
        code, _ = mci('open "%s" type mpegvideo alias ws_music' % path)
        if code != 0:
            code, _ = mci('open "%s" alias ws_music' % path)
        if code != 0:
            # 老式 MCI 对 ID3v2.4 / 大封面标签不友好：剥掉标签再试一次
            alt = _strip_id3_to_cache(path)
            if alt:
                code, _ = mci('open "%s" type mpegvideo alias ws_music' % alt)
        if code != 0:
            return False, "这个音频打不开，可能损坏了或者格式不支持"
        mci("set ws_music time format milliseconds")
        # 音量是「设备级」的：close + open 之后会回到满音量，
        # 所以每次开新文件都要把用户设的音量重新套上去（否则点下一首会突然很大声）
        mci("setaudio ws_music volume to %d" % _music_volume)
        mci("play ws_music")
        return True, ""

    try:
        return _mci_run(job)
    except Exception as exc:
        return False, str(exc)


# 用户设定的 MCI 音量（0-1000）。设备级状态，open 之后要重新应用。
_music_volume = 800


def music_state():
    def job():
        _, mode = mci("status ws_music mode")
        _, pos = mci("status ws_music position")
        _, length = mci("status ws_music length")
        _, vol = mci("status ws_music volume")
        return {
            "playing": mode.strip() == "playing",
            "paused": mode.strip() == "paused",
            "position": int(pos) if pos.strip().isdigit() else 0,
            "length": int(length) if length.strip().isdigit() else 0,
            "volume": int(vol) if vol.strip().isdigit() else 0,
        }

    try:
        return _mci_run(job)
    except Exception:
        return {"playing": False, "paused": False, "position": 0, "length": 0}


def music_list():
    d = music_dir()
    items = []
    try:
        os.makedirs(d, exist_ok=True)
        for name in sorted(os.listdir(d)):
            if os.path.splitext(name)[1].lower() not in MUSIC_EXTS:
                continue
            p = os.path.join(d, name)
            if os.path.isfile(p):
                st = os.stat(p)
                items.append({
                    "name": os.path.splitext(name)[0],
                    "file": name,
                    "path": p,
                    "size": st.st_size,
                    "mtime": st.st_mtime,      # 歌单可以按修改时间排序
                })
    except Exception as exc:
        _swallow("music_list", exc)
    return d, items


# 可导入的文本文件
TEXT_EXTS = (".txt", ".md", ".markdown")


EPUB_EXTS = (".epub",)


def import_path_ok(path):
    """导入用的路径校验：只读源文件，不受 ALLOW_ROOTS 限制。"""
    try:
        if not path or not os.path.isfile(path):
            return False, "没找到这个文件：%s" % path
        ext = os.path.splitext(path)[1].lower()
        if ext not in TEXT_EXTS + EPUB_EXTS:
            return False, "目前只支持导入 .txt、.md 和 .epub 文件"
        size = os.path.getsize(path)
        limit = 128 if ext in EPUB_EXTS else 64
        if size > limit * 1024 * 1024:
            return False, "文件超过 %d MB（%.1f MB），先拆成小一点的再导入吧" % (limit, size / 1048576.0)
        return True, ""
    except OSError as exc:
        return False, str(exc)


def path_allowed(path):
    """限制只能读写允许目录内的文件（跨盘比较不能直接用 commonpath）。"""
    try:
        p = os.path.normcase(os.path.abspath(path))
    except Exception:
        return False
    if p in EXTRA_ALLOWED:          # 「另存为」本次运行内放行的具体文件
        return True
    if DEFAULT_SAVE_DIR:
        try:
            dr = os.path.normcase(os.path.abspath(DEFAULT_SAVE_DIR))
            if p == dr or p.startswith(dr + os.sep):
                return True
        except Exception as exc:
            _swallow("path_allowed", exc)
    for root in ALLOW_ROOTS:
        try:
            r = os.path.normcase(os.path.abspath(root))
        except Exception:
            continue
        if p == r or p.startswith(r + os.sep):
            return True
    return False


BACKUP_KEEP_PER_FILE = 20      # 同一个文件只留最近 20 份
BACKUP_KEEP_TOTAL = 300        # 整个 backups 目录的总上限

# WRITE_LOCK / write_locked 定义在 store.py（路由分文件在类定义时就要对 @write_locked 求值，
# 而 app.py 的模块级名字是 import 之后才注入过去的）；这里通过上面的 from store import 拿到。


# data/backups 里数据 JSON 的容错备份前缀（不是稿件历史，/api/history 要跳过它们）
DATA_JSON_BACKUP_PREFIXES = (
    "settings.json.", "library.json.", "lore.json.", "stats.json.", "music_prefs.json.", "themes.json.",
)

# 扫描不到系统字体时的兜底（常见中文 + 西文字体）
FALLBACK_FONTS = [
    "宋体", "微软雅黑", "楷体", "仿宋", "黑体", "等线", "思源宋体", "霞鹜文楷",
    "Times New Roman", "Georgia", "Cambria", "Arial",
]


def _scan_system_fonts():
    """列出本机已安装的字体名（Windows 用 PowerShell 的 InstalledFontCollection）。

    返回 (fonts, scanned)：scanned=False 表示扫描失败、用的是兜底列表。
    12 秒超时；去掉 @ 开头的竖排字体；去重、按名称排序。
    """
    if not sys.platform.startswith("win"):
        return list(FALLBACK_FONTS), False
    script = (
        "[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false); "
        "Add-Type -AssemblyName System.Drawing; "
        "(New-Object System.Drawing.Text.InstalledFontCollection).Families | "
        "ForEach-Object { $_.Name }"
    )
    try:
        out = subprocess.run(
            ["powershell.exe", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass",
             "-Command", script],
            capture_output=True, timeout=12, text=True, encoding="utf-8", errors="replace")
        seen, fonts = set(), []
        for line in (out.stdout or "").splitlines():
            nm = line.strip()
            if not nm or nm.startswith("@"):
                continue
            key = nm.lower()
            if key in seen:
                continue
            seen.add(key)
            fonts.append(nm)
        fonts.sort(key=lambda x: x.lower())
        if fonts:
            return fonts, True
    except Exception as exc:
        _swallow("_scan_system_fonts", exc)
    return list(FALLBACK_FONTS), False


# --------------------------------------------------------------------------- #
# 路由分文件（按域拆成 mixin，见 routes_*.py）
#   方法体里直接引用本模块的模块级名字（常量 / 辅助函数 / 标准库模块）。
#   因为 app.py 通常作为 __main__ 运行（from app import ... 会再执行一份副本），
#   所以这里不靠 import 回指，而是把本模块 globals 注入到这些模块的命名空间里。
# --------------------------------------------------------------------------- #
import routes_daily
import routes_library
import routes_lore
import routes_misc
import routes_project
import routes_themes

_ROUTE_MODULES = (routes_daily, routes_library, routes_lore, routes_misc, routes_project, routes_themes)


def _inject_route_globals():
    """把本模块的全局名字同步给 routes_*.py。

    个别接口（_api_backup_restore / _api_settings_set）会改模块级变量 DEFAULT_SAVE_DIR，
    它们留在 AppHandler 里，改完后再调一次本函数刷新分文件的副本。
    """
    shared = {k: v for k, v in globals().items() if not k.startswith("__")}
    for mod in _ROUTE_MODULES:
        mod.__dict__.update(shared)


_inject_route_globals()


# --------------------------------------------------------------------------- #
# HTTP 服务：静态文件 + /api
# --------------------------------------------------------------------------- #
class QuietHandler(SimpleHTTPRequestHandler):
    """静态文件服务：不打印每条请求，避免控制台噪声。"""

    def log_message(self, *args):  # noqa: D401 - 故意静默
        pass

    def end_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
            "img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self' data:; "
            "connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
        )
        super().end_headers()


API_TOKEN = os.environ.get("WS_API_TOKEN") or secrets.token_hex(24)


class AppHandler(routes_library.LibraryRoutes, routes_daily.DailyRoutes, routes_project.ProjectRoutes,
                  routes_lore.LoreRoutes, routes_misc.MiscRoutes, routes_themes.ThemeRoutes, QuietHandler):
    """在静态服务旁边挂三个只服务本机的 API。"""

    server_version = "WritingStudio/1.1"

    # ---------- 工具 ----------
    def _json(self, obj, code=200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        try:
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)
        except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError):
            # 前端切页 / 关窗口时会主动断开，属于正常现象；
            # 不吞掉的话 startup.log 每关一次窗口就多一段堆栈，真正的问题反而被埋掉。
            pass

    def _body(self):
        """读请求体；解析失败返回 (None, 错误信息)。"""
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            length = 0
        if length <= 0:
            return None, "请求体为空"
        if length > 96 * 1024 * 1024:
            # 长图接口的 PNG base64 上限是 48 MB，留足余量；再大就直接拒绝
            return None, "内容有点太大了，没法一次传完"
        raw = self.rfile.read(length)
        try:
            data = json.loads(raw.decode("utf-8") or "{}")
        except Exception:
            return None, "请求体不是合法 JSON"
        if not isinstance(data, dict):
            return None, "请求体必须是 JSON 对象"
        return data, None

    # ---------- 路由 ----------
    # ---------- 路由 ----------
    # 新增接口：在表里加一行，再写对应的 _api_xxx 方法即可（方法必须留在类内）。
    GET_ROUTES = {
        "/api/health": "_api_health",
        "/api/fonts": "_api_fonts",
        "/api/doc": "_api_doc",
        "/api/history": "_api_history",
        "/api/history/content": "_api_history_content",
        "/api/library": "_api_library",
        "/api/readhistory": "_api_readhistory",
        "/api/library/search": "_api_library_search",
        "/api/cover": "_api_cover",
        "/api/openfile": "_api_openfile",
        "/api/project/cover": "_api_project_cover",
        "/api/book": "_api_book",
        "/api/epub": "_api_epub",
        "/api/globalsearch": "_api_globalsearch",
        "/api/lore/appearances": "_api_lore_appearances",
        "/api/epub/asset": "_api_epub_asset",
        "/api/projects": "_api_projects",
        "/api/project": "_api_project",
        "/api/project/trash": "_api_project_trash",
        "/api/settings": "_api_settings_get",
        "/api/themes": "_api_themes_get",
        "/api/lore": "_api_lore_get",
        "/api/stats": "_api_stats",
        "/api/selfcheck": "_api_selfcheck",
        "/api/audio": "_api_audio",
        "/api/music": "_api_music_get",
        "/api/music/prefs": "_api_music_prefs_get",
        "/api/music/state": "_api_music_state",
    }

    POST_ROUTES = {
        "/api/save": "_api_save",
        "/api/import": "_api_import",
        "/api/book/progress": "_api_progress",
        "/api/readhistory": "_api_readhistory_post",
        "/api/library/rename": "_api_library_rename",
        "/api/library/delete": "_api_library_delete",
        "/api/library/cover": "_api_library_cover",
        "/api/library/favorite": "_api_library_favorite",
        "/api/library/tags": "_api_library_tags",
        "/api/library/note": "_api_library_note",
        "/api/saveas": "_api_saveas",
        "/api/projects": "_api_project_create",
        "/api/project/chapter": "_api_project_chapter",
        "/api/project/append": "_api_project_append",
        "/api/project/rename": "_api_project_rename",
        "/api/project/delete": "_api_project_delete",
        "/api/project/remove": "_api_project_remove",
        "/api/project/move": "_api_project_move",
        "/api/project/import": "_api_project_import",
        "/api/project/cover": "_api_project_cover_set",
        "/api/project/bind": "_api_project_bind",
        "/api/project/trash/restore": "_api_project_trash_restore",
        "/api/project/trash/purge": "_api_project_trash_purge",
        "/api/export": "_api_export",
        "/api/export/epub": "_api_export_epub",
        "/api/export/image": "_api_export_image",
        "/api/openfolder": "_api_openfolder",
        "/api/settings": "_api_settings_set",
        "/api/themes": "_api_themes_set",
        "/api/themes/delete": "_api_themes_delete",
        "/api/themes/import": "_api_themes_import",
        "/api/backup/all": "_api_backup_all",
        "/api/backup/restore": "_api_backup_restore",
        "/api/lore": "_api_lore_set",
        "/api/lore/export": "_api_lore_export",
        "/api/lore/import": "_api_lore_import",
        "/api/music/prefs": "_api_music_prefs_set",
        "/api/music": "_api_music",
    }

    def do_GET(self):
        path = urlparse(self.path).path
        name = self.GET_ROUTES.get(path)
        if name:
            getattr(self, name)()
            return
        if path in ("/", "/index.html"):
            idx = os.path.join(self.directory, "index.html")
            if os.path.isfile(idx):
                with open(idx, "r", encoding="utf-8") as f:
                    html = f.read()
                meta = '<meta name="ws-token" content="%s">' % API_TOKEN
                if "<head>" in html:
                    html = html.replace("<head>", "<head>\n  " + meta, 1)
                else:
                    html = meta + "\n" + html
                body = html.encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                self.wfile.write(body)
                return
        super().do_GET()

    def do_POST(self):
        if self.headers.get("X-WS-Token") != API_TOKEN:
            self._json({"ok": False, "error": "本地访问令牌已失效，请刷新页面重试"}, 403)
            return
        name = self.POST_ROUTES.get(urlparse(self.path).path)
        if name:
            getattr(self, name)()
            return
        self._json({"ok": False, "error": "未知的接口地址"}, 404)

    # ---------- 留在 AppHandler 的接口（会改模块级全局 / 基础工具） ----------
    def _api_openfile(self):
        """取走待打开的文本（启动参数或另一个实例转交），前端拿到后切日常打开。"""
        global PENDING_OPEN
        path = PENDING_OPEN
        PENDING_OPEN = ""
        if not path:
            path = take_open_request()
        if path:
            EXTRA_ALLOWED.add(os.path.normcase(path))
        self._json({"ok": True, "path": path})


    @write_locked
    def _api_backup_all(self):
        """把 data 下核心用户数据打成 zip（放在导出目录）。"""
        try:
            out, count, size = store.data_backup(EXPORTS_ROOT)
            self._json({"ok": True, "path": out, "files": count, "bytes": size})
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)

    @write_locked
    def _api_backup_restore(self):
        """从 zip 备份恢复核心数据；恢复前自动备份当前数据。"""
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        ok, info = store.data_restore((payload.get("path") or ""), EXPORTS_ROOT)
        if not ok:
            self._json({"ok": False, "error": info}, 400)
            return
        global DEFAULT_SAVE_DIR
        DEFAULT_SAVE_DIR = _read_default_save_dir()
        _inject_route_globals()
        self._json({"ok": True, **info})


    @write_locked
    def _api_settings_set(self):
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        settings = payload.get("settings")
        if not isinstance(settings, dict):
            self._json({"ok": False, "error": "settings 必须是对象"}, 400)
            return
        try:
            p = os.path.join(app_dir(), "data", "settings.json")
            os.makedirs(os.path.dirname(p), exist_ok=True)
            # 内容没变就不写（设置页每次点击/输入都会触发保存，避免刷一堆无意义备份）
            try:
                with open(p, "r", encoding="utf-8") as f:
                    if json.load(f) == settings:
                        self._json({"ok": True, "unchanged": True})
                        return
            except Exception as exc:
                _swallow("_api_settings_set", exc)
            if os.path.exists(p):
                make_backup(p)            # 写前留一份 .bak，损坏时可回退
            tmp = p + ".tmp"
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(settings, f, ensure_ascii=False, indent=2)
            os.replace(tmp, p)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        global DEFAULT_SAVE_DIR
        DEFAULT_SAVE_DIR = str(settings.get("defaultSaveDir") or "").strip()
        _inject_route_globals()
        self._json({"ok": True})

    # ---------- 音乐 ----------
    def _api_music(self):
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        action = (payload.get("action") or "").strip()

        if action == "play":
            path = payload.get("path") or ""
            if not path or not os.path.isfile(path):
                self._json({"ok": False, "error": "找不到音频文件"}, 404)
                return
            ok, msg = music_play(path)
            self._json({"ok": ok, "error": msg or None, "state": music_state()})
            return
        if action == "pause":
            _mci_run(lambda: mci("pause ws_music"))
            self._json({"ok": True, "state": music_state()})
            return
        if action == "resume":
            def resume_job():
                _, mode = mci("status ws_music mode")
                # seek 之后设备会停在 stopped，这时 resume 无效，直接重新 play
                if mode.strip() == "stopped":
                    mci("play ws_music")
                else:
                    mci("resume ws_music")
            _mci_run(resume_job)
            self._json({"ok": True, "state": music_state()})
            return
        if action == "stop":
            music_stop()
            self._json({"ok": True, "state": music_state()})
            return
        if action == "volume":
            raw_vol = payload.get("volume")
            try:                    # 0 是「静音」，不能被 or 75 吃掉
                v = 75 if raw_vol is None or raw_vol == "" else int(raw_vol)
            except (TypeError, ValueError):
                v = 75
            v = max(0, min(100, v))
            global _music_volume
            _music_volume = max(0, min(1000, v * 10))
            _mci_run(lambda: mci("setaudio ws_music volume to %d" % _music_volume))
            self._json({"ok": True, "volume": v})
            return
        if action == "seek":
            try:
                ms = max(0, int(payload.get("position") or 0))
            except (TypeError, ValueError):
                ms = 0

            def seek_job():
                _, before = mci("status ws_music mode")
                mci("seek ws_music to %d" % ms)
                # seek 会把设备停到 stopped：原来在播就接着播，别让用户再点一次
                if before.strip() == "playing":
                    mci("play ws_music")
            _mci_run(seek_job)
            self._json({"ok": True, "state": music_state()})
            return
        self._json({"ok": False, "error": "不太明白这个操作"}, 400)


# --------------------------------------------------------------------------- #
# 外壳
# --------------------------------------------------------------------------- #
def start_server(root, threaded=True):
    handler = functools.partial(AppHandler, directory=root)
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    if threaded:
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, httpd.server_address[1]


def set_app_id():
    """让任务栏用我们自己的图标/分组，而不是 python.exe。"""
    try:
        ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID(APP_ID)
    except Exception as exc:
        _swallow("set_app_id", exc)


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
    """主屏工作区（扣掉任务栏），返回 (w, h)。"""
    try:
        import ctypes.wintypes as wt
        rc = wt.RECT()
        if ctypes.windll.user32.SystemParametersInfoW(0x0030, 0, ctypes.byref(rc), 0):
            w, h = int(rc.right - rc.left), int(rc.bottom - rc.top)
            if w > 0 and h > 0:
                return w, h
    except Exception:
        pass
    try:
        user32 = ctypes.windll.user32
        return user32.GetSystemMetrics(0), user32.GetSystemMetrics(1)
    except Exception:
        return 1280, 800


def virtual_screen():
    """所有显示器拼成的桌面范围（多显示器），返回 (x, y, w, h)。"""
    try:
        u = ctypes.windll.user32
        x, y = int(u.GetSystemMetrics(76)), int(u.GetSystemMetrics(77))
        w, h = int(u.GetSystemMetrics(78)), int(u.GetSystemMetrics(79))
        if w > 0 and h > 0:
            return x, y, w, h
    except Exception:
        pass
    return 0, 0, 1280, 800


WINDOW_STATE_VERSION = 3


def window_state_file():
    return os.path.join(app_dir(), "data", "window.json")


def load_window_state():
    """上次关闭时的窗口几何（没有就返回空字典）。"""
    try:
        with open(window_state_file(), "r", encoding="utf-8") as f:
            data = json.load(f)
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def save_window_state(w):
    try:
        p = window_state_file()
        os.makedirs(os.path.dirname(p), exist_ok=True)
        data = {
            "v": WINDOW_STATE_VERSION,
            "x": int(w.x), "y": int(w.y),
            "width": int(w.width), "height": int(w.height),
        }
        tmp = p + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False)
        os.replace(tmp, p)
    except Exception as exc:
        _swallow("save_window_state", exc)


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

    def set_title(self, title):
        """把桌面窗口标题改成工坊名（前端首次命名 / 设置里改名时调用）。"""
        w = self._win()
        if not w:
            return False
        try:
            t = str(title or "").strip()[:60] or APP_NAME
            w.set_title(t)
            return True
        except Exception:
            return False

    def window_rect(self):
        """当前窗口的位置与尺寸（无边框窗口自绘缩放的起点）。"""
        w = self._win()
        if not w:
            return {"ok": False, "error": "窗口不可用"}
        try:
            return {"ok": True, "x": w.x, "y": w.y,
                    "width": w.width, "height": w.height}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def window_resize(self, width, height):
        """无边框窗口的边缘拖拽缩放：四周都能拉。"""
        w = self._win()
        if not w:
            return {"ok": False, "error": "窗口不可用"}
        try:
            w.resize(max(900, int(width)), max(600, int(height)))
            return {"ok": True}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def window_move(self, x, y):
        """拖左右/上下边缘时窗口本身也要跟着移动。"""
        w = self._win()
        if not w:
            return {"ok": False, "error": "窗口不可用"}
        try:
            w.move(int(x), int(y))
            return {"ok": True}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def window_set_rect(self, x, y, width, height):
        """一次设置位置与尺寸：拖边缘只调这一个，避免 resize+move 的中间态抖动。

        优先走 Win32 SetWindowPos（一次原子调用，物理像素，不等 pywebview 的两次
        resize()+move()），失败再退回 pywebview。"""
        w = self._win()
        if not w:
            return {"ok": False, "error": "窗口不可用"}
        try:
            width = max(1180, int(width))
            height = max(700, int(height))
            x = int(x)
            y = int(y)
            done = False
            try:
                user32 = ctypes.windll.user32
                from ctypes import wintypes
                user32.SetWindowPos.argtypes = [wintypes.HWND, wintypes.HWND,
                                                ctypes.c_int, ctypes.c_int,
                                                ctypes.c_int, ctypes.c_int, ctypes.c_uint]
                user32.SetWindowPos.restype = wintypes.BOOL
                hw = w.native.Handle          # pythonnet System.IntPtr，不能直接 int()
                try:
                    hwnd = int(hw.ToInt32())
                except AttributeError:
                    hwnd = int(hw)
                try:
                    scale = float(w.native._scale) or 1.0
                except Exception:
                    try:
                        scale = user32.GetDpiForWindow(hwnd) / 96.0
                    except Exception:
                        scale = 1.0
                SWP_NOZORDER = 0x0004
                SWP_NOACTIVATE = 0x0010
                ok = user32.SetWindowPos(
                    hwnd, 0,
                    int(round(x * scale)), int(round(y * scale)),
                    int(round(width * scale)), int(round(height * scale)),
                    SWP_NOZORDER | SWP_NOACTIVATE)
                done = bool(ok)
            except Exception as exc:
                _swallow("window_set_rect.win32", exc)
                done = False
            if not done:
                w.resize(width, height)
                w.move(x, y)
            return {"ok": True, "x": x, "y": y, "width": width, "height": height}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    _closing_state = None      # main() 注册的关窗握手状态：{"allowed", "requested", "done": Event}

    def flush_done(self):
        """前端把未保存内容落盘完成（关窗握手用）：放行后端的最后一步关窗。"""
        st = type(self)._closing_state
        if st and st.get("done") is not None:
            st["done"].set()
        return True

    def close(self):
        w = self._win()
        if w:
            save_window_state(w)      # 关窗前记住位置与尺寸
            st = type(self)._closing_state
            if st is not None:
                st["allowed"] = True  # 前端落盘后再调的：直接放行，不再握手
            w.destroy()

    def pick_file(self):
        """原生「打开文件」对话框；取消返回空串（浏览器模式下前端会降级为手输路径）。"""
        w = self._win()
        if not w:
            return ""
        try:
            res = w.create_file_dialog(
                webview.OPEN_DIALOG,
                directory=os.path.dirname(MAIN_DOC),
                allow_multiple=False,
                file_types=("文本文件 (*.txt)", "所有文件 (*.*)"),
            )
        except Exception:
            return ""
        return res[0] if res else ""

    def open_external(self, url):
        """在系统默认浏览器里打开 http/https 链接（发布页快捷跳转）。"""
        u = str(url or "").strip()
        if not re.match(r"^https?://", u, re.I):
            return {"ok": False, "error": "链接要以 http:// 或 https:// 开头"}
        try:
            if sys.platform.startswith("win"):
                os.startfile(u)
            else:
                import webbrowser
                webbrowser.open(u)
            return {"ok": True}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def pick_backup(self):
        """原生「打开文件」对话框：选择一个 .zip 备份。"""
        w = self._win()
        if not w:
            return ""
        try:
            res = w.create_file_dialog(
                webview.OPEN_DIALOG,
                directory=os.path.join(app_dir(), "data"),
                allow_multiple=False,
                file_types=("备份文件 (*.zip)", "所有文件 (*.*)"),
            )
        except Exception:
            return ""
        return res[0] if res else ""

    def pick_files(self):
        """原生「打开文件」对话框，允许多选（批量导入 txt）。"""
        w = self._win()
        if not w:
            return []
        try:
            res = w.create_file_dialog(
                webview.OPEN_DIALOG,
                directory=os.path.dirname(MAIN_DOC),
                allow_multiple=True,
                file_types=("书籍 (*.txt;*.md;*.epub)", "文本文件 (*.txt;*.md)", "EPUB (*.epub)", "所有文件 (*.*)"),
            )
        except Exception:
            return []
        if not res:
            return []
        if isinstance(res, str):
            return [res]
        return list(res)

    def pick_save(self, default_name, default_dir=None):
        """原生「另存为」对话框；取消返回空串。可传入默认保存文件夹作为起始目录。"""
        w = self._win()
        if not w:
            return ""
        start_dir = os.path.dirname(MAIN_DOC)
        if default_dir and os.path.isdir(str(default_dir)):
            start_dir = str(default_dir)
        try:
            res = w.create_file_dialog(
                webview.SAVE_DIALOG,
                directory=start_dir,
                save_filename=default_name or "未命名.txt",
                file_types=("文本文件 (*.txt)", "所有文件 (*.*)"),
            )
        except Exception:
            return ""
        if not res:
            return ""
        return res if isinstance(res, str) else res[0]

    def pick_folder(self):
        """原生「选择文件夹」对话框（设置默认保存文件夹用）；取消返回空串。"""
        w = self._win()
        if not w:
            return ""
        start_dir = os.path.dirname(MAIN_DOC)
        if DEFAULT_SAVE_DIR and os.path.isdir(DEFAULT_SAVE_DIR):
            start_dir = DEFAULT_SAVE_DIR
        try:
            res = w.create_file_dialog(
                webview.FOLDER_DIALOG,
                directory=start_dir,
                allow_multiple=False,
            )
        except Exception:
            return ""
        if not res:
            return ""
        return res if isinstance(res, str) else res[0]

    def pick_image(self):
        """原生「选择图片」对话框（书卡封面用）；取消返回空串。"""
        w = self._win()
        if not w:
            return ""
        try:
            res = w.create_file_dialog(
                webview.OPEN_DIALOG,
                directory=covers_dir(),
                allow_multiple=False,
                file_types=("图片 (*.jpg;*.jpeg;*.png;*.webp;*.gif)", "所有文件 (*.*)"),
            )
        except Exception:
            return ""
        if not res:
            return ""
        return res if isinstance(res, str) else res[0]

    def clipboard_get(self):
        """读系统剪贴板（右键「粘贴」用）。"""
        return _clipboard_get()

    def clipboard_set(self, text):
        """写系统剪贴板（右键「复制 / 剪切」用）。"""
        return _clipboard_set(text)

    def pos(self):
        w = self._win()
        return {"x": w.x, "y": w.y} if w else {"x": 0, "y": 0}

    def move(self, x, y):
        w = self._win()
        if w:
            w.move(int(x), int(y))
        return True


def _strip_caption(window):
    """去掉系统标题栏，同时保留四周可拖拽缩放。

    要点：只在 Win32 层去掉 WS_CAPTION 是没用的——WinForms 在窗口激活/resize 时
    会按 FormBorderStyle 把标题栏加回来（用户看到的就是「上面多了条系统标题栏」）。
    所以先用 pythonnet 把窗体的 FormBorderStyle 设成 None，再由 Win32 补回
    WS_THICKFRAME，让 Windows 负责边缘拖拽缩放。
    """
    try:
        from ctypes import wintypes

        user32 = ctypes.windll.user32
        user32.GetWindowLongW.argtypes = [wintypes.HWND, ctypes.c_int]
        user32.GetWindowLongW.restype = ctypes.c_long
        user32.SetWindowLongW.argtypes = [wintypes.HWND, ctypes.c_int, ctypes.c_long]
        user32.SetWindowLongW.restype = ctypes.c_long
        user32.SetWindowPos.argtypes = [wintypes.HWND, wintypes.HWND, ctypes.c_int,
                                        ctypes.c_int, ctypes.c_int, ctypes.c_int,
                                        ctypes.c_uint]
        user32.FindWindowW.argtypes = [wintypes.LPCWSTR, wintypes.LPCWSTR]
        user32.FindWindowW.restype = wintypes.HWND

        hwnd = 0
        # 1) 首选：WinForms 层把边框设成 None（框架层去掉标题栏，不会被还原）
        try:
            import clr  # noqa: F401  pythonnet 由 pywebview 一起打包

            clr.AddReference("System.Windows.Forms")
            from System.Windows.Forms import Application, FormBorderStyle

            forms = list(Application.OpenForms)
            if forms:
                form = forms[0]
                form.FormBorderStyle = getattr(FormBorderStyle, "None")
                hwnd = int(form.Handle)
                _boot_log("strip_caption: 窗体 %r 已设为无边框" % form.Text)
            else:
                _boot_log("strip_caption: Application.OpenForms 为空")
        except Exception as exc:
            _boot_log("strip_caption: pythonnet 路径失败 %s" % exc)

        # 2) 兜底：按窗口标题找
        if not hwnd:
            try:
                hwnd = int(user32.FindWindowW(None, APP_NAME) or 0)
            except Exception:
                hwnd = 0
        if not hwnd:
            _boot_log("strip_caption: 拿不到窗口句柄")
            return

        GWL_STYLE = -16
        WS_CAPTION = 0x00C00000
        WS_THICKFRAME = 0x00040000
        WS_MINIMIZEBOX = 0x00020000
        WS_MAXIMIZEBOX = 0x00010000
        WS_SYSMENU = 0x00080000

        style = user32.GetWindowLongW(hwnd, GWL_STYLE)
        style = (style | WS_THICKFRAME | WS_MINIMIZEBOX | WS_MAXIMIZEBOX | WS_SYSMENU) & ~WS_CAPTION
        user32.SetWindowLongW(hwnd, GWL_STYLE, style)

        SWP_NOSIZE = 0x0001
        SWP_NOMOVE = 0x0002
        SWP_NOZORDER = 0x0004
        SWP_FRAMECHANGED = 0x0020
        user32.SetWindowPos(hwnd, 0, 0, 0, 0, 0,
                            SWP_NOSIZE | SWP_NOMOVE | SWP_NOZORDER | SWP_FRAMECHANGED)

        after = user32.GetWindowLongW(hwnd, GWL_STYLE)
        _boot_log("strip_caption: style=0x%08X caption=%s thick=%s" % (
            after, bool(after & WS_CAPTION), bool(after & WS_THICKFRAME)))
    except Exception as exc:
        _boot_log("strip_caption 失败: %s" % exc)


def _watch_caption(window):
    """后台线程：持续保证窗口没有系统标题栏。

    WinForms 会在窗口激活 / 尺寸变化时按 FormBorderStyle 把 WS_CAPTION 加回来，
    所以这里轮询校正（开销只有两次 Get/SetWindowLong），不阻塞 GUI 线程。
    """
    def loop():
        try:
            user32 = ctypes.windll.user32
            user32.FindWindowW.argtypes = [ctypes.c_wchar_p, ctypes.c_wchar_p]
            user32.FindWindowW.restype = ctypes.c_void_p
            GWL_STYLE = -16
            WS_CAPTION = 0x00C00000
            WS_THICKFRAME = 0x00040000
            WS_MINIMIZEBOX = 0x00020000
            WS_MAXIMIZEBOX = 0x00010000
            WS_SYSMENU = 0x00080000
            SWP = 0x1 | 0x2 | 0x4 | 0x20        # NOSIZE | NOMOVE | NOZORDER | FRAMECHANGED

            hwnd = 0
            for _ in range(150):                 # 最多等 15 秒窗口出现
                hwnd = int(user32.FindWindowW(None, APP_NAME) or 0)
                if hwnd:
                    break
                time.sleep(0.1)
            if not hwnd:
                _boot_log("watch_caption: 找不到窗口")
                return
            _boot_log("watch_caption: hwnd=%d" % hwnd)

            fixed = 0
            while True:
                try:
                    style = user32.GetWindowLongW(hwnd, GWL_STYLE)
                    if style & WS_CAPTION:
                        new = (style | WS_THICKFRAME | WS_MINIMIZEBOX |
                               WS_MAXIMIZEBOX | WS_SYSMENU) & ~WS_CAPTION
                        user32.SetWindowLongW(hwnd, GWL_STYLE, new)
                        user32.SetWindowPos(hwnd, 0, 0, 0, 0, 0, SWP)
                        fixed += 1
                        if fixed <= 5:
                            _boot_log("watch_caption: 去掉标题栏 0x%08X -> 0x%08X" % (style, new))
                except Exception as exc:
                    _swallow("loop", exc)
                time.sleep(0.5)
        except Exception as exc:
            _boot_log("watch_caption 失败: %s" % exc)

    threading.Thread(target=loop, name="ws-caption", daemon=True).start()


def main():
    global PENDING_OPEN
    _boot_log("main enter, argv=%r" % (sys.argv,))
    set_app_id()
    serve_only = "--serve-only" in sys.argv

    # 「打开方式」把 txt 作为参数传进来时，放行该文件并记下待打开
    open_path = pick_open_arg(sys.argv)
    if open_path:
        EXTRA_ALLOWED.add(os.path.normcase(open_path))
        PENDING_OPEN = open_path

    # 只跑 HTTP 服务时不受单实例限制（调试 / 自动化测试用）
    if not serve_only and not single_instance():
        # 已经有实例在跑：把这次要打开的文件转交给它，自己退出
        if open_path:
            queue_open_request(open_path)
        print(APP_NAME + "物语工坊已经在运行啦")
        return 0

    root = web_root()
    if not os.path.isdir(root):
        print("找不到 web 目录：", root)
        return 1

    httpd, port = start_server(root, threaded=not serve_only)
    url = "http://127.0.0.1:%d/index.html" % port

    # 只跑 HTTP 服务、不开窗口（调试 API / 自动化测试用）
    if serve_only:
        print("http://127.0.0.1:%d/" % port, flush=True)
        try:
            httpd.serve_forever()           # 这一种模式由主线程自己跑（不再另起线程）
        except KeyboardInterrupt:
            pass
        finally:
            try:
                httpd.server_close()
            except Exception as exc:
                _swallow("server_close", exc)
            music_close()
        return 0

    framed = "--framed" in sys.argv          # 调试时用系统边框，便于移动窗口
    sw, sh = work_area()
    st = load_window_state()
    # 旧版 window.json（无 v 字段）的默认窗口偏小，首次升级时忽略旧几何，
    # 按新的较大默认尺寸居中打开；之后用户自己的窗口大小仍照常记住。
    try:
        if int(st.get("v") or 0) < WINDOW_STATE_VERSION:
            st = {}
    except Exception:
        st = {}
    default_w = min(2200, max(1120, int(sw * 0.96)))
    default_h = min(1360, max(720, int(sh * 0.96)))
    width = int(st.get("width") or default_w)
    height = int(st.get("height") or default_h)
    width = max(1, min(width, sw))
    height = max(1, min(height, sh))
    x = int(st.get("x", max(0, (sw - width) // 2)))
    y = int(st.get("y", max(0, (sh - height) // 2)))
    # 上次的位置只要还落在某块屏幕的桌面范围内就保留；完全脱离才回主屏居中
    vx, vy, vw, vh = virtual_screen()
    if x + width <= vx or x >= vx + vw or y + height <= vy or y >= vy + vh:
        x = max(0, (sw - width) // 2)
        y = max(0, (sh - height) // 2)

    window = webview.create_window(
        APP_NAME,
        url,
        width=width,
        height=height,
        x=x,
        y=y,
        min_size=(1180, 700),
        frameless=not framed,
        easy_drag=False,                      # 自己实现标题栏拖动，避免干扰正文选择
        background_color="#12161c",
        js_api=Api(),
    )
    window  # noqa: B018 - 持有引用，防止被回收

    # ---------- 关窗握手：拦下关闭 → 通知前端落盘 → flush_done 或 3 秒超时 → 再关窗 ----------
    closing_state = {"allowed": False, "requested": False, "done": threading.Event()}
    Api._closing_state = closing_state

    def _eval_before_close(win):
        try:
            win.evaluate_js("window.__wsBeforeClose && window.__wsBeforeClose()")
        except Exception as exc:
            _swallow("_eval_before_close", exc)

    def _finish_close(win):
        threading.Thread(target=_eval_before_close, args=(win,), daemon=True).start()
        closing_state["done"].wait(3.0)          # 兜底：最多等 3 秒
        closing_state["allowed"] = True
        try:
            save_window_state(win)
        except Exception as exc:
            _swallow("_finish_close", exc)
        try:
            win.destroy()
        except Exception as exc:
            _swallow("_finish_close", exc)

    def _on_closing():
        if closing_state["allowed"]:
            return None                          # 放行（不取消关闭）
        if closing_state["requested"]:
            return False
        closing_state["requested"] = True
        threading.Thread(target=_finish_close, args=(window,), daemon=True).start()
        return False                             # 先取消这次关闭，等前端落盘

    try:
        window.events.closing += _on_closing
    except Exception as exc:
        _boot_log("closing handler 注册失败: %r" % (exc,))

    try:
        # private_mode 默认 True 会让 localStorage 每次启动都清空（音乐状态、滑块值全丢），
        # 这里改成持久化，并把 WebView2 的存储目录放进 data/，保持绿色目录自包含。
        storage = os.path.join(app_dir(), "data", "webview")
        try:
            os.makedirs(storage, exist_ok=True)
        except Exception:
            storage = None
        webview.start(
            debug=bool(os.environ.get("WS_DEBUG")),
            private_mode=False,
            storage_path=storage,
        )
    finally:
        httpd.shutdown()
    return 0


if __name__ == "__main__":
    sys.exit(main())
