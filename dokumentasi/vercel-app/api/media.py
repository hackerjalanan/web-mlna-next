"""POST /api/media = info, GET /api/media = download."""
import hmac
import json
import os
import shutil
import tempfile
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from urllib.parse import parse_qs, quote, urlparse

import imageio_ffmpeg
import yt_dlp
from deno import find_deno_bin
from yt_dlp.utils import match_filter_func

PLATFORMS = {
    "youtube": ("youtube.com", "youtu.be"),
    "tiktok": ("tiktok.com",),
    "instagram": ("instagram.com",),
    "facebook": ("facebook.com", "fb.watch"),
}
# Dibuat kecil agar muat dalam batas waktu dan penyimpanan sementara Vercel
MAX_DURATION = 15 * 60
MAX_BYTES = 200 * 1024 * 1024


def platform_of(url):
    try:
        parts = urlparse(url)
        host = parts.hostname or ""
        if (parts.scheme not in ("http", "https") or len(url) > 2048
                or parts.port is not None or parts.username is not None):
            return None
    except ValueError:
        return None
    for name, domains in PLATFORMS.items():
        if any(host == d or host.endswith("." + d) for d in domains):
            return name
    return None


def base_options():
    return {
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
        "cachedir": False,
        "allowed_extractors": ["default", "-generic"],
        "js_runtimes": {"deno": {"path": find_deno_bin()}},
        "ffmpeg_location": imageio_ffmpeg.get_ffmpeg_exe(),
    }


def get_info(url, platform):
    with yt_dlp.YoutubeDL(base_options()) as ydl:
        info = ydl.extract_info(url, download=False)

    if info.get("_type") == "playlist":
        raise ValueError("Playlist/album belum didukung.")
    if info.get("is_live"):
        raise ValueError("Siaran langsung tidak didukung.")
    if (info.get("duration") or 0) > MAX_DURATION:
        raise ValueError("Durasi maksimal 15 menit.")

    top = max((min(f["width"], f["height"]) for f in info.get("formats") or []
               if f.get("vcodec") != "none" and f.get("width") and f.get("height")),
              default=0)
    video = [{"format": "mp4", "quality": str(q), "label": f"{q}p"}
             for q in (720, 480, 360) if q <= top]
    formats = video or [{"format": "mp4", "quality": "best", "label": "Otomatis"}]
    formats += [{"format": "mp3", "quality": q, "label": f"{q} kbps"}
                for q in ("192", "128")]

    return {
        "success": True,
        "platform": platform,
        "title": info.get("title"),
        "author": info.get("uploader") or info.get("channel"),
        "thumbnail": info.get("thumbnail"),
        "previewUrl": f"https://www.youtube-nocookie.com/embed/{quote(info['id'])}"
        if platform == "youtube" else None,
        "originalUrl": url,
        "formats": formats,
        "downloadAvailable": True,
    }


def download(url, fmt, quality, folder):
    options = base_options() | {
        "outtmpl": f"{folder}/%(title).80B [%(id)s].%(ext)s",
        "max_filesize": MAX_BYTES,
        "match_filter": match_filter_func(f"!is_live & duration<=?{MAX_DURATION}"),
    }
    if fmt == "mp3":
        options["format"] = "ba/b"
        options["postprocessors"] = [{"key": "FFmpegExtractAudio",
                                      "preferredcodec": "mp3",
                                      "preferredquality": quality}]
    else:
        res = "720" if quality == "best" else quality
        options["format"] = "bv*+ba/b"
        options["format_sort"] = [f"res:{res}", "vcodec:h264", "acodec:aac"]
        options["merge_output_format"] = "mp4"
        options["postprocessors"] = [{"key": "FFmpegVideoRemuxer",
                                      "preferedformat": "mp4"}]
    with yt_dlp.YoutubeDL(options) as ydl:
        ydl.download([url])
    return next(Path(folder).glob(f"*.{fmt}"), None)


class handler(BaseHTTPRequestHandler):
    def reply(self, status, data):
        body = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def fail(self, status, message):
        self.reply(status, {"success": False, "message": message})

    def authorized(self):
        # Tanpa APP_PASSWORD, semua permintaan ditolak
        expected = os.environ.get("APP_PASSWORD", "")
        given = self.headers.get("x-app-password", "")
        if expected and hmac.compare_digest(given.encode(), expected.encode()):
            return True
        self.fail(401, "Kata sandi salah atau APP_PASSWORD belum diatur.")
        return False

    def do_POST(self):
        if not self.authorized():
            return
        try:
            length = min(int(self.headers.get("Content-Length") or 0), 4096)
            url = str(json.loads(self.rfile.read(length))["url"]).strip()
        except (ValueError, KeyError, TypeError):
            return self.fail(400, "Permintaan tidak valid.")
        platform = platform_of(url)
        if not platform:
            return self.fail(400, "Link tidak valid atau platform tidak didukung.")
        try:
            self.reply(200, get_info(url, platform))
        except Exception as error:
            print(error)
            self.fail(422, str(error)[:300])

    def do_GET(self):
        if not self.authorized():
            return
        query = parse_qs(urlparse(self.path).query)
        url, fmt, quality = (query.get(k, [""])[0] for k in ("url", "format", "quality"))
        allowed = {"mp4": ("720", "480", "360", "best"), "mp3": ("192", "128")}
        if not platform_of(url) or quality not in allowed.get(fmt, ()):
            return self.fail(400, "Permintaan tidak valid.")

        with tempfile.TemporaryDirectory() as folder:
            try:
                file = download(url, fmt, quality, folder)
            except Exception as error:
                print(error)
                return self.fail(422, str(error)[:300])
            if file is None:
                return self.fail(422, "File tidak dibuat (maks. 200 MB / 15 menit).")

            self.send_response(200)
            self.send_header("Content-Type", "audio/mpeg" if fmt == "mp3" else "video/mp4")
            self.send_header("Content-Length", str(file.stat().st_size))
            self.send_header("Content-Disposition",
                             f"attachment; filename=\"media.{fmt}\"; "
                             f"filename*=UTF-8''{quote(file.name, safe='')}")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            with file.open("rb") as source:  # dikirim bertahap (streaming)
                shutil.copyfileobj(source, self.wfile, 64 * 1024)
