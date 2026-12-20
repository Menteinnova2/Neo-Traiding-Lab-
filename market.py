"""Lectura del terminal de escritorio. Las llamadas a MT5 se serializan en un hilo."""
import math
import os
from pathlib import Path
import subprocess
import threading
import time

from flow import NASDAQ, NasdaqFlow, TickError
from journal import JournalReader

FRAMES = {"H4": 14400, "H1": 3600, "M15": 900, "M5": 300, "M1": 60}
SERVER = "VantageMarkets-Live 6"
SYMBOL = "XAUUSD"
SYMBOLS = (SYMBOL, NASDAQ)
INTERVAL = 2
MAX_AGE = 8


class FeedError(Exception):
    """Diagnóstico que se puede mostrar sin exponer datos de la cuenta."""


def running_terminal():
    # initialize() puede abrir otro terminal si no encuentra el proceso.
    # No llamarlo hasta localizar el proceso del usuario en la misma sesión.
    command = (
        "$idSession = (Get-Process -Id $PID).SessionId; "
        "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; "
        "Get-Process -Name terminal64 -ErrorAction SilentlyContinue | "
        "Where-Object { $_.SessionId -eq $idSession } | "
        "Select-Object -ExpandProperty Path -ErrorAction SilentlyContinue"
    )
    powershell = Path(os.environ["SystemRoot"]) / "System32/WindowsPowerShell/v1.0/powershell.exe"
    try:
        result = subprocess.run(
            [str(powershell), "-NoLogo", "-NoProfile", "-NonInteractive", "-Command", command],
            capture_output=True, timeout=8, creationflags=subprocess.CREATE_NO_WINDOW,
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise FeedError("No se pudo comprobar el proceso de MetaTrader 5.") from exc
    paths = [Path(p) for p in result.stdout.decode("utf-8-sig").splitlines() if p.strip()]
    # El lector portátil nunca es candidato del panel local, aunque esté solo.
    reader = Path(os.environ.get("LOCALAPPDATA", "")) / "PipsForever" / "MT5Reader" / "terminal64.exe"
    paths = [p for p in paths if p != reader]
    if not paths:
        raise FeedError("No veo MT5 en esta sesión de Windows. Abre Vantage y Neo Trading Lab con el mismo usuario.")
    if len(paths) != 1 or paths[0].name.lower() != "terminal64.exe" or not paths[0].is_file():
        raise FeedError("No se puede identificar un único terminal. Mantén abierto solo el MT5 de Vantage.")
    return str(paths[0])


def validate_session(mt5):
    terminal = mt5.terminal_info()
    if not terminal or not terminal.connected:
        raise FeedError("El terminal MT5 no tiene conexión con el bróker.")
    account = mt5.account_info()
    if not account or account.server != SERVER or not account.login:
        raise FeedError(f"Se necesita una sesión activa de {SERVER}. Comprueba tu MT5.")
    # El identificador se usa solo para comprobar si se ha cambiado de sesión.
    return account.login


def read_bars(mt5, frame, tick_time, symbol=SYMBOL):
    rates = mt5.copy_rates_from_pos(symbol, getattr(mt5, "TIMEFRAME_" + frame), 0, 500)
    if rates is None or len(rates) < 50:
        raise FeedError(f"Sin historial suficiente en {frame}. Esperando al menos 50 velas.")
    bars = []
    previous = 0
    for row in rates:
        t = int(row["time"])
        o, h, low, c = (float(row[k]) for k in ("open", "high", "low", "close"))
        if (t <= previous or not all(math.isfinite(x) and x > 0 for x in (o, h, low, c))
                or low > min(o, c) or h < max(o, c)):
            raise FeedError(f"MT5 entregó velas no válidas en {frame}.")
        bars.append(dict(t=t, o=o, h=h, l=low, c=c))
        previous = t
    if not -5 <= tick_time - previous < FRAMES[frame] + 5:
        raise FeedError(f"El historial {frame} aún no coincide con la última cotización.")
    return bars


class MarketFeed:
    def __init__(self):
        self.lock = threading.Lock()
        self.stop = threading.Event()
        self.published = {}
        self.journal = JournalReader()
        self.clocks = {}
        self.flow = NasdaqFlow()
        self.thread = threading.Thread(target=self.run, name="MT5-reader", daemon=True)
        self.publish_error("Buscando el terminal de Vantage…")

    def publish_error(self, message):
        self.journal.reset()
        self.clocks.clear()
        self.flow = NasdaqFlow()
        with self.lock:
            self.published = {key: (time.monotonic(), {"error": message}) for key in SYMBOLS}

    def publish(self, symbol, payload):
        if "error" in payload:
            self.clocks.pop(symbol, None)
            if symbol == NASDAQ or "NAS" in symbol.upper() or "USTEC" in symbol.upper() or "US100" in symbol.upper():
                self.flow = NasdaqFlow()
        with self.lock:
            self.published[symbol] = (time.monotonic(), payload)

    def snapshot(self, symbol=SYMBOL):
        with self.lock:
            updated, payload = self.published[symbol]
            if "error" not in payload and time.monotonic() - updated > MAX_AGE:
                return {"error": "MT5 ha dejado de responder. Esperando una nueva lectura."}
            return payload

    def read(self, mt5, symbol):
        spec = mt5.symbol_info(symbol)
        if not spec or not spec.select:
            raise FeedError(f"Muestra {symbol} en Observación del mercado de MT5.")
        tick = mt5.symbol_info_tick(symbol)
        if (not tick or tick.time <= 0 or not math.isfinite(tick.ask) or
                not math.isfinite(tick.bid) or not 0 < tick.bid <= tick.ask):
            raise FeedError(f"Vantage no entrega un bid y un ask válidos para {symbol}.")
        frames, errors = {}, {}
        for frame in FRAMES:
            try:
                frames[frame] = read_bars(mt5, frame, tick.time, symbol)
            except FeedError as exc:
                errors[frame] = str(exc)
        extra = {}
        if symbol == NASDAQ or "NAS" in symbol.upper() or "USTEC" in symbol.upper() or "US100" in symbol.upper():
            try:
                extra["flow"] = self.flow.update(mt5, int(tick.time_msc), int(spec.digits), frames, FRAMES)
            except TickError as exc:
                extra["flow"] = {"error": str(exc)}
            except Exception as exc:
                extra["flow"] = {"error": f"No se pudieron leer los ticks ({type(exc).__name__})."}
        now = time.monotonic()
        last, changed, moving = self.clocks.get(symbol, (None, now, False))
        if last is None or tick.time_msc < last:
            changed, moving = now, False
        elif tick.time_msc > last:
            changed, moving = now, True
        self.clocks[symbol] = tick.time_msc, changed, moving
        unchanged = int(now - changed)
        account = mt5.account_info()
        return dict(symbol=symbol, server=str(account.server) if account else "", digits=int(spec.digits),
                    bid=float(tick.bid), ask=float(tick.ask), tick_time=int(tick.time),
                    tick_msc=int(tick.time_msc), unchanged=unchanged,
                    active=moving and unchanged < 60, frames=frames, errors=errors, **extra)

    def poll(self, mt5, session):
        for symbol in SYMBOLS:
            started = time.monotonic()
            try:
                payload = self.read(mt5, symbol)
            except FeedError as exc:
                payload = {"error": str(exc)}
            except Exception as exc:
                payload = {"error": f"Error de lectura de {symbol} ({type(exc).__name__})."}
            if validate_session(mt5) != session:
                raise FeedError("Cambió la cuenta de MT5. Verificando de nuevo la sesión.")
            if time.monotonic() - started > MAX_AGE:
                payload = {"error": "Lectura lenta de MT5. Actualizando cotizaciones…"}
            self.publish(symbol, payload)
        self.journal.poll(mt5, session, validate_session)

    def run(self):
        try:
            import MetaTrader5 as mt5
        except (ImportError, OSError):
            self.publish_error("Falta el conector de MT5. Ejecuta Iniciar_Neo_Trading_Lab.bat.")
            return
        while not self.stop.is_set():
            initialized = False
            try:
                path = running_terminal()
                self.publish_error("Conectando al terminal de Vantage…")
                if not mt5.initialize(path, timeout=5000):
                    code = mt5.last_error()[0]
                    raise FeedError(f"MT5 no responde (IPC {code}). Comprueba la sesión y los permisos de Windows.")
                initialized = True
                session = validate_session(mt5)
                while not self.stop.is_set():
                    started = time.monotonic()
                    self.poll(mt5, session)
                    self.stop.wait(max(0.1, INTERVAL - (time.monotonic() - started)))
            except FeedError as exc:
                self.publish_error(str(exc))
            except Exception as exc:
                self.publish_error(f"No se pudo leer MT5 ({type(exc).__name__}). Reintentando…")
            finally:
                if initialized:
                    mt5.shutdown()
            self.stop.wait(5)

    def close(self):
        self.stop.set()
        self.journal.reset()
        if self.thread.is_alive():
            self.thread.join(timeout=3)

