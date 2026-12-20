import {frames, states, bias, scenarios, modules, topics, phases, examples, checklist, publicationURL} from './pro-model.mjs';
import {heroChart, candleLesson, flowLesson, lessonText} from './pro-charts.mjs';

// URL de publicación común opcional. En Acceso se puede guardar otra URL local.
const OFFICIAL_URL = 'https://es.tradingview.com/script/iqaFW7Je/';
const root = document.querySelector('#pro');
const body = root.querySelector('#proBody');
const nav = root.querySelector('#proNav');
const storeKey='pf-pro-v2-'+(window.pfCloud?.scope||'');
function read(key) {
  try {return localStorage.getItem(storeKey+key) || '';} catch {return '';}
}
function persist(key,value) {
  try {
    if (value) localStorage.setItem(storeKey+key,value);
    else localStorage.removeItem(storeKey+key);
    return true;
  } catch {return false;}
}
const state = {
  page:'home', scenario:0, replica:false, topic:'fvg', step:0, down:false, phase:0, bear:false,
  checks:Array.from(read('checklist')).length===checklist.length ? [...read('checklist')].map(v=>v==='1') : checklist.map(()=>false),
  url:publicationURL(read('link')) || publicationURL(OFFICIAL_URL)
};
const paths = {
  home:'M3 9V3h7v6H3Zm11 12V3h7v18h-7ZM3 21v-8h7v8H3Z',
  modules:'m12 2 10 5-10 5L2 7l10-5ZM2 12l10 5 10-5M2 17l10 5 10-5',
  guide:'M12 6C9 4 5 4 2 5v14c3-1 7-1 10 1 3-2 7-2 10-1V5c-3-1-7-1-10 1v14',
  method:'M8 5h9a4 4 0 0 1 0 8H7a3 3 0 0 0 0 6h9M3 5a2 2 0 1 0 4 0 2 2 0 1 0-4 0m14 11 4 3-4 3',
  check:'M9 5H5v16h14V5h-4M9 3h6v4H9zM8 14l3 3 5-6',
  access:'M13 3H4v17h16v-8M11 13 21 3m-7 0h7v7',
  trend:'m2 17 7-7 4 4 8-9m-6 0h6v6', down:'m2 7 7 7 4-4 8 9m-6 0h6v-6',
  flat:'M3 9h18l-3-3M21 15H3l3 3',
  gap:'M5 10v12M3 13h4v6H3zM12 2v20M10 5h4v14h-4zM19 2v10M17 4h4v5h-4zM16 14h6M2 8h6',
  block:'M3 4h18v6H3zM3 14h8v6H3zM15 14h6v6h-6z',
  structure:'M2 18h5v-6h5V6h9M16 2l5 4-5 4M2 6h3m2 0h2',
  waves:'M2 8q2-4 5 0t5 0 5 0 5 0M2 13q2-4 5 0t5 0 5 0 5 0M2 18q2-4 5 0t5 0 5 0 5 0',
  volume:'M4 20V9M9 20V4m5 16v-7m5 7V7',
  vwap:'M2 18q5-13 9-7t11-8M2 21q4-6 9-4t11-5',
  clock:'M12 3a9 9 0 1 0 .1 0M12 7v5l4 2',
  score:'M3 19a10 10 0 1 1 18 0M12 15l5-6M5 13h2m10 0h2M12 6v2',
  arrow:'M4 12h16m-6-6 6 6-6 6',back:'M20 12H4m6-6-6 6 6 6',
  reset:'M4 4v6h6M4 10a8 8 0 1 1 1 7',
  shield:'M12 2 3 6v6c0 4 5 8 9 10 4-2 9-6 9-10V6l-9-4ZM8 12l3 3 5-6',
  cross:'M12 3v18M3 12h18M5 12a7 7 0 1 0 14 0 7 7 0 1 0-14 0',
  info:'M12 2a10 10 0 1 0 .1 0M12 11v6M12 7v.5'
};
const icon = name => `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[name]}"/></svg>`;
const screens = [['home','Vista general'],['modules','Funcionalidades'],['guide','Guía visual'],['method','Método'],['check','Checklist'],['access','Acceso']];
const nDone=()=>state.checks.filter(Boolean).length;
const fmt = n=>new Intl.NumberFormat('es-ES',{maximumFractionDigits:2,useGrouping:'always'}).format(n);
const delta=n=>(n>0?'+':'')+fmt(n);
const dir = i=>['trend','down','flat'][i];
const pageBtn = (page,text,cls='secondary') => `<button type="button" class="${cls}" data-page="${page}">${text}</button>`;
function header(kicker,title,text) {
  return `<header class="pf-heading"><div class="pf-eyebrow">${kicker}</div><h2>${title}</h2><p>${text}</p></header>`;
}
function choices(action,labels,value,group,icons=false) {
  return `<div class="pf-choices" role="group" aria-label="${group}">${labels.map((text,i)=>`<button data-${action}="${i}" aria-pressed="${i===value}" class="${icons?'pf-tone-'+i:''}">${icons?icon(dir(i)):''}${text}</button>`).join('')}</div>`;
}
function getButton() {
  const title='Obtener indicador en TradingView '+icon('access');
  // La URL se inserta como propiedad DOM únicamente después de la validación.
  return state.url ? `<a class="primary pf-cta pf-publish" target="_blank" rel="noopener noreferrer">${title}</a>` :
    `<button class="primary pf-cta" data-get>${title}</button>`;
}
function home() {
  return `<section class="pf-hero">
    <div class="pf-intro">
      <div class="pf-eyebrow"><i></i> Advanced Market Intelligence — V2.0</div>
      <h2>NEO TRADING LAB <span>PRO</span></h2>
      <div class="pf-tagline">Less Noise. <strong>More Intelligence.</strong></div>
      <p>Indicador avanzado de análisis técnico que integra tendencias multitemporales, estructura del mercado, desequilibrios, volumen estimado y confluencias técnicas dentro de una única herramienta para TradingView.</p>
      <div class="pf-actions">${getButton()}${pageBtn('guide',icon('guide')+'Cómo utilizar el indicador','secondary pf-how')}
      ${pageBtn('modules','Explorar funcionalidades '+icon('arrow'),'pf-text-btn')}</div>
    </div>
    <div class="pf-figure" id="pfHeroPlot"></div>
  </section>
  <section class="pf-sim" aria-labelledby="pfSimTitle">
    <div class="pf-bar"><div class="pf-title"><h3 id="pfSimTitle">Simulador de mercado</h3><span class="pf-demo">Simulación educativa</span>
      <button class="pf-text-btn" data-layout aria-controls="pfScenario"></button></div>
    ${choices('scenario',states,state.scenario,'Escenario de mercado',true)}</div>
    <div id="pfScenario" aria-live="polite" aria-atomic="true"></div>
  </section>`;
}
const pair=(label,value,cls='')=>`<div class="pf-pair"><span>${label}</span><b class="${cls}">${value}</b></div>`;
const metricTitle=(i,t)=>`<h4>${icon(i)}${t}</h4>`;
function indicatorPanel(s) {
  const row=(name,value,tone='')=>`<tr><th scope="row">${name}</th><td class="${tone}">${value}</td></tr>`;
  const group=(name,value)=>`<tr class="pf-band"><th>${name}</th><td>${value}</td></tr>`;
  const net=(name,value)=>row(name,delta(value),value>=0?'pf-tone-0':'pf-tone-1');
  return `<div class="pf-replica pf-box">
    <div class="pf-replica-chart">${heroChart(s.index)}</div>
    <table aria-label="Réplica educativa del panel de Neo Trading Lab PRO"><tbody>
      ${group('Neo Trading Lab PRO','V2.0 ADV')}
      ${row('Activo',s.asset)}${row('Sesión',s.session,'pf-tone-2')}
      ${group('Trend Engine','EMA 9/21')}
      ${frames.map((t,i)=>row(t,bias[s.trends[i]].toUpperCase(),'pf-tone-'+s.trends[i])).join('')}
      ${group('Order Flow','Estimado')}
      ${row('Compradores',fmt(s.buyers)+'%','pf-tone-0')}${row('Vendedores',fmt(s.sellers)+'%','pf-tone-1')}
      ${net('Delta',s.delta)}${net('CVD diario',s.cvd)}${row('Volumen relativo',fmt(s.relative)+'×')}
      ${group('Market Structure','SMC')}
      ${row('Última ruptura',s.structure)}${row('Último barrido',s.sweep)}
      ${row('Precio vs. VWAP',s.vwap,'pf-violet')}${row('FVG · calidad',s.fvg)}${row('OB · calidad',s.block)}
      ${group('Neo Score','0 a 100')}
      ${row('LONG',s.long,'pf-tone-0')}${row('SHORT',s.short,'pf-tone-1')}${row('Sesgo',s.label,'pf-tone-'+s.index)}
    </tbody></table>
  </div>`;
}
function updateScenario() {
  const s=scenarios[state.scenario];
  root.querySelectorAll('[data-scenario]').forEach((el,i)=>el.setAttribute('aria-pressed',String(i===state.scenario)));
  root.querySelector('[data-layout]').innerHTML=state.replica?icon('back')+'Volver al resumen':icon('home')+'Ver panel del indicador';
  root.querySelector('.pf-hero').hidden=state.replica;
  root.querySelector('#pfHeroPlot').innerHTML=state.replica?'':heroChart(s.index);
  const content=state.replica?indicatorPanel(s):`<div class="pf-sim-grid">
    <article class="pf-box pf-tech">
      ${metricTitle('trend','Tendencia · EMA 9 / 21')}
      <div class="pf-instrument"><strong>${s.asset}</strong><span>${icon('clock')}${s.session}</span></div>
      <div class="pf-frames">${frames.map((t,i)=>`<div><b>${t}</b><span class="pf-tone-${s.trends[i]}">${icon(dir(s.trends[i]))}${bias[s.trends[i]]}</span></div>`).join('')}</div>
    </article>
    <article class="pf-box pf-flow">
      ${metricTitle('volume','Presión estimada')}
      <div class="pf-split"><span>Compradores <b class="pf-tone-0">${fmt(s.buyers)}%</b></span><span>Vendedores <b class="pf-tone-1">${fmt(s.sellers)}%</b></span></div>
      <div class="pf-meter split"><i style="width:${s.buyers}%"></i></div>
      ${pair('Delta',delta(s.delta),s.delta>=0?'pf-tone-0':'pf-tone-1')}
      ${pair('Cumulative Delta diario',delta(s.cvd),s.cvd>=0?'pf-tone-0':'pf-tone-1')}
      ${pair('Volumen relativo',fmt(s.relative)+'×')}
    </article>
    <article class="pf-box pf-levels">
      ${metricTitle('structure','Estructura y zonas')}
      ${pair('Última ruptura',s.structure)}${pair('Último barrido',s.sweep)}
      ${pair('Precio vs. VWAP',s.vwap,'pf-violet')}
      ${pair('FVG cercano · calidad',s.fvg)}${pair('OB cercano · calidad',s.block)}
    </article>
    <article class="pf-box pf-scores">
      ${metricTitle('score','Confluencia · 0 a 100')}
      ${[s.long,s.short].map((n,i)=>`<div class="pf-tone-${i}">${pair(i?'Neo Score SHORT':'Neo Score LONG',n)}<div class="pf-meter"><i style="width:${n}%"></i></div></div>`).join('')}
      ${pair('Sesgo del mercado',icon(dir(s.index))+s.label,'pf-bias pf-tone-'+s.index)}
    </article>
    </div>`;
  root.querySelector('#pfScenario').innerHTML=content+
    `<p class="pf-sim-note">${icon('info')}<span><b>Escenario ficticio.</b> ${s.note}</span><span>Sin cotizaciones en directo</span></p>`;
}

