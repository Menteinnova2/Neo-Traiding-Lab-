from dataclasses import dataclass
from typing import Literal

@dataclass(frozen=True)
class BacktestRequest:
    symbol: str
    timeframe: str
    initial_capital: float
    risk_pct: float
    strategy: str
    engine: Literal["neo-cfd", "freqtrade"] = "neo-cfd"
    spread: float = 0.0
    stop_loss_pct: float = 0.5
    take_profit_pct: float = 1.0
    rsi_long_max: float = 70.0
    rsi_short_min: float = 30.0

@dataclass
class BacktestResult:
    engine: str
    trades: list
    equity: list
    metrics: dict
    validation: dict
