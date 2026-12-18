"""Diario de operaciones cerradas. Esta capa solo consulta el historial de MT5."""
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from hashlib import sha256
import math
from queue import Empty, Full, Queue
import threading
import time
from performance import period_returns

# Constantes públicas ENUM_DEAL_TYPE y ENUM_DEAL_ENTRY de MT5.
BUY, SELL = 0, 1
IN, OUT, REVERSE, OUT_BY = 0, 1, 2, 3
ZERO = Decimal(0)
CACHE_SECONDS = 30


def decimal(value):
    value = Decimal(str(value))
    if not value.is_finite() or not math.isfinite(float(value)):
        raise ValueError
    return value


def closed_trades(deals, orders, session, digits=2):
    """Reconstruye cada ciclo completo. Las salidas parciales no son trades nuevos."""
    groups = defaultdict(list)
    for d in deals:
        if d.type in (BUY, SELL) and d.position_id:
            groups[d.position_id].append(d)
    by_order = {o.ticket: o for o in orders or ()}
    rows, skipped = [], 0
    for position, items in groups.items():
        try:
            result = one_position(sorted(items, key=lambda x: (x.time_msc, x.ticket)),
                                  by_order, session, position, digits)
            rows.extend(result)
        except (ValueError, ArithmeticError, TypeError, AttributeError):
            skipped += 1
    rows.sort(key=lambda t: (t["closed"], t["id"]), reverse=True)
    return rows, skipped


def one_position(items, orders, session, position, digits):
    rows = []
    remaining = ZERO
    seen = set()
    for d in items:
        if d.ticket in seen:
            continue
        seen.add(d.ticket)
        size, price = decimal(d.volume), decimal(d.price)
        if size <= 0 or price <= 0 or not d.symbol or d.time_msc <= 0:
            raise ValueError
        profit, swap = decimal(d.profit), decimal(d.swap)
        charges = decimal(d.commission) + decimal(getattr(d, "fee", 0))
        side = 1 if d.type == BUY else -1
        if d.entry in (OUT, OUT_BY, REVERSE):
            if (not remaining or direction == side or d.symbol != first.symbol
                    or (d.entry == REVERSE) != (size > remaining)):
                raise ValueError
            amount = min(size, remaining)
            cut = charges * amount / size
            fees += cut
            gross += profit
            swaps += swap
            exits += price * amount
            remaining -= amount
            fills += 1
            if remaining:
                continue
            entry, exit_price = entries / volume, exits / volume
            order = orders.get(first.order) if single_order else None
            sl, tp = (decimal(getattr(order, field, 0) or 0) for field in ("sl", "tp"))
            if sl <= 0 or direction * (entry - sl) <= 0:
                sl = None
            if tp <= 0 or direction * (tp - entry) <= 0:
                tp = None
            trade_key = f"pf-j1/{session}/{position}/{first.ticket}".encode()
            rows.append(dict(
                id=sha256(trade_key).hexdigest()[:32], symbol=first.symbol,
                side="LONG" if direction == 1 else "SHORT",
                opened=int(first.time_msc), closed=int(d.time_msc), fills=fills,
                volume=float(volume), entry=float(entry), exit=float(exit_price),
                sl=float(sl) if sl else None, tp=float(tp) if tp else None,
                gross=float(gross), swap=float(swaps), charges=float(fees),
                net=float(round(gross + swaps + fees, digits))))
            if d.entry != REVERSE:
                continue
            # Una reversión cierra el ciclo y abre el excedente en el otro sentido.
            size -= amount
            charges -= cut
            profit = swap = ZERO
        elif d.entry != IN:
            raise ValueError
        if not remaining:
            first, direction = d, side
            volume = entries = exits = gross = swaps = fees = ZERO
            fills, single_order = 0, True
        if side != direction or first.symbol != d.symbol:
            raise ValueError
        single_order &= d.order == first.order
        entries += size * price
        remaining += size
        volume += size
        gross += profit
        fees += charges
        swaps += swap
        fills += 1
    return rows


