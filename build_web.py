"""Compila una lista cerrada de recursos de Pages. No copia archivos privados."""
import json
import os
from pathlib import Path
import re
import shutil
import tempfile

from tradingview_page import tradingview_page, TV_PERIODS, TV_SYMBOLS

ROOT = Path(__file__).resolve().parent
SHARED = ("app.js", "pro.js", "journal.js", "journal-model.mjs", "pro-model.mjs", "pro-charts.mjs",
          "style.css", "journal.css", "pro.css", "manifest.webmanifest", "icon.svg")
WEB = ("access.css", "access.mjs", "api.mjs", "import.mjs", "lab.mjs")


def build(dest, url="", key=""):
    if (url or key) and (not re.fullmatch(r"https://[a-z0-9]{20}\.supabase\.co", url)
                         or not re.fullmatch(r"sb_publishable_[a-zA-Z0-9_-]{12,}", key)):
        raise ValueError("Se necesita la URL HTTPS de Supabase y SOLO su clave sb_publishable_…")
    if dest.exists() and (dest.is_symlink() or dest.is_junction() or any(dest.iterdir())):
        raise ValueError("El destino debe estar vacío y sin enlaces.")
    dest.mkdir(parents=True, exist_ok=True)
    for name in SHARED:
        shutil.copyfile(ROOT / name, dest / name)
    for name in WEB:
        shutil.copyfile(ROOT / "web" / name, dest / name)
    shutil.copyfile(ROOT / "web/access.html", dest / "index.html")
    cfg = json.dumps(dict(url=url, key=key))
    (dest / "config.mjs").write_text("export default " + cfg + ";\n", encoding="utf-8")
    page = (ROOT / "index.html").read_text(encoding="utf-8")
    start, end = page.index("<script"), page.index("<title>")
    page = page[:start] + '<script type="module" src="lab.mjs"></script>\n' + page[end:]
    page = page.replace("<body>", '<body class="hidden">').replace("Vantage · M5 · Precios de MT5", "Cuentas conectadas · Datos persistentes")
    # La web SaaS no expone el antiguo gráfico MT5: TradingView es la única vista de gráficos.
    page = re.sub(r'<button class="active" data-view="dashboard".*?</button>\\s*', '', page, count=1, flags=re.S)
    page = page.replace('<button data-view="home">', '<button class="active" data-view="home" aria-current="page">', 1)
    page = page.replace('<section id="dashboard" class="full active">', '<section id="dashboard" class="full hidden">', 1)
    page = page.replace('<section id="home" class="full">', '<section id="home" class="full active">', 1)
    page = page.replace('<button data-view="settings"', '<button data-view="settings" class="web-secondary"', 1)
    page = page.replace("V1.4 privada", "Web privada").replace("Cambiar alias", "Perfil y cuentas")
    page = page[:page.index("<p>Se comprueban las cinco")] + """
<p>Los gráficos muestran el último corte disponible de la cuenta seleccionada.
Comprueba la fecha antes de analizar. TradingView es una vista externa independiente de Vantage.</p>
<p>Las credenciales del bróker se introducen únicamente en el lector independiente de Windows.
El chat, las preferencias y los análisis se conservan en este navegador. Las revisiones y capturas se guardan en la nube privada.</p>
""" + page[page.index('<button class="secondary" id="refresh"'):]
    page = page.replace("Actualizar conexión", "Recargar corte")
    (dest / "lab.html").write_text(page, encoding="utf-8")
    for sym in TV_SYMBOLS:
        for tf in TV_PERIODS:
            (dest / f"tv-{sym}-{tf}.html").write_bytes(tradingview_page(sym, tf))
    policy = ("default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
              "img-src 'self' blob: data:; manifest-src 'self'; connect-src 'self' " + url +
              "; frame-src 'self' https://www.tradingview-widget.com; frame-ancestors 'self'; "
              "base-uri 'none'; form-action 'none'; object-src 'none'")
    (dest / "_headers").write_text(f"""/*
  Content-Security-Policy: {policy}
  Cache-Control: private, no-store
  X-Content-Type-Options: nosniff
  X-Frame-Options: SAMEORIGIN
  Referrer-Policy: no-referrer
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()
""", encoding="utf-8")
    (dest / "404.html").write_text('<a href="/">PipsForever</a>', encoding="utf-8")


if __name__ == "__main__":
    url = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
    key = os.getenv("SUPABASE_PUBLISHABLE_KEY", "").strip()
    if not url or not key:
        raise SystemExit("Faltan SUPABASE_URL y SUPABASE_PUBLISHABLE_KEY. Publicación detenida.")
    build(ROOT / "dist", url, key)
    print("Pages listo en dist/")
