#!/usr/bin/env python3
"""
Local file-backed server for Yilimiz.
- Serves static site files with HTTP Range support (smooth video/audio playback & seeking).
- Saves config and ALL uploaded media (photos, videos, songs, sprites) directly into ./project-data/
  so the entire project is ready to deploy live (e.g., Vercel) with zero external backend.
- Zero third-party Python dependencies required.
"""

import json
import mimetypes
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import webbrowser
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote, urlparse

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(BASE_DIR, "project-data")
MEDIA_DIR = os.path.join(DATA_DIR, "media")
THUMBS_DIR = os.path.join(DATA_DIR, "thumbs")
CONFIG_PATH = os.path.join(DATA_DIR, "config.json")
INDEX_PATH = os.path.join(DATA_DIR, "media-index.json")
RECAP_PATH = os.path.join(DATA_DIR, "recap.mp4")

os.makedirs(MEDIA_DIR, exist_ok=True)
os.makedirs(THUMBS_DIR, exist_ok=True)

try:
    from PIL import Image, ImageOps
    HAS_PIL = True
except Exception:
    HAS_PIL = False

try:
    import cv2
    HAS_CV2 = True
except Exception:
    HAS_CV2 = False

# Ensure common media MIME types on Windows
EXTRA_MIMES = {
    ".js": "application/javascript; charset=utf-8",
    ".mjs": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".webp": "image/webp",
    ".heic": "image/heic",
    ".mp4": "video/mp4",
    ".m4v": "video/mp4",
    ".mov": "video/quicktime",
    ".webm": "video/webm",
    ".mkv": "video/x-matroska",
    ".mp3": "audio/mpeg",
    ".m4a": "audio/mp4",
    ".wav": "audio/wav",
    ".ogg": "audio/ogg",
    ".opus": "audio/opus",
    ".flac": "audio/flac",
    ".aac": "audio/aac",
}
for ext, mime in EXTRA_MIMES.items():
    mimetypes.add_type(mime, ext)

MIME_TO_EXT = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/gif": ".gif",
    "image/webp": ".webp",
    "image/bmp": ".bmp",
    "image/svg+xml": ".svg",
    "image/avif": ".avif",
    "image/heic": ".heic",
    "video/mp4": ".mp4",
    "video/webm": ".webm",
    "video/quicktime": ".mov",
    "video/x-matroska": ".mkv",
    "video/ogg": ".ogv",
    "audio/mpeg": ".mp3",
    "audio/mp3": ".mp3",
    "audio/wav": ".wav",
    "audio/x-wav": ".wav",
    "audio/ogg": ".ogg",
    "audio/opus": ".opus",
    "audio/mp4": ".m4a",
    "audio/x-m4a": ".m4a",
    "audio/aac": ".aac",
    "audio/flac": ".flac",
    "audio/webm": ".webm",
}

LOCK = threading.Lock()
HAS_FFMPEG = shutil.which("ffmpeg") is not None


def sanitize_id(raw_id: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9._-]", "_", raw_id or "").strip("._")
    if not cleaned:
        return "media"
    return cleaned[:120]


def guess_ext(mime: str, orig_name: str = "") -> str:
    mime_clean = (mime or "").split(";")[0].strip().lower()
    if mime_clean in MIME_TO_EXT:
        return MIME_TO_EXT[mime_clean]
    if orig_name and "." in orig_name:
        ext = os.path.splitext(orig_name)[1].lower()
        if re.match(r"^\.[a-z0-9]{2,5}$", ext):
            return ext
    guessed = mimetypes.guess_extension(mime_clean) if mime_clean else None
    if guessed:
        return ".jpg" if guessed == ".jpe" else guessed
    return ".bin"


def read_media_index() -> dict:
    if not os.path.isfile(INDEX_PATH):
        return {}
    try:
        with open(INDEX_PATH, "r", encoding="utf-8") as f:
            data = json.load(f)
            return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def write_json_atomic(path: str, data):
    import time
    os.makedirs(os.path.dirname(path), exist_ok=True)
    fd, tmp_path = tempfile.mkstemp(prefix=".tmp_", dir=os.path.dirname(path))
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
        last_err = None
        for _ in range(5):
            try:
                os.replace(tmp_path, path)
                last_err = None
                break
            except PermissionError as err:
                last_err = err
                time.sleep(0.08)
        if last_err is not None:
            raise last_err
    finally:
        if os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except OSError:
                pass


