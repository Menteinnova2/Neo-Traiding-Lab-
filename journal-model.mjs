// Todos los instantes de las operaciones vienen en milisegundos del reloj de MT5.
export const tradeDate=ms=>new Date(ms).toISOString().slice(0,10);
export const tradeTime=ms=>new Date(ms).toISOString().slice(11,19);
export const sessions=['Asia','Londres','Nueva York','Fuera de sesión'];
export function sessionFor(ms){
  const hour=new Date(ms).getUTCHours();
  return sessions[hour<8?0:hour<14?1:hour<22?2:3];
}
export function duration(ms){
  const n=Math.floor(ms/1000);
  if(n<60)return n+' s';
  if(n<3600)return Math.floor(n/60)+' min '+n%60+' s';
  return (n>=86400?Math.floor(n/86400)+' d ':'')+Math.floor(n%86400/3600)+' h '+Math.floor(n%3600/60)+' min';
}
export function risks(t,amount){
  const side=t.side==='LONG'?1:-1;
  const distance=t.sl?side*(t.entry-t.sl):0;
  const target=t.tp?side*(t.tp-t.entry):0;
  return {planned:target>0&&distance>0?target/distance:null,
    priceR:distance>0?side*(t.exit-t.entry)/distance:null,
    netR:Number.isFinite(amount)&&amount>0?t.net/amount:null};
}
export function withReview(t,r={}){
  return {...t,session:r.session||sessionFor(t.opened),plan:r.plan||'',emotion:r.emotion||'',
    setup:r.setup||'',reviewed:!!r.reviewed,risk:r.risk||null,hasPhoto:!!r.hasPhoto,
    ...risks(t,r.risk)};
}
export function filterTrades(list,{symbol,session,period,outcome,from,to},today){
  let start=from, end=to;
  if(period!=='range'){
    start=period==='all'?'':tradeDate(Date.parse(today+'T00:00:00Z')-(Number(period)-1)*86400000);
    end='';
  }
  return list.filter(t=>{
    const d=tradeDate(t.closed);
    return (!symbol||symbol===t.symbol)&&(!session||session===t.session)&&
      (!start||d>=start)&&(!end||d<=end)&&(!outcome||
        outcome==='pending'&&!t.reviewed||outcome==='positive'&&t.net>0||
        outcome==='negative'&&t.net<0||outcome==='flat'&&t.net===0);
  });
}
export function summarize(list,digits=2){
  let plus=0,minus=0,wins=0,losses=0,kept=0,known=0;
  const scale=10**digits;
  const cumulative=[0];
  for(const t of [...list].sort((a,b)=>a.closed-b.closed)){
    const cents=Math.round(t.net*scale);
    if(cents>0){wins++;plus+=cents}
    if(cents<0){losses++;minus-=cents}
    if(t.plan){known++;if(t.plan==='Sí')kept++}
    cumulative.push((plus-minus)/scale);
  }
  return {count:list.length,wins,losses,flat:list.length-wins-losses,net:(plus-minus)/scale,
    rate:list.length?100*wins/list.length:null,factor:minus?plus/minus:null,
    kept,known,cumulative};
}
export function breakdown(trades,dim,digits){
  const grouped=new Map();
  for(const t of trades){
    const label=dim==='hour'?tradeTime(t.opened).slice(0,2)+' h':t[dim]||'Sin anotar';
    if(!grouped.has(label))grouped.set(label,[]);
    grouped.get(label).push(t);
  }
  return [...grouped].map(([label,rows])=>({label,...summarize(rows,digits)}))
    .sort((a,b)=>dim==='hour'?a.label.localeCompare(b.label):b.count-a.count);
}
export function comparisons(items,digits){
  return ['hour','session','setup','emotion','plan'].map(dim=>{
    const groups=breakdown(items,dim,digits).filter(g=>g.label!=='Sin anotar');
    const measured=groups.filter(g=>g.count>=5).sort((a,b)=>b.net/b.count-a.net/a.count);
    return {dim,total:groups.reduce((sum,g)=>sum+g.count,0),best:measured.length>=2?measured[0]:null,
      worst:measured.length>=2?measured.at(-1):null,
      deviations:dim==='plan'?groups.find(g=>g.label==='No'):null};
  });
}

// Fechas de cierre del reloj de MT5. No se aplica el huso del navegador.
export function calendarShift(iso,unit,step){
  const [year,month,day]=iso.split('-').map(Number);
  if(unit==='day')return tradeDate(Date.UTC(year,month-1,day+step));
  const m=month-1+(unit==='year'?12:1)*step;
  const last=new Date(Date.UTC(year,m+1,0)).getUTCDate();
  return tradeDate(Date.UTC(year,m,Math.min(day,last)));
}
export function calendarSlots(iso,unit){
  const [year,month]=iso.split('-').map(Number);
  if(unit==='year')return Array.from({length:12},(_,i)=>tradeDate(Date.UTC(year,i,1)).slice(0,7));
  if(unit==='day')return [iso];
  const start=new Date(Date.UTC(year,month-1,1)).getUTCDay();
  const count=new Date(Date.UTC(year,month,0)).getUTCDate();
  return Array.from({length:Math.ceil((start+count)/7)*7},(_,i)=>
    i>=start&&i<start+count?tradeDate(Date.UTC(year,month-1,i-start+1)):null);
}
export function calendarBook(data,symbol=''){
  const groups=new Map();
  const scale=10**data.digits;
  const blank=()=>({count:0,cents:0,wins:0,losses:0,flat:0,daysUp:0,daysDown:0,daysEven:0,rows:[]});
  for(const t of data.trades){
    if(symbol&&symbol!==t.symbol)continue;
    const iso=tradeDate(t.closed);
    const cents=Math.round(t.net*scale);
    for(const key of [iso,iso.slice(0,7),iso.slice(0,4)]){
      if(!groups.has(key))groups.set(key,blank());
      const g=groups.get(key);
      g.count++;g.cents+=cents;
      g[cents>0?'wins':cents<0?'losses':'flat']++;
      if(key===iso)g.rows.push(t);
    }
  }
  for(const [iso,g] of groups){
    if(iso.length!==10)continue;
    const field=g.cents>0?'daysUp':g.cents<0?'daysDown':'daysEven';
    for(const key of [iso,iso.slice(0,7),iso.slice(0,4)])groups.get(key)[field]++;
  }
  return key=>{
    const g=groups.get(key)||blank();
    const p=data.performance?.periods?.[key];
    const rate=symbol?p?.assets?.[symbol]:p?.all;
    return {...g,net:g.cents/scale,rate:g.count&&!data.incomplete&&!data.skipped&&Number.isFinite(rate)?rate:null,
      hit:g.count?100*g.wins/g.count:null,
      state:!g.count?'idle':g.cents>0?'gain':g.cents<0?'loss':'even'};
  };
}
