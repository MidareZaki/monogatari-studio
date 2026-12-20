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
    except Exception:
        pass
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
    except Exception:
        pass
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
    except Exception:
        pass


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
    except Exception:
        pass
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
    except Exception:
        pass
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
    except Exception:
        pass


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
    except Exception:
        pass


def music_close():
    try:
        _mci_run(lambda: mci("close ws_music"))
    except Exception:
        pass


def music_play(path):
    """打开并播放一个音频文件；返回 (ok, error)。"""
    ext = os.path.splitext(path)[1].lower()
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
    except Exception:
        pass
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
        except Exception:
            pass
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

# 保存写盘的最后一道保险：同一时刻只允许一个保存请求在写（前端已排队，这里兜底）
WRITE_LOCK = threading.Lock()


def write_locked(fn):
    """串行化「读-改-写」类接口：同一时刻只允许一个写请求落地。

    注意：WRITE_LOCK 是 threading.Lock（不可重入）。已经在自己体内 `with WRITE_LOCK`
    的三个接口（_api_save / _api_saveas / _api_project_chapter）不要再叠这个装饰器。
    """
    @functools.wraps(fn)
    def wrapper(self, *args, **kwargs):
        with WRITE_LOCK:
            return fn(self, *args, **kwargs)
    return wrapper


