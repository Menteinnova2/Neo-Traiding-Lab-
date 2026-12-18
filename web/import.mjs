// Solo texto. Nunca se monta el HTML del bróker en el documento ni se ejecutan sus recursos.
const clean=s=>String(s??'').trim();
const norm=s=>clean(s).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const bad=msg=>{throw Error(msg)};
export function csv(text){
  const first=text.split(/\r?\n/,1)[0].replace(/"([^"]|"")*"/g,'');
  const sep=[';',',','\t'].sort((a,b)=>first.split(b).length-first.split(a).length)[0];
  const rows=[];let row=[],field='',quoted=false;
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(c==='"'){
      if(quoted&&text[i+1]==='"'){field+='"';i++}
      else quoted=!quoted;
    }else if(!quoted&&(c===sep||c==='\r'||c==='\n')){
      row.push(clean(field));field='';
      if(c!==sep){
        if(row.some(Boolean))rows.push(row);
        row=[];
        if(c==='\r'&&text[i+1]==='\n')i++;
      }
    }else field+=c;
  }
  if(quoted)bad('CSV con comillas sin cerrar.');
  row.push(clean(field));if(row.some(Boolean))rows.push(row);
  return rows;
}
function decode(s){
  const map={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',oacute:'ó',iacute:'í',aacute:'á',eacute:'é',uacute:'ú'};
  return s.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi,(m,k)=>k.startsWith('#')?
    String.fromCodePoint(k[1]==='x'?parseInt(k.slice(2),16):Number(k.slice(1))):(map[k]??m));
}
export function html(text){
  const items=[];
  for(const block of text.split(/<tr\b[^>]*>/i).slice(1)){
    const row=[];
    for(const cell of block.split(/<\/tr>/i,1)[0].matchAll(/<t[dh]\b([^>]*)>([\s\S]*?)<\/t[dh]>/gi)){
      row.push(clean(decode(cell[2].replace(/<[^>]*>/g,''))));
      const span=Number(cell[1].match(/colspan\s*=\s*["']?(\d+)/i)?.[1]||1);
      if(span>64)bad('Tabla no compatible.');
      for(let i=1;i<span;i++)row.push('');
    }
    if(row.some(Boolean))items.push(row);
  }
  return items;
}
export function amount(v){
  let s=clean(v).replace(/\u2212/g,'-');
  if(/^[+-]?\d{1,3}([ \u00a0\u202f]\d{3})+([.,]\d+)?$/.test(s))s=s.replace(/\s/g,'');
  if(!/^[+-]?\d+([.,]\d+)?$/.test(s))bad('Importe vacío o ambiguo. Quita los separadores de miles.');
  const num=Number(s.replace(',','.'));
  if(!Number.isFinite(num)||Math.abs(num)>1e12)bad('Número fuera de rango.');
  return num;
}
export function instant(v){
  const m=clean(v).match(/^(20\d\d)[-./](\d\d)[-./](\d\d)[ T](\d\d):(\d\d)(?::(\d\d)(?:\.(\d{1,3}))?)?$/);
  if(!m)bad('Fecha no válida. Usa el reloj de MT5, año-mes-día y hora.');
  const iso=m[1]+'-'+m[2]+'-'+m[3]+'T'+m[4]+':'+m[5]+':'+(m[6]||'00')+'.'+(m[7]||'').padEnd(3,'0')+'Z';
  const t=Date.parse(iso);
  if(!Number.isFinite(t)||new Date(t).toISOString()!==iso)bad('Fecha imposible.');
  return t;
}
const fields={
 id:'position posicion positionid ticket id', symbol:'symbol simbolo instrumento asset activo',
 side:'type tipo side lado direction direccion', volume:'volume volumen lots lotes',
 opened:'opened opentime apertura horaapertura horadeapertura fechaapertura openat',
 closed:'closed closetime cierre horacierre horadecierre fechacierre closeat',
 entry:'entry openprice precioapertura preciodeapertura entrada',
 exit:'exit closeprice preciocierre preciodecierre salida',
 commission:'commission comision commissions comisiones charges',swap:'swap swaps',
 fee:'fee fees tasa tasas tarifa tarifas', gross:'profit beneficio ganancia gross bruto resultado',
 currency:'currency divisa moneda',deal:'deal transaccion ejecucion dealid',time:'time hora fecha occurred',
 sl:'sl stoploss',tp:'tp takeprofit',net:'net neto netprofit beneficioneto',cash:'amount importe monto'
};
function mapping(row){
  const columns=row.map(norm), ix={};
  for(const [key,names] of Object.entries(fields)){
    const i=columns.findIndex(x=>names.split(' ').includes(x));
    if(i>=0)ix[key]=i;
  }
  const times=columns.flatMap((x,i)=>['time','hora','fecha'].includes(x)?[i]:[]);
  const prices=columns.flatMap((x,i)=>['price','precio'].includes(x)?[i]:[]);
  if(times.length===2)[ix.opened,ix.closed]=times;
  if(prices.length===2)[ix.entry,ix.exit]=prices;
  if(['id','symbol','side','volume','opened','closed','entry','exit','commission','swap','gross'].every(k=>k in ix))
    return {ix,type:'position'};
  if('side' in ix&&'time' in ix&&('deal' in ix||'id' in ix)&&('cash' in ix||'gross' in ix))
    return {ix,type:'cash'};
}
async function tradeId(account,id){
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('file/'+account+'/'+id));
  return [...new Uint8Array(hash).slice(0,16)].map(b=>b.toString(16).padStart(2,'0')).join('');
}
export async function parseRows(rows,a){
  if(rows.length>60000)bad('Divide el informe en períodos más pequeños.');
  const trades=[],movements=[],seen=new Set();
  let section;
  for(const [i,row] of rows.entries()){
    if(!row.some(Boolean))continue;
    const label=norm(row.find(Boolean));
    if(row.filter(Boolean).length===1&&['orders','ordenes','deals','transacciones','positions','posiciones','results','resultados','openpositions','posicionesabiertas'].includes(label)){
      section=null;continue;
    }
    if(row.some(x=>['type','tipo','side','lado','direction','direccion'].includes(norm(x)))){
      section=mapping(row);continue;
    }
    if(!section)continue;
    const {ix,type}=section;
    const get=k=>clean(row[ix[k]]);
    const side=norm(get('side'));
    if(!side&&!get('id')&&!get('deal')&&!get('symbol')&&!get('opened')&&!get('time'))continue;
    if(/^(balance|saldo|closedpl|beneficiocerrado|total|floatingpl|depositwithdrawal)$/.test(label)&&!side){section=null;continue}
    try{
      if('currency' in ix&&get('currency').toUpperCase()!==a.currency)bad('La divisa no coincide.');
      const ticket=type==='cash'?(get('deal')||get('id')):get('id');
      if(!/^[1-9]\d{0,21}$/.test(ticket))bad('Se necesita un ticket numérico único.');
      if(type==='cash'&&!['balance','saldo','deposit','deposito','withdrawal','retirada','retiro','credit','credito','bonus','bono'].includes(side)){
        if(['sell','buy','compra','venta'].includes(side))continue;
        bad('Movimiento no reconocido.');
      }
      const key=type+ticket;
      if(seen.has(key))bad('Ticket repetido dentro del archivo.');
      seen.add(key);
      if(type==='cash'){
        const v=amount(get('cash')||get('gross'));
        if(!v||(['deposit','deposito'].includes(side)&&v<0)||(['withdrawal','retirada','retiro'].includes(side)&&v>0))bad('Revisa el signo del movimiento.');
        const kind=['credit','credito'].includes(side)?'credit':['bonus','bono'].includes(side)?'bonus':v>0?'deposit':'withdrawal';
        movements.push({ticket,kind,amount:v,occurred:instant(get('time'))});continue;
      }
      const dir=['buy','compra','long'].includes(side)?'LONG':['sell','venta','short'].includes(side)?'SHORT':null;
      const symbol=get('symbol');
      if(!dir||!symbol||symbol.length>64||/[<>&"']/.test(symbol))bad('Instrumento o dirección no válidos.');
      const opened=instant(get('opened')),closed=instant(get('closed'));
      const volume=amount(get('volume')),entry=amount(get('entry')),exit=amount(get('exit'));
      if(closed<opened||Math.min(volume,entry,exit)<=0)bad('Comprueba fechas, volumen y precios.');
      const gross=amount(get('gross')),swap=amount(get('swap'));
      const charges=amount(get('commission'))+('fee' in ix?amount(get('fee')):0);
      const net=Number((gross+charges+swap).toFixed(a.digits));
      if('net' in ix&&amount(get('net'))!==net)bad('El neto no coincide con los costes.');
      const level=k=>get(k)?amount(get(k))||null:null;
      trades.push({id:await tradeId(a.id,ticket),symbol,side:dir,opened,closed,volume,entry,exit,
        gross,swap,charges,net,sl:level('sl'),tp:level('tp'),fills:null});
    }catch(e){bad('Fila '+(i+1)+' · '+e.message)}
  }
  if(!trades.length&&!movements.length)bad('Sin filas compatibles. Revisa las cabeceras de posiciones o movimientos.');
  return {currency:a.currency,digits:a.digits,trades,movements};
}
export async function parseFile(file,account){
  if(!file||file.size>8*1024*1024||!/\.(csv|html?)$/i.test(file.name))bad('Selecciona CSV o HTML de hasta 8 MB.');
  const b=new Uint8Array(await file.arrayBuffer());
  const enc=b[0]===255&&b[1]===254?'utf-16le':b[0]===254&&b[1]===255?'utf-16be':'utf-8';
  let text;
  try{text=new TextDecoder(enc,{fatal:true}).decode(b)}catch{bad('Guarda el archivo como UTF-8 o UTF-16 con BOM.')}
  return parseRows(/\.csv$/i.test(file.name)?csv(text):html(text),account);
}
