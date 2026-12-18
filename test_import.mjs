import test from 'node:test';
import assert from 'node:assert/strict';
import {amount,csv,html,instant,parseRows} from './web/import.mjs';

test('Separadores y campos entrecomillados',()=>{
  assert.deepEqual(csv('A;B;C\r\n"x;y";"ñ";"z""z"'),[['A','B','C'],['x;y','ñ','z"z']]);
  assert.deepEqual(csv('A,B\n"a,b",b')[1],['a,b','b']);
  assert.throws(()=>csv('a,b\n"abc'));
});
test('Tablas de texto con entidades y celdas combinadas',()=>{
  assert.deepEqual(html('<tr><th colspan="2">Posici&oacute;n</th><td><b>Símbolo</b></td></tr>'),[['Posición','','Símbolo']]);
});
test('Números firmados y fechas del reloj del bróker',()=>{
  assert.equal(amount('-1 234,50'),-1234.5);
  for(const s of ['','1,234.50','Inf','0x123'])assert.throws(()=>amount(s));
  assert.equal(instant('2024.02.29 14:01:02.03'),Date.UTC(2024,1,29,14,1,2,30));
  assert.throws(()=>instant('2023.02.29 14:01:02'));
});
test('Rechaza CSV sin datos, cabeceras no reconocidas y divisa ajena',async()=>{
  await assert.rejects(parseRows([],{}));
  await assert.rejects(parseRows([['Línea desconocida']],{}));
  await assert.rejects(parseRows(csv('time;deal;type;amount;currency\n;;; ;USD'),{currency:'EUR'}));
});
test('Contrato de importación sin conexión. Los valores de prueba no se publican',async()=>{
  const header='Time;Position;Symbol;Type;Volume;Price;S/L;T/P;Time;Price;Commission;Swap;Profit';
  const unit='2020.01.01 00:00;1;TEST;buy;1;1;;;2020.01.01 00:01;1;0;0;0';
  const opts={id:'unit',currency:'USD',digits:2};
  const data=await parseRows(csv(header+'\n'+unit),opts);
  const table='<table>'+[header,unit].map(row=>'<tr><td>'+row.split(';').join('</td><td>')+'</td></tr>').join('')+'</table>';
  assert.deepEqual(await parseRows(html(table),opts),data);
  assert.equal(data.trades[0].net,0);
  assert.match(data.trades[0].id,/^[a-f0-9]{32}$/);
  await assert.rejects(parseRows(csv(header+'\n'+unit+'\n'+unit),opts),/repetido/);
});
