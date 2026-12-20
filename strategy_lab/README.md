# Neo Strategy Lab

Laboratorio de investigación y backtesting de Neo Trading Lab.

## Diseño
- **Neo CFD Engine:** motor propio para XAUUSD/NAS100 y otros CFDs.
- **Freqtrade Adapter:** integración opcional y aislada para investigación cripto.
- Ningún motor puede inventar datos si falta histórico.
- El laboratorio es de investigación: nunca envía órdenes.
- Los resultados deben incluir costes, spread y validaciones antes de considerarse fiables.

## Roadmap
1. Importador histórico OHLCV real.
2. Motor CFD determinista y estrategia EMA 9/21 + RSI inicial.
3. Métricas, equity curve, trades y calendario.
4. Validación lookahead / datos / costes.
5. Adaptador Freqtrade por CLI.
6. Comparador A/B y optimización controlada.
