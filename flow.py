"""Nasdaq de Vantage. Dos medidas independientes calculadas con ticks nativos."""
from bisect import bisect_left

import numpy as np

NASDAQ = "NAS100ft.r"
WINDOW = 48 * 3600
CHUNK = 2 * 3600


class TickError(Exception):
    pass


def minutes(mt5, rows, start, end_ms, digits):
    """Agrupa ticks en minutos de MT5. El minuto previo sirve de referencia."""
    if rows is None:
        raise TickError("MT5 no pudo leer el historial de ticks.")
    if not len(rows):
        return {}
    stamp = rows["time_msc"]
    if (stamp[1:] < stamp[:-1]).any():
        raise TickError("MT5 entregó ticks fuera de orden.")
    # Los extremos de copy_ticks_range son inclusivos. Filtrar en milisegundos.
    rows = rows[:np.searchsorted(stamp, end_ms, side="right")]
    if not len(rows):
        return {}
    flags = rows["flags"]
    buy = (flags & mt5.TICK_FLAG_BUY) != 0
    sell = (flags & mt5.TICK_FLAG_SELL) != 0
    trade = buy | sell | ((flags & (mt5.TICK_FLAG_LAST | mt5.TICK_FLAG_VOLUME)) != 0)
    # Los campos last y volume pueden arrastrarse en un cambio de cotización.
    # Solo se asigna volumen a ejecuciones con lado inequívoco y cantidad válida.
    volume = rows["volume"].astype(float)
    if "volume_real" in rows.dtype.names:
        volume = np.where(rows["volume_real"] > 0, rows["volume_real"], volume)
    valid = (buy ^ sell) & (rows["last"] > 0) & np.isfinite(rows["last"]) & (volume > 0) & np.isfinite(volume)
    buys = np.where(buy & valid, volume, 0.0)
    sells = np.where(sell & valid, volume, 0.0)
    unknown = trade & ~valid

    # Cambios del punto medio en unidades enteras de medio tick de cotización.
    # Las subidas y bajadas se cuentan aparte, nunca se convierten en contratos.
    bid, ask = rows["bid"], rows["ask"]
    good = np.isfinite(bid) & np.isfinite(ask) & (ask >= bid) & (bid > 0)
    mid = np.rint(np.where(good, bid + ask, 0.0) * 10**digits)
    move = np.zeros(len(rows), dtype=float)
    dt = np.diff(rows["time_msc"])
    move[1:] = np.where(good[1:] & good[:-1] & (dt <= 60000), np.diff(mid), 0.0)
    times = (rows["time_msc"] // 60000) * 60
    starts = np.r_[0, np.flatnonzero(times[1:] != times[:-1]) + 1]
    values = [np.add.reduceat(a, starts) for a in
              (move > 0, move < 0, buys, sells, unknown, valid)]
    counts = np.diff(np.r_[starts, len(rows)])
    return {int(t): (int(u), int(d), float(b), float(s), int(bad), int(ok), int(n))
            for t, u, d, b, s, bad, ok, n in zip(times[starts], *values, counts)
            if t >= start}


def summarize(data, keys, start, stop):
    """Ninguna vela sin ejecuciones clasificables recibe un delta ficticio de cero."""
    left, right = bisect_left(keys, start), bisect_left(keys, stop)
    if left == right:
        return None
    up, down, buy, sell, bad, trades, count = (
        sum(col) for col in zip(*(data[t] for t in keys[left:right])))
    result = dict(up=up, down=down, ticks=count, trades=trades, unknown=bad)
    if trades and not bad:
        result.update(buy=buy, sell=sell, delta=round(buy - sell, 8))
    return result


class NasdaqFlow:
    """Ventana en memoria. Cada relectura sustituye minutos en vez de sumarlos."""
    def __init__(self):
        self.data = {}
        self.start = None
        self.last = None

    def _range(self, mt5, start, end_ms, digits, latest=False):
        rows = mt5.copy_ticks_range(NASDAQ, int(start - 60), int(end_ms // 1000 + 1),
                                    mt5.COPY_TICKS_ALL)
        if latest and (rows is None or not len(rows) or int(rows[-1]["time_msc"]) < end_ms):
            raise TickError("Esperando que el historial de ticks alcance la cotización actual.")
        return minutes(mt5, rows, start, end_ms, digits)

    def update(self, mt5, tick_ms, digits, frames, periods):
        minute = tick_ms // 60000 * 60
        floor = minute - WINDOW
        if self.last is None or tick_ms < self.last or tick_ms - self.last > 300000:
            self.data.clear()
            self.start = minute - CHUNK
            self.last = None
        # Volver a consultar el límite aunque coincidan varias operaciones en el mismo ms.
        start = self.start if self.last is None else min(minute - 60, self.last // 60000 * 60)
        current = self._range(mt5, start, tick_ms, digits, latest=True)
        if minute not in current:
            raise TickError("Aún no hay ticks sincronizados para el minuto en curso.")
        self.data = {t: v for t, v in self.data.items() if floor <= t < start}
        self.data.update(current)
        self.start = max(floor, self.start)
        # Una consulta histórica adicional por ciclo limita el trabajo de arranque.
        if self.last is not None and self.start > floor:
            earlier = max(floor, self.start - CHUNK)
            try:
                past = self._range(mt5, earlier, self.start * 1000 - 1, digits)
            except TickError:
                pass
            else:
                self.data.update(past)
                self.start = earlier
        self.last = tick_ms
        keys = sorted(self.data)
        total = summarize(self.data, keys, self.start, minute + 60)
        for period, bars in frames.items():
            for bar in reversed(bars):
                t = bar["t"]
                if t < self.start:
                    break
                values = summarize(self.data, keys, t, t + periods[period])
                if values:
                    bar["flow"] = values
        return dict(start=keys[0], end=tick_ms // 1000, ticks=total["ticks"],
                    trades=total["trades"], unknown=total["unknown"],
                    volume=bool(total["trades"] and not total["unknown"]))

