import test from 'node:test';
import assert from 'node:assert/strict';
import {frames, states, scenarios, bias, modules, topics, phases, examples, checklist, publicationURL} from './pro-model.mjs';
import {candles, weighted, heroChart, candleLesson, flowLesson, lessonText} from './pro-charts.mjs';

test('La navegación cubre nueve motores, cuatro fases y siete condiciones',()=>{
  const keys=topics.map(([id])=>id);
  assert.equal(new Set(keys).size,9);
  assert.equal(modules.length,9);
  for(const [,,,target] of modules) assert.ok([...keys,'home','method'].includes(target));
  assert.deepEqual(phases.map(([tf])=>tf),['H4','M15','M15','M1']);
  assert.equal(examples.length,2);
  for(const values of examples) assert.match(values[phases.length],/invalida/);
  assert.equal(new Set(checklist).size,7);
});
test('Solo se aceptan URL HTTPS de publicaciones de TradingView',()=>{
  const good='https://es.tradingview.com/script/iqaFW7Je/';
  assert.equal(publicationURL(good+'?utm_source=local#info'),good);
  assert.equal(publicationURL('https://www.tradingview.com/script/abc-Pro/'),'https://www.tradingview.com/script/abc-Pro/');
  for (const bad of [null,'','javascript:alert(1)','http://es.tradingview.com/script/abc',
    'https://tradingview.com.ejemplo.org/script/abc','https://invalidtradingview.com/script/id',
    'https://example.net@tradingview.com/script/abc','https://tradingview.com:9000/script/test',
    'https://es.tradingview.com/chart/abc','https://es.tradingview.com/script/','https://es.tradingview.com/script/abc%22']) {
    assert.equal(publicationURL(bad),'');
  }
});
function checkSvg(markup) {
  assert.match(markup,/^<svg .*aria-label="Ejemplo educativo\./);
  assert.doesNotMatch(markup,/NaN|undefined|Infinity|<script|<iframe|(?:width|height)="-/);
}
test('El simulador conserva la coherencia de volumen, puntuaciones y sesgo',()=>{
  assert.equal(scenarios.length,3);
  assert.deepEqual(frames,['D1','H4','H1','M15','M5','M1']);
  for(const s of scenarios) {
    assert.equal(states[s.index].toLowerCase(),'mercado '+s.label.toLowerCase());
    assert.equal(s.trends.length,frames.length);
    assert.ok(s.trends.every(n=>bias[n]));
    assert.equal(s.buyers+s.sellers,100);
    assert.equal(s.delta,s.buy-s.sell);
    assert.equal(s.cvd,s.previous+s.delta);
    assert.equal(s.relative,(s.buy+s.sell)/s.avg);
    assert.ok([s.long,s.short].every(n=>n>=0&&n<=100));
    assert.ok([s.asset,s.session,s.vwap,s.structure,s.sweep,s.fvg,s.block].every(Boolean));
    checkSvg(heroChart(s.index));
  }
});
for(const down of [false,true]) {
  const name=down?'bajista':'alcista';
  test('Geometría de velas y zonas en el caso '+name,()=>{
    const normalize=type=>candles(type,down).map(({o,c,h,l,v})=>{
      assert.ok(h>=Math.max(o,c)&&l<=Math.min(o,c)&&v>0);
      return down?{o:-o,c:-c,h:-l,l:-h}:{o,c,h,l};
    });
    const f=normalize('fvg');
    assert.ok(f[8].h<f[14].l && f[14].l<f[10].l);
    const ob=normalize('ob');
    assert.ok(ob[8].o>ob[8].c && ob[10].c>ob[5].h);
    assert.ok(ob[15].l>ob[8].l&&ob[15].l<ob[8].h);
    const bos=normalize('bos'), choch=normalize('choch');
    assert.ok(bos[15].c>bos[9].h && bos[12].l>bos[5].l);
    assert.ok(choch[13].l<choch[8].l && choch[16].c>choch[10].h);
    const sweep=normalize('sweep');
    assert.ok(sweep[12].l<sweep[4].l && sweep[12].c>sweep[4].l);
    const chart=normalize('hero');
    assert.ok(chart[25].h<chart[27].l && chart[26].c>chart[19].h);
  });
  test('VWAP ponderado acumulado y cruce '+name,()=>{
    const bars=candles('vwap',down), w=weighted(bars);
    bars.forEach((b,i)=>{
      const part=bars.slice(0,i+1);
      const v=part.reduce((sum,c)=>sum+c.v,0);
      const exact=part.reduce((sum,c)=>sum+c.v*(c.h+c.l+c.c),0)/(3*v);
      assert.ok(Math.abs(w[i]-exact)<1e-8);
    });
    const sign=down?-1:1;
    assert.ok((bars[8].c-w[8])*sign<0 && (bars[9].c-w[9])*sign>0);
    assert.ok(bars.slice(9).every((b,i)=>(b.c-w[i+9])*sign>0));
  });
  test('Nueve lecciones de tres pasos y cuatro fases, caso '+name,()=>{
    for(const [key] of topics) {
      const draw=['delta','rvol','score'].includes(key)?flowLesson:candleLesson;
      const words=lessonText(key,down);
      assert.equal(words.length,3);
      const charts=words.map((text,i)=>{
        assert.ok(text.length>20);
        const markup=draw(key,down,i);
        checkSvg(markup);
        return markup;
      });
      assert.equal(new Set(charts).size,3);
    }
    phases.forEach(([,,key],i)=>{
      const label='FASE '+(i+1)+' / 4';
      const svg=candleLesson(key,down,2,label);
      assert.ok(svg.includes(label)&&!svg.includes('PASO'));
    });
  });
}
