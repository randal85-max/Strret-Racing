#!/usr/bin/env python3
"""STREET RACING LEGENDS - 3D open-world street racing game.

Developed by CA Randal Rodrigues

Run:  python street_racing_legends.py
Needs Python 3.8+ and a browser with WebGL (Edge or Chrome recommended).
Only the standard library is used and no internet connection is needed: the whole
game (Three.js included, MIT licence, (c) Three.js authors) is embedded below.

Options:  --port N      preferred local port (default 47615)
          --no-browser  only start the local server and print the address
          --export F    write the game as a standalone HTML file and exit
"""
import argparse
import base64
import http.server
import json
import os
import shutil
import subprocess
import sys
import threading
import time
import webbrowser
import zlib

TITLE = "STREET RACING LEGENDS"
CREDIT = "Developed by CA Randal Rodrigues"
VERSION = "1.0.0"
DEFAULT_PORT = 47615
MAX_SAVE = 200_000
IDLE_LIMIT = 180      # seconds without a sign of life before the launcher exits
BYE_GRACE = 8         # seconds after the page closes (a reload pings again)


def data_dir():
    base = os.environ.get("SLR_DATA_DIR")
    if not base:
        if os.name == "nt":
            root = os.environ.get("APPDATA") or os.path.expanduser("~")
        else:
            root = os.environ.get("XDG_DATA_HOME") or os.path.expanduser("~/.local/share")
        base = os.path.join(root, "StreetRacingLegends")
    os.makedirs(base, exist_ok=True)
    return base


def log(msg):
    if sys.stdout is not None:          # a windowed .exe has no console
        try:
            print(msg, flush=True)
        except (OSError, ValueError):
            pass


def game_html():
    return zlib.decompress(base64.b85decode("".join(GAME_BLOB.split())))


class State:
    def __init__(self, html, folder):
        self.html = html
        self.save_path = os.path.join(folder, "save.json")
        self.lock = threading.Lock()
        self.last_seen = None
        self.bye_at = None
        self.quit = threading.Event()


class Handler(http.server.BaseHTTPRequestHandler):
    server_version = "SLR/" + VERSION
    timeout = 20

    def log_message(self, *args):
        pass

    @property
    def state(self):
        return self.server.state

    def local_only(self):
        """Refuse requests that did not come from the game page on this machine."""
        port = self.server.server_address[1]
        hosts = {"127.0.0.1:%d" % port, "localhost:%d" % port}
        origin = self.headers.get("Origin")
        if self.headers.get("Host") not in hosts or (origin and origin.split("//")[-1] not in hosts):
            self.reply(403, b"forbidden", "text/plain")
            return False
        return True

    def reply(self, code, body=b"", ctype="application/json"):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def alive(self):
        self.state.last_seen = time.monotonic()
        self.state.bye_at = None

    def do_GET(self):
        if not self.local_only():
            return
        path = self.path.split("?")[0]
        if path in ("/", "/index.html"):
            self.alive()
            self.reply(200, self.state.html, "text/html; charset=utf-8")
        elif path == "/ping":
            self.alive()
            self.reply(204)
        elif path == "/save":
            self.alive()
            try:
                with self.state.lock, open(self.state.save_path, "rb") as f:
                    body = f.read(MAX_SAVE)
                json.loads(body)
            except (OSError, ValueError):
                self.reply(200, b"null")   # nothing saved yet
                return
            self.reply(200, body)
        else:
            self.reply(404, b"not found", "text/plain")

    do_HEAD = do_GET

    def do_POST(self):
        if not self.local_only():
            return
        path = self.path.split("?")[0]
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            length = -1
        if length < 0 or length > MAX_SAVE:
            self.reply(413)
            return
        body = self.rfile.read(length)
        if path == "/save":
            try:
                data = json.loads(body)
                if not isinstance(data, dict) or "cash" not in data:
                    raise ValueError
            except ValueError:
                self.reply(400)
                return
            tmp = self.state.save_path + ".tmp"
            with self.state.lock:
                with open(tmp, "wb") as f:
                    f.write(body)
                os.replace(tmp, self.state.save_path)
            self.alive()
            self.reply(204)
        elif path == "/bye":
            self.state.bye_at = time.monotonic()
            self.reply(204)
        elif path == "/quit":
            self.reply(204)
            self.state.quit.set()
        else:
            self.reply(404)


