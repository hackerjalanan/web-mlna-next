
"""POST /api/media = media information
GET  /api/media = download media
"""

import json
import os
import shutil
import stat
import subprocess
import tempfile

from functools import lru_cache
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from urllib.parse import parse_qs, quote, urlparse

import imageio_ffmpeg
import yt_dlp

try:
    from deno import find_deno_bin
except ImportError:
    find_deno_bin = None


# =========================================================
# CONFIGURATION
# =========================================================

PLATFORMS = {
    "youtube": ("youtube.com", "youtu.be"),
    "tiktok": ("tiktok.com",),
    "instagram": ("instagram.com",),
    "facebook": ("facebook.com", "fb.watch"),
}

MAX_DURATION = 15 * 60
MAX_BYTES = 200 * 1024 * 1024
MAX_REQUEST_SIZE = 4096

ALLOWED_FORMATS = {
    "mp4": ("720", "480", "360", "best"),
    "mp3": ("192", "128"),
}


# =========================================================
# DENO RESOLUTION
# =========================================================

@lru_cache(maxsize=1)
def resolve_deno():
    """Mencari dan memvalidasi executable Deno."""

    candidates = []

    if find_deno_bin:
        try:
            path = find_deno_bin()

            if path:
                candidates.append(str(path))

        except Exception as error:
            print("DENO FIND ERROR:", repr(error))

    system_deno = shutil.which("deno")

    if system_deno:
        candidates.append(system_deno)

    for candidate in candidates:
        try:
            path = Path(candidate)

            if not path.is_file():
                continue

            # Pastikan executable memiliki permission.
            try:
                os.chmod(
                    path,
                    path.stat().st_mode
                    | stat.S_IXUSR
                    | stat.S_IXGRP
                    | stat.S_IXOTH
                )
            except OSError as error:
                print("DENO CHMOD WARNING:", repr(error))

            result = subprocess.run(
                [str(path), "--version"],
                capture_output=True,
                text=True,
                timeout=10,
            )

            if result.returncode == 0:
                print("DENO AVAILABLE:", str(path))
                print("DENO VERSION:", result.stdout.strip())
                return str(path)

            print(
                "DENO EXECUTION FAILED:",
                result.stderr[:500]
            )

        except Exception as error:
            print("DENO VALIDATION ERROR:", repr(error))

    print("DENO NOT AVAILABLE")

    return None


# =========================================================
# BASE YT-DLP OPTIONS
# =========================================================

def base_options():

    ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()

    if not Path(ffmpeg).is_file():
        raise RuntimeError("FFmpeg tidak ditemukan.")

    options = {
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
        "cachedir": False,

        "socket_timeout": 20,
        "retries": 2,
        "fragment_retries": 2,
        "concurrent_fragment_downloads": 1,

        "ffmpeg_location": ffmpeg,

        "allowed_extractors": [
            "default",
            "-generic",
        ],
    }

    deno = resolve_deno()

    if deno:
        options["js_runtimes"] = {
            "deno": {
                "path": deno,
            }
        }

    return options


def require_youtube_runtime(platform, options):
    """Memastikan runtime JavaScript tersedia untuk YouTube."""

    if platform == "youtube" and not options.get("js_runtimes"):
        raise RuntimeError(
            "Deno tidak tersedia atau tidak dapat dijalankan di server."
        )


# =========================================================
# URL VALIDATION
# =========================================================

def platform_of(url):

    if not isinstance(url, str):
        return None

    if not url or len(url) > 2048:
        return None

    try:
        parts = urlparse(url)

        host = (parts.hostname or "").lower().rstrip(".")

        if (
            parts.scheme != "https"
            or not host
            or parts.port is not None
            or parts.username is not None
            or parts.password is not None
        ):
            return None

    except ValueError:
        return None

    for name, domains in PLATFORMS.items():

        for domain in domains:

            if host == domain or host.endswith("." + domain):
                return name

    return None


# =========================================================
# MEDIA VALIDATION
# =========================================================

def validate_media_info(info):

    if not isinstance(info, dict):
        raise ValueError("Informasi media tidak valid.")

    if info.get("_type") == "playlist":
        raise ValueError("Playlist belum didukung.")

    if info.get("is_live"):
        raise ValueError("Live streaming tidak didukung.")

    duration = info.get("duration")

    if duration is None:
        raise ValueError("Durasi media tidak dapat diverifikasi.")

    if duration > MAX_DURATION:
        raise ValueError("Durasi maksimal 15 menit.")


