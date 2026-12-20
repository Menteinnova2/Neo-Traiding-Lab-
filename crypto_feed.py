"""Feed cripto de Neo Trading Lab.

Fase 2: este módulo queda aislado del lector MT5. Usará endpoints públicos REST/WebSocket
de Binance Futures sin API key. No importa MetaTrader5 ni ejecuta órdenes.
"""

class CryptoFeed:
    """Contrato mínimo para el servicio cripto paralelo."""

    def __init__(self):
        self.running = False

    def start(self):
        self.running = True

    def close(self):
        self.running = False

    def snapshot(self):
        return {"connected": False, "status": "phase_2", "source": "binance_public"}