# data/backups 里数据 JSON 的容错备份前缀（不是稿件历史，/api/history 要跳过它们）
DATA_JSON_BACKUP_PREFIXES = (
    "settings.json.", "library.json.", "lore.json.", "stats.json.", "music_prefs.json.",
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
    except Exception:
        pass
    return list(FALLBACK_FONTS), False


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
        "/api/backup/all": "_api_backup_all",
        "/api/backup/restore": "_api_backup_restore",
        "/api/lore": "_api_lore_set",
        "/api/lore/export": "_api_lore_export",
        "/api/lore/import": "_api_lore_import",
        "/api/music/prefs": "_api_music_prefs_set",
        "/api/music": "_api_music",
    }

    def do_GET(self):
        name = self.GET_ROUTES.get(urlparse(self.path).path)
        if name:
            getattr(self, name)()
            return
        super().do_GET()

    def do_POST(self):
        name = self.POST_ROUTES.get(urlparse(self.path).path)
        if name:
            getattr(self, name)()
            return
        self._json({"ok": False, "error": "未知接口"}, 404)

    # ---------- 具体接口 ----------
    def _api_health(self):
        self._json({
            "ok": True,
            "app": "WritingStudio",
            "doc": MAIN_DOC,
            "doc_exists": os.path.isfile(MAIN_DOC),
            "workspace": WORKSPACE_ROOT,
            "data_dir": os.path.join(app_dir(), "data"),
            "time": time.strftime("%H:%M:%S"),
        })

    def _api_stats(self):
        self._json({"ok": True, "stats": compute_stats()})

    def _api_music_get(self):
        d, items = music_list()
        self._json({"ok": True, "dir": d, "rel": music_display_dir(), "items": items,
                    "state": music_state()})

    def _api_music_state(self):
        self._json({"ok": True, "state": music_state()})

    def _api_openfolder(self):
        """打开数据/工作区/导出/音乐目录（Windows 专属，失败静默）。POST {} 默认音乐目录。"""
        what = "music"
        try:
            payload, _err = self._body()
            if isinstance(payload, dict) and payload.get("what"):
                what = str(payload.get("what"))
        except Exception:
            pass
        if what == "data":
            d = os.path.join(app_dir(), "data")
        elif what == "workspace":
            d = WORKSPACE_ROOT
        elif what == "exports":
            d = EXPORTS_ROOT
        else:
            d = music_dir()
        try:
            os.makedirs(d, exist_ok=True)
            os.startfile(d)
            self._json({"ok": True, "dir": d, "what": what})
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)

    def _api_selfcheck(self):
        """一键自检：目录可写、主稿/项目/导出/备份/音乐目录、WebView2 存储。"""
        items = []

        def add(key, label, status, detail):
            items.append({"key": key, "label": label, "status": status, "detail": str(detail)})

        def writable(d):
            try:
                os.makedirs(d, exist_ok=True)
                probe = os.path.join(d, ".ws_probe_%d" % os.getpid())
                with open(probe, "w", encoding="utf-8") as f:
                    f.write("ok")
                os.remove(probe)
                return True, ""
            except Exception as exc:
                return False, str(exc)

        data_dir = os.path.join(app_dir(), "data")
        ok, err = writable(data_dir)
        add("data_dir", "数据目录可写", "ok" if ok else "bad", data_dir if ok else (data_dir + "：" + err))

        ok, err = writable(WORKSPACE_ROOT)
        add("workspace", "工作区目录可写", "ok" if ok else "bad",
            WORKSPACE_ROOT if ok else (WORKSPACE_ROOT + "：" + err))

        if os.path.isfile(MAIN_DOC):
            add("doc", "主稿文件", "ok", MAIN_DOC)
        else:
            add("doc", "主稿文件", "skip", "还没有主稿（新建标签或打开文件开始写作）：" + MAIN_DOC)

        for key, label, d in (
            ("projects", "连载项目目录", PROJECTS_ROOT),
            ("exports", "导出目录", EXPORTS_ROOT),
            ("backup", "备份目录", backup_dir()),
            ("music", "音乐目录", music_dir()),
        ):
            ok, err = writable(d)
            add(key, label, "ok" if ok else "bad", d if ok else (d + "：" + err))

        wv = os.path.join(data_dir, "webview")
        if os.path.isdir(wv):
            add("webview", "WebView2 存储", "ok", wv)
        else:
            add("webview", "WebView2 存储", "skip", "首次保存设置后自动创建")

        if DEFAULT_SAVE_DIR:
            ok, err = writable(DEFAULT_SAVE_DIR)
            add("default_save", "默认保存文件夹", "ok" if ok else "bad",
                DEFAULT_SAVE_DIR if ok else (DEFAULT_SAVE_DIR + "：" + err))
        else:
            add("default_save", "默认保存文件夹", "skip", "还没设置，可以在「设置 → 数据与备份」里配好")

        # 本次运行里有数据文件读失败、已从 .bak 回退：在自检里亮出来
        for note in list(store.FALLBACK_NOTES):
            add("fallback", "数据回退", "bad", note)

        self._json({"ok": True, "items": items})

    def _api_doc(self):
        qs = parse_qs(urlparse(self.path).query)
        path = (qs.get("path") or [MAIN_DOC])[0]
        if not path:
            self._json({"ok": False, "error": "缺少 path"}, 400)
            return
        # 先校验白名单再看文件在不在，避免通过 404/403 的差异探测任意路径是否存在
        if not path_allowed(path):
            self._json({"ok": False, "error": "路径不在允许范围内"}, 403)
            return
        if not os.path.isfile(path):
            self._json({"ok": False, "error": "没找到这个文件：%s" % path}, 404)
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
        with WRITE_LOCK:
            return self._api_save_impl()

    def _api_save_impl(self):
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
            prev_chars = 0
            if os.path.isfile(path):
                cur, enc, newline = read_text(path)
                prev_chars = count_chars(cur)
                # 内容没变就不写：避免无意义地改 mtime、刷备份、动换行
                if cur == text:
                    st = os.stat(path)
                    stats_add(path, count_chars(text), prev_chars)   # 内容没变也要记基线，否则下次增加算不进去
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
            stats_add(path, count_chars(text), prev_chars)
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

    def _api_saveas(self):
        with WRITE_LOCK:
            return self._api_saveas_impl()

    def _api_saveas_impl(self):
        """另存为：写到用户选定的绝对路径。

        与 /api/save 的区别：这里不受 ALLOW_ROOTS 限制（位置由系统保存对话框
        确认过），但仍要求绝对路径、父目录已存在、扩展名是文本，且只放行这一个
        文件——写成功后它才进入本次运行的放行集合，后续 Ctrl+S 才能写回。
        """
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        raw = (payload.get("path") or "").strip().strip('"')
        text = payload.get("text")
        if not raw:
            self._json({"ok": False, "error": "缺少保存路径"}, 400)
            return
        if text is None:
            self._json({"ok": False, "error": "缺少 text"}, 400)
            return
        path = os.path.abspath(os.path.expanduser(raw))
        if os.path.splitext(path)[1].lower() not in (".txt", ".md", ".markdown"):
            self._json({"ok": False, "error": "只能另存为 .txt 或 .md 文件"}, 400)
            return
        parent = os.path.dirname(path)
        if not os.path.isdir(parent):
            self._json({"ok": False, "error": "目录不存在：%s" % parent}, 400)
            return
        if os.path.isdir(path):
            self._json({"ok": False, "error": "这个位置是文件夹，不能直接覆盖"}, 400)
            return
        try:
            prev_chars = count_chars(read_text(path)[0]) if os.path.isfile(path) else 0
            if os.path.isfile(path):
                make_backup(path)
            atomic_write(path, text, "utf-8-sig", "\r\n")
            EXTRA_ALLOWED.add(os.path.normcase(path))
            stats_add(path, count_chars(text), prev_chars)
            st = os.stat(path)
            self._json({
                "ok": True,
                "path": path,
                "name": os.path.basename(path),
                "size": st.st_size,
                "chars": len(text),
                "time": time.strftime("%H:%M:%S"),
            })
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)

    def _api_history(self):
        """列出快照：data/backups 下的 .bak，按文件名（含时间戳）倒序。

        数据 JSON（settings / library / lore / stats 等）的容错备份也放在
        data/backups（名字形如 <file>.json.<stamp>.bak），它们不是稿件历史，
        这里要排除掉，否则历史列表会被设置/设定的备份挤满。
        """
        try:
            d = backup_dir()
            items = []
            for fn in os.listdir(d):
                if not fn.endswith(".bak"):
                    continue
                if any(fn.startswith(pfx) for pfx in DATA_JSON_BACKUP_PREFIXES):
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

    # ---------- 书库：导入 / 列表 / 读章节 / 进度 ----------
    def _api_library(self):
        lib = load_library()
        books = []
        for b in lib["books"]:
            p = b.get("path", "")
            is_epub = (b.get("format") == "epub") or p.lower().endswith(".epub")
            books.append({
                "id": b.get("id") or book_id(p),
                "path": p,
                "format": "epub" if is_epub else "txt",
                "author": b.get("author") or "",
                "epub_cover": b.get("epub_cover") or "",
                "title": b.get("title") or os.path.basename(p),
                "chapters": b.get("chapters", 0),
                "chars": b.get("chars", 0),
                "exists": os.path.isfile(p),
                "mtime": int(os.path.getmtime(p)) if os.path.isfile(p) else 0,
                "favorite": bool(b.get("favorite")) or ("喜欢" in book_tags(b)),
                "tags": book_tags(b),
                "note": b.get("note") or "",
                "cover": b.get("cover") or "",
                "progress": b.get("progress") or {"chap": 0, "ratio": 0},
                "bookmarks": b.get("bookmarks") or [],
            })
        self._json({"ok": True, "books": books})

    def _api_library_search(self):
        """书库正文搜索：返回上下文与所属章节。

        只读 library.json 里登记过的书。书多时不可能一次扫完，所以：
        - 当前正在读的书最先扫，命中排在最前（一组）；其余按文件修改时间从新到旧（另一组）；
        - limit 是每组上限：当前书最多 limit 条，其他书合计最多 limit 条，合并后当前书在前；
        - 单次最多 2 秒 / 192 MB / 5000 条命中（当前书总会扫完，超时只挡住后面的书）；
        - 返回 scanned / books（前端据此告诉用户「还有多少本没扫」）和 curTotal / otherTotal（两组各自命中数）。
        """
        qs = parse_qs(urlparse(self.path).query)
        q = (qs.get("q") or [""])[0].strip()
        if not q:
            self._json({"ok": True, "q": "", "total": 0, "truncated": False,
                        "books": 0, "scanned": 0, "items": []})
            return
        try:
            limit = max(1, min(200, int((qs.get("limit") or ["60"])[0])))
        except ValueError:
            limit = 60
        raw_cur = (qs.get("current") or [""])[0].strip()
        cur_key = os.path.normcase(os.path.abspath(raw_cur)) if raw_cur else ""

        entries = []
        for b in load_library()["books"]:
            p = b.get("path") or ""
            if not p or not os.path.isfile(p):
                continue
            try:
                st = os.stat(p)
            except OSError:
                continue
            key = os.path.normcase(os.path.abspath(p))
            entries.append({
                "book": b,
                "path": p,
                "size": st.st_size,
                "mtime": st.st_mtime_ns,
                "cur": bool(cur_key) and key == cur_key,
            })
        # 当前书优先；其余最近修改的优先，保证「刚读过的」一定被覆盖到
        entries.sort(key=lambda e: (0 if e["cur"] else 1, -e["mtime"]))

        needle = q.lower()
        qlen = len(q)
        cur_items = []
        other_items = []                    # 当前书一组在前，其他书一组在后，每组最多 limit 条
        cur_total = 0
        other_total = 0
        scanned = 0
        truncated = False
        scan_budget = 192 * 1024 * 1024
        deadline = time.time() + 2.0

        def emit(e, it):
            nonlocal cur_total, other_total
            if e["cur"]:
                cur_total += 1
                if len(cur_items) < limit:
                    cur_items.append(it)
            else:
                other_total += 1
                if len(other_items) < limit:
                    other_items.append(it)

        for e in entries:
            if scan_budget <= 0 or (cur_total + other_total) >= 5000:
                truncated = True
                break
            # 2 秒预算只限制「其他书」：正在读的那本再大也要扫完
            if not e["cur"] and time.time() > deadline:
                truncated = True
                break
            p = e["path"]
            if p.lower().endswith(".epub"):
                scan_budget -= e["size"]
                try:
                    edata = epub_lib.load_epub(p)
                except Exception:
                    continue
                scanned += 1
                bmeta = e["book"]
                for ci, ch in enumerate(edata["chapters"]):
                    ctext = ch["text"]
                    low = ctext.lower()
                    pos = low.find(needle)
                    while pos >= 0:
                        pre = re.sub(r"\s+", " ", ctext[max(0, pos - 34):pos]).strip()
                        post = re.sub(r"\s+", " ", ctext[pos + qlen:pos + qlen + 34]).strip()
                        emit(e, {
                            "id": bmeta.get("id") or book_id(p),
                            "path": p,
                            "title": bmeta.get("title") or os.path.basename(p),
                            "index": ci,
                            "chapter": ch["title"],
                            "before": pre,
                            "hit": ctext[pos:pos + qlen],
                            "after": post,
                            "cur": e["cur"],
                        })
                        if cur_total + other_total >= 5000:
                            truncated = True
                            break
                        pos = low.find(needle, pos + max(1, qlen))
                    if cur_total + other_total >= 5000:
                        break
                continue
            try:
                if e["cur"]:
                    book = load_book_cached(p)      # 正在读的那本直接吃缓存
                    text, chaps = book["text"], book["chaps"]
                else:
                    text, _, _ = read_text(p)
                    chaps = book_chapters(text)
            except Exception:
                continue
            scan_budget -= e["size"]
            scanned += 1
            low = text.lower()
            starts = [c["start"] for c in chaps]
            pos = low.find(needle)
            while pos >= 0:
                # 二分找命中所在章（chaps 按 start 升序）
                lo, hi = 0, len(starts) - 1
                ci = 0
                while lo <= hi:
                    mid = (lo + hi) // 2
                    if starts[mid] <= pos:
                        ci = mid
                        lo = mid + 1
                    else:
                        hi = mid - 1
                pre = re.sub(r"\s+", " ", text[max(0, pos - 34):pos]).strip()
                post = re.sub(r"\s+", " ", text[pos + qlen:pos + qlen + 34]).strip()
                b = e["book"]
                emit(e, {
                    "id": b.get("id") or book_id(p),
                    "path": p,
                    "title": b.get("title") or os.path.basename(p),
                    "index": ci,
                    "chapter": chaps[ci]["title"] if chaps else "",
                    "before": pre,
                    "hit": text[pos:pos + qlen],
                    "after": post,
                    "cur": e["cur"],
                })
                if cur_total + other_total >= 5000:
                    truncated = True
                    break
                pos = low.find(needle, pos + max(1, qlen))
        self._json({"ok": True, "q": q, "total": cur_total + other_total, "truncated": truncated,
                    "books": len(entries), "scanned": scanned,
                    "curTotal": cur_total, "otherTotal": other_total,
                    "items": cur_items + other_items})

    @write_locked
    def _api_import(self):
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        path = payload.get("path") or ""
        ok, msg = import_path_ok(path)
        if not ok:
            self._json({"ok": False, "error": msg}, 400)
            return
        ext = os.path.splitext(path)[1].lower()
        if ext in EPUB_EXTS:
            try:
                edata = epub_lib.load_epub(path)
            except epub_lib.EpubError as exc:
                self._json({"ok": False, "error": str(exc)}, 400)
                return
            except Exception as exc:
                self._json({"ok": False, "error": "解析 EPUB 失败：%s" % exc}, 500)
                return
            bid = book_id(path)
            lib = load_library()
            entry = {
                "id": bid,
                "path": path,
                "title": edata["title"] or os.path.splitext(os.path.basename(path))[0],
                "author": edata["author"],
                "format": "epub",
                "encoding": "",
                "newline": "",
                "chapters": len(edata["chapters"]),
                "chars": edata["chars"],
                "epub_cover": edata.get("cover_href") or "",
                "progress": {"chap": 0, "ratio": 0},
                "bookmarks": [],
            }
            for i, b in enumerate(lib["books"]):
                if b.get("id") == bid or b.get("path") == path:
                    entry["progress"] = b.get("progress") or entry["progress"]
                    entry["bookmarks"] = b.get("bookmarks") or []
                    if b.get("favorite"):
                        entry["favorite"] = True
                    if b.get("cover"):
                        entry["cover"] = b["cover"]
                    if b.get("tags"):
                        entry["tags"] = b["tags"]
                    if b.get("note"):
                        entry["note"] = b["note"]
                    lib["books"][i] = entry
                    break
            else:
                lib["books"].insert(0, entry)
            save_library(lib)
            self._json({"ok": True, "book": entry,
                        "titles": [c["title"] for c in edata["chapters"]]})
            return
        try:
            text, enc, newline = read_text(path)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        chaps = book_chapters(text)
        bid = book_id(path)
        lib = load_library()
        entry = {
            "id": bid,
            "path": path,
            "title": os.path.splitext(os.path.basename(path))[0],
            "encoding": enc,
            "newline": "CRLF" if newline == "\r\n" else ("CR" if newline == "\r" else "LF"),
            "chapters": len(chaps),
            "chars": count_chars(text),
            "progress": {"chap": 0, "ratio": 0},
            "bookmarks": [],
        }
        for i, b in enumerate(lib["books"]):
            if b.get("id") == bid or b.get("path") == path:
                entry["progress"] = b.get("progress") or entry["progress"]
                entry["bookmarks"] = b.get("bookmarks") or []
                if b.get("favorite"):
                    entry["favorite"] = True
                if b.get("cover"):
                    entry["cover"] = b["cover"]
                lib["books"][i] = entry
                break
        else:
            lib["books"].insert(0, entry)
        save_library(lib)
        self._json({"ok": True, "book": entry, "titles": [c["title"] for c in chaps]})

    def _scan_all_sources(self, q, with_lore=True):
        return search_sources(q, with_lore, PROJECTS_ROOT, MAIN_DOC)

    def _api_lore_appearances(self):
        qs = parse_qs(urlparse(self.path).query)
        q = (qs.get("name") or [""])[0].strip()
        res = self._scan_all_sources(q, with_lore=False)
        total = sum(len(res[k]) for k in ("library", "projects", "daily"))
        self._json({"ok": True, "q": q, "total": total,
                    "library": res["library"], "projects": res["projects"], "daily": res["daily"]})

    def _api_globalsearch(self):
        qs = parse_qs(urlparse(self.path).query)
        q = (qs.get("q") or [""])[0].strip()
        res = self._scan_all_sources(q, with_lore=True)
        total = sum(len(res[k]) for k in ("library", "projects", "daily", "lore"))
        self._json({"ok": True, "q": q, "total": total,
                    "library": res["library"], "projects": res["projects"],
                    "daily": res["daily"], "lore": res["lore"]})

    def _api_epub(self):
        """EPUB 阅读：返回书籍元数据、目录、全部章节标题与指定章节的净化 HTML。"""
        qs = parse_qs(urlparse(self.path).query)
        path = (qs.get("path") or [""])[0]
        if not path or not os.path.isfile(path):
            self._json({"ok": False, "error": "找不到文件"}, 404)
            return
        if not path_allowed(path) and not book_registered(path):
            self._json({"ok": False, "error": "路径不在允许范围内"}, 403)
            return
        try:
            edata = epub_lib.load_epub(path)
        except epub_lib.EpubError as exc:
            self._json({"ok": False, "error": str(exc)}, 400)
            return
        except Exception as exc:
            self._json({"ok": False, "error": "解析 EPUB 失败：%s" % exc}, 500)
            return
        try:
            i = int((qs.get("i") or ["0"])[0])
        except ValueError:
            i = 0
        ch = epub_lib.chapter(edata, i)
        cover_url = ""
        if edata.get("cover_href"):
            cover_url = ("/api/epub/asset?path=" + quote(path, safe="") +
                         "&href=" + quote(edata["cover_href"], safe=""))
        self._json({
            "ok": True,
            "path": path,
            "format": "epub",
            "book_title": edata["title"],
            "author": edata["author"],
            "language": edata["language"],
            "publisher": edata["publisher"],
            "description": edata["description"],
            "cover": cover_url,
            "toc": edata["toc"],
            "titles": [c["title"] for c in edata["chapters"]],
            "chapters": len(edata["chapters"]),
            "chars": edata["chars"],
            "index": ch["index"],
            "title": ch["title"],
            "chapter_title": ch["title"],
            "chapter_html": ch["html"],
            "chapter_text": ch["text"],
            "chapter_chars": ch["chars"],
            "text": ch["text"],
        })

    def _api_epub_asset(self):
        """返回 EPUB 内的图片/封面字节（只允许图片扩展名，防路径穿越）。"""
        qs = parse_qs(urlparse(self.path).query)
        path = (qs.get("path") or [""])[0]
        href = (qs.get("href") or [""])[0]
        if not path or not os.path.isfile(path):
            self._json({"ok": False, "error": "找不到文件"}, 404)
            return
        if not path_allowed(path) and not book_registered(path):
            self._json({"ok": False, "error": "路径不在允许范围内"}, 403)
            return
        try:
            data, ctype = epub_lib.get_asset(path, href)
        except epub_lib.EpubError as exc:
            self._json({"ok": False, "error": str(exc)}, 404)
            return
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "max-age=3600")
        self.end_headers()
        self.wfile.write(data)

    def _api_book(self):
        qs = parse_qs(urlparse(self.path).query)
        path = (qs.get("path") or [""])[0]
        if not path or not os.path.isfile(path):
            self._json({"ok": False, "error": "找不到文件"}, 404)
            return
        # 白名单内的文件，或者书库里登记过的书（导入允许任意位置）
        if not path_allowed(path) and not book_registered(path):
            self._json({"ok": False, "error": "路径不在允许范围内"}, 403)
            return
        if path.lower().endswith(".epub"):
            try:
                edata = epub_lib.load_epub(path)
            except epub_lib.EpubError as exc:
                self._json({"ok": False, "error": str(exc)}, 400)
                return
            try:
                ei = int((qs.get("i") or ["0"])[0])
            except ValueError:
                ei = 0
            ech = epub_lib.chapter(edata, ei)
            self._json({
                "ok": True, "path": path, "encoding": "utf-8",
                "titles": [c["title"] for c in edata["chapters"]],
                "index": ech["index"], "title": ech["title"],
                "chars": edata["chars"], "chapter_chars": ech["chars"],
                "text": ech["text"], "html": ech["html"],
            })
            return
        try:
            book = load_book_cached(path)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        text = book["text"]
        chaps = book["chaps"]
        try:
            i = int((qs.get("i") or ["0"])[0])
        except ValueError:
            i = 0
        i = max(0, min(i, len(chaps) - 1))
        c = chaps[i]
        self._json({
            "ok": True,
            "path": path,
            "encoding": book["enc"],
            "titles": [x["title"] for x in chaps],
            "index": i,
            "title": c["title"],
            "chars": book["chars"],
            "text": text[c["start"]:c["end"]],
        })

    @write_locked
    def _api_progress(self):
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        path = payload.get("path") or ""
        lib = load_library()
        for b in lib["books"]:
            if b.get("path") == path:
                if "chap" in payload:
                    b["progress"] = {
                        "chap": int(payload.get("chap") or 0),
                        "ratio": float(payload.get("ratio") or 0),
                    }
                if "bookmarks" in payload and isinstance(payload["bookmarks"], list):
                    b["bookmarks"] = [str(x) for x in payload["bookmarks"]][:200]
                save_library(lib)
                self._json({"ok": True})
                return
        self._json({"ok": False, "error": "书库里没找到这本书"}, 404)

    def _library_hit(self, lib, payload):
        """按 id 找书；id 缺失时按 path 兜底。"""
        ident = str(payload.get("id") or "")
        path = payload.get("path") or ""
        for b in lib["books"]:
            bid = b.get("id") or book_id(b.get("path", ""))
            if ident and bid == ident:
                return b
            if path and b.get("path") == path:
                return b
        return None

    @write_locked
    def _api_library_rename(self):
        """改书库里的显示名；不重命名磁盘上的 txt（原文件保持原样）。"""
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        title = (payload.get("title") or "").strip()
        if not title:
            self._json({"ok": False, "error": "书名不能为空"}, 400)
            return
        lib = load_library()
        hit = self._library_hit(lib, payload)
        if hit is None:
            self._json({"ok": False, "error": "书库里没找到这本书"}, 404)
            return
        hit["title"] = title[:80]
        try:
            save_library(lib)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({
            "ok": True,
            "id": hit.get("id") or book_id(hit.get("path", "")),
            "title": hit["title"],
            "path": hit.get("path", ""),
        })

    @write_locked
    def _api_library_delete(self):
        """把书移出书库列表。只删登记项，磁盘上的 txt 原样保留。"""
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        lib = load_library()
        hit = self._library_hit(lib, payload)
        if hit is None:
            self._json({"ok": False, "error": "书库里没找到这本书"}, 404)
            return
        lib["books"] = [b for b in lib["books"] if b is not hit]
        try:
            save_library(lib)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({
            "ok": True,
            "title": hit.get("title") or os.path.basename(hit.get("path", "")),
            "path": hit.get("path", ""),
            "left": len(lib["books"]),
        })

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

    def _api_project_cover(self):
        """返回连载项目封面图；没有就 404，前端回落到文字封面。"""
        qs = parse_qs(urlparse(self.path).query)
        d = (qs.get("dir") or [""])[0]
        if not d:
            self._json({"ok": False, "error": "缺少项目目录"}, 400)
            return
        try:
            meta, _ = self._project_meta(d)
        except Exception:
            meta = None
        name = (meta or {}).get("cover") or ""
        if not name or "/" in name or "\\" in name or ".." in name:
            self._json({"ok": False, "error": "没有封面"}, 404)
            return
        p = os.path.join(covers_dir(), name)
        if not os.path.isfile(p):
            self._json({"ok": False, "error": "没有封面"}, 404)
            return
        ctype = {
            ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
            ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif",
        }
        try:
            with open(p, "rb") as f:
                data = f.read()
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self.send_response(200)
        self.send_header("Content-Type", ctype.get(os.path.splitext(name)[1].lower(),
                                                   "application/octet-stream"))
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    @write_locked
    def _api_project_cover_set(self):
        """设置 / 清除连载项目封面：src 为空表示恢复默认文字封面。"""
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        d = payload.get("dir") or ""
        src = (payload.get("src") or "").strip().strip('"')
        meta, pj = None, None
        try:
            meta, pj = self._project_meta(d)
            if meta is None:
                self._json({"ok": False, "error": "不是项目目录"}, 404)
                return
            base = project_cover_name(d)
            for ext in COVER_EXTS:
                old = os.path.join(covers_dir(), base + ext)
                if os.path.isfile(old):
                    try:
                        os.remove(old)
                    except OSError:
                        pass
            if not src:
                meta.pop("cover", None)
                self._save_meta(meta, pj)
                self._json({"ok": True, "cover": ""})
                return
            if not os.path.isfile(src):
                self._json({"ok": False, "error": "找不到图片：%s" % src}, 404)
                return
            ext = os.path.splitext(src)[1].lower()
            if ext not in COVER_EXTS:
                self._json({"ok": False, "error": "只支持 jpg / png / webp / gif"}, 400)
                return
            dst = os.path.join(covers_dir(), base + ext)
            shutil.copy2(src, dst)
            meta["cover"] = os.path.basename(dst)
            self._save_meta(meta, pj)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({"ok": True, "cover": meta["cover"]})

    def _api_cover(self):
        """返回书卡封面图片；没有就 404，前端回落到文字封面。"""
        qs = parse_qs(urlparse(self.path).query)
        bid = (qs.get("id") or [""])[0]
        if not bid or "/" in bid or "\\" in bid or ".." in bid:
            self._json({"ok": False, "error": "非法书目"}, 400)
            return
        ctype = {
            ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
            ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif",
        }
        d = covers_dir()
        for ext in COVER_EXTS:
            p = os.path.join(d, bid + ext)
            if not os.path.isfile(p):
                continue
            try:
                with open(p, "rb") as f:
                    data = f.read()
            except Exception:
                break
            self.send_response(200)
            self.send_header("Content-Type", ctype.get(ext, "application/octet-stream"))
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(data)
            return
        self._json({"ok": False, "error": "没有封面"}, 404)

    @write_locked
    def _api_library_tags(self):
        """覆盖一本书的标签；含「喜欢」时同步维护 favorite 字段（兼容旧数据）。"""
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        raw = payload.get("tags")
        if not isinstance(raw, list):
            self._json({"ok": False, "error": "tags 必须是数组"}, 400)
            return
        lib = load_library()
        hit = self._library_hit(lib, payload)
        if hit is None:
            self._json({"ok": False, "error": "书库里没找到这本书"}, 404)
            return
        clean = []
        for t in raw:
            s = str(t).strip()[:16]
            if s and s not in clean:
                clean.append(s)
        clean = clean[:8]
        hit["tags"] = clean
        if "喜欢" in clean:
            hit["favorite"] = True
        else:
            hit.pop("favorite", None)
        try:
            save_library(lib)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({
            "ok": True,
            "id": hit.get("id") or book_id(hit.get("path", "")),
            "title": hit.get("title") or os.path.basename(hit.get("path", "")),
            "tags": clean,
        })

    @write_locked
    def _api_library_note(self):
        """保存一本书的批注（空字符串表示清除）。"""
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        lib = load_library()
        hit = self._library_hit(lib, payload)
        if hit is None:
            self._json({"ok": False, "error": "书库里没找到这本书"}, 404)
            return
        note = str(payload.get("note") or "").strip()[:1000]
        if note:
            hit["note"] = note
        else:
            hit.pop("note", None)
        try:
            save_library(lib)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({"ok": True, "note": note})

    @write_locked
    def _api_library_favorite(self):
        """喜欢 / 取消喜欢一本书（只写书库登记，不动文件）。"""
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        lib = load_library()
        hit = self._library_hit(lib, payload)
        if hit is None:
            self._json({"ok": False, "error": "书库里没找到这本书"}, 404)
            return
        fav = bool(payload.get("favorite"))
        if fav:
            hit["favorite"] = True
        else:
            hit.pop("favorite", None)
        try:
            save_library(lib)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({
            "ok": True,
            "id": hit.get("id") or book_id(hit.get("path", "")),
            "title": hit.get("title") or os.path.basename(hit.get("path", "")),
            "favorite": fav,
        })

    @write_locked
    def _api_library_cover(self):
        """设置 / 清除书卡封面：src 为空表示恢复默认文字封面。"""
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        src = (payload.get("src") or "").strip().strip('"')
        lib = load_library()
        hit = self._library_hit(lib, payload)
        if hit is None:
            self._json({"ok": False, "error": "书库里没找到这本书"}, 404)
            return
        bid = hit.get("id") or book_id(hit.get("path", ""))
        d = covers_dir()

        def clear_old():
            for ext in COVER_EXTS:
                p = os.path.join(d, bid + ext)
                if os.path.isfile(p):
                    try:
                        os.remove(p)
                    except OSError:
                        pass

        try:
            if not src:
                clear_old()
                hit.pop("cover", None)
                save_library(lib)
                self._json({"ok": True, "cover": ""})
                return
            if not os.path.isfile(src):
                self._json({"ok": False, "error": "找不到图片：%s" % src}, 404)
                return
            ext = os.path.splitext(src)[1].lower()
            if ext not in COVER_EXTS:
                self._json({"ok": False, "error": "只支持 jpg / png / webp / gif"}, 400)
                return
            clear_old()
            dst = os.path.join(d, bid + ext)
            shutil.copy2(src, dst)
            hit["cover"] = os.path.basename(dst)
            save_library(lib)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({"ok": True, "cover": hit["cover"]})

    # ---------- 连载项目 ----------
    def _api_projects(self):
        root = PROJECTS_ROOT
        items = []
        try:
            os.makedirs(root, exist_ok=True)
            for name in sorted(os.listdir(root)):
                d = os.path.join(root, name)
                pj = os.path.join(d, "project.json")
                if not os.path.isdir(d) or not os.path.isfile(pj):
                    continue
                try:
                    with open(pj, "r", encoding="utf-8") as f:
                        meta = json.load(f)
                except Exception:
                    meta = {}
                chaps = meta.get("chapters") or []
                items.append({
                    "dir": d,
                    "title": meta.get("title") or name,
                    "chapters": len(chaps),
                    "done": sum(1 for c in chaps if int(c.get("chars") or 0) > 0),
                    "chars": sum(int(c.get("chars") or 0) for c in chaps),
                    "cover": meta.get("cover") or "",
                    "loreWorkId": meta.get("loreWorkId") or "",
                    "updated": meta.get("updated") or meta.get("created") or "",
                })
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({"ok": True, "root": root, "items": items})

    @write_locked
    def _api_project_create(self):
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        title = (payload.get("title") or "").strip() or "未命名新书"
        try:
            goal = int(payload.get("goal") or 3000)
        except (TypeError, ValueError):
            goal = 3000
        safe = re.sub(r'[\\/:*?"<>|\s]+', "_", title)[:40] or "新项目"
        d = os.path.join(PROJECTS_ROOT, safe)
        n = 2
        while os.path.exists(d):
            d = os.path.join(PROJECTS_ROOT, "%s_%d" % (safe, n))
            n += 1
        try:
            os.makedirs(os.path.join(d, "章节"), exist_ok=True)
            meta = {
                "title": title,
                "created": time.strftime("%Y-%m-%d %H:%M:%S"),
                "updated": time.strftime("%Y-%m-%d %H:%M:%S"),
                "goal": goal,
                "loreWorkId": str(payload.get("loreWorkId") or ""),
                "chapters": [{"name": "第一章", "file": "001 第一章.txt", "chars": 0}],
            }
            with open(os.path.join(d, "project.json"), "w", encoding="utf-8") as f:
                json.dump(meta, f, ensure_ascii=False, indent=2)
            atomic_write(os.path.join(d, "章节", "001 第一章.txt"), "", "utf-8-sig", "\r\n")
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({"ok": True, "dir": d, "project": meta})

    def _api_project(self):
        qs = parse_qs(urlparse(self.path).query)
        d = (qs.get("dir") or [""])[0]
        pj = os.path.join(d, "project.json") if d else ""
        if not d or not os.path.isfile(pj):
            self._json({"ok": False, "error": "不是项目目录"}, 404)
            return
        try:
            with open(pj, "r", encoding="utf-8") as f:
                meta = json.load(f)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        chaps = meta.get("chapters") or []
        raw_i = (qs.get("i") or [""])[0]
        last = meta.get("lastIndex")
        try:
            i = int(raw_i) if raw_i != "" else (int(last) if last is not None else -1)
        except (TypeError, ValueError):
            i = -1
        text, title = "", ""
        if chaps:
            if i < 0:
                i = len(chaps) - 1          # 负数表示「最后一章」
            i = max(0, min(i, len(chaps) - 1))
            title = chaps[i]["name"]
            fp = os.path.join(d, "章节", chaps[i]["file"])
            if os.path.isfile(fp):
                text, _, _ = read_text(fp)
        self._json({
            "ok": True, "dir": d, "project": meta, "index": i,
            "title": title, "text": text,
            "chapters": [c["name"] for c in chaps],
            "volumes": [c.get("volume") or "" for c in chaps],
            "files": [c.get("file") or "" for c in chaps],
        })

    @write_locked
    def _api_project_bind(self):
        """把连载项目绑定到一部设定作品（loreWorkId 空串 = 解除绑定）。"""
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        d = payload.get("dir") or ""
        meta, pj = self._project_meta(d)
        if meta is None:
            self._json({"ok": False, "error": "不是项目目录"}, 404)
            return
        meta["loreWorkId"] = str(payload.get("loreWorkId") or "").strip()[:80]
        try:
            self._save_meta(meta, pj)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({"ok": True, "loreWorkId": meta["loreWorkId"]})

    def _api_project_chapter(self):
        with WRITE_LOCK:
            return self._api_project_chapter_impl()

    def _api_project_chapter_impl(self):
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        d = payload.get("dir") or ""
        text = payload.get("text")
        if text is None:
            self._json({"ok": False, "error": "缺少 text"}, 400)
            return
        pj = os.path.join(d, "project.json") if d else ""
        if not d or not os.path.isfile(pj):
            self._json({"ok": False, "error": "不是项目目录"}, 404)
            return
        try:
            with open(pj, "r", encoding="utf-8") as f:
                meta = json.load(f)
            chaps = meta.get("chapters") or []
            if not chaps:
                self._json({"ok": False, "error": "这个项目里还没有章节"}, 400)
                return
            i = max(0, min(int(payload.get("index") or 0), len(chaps) - 1))
            fp = os.path.join(d, "章节", chaps[i]["file"])
            prev_chars = int(chaps[i].get("chars") or 0)
            atomic_write(fp, text, "utf-8-sig", "\r\n")
            chaps[i]["chars"] = count_chars(text)
            if _stats_include_serial():
                stats_add(d + "#" + str(i), chaps[i]["chars"], prev_chars)
            meta["chapters"] = chaps
            meta["lastIndex"] = i            # 记住最后编辑的章节
            meta["updated"] = time.strftime("%Y-%m-%d %H:%M:%S")
            tmp = pj + ".tmp"
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(meta, f, ensure_ascii=False, indent=2)
            os.replace(tmp, pj)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({"ok": True, "chars": chaps[i]["chars"], "time": time.strftime("%H:%M:%S")})

    # ---------- 项目章节增删改 ----------
    def _project_meta(self, d):
        pj = os.path.join(d, "project.json") if d else ""
        if not d or not os.path.isfile(pj):
            return None, None
        with open(pj, "r", encoding="utf-8") as f:
            return json.load(f), pj

    def _save_meta(self, meta, pj):
        meta["updated"] = time.strftime("%Y-%m-%d %H:%M:%S")
        tmp = pj + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(meta, f, ensure_ascii=False, indent=2)
        os.replace(tmp, pj)

    @write_locked
    def _api_project_append(self):
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        d = payload.get("dir") or ""
        name = (payload.get("name") or "").strip()
        explicit_volume = "volume" in payload     # 显式传 "" 才是「未分卷」
        volume = (payload.get("volume") or "").strip()
        try:
            meta, pj = self._project_meta(d)
            if meta is None:
                self._json({"ok": False, "error": "不是项目目录"}, 404)
                return
            chaps = meta.get("chapters") or []
            # 没指定卷时，并进「最后一个有名字的卷」：
            # 跳过未分卷的章节（项目里历史遗留的未分卷不该把新章节也拖进去）
            if not explicit_volume and chaps:
                volume = ""
                for c in reversed(chaps):
                    v = (c.get("volume") or "").strip()
                    if v:
                        volume = v
                        break
            n = len(chaps) + 1
            title = name or ("第%d章" % n)
            fn = "%03d %s.txt" % (n, re.sub(r'[\\/:*?"<>|]+', "_", title))
            os.makedirs(os.path.join(d, "章节"), exist_ok=True)
            atomic_write(os.path.join(d, "章节", fn), "", "utf-8-sig", "\r\n")
            chaps.append({"name": title, "volume": volume, "file": fn, "chars": 0})
            meta["chapters"] = chaps
            self._save_meta(meta, pj)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({"ok": True, "index": len(chaps) - 1, "title": title,
                    "chapters": [c["name"] for c in chaps],
                    "volumes": [c.get("volume") or "" for c in chaps]})

    @write_locked
    def _api_project_rename(self):
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        d = payload.get("dir") or ""
        name = (payload.get("name") or "").strip()
        if not name:
            self._json({"ok": False, "error": "名称不能为空"}, 400)
            return
        try:
            meta, pj = self._project_meta(d)
            if meta is None:
                self._json({"ok": False, "error": "不是项目目录"}, 404)
                return
            chaps = meta.get("chapters") or []
            i = max(0, min(int(payload.get("index") or 0), len(chaps) - 1))
            chaps[i]["name"] = name          # 只改显示名，文件名保持不变
            meta["chapters"] = chaps
            self._save_meta(meta, pj)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({"ok": True, "index": i, "title": name,
                    "chapters": [c["name"] for c in chaps],
                    "volumes": [c.get("volume") or "" for c in chaps]})

    @write_locked
    def _api_project_delete(self):
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        d = payload.get("dir") or ""
        try:
            meta, pj = self._project_meta(d)
            if meta is None:
                self._json({"ok": False, "error": "不是项目目录"}, 404)
                return
            chaps = meta.get("chapters") or []
            if not chaps:
                self._json({"ok": False, "error": "这个项目里还没有章节"}, 400)
                return
            i = max(0, min(int(payload.get("index") or 0), len(chaps) - 1))
            src = os.path.join(d, "章节", chaps[i]["file"])
            recycle = os.path.join(d, "回收")
            os.makedirs(recycle, exist_ok=True)
            if os.path.isfile(src):
                stamp = time.strftime("%Y%m%d-%H%M%S")
                shutil.move(src, os.path.join(recycle, "%s_%s" % (stamp, chaps[i]["file"])))
            chaps.pop(i)
            meta["chapters"] = chaps
            self._save_meta(meta, pj)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({"ok": True, "index": min(i, max(0, len(chaps) - 1)),
                    "chapters": [c["name"] for c in chaps],
                    "volumes": [c.get("volume") or "" for c in chaps]})

    @write_locked
    def _api_project_remove(self):
        """删掉整个连载项目（项目卡右键 → 删除项目）。只允许删项目库根目录下的项目。"""
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        d = (payload.get("dir") or "").strip()
        try:
            if not d:
                self._json({"ok": False, "error": "缺少项目目录"}, 400)
                return
            root = os.path.normcase(os.path.abspath(PROJECTS_ROOT))
            target = os.path.normcase(os.path.abspath(d))
            if target == root or not target.startswith(root + os.sep):
                self._json({"ok": False, "error": "只能删除项目库里的项目"}, 400)
                return
            meta, _pj = self._project_meta(d)
            if meta is None:
                self._json({"ok": False, "error": "不是项目目录"}, 404)
                return
            shutil.rmtree(d)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({"ok": True})

    def _api_project_trash(self):
        qs = parse_qs(urlparse(self.path).query)
        d = (qs.get("dir") or [""])[0]
        try:
            meta, _pj = self._project_meta(d)
            if meta is None:
                self._json({"ok": False, "error": "不是项目目录"}, 404)
                return
            recycle = os.path.join(d, "回收")
            items = []
            if os.path.isdir(recycle):
                for fn in sorted(os.listdir(recycle), reverse=True):
                    fp = os.path.join(recycle, fn)
                    if not os.path.isfile(fp):
                        continue
                    st = os.stat(fp)
                    stem = re.sub(r"^\d{8}-\d{6}_", "", fn)
                    stem = os.path.splitext(stem)[0]
                    title = re.sub(r"^\d{3}\s+", "", stem).strip() or stem or fn
                    items.append({
                        "file": fn,
                        "name": title,
                        "size": st.st_size,
                        "mtime": time.strftime("%Y-%m-%d %H:%M", time.localtime(st.st_mtime)),
                    })
            self._json({"ok": True, "items": items})
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)

    @write_locked
    def _api_project_trash_restore(self):
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        d = payload.get("dir") or ""
        fn = payload.get("file") or ""
        if not fn or os.path.basename(fn) != fn or fn in (".", ".."):
            self._json({"ok": False, "error": "非法文件名"}, 400)
            return
        try:
            meta, pj = self._project_meta(d)
            if meta is None:
                self._json({"ok": False, "error": "不是项目目录"}, 404)
                return
            src = os.path.join(d, "回收", fn)
            if not os.path.isfile(src):
                self._json({"ok": False, "error": "回收站里没找到这个文件"}, 404)
                return
            chaps = meta.get("chapters") or []
            volume = ""
            for c in reversed(chaps):
                v = (c.get("volume") or "").strip()
                if v:
                    volume = v
                    break
            stem = re.sub(r"^\d{8}-\d{6}_", "", fn)
            stem = os.path.splitext(stem)[0]
            title = re.sub(r"^\d{3}\s+", "", stem).strip() or stem or "恢复章节"
            ch_dir = os.path.join(d, "章节")
            os.makedirs(ch_dir, exist_ok=True)
            n = len(chaps) + 1
            safe_title = re.sub(r'[\\/:*?"<>|]+', "_", title)
            new_fn = "%03d %s.txt" % (n, safe_title)
            dst = os.path.join(ch_dir, new_fn)
            dup = 2
            while os.path.exists(dst):
                new_fn = "%03d %s_%d.txt" % (n, safe_title, dup)
                dst = os.path.join(ch_dir, new_fn)
                dup += 1
            text, _enc, _nl = read_text(src)
            chars = len(re.sub(r"\s+", "", text))
            shutil.move(src, dst)
            chaps.append({"name": title, "volume": volume, "file": new_fn, "chars": chars})
            meta["chapters"] = chaps
            self._save_meta(meta, pj)
            self._json({"ok": True, "index": len(chaps) - 1,
                        "chapters": [c["name"] for c in chaps],
                        "volumes": [c.get("volume") or "" for c in chaps]})
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)

    @write_locked
    def _api_project_trash_purge(self):
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        d = payload.get("dir") or ""
        fn = payload.get("file") or ""
        clear_all = bool(payload.get("all"))
        try:
            meta, _pj = self._project_meta(d)
            if meta is None:
                self._json({"ok": False, "error": "不是项目目录"}, 404)
                return
            recycle = os.path.join(d, "回收")
            if clear_all:
                if os.path.isdir(recycle):
                    for name in os.listdir(recycle):
                        fp = os.path.join(recycle, name)
                        if os.path.isfile(fp):
                            os.remove(fp)
            else:
                if not fn or os.path.basename(fn) != fn or fn in (".", ".."):
                    self._json({"ok": False, "error": "非法文件名"}, 400)
                    return
                fp = os.path.join(recycle, fn)
                if os.path.isfile(fp):
                    os.remove(fp)
            self._json({"ok": True})
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)

    # ---------- 导出 ----------
    @write_locked
    def _api_project_move(self):
        """章节排序：delta 是相邻上下移，to 是拖拽后的绝对位置（先取出再插入）。"""
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        d = payload.get("dir") or ""
        try:
            meta, pj = self._project_meta(d)
            if meta is None:
                self._json({"ok": False, "error": "不是项目目录"}, 404)
                return
            chaps = meta.get("chapters") or []
            n = len(chaps)
            if not n:
                self._json({"ok": False, "error": "这个项目里还没有章节"}, 400)
                return
            i = int(payload.get("from") if payload.get("from") is not None
                    else payload.get("index") or 0)
            if not (0 <= i < n):
                self._json({"ok": False, "error": "章节序号越界"}, 400)
                return
            if payload.get("to") is not None:
                j = max(0, min(int(payload.get("to")), n - 1))
                if j != i:
                    chaps.insert(j, chaps.pop(i))
            else:
                delta = -1 if int(payload.get("delta") or -1) < 0 else 1
                j = i + delta
                if not (0 <= j < n):
                    self._json({"ok": False, "error": "已经在最边上了，挪不动啦"}, 400)
                    return
                chaps[i], chaps[j] = chaps[j], chaps[i]
            meta["chapters"] = chaps
            self._save_meta(meta, pj)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({
            "ok": True, "index": j,
            "chapters": [c["name"] for c in chaps],
            "volumes": [c.get("volume") or "" for c in chaps],
        })

    @write_locked
    def _api_project_import(self):
        """把一个 txt 按章导入成项目：建目录、逐章落盘，原文件不改。"""
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        path = payload.get("path") or ""
        ok, msg = import_path_ok(path)
        if not ok:
            self._json({"ok": False, "error": msg}, 400)
            return
        title = (payload.get("title") or "").strip() or \
            os.path.splitext(os.path.basename(path))[0]
        try:
            text, _enc, _nl = read_text(path)
            chaps_raw = split_chapters(text)          # 含「第X卷」标题
            safe = re.sub(r'[\\/:*?"<>|\s]+', "_", title)[:40] or "导入项目"
            d = os.path.join(PROJECTS_ROOT, safe)
            n = 2
            while os.path.exists(d):
                d = os.path.join(PROJECTS_ROOT, "%s_%d" % (safe, n))
                n += 1
            os.makedirs(os.path.join(d, "章节"), exist_ok=True)
            meta_chaps = []
            idx = 0
            cur_vol = ""
            for c in chaps_raw:
                body = text[c["start"]:c["end"]].strip()
                vol, name = split_title_vol(c["title"])
                if vol:
                    cur_vol = vol
                if not name:
                    # 纯卷标题行：去掉标题行后剩下的当「卷首」
                    lines = body.splitlines()
                    if lines and lines[0].strip() == c["title"]:
                        body = "\n".join(lines[1:]).strip()
                    if not body:
                        continue
                    name = "卷首"
                if not body:
                    continue
                idx += 1
                base = (cur_vol[:8] + " " + name) if cur_vol else name
                fn = "%03d %s.txt" % (idx, re.sub(r'[\\/:*?"<>|]+', "_", base)[:60])
                atomic_write(os.path.join(d, "章节", fn), body + "\r\n", "utf-8-sig", "\r\n")
                meta_chaps.append({
                    "name": name,
                    "volume": cur_vol,
                    "file": fn,
                    "chars": count_chars(body),
                })
            meta = {
                "title": title,
                "source": path,
                "created": time.strftime("%Y-%m-%d %H:%M:%S"),
                "updated": time.strftime("%Y-%m-%d %H:%M:%S"),
                "goal": 3000,
                "chapters": meta_chaps,
            }
            tmp = os.path.join(d, "project.json.tmp")
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(meta, f, ensure_ascii=False, indent=2)
            os.replace(tmp, os.path.join(d, "project.json"))
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({
            "ok": True,
            "dir": d,
            "title": title,
            "chapters": len(meta_chaps),
            "chars": sum(c["chars"] for c in meta_chaps),
        })

    def _api_export(self):
        """把项目（整本或某章）导出成 txt，落在 EXPORTS_ROOT。

        mode=overwrite 时写回调用方给的上次路径——必须仍是 EXPORTS_ROOT 内的
        .txt，避免这个接口被当成任意文件写入。
        """
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        d = payload.get("dir") or ""
        one = payload.get("index")
        fmt = str(payload.get("format") or "txt").lower()
        if fmt not in ("txt", "md", "docx"):
            self._json({"ok": False, "error": "目前只支持导出 TXT / MD / DOCX"}, 400)
            return
        try:
            meta, _ = self._project_meta(d)
            if meta is None:
                self._json({"ok": False, "error": "不是项目目录"}, 404)
                return
            chaps = meta.get("chapters") or []
            if not chaps:
                self._json({"ok": False, "error": "这个项目里还没有章节"}, 400)
                return
            if one is None:
                picked = list(enumerate(chaps))
                suffix = "全书"
            else:
                i = int(one)
                if i < 0:                       # -1 表示最后一章（与其他接口一致）
                    i = len(chaps) - 1
                else:
                    i = max(0, min(i, len(chaps) - 1))
                picked = [(i, chaps[i])]
                suffix = chaps[i]["name"]
            chaps = []
            for _, c in picked:
                fp = os.path.join(d, "章节", c["file"])
                text = ""
                if os.path.isfile(fp):
                    text, _, _ = read_text(fp)
                if text.strip():
                    chaps.append((c["name"], text))
            if not chaps:
                self._json({"ok": False, "error": "选中的章节还没写内容呢"}, 400)
                return
            body = ""
            if fmt == "md":
                parts = ["# " + (meta.get("title") or "未命名")]
                for name, text in chaps:
                    parts.append("## " + name + "\n\n" + text.strip())
                body = "\n\n".join(parts)
            elif fmt == "txt":
                parts = []
                for name, text in chaps:
                    parts.append(name + "\r\n\r\n" + text.strip())
                body = "\r\n\r\n\r\n".join(parts)
            os.makedirs(EXPORTS_ROOT, exist_ok=True)
            ext = ".docx" if fmt == "docx" else (".md" if fmt == "md" else ".txt")
            out = ""
            if payload.get("mode") == "overwrite":
                cand = (payload.get("path") or "").strip()
                if cand:
                    cand = os.path.abspath(cand)
                    root = os.path.normcase(os.path.abspath(EXPORTS_ROOT))
                    norm = os.path.normcase(cand)
                    if (norm.startswith(root + os.sep)
                            and cand.lower().endswith(ext)
                            and os.path.isdir(os.path.dirname(cand))):
                        out = cand
            overwritten = bool(out)
            if not out:
                safe = re.sub(r'[\\/:*?"<>|]+', "_", meta.get("title") or "导出")
                fn = "%s_%s_%s%s" % (safe, suffix, time.strftime("%Y%m%d-%H%M%S"), ext)
                out = os.path.join(EXPORTS_ROOT, re.sub(r'[\\/:*?"<>|]+', "_", fn))
            if fmt == "docx":
                write_docx(out, meta.get("title") or "未命名", chaps)
                chars = sum(count_chars(t) for _, t in chaps)
            elif fmt == "md":
                atomic_write(out, body, "utf-8", "\n")
                chars = count_chars(body)
            else:
                atomic_write(out, body, "utf-8-sig", "\r\n")
                chars = count_chars(body)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({"ok": True, "path": out, "chars": chars,
                    "format": fmt, "overwritten": overwritten})

    def _api_export_epub(self):
        """把项目（整本或某章）导出成 EPUB，落在 EXPORTS_ROOT。"""
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        d = payload.get("dir") or ""
        one = payload.get("index")
        try:
            meta, _ = self._project_meta(d)
            if meta is None:
                self._json({"ok": False, "error": "不是项目目录"}, 404)
                return
            chaps = meta.get("chapters") or []
            if not chaps:
                self._json({"ok": False, "error": "这个项目里还没有章节"}, 400)
                return
            if one is None:
                picked = list(enumerate(chaps))
                suffix = "全书"
            else:
                i = int(one)
                if i < 0:                       # -1 表示最后一章（与其他接口一致）
                    i = len(chaps) - 1
                else:
                    i = max(0, min(i, len(chaps) - 1))
                picked = [(i, chaps[i])]
                suffix = chaps[i]["name"]
            chapters = []
            for _, c in picked:
                fp = os.path.join(d, "章节", c["file"])
                text = ""
                if os.path.isfile(fp):
                    text, _, _ = read_text(fp)
                if text.strip():
                    chapters.append((c["name"], text))
            if not chapters:
                self._json({"ok": False, "error": "选中的章节还没写内容呢"}, 400)
                return
            if payload.get("loreAppendix"):
                try:
                    doc = _load_lore_doc()
                    wid = meta.get("loreWorkId") or doc.get("active") or ""
                    works = doc.get("works") or []
                    work = None
                    for w in works:
                        if w.get("id") == wid:
                            work = w
                            break
                    if work is None and works:
                        work = works[0]
                    if work:
                        lines = ["作品：" + str(work.get("name") or "未命名作品"), ""]
                        chars = work.get("characters") or []
                        if chars:
                            lines.append("【角色表】")
                            for c in chars:
                                bits = [str(c.get("name") or "未命名")]
                                for k, lab in (("role", "定位"), ("faction", "阵营"), ("alias", "别名")):
                                    if c.get(k):
                                        bits.append("%s：%s" % (lab, c.get(k)))
                                if c.get("traits"):
                                    bits.append("特点：" + str(c.get("traits"))[:80])
                                lines.append(" · ".join(bits))
                            lines.append("")
                        ents = work.get("entries") or []
                        if ents:
                            lines.append("【世界观设定】")
                            for e in ents:
                                lines.append("〔%s〕%s：%s" % (
                                    e.get("category") or "设定", e.get("title") or "未命名",
                                    str(e.get("content") or "")[:300].replace("\n", " ")))
                            lines.append("")
                        if len(lines) > 2:
                            chapters.append(("设定附录", "\n".join(lines)))
                except Exception:
                    pass
            title = meta.get("title") or os.path.basename(os.path.abspath(d)) or "导出"
            author = meta.get("author") or default_author()
            safe = re.sub(r'[\\/:*?"<>|]+', "_", "%s_%s_%s"
                          % (title, suffix, time.strftime("%Y%m%d-%H%M%S")))[:110]
            os.makedirs(EXPORTS_ROOT, exist_ok=True)
            out = os.path.join(EXPORTS_ROOT, safe + ".epub")
            write_epub(out, title, author, chapters)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({"ok": True, "path": out, "chapters": len(chapters),
                    "size": os.path.getsize(out)})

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
        self._json({"ok": True, **info})

    def _api_export_image(self):
        """前端 canvas 画好的 PNG（dataURL）落盘，供「导出本章长图」。"""
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        name = (payload.get("name") or "长图").strip() or "长图"
        data = payload.get("data") or ""
        head = "data:image/png;base64,"
        if not isinstance(data, str) or not data.startswith(head):
            self._json({"ok": False, "error": "只接受 PNG dataURL"}, 400)
            return
        try:
            raw = base64.b64decode(data[len(head):], validate=True)
        except Exception:
            self._json({"ok": False, "error": "dataURL 解码失败"}, 400)
            return
        if len(raw) > 48 * 1024 * 1024:
            self._json({"ok": False, "error": "图片太大了，上限是 48 MB"}, 400)
            return
        if raw[:8] != b"\x89PNG\r\n\x1a\n":
            self._json({"ok": False, "error": "内容不是 PNG"}, 400)
            return
        try:
            os.makedirs(EXPORTS_ROOT, exist_ok=True)
            safe = re.sub(r'[\\/:*?"<>|]+', "_", name)[:100]
            out = os.path.join(EXPORTS_ROOT, "%s_%s.png"
                               % (safe, time.strftime("%Y%m%d-%H%M%S")))
            n = 1
            while os.path.exists(out):
                out = os.path.join(EXPORTS_ROOT, "%s_%s-%d.png"
                                   % (safe, time.strftime("%Y%m%d-%H%M%S"), n))
                n += 1
            with open(out, "wb") as f:
                f.write(raw)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({"ok": True, "path": out, "bytes": len(raw)})

    # ---------- 设置 ----------
    def _api_fonts(self):
        """本机已安装字体列表（设置里挑写作 / 阅读字体用）；结果缓存 7 天。"""
        cache_p = os.path.join(app_dir(), "data", "fonts-cache.json")
        try:
            with open(cache_p, "r", encoding="utf-8") as f:
                c = json.load(f)
            if (isinstance(c, dict) and isinstance(c.get("fonts"), list) and c["fonts"]
                    and time.time() - float(c.get("at") or 0) < 7 * 24 * 3600):
                self._json({"ok": True, "fonts": c["fonts"],
                            "scanned": bool(c.get("scanned")), "cached": True})
                return
        except Exception:
            pass
        fonts, scanned = _scan_system_fonts()
        try:
            os.makedirs(os.path.dirname(cache_p), exist_ok=True)
            with open(cache_p, "w", encoding="utf-8") as f:
                json.dump({"at": time.time(), "fonts": fonts, "scanned": scanned},
                          f, ensure_ascii=False)
        except Exception:
            pass
        self._json({"ok": True, "fonts": fonts, "scanned": scanned, "cached": False})

    def _api_settings_get(self):
        p = os.path.join(app_dir(), "data", "settings.json")
        data, _ = store.load_json_fallback(p, "settings.json", lambda d: isinstance(d, dict))
        self._json({"ok": True, "settings": data if isinstance(data, dict) else {}})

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
            except Exception:
                pass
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
        self._json({"ok": True})

    # ---------- 音乐 ----------
    def _api_audio(self):
        """把音乐目录里的音频流式返回给前端 <audio>。

        MCI 播不了 flac / ogg，这两类交给 WebView2（Chromium）自带的解码，
        需要支持 Range 请求，否则 <audio> 拖进度条会失效。
        """
        qs = parse_qs(urlparse(self.path).query)
        path = (qs.get("path") or [""])[0]
        if not path or not os.path.isfile(path):
            self._json({"ok": False, "error": "找不到音频文件"}, 404)
            return

        root = os.path.normcase(os.path.abspath(music_dir()))
        target = os.path.normcase(os.path.abspath(path))
        if not target.startswith(root):
            self._json({"ok": False, "error": "只能播放放在音乐目录里的音频哦"}, 403)
            return

        ext = os.path.splitext(path)[1].lower()
        if ext not in MUSIC_EXTS:
            self._json({"ok": False, "error": "这个音频格式暂时不支持"}, 400)
            return

        ctype = {
            ".mp3": "audio/mpeg", ".wav": "audio/wav", ".flac": "audio/flac",
            ".ogg": "audio/ogg", ".wma": "audio/x-ms-wma",
            ".mid": "audio/midi", ".midi": "audio/midi",
        }.get(ext, "application/octet-stream")

        try:
            size = os.path.getsize(path)
        except Exception:
            self._json({"ok": False, "error": "没能读到文件大小"}, 500)
            return

        start, end, partial = 0, size - 1, False
        rng = self.headers.get("Range") or ""
        m = re.match(r"bytes=(\d*)-(\d*)$", rng.strip())
        if m and (m.group(1) or m.group(2)):
            if m.group(1):
                start = int(m.group(1))
                if m.group(2):
                    end = min(int(m.group(2)), size - 1)
            else:                                   # bytes=-N：取末尾 N 字节
                start = max(0, size - int(m.group(2)))
            if start > end or start >= size:
                self.send_response(416)
                self.send_header("Content-Range", "bytes */%d" % size)
                self.end_headers()
                return
            partial = True

        length = end - start + 1
        self.send_response(206 if partial else 200)
        self.send_header("Content-Type", ctype)
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(length))
        self.send_header("Cache-Control", "no-store")
        if partial:
            self.send_header("Content-Range", "bytes %d-%d/%d" % (start, end, size))
        self.end_headers()
        try:
            with open(path, "rb") as f:
                f.seek(start)
                left = length
                while left > 0:
                    chunk = f.read(min(65536, left))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    left -= len(chunk)
        except Exception:
            pass                                  # 客户端断开是常态，不吵

    def _api_music_prefs_get(self):
        """音乐播放偏好（上次听到哪首 / 模式 / 音量 / 位置）。

        独立存 data/music_prefs.json：不依赖 WebView2 的 localStorage
        （private_mode 或换机器都不会丢），也方便排查。
        """
        p = os.path.join(app_dir(), "data", "music_prefs.json")
        data = {}
        try:
            with open(p, "r", encoding="utf-8") as f:
                data = json.load(f)
        except Exception:
            data = {}
        self._json({"ok": True, "prefs": data if isinstance(data, dict) else {}})

    # ---------- 设定集 / 角色卡 / 大纲备忘与跨设备同步包（v2：多作品） ----------
    def _lore_path(self):
        return os.path.join(app_dir(), "data", "lore.json")

    def _lore_work(self, src=None, wid=None, name=None):
        """规范化一本作品的数据结构（兼容缺字段/旧结构）。"""
        w = src if isinstance(src, dict) else {}
        out = {
            "id": str(w.get("id") or wid or ("w_" + uuid.uuid4().hex[:10])),
            "name": str(w.get("name") or name or "未命名作品")[:60],
            "updated": str(w.get("updated") or ""),
        }
        for k in ("characters", "entries", "outlines", "relations", "trash", "snapshots", "ideas"):
            out[k] = w.get(k) if isinstance(w.get(k), list) else []
        return out

    def _lore_default(self):
        w = self._lore_work(wid="w_default", name="我的第一部作品")
        return {"v": 2, "active": w["id"], "updated": "", "works": [w]}

    def _lore_load(self):
        p = self._lore_path()
        if not os.path.isfile(p):
            return self._lore_default()
        try:
            # 主文件损坏（半截 / 非法 JSON）时回退 data/backups 最新 .bak
            data, _ = store.load_json_fallback(p, "lore.json", lambda d: isinstance(d, dict))
            if not isinstance(data, dict):
                return self._lore_default()
            if isinstance(data.get("works"), list):
                works = [self._lore_work(w) for w in data["works"] if isinstance(w, dict)]
                if not works:
                    return self._lore_default()
                ids = [w["id"] for w in works]
                active = str(data.get("active") or "")
                if active not in ids:
                    active = ids[0]
                return {"v": 2, "active": active, "updated": str(data.get("updated") or ""),
                        "works": works}
            # v1 旧单本数据：自动迁移成第一本作品（不丢内容，下次保存写回 v2）
            if any(isinstance(data.get(k), list) for k in ("characters", "entries", "outlines", "relations")):
                w = self._lore_work(data, wid="w_default", name="我的第一部作品")
                return {"v": 2, "active": w["id"], "updated": str(data.get("updated") or ""),
                        "works": [w]}
            return self._lore_default()
        except Exception:
            return self._lore_default()

    def _lore_save(self, data):
        p = self._lore_path()
        os.makedirs(os.path.dirname(p), exist_ok=True)
        if os.path.exists(p):
            make_backup(p)                # 写前留一份 .bak，损坏时可回退
        works = []
        if isinstance(data, dict) and isinstance(data.get("works"), list):
            for w in data["works"]:
                if isinstance(w, dict):
                    works.append(self._lore_work(w))
        elif isinstance(data, dict) and any(isinstance(data.get(k), list)
                                            for k in ("characters", "entries", "outlines", "relations")):
            works.append(self._lore_work(data))
        if not works:
            works = [self._lore_work(wid="w_default", name="我的第一部作品")]
        # 作品 id 去重（复制 / 导入撞 id 时重新分配）
        seen = set()
        for w in works:
            if w["id"] in seen:
                w["id"] = "w_" + uuid.uuid4().hex[:10]
            seen.add(w["id"])
        ids = [w["id"] for w in works]
        active = str(data.get("active") or "") if isinstance(data, dict) else ""
        if active not in ids:
            active = ids[0]
        now = time.strftime("%Y-%m-%d %H:%M:%S")
        for w in works:
            w["updated"] = now
        out = {"v": 2, "active": active, "updated": now, "works": works}
        tmp = p + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(out, f, ensure_ascii=False, indent=2)
        os.replace(tmp, p)
        return out

    def _api_lore_get(self):
        self._json({"ok": True, "lore": self._lore_load()})

    @write_locked
    def _api_lore_set(self):
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        try:
            lore = payload.get("lore") if isinstance(payload.get("lore"), dict) else payload
            saved = self._lore_save(lore)
            self._json({"ok": True, "lore": saved})
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)

    def _api_lore_export(self):
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        fmt = (payload.get("format") or "json").lower()
        doc = self._lore_load()
        work = None
        for w in doc["works"]:
            if w["id"] == doc["active"]:
                work = w
                break
        if work is None:
            work = doc["works"][0]
        stamp = time.strftime("%Y%m%d-%H%M%S")
        safe_name = re.sub(r'[\\/:*?"<>|]+', "_", work.get("name") or "设定")[:40] or "设定"
        try:
            os.makedirs(EXPORTS_ROOT, exist_ok=True)
            if fmt == "md":
                fn = "%s_设定集大纲合集_%s.md" % (safe_name, stamp)
                dst = os.path.join(EXPORTS_ROOT, fn)
                lines = ["# %s · 设定集 · 角色卡 · 大纲合集" % (work.get("name") or "未命名作品"), "",
                         "> 导出时间：%s" % time.strftime("%Y-%m-%d %H:%M:%S"), ""]
                lines.append("## 一、角色卡（%d）" % len(work["characters"]))
                lines.append("")
                for c in work["characters"]:
                    name = c.get("name") or "未命名角色"
                    alias = ("（别名：%s）" % c.get("alias")) if c.get("alias") else ""
                    lines.append("### %s%s" % (name, alias))
                    meta = [x for x in [c.get("role"), c.get("faction")] if x]
                    if meta:
                        lines.append("- **身份 / 阵营**：%s" % " · ".join(meta))
                    if c.get("tags"):
                        tags = c["tags"] if isinstance(c["tags"], list) else [str(c["tags"])]
                        lines.append("- **标签**：%s" % "、".join(tags))
                    if c.get("traits"):
                        lines.append("- **萌点 / 特征**：%s" % c["traits"])
                    if c.get("catchphrase"):
                        lines.append("- **口癖 / 台词**：%s" % c["catchphrase"])
                    if c.get("summary"):
                        lines.append("- **简介**：%s" % c["summary"])
                    if c.get("relations"):
                        lines.append("- **人际关系**：%s" % c["relations"])
                    if c.get("notes"):
                        lines.append("")
                        lines.append(str(c["notes"]))
                    if c.get("hiddenNotes"):
                        lines.append("")
                        lines.append("**隐藏设定**：%s" % str(c["hiddenNotes"]))
                    lines.append("")
                lines.append("## 二、世界观设定（%d）" % len(work["entries"]))
                lines.append("")
                for e in work["entries"]:
                    cat = ("[%s] " % e.get("category")) if e.get("category") else ""
                    src = "私设" if e.get("sourceType") == "fanon" else "原作考据"
                    lines.append("### %s%s（%s）" % (cat, e.get("title") or "未命名设定", src))
                    if e.get("tags"):
                        tags = e["tags"] if isinstance(e["tags"], list) else [str(e["tags"])]
                        lines.append("- **标签**：%s" % "、".join(tags))
                    if e.get("content"):
                        lines.append("")
                        lines.append(str(e["content"]))
                    lines.append("")
                lines.append("## 三、大纲与伏笔备忘（%d）" % len(work["outlines"]))
                lines.append("")
                for o in work["outlines"]:
                    vol = ("%s · " % o.get("volume")) if o.get("volume") else ""
                    lines.append("### %s%s" % (vol, o.get("title") or "未命名节点"))
                    if o.get("foreshadow"):
                        mark = "已回收" if o.get("resolved") else "未回收"
                        lines.append("- **伏笔（%s）**：%s" % (mark, o["foreshadow"]))
                    if o.get("notes"):
                        lines.append("")
                        lines.append(str(o["notes"]))
                    lines.append("")
                atomic_write(dst, "\n".join(lines), "utf-8-sig", "\r\n")
            else:
                fn = "%s_设定同步包_%s.json" % (safe_name, stamp)
                dst = os.path.join(EXPORTS_ROOT, fn)
                bundle = {
                    "type": "wuyu-lore-work-pack",
                    "v": 2,
                    "exportedAt": time.strftime("%Y-%m-%d %H:%M:%S"),
                    "work": work,
                }
                atomic_write(dst, json.dumps(bundle, ensure_ascii=False, indent=2), "utf-8", "\n")
            self._json({"ok": True, "path": dst, "name": fn})
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)

    @write_locked
    def _api_lore_import(self):
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        mode = (payload.get("mode") or "merge").lower()
        raw = payload.get("data")
        if isinstance(raw, str):
            try:
                raw = json.loads(raw)
            except Exception:
                self._json({"ok": False, "error": "同步包不是合法 JSON"}, 400)
                return
        if not isinstance(raw, dict):
            self._json({"ok": False, "error": "这个同步包的格式不太对，没法导入"}, 400)
            return
        work_in = raw.get("work") if isinstance(raw.get("work"), dict) else raw
        if isinstance(work_in.get("works"), list):
            # 整份 v2 文档：取 active 或第一本
            wl = work_in["works"]
            pick = None
            for w in wl:
                if isinstance(w, dict) and w.get("id") == work_in.get("active"):
                    pick = w
                    break
            if pick is None and wl and isinstance(wl[0], dict):
                pick = wl[0]
            work_in = pick or {}
        if isinstance(raw.get("lore"), dict) and not isinstance(work_in.get("characters"), list):
            work_in = raw["lore"]
        try:
            doc = self._lore_load()
            cur = None
            for w in doc["works"]:
                if w["id"] == doc["active"]:
                    cur = w
                    break
            if cur is None:
                cur = doc["works"][0]
                doc["active"] = cur["id"]
            if mode == "new":
                name = str(work_in.get("name") or "导入的作品").strip()[:60] or "导入的作品"
                nw = self._lore_work(work_in, wid="w_" + uuid.uuid4().hex[:10], name=name)
                nw["id"] = "w_" + uuid.uuid4().hex[:10]
                nw["updated"] = ""
                doc["works"].append(nw)
                doc["active"] = nw["id"]
                saved = self._lore_save(doc)
            elif mode == "replace":
                incoming = self._lore_work(work_in, wid=cur["id"], name=cur.get("name") or "未命名作品")
                incoming["id"] = cur["id"]
                if work_in.get("name"):
                    incoming["name"] = str(work_in.get("name"))[:60]
                for i, w in enumerate(doc["works"]):
                    if w["id"] == cur["id"]:
                        doc["works"][i] = incoming
                        break
                saved = self._lore_save(doc)
            else:
                for k in ("characters", "entries", "outlines", "relations"):
                    inc_list = work_in.get(k)
                    if not isinstance(inc_list, list):
                        continue
                    by_id = {}
                    order = []
                    for item in cur[k]:
                        if isinstance(item, dict) and item.get("id"):
                            by_id[item["id"]] = item
                            order.append(item["id"])
                    for item in inc_list:
                        if not isinstance(item, dict):
                            continue
                        iid = item.get("id") or ("%s_%d" % (k[0], int(time.time() * 1000)))
                        item["id"] = iid
                        if iid not in by_id:
                            order.append(iid)
                        by_id[iid] = item
                    cur[k] = [by_id[i] for i in order]
                saved = self._lore_save(doc)
            self._json({"ok": True, "lore": saved})
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)

    @write_locked
    def _api_music_prefs_set(self):
        payload, err = self._body()
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        prefs = payload.get("prefs")
        if not isinstance(prefs, dict):
            self._json({"ok": False, "error": "prefs 必须是对象"}, 400)
            return
        try:
            p = os.path.join(app_dir(), "data", "music_prefs.json")
            os.makedirs(os.path.dirname(p), exist_ok=True)
            tmp = p + ".tmp"
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(prefs, f, ensure_ascii=False, indent=2)
            os.replace(tmp, p)
        except Exception as exc:
            self._json({"ok": False, "error": str(exc)}, 500)
            return
        self._json({"ok": True, "prefs": prefs})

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
            try:
                v = max(0, min(100, int(payload.get("volume") or 75)))
            except (TypeError, ValueError):
                v = 75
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
        self._json({"ok": False, "error": "未知操作"}, 400)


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
    except Exception:
        pass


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
        """一次设置位置与尺寸：拖边缘只调这一个，避免 resize+move 的中间态抖动。"""
        w = self._win()
        if not w:
            return {"ok": False, "error": "窗口不可用"}
        try:
            width = max(900, int(width))
            height = max(600, int(height))
            x = int(x)
            y = int(y)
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
                except Exception:
                    pass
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
    # 上次的位置可能来自别的显示器或旧尺寸：越界就回到居中
    if x < 0 or x + width > sw:
        x = max(0, (sw - width) // 2)
    if y < 0 or y + height > sh:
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
        except Exception:
            pass

    def _finish_close(win):
        threading.Thread(target=_eval_before_close, args=(win,), daemon=True).start()
        closing_state["done"].wait(3.0)          # 兜底：最多等 3 秒
        closing_state["allowed"] = True
        try:
            save_window_state(win)
        except Exception:
            pass
        try:
            win.destroy()
        except Exception:
            pass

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