def media_match_filter(info, *, incomplete=False):

    if info.get("is_live"):
        return "Live streaming tidak didukung."

    duration = info.get("duration")

    if duration is None:
        return "Durasi media tidak diketahui."

    if duration > MAX_DURATION:
        return "Durasi maksimal 15 menit."

    return None


# =========================================================
# MEDIA INFORMATION
# =========================================================

def get_info(url, platform):

    options = base_options()

    require_youtube_runtime(platform, options)

    with yt_dlp.YoutubeDL(options) as ydl:
        info = ydl.extract_info(
            url,
            download=False,
        )

    validate_media_info(info)

    video_formats = [
        f
        for f in (info.get("formats") or [])
        if (
            f.get("vcodec") not in (None, "none")
            and f.get("height")
        )
    ]

    top_height = max(
        (
            int(f["height"])
            for f in video_formats
        ),
        default=0,
    )

    video = [
        {
            "format": "mp4",
            "quality": str(q),
            "label": f"{q}p",
        }
        for q in (720, 480, 360)
        if q <= top_height
    ]

    if not video:
        video = [
            {
                "format": "mp4",
                "quality": "best",
                "label": "Otomatis",
            }
        ]

    audio = [
        {
            "format": "mp3",
            "quality": q,
            "label": f"{q} kbps",
        }
        for q in ("192", "128")
    ]

    formats = video + audio

    video_id = info.get("id")

    preview_url = None

    if platform == "youtube" and video_id:

        preview_url = (
            "https://www.youtube-nocookie.com/embed/"
            + quote(str(video_id), safe="")
        )

    return {
        "success": True,
        "platform": platform,
        "title": info.get("title"),
        "author": (
            info.get("uploader")
            or info.get("channel")
        ),
        "thumbnail": info.get("thumbnail"),
        "previewUrl": preview_url,
        "originalUrl": url,
        "duration": info.get("duration"),
        "formats": formats,
        "downloadAvailable": bool(formats),
    }


# =========================================================
# DOWNLOAD
# =========================================================

def download(url, fmt, quality, folder):

    platform = platform_of(url)

    if not platform:
        raise ValueError("Platform tidak didukung.")

    if quality not in ALLOWED_FORMATS.get(fmt, ()):
        raise ValueError("Format atau kualitas tidak didukung.")

    options = base_options()

    require_youtube_runtime(platform, options)

    options.update({
        "outtmpl": str(
            Path(folder) / "%(id)s.%(ext)s"
        ),

        "max_filesize": MAX_BYTES,

        "match_filter": media_match_filter,

        "overwrites": True,
    })

    # -----------------------------------------------------
    # MP3
    # -----------------------------------------------------

    if fmt == "mp3":

        options["format"] = "bestaudio/best"

        options["postprocessors"] = [
            {
                "key": "FFmpegExtractAudio",
                "preferredcodec": "mp3",
                "preferredquality": quality,
            }
        ]

    # -----------------------------------------------------
    # MP4
    # -----------------------------------------------------

    elif fmt == "mp4":

        height_filter = (
            ""
            if quality == "best"
            else f"[height<={quality}]"
        )

        options["format"] = (
            f"bv*{height_filter}[ext=mp4]"
            "+ba[ext=m4a]"
            "/"
            f"b{height_filter}[ext=mp4]"
        )

        options["merge_output_format"] = "mp4"

        options["postprocessors"] = [
            {
                "key": "FFmpegVideoRemuxer",
                "preferedformat": "mp4",
            }
        ]

    else:
        raise ValueError("Format tidak didukung.")

    # -----------------------------------------------------
    # EXECUTE DOWNLOAD
    # -----------------------------------------------------

    with yt_dlp.YoutubeDL(options) as ydl:
        ydl.download([url])

    # -----------------------------------------------------
    # FIND OUTPUT
    # -----------------------------------------------------

    files = list(
        Path(folder).glob(f"*.{fmt}")
    )

    if not files:
        return None

    file = max(
        files,
        key=lambda item: item.stat().st_mtime,
    )

    # -----------------------------------------------------
    # FINAL FILE VALIDATION
    # -----------------------------------------------------

    file_size = file.stat().st_size

    if file_size <= 0:
        file.unlink(missing_ok=True)

        raise ValueError(
            "File hasil download kosong."
        )

    if file_size > MAX_BYTES:
        file.unlink(missing_ok=True)

        raise ValueError(
            "Ukuran file melebihi batas 200 MB."
        )

    return file


