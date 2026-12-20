"""Lector de Fase 1 para Windows. No busca terminales ni abre puertos."""
import argparse
import ctypes as ct
from ctypes import wintypes as wt
from datetime import datetime, timedelta, timezone
from decimal import Decimal
import getpass
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import sys
import time
from urllib.request import build_opener, HTTPRedirectHandler, Request

from journal import closed_trades, read_chart
from market import MarketFeed, SYMBOLS, FeedError
from performance import period_returns, value

PRIVATE = Path(__file__).resolve().parent / ".private"
READER = Path(os.environ.get("LOCALAPPDATA", "")) / "PipsForever" / "MT5Reader"
EXE = READER / "terminal64.exe"


class Guard(Exception):
    """Mensajes que no contienen datos privados."""


class Blob(ct.Structure):
    _fields_ = [("size", wt.DWORD), ("data", ct.POINTER(ct.c_ubyte))]


def dpapi(data, decrypt=False):
    # DPAPI de usuario, interfaz deshabilitada. Sin claves junto al archivo.
    if sys.platform != "win32":
        raise Guard("Se necesita Windows con DPAPI.")
    source = Blob(len(data), (ct.c_ubyte * len(data)).from_buffer_copy(data))
    result = Blob()
    api = ct.WinDLL("crypt32", use_last_error=True)
    fn = api.CryptUnprotectData if decrypt else api.CryptProtectData
    fn.argtypes = [ct.POINTER(Blob), ct.c_void_p, ct.c_void_p, ct.c_void_p,
                   ct.c_void_p, wt.DWORD, ct.POINTER(Blob)]
    fn.restype = wt.BOOL
    if not fn(ct.byref(source), None, None, None, None, 1, ct.byref(result)):
        raise Guard("DPAPI no disponible o archivo de otro usuario de Windows.")
    try:
        return ct.string_at(result.data, result.size)
    finally:
        ct.memset(result.data, 0, result.size)
        free = ct.windll.kernel32.LocalFree
        free.argtypes, free.restype = [ct.c_void_p], ct.c_void_p
        free(result.data)


def encrypt(config):
    return dpapi(json.dumps(config, allow_nan=False).encode())


def read_config(path):
    return json.loads(dpapi(path.read_bytes(), True))


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def api(c, endpoint, data=None, token=None):
    if not re.fullmatch(r"https://[a-z0-9]{20}\.supabase\.co", c["url"]) or not re.fullmatch(
            r"sb_publishable_[a-zA-Z0-9_-]{12,}", c["public"]):
        raise Guard("URL o clave publicable de Supabase no válida.")
    headers = {"Content-Type": "application/json", "apikey": c["public"]}
    if token:
        headers["Authorization"] = "Bearer " + token
    body = None if data is None else json.dumps(data, allow_nan=False, separators=(",", ":")).encode()
    request = Request(c["url"] + endpoint, data=body, headers=headers)
    with build_opener(NoRedirect).open(request, timeout=45) as response:
        payload = response.read()
        return json.loads(payload) if payload else None


def identity(server, login):
    return hashlib.sha256(f"{server.strip().casefold()}/{login}".encode()).hexdigest()


def check_path(exe):
    if (not EXE.is_absolute() or Path(exe) != EXE or EXE.resolve(strict=True) != EXE
            or not EXE.is_file() or EXE.stat().st_nlink != 1):
        raise Guard("Se requiere una instalación independiente de MT5Reader sin enlaces.")


def check_process():
    check_path(EXE)
    command = (
        "$ErrorActionPreference='Stop'; [Console]::OutputEncoding=[Text.Encoding]::UTF8; "
        "Get-CimInstance Win32_Process -Filter \"Name='terminal64.exe'\" | "
        "Where-Object { $_.SessionId -eq (Get-Process -Id $PID).SessionId "
        "-and $_.ExecutablePath -eq $env:PF_READER "
        "-and $_.CommandLine -match '(?i)(^|\\s)/portable(\\s|$)' } | "
        "Select-Object -ExpandProperty ProcessId"
    )
    ps = Path(os.environ["SystemRoot"]) / "System32/WindowsPowerShell/v1.0/powershell.exe"
    res = subprocess.run([str(ps), "-NoProfile", "-NonInteractive", "-Command", command],
                         capture_output=True, timeout=12, creationflags=subprocess.CREATE_NO_WINDOW,
                         env={**os.environ, "PF_READER": str(EXE)})
    if res.returncode or not res.stdout.strip().isdigit():
        raise Guard("Abre solo el lector dedicado en modo /portable. No se ha iniciado sesión.")


