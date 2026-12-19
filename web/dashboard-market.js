'use strict';
const q=(s,r=document)=>r.querySelector(s), qa=(s,r=document)=>[...r.querySelectorAll(s)];
const fmt=(n,d=2)=>Number.isFinite(Number(n))?new Intl.NumberFormat('es-ES',{minimumFractionDigits:d,maximumFractionDigits:d}).format(Number(n)):'—';
const symbols=[
  {label:'XAUUSD',api:'XAUUSD',digits:2},
  {label:'NASDAQ',api:'NAS100',fallback:['USTEC','US100','NAS100USD'],digits:2},
  {label:'EURUSD',api:'EURUSD',digits:5},
  {label:'BTCUSD',api:'BTCUSD',fallback:['BTCUSDT'],digits:2}
];
qa('[data-go]').forEach(b=>b.addEventListener('click',()=>q('[data-view="'+b.dataset.go+'"]')?.click()));
function paint(row,x,s){
  const bid=Number(x.bid),ask=Number(x.ask),mid=Number(x.mid??((bid+ask)/2)),change=Number(x.dayDiffPercent??x.changePercent??x.percentChange);
  if(!Number.isFinite(mid))throw Error('precio no disponible');
  q('strong',row).textContent=fmt(mid,s.digits);
  const e=q('em',row); e.textContent=Number.isFinite(change)?(change>=0?'+':'')+fmt(change,2)+' %':'LIVE';
  e.classList.toggle('up',Number.isFinite(change)&&change>=0);e.classList.toggle('down',Number.isFinite(change)&&change<0);
}
async function tick(name){const r=await fetch('https://biquote.io/api/'+encodeURIComponent(name),{cache:'no-store'});if(!r.ok)throw Error(r.status);return r.json()}
async function market(){
  const rows=qa('#marketQuotes .quote-row');
  await Promise.allSettled(symbols.map(async(s,i)=>{
    const names=[s.api,...(s.fallback||[])]; let last;
    for(const name of names){try{const x=await tick(name);paint(rows[i],x,s);return}catch(e){last=e}}
    q('strong',rows[i]).textContent='—';q('em',rows[i]).textContent='Sin feed';
    throw last;
  }));
  const u=q('#marketUpdated');if(u)u.textContent='En vivo · '+new Date().toLocaleTimeString('es-ES',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
}
async function news(){
  try{
    const r=await fetch('https://biquote.io/api/news/market',{cache:'no-store'});if(!r.ok)throw Error(r.status);const data=await r.json();
    const items=Array.isArray(data)?data:(data.items||data.news||[]);
    if(!items.length)throw Error('empty');
    q('#marketNews').replaceChildren(...items.slice(0,7).map(n=>{const a=document.createElement('article');a.className='news-item';
      const link=document.createElement(n.url||n.link?'a':'span');link.textContent=n.title||n.headline||'Actualización de mercado';
      if(link.tagName==='A'){link.href=n.url||n.link;link.target='_blank';link.rel='noopener noreferrer'}
      const sm=document.createElement('small');sm.textContent=[n.source,n.publishedAt||n.pubDate||n.time].filter(Boolean).join(' · ');
      a.append(link,sm);return a;}));
  }catch(e){const box=q('#marketNews');if(box)box.innerHTML='<p class="muted">Noticias temporalmente no disponibles. Los precios siguen actualizándose.</p>'}
}
async function accounts(){
 const cloud=window.pfCloud;if(!cloud?.rest)return;
 try{const rows=await cloud.rest('pf_accounts?select=*&order=created_at.asc'),box=q('#accountDashboard');if(!Array.isArray(rows)||!rows.length)return;
 box.replaceChildren(...rows.map(a=>{const el=document.createElement('article');el.className='j-card';const h=document.createElement('h3');h.textContent=a.label||a.broker||'Cuenta';
 const bal=document.createElement('strong');bal.textContent=a.balance==null?'Balance —':'Balance '+fmt(a.balance,a.digits??2)+' '+(a.currency||'');
 const meta=document.createElement('p');meta.className='muted';meta.textContent=(a.broker||'Broker')+' · '+(a.kind||'Cuenta')+(a.synced_at?' · '+new Date(a.synced_at).toLocaleString('es-ES'):' · Sin sincronizar');el.append(h,bal,meta);return el;}));
 }catch(e){}
}
market();news();accounts();
setInterval(market,5000);setInterval(news,300000);
