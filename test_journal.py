"""Pruebas unitarias aisladas. Los casos de cálculo nunca se publican en la aplicación."""
import unittest
from types import SimpleNamespace as Record
from unittest.mock import Mock
from journal import closed_trades, read_history, read_chart, JournalReader, BUY, SELL, IN, OUT, REVERSE, OUT_BY


def fill(ticket, entry, direction, volume, price, profit=0, commission=0, swap=0, pid=44):
    return Record(ticket=ticket, order=ticket, time_msc=ticket*60000, symbol="TEST",
                  entry=entry, type=direction, position_id=pid, price=price,
                  volume=volume, profit=profit, commission=commission, swap=swap, fee=0)


class Tests(unittest.TestCase):
    def setUp(self):
        self.open = fill(1,IN,BUY,1,100,commission=-1)
        self.close = fill(2,OUT,SELL,1,102,20,-1,-2)
        self.order = Record(ticket=1,position_id=44,sl=99,tp=103)

    def test_partial_and_costs(self):
        first = fill(2,OUT,SELL,.4,101,4,-.4)
        last = fill(3,OUT_BY,SELL,.6,103,18,-.6,-1)
        last.fee = -.25
        self.assertEqual(closed_trades([self.open,first],[],123)[0],[])
        rows,n=closed_trades([last,first,self.open,first],[self.order],123)
        self.assertEqual((len(rows),n),(1,0))
        t=rows[0]
        self.assertEqual((t['exit'],t['entry'],t['net'],t['fills']),(102.2,100,18.75,3))
        self.assertEqual((t['sl'],t['tp']),(99,103))
        self.assertFalse({'ticket','account','login','order','position_id','comment'}&set(t))

    def test_weighted_add_and_unknown_risk(self):
        more=fill(2,IN,BUY,2,103)
        last=fill(3,OUT,SELL,3,102)
        t=closed_trades([self.open,more,last],[self.order],123)[0][0]
        self.assertEqual(t['entry'],102)
        self.assertIsNone(t['sl'])

    def test_reversal_costs_not_counted_twice(self):
        rev=fill(2,REVERSE,SELL,3,105,5,-3)
        rows,n=closed_trades([self.open,rev,fill(3,OUT,BUY,2,100,10,-2)],[],1)
        self.assertEqual([(t['side'],t['net']) for t in rows],[('SHORT',6),('LONG',3)])
        self.assertNotEqual(rows[0]['id'],rows[1]['id'])

    def test_skip_missing_and_invalid(self):
        credit=fill(3,IN,2,0,0,2000,pid=0)
        self.assertEqual(closed_trades([credit,self.close],[],100),([],1))
        self.assertEqual(closed_trades([self.open,fill(2,OUT,SELL,2,90)],[],1),([],1))
        self.close.profit=float('nan')
        self.assertEqual(closed_trades([self.open,self.close],[],1),([],1))

    def test_account_isolation(self):
        ids=[closed_trades([self.open,self.close],[],s)[0][0]['id'] for s in (22,33,22)]
        self.assertEqual(ids[0],ids[2])
        self.assertNotEqual(ids[0],ids[1])

    def test_fetch_from_history(self):
        m=Mock()
        m.account_info.return_value=Record(login=7,currency='USD',currency_digits=2)
        m.history_deals_total.return_value=2
        m.history_orders_get.return_value=[self.order]
        for mode in ('all','year','position'):
            m.history_deals_get.side_effect=lambda *a,**kw: [self.open,self.close] if (
                mode=='all' or mode=='year' and 'group' in kw or mode=='position' and 'position' in kw) else ()
            payload=read_history(m,7)
            self.assertEqual((payload['trades'][0]['net'],payload['source']),(16,mode))
            self.assertFalse(payload['incomplete'])
        self.assertIn("error",read_history(m,8))

    def test_chart_requires_full_coverage(self):
        m=Mock()
        t=closed_trades([self.open,self.close],[],7)[0][0]
        bar=lambda i:dict(time=i,open=99,high=103,low=98,close=102)
        m.copy_rates_range.return_value=[bar(60)]
        self.assertIn('error',read_chart(m,t))
        m.copy_rates_range.return_value=[bar(60),bar(120)]
        self.assertEqual(read_chart(m,t)['tf'],'M1')
        self.assertIn('error',JournalReader().request())
