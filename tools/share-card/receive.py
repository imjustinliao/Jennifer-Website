#!/usr/bin/env python3
"""Tiny frame receiver for render.html. Nothing to install.

    python3 tools/share-card/receive.py --out /some/scratch/folder

It listens on 127.0.0.1 only and saves every PNG the render page POSTs to
  POST /save?name=frame-0001.png   (body: the PNG bytes)
into --out. Write frames OUTSIDE the project folder: dev.py reloads every open
page when a .png inside the project changes.
"""
import argparse
import os
import re
from functools import partial
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

ALLOWED_ORIGINS = {"http://localhost:5173", "http://127.0.0.1:5173"}
SAFE_NAME = re.compile(r"^[A-Za-z0-9._-]{1,80}\.png$")
MAX_BYTES = 20 * 1024 * 1024


class Handler(BaseHTTPRequestHandler):
    def __init__(self, *args, out_dir, **kwargs):
        self.out_dir = out_dir
        super().__init__(*args, **kwargs)

    def _cors(self):
        origin = self.headers.get("Origin", "")
        if origin in ALLOWED_ORIGINS:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Methods", "POST, GET, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")

    def _reply(self, code, text):
        body = text.encode()
        self.send_response(code)
        self._cors()
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_GET(self):
        if urlparse(self.path).path == "/ping":
            return self._reply(200, "ok")
        return self._reply(404, "not found")

    def do_POST(self):
        url = urlparse(self.path)
        if url.path != "/save":
            return self._reply(404, "not found")
        name = (parse_qs(url.query).get("name") or [""])[0]
        if not SAFE_NAME.match(name):
            return self._reply(400, "bad name")
        size = int(self.headers.get("Content-Length") or 0)
        if not 0 < size <= MAX_BYTES:
            return self._reply(400, "bad size")
        data = self.rfile.read(size)
        if not data.startswith(b"\x89PNG"):
            return self._reply(400, "not a png")
        with open(os.path.join(self.out_dir, name), "wb") as f:
            f.write(data)
        return self._reply(200, f"saved {name} ({size} bytes)")

    def log_message(self, *args):
        pass


def main():
    parser = argparse.ArgumentParser(description="Save frames POSTed by render.html.")
    parser.add_argument("--out", required=True, help="folder for the PNGs (outside the project)")
    parser.add_argument("--port", type=int, default=5179)
    args = parser.parse_args()
    out_dir = os.path.abspath(args.out)
    os.makedirs(out_dir, exist_ok=True)
    server = ThreadingHTTPServer(("127.0.0.1", args.port), partial(Handler, out_dir=out_dir))
    server.daemon_threads = True
    print(f"Receiving frames on http://127.0.0.1:{args.port} -> {out_dir}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
