// SVG autónomos. Las unidades y los recorridos son exclusivamente ilustrativos.
const mint='#37e6ae', red='#ff647e', amber='#ffd16a', purple='#b28aff', blue='#5eabff', gray='#afbdd0';
const color = sign => sign>0 ? mint : sign<0 ? red : amber;
const signed = n => (n>0?'+':'')+n;
const line = (x,y,x2,y2,c,d='',w=1) => `<path d="M${x} ${y}L${x2} ${y2}" stroke="${c}" stroke-width="${w}" stroke-dasharray="${d}" fill="none"/>`;
const rect = (x,y,w,h,c,r=0,a=1) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${c}" fill-opacity="${a}"/>`;
const label = (x,y,txt,c='#b9c9e6',size=13,align='start') => `<text x="${x}" y="${y}" fill="${c}" font-size="${size}" text-anchor="${align}" font-weight="600">${txt}</text>`;
const path = (pts,c,w=2) => `<polyline points="${pts.map(p=>p.join(',')).join(' ')}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"/>`;
const dot = (x,y,c,r=4) => `<circle cx="${x}" cy="${y}" r="${r+5}" fill="${c}" opacity=".16"/><circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;
function svg(content,title,hero=false) {
  const height = hero ? 258 : 304;
  return `<svg class="pf-plot" viewBox="0 0 568 ${height}" role="img" aria-label="Ejemplo educativo. ${title}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <pattern id="pf-grid" width="47" height="38" patternUnits="userSpaceOnUse"><path d="M47 0H0V38" stroke="#8290cb" opacity=".16" fill="none"/></pattern>
    <linearGradient id="pf-fade" x2="0" y2="1"><stop stop-color="#b48bff" stop-opacity=".24"/><stop offset="1" stop-color="#7853ff" stop-opacity="0"/></linearGradient>
  </defs>${rect(0,0,568,height,'url(#pf-grid)')}${content}</svg>`;
}

const closes = {
  fvg:[30,34,32,36,33,38,44,40,46,74,78,83,80,72,65,68,77,83],
  ob:[44,50,54,49,53,60,54,49,44,55,68,77,72,66,59,51,56,66],
  bos:[25,31,38,41,38,35,39,45,54,60,56,51,48,53,58,68,74,70,80],
  choch:[88,81,73,69,76,80,72,65,57,60,66,63,54,49,56,61,72,77,74],
  sweep:[63,58,57,50,43,47,51,58,63,56,52,48,46,50,60,65,61,68],
  vwap:[60,64,59,53,49,54,48,45,51,57,64,71,68,65,62,69,77,73,79],
  hero:[26,31,35,31,28,25,32,37,44,39,36,40,46,51,49,44,41,45,52,57,53,48,45,41,47,53,69,72,77,79,75,71,74,67,62,63,70,77,82,80,88,93,89,85,91,97,102,98,104],
  range:[53,56,61,57,53,50,47,44,49,53,55,59,63,60,54,51,48,49,55,57,62,58,50,46,43,47,56,62,56,51,48,45,47,49,54,58,63,61,55,56,53,47,49,55,58,56,52,50,53]
};
export function candles(type,down=false) {
  return closes[type].map((c,i,all) => {
    const o = i ? all[i-1] : c-3;
    const spread = ['hero','range'].includes(type) ? 1+i*7%4 : 2;
    const h = Math.max(o,c)+spread, l=type==='sweep' && i===12 ? 33 : Math.min(o,c)-spread;
    const v = 12+i*11%24;
    return down ? {o:120-o,h:120-l,l:120-h,c:120-c,v} : {o,h,l,c,v};
  });
}
export function weighted(bars) {
  let total=0, vol=0;
  return bars.map(b=>{vol+=b.v;total+=b.v*(b.h+b.l+b.c)/3;return total/vol;});
}
function paint(bars,x,y,width,hero=false) {
  return bars.map((b,i)=>{
    const col = color(b.c-b.o), hi = Math.min(y(b.c),y(b.o));
    return `<g>${line(x(i),y(b.h),x(i),y(b.l),col,'',hero?1.2:1.55)}${rect(x(i)-width/2,hi,width,Math.max(1.7,Math.abs(y(b.c)-y(b.o))),col,1.15)}</g>`;
  }).join('');
}
function strip(x1,x2,ya,yb,c,name) {
  const top=Math.min(ya,yb),h=Math.abs(ya-yb);
  return rect(x1,top,x2-x1,h,c,2,.15)+line(x1,top,x2,top,c,'5 4')+line(x1,top+h,x2,top+h,c,'5 4')+label(x2-8,top+h/2+4,name,c,12,'end');
}
function average(bars,x,y) {
  const pts=weighted(bars).map((v,i)=>[x(i),y(v)]);
  return path(pts,purple+'22',8)+path(pts,purple,2.4);
}
export function heroChart(index) {
  const down=index===1, range=index===2, bars=candles(range?'range':'hero',down);
  const x=i=>13+10.6*i,y=v=>range ? 135-(v-53)*5 : 246-v*2.08;
  const last=bars.at(-1), c=range?amber:down?red:mint, end=y(last.c), pivot=y(down?bars[19].l:bars[19].h);
  let body=rect(0,0,568,258,'url(#pf-grid)',0,.25);
  if (!range) {
    body+=strip(x(23)-4,554,y(bars[23].h),y(bars[23].l),down?red:blue,down?'OB −':'OB +');
    body+=strip(x(25),554,y(down?bars[25].l:bars[25].h),y(down?bars[27].h:bars[27].l),gray,'FVG');
    body+=line(x(19),pivot,x(26),pivot,c,'4 3',1.3)+label(x(20),pivot+(down?17:-7),'BOS',c,12);
  } else {
    body+=line(8,y(66),554,y(66),amber,'5 5')+line(8,y(40),554,y(40),amber,'5 5')+label(552,y(66)-6,'Rango',amber,12,'end');
  }
  body+=paint(bars,x,y,6,true)+average(bars,x,y)+dot(x(48)+4,end,c);
  body+=line(x(48)+5,end,560,end,c,'3 4')+label(14,22,'M15   /   EJEMPLO EDUCATIVO','#aeb6d9',11);
  return svg(body,'Velas de ejemplo y VWAP violeta',true);
}

const milestones = {fvg:[8,10,14],ob:[8,10,15],bos:[9,12,15],choch:[10,13,16],sweep:[4,12,13],vwap:[6,9,18]};
export function candleLesson(type,down,step=2,caption='PASO '+(step+1)+' / 3') {
  const all=candles(type,down), limit=milestones[type][step];
  const bars=all.slice(0,limit+1);
  const y=v=>282-(v-16)*2.65, x=i=>21+i*26, c=down?red:mint;
  const extremum=(i,high=true)=>all[i][down===high?'l':'h'];
  let body='';
  const level=(i,high,name,until=limit)=>{
    const yy=y(extremum(i,high));
    return line(x(i),yy,x(until)+14,yy,c,'5 4',1.5)+label(x(i)+10,yy+((high!==down)?-9:19),name,c,14);
  };
  if(type==='fvg'){
    const a=extremum(8),b=extremum(10,false);
    if(step===0) body+=level(8,true,down?'Mínimo 1':'Máximo 1',17);
    else {
      body+=strip(x(8),555,y(a),y(step===1?b:extremum(14,false)),gray,step===1?'FVG':'Pendiente');
      if(step===2) body+=rect(x(10),Math.min(y(b),y(extremum(14,false))),555-x(10),Math.abs(y(b)-y(extremum(14,false))),gray,0,.07);
    }
  } else if(type==='ob') {
    body+=strip(x(8)-9,555,y(all[8].h),y(all[8].l),down?red:blue,step===0?'Candidata':'OB');
    if(step>0) body+=level(5,true,'BOS',10);
  } else if(type==='bos'||type==='choch'){
    const pivot=type==='bos'?9:10;
    body+=level(pivot,true,step===2?(type==='bos'?'BOS':'CHoCH'):'Pivote',step===2?limit:17);
  } else if(type==='sweep') {
    body+=level(4,false,down?'BSL':'SSL',17);
    if(step>0) body+=dot(x(12),y(extremum(12,false)),amber,5);
  }
  body+=paint(bars,x,y,13);
  if(type==='vwap') {
    body+=average(bars,x,y);
    body+=label(x(limit)+14,y(weighted(bars).at(-1))+5,'VWAP',purple,14);
  }
  const last=all[limit];
  body+=dot(x(limit),y(last.c),color(last.c-last.o),4);
  return svg(body+label(15,290,caption,'#acbcdb',15),type+' · '+(down?'bajista':'alcista'));
}

export function flowLesson(type,down,step) {
  let body='';
  if (type==='delta') {
    const sign=down?-1:1, deltas=[80,-30,110].map(v=>v*sign);
    const points=[];
    let sum=0;
    body+=label(20,30,'Delta por vela','#cccfe6',15)+label(547,30,'CVD diario',purple,15,'end')+line(20,154,548,154,'#7c8fad','4 3');
    for(let i=0;i<=step;i++) {
      const d=deltas[i],x=103+180*i, y=154-d*.68;
      sum+=d;points.push([x,154-sum*.68]);
      body+=rect(x-34,Math.min(154,y),68,Math.abs(y-154),color(d),4,.72);
      body+=label(x,266,'Δ '+signed(d),color(d),16,'middle')+label(x,287,'Vela '+(i+1),'#adbfda',12,'middle');
    }
    body+=path(points,purple,3)+points.map(([x,y])=>dot(x,y,purple)).join('');
    body+=label(548,54,signed(sum),purple,18,'end');
  } else if(type==='rvol'){
    const vals=[90,120,80,110,down?60:180];
    const y=n=>247-n*1.1;
    body+=label(18,30,'Volumen en unidades de ejemplo');
    vals.slice(0,step?5:4).forEach((v,i)=>{
      const x=62+i*106, c=i===4?purple:blue;
      body+=rect(x-24,y(v),48,247-y(v),c,4,.72)+label(x,270,String(v),c,15,'middle');
    });
    body+=line(16,y(100),550,y(100),amber,'6 4',1.8)+label(16,y(100)-9,'Media 100',amber);
    if(step===2) body+=label(540,30,down?'0,60×':'1,80×',purple,19,'end');
  } else {
    const vals=down?[[8,28],[6,33],[4,21]]:[[28,8],[33,6],[21,4]];
    const totals=[0,0];
    body+=label(20,28,'Ejemplo de puntuación sobre 100','#cdd4f3',15);
    ['LONG','SHORT'].forEach((name,j)=>{
      const c=j?red:mint,y=83+j*102;
      body+=label(22,y-12,name,c,16)+rect(22,y,520,26,'#1c2740',5);
      vals.slice(0,step+1).forEach((pair,i)=>{
        const x=22+totals[j]*5.2,w=pair[j]*5.2;
        body+=rect(x,y,w-1,26,c,3,1-.23*i);
        totals[j]+=pair[j];
      });
      body+=label(540,y-12,String(totals[j]),c,18,'end');
    });
    body+=label(22,270,['Tendencia','Tendencia + estructura','Tendencia + estructura + volumen'][step],purple,15);
  }
  return svg(body,type+' · paso '+(step+1));
}

export function lessonText(type,down) {
  const pair=(a,b)=>down?b:a;
  switch(type) {
    case 'fvg':return [
      'Marca el '+pair('máximo','mínimo')+' de la primera vela, incluida la mecha.',
      pair('El mínimo de la tercera vela queda por encima del máximo de la primera.','El máximo de la tercera vela queda por debajo del mínimo de la primera.')+' La franja gris es el desequilibrio.',
      'El precio vuelve parcialmente. La franja gris muestra la parte que aún no ha recorrido.'];
    case 'ob':return [
      'Delimita el máximo y el mínimo de la última vela '+pair('bajista','alcista')+' antes del impulso.',
      'El impulso cierra más allá del '+pair('máximo','mínimo')+' anterior. La zona queda como posible '+pair('demanda','oferta')+'.',
      'El precio regresa al bloque. Un cierre '+pair('por debajo del mínimo','por encima del máximo')+' invalidaría esta zona en el ejemplo.'];
    case 'bos':return ['La secuencia forma máximos y mínimos '+pair('crecientes','decrecientes')+'. Marca el último extremo.',
      'Tras el retroceso se mantiene el '+pair('mínimo anterior','máximo anterior')+'. Todavía no hay ruptura.',
      'El cierre supera el '+pair('máximo','mínimo')+' marcado en la dirección del movimiento. Es un BOS '+pair('alcista','bajista')+'.'];
    case 'choch':return ['La estructura previa es '+pair('bajista. Marca el último máximo descendente.','alcista. Marca el último mínimo ascendente.'),
      'El precio todavía respeta la estructura inicial. Observa el pivote marcado.',
      'El cierre rompe el pivote en sentido contrario. El CHoCH advierte de un posible cambio que necesita confirmación.'];
    case 'sweep':return ['Localiza el '+pair('mínimo previo y la posible liquidez vendedora (SSL) debajo.','máximo previo y la posible liquidez compradora (BSL) encima.'),
      'La mecha atraviesa el nivel y la vela cierra dentro del rango. El punto amarillo señala el extremo.',
      'La siguiente vela se aleja del nivel. Si el precio se mantuviera fuera del rango, habría que reevaluar la lectura.'];
    case 'vwap':return ['La línea violeta pondera cada precio típico por el volumen de su vela. El precio empieza '+pair('por debajo.','por encima.'),
      'El cierre cruza el VWAP '+pair('al alza.','a la baja.')+' Los periodos de mayor volumen tienen más peso.',
      'El precio se mantiene '+pair('por encima','por debajo')+' de la media. Este contexto necesita contrastarse con la estructura.'];
    case 'delta':return [pair('140 unidades compradoras menos 60 vendedoras dan +80.','60 unidades compradoras menos 140 vendedoras dan −80.')+' El día empieza con CVD cero.',
      pair('El siguiente Delta es −30. El CVD pasa de +80 a +50.','El siguiente Delta es +30. El CVD pasa de −80 a −50.'),
      pair('Se añaden +110 y el acumulado alcanza +160.','Se añaden −110 y el acumulado alcanza −160.')+' Al cambiar de día se reinicia.'];
    case 'rvol':return ['Las cuatro velas anteriores suman 400 unidades. Su media es 100.',
      'La vela violeta tiene '+pair('180','60')+' unidades. Divídelas por la media de 100.',
      pair('1,80× significa un 80 % más de volumen.','0,60× significa un 40 % menos de volumen.')+' El volumen por sí solo no identifica la dirección.'];
    case 'score':return ['La tendencia asigna más puntos a '+pair('LONG.','SHORT.')+' Los pesos son ilustrativos.',
      'La estructura añade puntos a cada lado según el contexto de ejemplo.',
      'Al incorporar el volumen, el lado '+pair('LONG','SHORT')+' llega a 82 puntos. Es una demostración didáctica, sin reproducir la fórmula del indicador.'];
    default:throw new Error('Tema desconocido');
  }
}
