"""Adaptadores de histórico real para Strategy Lab."""
from datetime import datetime, timezone

def mt5_history(mt5, symbol: str, timeframe: str, start: datetime, end: datetime):
    """Lee OHLC real desde una sesión MT5 ya inicializada. No abre ni cambia cuentas."""
    if start.tzinfo is None or end.tzinfo is None:raise ValueError("start/end deben incluir zona horaria.")
    tf=getattr(mt5,"TIMEFRAME_"+timeframe,None)
    if tf is None:raise ValueError("Temporalidad no compatible con MT5.")
    rates=mt5.copy_rates_range(symbol,tf,start.astimezone(timezone.utc),end.astimezone(timezone.utc))
    if rates is None:raise RuntimeError("MT5 no devolvió histórico.")
    return [{"t":int(x["time"]),"o":float(x["open"]),"h":float(x["high"]),"l":float(x["low"]),"c":float(x["close"]),"v":int(x["tick_volume"])} for x in rates]
