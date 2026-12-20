"""Pruebas locales. No abren el terminal ni generan precios de mercado."""
import ast
import http.client
import json
import re
import threading
import unittest
from urllib.parse import unquote

from server import ASSETS, ROOT, HOST, LocalServer, Handler, existing_instance
from market import MarketFeed, FRAMES, SYMBOL
from flow import NASDAQ, summarize, TickError, minutes


class ReadOnlyTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = LocalServer((HOST, 0), Handler)
        cls.server.feed = MarketFeed()  # Sin iniciar el hilo del terminal
        cls.port = cls.server.server_port
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join()

    def request(self, path, method="GET", headers=None):
        conn = http.client.HTTPConnection(HOST, self.port, timeout=3)
        try:
            conn.request(method, path, headers=headers or {})
            response = conn.getresponse()
            return response.status, response.read(), response.getheader("Cache-Control")
        finally:
            conn.close()

    def test_assets_and_localhost(self):
        for path in ASSETS:
            status, body, policy = self.request(path, headers={"Host": f"localhost:{self.port}"})
            self.assertEqual(status, 200, path)
            self.assertTrue(body)
            self.assertEqual(policy, "no-store")

    def test_health_and_duplicate_launch(self):
        self.assertTrue(existing_instance(self.port))
        health = json.loads(self.request("/api/health")[1])
        self.assertTrue(health["read_only"])
        self.assertFalse(health["connected"])
        self.assertEqual(health["counts"], {})

    def test_external_chart_has_no_access_to_mt5(self):
        conn = http.client.HTTPConnection(HOST, self.port, timeout=3)
        try:
            for path in ("/", "/tradingview.html"):
                conn.request("GET", path)
                response = conn.getresponse()
                body = response.read().decode()
                policy = response.getheader("Content-Security-Policy")
                self.assertEqual(response.status, 200)
                if path == "/":
                    self.assertIn("default-src 'self'", policy)
                    self.assertNotIn("tradingview-widget.com", policy)
                    self.assertNotIn("<iframe", body)
                else:
                    self.assertIn("default-src 'none'", policy)
                    self.assertIn("frame-src https://www.tradingview-widget.com/embed-widget/advanced-chart/", policy)
                    self.assertIn("frame-ancestors 'self'", policy)
                    self.assertNotIn("/api/", body)
                    self.assertNotIn("<script", body)
                    self.assertIn('referrerpolicy="no-referrer"', body)
        finally:
            conn.close()

    def test_tradingview_symbols_and_intervals(self):
        for symbol, ticker in ((SYMBOL, "XAUUSD"), (NASDAQ, "NAS100FT")):
            for frame, minutes in (("H4","240"), ("H1","60"), ("M15","15"), ("M5","5"), ("M1","1")):
                status, body, _ = self.request(f"/tradingview.html?symbol={symbol}&tf={frame}")
                self.assertEqual(status, 200)
                config = json.loads(unquote(re.search(r'locale=es#([^"]+)', body.decode())[1]))
                self.assertEqual(config["interval"], minutes)
                self.assertEqual(config["symbol"], "VANTAGE:" + ticker)
                self.assertIn("RSI@tv-basicstudies", config["studies"])
        for invalid in ("tf=D1", "symbol=OTHER", "symbol=XAUUSD&symbol=XAUUSD", "tf=M1&tf=M5", "url=example.org"):
            self.assertEqual(self.request("/tradingview.html?" + invalid)[0], 400)

    def test_no_prices_without_feed(self):
        for tf in (*FRAMES, "all"):
            status, body, policy = self.request("/api/market?tf=" + tf)
            self.assertEqual(status, 503)
            self.assertEqual(set(json.loads(body)), {"error"})
            self.assertEqual(policy, "no-store")

    def test_no_nasdaq_without_feed(self):
        for tf in (*FRAMES, "all"):
            status, body, policy = self.request(f"/api/market?symbol={NASDAQ}&tf={tf}")
            self.assertEqual(status, 503)
            self.assertEqual(set(json.loads(body)), {"error"})
            self.assertEqual(policy, "no-store")
        self.assertEqual(self.request(f"/api/market?symbol={NASDAQ}&symbol={SYMBOL}")[0], 400)

    def test_independent_status(self):
        feed = MarketFeed()
        original = feed.snapshot()
        feed.publish(NASDAQ, {"error": "Sin datos del Nasdaq"})
        self.assertEqual(feed.snapshot(SYMBOL), original)
        self.assertNotEqual(feed.snapshot(NASDAQ), original)
        self.assertEqual(json.loads(self.request("/api/health")[1])["symbol"], "XAUUSD")
        self.assertEqual(json.loads(self.request("/api/health?symbol=" + NASDAQ)[1])["symbol"], NASDAQ)

    def test_empty_tick_range(self):
        self.assertIsNone(summarize({}, [], 0, 60))
        self.assertEqual(minutes(None, [], 0, 0, 0), {})
        with self.assertRaises(TickError):
            minutes(None, None, 0, 0, 0)

    def test_aggregation_units_and_boundaries(self):
        # Contadores algebraicos de prueba, sin cotizaciones ni conexión.
        counts = {0: (2, 1, 0, 0, 0, 0, 3), 60: (0, 0, 3, 5, 0, 2, 2),
                  120: (0, 0, 0, 0, 1, 0, 1)}
        keys = sorted(counts)
        first = summarize(counts, keys, 0, 60)
        self.assertEqual(first["ticks"], 3)
        self.assertNotIn("delta", first)
        self.assertEqual(summarize(counts, keys, 60, 120)["delta"], -2)
        self.assertNotIn("delta", summarize(counts, keys, 60, 180))

    def test_bad_frame(self):
        for query in ("tf=M30", "tf=", "tf=M5&tf=H1", "symbol=EURUSD"):
            self.assertEqual(self.request("/api/market?" + query)[0], 400)

    def test_private_files(self):
        for path in ("/server.py", "/market.py", "/flow.py", "/journal.py", "/.venv/pyvenv.cfg", "/Iniciar_PipsForever.bat", "/Iniciar_Neo_Trading_Lab.bat"):
            self.assertEqual(self.request(path)[0], 404)

    def test_only_local_read_requests(self):
        for method in ("POST", "PUT", "DELETE", "PATCH"):
            self.assertEqual(self.request("/api/market", method)[0], 501)
        for headers in ({"Origin": "https://example.org"}, {"Host": "example.org"},
                        {"Sec-Fetch-Site": "cross-site"}):
            self.assertEqual(self.request("/api/market", headers=headers)[0], 403)

    def test_journal_is_private_read_only_and_has_no_offline_substitute(self):
        for path in ("/api/journal", "/api/journal/chart?id="+"f"*32):
            status, body, policy = self.request(path)
            self.assertEqual(status, 503)
            self.assertEqual(set(json.loads(body)), {"error"})
            self.assertEqual(policy, "no-store")
            self.assertEqual(self.request(path, "POST")[0], 501)
            self.assertEqual(self.request(path, headers={"Sec-Fetch-Site":"same-site"})[0], 403)
        for suffix in ("?account=2", "?refresh=1&refresh=1", "/chart", "/chart?id=../x"):
            self.assertEqual(self.request("/api/journal"+suffix)[0], 400)

    def test_mt5_api_allowlist(self):
        tree = ast.parse("\n".join((ROOT / name).read_text(encoding="utf-8") for name in ("market.py", "flow.py", "server.py", "journal.py")))
        used = {n.attr for n in ast.walk(tree) if isinstance(n, ast.Attribute)
                and isinstance(n.value, ast.Name) and n.value.id == "mt5"}
        allowed = {"initialize", "shutdown", "terminal_info", "account_info",
                   "symbol_info", "symbol_info_tick", "copy_rates_from_pos", "last_error",
                   "copy_ticks_range", "copy_rates_range", "history_deals_get", "history_orders_get", "history_deals_total",
                   "COPY_TICKS_ALL", "TICK_FLAG_LAST", "TICK_FLAG_VOLUME",
                   "TICK_FLAG_BUY", "TICK_FLAG_SELL"}
        self.assertEqual(used, allowed)


if __name__ == "__main__":
    unittest.main()

