import unittest
from strategy_lab.engine import NeoCfdEngine
from strategy_lab.models import BacktestRequest

def bars(n=120):
    out=[];p=2000.0
    for i in range(n):
        drift=(-1 if i<45 else 1 if i<85 else -1)*1.5
        o=p;p=max(100,p+drift);c=p
        out.append({"t":1700000000+i*300,"o":o,"h":max(o,c)+.5,"l":min(o,c)-.5,"c":c})
    return out

class EngineTests(unittest.TestCase):
    def test_requires_real_history_shape(self):
        with self.assertRaises(ValueError): NeoCfdEngine().run(BacktestRequest("XAUUSD","M5",10000,1,"EMA"),[])
    def test_signal_never_enters_same_candle(self):
        result=NeoCfdEngine().run(BacktestRequest("XAUUSD","M5",10000,1,"EMA",spread=.2),bars())
        for trade in result.trades:self.assertGreater(trade["entry_t"],trade["signal_t"])
    def test_metrics_are_derived(self):
        result=NeoCfdEngine().run(BacktestRequest("XAUUSD","M5",10000,1,"EMA",spread=.2),bars())
        self.assertAlmostEqual(result.metrics["ending_equity"],10000+result.metrics["net_pnl"])
        self.assertEqual(result.validation["lookahead"],"signal_close_entry_next_open")

if __name__=="__main__":unittest.main()
