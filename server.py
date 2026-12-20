"""Servidor local de Neo Trading Lab. Fuentes financieras de solo lectura."""
import argparse
import http.client
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import re
import socket
from pathlib import Path
import webbrowser
from urllib.parse import parse_qs, quote, urlsplit

from market import MarketFeed, FRAMES, INTERVAL, SYMBOL, SYMBOLS

ROOT = Path(__file__).resolve().parent
HOST = "127.0.0.1"
APP_ID = "neo-trading-ia-v1-readonly"
ASSETS = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/index.html": ("index.html", "text/html; charset=utf-8"),
    "/app.js": ("app.js", "text/javascript; charset=utf-8"),
    "/style.css": ("style.css", "text/css; charset=utf-8"),
    "/pro.css": ("pro.css", "text/css; charset=utf-8"),
    "/pro.js": ("pro.js", "text/javascript; charset=utf-8"),
    "/pro-model.mjs": ("pro-model.mjs", "text/javascript; charset=utf-8"),
    "/pro-charts.mjs": ("pro-charts.mjs", "text/javascript; charset=utf-8"),
    "/journal.css": ("journal.css", "text/css; charset=utf-8"),
    "/journal.js": ("journal.js", "text/javascript; charset=utf-8"),
    "/journal-model.mjs": ("journal-model.mjs", "text/javascript; charset=utf-8"),
    "/icon.svg": ("icon.svg", "image/svg+xml"),
    "/favicon.ico": ("icon.svg", "image/svg+xml"),
    "/manifest.webmanifest": ("manifest.webmanifest", "application/manifest+json"),
    "/sw.js": ("sw.js", "text/javascript; charset=utf-8"),
}
from tradingview_page import tradingview_page, TV_PERIODS, TV_SYMBOLS