def write_bytes_atomic(path: str, payload: bytes):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    fd, tmp_path = tempfile.mkstemp(prefix=".tmp_", dir=os.path.dirname(path))
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(payload)
        os.replace(tmp_path, path)
    finally:
        if os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except OSError:
                pass


def mp4_has_audio_track(fpath: str) -> bool:
    try:
        ext = os.path.splitext(fpath)[1].lower()
        if ext in (".mp4", ".m4v", ".mov"):
            with open(fpath, "rb") as f:
                data = f.read()
            return b"soun" in data
    except Exception:
        pass
    return False


def build_media_meta_and_thumb(mid: str, fpath: str, mime: str) -> dict:
    """Generates a tiny 220x220 JPEG thumbnail (for 60fps heart collage & fast loading)
    and inspects image/video metadata so live Vercel never has to download 50MB+ just to prep."""
    meta = {}
    ext = os.path.splitext(fpath)[1].lower()
    is_image = mime.startswith("image/") or ext in (".jpg", ".jpeg", ".png", ".webp", ".bmp", ".gif")
    is_video = mime.startswith("video/") or ext in (".mp4", ".m4v", ".mov", ".webm", ".mkv")
    thumb_name = f"{mid}.jpg"
    thumb_path = os.path.join(THUMBS_DIR, thumb_name)

    if is_image and HAS_PIL:
        try:
            with Image.open(fpath) as im:
                im = ImageOps.exif_transpose(im)
                meta["width"], meta["height"] = im.size
                im_rgb = im.convert("RGB")
                # Center-crop to square and save crisp 220x220 JPEG (~10KB)
                w, h = im_rgb.size
                side = min(w, h)
                left = (w - side) // 2
                top = (h - side) // 2
                cropped = im_rgb.crop((left, top, left + side, top + side)).resize((220, 220), Image.Resampling.LANCZOS)
                cropped.save(thumb_path, format="JPEG", quality=82, optimize=True)
                meta["thumb"] = f"project-data/thumbs/{thumb_name}"
        except Exception:
            pass
    elif is_video:
        meta["hasAudio"] = mp4_has_audio_track(fpath)
        if HAS_CV2:
            try:
                cap = cv2.VideoCapture(fpath)
                vw = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
                vh = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)
                fps = float(cap.get(cv2.CAP_PROP_FPS) or 0)
                nframes = float(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
                if vw > 0 and vh > 0:
                    meta["width"] = vw
                    meta["height"] = vh
                if fps > 0 and nframes > 0:
                    meta["duration"] = round(nframes / fps, 2)
                ok, frame = cap.read()
                cap.release()
                if ok and frame is not None and HAS_PIL:
                    rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
                    im_rgb = Image.fromarray(rgb)
                    w, h = im_rgb.size
                    side = min(w, h)
                    left = (w - side) // 2
                    top = (h - side) // 2
                    cropped = im_rgb.crop((left, top, left + side, top + side)).resize((220, 220), Image.Resampling.LANCZOS)
                    cropped.save(thumb_path, format="JPEG", quality=82, optimize=True)
                    meta["thumb"] = f"project-data/thumbs/{thumb_name}"
            except Exception:
                pass
    return meta


def ensure_all_thumbs_and_meta():
    with LOCK:
        idx = read_media_index()
        changed = False
        for raw_id, entry in list(idx.items()):
            if not isinstance(entry, dict):
                continue
            fname = entry.get("fileName", "")
            if not fname:
                continue
            fpath = os.path.join(MEDIA_DIR, fname)
            if not os.path.isfile(fpath):
                continue
            mid = sanitize_id(raw_id)
            mime = entry.get("type", "")
            thumb_rel = entry.get("thumb", "")
            thumb_ok = bool(thumb_rel) and os.path.isfile(os.path.join(BASE_DIR, thumb_rel))
            needs_video_meta = mime.startswith("video/") and ("hasAudio" not in entry or "duration" not in entry or "width" not in entry)
            needs_img_meta = mime.startswith("image/") and ("width" not in entry)
            if not thumb_ok or needs_video_meta or needs_img_meta:
                extra = build_media_meta_and_thumb(mid, fpath, mime)
                if extra:
                    entry.update(extra)
                    changed = True
        if changed:
            write_json_atomic(INDEX_PATH, idx)
        return changed


class YilimizHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=BASE_DIR, **kwargs)

    def log_message(self, format, *args):
        sys.stdout.write(f"[server] {self.address_string()} - {format % args}\n")

    def send_json(self, obj, status=HTTPStatus.OK):
        raw = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(raw)

    def read_body(self) -> bytes:
        length = int(self.headers.get("Content-Length", "0") or "0")
        if length <= 0:
            return b""
        return self.rfile.read(length)

    def do_GET(self):
        parsed = urlparse(self.path)
        path = unquote(parsed.path)

        if path == "/api/status":
            with LOCK:
                idx = read_media_index()
            self.send_json({
                "ok": True,
                "mode": "file",
                "hasConfig": os.path.isfile(CONFIG_PATH),
                "hasRecap": os.path.isfile(RECAP_PATH),
                "recapSize": os.path.getsize(RECAP_PATH) if os.path.isfile(RECAP_PATH) else 0,
                "mediaCount": len(idx),
                "hasFfmpeg": HAS_FFMPEG,
                "dataDir": "project-data",
            })
            return

        if path == "/api/config":
            if not os.path.isfile(CONFIG_PATH):
                self.send_json({"ok": False, "error": "not_found"}, status=HTTPStatus.NOT_FOUND)
                return
            try:
                with open(CONFIG_PATH, "r", encoding="utf-8") as f:
                    cfg = json.load(f)
                self.send_json(cfg)
            except Exception as e:
                self.send_json({"ok": False, "error": str(e)}, status=HTTPStatus.INTERNAL_SERVER_ERROR)
            return

        if path == "/api/media-index":
            with LOCK:
                self.send_json(read_media_index())
            return

        if path == "/api/media-list":
            with LOCK:
                idx = read_media_index()
                items = []
                for mid, info in idx.items():
                    if not isinstance(info, dict):
                        continue
                    fname = info.get("fileName", "")
                    fpath = os.path.join(MEDIA_DIR, fname)
                    if fname and os.path.isfile(fpath):
                        items.append({
                            "id": mid,
                            "fileName": fname,
                            "url": f"project-data/media/{fname}",
                            "type": info.get("type", ""),
                            "size": os.path.getsize(fpath),
                        })
            self.send_json({"ok": True, "items": items})
            return

        # Serve static files with HTTP Range support for videos & audio
        self.serve_static_with_range(path)

    def serve_static_with_range(self, req_path: str):
        rel = req_path.lstrip("/")
        if not rel or rel.endswith("/"):
            rel = rel + "index.html"
        target = os.path.normpath(os.path.join(BASE_DIR, rel))
        if not target.startswith(BASE_DIR) or not os.path.isfile(target):
            self.send_error(HTTPStatus.NOT_FOUND, "File not found")
            return

        ext = os.path.splitext(target)[1].lower()
        ctype = EXTRA_MIMES.get(ext) or mimetypes.guess_type(target)[0] or "application/octet-stream"
        file_size = os.path.getsize(target)
        range_header = self.headers.get("Range")

        if range_header and range_header.startswith("bytes="):
            m = re.match(r"bytes=(\d*)-(\d*)", range_header)
            if m:
                start = int(m.group(1)) if m.group(1) else 0
                end = int(m.group(2)) if m.group(2) else file_size - 1
                start = max(0, min(start, file_size - 1))
                end = max(start, min(end, file_size - 1))
                length = end - start + 1
                self.send_response(HTTPStatus.PARTIAL_CONTENT)
                self.send_header("Content-Type", ctype)
                self.send_header("Accept-Ranges", "bytes")
                self.send_header("Content-Range", f"bytes {start}-{end}/{file_size}")
                self.send_header("Content-Length", str(length))
                self.send_header("Cache-Control", "no-cache")
                self.end_headers()
                with open(target, "rb") as f:
                    f.seek(start)
                    remaining = length
                    while remaining > 0:
                        chunk = f.read(min(65536, remaining))
                        if not chunk:
                            break
                        try:
                            self.wfile.write(chunk)
                        except (BrokenPipeError, ConnectionResetError):
                            return
                        remaining -= len(chunk)
                return

        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", ctype)
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(file_size))
        if ext in (".html", ".js", ".mjs", ".css", ".json"):
            self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        else:
            self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        with open(target, "rb") as f:
            while True:
                chunk = f.read(65536)
                if not chunk:
                    break
                try:
                    self.wfile.write(chunk)
                except (BrokenPipeError, ConnectionResetError):
                    return

    def do_PUT(self):
        parsed = urlparse(self.path)
        path = unquote(parsed.path)

        if path == "/api/config":
            try:
                body = self.read_body()
                cfg = json.loads(body.decode("utf-8"))
                with LOCK:
                    write_json_atomic(CONFIG_PATH, cfg)
                sys.stdout.write(f"[server] project-data/config.json KAYDEDILDI ({len(body)} byte)\n")
                sys.stdout.flush()
                self.send_json({"ok": True, "path": "project-data/config.json"})
            except Exception as e:
                self.send_json({"ok": False, "error": str(e)}, status=HTTPStatus.BAD_REQUEST)
            return

        self.send_error(HTTPStatus.NOT_FOUND)

    def do_POST(self):
        parsed = urlparse(self.path)
        path = unquote(parsed.path)

        if path.startswith("/api/media/"):
            raw_id = path[len("/api/media/"):]
            mid = sanitize_id(raw_id)
            body = self.read_body()
            mime = self.headers.get("Content-Type", "application/octet-stream").split(";")[0].strip()
            orig_name = unquote(self.headers.get("X-File-Name", ""))
            ext = guess_ext(mime, orig_name)
            fname = f"{mid}{ext}"
            fpath = os.path.join(MEDIA_DIR, fname)

            with LOCK:
                idx = read_media_index()
                # Remove old file for same ID if extension changed
                prev = idx.get(raw_id) or idx.get(mid)
                if isinstance(prev, dict):
                    old_name = prev.get("fileName", "")
                    if old_name and old_name != fname:
                        old_path = os.path.join(MEDIA_DIR, old_name)
                        if os.path.isfile(old_path):
                            try:
                                os.remove(old_path)
                            except OSError:
                                pass
                write_bytes_atomic(fpath, body)
                entry = {
                    "fileName": fname,
                    "type": mime,
                    "size": len(body),
                }
                extra = build_media_meta_and_thumb(mid, fpath, mime)
                entry.update(extra)
                idx[raw_id] = entry
                write_json_atomic(INDEX_PATH, idx)

            self.send_json({
                "ok": True,
                "id": raw_id,
                "url": f"project-data/media/{fname}",
                **entry,
            })
            return

        if path == "/api/media-clear":
            with LOCK:
                for d in (MEDIA_DIR, THUMBS_DIR):
                    if os.path.isdir(d):
                        for name in os.listdir(d):
                            fp = os.path.join(d, name)
                            if os.path.isfile(fp):
                                try:
                                    os.remove(fp)
                                except OSError:
                                    pass
                write_json_atomic(INDEX_PATH, {})
            self.send_json({"ok": True})
            return

        if path == "/api/reset-all":
            with LOCK:
                for d in (MEDIA_DIR, THUMBS_DIR):
                    if os.path.isdir(d):
                        for name in os.listdir(d):
                            fp = os.path.join(d, name)
                            if os.path.isfile(fp):
                                try:
                                    os.remove(fp)
                                except OSError:
                                    pass
                if os.path.isfile(CONFIG_PATH):
                    try:
                        os.remove(CONFIG_PATH)
                    except OSError:
                        pass
                write_json_atomic(INDEX_PATH, {})
            self.send_json({"ok": True})
            return

        if path == "/api/recap":
            body = self.read_body()
            if not body:
                self.send_json({"ok": False, "error": "empty_body"}, status=HTTPStatus.BAD_REQUEST)
                return
            with LOCK:
                write_bytes_atomic(RECAP_PATH, body)
            sys.stdout.write(f"[server] project-data/recap.mp4 KAYDEDILDI ({len(body)} byte)\n")
            sys.stdout.flush()
            self.send_json({"ok": True, "url": "project-data/recap.mp4", "size": len(body)})
            return

        if path == "/api/convert-mp4":
            if not HAS_FFMPEG:
                self.send_json({"ok": False, "error": "ffmpeg_not_found"}, status=HTTPStatus.NOT_IMPLEMENTED)
                return
            body = self.read_body()
            in_path = None
            out_path = None
            try:
                fd_in, in_path = tempfile.mkstemp(suffix=".webm")
                with os.fdopen(fd_in, "wb") as f:
                    f.write(body)
                out_path = in_path[:-5] + ".mp4"
                cmd = [
                    "ffmpeg", "-y", "-i", in_path,
                    "-c:v", "libx264", "-preset", "fast", "-crf", "22",
                    "-pix_fmt", "yuv420p", "-movflags", "+faststart",
                    "-c:a", "aac", "-b:a", "192k",
                    out_path,
                ]
                proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=180)
                if proc.returncode != 0 or not os.path.isfile(out_path):
                    self.send_json({"ok": False, "error": "ffmpeg_failed"}, status=HTTPStatus.INTERNAL_SERVER_ERROR)
                    return
                with open(out_path, "rb") as f:
                    mp4_bytes = f.read()
                self.send_response(HTTPStatus.OK)
                self.send_header("Content-Type", "video/mp4")
                self.send_header("Content-Length", str(len(mp4_bytes)))
                self.end_headers()
                self.wfile.write(mp4_bytes)
            except Exception as e:
                self.send_json({"ok": False, "error": str(e)}, status=HTTPStatus.INTERNAL_SERVER_ERROR)
            finally:
                for p in (in_path, out_path):
                    if p and os.path.isfile(p):
                        try:
                            os.remove(p)
                        except OSError:
                            pass
            return

        self.send_error(HTTPStatus.NOT_FOUND)

    def do_DELETE(self):
        parsed = urlparse(self.path)
        path = unquote(parsed.path)

        if path == "/api/recap":
            deleted = False
            with LOCK:
                if os.path.isfile(RECAP_PATH):
                    try:
                        os.remove(RECAP_PATH)
                        deleted = True
                    except OSError:
                        pass
            self.send_json({"ok": True, "deleted": deleted})
            return

        if path.startswith("/api/media/"):
            raw_id = path[len("/api/media/"):]
            mid = sanitize_id(raw_id)
            deleted = False
            with LOCK:
                idx = read_media_index()
                entry = idx.pop(raw_id, None) or idx.pop(mid, None)
                if isinstance(entry, dict):
                    fname = entry.get("fileName", "")
                    if fname:
                        fpath = os.path.join(MEDIA_DIR, fname)
                        if os.path.isfile(fpath):
                            try:
                                os.remove(fpath)
                                deleted = True
                            except OSError:
                                pass
                else:
                    # Fallback: delete any file starting with "<mid>."
                    prefix = f"{mid}."
                    for name in list(os.listdir(MEDIA_DIR)):
                        if name.startswith(prefix):
                            try:
                                os.remove(os.path.join(MEDIA_DIR, name))
                                deleted = True
                            except OSError:
                                pass
                # Delete matching thumbnail too
                thumb_path = os.path.join(THUMBS_DIR, f"{mid}.jpg")
                if os.path.isfile(thumb_path):
                    try:
                        os.remove(thumb_path)
                    except OSError:
                        pass
                write_json_atomic(INDEX_PATH, idx)
            self.send_json({"ok": True, "deleted": deleted})
            return

        self.send_error(HTTPStatus.NOT_FOUND)


def main():
    ensure_all_thumbs_and_meta()
    port = int(os.environ.get("PORT", "8080"))
    host = "127.0.0.1"
    server = ThreadingHTTPServer((host, port), YilimizHandler)
    url = f"http://localhost:{port}"
    print("=" * 54)
    print(f"  Yilimiz sunucusu hazir: {url}")
    print(f"  Veri klasoru: {DATA_DIR}")
    print(f"  FFmpeg MP4 donusturucu: {'VAR' if HAS_FFMPEG else 'YOK (tarayici MP4 kullanilir)'}")
    print("  Kapatmak icin bu pencereyi kapatin veya Ctrl+C basin.")
    print("=" * 54)
    if "--no-browser" not in sys.argv:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nSunucu durduruluyor...")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
