"""Pruebas sin abrir MetaTrader, sin tráfico de red y sin tocar credenciales."""
import ast
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, patch
from types import SimpleNamespace
import build_web
import connector


class ReaderTests(unittest.TestCase):
    @unittest.skipUnless(os.name == "nt", "Windows")
    def test_roundtrip(self):
        raw = os.urandom(64)
        encrypted = connector.dpapi(raw)
        self.assertNotIn(raw, encrypted)
        self.assertEqual(raw, connector.dpapi(encrypted, True))
        with self.assertRaises(connector.Guard):
            connector.dpapi(encrypted[:-10], True)

    def test_guard_before_login(self):
        mt = Mock()
        mt.terminal_info.return_value = SimpleNamespace(path="wrong", data_path="wrong")
        with patch.object(connector, "check_process"), self.assertRaises(connector.Guard):
            connector.connect(mt, {})
        mt.login.assert_not_called()

    def test_block_autotrade(self):
        mt = Mock()
        for auto, block in ((True, True), (False, False)):
            mt.terminal_info.return_value = SimpleNamespace(path=connector.READER, data_path=connector.READER,
                trade_allowed=auto, tradeapi_disabled=block)
            with self.assertRaises(connector.Guard):
                connector.check_terminal(mt)

    def test_reject_account_with_permissions(self):
        mt = Mock()
        mt.account_info.return_value = SimpleNamespace(login=1, server='x', trade_allowed=True)
        with patch.object(connector, 'check_terminal'), self.assertRaises(connector.Guard):
            connector.check_account(mt, dict(login=1, server='x'))

    def test_reader_api(self):
        tree = ast.parse(Path('connector.py').read_text(encoding="utf-8"))
        calls = {node.attr for node in ast.walk(tree) if isinstance(node, ast.Attribute)
                 and isinstance(node.value, ast.Name) and node.value.id == "mt5"}
        self.assertEqual(calls, {"initialize", "login", "shutdown", "terminal_info", "account_info",
                                "history_deals_total", "history_deals_get", "history_orders_get", "symbol_info_tick"})

    def test_sequential(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            for name in ['a', 'b']:
                (root/(name+'.dpapi')).touch()
            events = []
            mt = Mock()
            mt.shutdown.side_effect = lambda: events.append('shutdown')
            def device(c, **payload):
                events.append(('send' if payload else 'poll')+c['id'])
                return dict(id=c['id'], requested=None)
            with (patch.object(connector, 'PRIVATE', root),
                  patch.object(connector, 'read_config', side_effect=lambda path: dict(id=path.stem)),
                  patch.object(connector, 'device', side_effect=device),
                  patch.object(connector, 'snapshot', side_effect=lambda mt,c: events.append('read'+c['id']))):
                due = {}
                self.assertEqual(connector.cycle(mt, due, 120), 0)
                self.assertEqual(connector.cycle(mt, due, 120), 0)
                self.assertEqual(events, ['polla','reada','shutdown','senda','pollb','readb',
                                          'shutdown','sendb','polla','pollb'])

    def test_build(self):
        with tempfile.TemporaryDirectory() as d:
            target = Path(d)
            with self.assertRaises(ValueError):
                build_web.build(target, "https://"+"a"*20+".supabase.co", "sb_secret_denied")
            build_web.build(target)
            self.assertFalse(any(f.suffix in [".py", ".sql", ".dpapi", ".bat", ".zip"] for f in target.iterdir()))
            self.assertIn("frame-ancestors 'self'", (target/"_headers").read_text())
            self.assertNotIn("app.js", (target/"index.html").read_text())
            self.assertEqual(len(list(target.glob("tv-*.html"))),10)