def check_terminal(mt5):
    info = mt5.terminal_info()
    if not info or Path(info.path) != READER or Path(info.data_path) != READER:
        raise Guard("El terminal no está aislado.")
    if info.trade_allowed or not info.tradeapi_disabled:
        raise Guard("Desactiva el trading automático y la negociación desde Python en el lector.")
    return info


def check_account(mt5, c):
    terminal = check_terminal(mt5)
    account = mt5.account_info()
    if not terminal.connected or not account or account.login != c["login"] or account.server != c["server"]:
        raise Guard("No coincide la sesión del lector.")
    if account.trade_allowed:
        raise Guard("Se rechazó la sesión por permisos de negociación. Usa acceso inversor.")
    if (account.currency != c["currency"] or account.currency_digits != c["digits"]
            or (c["kind"] == "demo" and account.trade_mode != 0)
            or (c["kind"] == "real" and account.trade_mode != 2)):
        raise Guard("Tipo, moneda o decimales distintos a los del perfil.")
    return account


def connect(mt5, c):
    check_process()
    if not mt5.initialize(str(EXE), portable=True, timeout=15000):
        raise Guard("Fallo al conectar al lector independiente.")
    check_terminal(mt5)
    if not mt5.login(c["login"], password=c["investor"], server=c["server"], timeout=20000):
        raise Guard("No se pudo acceder al servidor con la clave de inversor.")
    return check_account(mt5, c)


def movement(d):
    amount = sum((value(getattr(d, k)) for k in ("profit", "swap", "fee", "commission")), Decimal(0))
    if d.type in (0, 1) or not amount:
        return None
    kind = {2: "deposit" if amount > 0 else "withdrawal", 3: "credit", 6: "bonus"}.get(d.type, "adjustment")
    return dict(ticket=str(d.ticket), occurred=int(d.time_msc), kind=kind, amount=float(amount))


def snapshot(mt5, c):
    account = connect(mt5, c)
    start = datetime(2000, 1, 1, tzinfo=timezone.utc)
    end = datetime.now(timezone.utc) + timedelta(days=2)
    total = mt5.history_deals_total(start, end)
    deals = mt5.history_deals_get(start, end)
    orders = mt5.history_orders_get(start, end)
    if (deals is None or total != len(deals) or len({d.ticket for d in deals}) != total
            or any(d.time_msc <= 0 or (d.type in (0, 1) and not d.position_id) for d in deals)):
        raise Guard("Historial incompleto. Se conserva el corte anterior.")
    trades, skipped = closed_trades(deals, orders, c["id"], c["digits"])
    if skipped or (not deals and (orders or account.balance)):
        raise Guard("Historial no conciliado. Se conserva el corte anterior.")
    movements = [row for d in deals if (row := movement(d))]
    quotes, charts = {}, {}
    feed = MarketFeed()  # sin iniciar el hilo de detección del servidor local
    clock = None
    symbols = list(SYMBOLS)
    if trades:
        symbols.append(trades[0]["symbol"])
    for symbol in dict.fromkeys(symbols):
        tick = mt5.symbol_info_tick(symbol)
        if tick and tick.time_msc:
            clock = max(clock or 0, int(tick.time_msc))
        if symbol in SYMBOLS and tick:
            try:
                q = feed.read(mt5, symbol)
                q.update(server=account.server, active=False)
                if q["frames"]:
                    quotes[symbol] = q
            except (ValueError, ArithmeticError, RuntimeError, FeedError):
                continue
    for trade in trades[:12]:
        chart = read_chart(mt5, trade)
        if "bars" in chart:
            charts[trade["id"]] = chart
    after = check_account(mt5, c)
    if after.balance != account.balance or total != mt5.history_deals_total(start, end):
        raise Guard("El historial cambió durante la lectura. Se reintentará.")
    perf = period_returns(deals, trades, after.balance, c["digits"], clock, True)
    return dict(currency=c["currency"], digits=c["digits"], balance=float(value(after.balance)),
                market_time=clock, trades=trades, movements=movements, performance=perf,
                orders_available=orders is not None, quotes=quotes, charts=charts)


