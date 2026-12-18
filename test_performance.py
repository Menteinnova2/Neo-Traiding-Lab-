"""Casos de control aritméticos. No se conectan al terminal ni al servidor."""
from datetime import datetime, timezone
from types import SimpleNamespace
import unittest

from performance import boundaries, period_returns


def ms(date):
    return int(datetime.fromisoformat(date).replace(tzinfo=timezone.utc).timestamp()*1000)


def deal(ticket, date, kind, profit, fee=0):
    return SimpleNamespace(time_msc=ms(date), ticket=ticket, type=kind, profit=profit, fee=fee)


def close(d, name="A"):
    return {"closed": d.time_msc, "symbol": name, "net": d.profit+d.fee}


class PerformanceTests(unittest.TestCase):
    def setUp(self):
        self.items = [deal(1, "2024-01-01", 2, 1000), deal(2, "2024-02-29T10:00", 1, 21, -1),
                      deal(3, "2024-02-29T15:00", 0, -5)]
        self.rows = [close(self.items[1]), close(self.items[2],"B")]
        self.end = ms("2025-01-01")

    def calc(self,balance=1015,complete=True,asof=None):
        return period_returns(self.items,self.rows,balance,2,self.end if asof is None else asof,complete)

    def test_ledger_and_account_currency(self):
        p = self.calc()["periods"]
        for key in ("2024-02-29", "2024-02", "2024"):
            self.assertEqual(p[key], {"all":1.5,"assets":{"A":2,"B":-0.5}})
        self.assertNotIn("2024-01-01",p)
        self.assertNotIn("balance",str(p))

    def test_cash_in_and_out_adjust_the_base_only(self):
        for amount in (100,-100):
            self.items.append(deal(4,"2024-02-29T12:00",2,amount))
            p=self.calc(1015+amount)["periods"]
            self.assertAlmostEqual(p["2024-02-29"]["all"],1500/(1000+amount/2))
            self.assertAlmostEqual(p["2024-02"]["all"],1500/(1000+amount/58))
            self.items.pop()

    def test_unreconciled_partial_no_base_and_missing_time(self):
        self.assertNotIn("periods",self.calc(1014))
        self.assertNotIn("periods",self.calc(complete=False))
        self.assertFalse(self.calc(asof=0).get("periods"))
        self.items.pop(0)
        self.assertNotIn("periods",self.calc(15))

    def test_midnight_and_period_cutoff(self):
        self.assertEqual(boundaries("2024-02")[1],ms("2024-03-01"))
        self.assertEqual(boundaries("2024-12")[1],ms("2025-01-01"))
        self.items.append(deal(4,"2024-03-01",2,20))
        self.items.append(deal(5,"2024-03-01T04:00",1,15))
        self.rows.append(close(self.items[-1]))
        p=self.calc(1050)["periods"]
        self.assertEqual(p["2024-02"]["all"],1.5)
        self.assertAlmostEqual(p["2024-03"]["all"],1500/1035)
        self.assertNotEqual(p["2024"]["all"],p["2024-02"]["all"]+p["2024-03"]["all"])

    def test_break_even_credit_and_unidentified_adjustments(self):
        self.items.extend([deal(4,"2024-02-29T18:00",3,400),deal(5,"2024-02-29T19:00",0,-15)])
        self.rows.append(close(self.items[-1]))
        self.assertEqual(self.calc(1000)["periods"]["2024-02-29"]["all"],0)
        self.items.append(deal(6,"2024-03-01",5,-1))
        p=self.calc(999)["periods"]
        self.assertNotIn("2024",p)
        self.assertIn("2024-02",p)

    def test_zero_or_negative_denominator(self):
        self.items.append(deal(4,"2024-02-29",2,-1000))
        self.assertNotIn("2024-02-29",self.calc(15)["periods"])

    def test_only_elapsed_part_of_current_day(self):
        self.items.append(deal(4,"2024-02-29T08:00",2,500))
        p=self.calc(1515,asof=ms("2024-02-29T16:00")-1)["periods"]
        self.assertAlmostEqual(p["2024-02-29"]["all"],1500/1250)
