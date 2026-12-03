#!/usr/bin/env python3
"""Local preview server with live reload. Nothing to install.

    python3 dev.py              # then open http://localhost:5173
    python3 dev.py --port 8080

Save any file in this folder and the browser refreshes by itself.
CSS-only changes swap in place, so you keep your scroll position.
"""
import argparse
import os
import threading
import time
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.abspath(__file__))
WATCH_EXT = {".html", ".css", ".js", ".svg", ".png", ".jpg", ".jpeg", ".webp", ".json"}

_state = {"version": 0, "kind": "reload"}
_cond = threading.Condition()

CLIENT = b"""<script>/* dev.py live reload */(()=>{const es=new EventSource('/__livereload');
es.onmessage=e=>{if(e.data==='css'){document.querySelectorAll('link[rel=stylesheet]').forEach(l=>{
const u=new URL(l.href);if(u.origin!==location.origin)return;u.searchParams.set('v',Date.now());l.href=u.href;});}
else location.reload();};})();</script>"""


def _snapshot():
    snap = {}
    for dirpath, dirnames, filenames in os.walk(ROOT):
        dirnames[:] = [d for d in dirnames if not d.startswith(".") and d != "node_modules"]
        for name in filenames:
            if os.path.splitext(name)[1].lower() in WATCH_EXT:
                path = os.path.join(dirpath, name)
                try:
                    snap[path] = os.stat(path).st_mtime_ns
                except OSError:
                    pass
    return snap


def _watch():
    prev = _snapshot()
    while True:
        time.sleep(0.25)
        cur = _snapshot()
        if cur == prev:
            continue
        changed = {p for p in set(cur) | set(prev) if cur.get(p) != prev.get(p)}
        with _cond:
            _state["version"] += 1
            _state["kind"] = "css" if all(p.endswith(".css") for p in changed) else "reload"
            _cond.notify_all()
        prev = cur


class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *args):
        pass

    def do_GET(self):
        if self.path == "/__livereload":
            return self._stream()
        path = self.translate_path(self.path)
        if os.path.isdir(path) and self.path.split("?")[0].endswith("/"):
            path = os.path.join(path, "index.html")
        if path.endswith(".html") and os.path.isfile(path):
            with open(path, "rb") as f:
                body = f.read()
            i = body.lower().rfind(b"</body>")
            body = body[:i] + CLIENT + body[i:] if i != -1 else body + CLIENT
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return None
        return super().do_GET()

    def _stream(self):
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.end_headers()
        with _cond:
            seen = _state["version"]
        try:
            while True:
                with _cond:
                    _cond.wait(timeout=15)
                    version, kind = _state["version"], _state["kind"]
                if version != seen:
                    seen = version
                    self.wfile.write(f"data: {kind}\n\n".encode())
                else:
                    self.wfile.write(b": ping\n\n")
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError):
            pass


def main():
    parser = argparse.ArgumentParser(description="Preview the site with live reload.")
    parser.add_argument("--port", type=int, default=5173)
    args = parser.parse_args()
    threading.Thread(target=_watch, daemon=True).start()
    server = ThreadingHTTPServer(("127.0.0.1", args.port), partial(Handler, directory=ROOT))
    server.daemon_threads = True
    print(f"Previewing at http://localhost:{args.port}  (Ctrl+C to stop)", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