# =========================================================
# HTTP HANDLER
# =========================================================

class handler(BaseHTTPRequestHandler):

    def reply(self, status, data):

        body = json.dumps(
            data,
            ensure_ascii=False,
        ).encode("utf-8")

        self.send_response(status)

        self.send_header(
            "Content-Type",
            "application/json; charset=utf-8",
        )

        self.send_header(
            "Content-Length",
            str(len(body)),
        )

        self.send_header(
            "Cache-Control",
            "no-store",
        )

        self.end_headers()

        self.wfile.write(body)

    def fail(self, status, message):

        self.reply(
            status,
            {
                "success": False,
                "message": message,
            },
        )

    # =====================================================
    # POST: GET MEDIA INFORMATION
    # =====================================================

    def do_POST(self):

        try:
            length = int(
                self.headers.get("Content-Length") or 0
            )

            if length <= 0:
                return self.fail(
                    400,
                    "Request kosong.",
                )

            if length > MAX_REQUEST_SIZE:
                return self.fail(
                    413,
                    "Ukuran request terlalu besar.",
                )

            raw_body = self.rfile.read(length)

            data = json.loads(raw_body)

            if not isinstance(data, dict):
                return self.fail(
                    400,
                    "Format request tidak valid.",
                )

            url = str(
                data.get("url") or ""
            ).strip()

        except (ValueError, TypeError, KeyError):

            return self.fail(
                400,
                "Permintaan tidak valid.",
            )

        platform = platform_of(url)

        if not platform:
            return self.fail(
                400,
                "Link tidak valid atau platform tidak didukung.",
            )

        try:
            result = get_info(url, platform)

            self.reply(200, result)

        except Exception as error:

            print(
                "MEDIA INFO ERROR:",
                repr(error),
            )

            self.fail(
                422,
                "Gagal mengambil informasi media.",
            )

    # =====================================================
    # GET: DOWNLOAD MEDIA
    # =====================================================

    def do_GET(self):

        response_started = False

        try:
            query = parse_qs(
                urlparse(self.path).query,
                max_num_fields=8,
            )

            url = query.get("url", [""])[0]
            fmt = query.get("format", [""])[0]
            quality = query.get("quality", [""])[0]

        except ValueError:

            return self.fail(
                400,
                "Parameter request tidak valid.",
            )

        if not platform_of(url):
            return self.fail(
                400,
                "Link tidak valid atau platform tidak didukung.",
            )

        if quality not in ALLOWED_FORMATS.get(fmt, ()):
            return self.fail(
                400,
                "Format atau kualitas tidak didukung.",
            )

        try:

            with tempfile.TemporaryDirectory(
                prefix="media-",
            ) as folder:

                file = download(
                    url,
                    fmt,
                    quality,
                    folder,
                )

                if file is None:
                    return self.fail(
                        422,
                        "File tidak berhasil dibuat.",
                    )

                file_size = file.stat().st_size

                content_type = (
                    "audio/mpeg"
                    if fmt == "mp3"
                    else "video/mp4"
                )

                # Response mulai dikirim.
                response_started = True

                self.send_response(200)

                self.send_header(
                    "Content-Type",
                    content_type,
                )

                self.send_header(
                    "Content-Length",
                    str(file_size),
                )

                self.send_header(
                    "Content-Disposition",
                    (
                        f'attachment; filename="media.{fmt}"; '
                        f"filename*=UTF-8''{quote(file.name, safe='')}"
                    ),
                )

                self.send_header(
                    "Cache-Control",
                    "no-store",
                )

                self.end_headers()

                # Stream file bertahap.
                with file.open("rb") as source:

                    shutil.copyfileobj(
                        source,
                        self.wfile,
                        64 * 1024,
                    )

        except (
            BrokenPipeError,
            ConnectionResetError,
        ):

            print("CLIENT DISCONNECTED")

        except Exception as error:

            print(
                "MEDIA DOWNLOAD ERROR:",
                repr(error),
            )

            # Jangan mengirim JSON setelah response download dimulai.
            if not response_started:

                try:
                    self.fail(
                        422,
                        "Download gagal. Periksa URL atau format media.",
                    )
                except Exception:
                    pass