def read_history(mt5, session):
    account = mt5.account_info()
    if not account or account.login != session:
        return {"error": "La sesión de MT5 ha cambiado."}
    # El límite holgado incluye el reloj del bróker cuando va por delante del PC.
    end = datetime.now(timezone.utc) + timedelta(days=2)
    start = datetime(2000, 1, 1, tzinfo=timezone.utc)
    total = mt5.history_deals_total(start, end)
    orders = mt5.history_orders_get(start, end)
    deals = mt5.history_deals_get(start, end)
    source = "all"
    # Algunos terminales tardan en cargar el intervalo completo. Reintentar una
    # ventana acotada y recuperar las posiciones que se abrieron antes de ella.
    if not any(d.type in (BUY, SELL) for d in deals or ()):
        for days in (367, 32):
            recent = mt5.history_deals_get(end - timedelta(days=days), end, group="*")
            if any(d.type in (BUY, SELL) for d in recent or ()):
                deals = recent
                source = "year" if days == 367 else "month"
                break
    indexed = {d.ticket: d for d in deals or ()}
    complete_entries = {d.position_id for d in indexed.values() if d.entry == IN}
    positions = {o.position_id for o in orders or () if o.position_id}
    positions.update(d.position_id for d in indexed.values() if d.position_id)
    missing = positions - complete_entries
    if missing and (source != "all" or not complete_entries or (total or 0) > len(indexed)):
        # Acotar el trabajo del lector para no bloquear el gráfico con muchas consultas IPC.
        started = time.monotonic()
        for pid in sorted(missing, reverse=True)[:80]:
            if time.monotonic()-started > 2:
                break
            part = mt5.history_deals_get(position=pid)
            if part:
                indexed.update((d.ticket,d) for d in part)
                if source == "all" and not complete_entries:
                    source = "position"
    deals = tuple(indexed.values())
    if not deals and (total is None or total < 0 or orders is None):
        return {"error": "MT5 no pudo leer las ejecuciones del historial."}
    count = sum(d.type in (BUY, SELL) for d in deals)
    incomplete = (total or 0) > len(deals) or bool(positions - {d.position_id for d in deals if d.entry == IN})
    digits = min(8, max(0, int(account.currency_digits)))
    trades, skipped = closed_trades(deals, orders, session, digits)
    performance = {"reason": "unverified"}
    clock = None
    try:
        tick = mt5.symbol_info_tick("XAUUSD")
        clock = int(tick.time_msc) if tick and tick.time_msc else None
        after = mt5.account_info()
        if after and after.login == session and after.balance == account.balance:
            complete = (total == len(deals) and not skipped and not incomplete
                        and source == "all" and all(d.position_id for d in deals if d.type in (BUY, SELL)))
            performance = period_returns(deals, trades, after.balance, digits, clock, complete)
    except (AttributeError, TypeError, ValueError, ArithmeticError, OSError):
        # La rentabilidad es opcional, un fallo de la base no oculta los cierres.
        pass
    return dict(trades=trades, currency=account.currency, digits=digits,
                performance=performance, market_time=clock,
                source=source, read=len(deals), deals=count, orders=len(orders or ()),
                incomplete=incomplete, expected=total,
                skipped=skipped, orders_available=orders is not None, updated=int(time.time()*1000))


def read_chart(mt5, trade):
    start, end = trade["opened"] // 1000, trade["closed"] // 1000
    options = (("M1", 60), ("M5", 300), ("M15", 900), ("H1", 3600),
               ("H4", 14400), ("D1", 86400))
    for label, interval in options:
        if end - start <= 100 * interval:
            break
    else:
        return {"error": "Operación demasiado larga para la vista de velas."}
    data = mt5.copy_rates_range(trade["symbol"], getattr(mt5, "TIMEFRAME_" + label),
                                start - 20 * interval, end + 10 * interval)
    if data is None or not len(data):
        return {"error": "MT5 no tiene velas disponibles para ese período."}
    bars = []
    for row in data:
        t = int(row["time"])
        o, h, low, c = (float(row[k]) for k in ("open", "high", "low", "close"))
        if (not all(math.isfinite(x) for x in (o, h, low, c)) or
                low > min(o, c) or h < max(o, c) or (bars and bars[-1][0] >= t)):
            return {"error": "MT5 devolvió velas inconsistentes."}
        bars.append([t, o, h, low, c])
    if not all(any(b[0] <= t < b[0] + interval for b in bars) for t in (start, end)):
        return {"error": "El historial de velas disponible no cubre toda la operación."}
    return dict(tf=label, interval=interval, bars=bars)


class JournalReader:
    """El hilo de MT5 atiende las peticiones del servidor entre lecturas de mercado."""
    def __init__(self):
        self.queue = Queue(maxsize=6)
        self.reset()

    def reset(self):
        self.ready = 0
        self.cached = None
        self.updated = 0
        self.lookup = {}
        while True:
            try:
                request = self.queue.get_nowait()
            except Empty:
                break
            request["done"].set()

    def request(self, trade_id=None, force=False):
        if not self.ready or time.monotonic() - self.ready > 8:
            return {"error": "No hay conexión con el historial de MT5. Comprueba Vantage."}
        request = dict(trade=trade_id, force=force, done=threading.Event())
        try:
            self.queue.put_nowait(request)
        except Full:
            return {"error": "Hay varias consultas en curso. Vuelve a intentarlo."}
        if not request["done"].wait(12):
            return {"error": "MT5 tarda en responder. Vuelve a intentarlo."}
        return request.get("result", {"error": "Ha cambiado la conexión con MT5."})

    def poll(self, mt5, session, validate):
        self.ready = time.monotonic()
        try:
            req = self.queue.get_nowait()
        except Empty:
            return
        try:
            key = req["trade"]
            if key:
                trade = self.lookup.get(key)
                result = read_chart(mt5, trade) if trade else {"error": "Actualiza el diario para consultar las velas."}
            elif not self.cached or req["force"] or time.monotonic()-self.updated >= CACHE_SECONDS:
                result = read_history(mt5, session)
            else:
                result = self.cached
        except Exception as exc:
            result = {"error": f"No se pudo leer el historial ({type(exc).__name__})."}
        try:
            if validate(mt5) != session:
                self.reset()
                return
            if not key and result is not self.cached:
                self.cached = result if "trades" in result else None
                self.updated = time.monotonic()
                self.lookup = {t["id"]: t for t in result.get("trades", [])}
            req["result"] = result
        finally:
            req["done"].set()
