"""Adaptador aislado para Freqtrade.

Freqtrade es GPLv3. Neo Trading Lab no copia ni incorpora su código fuente aquí.
La integración futura se hará mediante un proceso/CLI separado y un contrato de datos propio.
"""
import shutil

class FreqtradeAdapter:
    @staticmethod
    def available() -> bool:
        return shutil.which("freqtrade") is not None

    def run(self, request, dataset_path):
        if not self.available():
            raise RuntimeError("Freqtrade no está instalado en este entorno.")
        raise NotImplementedError("Adaptador CLI pendiente de validación.")
