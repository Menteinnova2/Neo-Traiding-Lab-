"""Generador estático independiente de MT5 y NumPy."""
import json
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parent
HOST = "127.0.0.1"

TV_SYMBOLS = {
    "XAUUSD": "XAUUSD", "NAS100ft.r": "NAS100FT"
}
TV_PERIODS = {"H4": "240", "H1": "60", "M15": "15", "M5": "5", "M1": "1"}
def tradingview_page(symbol, tf):
    ticker = TV_SYMBOLS[symbol]
    options = {
        "symbol": "VANTAGE:" + ticker, "interval": TV_PERIODS[tf],
        "timezone": "Europe/Madrid", "theme": "dark", "style": "1",
        "autosize": True, "backgroundColor": "#070e1b",
        "gridColor": "rgba(70, 107, 141, 0.15)", "allow_symbol_change": False,
        "hide_top_toolbar": False, "hide_side_toolbar": False, "hide_legend": False,
        "hide_volume": True, "save_image": True, "withdateranges": True,
        "studies": ["RSI@tv-basicstudies"], "utm_source": HOST,
        "utm_medium": "widget_new", "utm_campaign": "advanced-chart",
    }
    config = quote(json.dumps(options, separators=(",", ":")), safe="")
    template = (ROOT / "tradingview.html").read_text(encoding="utf-8")
    return template.replace("__SYMBOL__", ticker).replace("__CONFIG__", config).encode()

