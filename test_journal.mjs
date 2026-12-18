import test from 'node:test';
import assert from 'node:assert/strict';
import {sessionFor,withReview,filterTrades,summarize,breakdown,risks,comparisons} from './journal-model.mjs';

const day=Date.UTC(2026,1,1);
const series=[1.11,-2.14,0,3.55].map((net,i)=>withReview({net,symbol:i%2?'B':'A',
  opened:day+i*7*3600000,closed:day+i*86400000},{plan:['Sí','No','','Sí'][i]}));

test('Resumen, beneficio neto, acierto y curva ordenada por cierre',()=>{
  const s=summarize([...series].reverse());
  assert.deepEqual(s.cumulative,[0,1.11,-1.03,-1.03,2.52]);
  assert.equal(s.net,2.52);assert.equal(s.rate,50);assert.equal(s.flat,1);
  assert.equal(s.kept,2);assert.equal(s.known,3);
  assert.equal(s.factor,466/214);
  assert.equal(summarize([]).rate,null);
  assert.equal(summarize(series.slice(0,1)).factor,null);
});
test('Sesiones con la hora de MT5 y corrección manual',()=>{
  assert.deepEqual([0,8,14,22].map(h=>sessionFor(day+h*3600000)),['Asia','Londres','Nueva York','Fuera de sesión']);
  assert.equal(withReview(series[0],{session:'Londres'}).session,'Londres');
});
test('Fechas inclusivas y selección por activo y signo',()=>{
  assert.deepEqual(filterTrades(series,{period:'range',from:'2026-02-02',to:'2026-02-03'}),series.slice(1,3));
  assert.deepEqual(filterTrades(series,{period:'all',symbol:'B',outcome:'positive'}),[series[3]]);
  assert.equal(filterTrades(series,{period:'7'},'2026-02-10').length,1);
});
test('R en largos y cortos con niveles conocidos y ausentes',()=>{
  assert.deepEqual(risks({side:'SHORT',entry:50,exit:48,sl:51,tp:47,net:6},4),{netR:1.5,priceR:2,planned:3});
  assert.deepEqual(risks({side:'LONG',entry:60,exit:58,sl:59,tp:64,net:-5},0),{netR:null,priceR:-2,planned:4});
  assert.deepEqual(risks({side:'LONG',net:0}),{netR:null,priceR:null,planned:null});
});
test('Comparaciones separan grupos sin anotar y descartan muestras pequeñas',()=>{
  assert.equal(breakdown(series,'symbol',2).length,2);
  assert.equal(comparisons(series,2).find(c=>c.dim==='plan').best,null);
  const c=comparisons(Array(6).fill(series).flat(),2).find(x=>x.dim==='plan');
  assert.equal(c.total,18);assert.equal(c.best.label,'Sí');assert.equal(c.deviations.count,6);
});
