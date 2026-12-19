'use strict';
const q=(s,r=document)=>r.querySelector(s);
const qa=(s,r=document)=>[...r.querySelectorAll(s)];
const money=(n,d=2)=>Number.isFinite(Number(n))?new Intl.NumberFormat('es-ES',{maximumFractionDigits:d}).format(Number(n)):'—';

qa('[data-go]').forEach(b=>b.addEventListener('click',()=>q('[data-view="'+b.dataset.go+'"]')?.click()));

async function gold(){
  try{
    const r=await fetch('https://xaus.com/api/v1/spot?compact=1',{cache:'no-store'});
    if(!r.ok)throw Error(r.status);
    const x=await r.json();
    const price=Number(x.price??x.gold?.price??x.spot??x.usd);
    const row=q('#marketQuotes .quote-row');
    if(Number.isFinite(price)){q('strong',row).textContent='$ '+money(price,2);q('em',row).textContent='Spot';}
  }catch(e){}
}
async function crypto(){
  try{
    const r=await fetch('https://api.binance.com/api/v3/ticker/24hr?symbol=BTCUSDT',{cache:'no-store'});
    if(!r.ok)throw Error(r.status); const x=await r.json();
    const row=qa('#marketQuotes .quote-row')[3], ch=Number(x.priceChangePercent);
    q('strong',row).textContent='$ '+money(x.lastPrice,2);
    q('em',row).textContent=(ch>=0?'+':'')+money(ch,2)+' %';
  }catch(e){}
}
async function news(){
  try{
    const u='https://news.google.com/rss/search?q=when:24h+(gold+OR+nasdaq+OR+forex+OR+bitcoin)+markets&hl=es&gl=ES&ceid=ES:es';
    const proxy='https://api.rss2json.com/v1/api.json?rss_url='+encodeURIComponent(u);
    const r=await fetch(proxy,{cache:'no-store'}); if(!r.ok)throw Error(r.status); const x=await r.json();
    if(!Array.isArray(x.items)||!x.items.length)throw Error('empty');
    const box=q('#marketNews'); box.replaceChildren(...x.items.slice(0,6).map(n=>{
      const a=document.createElement('article');a.className='news-item';
      const link=document.createElement('a');link.href=n.link;link.target='_blank';link.rel='noopener noreferrer';link.textContent=n.title;
      const small=document.createElement('small');small.textContent=new Date(n.pubDate).toLocaleString('es-ES',{dateStyle:'short',timeStyle:'short'});
      a.append(link,small);return a;
    }));
  }catch(e){}
}
async function accounts(){
  const cloud=window.pfCloud;if(!cloud?.rest)return;
  try{
    const rows=await cloud.rest('pf_accounts?select=*&order=created_at.asc');
    const box=q('#accountDashboard'); if(!Array.isArray(rows)||!rows.length)return;
    box.replaceChildren(...rows.map(a=>{const el=document.createElement('article');el.className='j-card';
      const h=document.createElement('h3');h.textContent=a.label||a.broker||'Cuenta';
      const bal=document.createElement('strong');bal.textContent=a.balance==null?'Balance —':'Balance '+money(a.balance,a.digits??2)+' '+(a.currency||'');
      const meta=document.createElement('p');meta.className='muted';meta.textContent=(a.broker||'Broker')+' · '+(a.kind||'Cuenta')+(a.synced_at?' · '+new Date(a.synced_at).toLocaleString('es-ES'):' · Sin sincronizar');
      el.append(h,bal,meta);return el;}));
  }catch(e){}
}
Promise.allSettled([gold(),crypto(),news(),accounts()]).finally(()=>{const u=q('#marketUpdated');if(u)u.textContent='Actualizado '+new Date().toLocaleTimeString('es-ES',{hour:'2-digit',minute:'2-digit'});});
setInterval(()=>{gold();crypto();},60000);
