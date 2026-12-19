"""Interfaces del laboratorio. No ejecuta órdenes ni inventa histórico."""
from abc import ABC, abstractmethod
from .models import BacktestRequest, BacktestResult

class BacktestEngine(ABC):
    @abstractmethod
    def run(self, request: BacktestRequest, candles: list[dict]) -> BacktestResult: ...

class NeoCfdEngine(BacktestEngine):
    def run(self, request, candles):
        if not candles:
            raise ValueError("Se requiere histórico real para ejecutar el backtest.")
        raise NotImplementedError("Motor CFD pendiente de implementación y validación.")