LOCAL_POLICY = ("default-src 'self'; style-src 'self' 'unsafe-inline'; "
                "frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
WIDGET_POLICY = ("default-src 'none'; style-src 'unsafe-inline'; "
                 "frame-src https://www.tradingview-widget.com/embed-widget/advanced-chart/; "
                 "frame-ancestors 'self'; base-uri 'none'; form-action 'none'")




class LocalServer(ThreadingHTTPServer):
    # Windows permite compartir el puerto con SO_REUSEADDR.
    allow_reuse_address = False

    def server_bind(self):
        if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def send_body(self, status, content_type, body, policy=LOCAL_POLICY):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Content-Security-Policy", policy)
        self.send_header("Referrer-Policy", "no-referrer")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def json(self, data, status=200):
        self.send_body(status, "application/json; charset=utf-8",
                       json.dumps(data, allow_nan=False, separators=(",", ":")).encode())

    def do_GET(self):
        try:
            self.route()
        except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError):
            pass

    do_HEAD = do_GET

    def route(self):
        port = self.server.server_port
        allowed = {f"{host}:{port}" for host in (HOST, "localhost")}
        if (self.headers.get("Host", "").lower() not in allowed
                or self.headers.get("Sec-Fetch-Site") == "cross-site"
                or self.headers.get("Origin") not in {None, *(f"http://{a}" for a in allowed)}):
            return self.json({"error": "Solo acceso local."}, 403)
        url = urlsplit(self.path)
        if url.path in ASSETS:
            name, mime = ASSETS[url.path]
            try:
                content = (ROOT / name).read_bytes()
            except OSError:
                return self.json({"error": "No se pudo leer " + name}, 404)
            return self.send_body(200, mime, content)
        args = parse_qs(url.query, keep_blank_values=True)
        if url.path in ("/api/journal", "/api/journal/chart"):
            if self.headers.get("Sec-Fetch-Site") not in (None, "same-origin", "none"):
                return self.json({"error": "Solo disponible desde la aplicación local."}, 403)
            if url.path.endswith("/chart"):
                if (set(args) != {"id"} or len(args["id"]) != 1
                        or not re.fullmatch("[a-f0-9]{32}", args["id"][0])):
                    return self.json({"error": "Operación no válida."}, 400)
                result = self.server.feed.journal.request(trade_id=args["id"][0])
            else:
                if args and args != {"refresh": ["1"]}:
                    return self.json({"error": "Consulta de historial no válida."}, 400)
                result = self.server.feed.journal.request(force=bool(args))
            return self.json(result, 503 if "error" in result else 200)
        symbol = args.get("symbol", [SYMBOL])[0]
        if len(args.get("symbol", [])) > 1 or symbol not in SYMBOLS:
            return self.json({"error": "Instrumento no disponible."}, 400)
        if url.path == "/tradingview.html":
            # El script externo queda confinado a un documento sin acceso al panel.
            tf = args.get("tf", ["M5"])[0]
            if (set(args) - {"tf", "symbol"} or len(args.get("tf", [])) > 1
                    or tf not in TV_PERIODS or symbol not in TV_SYMBOLS):
                return self.json({"error": "Gráfico no disponible."}, 400)
            try:
                page = tradingview_page(symbol, tf)
            except OSError:
                return self.json({"error": "No se pudo leer la vista de TradingView."}, 404)
            return self.send_body(200, "text/html; charset=utf-8", page, WIDGET_POLICY)
        if url.path == "/api/health":
            data = self.server.feed.snapshot(symbol)
            return self.json(dict(app=APP_ID, read_only=True, interval=INTERVAL,
                                  connected="error" not in data, error=data.get("error"), symbol=symbol,
                                  flow=data.get("flow"),
                                  counts={k: len(v) for k, v in data.get("frames", {}).items()}))
        if url.path != "/api/market":
            return self.json({"error": "Ruta no disponible."}, 404)
        tf = args.get("tf", ["M5"])[0]
        if set(args) - {"tf", "symbol"} or len(args.get("tf", [])) > 1 or tf not in (*FRAMES, "all"):
            return self.json({"error": "Temporalidad no válida."}, 400)
        data = self.server.feed.snapshot(symbol)
        if "error" in data:
            return self.json(data, 503)
        if tf == "all":
            return self.json(data)
        if tf not in data["frames"]:
            return self.json({"error": data["errors"][tf]}, 503)
        brief = {k: v for k, v in data.items() if k not in ("frames", "errors")}
        return self.json(dict(brief, tf=tf, bars=data["frames"][tf]))


def existing_instance(port):
    conn = http.client.HTTPConnection(HOST, port, timeout=1)
    try:
        conn.request("GET", "/api/health")
        response = conn.getresponse()
        return response.status == 200 and json.loads(response.read(4096)).get("app") == APP_ID
    except (OSError, ValueError, AttributeError, http.client.HTTPException):
        return False
    finally:
        conn.close()


def start(open_browser=True):
    server = None
    for port in range(8765, 8776):
        try:
            server = LocalServer((HOST, port), Handler)
            break
        except OSError:
            if existing_instance(port):
                url = f"http://{HOST}:{port}/"
                print("Neo Trading Lab ya está en marcha.", url, flush=True)
                if open_browser:
                    webbrowser.open(url)
                return
    if not server:
        raise SystemExit("No se pudo abrir un puerto local entre 8765 y 8775.")
    url = f"http://{HOST}:{port}/"
    print(f"Neo Trading Lab | CFD/MT5 solo lectura | {url}", flush=True)
    print("Mantén esta ventana abierta. Pulsa Ctrl+C para terminar.", flush=True)
    with server:
        server.feed = MarketFeed()
        server.feed.thread.start()
        try:
            if open_browser:
                webbrowser.open(url)
            server.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            server.feed.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Neo Trading Lab")
    parser.add_argument("--no-browser", action="store_true", help="No abrir el navegador")
    start(not parser.parse_args().no_browser)

