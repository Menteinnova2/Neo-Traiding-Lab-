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

@dataclass
class BacktestResult:
    engine: str
    trades: list
    equity: list
    metrics: dict
    validation: dict
