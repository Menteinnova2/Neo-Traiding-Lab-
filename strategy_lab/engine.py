"""Motor determinista de Neo Strategy Lab. Investigación solamente; nunca envía órdenes."""
from abc import ABC, abstractmethod
import math
from .models import BacktestRequest, BacktestResult

class BacktestEngine(ABC):
    @abstractmethod
    def run(self, request: BacktestRequest, candles: list[dict]) -> BacktestResult: ...

def _ema(values, period):
    out=[None]*len(values); alpha=2/(period+1); value=None
    for i,x in enumerate(values):
        value=x if value is None else alpha*x+(1-alpha)*value
        if i>=period-1: out[i]=value
    return out

def _rsi(values, period=14):
    out=[None]*len(values)
    if len(values)<=period:return out
    gains=[];losses=[]
    for i in range(1,period+1):
        d=values[i]-values[i-1];gains.append(max(d,0));losses.append(max(-d,0))
    avg_g=sum(gains)/period;avg_l=sum(losses)/period
    out[period]=100 if avg_l==0 else 100-(100/(1+avg_g/avg_l))
    for i in range(period+1,len(values)):
        d=values[i]-values[i-1];avg_g=(avg_g*(period-1)+max(d,0))/period;avg_l=(avg_l*(period-1)+max(-d,0))/period
        out[i]=100 if avg_l==0 else 100-(100/(1+avg_g/avg_l))
    return out

def _validate(candles):
    if len(candles)<50:raise ValueError("Se requieren al menos 50 velas históricas reales.")
    last=None
    for c in candles:
        vals=[c.get(k) for k in ("t","o","h","l","c")]
        if any(v is None or not math.isfinite(float(v)) for v in vals):raise ValueError("Histórico con valores inválidos.")
        if last is not None and c["t"]<=last:raise ValueError("El histórico debe estar ordenado y sin tiempos duplicados.")
        if c["l"]>min(c["o"],c["c"]) or c["h"]<max(c["o"],c["c"]):raise ValueError("OHLC inconsistente.")
        last=c["t"]

class NeoCfdEngine(BacktestEngine):
    """EMA 9/21 + RSI v0.1. Señal en cierre; entrada exclusivamente en apertura siguiente."""
    def run(self, request, candles):
        _validate(candles)
        closes=[float(c["c"]) for c in candles];e9=_ema(closes,9);e21=_ema(closes,21);rsi=_rsi(closes,14)
        cash=float(request.initial_capital);peak=cash;max_dd=0.0;trades=[];curve=[{"t":candles[0]["t"],"equity":cash}]
        position=None;spread=max(0.0,float(request.spread))
        for i in range(22,len(candles)-1):
            bar,nxt=candles[i],candles[i+1]
            # Exit is evaluated using current candle only; ambiguous SL+TP candle resolves pessimistically to SL.
            if position:
                side=position["side"];sl=position["sl"];tp=position["tp"];exit_price=None;reason=None
                hit_sl=bar["l"]<=sl if side=="long" else bar["h"]>=sl;hit_tp=bar["h"]>=tp if side=="long" else bar["l"]<=tp
                if hit_sl:exit_price=sl;reason="SL"
                elif hit_tp:exit_price=tp;reason="TP"
                elif (side=="long" and e9[i]<e21[i]) or (side=="short" and e9[i]>e21[i]):exit_price=float(nxt["o"]);reason="EMA_EXIT"
                if exit_price is not None:
                    pnl=(exit_price-position["entry"])*(1 if side=="long" else -1)*position["units"]-spread*position["units"]
                    cash+=pnl;trades.append({**position,"exit_t":nxt["t"],"exit":exit_price,"pnl":pnl,"reason":reason});position=None
                    peak=max(peak,cash);max_dd=max(max_dd,(peak-cash)/peak if peak else 0);curve.append({"t":nxt["t"],"equity":cash})
            if position is None and rsi[i] is not None:
                cross_up=e9[i]>e21[i] and e9[i-1]<=e21[i-1];cross_dn=e9[i]<e21[i] and e9[i-1]>=e21[i-1]
                side="long" if cross_up and rsi[i]<request.rsi_long_max else "short" if cross_dn and rsi[i]>request.rsi_short_min else None
                if side:
                    entry=float(nxt["o"])+(spread/2 if side=="long" else -spread/2);risk_cash=cash*request.risk_pct/100
                    dist=entry*request.stop_loss_pct/100
                    if dist>0 and risk_cash>0:
                        units=risk_cash/dist;sl=entry-dist if side=="long" else entry+dist;tp=entry+entry*request.take_profit_pct/100 if side=="long" else entry-entry*request.take_profit_pct/100
                        position={"side":side,"signal_t":bar["t"],"entry_t":nxt["t"],"entry":entry,"sl":sl,"tp":tp,"units":units,"rsi":rsi[i]}
        wins=[t for t in trades if t["pnl"]>0];loss=sum(t["pnl"] for t in trades if t["pnl"]<0);gain=sum(t["pnl"] for t in trades if t["pnl"]>0)
        metrics={"net_pnl":cash-request.initial_capital,"ending_equity":cash,"trades":len(trades),"win_rate":(len(wins)/len(trades)*100 if trades else 0),"max_drawdown_pct":max_dd*100,"profit_factor":(gain/abs(loss) if loss else (float("inf") if gain else 0))}
        validation={"lookahead":"signal_close_entry_next_open","intrabar_conflict":"stop_first_pessimistic","spread_included":spread>0,"historical_bars":len(candles),"open_position_excluded":position is not None}
        return BacktestResult("neo-cfd",trades,curve,metrics,validation)
