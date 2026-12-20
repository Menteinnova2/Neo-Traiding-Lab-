import {tradeDate,tradeTime,duration,sessions,sessionFor,withReview,filterTrades,summarize,breakdown,risks,comparisons,calendarBook,calendarSlots,calendarShift} from './journal-model.mjs';

const root=document.getElementById('journal');
const cloud=window.pfCloud;
const q=selector=>root.querySelector(selector);
const esc=value=>String(value??'').replace(/[<>&"']/g,x=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[x]));
const tone=n=>n>0?'positive':n<0?'negative':'';
const num=(n,places=2)=>Number.isFinite(n)?n.toLocaleString('es-ES',{maximumFractionDigits:places,useGrouping:'always'}):'—';
const pct=n=>Number.isFinite(n)?num(n,1)+' %':'—';
const unitR=n=>Number.isFinite(n)?num(n)+' R':'—';
const stamp=ms=>tradeDate(ms).split('-').reverse().join('/')+' · '+tradeTime(ms);
const options=a=>a.map(v=>`<option>${esc(v)}</option>`).join('');
const metric=(label,value,extra='',color='')=>`<div><span>${label}</span><b class="${color}">${value}</b>${extra?`<small>${extra}</small>`:''}</div>`;
const pageSize=()=>innerWidth<=690?5:innerWidth<=840?7:innerHeight<700?7:innerHeight<830?8:10;
let size=pageSize(), payload=null, reviews=new Map(), page=0, selected=null, loading=false, photo=null, storageOK=true;
const money=n=>Number.isFinite(n)?(n>0?'+':'')+n.toLocaleString('es-ES',{minimumFractionDigits:payload.digits,maximumFractionDigits:payload.digits,useGrouping:'always'}):'—';
const journalOpen=()=>root.classList.contains('active');
root.innerHTML=`
  <header class="j-head"><div><h2>Trading Journal</h2><p id="j-status" role="status">Historial de cuenta · Solo lectura</p></div>
    <div><button class="secondary" id="j-about" aria-label="Cómo funciona el diario">Guía</button>
    <button class="j-main" id="j-reload"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5v6h6M4 11a8 8 0 1 1 1 6"/></svg>Actualizar</button></div>
  </header>
  <div class="j-filter">
    <select id="j-date" aria-label="Período de cierre"><option value="all">Todo el historial</option><option value="7">Últimos 7 días</option><option value="30">Últimos 30 días</option><option value="90">Últimos 90 días</option><option value="range">Elegir fechas</option></select>
    <input id="j-from" aria-label="Desde" type="date" hidden><input id="j-to" aria-label="Hasta" type="date" hidden>
    <select id="j-asset" aria-label="Instrumento"><option value="">Todos los activos</option></select>
    <select id="j-session" aria-label="Sesión de entrada"><option value="">Todas las sesiones</option>${options(sessions)}</select>
    <select id="j-outcome" aria-label="Estado"><option value="">Todas las operaciones</option><option value="positive">Ganadoras</option><option value="negative">Perdedoras</option><option value="flat">Neutras</option><option value="pending">Sin revisar</option></select>
    <button id="j-reset">Limpiar filtros</button>
    <button id="cal-jump" aria-controls="j-calendar"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v16H4zM8 3v4m8-4v4M4 10h16M8 14h2m4 0h2m-8 3h2"/></svg>Calendario ↓</button>
  </div>
  <p id="j-notice" hidden></p>
  <div id="j-stats" class="j-stats j-card"></div>
  <div class="j-overview">
    <section class="j-card"><div class="j-line"><h3>Resultado acumulado</h3><span id="j-dates"></span></div><div id="j-curve"></div></section>
    <section class="j-card"><div class="j-line"><h3>Rendimiento</h3><button id="j-compare">Ver patrones</button>
      <select aria-label="Comparar rendimiento" id="j-dim"><option value="session">Por sesión</option><option value="symbol">Por activo</option><option value="hour">Por hora de entrada</option><option value="setup">Por estrategia</option><option value="plan">Por cumplimiento</option><option value="emotion">Por emoción</option></select></div>
      <div id="j-groups"></div></section>
  </div>
  <section class="j-card j-book">
    <div class="j-line"><h3>Operaciones cerradas</h3><span id="j-pages"></span>
      <button id="j-prev" aria-label="Página anterior">‹</button><button id="j-next" aria-label="Página siguiente">›</button></div>
    <div id="j-list"></div>
  </section>
  <section class="j-card" id="j-calendar" aria-labelledby="cal-title">
    <header class="cal-head">
      <h2 id="cal-title" tabindex="-1">Performance Calendar<span id="cal-unit" aria-hidden="true"></span></h2>
      <div class="cal-switch" role="group" aria-label="Vista del calendario">
        <button data-scale="day">Día</button><button data-scale="month" aria-pressed="true">Mes</button><button data-scale="year">Año</button>
      </div>
      <select id="cal-symbol" aria-label="Activo del calendario"><option value="">Todos los instrumentos</option></select>
      <div class="cal-nav">
        <button data-shift="-1" aria-label="Período anterior">←</button>
        <div class="cal-period">
          <span id="cal-daynum"></span>
          <label id="cal-month-label"><span></span><select id="cal-month" aria-label="Mes del calendario"></select></label>
          <span id="cal-de">de</span>
          <label id="cal-year-label"><span></span><select id="cal-year" aria-label="Año del calendario"></select></label>
        </div>
        <button data-shift="1" aria-label="Período siguiente">→</button>
      </div>
    </header>
    <div id="cal-status" class="sr-only" aria-live="polite"></div>
    <div id="cal-content"></div>
    <footer class="cal-foot">
      <span id="cal-source"></span>
      <button id="cal-sync" aria-label="Sincronizar calendario" title="Actualizar historial de la cuenta"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5v6h6M4 11a8 8 0 1 1 1 6"/></svg></button>
      <button id="cal-today">Hoy</button>
      <button id="cal-last">Último cierre</button>
      <button id="cal-help">Cómo se calcula</button>
      <button id="cal-top" aria-label="Volver al resumen del diario" title="Volver al resumen">↑</button>
    </footer>
    <dialog id="cal-info" aria-label="Cálculos del calendario">
      <div class="j-line"><h2>Cómo se calcula</h2><button data-dismiss aria-label="Cerrar explicación">×</button></div>
      <p><b>Neto.</b> Suma los resultados de posiciones cerradas por completo, incluidos sus costes y swap. Cada posición cuenta una vez, en la fecha del último cierre según el reloj de MT5. Los depósitos y las retiradas se excluyen del neto.</p>
      <p><b>Rentabilidad de cierres.</b> Se divide el neto entre el saldo al inicio del período ajustado por ingresos y retiradas, ponderados por el tiempo que afectan al capital. El porcentaje de cada mes y año se calcula de nuevo. El período actual llega hasta la hora disponible de MT5.</p>
      <p><b>Por activo.</b> El porcentaje mide la aportación del instrumento sobre la misma base de cuenta. La selección de activo se comparte con la tabla. El calendario usa sus propias fechas y todas las sesiones y resultados.</p>
      <p><b>N/D</b> indica que falta una base fiable, el capital ajustado no es positivo o hay un ajuste que impide verificar el porcentaje. El verde indica ganancia, el rojo pérdida y el amarillo equilibrio. Los días en gris solo muestran la fecha porque no hubo cierres.</p>
      <p><b>Acierto</b> es la proporción de cierres con beneficio. El desglose de días cuenta solo jornadas con cierres. Las operaciones abiertas y su resultado flotante quedan fuera.</p>
    </dialog>
  </section>
  <dialog id="j-patterns" aria-label="Patrones del diario">
    <div class="j-line"><h2>Patrones del diario</h2><button data-dismiss aria-label="Cerrar patrones">×</button></div>
    <p>Comparación local del neto medio por operación en los filtros actuales. Se requieren dos grupos de cinco o más cierres cada uno para mostrar extremos. Una diferencia histórica no explica por qué ocurrió ni predice el futuro.</p>
    <div id="j-insights"></div>
  </dialog>
  <dialog id="j-info" aria-label="Cómo funciona el diario">
    <div class="j-line"><h2>Cómo leer el diario</h2><button data-dismiss aria-label="Cerrar guía">×</button></div>
    <p><b>Historial de cuenta.</b> El diario utiliza el historial persistente de la cuenta seleccionada. El origen puede ser API compatible del bróker, CSV/HTML o el conector MT5 local. Los cierres parciales se agrupan hasta cerrar toda la posición.</p>
    <p><b>Resultado neto.</b> Beneficio de las ejecuciones más comisiones, tasas y swap asociados. Se excluyen depósitos, retiradas y operaciones aún abiertas. La curva empieza en cero y sigue los filtros de cierre.</p>
    <p><b>Acierto</b> es la proporción de cierres con beneficio. El <b>factor de beneficio</b> divide las ganancias entre el valor absoluto de las pérdidas. Sin pérdidas se deja en blanco.</p>
    <p><b>Sesión orientativa.</b> Se usa la hora de entrada registrada por la fuente de la cuenta. Asia de 00 a 08 h, Londres de 08 a 14 h y Nueva York de 14 a 22 h. Son franjas fijas, sin ajustes de verano. Puedes corregirlas en cada ficha.</p>
    <p><b>Revisión personal.</b> Abre una fila para anotar tu estrategia, emociones, riesgo y capturas. Se guardan en este navegador para esta dirección, separadas por cuenta. Borrar los datos del sitio elimina tus anotaciones.</p>
    <p>Los grupos describen tus operaciones pasadas. Compara siempre el tamaño de las muestras.</p>
  </dialog>
  <dialog id="j-detail" aria-labelledby="j-trade">
    <div class="j-line"><h2 id="j-trade"></h2><button data-dismiss aria-label="Cerrar operación">×</button></div>
    <div id="j-values"></div>
    <div id="j-candles" aria-live="polite"></div>
    <form id="j-form">
      <div class="j-fields">
        <label>Estrategia<input name="setup" placeholder="Ej. H4 · M15 · M1" maxlength="60"></label>
        <label>Emoción<select name="emotion"><option value="">Sin anotar</option>${options(['Calma','Confianza','Duda','Miedo','FOMO','Impaciencia','Euforia','Frustración'])}</select></label>
        <label>¿Seguí mi plan?<select name="plan"><option value="">Sin anotar</option>${options(['Sí','En parte','No'])}</select></label>
        <label>Sesión<select name="session">${options(sessions)}</select></label>
        <label><span id="j-risk-label">Riesgo inicial</span><input name="risk" type="number" step="any" min="0.00000001" placeholder="Opcional"></label>
        <label>Resultado neto en R<output id="j-r"></output></label>
      </div>
      <label>Notas<textarea name="notes" rows="2" maxlength="4000" placeholder="¿Qué funcionó? ¿Qué cambiarías la próxima vez?"></textarea></label>
      <div class="j-photo"><label class="secondary">Adjuntar captura<input type="file" id="j-file" accept="image/png,image/jpeg,image/webp"></label>
        <button type="button" id="j-open-photo" hidden>Ver captura</button><button type="button" id="j-remove" hidden>Quitar captura</button>
        <button type="button" id="j-erase" hidden>Borrar revisión</button><button class="j-main" type="submit">Guardar revisión</button></div>
      <small id="j-response" role="status"></small>
    </form>
  </dialog>
  <dialog id="j-image" aria-label="Captura del gráfico"><div class="j-line"><h2>Captura personal</h2><button data-dismiss aria-label="Cerrar captura">×</button></div><canvas aria-label="Captura adjunta a la operación"></canvas></dialog>`;

const form=q('#j-form'), detail=q('#j-detail');
if(cloud){
  q('#j-info p').textContent='Se usa el último historial guardado de esta cuenta. Actualizar vuelve a consultar la nube. Para solicitar un corte nuevo, pulsa Sincronizar en la barra superior.';
  q('#j-info p:nth-last-child(2)').textContent='Las revisiones y capturas se guardan en la nube privada, separadas por cuenta.';
  q('#cal-sync').title='Recargar historial guardado';
  q('#cal-sync').setAttribute('aria-label',q('#cal-sync').title);
}
// Las capturas se leen por separado. El listado nunca descarga las imágenes.
let database;
function db(){
  if(!database) database=new Promise((resolve,reject)=>{
    const req=indexedDB.open('pipsforever-journal',1);
    req.onupgradeneeded=()=>{req.result.createObjectStore('reviews',{keyPath:'id'});req.result.createObjectStore('photos')};
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
  });
  return database;
}
async function readLocal(store,key){
  if(cloud)return cloud.read(store,key);
  const conn=await db();
  return new Promise((resolve,reject)=>{
    const table=conn.transaction(store).objectStore(store);
    const req=key?table.get(key):table.getAll();
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
  });
}
async function saveLocal(item,file){
  if(cloud)return cloud.save(item,file);
  const conn=await db();
  return new Promise((resolve,reject)=>{
    const tx=conn.transaction(['reviews','photos'],'readwrite');
    tx.oncomplete=resolve;
    tx.onabort=()=>reject(tx.error);
    if(item.reviewed)tx.objectStore('reviews').put(item);
    else tx.objectStore('reviews').delete(item.id);
    const photos=tx.objectStore('photos');
    if(file)photos.put(file,item.id);else photos.delete(item.id);
  });
}

function curve(values){
  let low=0,high=0;
  for(const n of values){low=Math.min(low,n);high=Math.max(high,n)}
  const y=n=>high===low?56:101-90*(n-low)/(high-low);
  const pts=values.map((n,i)=>[4+590*i/(values.length-1),y(n)].map(v=>v.toFixed(2)).join(',')).join(' ');
  const color=values.at(-1)<0?'#ff739b':'#49e9c2';
  return `<svg class="j-svg" role="img" aria-label="Resultado acumulado de los cierres filtrados" viewBox="0 0 600 112" preserveAspectRatio="none">
    <defs><linearGradient id="j-fill" x1="0" x2="0" y1="0" y2="1"><stop stop-color="${color}" stop-opacity=".28"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>
    <path d="M4 28H596M4 56H596M4 84H596" stroke="#28314a"/>
    <path d="M4 ${y(0)}H596" stroke="#8091af" stroke-dasharray="4 4"/>
    <polygon points="4,110 ${pts} 594,110" fill="url(#j-fill)"/>
    <polyline points="${pts}" stroke="${color}" stroke-width="2.1" vector-effect="non-scaling-stroke"/>
    <circle cx="594" cy="${y(values.at(-1))}" r="3.5" fill="${color}"/></svg>
    <div><span>Mín. ${money(low)}</span><span>Máx. ${money(high)}</span></div>`;
}
const filters=()=>({symbol:q('#j-asset').value,session:q('#j-session').value,outcome:q('#j-outcome').value,
  period:q('#j-date').value,from:q('#j-from').value,to:q('#j-to').value});
function paint(){
  const f=filters();
  const invalid=f.period==='range'&&f.from&&f.to&&f.from>f.to;
  q('#j-from').hidden=q('#j-to').hidden=f.period!=='range';
  const all=payload?.trades||[];
  paintCalendar();
  const items=payload?filterTrades(all.map(t=>withReview(t,reviews.get(t.id))),f,tradeDate(Math.max(payload.updated,all[0]?.closed||0))):[];
  const s=summarize(items,payload?.digits), total=s.count;
  const empty=!payload?(loading?'Consultando el historial…':'Historial no disponible'):
    invalid?'La fecha inicial debe ser anterior o igual a la final.':all.length?'Sin cierres para estos filtros.':'MT5 no ha devuelto posiciones cerradas completas.';
  const unit=esc(payload?.currency||'');
  q('#j-compare').disabled=!total;
  q('#j-compare').onclick=()=>{
    const titles={hour:'Hora de entrada · MT5',session:'Sesión estimada',setup:'Estrategia',emotion:'Emoción',plan:'Cumplimiento del plan'};
    const average=g=>esc(g.label)+' · '+money(g.net/g.count)+' '+unit+' por cierre ('+g.count+' op.)';
    q('#j-insights').innerHTML=comparisons(items,payload.digits).map(({dim,total,best,worst,deviations})=>
      `<article><b>${titles[dim]} · ${total} con datos</b>
        ${best?`<p>Mayor media · ${average(best)}</p><p>Menor media · ${average(worst)}</p>`:'<p>Faltan grupos con suficientes registros para comparar.</p>'}
        ${deviations?`<p>Fuera del plan · ${money(deviations.net)} ${unit} en ${deviations.count} cierres marcados «No».</p>`:''}</article>`).join('');
    q('#j-patterns').showModal();
  };
  q('#j-stats').innerHTML=metric('Neto · '+unit,total?money(s.net):'—','Después de costes',tone(s.net))+
    metric('Cierres',payload?total:'—',total?`${s.wins} ganadas · ${s.losses} perdidas`:'Operaciones completas')+
    metric('Acierto',pct(s.rate),total?`${s.flat} neutras`:'Sobre el total')+
    metric('Factor de beneficio',num(s.factor),total&&!s.losses?'Sin pérdidas':'Ganancias / pérdidas')+
    metric('Plan seguido',s.known?pct(100*s.kept/s.known):'—',s.known?`${s.kept} de ${s.known} anotadas`:'Sin anotar');
  q('#j-dates').textContent=total?stamp(items.at(-1).closed).slice(0,10)+' – '+stamp(items[0].closed).slice(0,10):'';
  const placeholder=`<p class="j-empty">${empty}</p>`;
  q('#j-curve').innerHTML=total?curve(s.cumulative):placeholder;
  q('#j-groups').innerHTML=total?breakdown(items,q('#j-dim').value,payload.digits).map(g=>
    `<div><b>${esc(g.label)}</b><span>${g.count} op.</span><span>${pct(g.rate)} acierto</span><strong class="${tone(g.net)}">${money(g.net)}</strong></div>`).join(''):placeholder;
  const pages=Math.max(1,Math.ceil(total/size));
  page=Math.max(0,Math.min(pages-1,page));
  q('#j-pages').textContent=`${page+1} / ${pages}`;
  q('#j-prev').disabled=!page;q('#j-next').disabled=page===pages-1;
  q('#j-list').innerHTML=total?`<div class="j-row j-label"><span>Cierre · MT5</span><span>Activo</span><span>Lado</span><span>Entrada</span><span>Salida</span><span>Duración</span><span>Sesión</span><span>Neto · ${unit}</span><span>Revisión</span></div>`+
    items.slice(page*size,(page+1)*size).map(t=>`<button class="j-row" data-id="${t.id}">
      <span>${stamp(t.closed).slice(0,18)}</span><b>${esc(t.symbol)}</b><span class="${t.side==='LONG'?'positive':'negative'}">${t.side}</span>
      <span>${num(t.entry,8)}</span><span>${num(t.exit,8)}</span><span>${duration(t.closed-t.opened)}</span><span>${esc(t.session)}</span>
      <b class="${tone(t.net)}">${money(t.net)}</b><span>${t.reviewed?'✓ Revisada':'Revisar'} ›</span></button>`).join(''):placeholder;
}
async function request(path){
  if(cloud)return cloud.journal(path);
  const res=await fetch('/api/journal'+path,{cache:'no-store',signal:AbortSignal.timeout(15500)});
  const data=await res.json();
  if(!res.ok) throw Error(res.status===404?'Reinicia el servidor de Neo Trading Lab para cargar la V1.4.':data.error);
  return data;
}
async function sync(force=false){
  if(loading||!journalOpen()||detail.open)return;
  loading=true;
  q('#cal-sync').disabled=true;
  const status=q('#j-status');
  q('#j-reload').disabled=true;
  if(!payload||force)status.textContent=cloud?'Consultando historial guardado…':'Consultando MT5…';
  if(!payload)paint();
  const warnings=[];
  try{
    const data=await request(force?'?refresh=1':'');
    if(detail.open)return;
    if(!Array.isArray(data.trades))throw Error('MT5 no ha devuelto el historial.');
    payload=data;
    try{reviews=new Map((await readLocal('reviews')).map(item=>[item.id,item]));storageOK=true}
    catch{reviews.clear();storageOK=false;warnings.push(cloud?'No se pudieron leer las revisiones.':'Este navegador no permite guardar revisiones locales.')}
    const assets=q('#j-asset'), chosen=assets.value;
    const names=[...new Set(data.trades.map(t=>t.symbol))].sort();
    assets.innerHTML='<option value="">Todos los activos</option>'+options(names);
    if(names.includes(chosen))assets.value=chosen;
    if(data.incomplete||data.skipped)warnings.push('Historial parcial. Solo se incluyen posiciones completas verificadas.');
    if(!data.orders_available&&!cloud)warnings.push('MT5 no ha facilitado los niveles de las órdenes originales.');
    status.textContent=cloud?cloud.label+' · '+data.trades.length+' cierres · '+(data.updated?'Guardado '+new Date(data.updated).toLocaleString('es-ES'):'Aún sin historial'):'Vantage · '+data.trades.length+' cierres · Sincronizado '+new Date(data.updated).toLocaleTimeString('es-ES');
  }catch(e){
    if(!cloud){payload=null;reviews.clear();}
    status.textContent=cloud&&payload?'Último historial en pantalla · Sin actualizar':'Historial sin conexión';
    warnings.push(e.name==='TimeoutError'?'La consulta de MT5 tardó demasiado.':e.message||'No se pudo consultar MT5.');
  }finally{
    loading=false;q('#j-reload').disabled=false;q('#cal-sync').disabled=false;
    q('#j-notice').hidden=!warnings.length;q('#j-notice').textContent=warnings.join(' ');
    paint();
  }
}
function candles(data,t){
  const bars=data.bars;
  const max=Math.max(...bars.map(b=>b[2]),t.entry,t.exit), min=Math.min(...bars.map(b=>b[3]),t.entry,t.exit);
  const width=664/bars.length,x=i=>8+(i+.5)*width,y=n=>max===min?72:123-(n-min)*101/(max-min);
  const marker=(ms,price,label,col,top)=>{
    const index=bars.findIndex(b=>b[0]<=ms/1000&&ms/1000<b[0]+data.interval),cx=x(index);
    return `<path d="M${cx} 18V130" stroke="${col}" stroke-dasharray="3 4"/><circle cx="${cx}" cy="${y(price)}" r="4" fill="${col}"/>
      <text x="${Math.max(34,Math.min(646,cx))}" y="${top?13:144}" fill="${col}" text-anchor="middle" font-size="13">${label}</text>`;
  };
  return `<div>Velas de MT5 · ${esc(data.tf)} · Apertura y cierre</div>
    <svg class="j-svg" role="img" aria-label="Velas históricas con precios medios de entrada y salida" viewBox="0 0 680 148">
    ${bars.map(([,o,h,l,c],i)=>{const col=c>=o?'#4fe4bf':'#f27794';
      return `<path d="M${x(i)} ${y(h)}V${y(l)}" stroke="${col}"/><path d="M${x(i)} ${y(o)}V${y(c)+(o===c?1:0)}" stroke-linecap="butt" stroke="${col}" stroke-width="${Math.min(11,width*.64)}"/>`}).join('')}
    ${marker(t.opened,t.entry,'Entrada','#cab2ff',true)}${marker(t.closed,t.exit,'Salida','#ffd273',false)}</svg>`;
}
function setPhoto(blob){
  photo=blob||null;
  q('#j-open-photo').hidden=q('#j-remove').hidden=!photo;
  q('#j-file').value='';
  q('#j-image canvas').width=0;
}
function amount(){return form.elements.risk.valueAsNumber}
function updateR(){
  if(!selected)return;
  q('#j-r').textContent=unitR(risks(selected,amount()).netR);
}
async function openDetail(t){
  if(!t)return;
  selected=t;
  const r=reviews.get(t.id)||{}, a=withReview(t,r),span=q('#j-response');
  q('#j-trade').textContent=t.symbol+' · '+t.side+' · '+money(t.net)+' '+payload.currency;
  q('#j-values').innerHTML=metric('Entrada',num(t.entry,8),stamp(t.opened))+metric('Salida',num(t.exit,8),stamp(t.closed))+
    metric('Duración',duration(t.closed-t.opened),num(t.volume,8)+' lotes'+(Number.isInteger(t.fills)?' · '+t.fills+' ejecuciones':''))+
    `<p>Bruto ${money(t.gross)} · Comisiones y tasas ${money(t.charges)} · Swap ${money(t.swap)}</p>
    <p>SL inicial ${num(t.sl,8)} · TP inicial ${num(t.tp,8)} · Riesgo/beneficio ${a.planned===null?'—':'1 a '+num(a.planned)} · En precio ${unitR(a.priceR)}</p>`;
  q('#j-risk-label').textContent='Riesgo inicial ('+payload.currency+')';
  form.reset();
  for(const key of ['setup','plan','emotion','notes','risk'])form.elements[key].value=r[key]??'';
  form.elements.session.value=r.session||sessionFor(t.opened);
  updateR();setPhoto(null);
  span.textContent=storageOK?'Revisión privada en este navegador. El neto en R usa tu riesgo inicial.':'Almacenamiento del navegador no disponible.';
  if(cloud)span.textContent=storageOK?'Revisión privada de esta cuenta. El neto en R usa tu riesgo inicial.':'Revisiones no disponibles.';
  const plot=q('#j-candles');
  plot.textContent='Consultando las velas históricas…';
  detail.showModal();
  detail.scrollTop=0;
  request('/chart?id='+t.id).then(data=>{if(selected===t)plot.innerHTML=candles(data,t)})
    .catch(e=>{if(selected===t)plot.textContent=e.message+' Puedes adjuntar una captura.'});
  const saveButton=form.querySelector('[type=submit]');
  q('#j-erase').hidden=!a.reviewed;
  saveButton.disabled=!storageOK||a.hasPhoto;
  q('#j-file').disabled=!storageOK||a.hasPhoto;
  if(a.hasPhoto){
    try{
      const blob=await readLocal('photos',t.id);
      if(selected!==t)return;
      setPhoto(blob);saveButton.disabled=q('#j-file').disabled=false;
    } catch {span.textContent='No se pudo abrir la captura. Vuelve a abrir la ficha.'}
  }
}
form.elements.risk.oninput=updateR;
q('#j-file').onchange=e=>{
  const file=e.target.files[0];
  if(!file)return;
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>8*1024*1024){
    q('#j-response').textContent='Elige un PNG, JPG o WebP de hasta 8 MB.';e.target.value='';return;
  }
  setPhoto(file);q('#j-response').textContent='Captura lista. Pulsa Guardar revisión para conservarla.';
};
q('#j-remove').onclick=()=>{setPhoto(null);q('#j-response').textContent='Se quitará la captura cuando guardes.'};
q('#j-open-photo').onclick=async()=>{
  const blob=photo;
  try{
    const bitmap=await createImageBitmap(blob);
    try{
      if(blob!==photo||!selected)return;
      const canvas=q('#j-image canvas');
      canvas.width=bitmap.width;canvas.height=bitmap.height;
      canvas.getContext('2d').drawImage(bitmap,0,0);
      q('#j-image').showModal();
    }finally{bitmap.close()}
  }catch{q('#j-response').textContent='No se pudo mostrar la imagen. Comprueba el archivo.'}
};
q('#j-erase').onclick=async()=>{
  if(!confirm('¿Borrar la revisión y su captura de '+(cloud?'esta cuenta':'este navegador')+'? El cierre se conserva.'))return;
  const id=selected.id;
  try{
    await saveLocal({id},null);
    reviews.delete(id);detail.close();paint();
    q('#j-status').textContent='Revisión eliminada · '+payload.trades.length+' cierres';
  }catch{q('#j-response').textContent='No se pudo borrar la revisión local.'}
};
form.onsubmit=async e=>{
  e.preventDefault();
  const item={id:selected.id,reviewed:true,hasPhoto:!!photo,risk:amount()||null};
  for(const key of ['setup','notes','plan','emotion','session'])item[key]=form.elements[key].value.trim();
  try{
    await saveLocal(item,photo);
    reviews.set(item.id,item);detail.close();paint();
    q('#j-status').textContent='Revisión guardada en '+(cloud?'la nube privada':'este navegador')+' · '+payload.trades.length+' cierres';
  }catch{q('#j-response').textContent='No se pudo guardar. Comprueba el espacio del navegador.'}
};
detail.onclose=()=>{selected=null;setPhoto(null)};
root.querySelectorAll('[data-dismiss]').forEach(btn=>btn.onclick=()=>btn.closest('dialog').close());
q('#j-about').onclick=()=>q('#j-info').showModal();
q('#j-list').onclick=e=>{
  const row=e.target.closest('button[data-id]');
  if(row)openDetail(payload.trades.find(t=>t.id===row.dataset.id));
};
q('#j-reload').onclick=()=>sync(true);
q('#j-prev').onclick=()=>{page--;paint()};
q('#j-next').onclick=()=>{page++;paint()};
q('#j-reset').onclick=()=>{
  root.querySelectorAll('.j-filter select').forEach(el=>el.selectedIndex=0);
  q('#j-from').value=q('#j-to').value='';page=0;paint();
};
q('.j-filter').onchange=()=>{page=0;paint()};
q('#j-dim').onchange=paint;
document.addEventListener('pf-view',()=>{if(journalOpen())sync(true)});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync()});
window.addEventListener('resize',()=>{
  if(pageSize()===size)return;
  const index=page*size;
  size=pageSize();page=Math.floor(index/size);
  if(journalOpen())paint();
});
// Calendario de cierres. Comparte las operaciones y el selector de activo del diario.
const calendar=q('#j-calendar');
const months=['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
const calState={iso:'',scale:'month'};
const compactCalendar=matchMedia('(max-width: 480px)');
const shortAsset=matchMedia('(max-width: 379px)');
const firstURL=new URL(location.href);
let jumpOnLoad=journalOpen()&&firstURL.searchParams.get('calendar')==='1';
if(jumpOnLoad){
  firstURL.searchParams.delete('calendar');
  history.replaceState(history.state,'',firstURL);
}
const calYear=q('#cal-year'),calMonth=q('#cal-month'),calAsset=q('#cal-symbol');
calMonth.innerHTML=months.map((label,i)=>`<option value="${i+1}">${label}</option>`).join('');
const todayMT=()=>tradeDate(Math.max(payload?.market_time||payload?.updated||Date.now(),payload?.trades[0]?.closed||0));
const lastTrade=()=>payload?.trades.find(t=>!calAsset.value||calAsset.value===t.symbol);
function calPercent(n){
  if(!Number.isFinite(n))return 'N/D';
  if(n!==0&&Math.abs(n)<.01)return (n>0?'+':'−')+'<0,01%';
  return (n>0?'+':'')+n.toLocaleString('es-ES',{minimumFractionDigits:2,maximumFractionDigits:2})+'%';
}
const calDate=iso=>iso.split('-').reverse().join('/');
const calMoney=n=>{
  const unit=({USD:'$',EUR:'€',GBP:'£',JPY:'¥'})[payload.currency]||'';
  return (n<0?'−':n>0?'+':'')+unit+Math.abs(n).toLocaleString('es-ES',{
    minimumFractionDigits:payload.digits,maximumFractionDigits:payload.digits,useGrouping:'always'});
};
function calCell(key,values,today){
  if(!key)return '<div class="cal-spacer" aria-hidden="true"></div>';
  const month=key.length===7, n=values.count;
  const name=month?months[Number(key.slice(5))-1]:String(Number(key.slice(-2)));
  const net=n?calMoney(values.net):'—',rate=n?calPercent(values.rate):'—';
  const amount=n&&!month&&compactCalendar.matches?money(values.net):net;
  const date=month?name+' '+key.slice(0,4):calDate(key);
  const title=date+' · '+(n?net+' '+payload.currency+' · '+rate+' · '+n+(n===1?' cierre':' cierres'):'Sin cierres');
  return `<button type="button" class="cal-cell ${values.state}" data-period="${key}" title="${esc(title)}"
    aria-label="${esc(title)}" ${key===today.slice(0,key.length)?'aria-current="date"':''}>
    <span class="cal-date">${name}</span>
    ${n||month?`<strong style="--chars:${amount.length}">${amount}</strong>
    <span class="cal-subline"><span class="cal-percent" style="--chars:${rate.length}">${esc(rate)}</span>
    <small>${n} op.</small></span>`:''}</button>`;
}
function calPanel(s){
  const title=calDate(calState.iso);
  return `<section class="cal-day" aria-label="Cierres del ${title}">
    <div class="cal-day-head"><h3>${title} · Cierres</h3><button data-scale="month">Volver al mes ↑</button></div>
    ${s.count?`<div class="cal-rows">
      <div class="cal-item cal-label"><span>Hora MT5</span><span>Activo</span><span>Lado</span><span>Entrada</span><span>Salida</span><span>Duración</span><span>Neto</span><span></span></div>
      ${s.rows.map(t=>`<button class="cal-item" data-trade="${esc(t.id)}">
        <time>${tradeTime(t.closed)}</time><strong>${esc(t.symbol)}</strong><span class="${t.side==='LONG'?'positive':'negative'}">${t.side}</span>
        <span>${num(t.entry,8)}</span><span>${num(t.exit,8)}</span><span>${duration(t.closed-t.opened)}</span>
        <b class="${tone(t.net)}">${money(t.net)}</b><span>${reviews.has(t.id)?'✓ ':''}Ver ›</span></button>`).join('')}</div>`:
      '<p class="j-empty">Sin cierres registrados para esta fecha y este filtro.</p>'}
    </section>`;
}
function paintCalendar(){
  const output=q('#cal-content');
  if(!payload){
    q('#cal-unit').textContent='';
    q('#cal-source').textContent='Historial de MetaTrader 5';
    output.innerHTML=`<p class="j-empty">${loading?'Sincronizando los cierres de MT5…':'Calendario sin conexión. Comprueba MT5 y vuelve a sincronizar.'}</p>`;
    calendar.classList.add('cal-unavailable');
    return;
  }
  calendar.classList.remove('cal-unavailable');
  q('#cal-unit').textContent=' · '+payload.currency;
  const names=[...new Set(payload.trades.map(t=>t.symbol))].sort();
  const html='<option value="">Todos los instrumentos</option>'+options(names);
  if(calAsset.dataset.names!==JSON.stringify(names)){
    calAsset.innerHTML=html;calAsset.dataset.names=JSON.stringify(names);
  }
  const allLabel=shortAsset.matches?'Todos':'Todos los instrumentos';
  if(calAsset.options[0].text!==allLabel)calAsset.options[0].text=allLabel;
  calAsset.value=q('#j-asset').value;
  const last=lastTrade();
  const today=todayMT();
  if(!calState.iso)calState.iso=last?tradeDate(last.closed):today;
  const {iso,scale}=calState;
  const [year,month,day]=iso.split('-').map(Number);
  const key=iso.slice(0,{day:10,month:7,year:4}[scale]);
  const book=calendarBook(payload,calAsset.value),s=book(key);
  const title=scale==='year'?key:scale==='month'?months[month-1]+' '+year:calDate(key);
  const unit=esc(payload.currency);
  const syncTime=new Date(payload.updated).toLocaleTimeString('es-ES');
  q('#cal-source').textContent=(cloud?cloud.label:'Cierres MT5')+' · '+payload.currency+(payload.updated?' · '+syncTime:'');
  const from=Math.min(year-2,Number(today.slice(0,4))-3,Number(tradeDate(payload.trades.at(-1)?.closed||payload.updated).slice(0,4)));
  const until=Math.max(year+2,Number(today.slice(0,4))+1);
  if(calYear.dataset.range!==from+'-'+until){
    calYear.innerHTML=options(Array.from({length:until-from+1},(_,i)=>until-i));
    calYear.dataset.range=from+'-'+until;
  }
  calYear.value=year;calMonth.value=month;
  q('#cal-month-label span').textContent=months[month-1].toLowerCase();
  q('#cal-year-label span').textContent=year;
  q('#cal-month-label').hidden=q('#cal-de').hidden=scale==='year';
  q('#cal-daynum').textContent=day;q('#cal-daynum').hidden=scale!=='day';
  q('#cal-last').disabled=!last;
  calendar.querySelectorAll('.cal-switch button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.scale===scale)));
  const label={day:'Día',month:'Mes',year:'Año'}[scale];
  calendar.querySelectorAll('[data-shift]').forEach(b=>b.setAttribute('aria-label',label+(b.dataset.shift==='1'?' siguiente':' anterior')));
  const warning=payload.incomplete||payload.skipped?'Historial parcial. Solo se muestran cierres completos.':
    !payload.performance?'Rentabilidad N/D · El lector activo aún no facilita porcentajes verificados.':
    s.count&&s.rate===null?'Rentabilidad N/D · No se pudo verificar el capital ajustado de este período.':'';
  const nums=`<div class="cal-metrics">
    ${metric('Neto · '+unit,s.count?money(s.net):'—','',s.state)}
    ${metric(calAsset.value?'Aportación':'Rentabilidad',s.count?esc(calPercent(s.rate)):'—','',s.rate===null?'':s.state)}
    ${metric('Cierres',s.count)}
    ${metric('Acierto',pct(s.hit))}
    <div class="cal-split"><span>${scale==='day'?'Operaciones':'Días'} + / − / =</span>
      <b><i class="gain">${scale==='day'?s.wins:s.daysUp}</i> / <i class="loss">${scale==='day'?s.losses:s.daysDown}</i> / <i class="even">${scale==='day'?s.flat:s.daysEven}</i></b></div></div>`;
  const week=scale==='month'?'<div class="cal-week">'+['Dom','Lun','Mar','Mié','Jue','Vie','Sáb'].map(name=>'<span>'+name+'</span>').join('')+'</div>':'';
  const grid=scale==='day'?calPanel(s):week+`<div class="cal-grid cal-${scale}">${calendarSlots(iso,scale).map(k=>calCell(k,k?book(k):null,today)).join('')}</div>`;
  const content=(scale==='day'?nums+grid:grid+nums)+(warning?`<p class="cal-warning">${warning}</p>`:'');
  if(content!==lastCalendarMarkup||!output.querySelector('.cal-metrics')){
    const active=output.contains(document.activeElement)?document.activeElement.dataset:null;
    const oldList=output.querySelector('.cal-rows');
    const offset=oldList?.scrollTop||0;
    const sameDay=oldList?.closest('.cal-day').getAttribute('aria-label')==='Cierres del '+calDate(iso);
    output.innerHTML=content;lastCalendarMarkup=content;
    const newList=output.querySelector('.cal-rows');
    if(newList&&sameDay)newList.scrollTop=offset;
    if(active?.period||active?.trade){
      const target=[...output.querySelectorAll('button')].find(({dataset:d})=>
        active.period?d.period===active.period:d.trade===active.trade);
      target?.focus({preventScroll:true});
    }
  }
  const status=title+' · '+s.count+(s.count===1?' cierre':' cierres');
  if(q('#cal-status').textContent!==status)q('#cal-status').textContent=status;
  if(jumpOnLoad&&journalOpen()){
    jumpOnLoad=false;
    requestAnimationFrame(()=>{if(journalOpen())jumpToCalendar()});
  }
}
let lastCalendarMarkup='';
for(const media of [compactCalendar,shortAsset]){
  media.addEventListener('change',()=>{if(payload&&journalOpen())paintCalendar()});
}
function alignCalendar(){
  calendar.scrollIntoView({block:'start',behavior:'instant'});
}
function calView(scale,iso=calState.iso){
  if(!payload)return;
  calState.scale=scale;calState.iso=iso;
  paintCalendar();
  alignCalendar();
}
function jumpToCalendar(){
  q('#cal-title').focus({preventScroll:true});
  if(!payload&&loading)jumpOnLoad=true;
  alignCalendar();
}
q('#cal-jump').onclick=jumpToCalendar;
q('#cal-top').onclick=()=>{q('#cal-jump').focus({preventScroll:true});window.scrollTo(0,0)};
q('#cal-help').onclick=()=>q('#cal-info').showModal();
q('#cal-sync').onclick=()=>sync(true);
q('#cal-today').onclick=()=>calView(calState.scale,todayMT());
q('#cal-last').onclick=()=>{const t=lastTrade();if(t)calView('month',tradeDate(t.closed))};
calMonth.onchange=()=>calView(calState.scale,calendarShift(calState.iso,'month',Number(calMonth.value)-Number(calState.iso.slice(5,7))));
calYear.onchange=()=>calView(calState.scale,calendarShift(calState.iso,'year',Number(calYear.value)-Number(calState.iso.slice(0,4))));
calAsset.onchange=()=>{
  q('#j-asset').value=calAsset.value;page=0;paint();alignCalendar();
};
calendar.addEventListener('click',e=>{
  const btn=e.target.closest('button');
  if(!btn||!payload)return;
  const d=btn.dataset;
  if(d.scale)calView(d.scale);
  if(d.shift)calView(calState.scale,calendarShift(calState.iso,calState.scale,Number(d.shift)));
  if(d.period){
    if(d.period.length===7)calView('month',d.period+'-01');
    else calView('day',d.period);
    calendar.querySelector('.cal-switch [aria-pressed=true]').focus({preventScroll:true});
  }
  if(d.trade)openDetail(payload.trades.find(t=>t.id===d.trade));
});
if(cloud)document.addEventListener('pf-sync',()=>sync(true));
else setInterval(()=>{if(!document.hidden)sync(true)},30000);
sync(true);