def pair(mt5):
    if not sys.stdin.isatty():
        raise Guard("Usa una consola privada interactiva.")
    check_process()
    c = dict(url=input("URL Supabase: ").strip().rstrip("/"), public=input("Clave publishable: ").strip())
    session = api(c, "/auth/v1/token?grant_type=password",
                  dict(email=input("Correo de Neo Trading Lab: ").strip(), password=getpass.getpass("Clave web: ")))
    token = session["access_token"]
    try:
        accounts = api(c, "/rest/v1/pf_accounts?source=eq.mt5&linked=eq.false&select=id,label,kind,currency,digits",
                       token=token)
        if not accounts:
            raise Guard("Primero añade una cuenta MT5 sin vincular desde la web.")
        for i, a in enumerate(accounts, 1):
            print(i, a["label"], a["currency"])
        n = int(input("Número de la lista: "))
        if not 1 <= n <= len(accounts):
            raise Guard("Selección no válida.")
        c.update(accounts[n-1])
        c.update(login=int(input("Login MT5 del lector: ")), server=input("Servidor exacto: ").strip(),
                 investor=getpass.getpass("Solo contraseña de inversor: "), key=secrets.token_hex(32))
        if not c["server"] or not c["investor"] or c["login"] <= 0:
            raise Guard("Faltan datos de inversor.")
        connect(mt5, c)
        mt5.shutdown()
        target = PRIVATE / (c["id"] + ".dpapi")
        staging = target.with_suffix(".pending")
        staging.write_bytes(encrypt(c))
        if read_config(staging) != c:
            raise Guard("Cifrado no verificado.")
        api(c, "/rest/v1/rpc/pf_pair", dict(p_account=c["id"], p_fingerprint=identity(c["server"], c["login"]),
                                           p_digest=hashlib.sha256(c["key"].encode()).hexdigest()), token)
        staging.replace(target)
        print("Cuenta vinculada. Ejecuta el lector para sincronizar.")
    finally:
        try:
            api(c, "/auth/v1/logout?scope=local", {}, token)
        except Exception:
            pass


def device(c, **payload):
    return api(c, "/rest/v1/rpc/pf_device", dict(p_key=c["key"], **payload))


def cycle(mt5, due, interval):
    files = sorted(PRIVATE.glob("*.dpapi"))
    if not files:
        raise Guard("No hay cuentas vinculadas. Ejecuta pair.")
    failures = 0
    for path in files:
        c = job = None
        try:
            c = read_config(path)
            job = device(c)
            if job["id"] != c["id"]:
                raise Guard("La clave del dispositivo no corresponde a esta cuenta.")
            if not job["requested"] and due.get(path, 0) > time.monotonic():
                continue
            try:
                doc = snapshot(mt5, c)
            finally:
                mt5.shutdown()
            device(c, p_request=job["requested"], p_data=doc)
            due[path] = time.monotonic() + interval
            print(path.stem[:8], "Sincronización confirmada.", flush=True)
        except Exception as exc:
            failures += 1
            due[path] = time.monotonic() + min(300, interval)
            print(path.stem[:8], str(exc) if isinstance(exc, Guard) else type(exc).__name__, flush=True)
            if job and job["id"] == c["id"]:
                try:
                    device(c, p_request=job["requested"], p_failed=True)
                except Exception:
                    pass
    return failures


def main():
    import msvcrt
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["pair", "once", "watch"])
    parser.add_argument("--minutes", type=int, default=30, choices=range(5, 1441), metavar="5..1440")
    args = parser.parse_args()
    PRIVATE.mkdir(exist_ok=True)
    with (PRIVATE / "reader.lock").open("a+b") as lock:
        try:
            msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError:
            raise Guard("Ya hay un lector en ejecución. Páralo antes de vincular otra cuenta.")
        import MetaTrader5 as mt5
        try:
            if args.command == "pair":
                pair(mt5)
                return 0
            due = {}
            while True:
                failures = cycle(mt5, due, args.minutes*60)
                if args.command == "once":
                    return int(bool(failures))
                time.sleep(60)
        finally:
            mt5.shutdown()


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        sys.exit(130)
    except Exception as exc:
        print(str(exc) if isinstance(exc, Guard) else "Conector detenido. " + type(exc).__name__)
        sys.exit(1)