class Server(http.server.ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = os.name != "nt"   # on Windows this would let two copies share a port


def make_server(port, html, folder):
    last = None
    for candidate in [port] + list(range(port + 1, port + 10)) + [0]:
        try:
            srv = Server(("127.0.0.1", candidate), Handler)
            break
        except OSError as exc:
            last = exc
    else:
        raise last
    srv.state = State(html, folder)
    return srv


def find_browser():
    """Edge or Chrome, so the game can open in its own window."""
    names = ["msedge", "chrome", "google-chrome", "google-chrome-stable", "chromium", "chromium-browser"]
    paths = []
    if os.name == "nt":
        for var in ("PROGRAMFILES(X86)", "PROGRAMFILES", "LOCALAPPDATA"):
            root = os.environ.get(var)
            if root:
                paths.append(os.path.join(root, "Microsoft", "Edge", "Application", "msedge.exe"))
                paths.append(os.path.join(root, "Google", "Chrome", "Application", "chrome.exe"))
    elif sys.platform == "darwin":
        paths += ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
                  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"]
    for p in paths:
        if os.path.isfile(p):
            return p
    for n in names:
        found = shutil.which(n)
        if found:
            return found
    return None


def open_game(url, folder):
    exe = find_browser()
    if exe:
        args = [exe, "--app=" + url, "--user-data-dir=" + os.path.join(folder, "browser"),
                "--no-first-run", "--no-default-browser-check", "--start-maximized",
                "--autoplay-policy=no-user-gesture-required"]
        try:
            subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            return "window"
        except OSError:
            pass
    return "tab" if webbrowser.open(url) else "manual"


def wait_until_done(state, started):
    while not state.quit.wait(0.5):
        now = time.monotonic()
        if state.bye_at and now - state.bye_at > BYE_GRACE:
            return "game window closed"
        if state.last_seen and now - state.last_seen > IDLE_LIMIT:
            return "no activity"
        if not state.last_seen and now - started > 600:
            return "the game was never opened"
    return "quit from the menu"


def message_box(text):
    if os.name == "nt":
        try:
            import ctypes
            ctypes.windll.user32.MessageBoxW(None, text, TITLE, 0x40)
        except Exception:
            pass
    log(text)


def main(argv=None):
    ap = argparse.ArgumentParser(description=TITLE + " - " + CREDIT)
    ap.add_argument("--port", type=int, default=DEFAULT_PORT)
    ap.add_argument("--no-browser", action="store_true")
    ap.add_argument("--export", metavar="FILE")
    ap.add_argument("--version", action="version", version="%s %s - %s" % (TITLE, VERSION, CREDIT))
    args = ap.parse_args(argv)
    html = game_html()
    if args.export:
        with open(args.export, "wb") as f:
            f.write(html)
        log("Wrote " + args.export)
        return 0
    folder = data_dir()
    srv = make_server(args.port, html, folder)
    url = "http://127.0.0.1:%d/" % srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    log("%s  -  %s" % (TITLE, CREDIT))
    log("Game running at " + url)
    log("Keep this window open while you play (Ctrl+C to stop).")
    started = time.monotonic()
    try:
        if not args.no_browser and open_game(url, folder) == "manual":
            message_box("Open this address in Chrome, Edge or Firefox:\n" + url)
        reason = wait_until_done(srv.state, started)
        log("Closing: " + reason)
    except KeyboardInterrupt:
        pass
    finally:
        srv.shutdown()
        srv.server_close()
    return 0


GAME_BLOB = """
@@BLOB@@
"""

if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as exc:      # make failures visible in the windowed .exe
        message_box("The game could not start:\n%s" % exc)
        sys.exit(1)