function engines(){
  return header('Arquitectura de análisis','Nueve motores, una lectura','Explora qué mide cada módulo. Abre sus ejemplos para comparar el contexto, las zonas y la reacción del precio.')+
    `<div class="pf-engines">${modules.map(([ic,name,description,target],i)=>`<button class="pf-box pf-engine" data-engine="${target}">
      <span class="pf-icon">${icon(ic)}</span><small>0${i+1}</small><strong>${name}${icon('arrow')}</strong>
      <span>${description}</span></button>`).join('')}</div>`;
}
function guide(){
  const {topic,down,step}=state;
  const [key,title,,desc]=topics.find(t=>t[0]===topic);
  const steps=lessonText(key,down);
  const number=Number(down);
  const options=key==='rvol'?['Superior a la media','Inferior a la media']:key==='sweep'?['Barrido SSL','Barrido BSL']:['Alcista','Bajista'];
  const plot=['rvol','score','delta'].includes(key)?flowLesson(key,down,step):candleLesson(key,down,step);
  return header('Guía visual','Cómo utilizar el indicador','Elige un concepto y recorre el ejemplo. Cada gráfico muestra una secuencia ilustrativa sin precios reales.')+
   `<div class="pf-lesson">
    <div class="pf-index" role="group" aria-label="Conceptos">${topics.map(([id,n,t],i)=>`<button data-topic="${id}" aria-pressed="${id===key}" title="${n}"><span>0${i+1}</span>${t}${icon('arrow')}</button>`).join('')}</div>
    <article class="pf-box pf-lesson-card">
      <div class="pf-bar"><h3>${title}</h3>${choices('direction',options,number,'Tipo de ejemplo',key!=='rvol')}</div>
      <p>${desc}</p>
      <div class="pf-learning">
        <div class="pf-chart"><span class="pf-demo">Ejemplo educativo</span>${plot}</div>
        <div class="pf-caption" aria-live="polite"><b>0${step+1}</b><span>${steps[step]}</span></div>
        <div class="pf-steps" role="group" aria-label="Pasos del ejemplo">${steps.map((text,n)=>`<button aria-label="Paso ${n+1}" aria-describedby="pfText${n}" data-step="${n}" aria-pressed="${step===n}"><b>${n+1}</b><span id="pfText${n}">${text}</span></button>`).join('')}</div>
        <button class="secondary pf-prev" data-step="${step-1}" ${step===0?'disabled':''}>${icon('back')}Anterior</button>
        <button class="secondary pf-next" data-step="${step===2?0:step+1}">${step===2?'Repetir':'Siguiente'}${icon(step===2?'reset':'arrow')}</button>
      </div>
    </article></div>`;
}

