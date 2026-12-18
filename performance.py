"""Rentabilidad de cierres en la moneda de la cuenta. Nunca publica saldos ni flujos."""
from bisect import bisect_left
from datetime import datetime, timezone
from decimal import Decimal
from collections import defaultdict
import math

ZERO = Decimal(0)
# ENUM_DEAL_TYPE de MT5. El crédito del bróker no es saldo ingresado por el titular.
BUY, SELL, BALANCE, CREDIT, BONUS = 0, 1, 2, 3, 6


def value(amount):
    n = Decimal(str(amount))
    if not n.is_finite():
        raise ValueError
    return n


def period_at(ms):
    return datetime.fromtimestamp(ms // 1000, timezone.utc).date().isoformat()


def boundaries(key):
    parts = [int(x) for x in key.split("-")]
    start = datetime(*(parts + [1]*(3-len(parts))), tzinfo=timezone.utc)
    first = int(start.timestamp())*1000
    if len(parts) == 3:
        return first, first + 86400000
    if len(parts) == 1 or start.month == 12:
        end = start.replace(year=start.year+1, month=1)
    else:
        end = start.replace(month=start.month+1)
    return first, int(end.timestamp())*1000


def period_returns(deals, trades, balance, digits, asof, complete):
    """Calcula cada período por separado, con capital ponderado por tiempo.
    Por activo se usa el mismo denominador de cuenta. No se reparten depósitos.
    """
    if not complete:
        return {"reason": "partial"}
    if not trades:
        return {"reason": "empty"}
    try:
        return _calculate(deals, trades, balance, digits, asof)
    except (ValueError, TypeError, ArithmeticError, AttributeError, OSError):
        return {"reason": "unverified"}


def _calculate(deals, trades, balance, digits, asof):
    times, totals, flows, uncertain = [], [ZERO], [], []
    last_ticket = set()
    for d in sorted(deals, key=lambda a: (a.time_msc, a.ticket)):
        if d.ticket in last_ticket or d.time_msc <= 0:
            return {"reason": "partial"}
        last_ticket.add(d.ticket)
        amount = sum((value(getattr(d, k, 0)) for k in ("profit", "swap", "fee", "commission")), ZERO)
        if d.type == CREDIT:
            continue
        if d.type not in (BUY, SELL) and amount:
            # Una corrección, comisión independiente u otro ajuste de origen
            # incierto no se interpreta como una aportación ni como un cierre.
            if d.type in (BALANCE, BONUS):
                flows.append((d.time_msc, amount))
            else:
                uncertain.append(d.time_msc)
        times.append(d.time_msc)
        totals.append(totals[-1] + amount)
    if not times or round(totals[-1], digits) != round(value(balance), digits):
        return {"reason": "unverified"}
    if not flows or flows[0][1] <= 0:
        return {"reason": "base"}
    grouped = defaultdict(lambda: defaultdict(Decimal))
    for trade in trades:
        key = period_at(trade["closed"])
        for period in (key, key[:7], key[:4]):
            grouped[period][trade["symbol"]] += value(trade["net"])
    result = {}
    flow_times = [ms for ms, _ in flows]
    for key, amounts in grouped.items():
        first, stop = boundaries(key)
        # No calcular un porcentaje parcial si no hay una hora de corte fiable.
        if (not asof or asof < times[-1]) and stop > times[-1]:
            continue
        if bisect_left(uncertain,first) != bisect_left(uncertain,stop):
            continue
        start = max(first, flows[0][0])
        end = min(stop, (asof+1) if asof else stop)
        if start >= end:
            continue
        opening = totals[bisect_left(times, start)]
        window = flows[bisect_left(flow_times, start):bisect_left(flow_times, end)]
        base = opening + sum((cash * (end-ms)/(end-start) for ms, cash in window), ZERO)
        if base <= 0 or opening < 0:
            continue
        def percent(net):
            ratio = float(net * 100 / base)
            return round(ratio, 8) if math.isfinite(ratio) else None
        result[key] = {"all": percent(sum(amounts.values(), ZERO)),
                       "assets": {s: percent(n) for s, n in amounts.items()}}
    return {"periods": result, "reason": "" if result else "base"}
