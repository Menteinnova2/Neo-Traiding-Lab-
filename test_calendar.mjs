import test from 'node:test';
import assert from 'node:assert/strict';
import {calendarBook,calendarShift,calendarSlots} from './journal-model.mjs';

test('Meses del año, años bisiestos y cuadrícula con domingo como inicio',()=>{
  const leap=calendarSlots('2024-02-29','month');
  assert.equal(leap.filter(Boolean).length,29);
  assert.equal(leap[4],'2024-02-01');
  assert.equal(calendarSlots('2025-02-01','month').filter(Boolean).length,28);
  assert.equal(calendarSlots('2026-05-01','month').length,42);
  assert.equal(calendarSlots('2026-06-11','month')[1],'2026-06-01');
  assert.equal(calendarSlots('2026-12-01','month')[2],'2026-12-01');
  assert.equal(calendarSlots('2026-04-04','year').length,12);
  assert.equal(calendarSlots('2026-04-04','year')[11],'2026-12');
});
test('Navegación por día, mes y año en los límites',()=>{
  assert.equal(calendarShift('2024-01-31','month',1),'2024-02-29');
  assert.equal(calendarShift('2024-02-29','year',1),'2025-02-28');
  assert.equal(calendarShift('2026-01-01','day',-1),'2025-12-31');
  assert.equal(calendarShift('2026-12-17','month',1),'2027-01-17');
});
test('El día de cierre manda y un neto de cero difiere de una casilla sin cierres',()=>{
  const data={digits:2,trades:[
    {symbol:'A',closed:Date.parse('2026-01-31T23:59:59.999Z'),net:0.1},
    {symbol:'A',closed:Date.parse('2026-01-31T23:59:59.999Z'),net:0.2},
    {symbol:'B',closed:Date.parse('2026-01-31T23:59:59.999Z'),net:-0.3},
    {symbol:'B',closed:Date.parse('2026-02-01T00:00:00.000Z'),net:0.3}
  ],performance:{periods:{'2026-01-31':{all:0,assets:{A:.3,B:-.3}},'2026-02':{all:.3},'2026':{all:.24}}}};
  const book=calendarBook(data);
  assert.equal(book('2026-01-31').state,'even');
  assert.equal(book('2026-01-31').rate,0);
  assert.equal(book('2026-01-30').state,'idle');
  assert.equal(book('2026-01-30').rate,null);
  assert.equal(book('2026-02-01').count,1);
  assert.equal(book('2026-02-01').rate,null);
  assert.equal(book('2026').rate,.24);
  assert.equal(book('2026').daysEven,1);
  assert.equal(book('2026').net,.3);
  assert.equal(calendarBook(data,'A')('2026-01-31').rate,.3);
  assert.equal(calendarBook(data,'B')('2026-01-31').state,'loss');
  assert.equal(calendarBook(data,'B')('2026-01-31').rows.length,1);
  assert.equal(calendarBook({...data,incomplete:true})('2026').rate,null);
  assert.equal(calendarBook({...data,performance:undefined})('2026').rate,null);
});