function method() {
  const {phase,bear}=state;
  const [tf,title,kind,desc]=phases[phase];
  const sample=examples[Number(bear)];
  return header('H4 → M15 → M1','Metodología Neo Trading Lab','De la estructura general al detalle. Cambia de escenario y recorre las cuatro fases.')+
    `<div class="pf-phases" role="group" aria-label="Fases del método">${phases.map(([period,name],i)=>`<button data-phase="${i}" aria-pressed="${i===phase}"><span>0${i+1} · ${period}</span>${name}${i<3?icon('arrow'):''}</button>`).join('')}</div>
    <div class="pf-box pf-method">
      <div class="pf-chart"><span class="pf-demo">Ejemplo educativo · ${tf}</span>${candleLesson(kind,bear,2,'FASE '+(phase+1)+' / 4')}</div>
      <article>${choices('methodcase',['Alcista','Bajista'],Number(bear),'Ejemplo de contexto',true)}
      <h3>${title} · ${tf}</h3><p>${desc}</p>
      <div class="pf-observe pf-tone-${Number(bear)}">${icon(dir(Number(bear)))}<span>${sample[phase]}</span></div>
      <div class="pf-invalid"><strong>Invalidación</strong><p>${sample[4]}</p></div>
      ${phase===3?pageBtn('check','Abrir checklist '+icon('arrow'),'primary pf-cta'):`<button class="secondary" data-phase="${phase+1}">Siguiente fase ${icon('arrow')}</button>`}
      </article>
    </div>`;
}
function review(){
  return header('Revisión personal','Checklist de análisis','Marca cada condición que hayas revisado. Tu avance se guarda solo en este navegador.')+
    `<div class="pf-review"><div class="pf-box pf-list">${checklist.map((line,i)=>`<label>
    <input type="checkbox" data-item="${i}" ${state.checks[i]?'checked':''}><span>${line}</span><small>0${i+1}</small></label>`).join('')}</div>
    <article class="pf-box pf-progress">
      <span class="pf-icon">${icon('shield')}</span>
      <div class="pf-count" aria-live="polite"></div>
      <progress value="${nDone()}" max="7" aria-label="Condiciones completadas"></progress>
      <p>Completar la lista documenta tu revisión. No genera una señal de compra ni de venta.</p>
      <button class="secondary" data-reset>${icon('reset')}Reiniciar checklist</button>
      <small id="pfLocalStatus" role="status"></small>
    </article></div>`;
}
function progress(save=false){
  const count=nDone();
  root.querySelector('.pf-count').innerHTML=`<strong>${count}<span> / 7</span></strong><p>${count===7?'Revisión completada':'Condiciones completadas'}</p>`;
  root.querySelector('progress').value=count;
  root.querySelector('[data-reset]').disabled=!count;
  root.querySelector('#pfCount').textContent=count+'/7';
  if(save && !persist('checklist',state.checks.map(Number).join(''))) root.querySelector('#pfLocalStatus').textContent='El navegador solo permite conservar el progreso en esta sesión.';
}
function access() {
  return header('Centro de acceso','Neo Trading Lab PRO · Advanced Edition','Consulta la versión, la configuración inicial y el acceso a la publicación en TradingView.')+
    `<div class="pf-access">
      <article class="pf-box pf-release">
        <span class="pf-icon">${icon('gap')}</span>
        <div class="pf-eyebrow">BrayamPips</div><h3>V2.0 <span>Advanced Edition</span></h3>
        <p>${state.url?'Enlace configurado. Se abrirá TradingView en una pestaña independiente.':'Enlace de publicación pendiente. Añade la URL oficial cuando esté disponible.'}</p>
        ${getButton()}
        <details id="pfSetup" ${state.url?'':'open'}><summary>Configurar enlace oficial</summary>
          <div class="pf-url"><label for="pfLink">URL del indicador en TradingView</label>
          <input id="pfLink" type="url" autocomplete="off" placeholder="https://es.tradingview.com/script/…" aria-describedby="pfLinkNote">
          <small id="pfLinkNote">Los cambios solo se guardan en este navegador. No introduzcas credenciales.</small>
          <div class="pf-actions"><button class="secondary" data-save-url>Guardar enlace</button>
          ${state.url!==publicationURL(OFFICIAL_URL)?'<button class="pf-text-btn" data-remove-url>Restaurar enlace oficial</button>':''}</div></div>
        </details><p id="pfFeedback" role="status"></p>
      </article>
      <article class="pf-box pf-instructions">
        <h3>Instalación en TradingView</h3>
        <ol><li>Abre el enlace de la publicación privada <b>PIPSFOREVER PRO v2.0 — Advanced</b>. El perfil de TradingView es Brayam596 y el desarrollador es BrayamPips.</li>
        <li>Inicia sesión en TradingView si te lo solicita. Pulsa <b>Utilizar en el gráfico</b> en la publicación.</li>
        <li>Para recuperarlo después, pulsa <b>Añadir a favoritos</b> y búscalo en Indicadores → Favoritos.</li>
        <li>Comprueba que el gráfico de TradingView muestre <b>PF PRO V2</b>. La vista integrada de Neo Trading Lab es independiente de tu cuenta personal.</li></ol>
        <details open><summary>Configuración inicial sugerida</summary>
        <p>Empieza con el panel de tendencias y las EMA 9 y 21. Revisa H4, identifica zonas en M15 y estudia la estructura en M1. Añade VWAP y volumen por separado. Conserva los filtros predeterminados hasta entender cómo cambia cada lectura.</p></details>
        <details><summary>Actualizaciones · V2.0</summary>
        <p>Versión inicial documentada, Advanced Edition de BrayamPips. Incluye nueve motores de análisis, seis temporalidades, estimaciones de volumen y puntuaciones LONG y SHORT.</p>
        <p>Este registro es local. Consulta las notas del autor en la publicación de TradingView.</p></details>
      </article>
    </div>`;
}
const views={home,modules:engines,guide,method,check:review,access};
nav.innerHTML=screens.map(([id,text])=>`<button data-page="${id}">${icon(id)}${text}${id==='check'?'<span id="pfCount">'+nDone()+'/7</span>':''}</button>`).join('');
function render(page=state.page,restore=''){
  const changed=state.page!==page;
  state.page=page;
  if(page==='home') state.replica=false;
  for (const btn of nav.children) {
    if (btn.dataset.page===page) btn.setAttribute('aria-current','page');
    else btn.removeAttribute('aria-current');
  }
  body.innerHTML=views[page]();
  if(page==='home') updateScenario();
  if(page==='check') progress();
  if(page==='access') root.querySelector('#pfLink').value=state.url;
  if(state.url) for (const link of root.querySelectorAll('.pf-publish')) link.href=state.url;
  if(changed) {
    window.scrollTo(0,0);
    const heading=body.querySelector('h2');
    heading.tabIndex=-1;
    heading.focus({preventScroll:true});
  }
  if(restore) body.querySelector(restore)?.focus({preventScroll:true});
}
function setLink(clear) {
  const field=root.querySelector('#pfLink');
  const url=clear?'':publicationURL(field.value);
  if(!clear&&!url){
    field.setAttribute('aria-invalid','true');
    root.querySelector('#pfFeedback').textContent='Usa un enlace HTTPS de TradingView con la ruta /script/ y el identificador de la publicación.';
    field.focus();
    return;
  }
  state.url=url || publicationURL(OFFICIAL_URL);
  const saved=persist('link',url===publicationURL(OFFICIAL_URL)?'':url);
  render('access');
  root.querySelector('#pfSetup').open=true;
  root.querySelector('#pfFeedback').textContent=saved?(clear?'Enlace oficial restaurado.':'Enlace guardado en este navegador.'):'Cambio disponible solo en esta sesión.';
  root.querySelector('#pfLink').focus({preventScroll:true});
}
root.addEventListener('change',e=>{
  if(!e.target.matches('[data-item]')) return;
  state.checks[Number(e.target.dataset.item)]=e.target.checked;
  progress(true);
});
root.addEventListener('keydown',e=>{
  if(e.target.id==='pfLink' && e.key==='Enter'){e.preventDefault();setLink(false);}
});
root.addEventListener('click',e=>{
  const btn=e.target.closest('button');
  if(!btn) return;
  const d=btn.dataset;
  if('get' in d){
    render('access');
    const field=root.querySelector('#pfLink');
    field.focus();
    root.querySelector('#pfFeedback').textContent='Añade el enlace oficial para habilitar el acceso en TradingView.';
  } else if(d.page) render(d.page);
  else if('layout' in d){state.replica=!state.replica;updateScenario();window.scrollTo(0,0);}
  else if(d.scenario!==undefined){state.scenario=Number(d.scenario);updateScenario();}
  else if(d.engine){
    if(d.engine==='method') render('method');
    else if(d.engine==='home'){render('home');root.querySelector('.pf-sim').scrollIntoView({block:'nearest'});}
    else {state.topic=d.engine;state.step=0;render('guide');}
  } else if(d.topic){state.topic=d.topic;state.step=0;render('guide','[data-topic="'+d.topic+'"]');}
  else if(d.direction!==undefined){state.down=Boolean(Number(d.direction));render('guide','[data-direction="'+d.direction+'"]');}
  else if(d.step!==undefined){
    state.step=Number(d.step);
    render('guide','[data-step][aria-pressed="true"]');
  } else if(d.phase!==undefined){state.phase=Number(d.phase);render('method','[data-phase="'+d.phase+'"]');}
  else if(d.methodcase!==undefined){state.bear=Boolean(Number(d.methodcase));render('method','[data-methodcase="'+d.methodcase+'"]');}
  else if('reset' in d){
    state.checks.fill(false);
    root.querySelectorAll('[data-item]').forEach(el=>el.checked=false);
    progress(true);
    root.querySelector('[data-item]').focus({preventScroll:true});
  } else if('saveUrl' in d) setLink(false);
  else if('removeUrl' in d) setLink(true);
});
render();
