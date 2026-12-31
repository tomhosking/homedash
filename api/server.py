#!/usr/bin/env python3
"""Lightweight Python API for refreshing and serving Edinburgh kids events.

Uses only the Python standard library. Run locally with:
    python3 api/server.py
or deploy to any Python host (honours PORT and CACHE_TTL_SECONDS).

Endpoints:
    GET  /api/edinburgh-events          Return cached events JSON (add ?refresh=1 to force refresh)
    POST /api/edinburgh-events/refresh  Force an immediate refresh and return updated JSON
    GET  /data/edinburgh-events.json    Same as /api/edinburgh-events (for local dashboard use)
    GET  /health                        Health check and cache metadata
    GET  /*                             Serves the static dashboard files
"""

from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse
import importlib.util
import json
import os
import threading
import time

ROOT = Path(__file__).resolve().parent.parent
DATA_FILE = ROOT / "data" / "edinburgh-events.json"
CACHE_TTL = int(os.environ.get("CACHE_TTL_SECONDS", 6 * 3600))
PORT = int(os.environ.get("PORT", 8000))
HOST = os.environ.get("HOST", "0.0.0.0")


def _load_fetcher():
    spec = importlib.util.spec_from_file_location("fetch_edinburgh_events", ROOT / "scripts" / "fetch-edinburgh-events.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


FETCHER = _load_fetcher()


class EventCache:
    def __init__(self):
        self._lock = threading.Lock()
        self._payload = None
        self._fetched_at = 0.0
        if DATA_FILE.exists():
            try:
                self._payload = json.loads(DATA_FILE.read_text(encoding="utf-8"))
                self._fetched_at = DATA_FILE.stat().st_mtime
            except Exception:
                pass

    def get(self, force=False):
        with self._lock:
            stale = self._payload is None or (time.time() - self._fetched_at) > CACHE_TTL
            if not force and not stale:
                return self._payload
            payload = FETCHER.collect_events()
            if payload["events"] or self._payload is None:
                self._payload = payload
                self._fetched_at = time.time()
                try:
                    DATA_FILE.parent.mkdir(parents=True, exist_ok=True)
                    DATA_FILE.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
                except OSError:
                    pass
            return self._payload

    def status(self):
        with self._lock:
            return {
                "ok": True,
                "updatedAt": self._payload.get("updatedAt") if self._payload else None,
                "count": len(self._payload.get("events", [])) if self._payload else 0,
                "cacheTtlSeconds": CACHE_TTL,
            }


CACHE = EventCache()


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def _send_json(self, data, status=200):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Cache-Control", "public, max-age=300")
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.end_headers()

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path in ("/api/edinburgh-events", "/data/edinburgh-events.json"):
            force = parse_qs(parsed.query).get("refresh", ["0"])[0] in ("1", "true", "yes")
            self._send_json(CACHE.get(force=force))
            return
        if parsed.path == "/health":
            self._send_json(CACHE.status())
            return
        super().do_GET()

    def do_POST(self):
        parsed = urlparse(self.path)
        if parsed.path == "/api/edinburgh-events/refresh":
            self._send_json(CACHE.get(force=True))
            return
        self._send_json({"error": "Not found"}, status=404)


def main():
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    print(f"homedash API listening on http://{HOST}:{PORT}")
    print("  GET  /api/edinburgh-events         (add ?refresh=1 to force refresh)")
    print("  POST /api/edinburgh-events/refresh")
    print("  GET  /health")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
