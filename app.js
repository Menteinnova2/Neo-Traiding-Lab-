'use strict';
const $ = id => document.getElementById(id);
const cloud = window.pfCloud;
const KEY = 'pf-live-v12-' + (cloud?.scope || '');
const GOLD = 'XAUUSD', NASDAQ = 'NAS100ft.r';
const instruments = [...document.querySelectorAll('[data-symbol]')];
const instrumentName = () => symbol === NASDAQ ? 'Nasdaq 100' : GOLD;
let symbol = GOLD, pending = null;
const periods = ['H4', 'H1', 'M15', 'M5', 'M1'];
const tabs = [...document.querySelectorAll('[data-tf]')];
const chart = $('chart');
const rsiPanel = $('rsiPanel');
const RSI_LENGTH = 14;
const rsiZone = value => value >= 70 ? 'Sobrecompra' : value <= 30 ? 'Sobreventa' : 'Neutral';
const computed = new WeakMap();
let tf = 'M5', zoom = 70, pan = 0, mouse = null, drag = null;
let market = null, errorText = 'Buscando el terminal de Vantage…';
let lastSuccess = 0;
const bars = () => market?.frames[tf] || [];
const price = n => n.toFixed(market.digits);
const timeText = (t, seconds = false) => {
  const d = new Date(t * 1000).toISOString();
  return d.slice(8,10) + '/' + d.slice(5,7) + ' ' + d.slice(11, seconds ? 19 : 16);
};

function ema(items, length) {
  const k = 2 / (length + 1);
  let p = items[0].c;
  return items.map(v => (p = v.c * k + p * (1 - k)));
}
function wilderRsi(series, length) {
  const result = Array(series.length).fill(null);
  let gain = 0, loss = 0;
  for (let i = 1; i < series.length; i++) {
    const change = series[i].c - series[i - 1].c;
    const up = Math.max(change, 0), down = Math.max(-change, 0);
    if (i <= length) {
      // La primera media necesita 14 cambios, es decir, 15 cierres.
      gain += up;
      loss += down;
      if (i < length) continue;
      gain /= length;
      loss /= length;
    } else {
      gain = (gain * (length - 1) + up) / length;
      loss = (loss * (length - 1) + down) / length;
    }
    result[i] = gain + loss === 0 ? 50 : 100 * (gain / (gain + loss));
  }
  return result;
}

function snapshot(period = tf) {
  const series = market?.frames[period];
  if (!series || series.length < 50) return null;
  // El resumen y el gráfico reutilizan cada serie hasta la siguiente lectura.
  if (computed.has(series)) return computed.get(series);
  const e21 = ema(series, 21), e50 = ema(series, 50);
  const rsi = wilderRsi(series, RSI_LENGTH);
  const recent = series.slice(-20);
  const hi = Math.max(...recent.map(x => x.h)), lo = Math.min(...recent.map(x => x.l));
  const diff = e21.at(-1) - e50.at(-1);
  const bias = diff > 0 ? 'Alcista' : diff < 0 ? 'Bajista' : 'Neutral';
  const result = {series, e21, e50, rsi, last:series.at(-1), hi, lo, bias};
  computed.set(series, result);
  return result;
}

// Solo NAS100ft.r aporta lecturas de flujo. La dirección del precio es una
// medida independiente y nunca se suma a un volumen de ejecución.
let plottedFlow = null;
const number = new Intl.NumberFormat('es-ES', {maximumFractionDigits: 8, useGrouping:true});
const signed = value => (value > 0 ? '+' : '') + number.format(value);
function prepareFlow() {
  const nasdaq = symbol === NASDAQ;
  const meta = market?.flow;
  $('flowTools').classList.toggle('hidden', !nasdaq || !bars().length);
  $('nasMethod').classList.toggle('hidden', !nasdaq);
  $('tickDiagnostics').classList.toggle('hidden', !nasdaq);
  $('flowMetrics').replaceChildren();
  $('flowNotice').classList.remove('warn');
  if (!nasdaq) return null;
  $('sensitivity').disabled = !meta || !!meta.error || !bars().length;
  if (!meta || meta.error || !bars().length) {
    $('flowName').textContent = 'Flujo del Nasdaq 100';
    $('tickDiagnostics').textContent = $('flowNotice').textContent =
      meta?.error || market?.errors[tf] || errorText || 'Esperando los ticks de Vantage.';
    return null;
  }
  $('tickDiagnostics').textContent = [
    NASDAQ, 'Desde ' + timeText(meta.start) + ' hasta ' + timeText(meta.end,true) + ' MT5',
    number.format(meta.ticks) + ' ticks', number.format(meta.trades) + ' ejecuciones con lado y volumen',
    number.format(meta.unknown) + ' ejecuciones sin clasificar',
    meta.volume ? 'Delta del bróker disponible' : 'Delta de volumen no disponible'
  ].join(' · ');
  const volume = meta.volume;
  $('flowName').textContent = (volume ? 'Delta de volumen' : 'Presión por ticks') + ' · ' + tf;
  $('flowNotice').classList.toggle('warn', !volume);
  $('flowNotice').textContent = volume ?
    'Compras menos ventas ejecutadas en Vantage.' :
    'Sin delta de volumen. Los ticks indican cambios de precio, sin identificar compras ni ventas.';
  const threshold = Number($('sensitivity').value);
  const recent = [];
  const values = bars().map(b => {
    const f = b.flow;
    if (!f || (volume && !Number.isFinite(f.delta))) return null;
    const pos = volume ? f.buy : f.up, neg = volume ? f.sell : f.down;
    const net = volume ? f.delta : pos - neg;
    const magnitude = Math.abs(net);
    let dot = 0;
    if (Number.isFinite(threshold) && recent.length >= 8 && magnitude > 0) {
      const sorted = [...recent].sort((a,b) => a - b);
      const cutoff = sorted[Math.ceil(sorted.length * threshold) - 1];
      if (magnitude >= cutoff) dot = magnitude > sorted.at(-1) ? 5.5 : 3.8;
    }
    recent.push(magnitude);
    if (recent.length > 40) recent.shift();
    return {pos, neg, net, dot};
  });
  return {volume, values};
}

function drawFlow(g, visible, start, x, y, line, left, right, top, bottom, bw, flowHeight) {
  const points = plottedFlow.values.slice(start, start + visible.length);
  const limit = Math.max(...points.map(p => Math.abs(p?.net || 0)));
  const zero = bottom + flowHeight / 2 + 2;
  line(left,bottom + 6,right,bottom + 6,'#283e57');
  line(left,zero,right,zero,'#31465f');
  g.fillStyle = '#9bb1cc'; g.font = '10px Segoe UI, sans-serif';
  g.fillText(plottedFlow.volume ? 'DELTA' : 'TICKS',right + 9,zero - 4);
  if (!points.some(Boolean)) {
    g.fillText('Sin cobertura de ticks', left + 6, zero - 7);
    return;
  }
  g.fillText('±' + number.format(limit),right + 9,zero + 10,62);
  points.forEach((v,i) => {
    if (!v || !v.net || !limit) return;
    const positive = v.net > 0;
    const color = positive ? '#39f5ba' : '#ff648e';
    const size = Math.max(1, Math.abs(v.net) / limit * (flowHeight / 2 - 7));
    g.fillStyle = color;
    g.fillRect(x(i) - bw/2, positive ? zero - size : zero, bw, size);
    if (!v.dot) return;
    const yy = positive ? y(visible[i].l) + 10 : y(visible[i].h) - 10;
    g.save();
    g.setLineDash([]); g.lineWidth = 1.3; g.strokeStyle = '#081423';
    g.shadowBlur = 9; g.shadowColor = color;
    g.beginPath(); g.arc(x(i), Math.max(top + 1,Math.min(bottom - 2,yy)), v.dot,0,Math.PI*2);
    g.fill(); g.stroke(); g.restore();
  });
}

function showFlowValue(index, bar) {
  const v = plottedFlow.values[index];
  const holder = $('flowMetrics');
  const volume = plottedFlow.volume;
  const parts = [[timeText(bar.t), 'stamp']];
  if (!v) {
    parts.push([volume ? 'Sin volumen clasificado en esta vela' : 'Vela sin cobertura de ticks','stamp']);
  } else {
    parts.push([(volume ? 'Compras ' : '↑ ') + number.format(v.pos),'green'],
               [(volume ? 'Ventas ' : '↓ ') + number.format(v.neg),'red'],
               [(v.dot ? '● ' : '') + (volume ? 'Δ ' : 'Saldo ') + signed(v.net),
                'net ' + (v.net > 0 ? 'green' : v.net < 0 ? 'red' : '')]);
  }
  holder.replaceChildren(...parts.map(([txt,cls]) => {
    const el = document.createElement('span');
    el.className = cls; el.textContent = txt; return el;
  }));
}
$('sensitivity').onchange = () => {plottedFlow = prepareFlow(); draw();};

function drawRsi(g, {series, rsi}, start, end, index, x, line, left, right, axisTop) {
  const top = axisTop - rsiPanel.offsetHeight + 23;
  const bottom = axisTop - 5;
  const y = value => bottom - value * (bottom - top) / 100;
  const value = rsi[start + index];
  const zone = value == null ? '' : rsiZone(value);
  $('rsiValue').textContent = value == null ? '—' : value.toFixed(2);
  rsiPanel.dataset.zone = zone;
  $('rsiZone').textContent = zone || 'Sin historial';
  $('rsiStamp').textContent = tf + ' · ' + timeText(series[start + index].t);
  g.save();
  g.font = '11px Segoe UI, sans-serif';
  const width = right - left;
  g.fillStyle = '#ff648e0d'; g.fillRect(left, top, width, y(70) - top);
  g.fillStyle = '#b785ff11'; g.fillRect(left, y(70), width, y(30) - y(70));
  g.fillStyle = '#39f5ba0d'; g.fillRect(left, y(30), width, bottom - y(30));
  for (const [level,color] of [[70,'#ff93b4'], [50,'#a4b4d2'], [30,'#65efc5']]) {
    line(left,y(level),right,y(level),color + '66',level === 50 ? [2,4] : [5,4]);
    g.fillStyle = color;
    g.fillText(String(level),right + 9,y(level) + 4);
  }
  g.setLineDash([]);
  g.lineJoin = 'round';
  g.lineWidth = 1.8;
  g.strokeStyle = '#c49aff';
  g.shadowColor = '#a66aff77';
  g.shadowBlur = 5;
  g.beginPath();
  for (let i = start; i < end; i++) {
    if (rsi[i] == null) continue;
    const xx = x(i - start), yy = y(rsi[i]);
    if (i === start || rsi[i-1] == null) g.moveTo(xx, yy);
    else g.lineTo(xx, yy);
  }
  g.stroke();
  if (value != null) {
    g.fillStyle = '#eadbff';
    g.beginPath(); g.arc(x(index),y(value),3,0,Math.PI * 2); g.fill();
  }
  g.restore();
}

function draw() {
  if (!$('dashboard').classList.contains('active') || $('chartPanel').classList.contains('hidden')) return;
  const s = snapshot();
  const rect = chart.getBoundingClientRect();
  const scale = window.devicePixelRatio || 1, w = rect.width, h = rect.height;
  const pw = Math.max(1, Math.round(w * scale)), ph = Math.max(1, Math.round(h * scale));
  if (chart.width !== pw) chart.width = pw;
  if (chart.height !== ph) chart.height = ph;
  const g = chart.getContext('2d');
  g.setTransform(scale,0,0,scale,0,0);
  g.clearRect(0,0,w,h);
  g.setLineDash([]);
  if (!s || w < 120 || h < 80) return;

  const left = 9, right = w - 77, top = 14, axisTop = h - 24;
  const flowHeight = plottedFlow ? Math.min(76, Math.max(44,Math.round(h * .12))) : 0;
  const bottom = axisTop - rsiPanel.offsetHeight - flowHeight;
  const width = right - left, height = bottom - top;
  pan = Math.max(0, Math.min(pan, s.series.length - Math.min(s.series.length, zoom)));
  const end = s.series.length - pan, start = Math.max(0, end - zoom);
  const visible = s.series.slice(start, end);
  let min = Math.min(...visible.map(b => b.l), ...s.e21.slice(start,end), ...s.e50.slice(start,end));
  let max = Math.max(...visible.map(b => b.h), ...s.e21.slice(start,end), ...s.e50.slice(start,end));
  const gap = (max - min) * .1 || .01;
  min -= gap; max += gap;
  const y = p => top + (max - p) / (max - min) * height;
  const x = i => left + (i + .5) * width / visible.length;
  function line(x1, y1, x2, y2, color, dash = []) {
    g.beginPath(); g.strokeStyle = color; g.lineWidth = 1;
    g.setLineDash(dash); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
  }
  g.fillStyle = '#070e1b'; g.fillRect(0,0,w,h);
  g.font = '11px Segoe UI, sans-serif';
  const steps = Math.max(2,Math.min(7,Math.floor(height/48)));
  for (let i = 0; i <= steps; i++) {
    const yy = top + i * height / steps;
    line(left, yy, right, yy, '#1b2b40');
    if (pan || Math.abs(yy - y(s.last.c)) > 16) {
      g.fillStyle = '#a4b7d1'; g.fillText(price(max - (max - min) * i / steps), right + 8, yy + 3);
    }
  }
  const labels = Math.max(2, Math.min(6, Math.floor(width / 87)));
  for (let i = 0; i < labels; i++) {
    const ix = Math.round((visible.length-1)*i/(labels-1));
    const label = timeText(visible[ix].t);
    line(x(ix),top,x(ix),bottom,'#142238');
    g.fillStyle = '#93a7c3';
    g.fillText(label, Math.max(left, x(ix) - 31), h - 9);
  }
  const bw = Math.max(1, Math.min(14, width / visible.length * .68));
  visible.forEach((b,i) => {
    const color = b.c >= b.o ? '#39f5ba' : '#ff648e';
    line(x(i), y(b.h), x(i), y(b.l), color);
    g.fillStyle = color;
    g.fillRect(x(i)-bw/2, Math.min(y(b.o),y(b.c)), bw, Math.max(1,Math.abs(y(b.o)-y(b.c))));
  });
  for (const [series,color] of [[s.e21,'#ffcf58'], [s.e50,'#50dfff']]) {
    g.beginPath(); g.strokeStyle = color; g.lineWidth = 1.6;
    visible.forEach((_,i) => i ? g.lineTo(x(i),y(series[start+i])) : g.moveTo(x(i),y(series[start+i])));
    g.stroke();
  }
  for (const [level,color] of [[s.hi,'#ad8b54'],[s.lo,'#4c8794']]) {
    if (level >= min && level <= max) line(left,y(level),right,y(level),color,[5,5]);
  }
  if (!pan) {
    const yy = y(s.last.c);
    line(left, yy, right, yy, '#c6e7ff80', [3,4]);
    g.fillStyle = '#a7efff'; g.fillRect(right,yy-9,74,18);
    g.fillStyle = '#081423'; g.fillText(price(s.last.c),right+7,yy+4);
  }
  if (plottedFlow) drawFlow(g,visible,start,x,y,line,left,right,top,bottom,bw,flowHeight);
  let index = visible.length - 1;
  if (mouse && mouse.x >= left && mouse.x < right && mouse.y >= top && mouse.y <= axisTop) {
    const i = Math.min(visible.length - 1,Math.floor((mouse.x-left)/width*visible.length));
    index = i;
    line(x(i),top,x(i),axisTop,'#8090a9',[3,3]);
    line(left,mouse.y,right,mouse.y,'#8090a9',[3,3]);
  }
  const b = visible[index];
  if (plottedFlow) showFlowValue(start + index, b);
  drawRsi(g,s,start,end,index,x,line,left,right,axisTop);
  $('ohlc').textContent = [tf, timeText(b.t), 'O ' + price(b.o), 'H ' + price(b.h),
                           'L ' + price(b.l), 'C ' + price(b.c)].join('  ·  ');
}

function metrics(id, rows) {
  $(id).replaceChildren(...rows.map(([key, value]) => {
    const row = document.createElement('div'), label = document.createElement('span');
    const strong = document.createElement('b');
    row.className = 'metric'; label.textContent = key; strong.textContent = value;
    row.append(label, strong);
    return row;
  }));
}
function render() {
  const nasdaq = symbol === NASDAQ;
  const name = instrumentName();
  $('sideSymbol').textContent = name;
  $('riskSymbol').textContent = symbol + ' CFD';
  $('chartTitle').textContent = symbol + ' · ' + tf;
  chart.setAttribute('aria-label', 'Velas de ' + name + ' en ' + tf + ' y RSI de 14 periodos');
  for (const btn of instruments) btn.setAttribute('aria-pressed',String(btn.dataset.symbol === symbol));
  plottedFlow = prepareFlow();
  const s = snapshot();
  const reason = market?.errors[tf] || errorText || 'Esperando historial de MT5.';
  const active = market?.active;
  const title = cloud && market ? 'CORTE MT5' : market ? (active ? 'MT5 EN DIRECTO' :
    market.unchanged >= 60 ? 'SIN TICK RECIENTE' : 'ESPERANDO NUEVO TICK') :
    errorText.startsWith('Conectando') || errorText.startsWith('Buscando') ? 'CONECTANDO MT5' : 'SIN CONEXIÓN';
  $('connection').className = 'pill ' + (active ? 'online' : title === 'SIN CONEXIÓN' ? 'offline' : '');
  $('connection').textContent = '● ' + title;
  $('source').textContent = market?.server || (nasdaq ? NASDAQ : 'Oro / Dólar estadounidense');
  $('bid').textContent = market ? price(market.bid) : '—';
  $('ask').textContent = market ? price(market.ask) : '—';
  const units = nasdaq ? 'puntos' : 'USD';
  $('spread').textContent = market ? 'Diferencial  ' + price(market.ask - market.bid) + ' ' + units : 'Diferencial en ' + units;
  $('tick').textContent = market ? (cloud?new Date(market.tick_time*1000).toISOString().slice(0,10)+' · ':'')+timeText(market.tick_time, true) + ' · MT5' : 'Esperando cotización';
  $('connectionDetail').textContent = market ?
    market.server + ' · ' + market.symbol + ' · Tick ' + timeText(market.tick_time, true) +
    ' · Sin cambios durante ' + market.unchanged + ' s' : reason;
  metrics('frameDetail', periods.map(k => [k, market?.frames[k]?.length ?
    market.frames[k].length + ' velas · ' + timeText(market.frames[k].at(-1).t) :
    market?.errors[k] || 'Sin datos']));
  for (const button of tabs) {
    const k = button.dataset.tf;
    const count = market?.frames[k]?.length || 0;
    button.classList.toggle('ready', count >= 50);
    button.classList.toggle('active', k === tf);
    button.setAttribute('aria-pressed', String(k === tf));
    button.title = count ? count + ' velas de MT5' : market?.errors[k] || 'Sin datos';
  }
  $('structureTF').textContent = tf;
  $('trendLabel').textContent = 'Sesgo · ' + tf;
  $('trend').textContent = s?.bias || '—';
  $('trend').className = 'value ' + (s?.bias === 'Alcista' ? 'green' : s?.bias === 'Bajista' ? 'red' : '');
  rsiPanel.classList.toggle('hidden', !s);
  $('rsiCurrent').textContent = s ? s.rsi.at(-1).toFixed(2) : '—';
  $('currentZone').textContent = s ? rsiZone(s.rsi.at(-1)) : '';
  $('rsiMarker').classList.toggle('hidden', !s);
  if (s) $('rsiMarker').style.left = s.rsi.at(-1) + '%';
  $('frameStatus').textContent = s ? 'EMA 21 / 50 · ' + s.series.length + ' velas' : 'EMA 21 / 50';
  $('feedMessage').classList.toggle('hidden', Boolean(s));
  $('saveAnalysis').disabled = !s;
  $('chatInput').placeholder = 'Analiza ' + tf + '…';
  renderSummary();
  if (!s) {
    $('rsiValue').textContent = '—';
    $('rsiZone').textContent = $('rsiStamp').textContent = '';
    delete rsiPanel.dataset.zone;
    $('feedTitle').textContent = name + ' · ' + tf + ' sin datos';
    $('feedReason').textContent = reason;
    $('structure').textContent = 'Esperando velas de ' + tf + ' en MT5.';
    $('patterns').textContent = 'Análisis en pausa hasta recibir datos del bróker.';
    $('ohlc').textContent = tf + ' · OHLC —';
    if (!pending && !errorText.startsWith("Conectando")) pan = 0;
  } else {
    metrics('structure', [['Soporte',price(s.lo)],['Resistencia',price(s.hi)],
      ['EMA 21',price(s.e21.at(-1))],['EMA 50',price(s.e50.at(-1))]]);
    $('patterns').textContent = 'Último cierre ' + price(s.last.c) + ' · Sesgo ' + s.bias.toLowerCase() +
      '. Rango de 20 velas entre ' + price(s.lo) + ' y ' + price(s.hi) + '.';
  }
  draw();
}

async function refresh() {
  if (pending) return;
  const requested = symbol;
  const controller = new AbortController();
  pending = controller;
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    if (location.protocol === 'file:') throw Error('Abre Iniciar_Neo_Trading_Lab.bat para conectar con el servidor local.');
    const url = '/api/market?tf=all' + (requested === GOLD ? '' : '&symbol=' + encodeURIComponent(requested));
    const response = cloud ? await cloud.market(requested) : await fetch(url, {cache:'no-store', signal:controller.signal});
    if (!response.headers.get('Content-Type')?.includes('application/json')) {
      throw Error('El servidor no es el de Neo Trading Lab. Ejecuta Iniciar_Neo_Trading_Lab.bat.');
    }
    const data = await response.json();
    if (pending !== controller || symbol !== requested) return;
    if (requested === NASDAQ && response.status === 400) {
      throw Error('Cierra la ventana del servidor V1.2 y vuelve a abrir Iniciar_Neo_Trading_Lab.bat para cargar Nasdaq 100.');
    }
    if (!response.ok) throw Error(data.error || 'MT5 no está disponible.');
    if (data.symbol !== requested || (!cloud && data.server !== 'VantageMarkets-Live 6') ||
        !Number.isInteger(data.digits) || data.digits < 0 || data.digits > 10 ||
        !Number.isFinite(data.bid) || !Number.isFinite(data.ask) || data.bid <= 0 ||
        data.ask < data.bid || !Number.isInteger(data.tick_time) || !data.frames || !data.errors) {
      throw Error('Cotización de MT5 no válida.');
    }
    market = data;
    lastSuccess = Date.now();
    errorText = '';
  } catch (e) {
    if (pending !== controller || symbol !== requested) return;
    market = null;
    errorText = e instanceof TypeError || e.name === 'AbortError' ?
      'El servidor local no responde. Ejecuta Iniciar_Neo_Trading_Lab.bat y mantén la ventana abierta.' : e.message;
  } finally {
    clearTimeout(timer);
    if (pending === controller) {
      pending = null;
      render();
    }
  }
}

const riskFields = ['capital','risk','entry','stop','contract','lotstep'];
const savedViews = new Map();
for (const button of instruments) button.onclick = () => {
  const next = button.dataset.symbol;
  if (next === symbol) return;
  savedViews.set(symbol,{tf,pan,zoom,inputs:riskFields.map(id => $(id).value),
    result:$('riskResult').textContent, question:$('chatInput').value});
  pending?.abort();
  pending = null;
  symbol = next;
  if (cloud || location.protocol === 'http:') {
    history.replaceState(null, '', location.pathname + location.search + (symbol === NASDAQ ? '#nasdaq' : ''));
  }
  const view = savedViews.get(symbol);
  tf = view?.tf || 'M5'; pan = view?.pan || 0; zoom = view?.zoom || 70;
  mouse = drag = market = null;
  lastSuccess = 0;
  errorText = 'Conectando con ' + symbol + '…';
  riskFields.forEach((id,i) => $(id).value = view?.inputs[i] || '');
  $('riskResult').textContent = view?.result || 'Define tus parámetros y pulsa Calcular tamaño.';
  $('chatInput').value = view?.question || '';
  $('saveAnalysis').textContent = 'Guardar análisis';
  renderChat();
  render();
  refresh();
};
const narrow = matchMedia('(max-width: 899px)');
const tools = [...document.querySelectorAll('[data-tool]')];
let activeTool = 'analysisPanel';
function showTool(id) {
  activeTool = id;
  for (const button of tools) {
    const selected = id === button.dataset.tool;
    const isChart = button.dataset.tool === 'chartPanel';
    button.setAttribute('aria-pressed',String(selected));
    $(button.dataset.tool).classList.toggle('hidden', !selected && (!isChart || narrow.matches));
  }
  if (id === 'chatPanel') $('chatlog').scrollTop = $('chatlog').scrollHeight;
  mouse = drag = null;
  draw();
}
for (const button of tools) button.onclick = () => showTool(button.dataset.tool);
narrow.addEventListener('change', () => {
  if (narrow.matches) showTool('chartPanel');
  else showTool(activeTool === 'chartPanel' ? 'analysisPanel' : activeTool);
});
function changePeriod(period) {
  tf = period;
  pan = 0; zoom = 70; mouse = drag = null;
  if (narrow.matches && activeTool !== 'chartPanel') {
    showTool('chartPanel');
    tabs.find(btn => btn.dataset.tf === tf).focus({preventScroll:true});
  }
  render();
}
for (const button of tabs) button.onclick = () => changePeriod(button.dataset.tf);

// Se actualiza el texto sin reemplazar los botones ni perder el foco del teclado.
const rows = periods.map(period => {
  const row = document.createElement('button');
  row.className = 'table-row';
  const label = document.createElement('b'), bias = document.createElement('span');
  const value = document.createElement('strong');
  label.textContent = period;
  row.append(label,bias,value);
  row.onclick = () => changePeriod(period);
  $('summaryRows').appendChild(row);
  return {period,row,bias,value};
});
function renderSummary() {
  for (const {period,row,bias,value} of rows) {
    const s = snapshot(period);
    row.setAttribute('aria-pressed',String(period === tf));
    row.title = 'Ver gráfico de ' + symbol + ' en ' + period;
    bias.textContent = s?.bias || 'Sin datos';
    bias.className = s?.bias === 'Alcista' ? 'green' : s?.bias === 'Bajista' ? 'red' : '';
    const rsi = s?.rsi.at(-1);
    value.textContent = s ? rsi.toFixed(2) : '—';
    value.dataset.zone = s ? rsiZone(rsi) : '';
  }
}
showTool(narrow.matches ? 'chartPanel' : 'analysisPanel');
new ResizeObserver(draw).observe(chart);
chart.addEventListener('pointermove', e => {
  const r = chart.getBoundingClientRect();
  mouse = {x:e.clientX-r.left, y:e.clientY-r.top};
  if (drag) pan = Math.max(0, drag.pan + Math.round((e.clientX-drag.x) / Math.max(1,(r.width-87)/zoom)));
  draw();
});
chart.addEventListener('pointerdown', e => {
  chart.setPointerCapture(e.pointerId);
  drag = {x:e.clientX, pan};
});
chart.addEventListener('lostpointercapture', () => {drag = null;});
chart.addEventListener('pointerleave', () => {mouse = null; draw();});
chart.addEventListener('wheel', e => {
  if (!bars().length) return;
  e.preventDefault();
  zoom = Math.max(15,Math.min(170,zoom+(e.deltaY>0 ? 8 : -8)));
  draw();
},{passive:false});
chart.ondblclick = () => {pan = 0; zoom = 70; draw();};
$('refresh').onclick = $('retry').onclick = refresh;
document.addEventListener('visibilitychange',() => {
  if (document.hidden) return;
  if (!cloud && market && Date.now() - lastSuccess > 6000) {
    market = null; errorText = 'Conectando con Vantage…'; render();
  }
  refresh();
});

function load(key, fallback) {
  try {
    const value = localStorage.getItem(KEY + key);
    if (key === 'alias') return value || fallback;
    const array = JSON.parse(value);
    return Array.isArray(array) ? array : fallback;
  } catch {return fallback;}
}
function save(key, value) {
  try {localStorage.setItem(KEY + key, key === 'alias' ? value : JSON.stringify(value)); return true;}
  catch {return false;}
}
function reply(q) {
  const s = snapshot();
  if (!s) return 'Sin datos de MT5 para ' + tf + '. El análisis está en pausa.';
  if (/\brsi\b|fuerza relativa/i.test(q)) {
    const current = s.rsi.at(-1);
    return [symbol + ' · ' + tf + ' · ' + timeText(market.tick_time,true) + ' MT5',
      'RSI (14) ' + current.toFixed(2) + ' · ' + rsiZone(current),
      'Vela anterior ' + s.rsi.at(-2).toFixed(2) + '. El RSI de la última vela puede cambiar.'].join('\n');
  }
  if (/riesgo|stop|lote|capital/i.test(q)) return 'Usa la calculadora con el tamaño de contrato y el paso de lotes de tu símbolo. El cálculo es local y no se envía al bróker.';
  if (/manual|fuente|método/i.test(q)) return 'La sección Metodología explica cómo se calculan las medias y los niveles de las últimas 20 velas.';
  if (/delta|presión|ticks|volumen/i.test(q)) {
    if (symbol === GOLD) return 'El análisis de flujo está disponible solo en Nasdaq 100.';
    if (!plottedFlow) return $('flowNotice').textContent;
    const f = plottedFlow.values.at(-1);
    if (!f) return 'Sin cobertura de ticks para la última vela de ' + tf + '.';
    return [symbol + ' · ' + tf + ' · ' + timeText(market.tick_time,true),
      plottedFlow.volume ? 'Delta de volumen ' + signed(f.net) + ' · Compras ' + f.pos + ' · Ventas ' + f.neg :
        'Presión por ticks ' + signed(f.net) + ' · Subidas ' + f.pos + ' · Bajadas ' + f.neg,
      $('flowNotice').textContent].join('\n');
  }
  return [symbol + ' · ' + tf + ' · ' + timeText(market.tick_time,true) + ' MT5' + (market.active ? '' : ' · Último dato recibido'),
    'Cierre observado ' + price(s.last.c) + ' · EMA 21 ' + price(s.e21.at(-1)) + ' · EMA 50 ' + price(s.e50.at(-1)),
    'Sesgo ' + s.bias.toLowerCase() + '. Rango de las últimas 20 velas entre ' + price(s.lo) + ' y ' + price(s.hi) + '.',
    'La última vela puede cambiar. Las medias por sí solas no confirman una entrada.'].join('\n\n');
}
const chatKey = () => symbol === GOLD ? 'chat' : 'chat-nas100';
function addBubble(txt, type, persist = true) {
  const el = document.createElement('div');
  el.className = 'bubble ' + (type === 'me' ? 'me' : 'bot');
  el.textContent = txt;
  $('chatlog').appendChild(el);
  $('chatlog').scrollTop = $('chatlog').scrollHeight;
  if (persist) save(chatKey(), [...load(chatKey(),[]), {txt,type}].slice(-35));
}
$('chatForm').onsubmit = e => {
  e.preventDefault();
  const q = $('chatInput').value.trim();
  if (!q) return;
  addBubble(q,'me'); addBubble(reply(q),'bot'); $('chatInput').value = '';
};
function renderHistory() {
  const a = load('history',[]);
  $('historyItems').replaceChildren();
  if (!a.length) $('historyItems').textContent = 'Aún no hay análisis guardados.';
  for (const v of a.reverse()) {
    const el = document.createElement('div');
    el.className = 'historyitem';
    el.textContent = [v.date,v.symbol || GOLD,v.tf,v.bias,'Cierre MT5 ' + v.price,'Soporte ' + v.lo,'Resistencia ' + v.hi,
                      v.rsi ? 'RSI (14) ' + v.rsi : '', v.tick ? 'Tick ' + v.tick + ' MT5' : ''].filter(Boolean).join(' · ');
    $('historyItems').appendChild(el);
  }
}
$('saveAnalysis').onclick = () => {
  const s = snapshot();
  if (!s) return;
  const item = {symbol, date:new Date().toLocaleString('es-ES'), tf, bias:s.bias, price:price(s.last.c),
    lo:price(s.lo), hi:price(s.hi), rsi:s.rsi.at(-1).toFixed(2), tick:timeText(market.tick_time,true)};
  const ok = save('history',[...load('history',[]),item]);
  $('saveAnalysis').textContent = ok ? '✓ Guardado' : 'No se pudo guardar';
  setTimeout(() => $('saveAnalysis').textContent = 'Guardar análisis',1500);
};
$('clearHistory').onclick = () => {
  if (confirm('¿Borrar todos los análisis guardados en este navegador?')) {
    save('history',[]); renderHistory();
  }
};
// La vista externa elige al abrirse el activo y el periodo actuales. Los cambios
// posteriores del widget no alteran la sesión, el gráfico ni el cálculo de MT5.
const tvButtons = [...document.querySelectorAll('[data-tv]')];
let tvSymbol = null, tvPeriod = null, tvRequest = 0;
const tvCharts = new Map();
async function openTradingView(next, reload = false) {
  const request = ++tvRequest;
  tvSymbol = next;
  tvPeriod ??= tf;
  for (const btn of tvButtons) btn.setAttribute('aria-pressed',String(btn.dataset.tv === next));
  const box = $('tvChart'), message = $('tvMessage');
  if (reload) {
    tvCharts.get(next)?.remove();
    tvCharts.delete(next);
  }
  for (const [instrument, frame] of tvCharts) frame.classList.toggle('hidden',instrument !== next);
  if (tvCharts.has(next)) {
    message.classList.add('hidden');
    return;
  }
  message.textContent = 'Cargando el gráfico de TradingView…';
  message.classList.remove('hidden');
  const src = cloud ? '/tv-'+next+'-'+tvPeriod : '/tradingview.html?' + new URLSearchParams({symbol:next,tf:tvPeriod});
  try {
    const response = await fetch(src, {method:'HEAD',cache:'no-store'});
    if (request !== tvRequest) return;
    if (response.status === 404) {
      message.textContent = 'El servidor sigue usando la versión anterior. Reinicia Iniciar_Neo_Trading_Lab.bat y pulsa Recargar.';
      return;
    }
    if (!response.ok) throw Error();
    const frame = document.createElement('iframe');
    frame.title = 'TradingView · ' + (next === GOLD ? GOLD : 'Nasdaq 100');
    frame.referrerPolicy = 'no-referrer';
    frame.allowFullscreen = true;
    frame.src = src;
    message.classList.add('hidden');
    box.appendChild(frame);
    tvCharts.set(next, frame);
  } catch {
    if (request === tvRequest) message.textContent = 'No se pudo cargar la vista local. Comprueba el servidor y pulsa Recargar.';
  }
}
for (const btn of tvButtons) btn.onclick = () => {
  if (tvSymbol !== btn.dataset.tv) openTradingView(btn.dataset.tv);
};
$('tvReload').onclick = () => openTradingView(tvSymbol, true);
const pageTitles = {home:'Dashboard CFDs',strategy:'Strategy Lab',crypto:'Criptomonedas',dashboard:'CFD Engine',journal:'Trading Journal',pro:'Neo Trading Lab PRO', tradingview:'TradingView', history:'Historial de análisis',
  method:'Academia', settings:'Configuración'};
const nav = document.querySelectorAll('[data-view]');
const menu = $('siteMenu');
$('openMenu').onclick = () => menu.showModal();
$('closeMenu').onclick = () => menu.close();
menu.addEventListener('click', event => {
  if (event.target === menu && event.clientX > menu.getBoundingClientRect().right) menu.close();
});
const destinations = [
  ['home'],['strategy'],['crypto'],['tradingview'],['pro'],
  ['radar','Smart Radar','M12 12 20 4M20 9a9 9 0 1 1-5-5M16 12a4 4 0 1 1-4-4','Próximamente'],
  ['chat','AI Copilot','m12 2 3 7 7 3-7 3-3 7-3-7-7-3 7-3z','Local'],
  ['journal'],
  ['backtest','Backtesting','M3 4v6h6M3 10a9 9 0 1 1 1 7M12 7v5l3 2','Próximamente'],
  ['calendar','Calendario económico','M3 5h18v16H3zM7 3v5m10-5v5M3 11h18','Próximamente'],
  ['risk','Risk Manager','m12 2 9 4v6c0 5-6 8-9 10-3-2-9-5-9-10V6zM8 12l3 3 5-6'],
  ['method','Academia','M12 6C9 4 5 4 2 5v14c3-1 7-1 10 1 3-2 7-2 10-1V5c-3-1-7-1-10 1v14'],
  ['settings'],['history','Historial de análisis','M3 4v6h6M3 10a9 9 0 1 1 1 7M12 7v5l3 2']
];
const sideLinks = destinations.map(([id,label,path,badge]) => {
  const btn = [...nav].find(b=>b.dataset.view===id);
  const link = btn ? btn.cloneNode(true) : document.createElement('button');
  if (!btn) link.innerHTML=`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>${label}${badge?'<small>'+badge+'</small>':''}`;
  link.removeAttribute('data-view');
  link.dataset.go=id;
  link.disabled=badge==='Próximamente';
  menu.querySelector('nav').append(link);
  return link;
});
function navigate(id){
  const v = ['chat','risk','gold','nasdaq'].includes(id)?'dashboard':
    ['guide','phases'].includes(id)?'pro':id;
  if(!Object.hasOwn(pageTitles,v)) return;
  if(menu.open)menu.close();
  document.querySelectorAll('.full').forEach(el => el.classList.toggle('active',el.id === v));
  for (const link of [...nav,...sideLinks]){
    const active=link.dataset.view===v||link.dataset.go===(['chat','risk'].includes(id)?id:v);
    link.classList.toggle('active',active);
    if(active)link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  if(v==='dashboard'){
    if(id==='gold'||id==='nasdaq')instruments.find(btn=>btn.dataset.symbol===(id==='gold'?GOLD:NASDAQ)).click();
    showTool(id==='chat'?'chatPanel':id==='risk'?'riskPanel':narrow.matches?'chartPanel':'analysisPanel');
    render();
  }
  const hash=v==='dashboard'?(symbol===NASDAQ?'#nasdaq':''):'#'+v;
  if(cloud||location.protocol==='http:')history.replaceState(null,'',location.pathname+location.search+hash);
  window.scrollTo(0,0);
  $('pageTitle').textContent = pageTitles[v];
  if (v === 'home') refreshHome();
  if (v === 'tradingview' && !tvSymbol) openTradingView(symbol);
  if (v === 'history') renderHistory();
  if(id==='guide'||id==='phases')$('proNav').querySelector('[data-page="'+(id==='guide'?'guide':'method')+'"]')?.click();
  document.dispatchEvent(new Event('pf-view'));
}
for(const btn of nav) btn.onclick=()=>navigate(btn.dataset.view);
for(const btn of document.querySelectorAll('[data-go]'))btn.onclick=()=>navigate(btn.dataset.go);
let homePending=false, pulseSymbol='XAUUSD', pulseData=null;
function sessionClocks(){
  const now=new Date();
  document.querySelectorAll('[data-clock]').forEach(el=>{try{el.textContent=new Intl.DateTimeFormat('es-ES',{timeZone:el.dataset.clock,hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(now)}catch{el.textContent='--:--:--'}});
  const zones={sydney:['Australia/Sydney',8,17],tokyo:['Asia/Tokyo',9,18],london:['Europe/London',8,17],newyork:['America/New_York',8,17]};
  for(const [key,[zone,open,close]] of Object.entries(zones)){const el=document.querySelector('[data-session="'+key+'"]');if(!el)continue;const hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:zone,hour:'2-digit',hour12:false}).format(now));const active=hour>=open&&hour<close;el.textContent=active?'● ABIERTA':'CERRADA';el.classList.toggle('open',active)}
}
sessionClocks();setInterval(sessionClocks,1000);
function drawPulse(data){
  const canvas=$('marketPulse');if(!canvas)return;const box=canvas.getBoundingClientRect(),dpr=Math.min(devicePixelRatio||1,2);canvas.width=Math.max(1,Math.round(box.width*dpr));canvas.height=Math.max(1,Math.round(box.height*dpr));const ctx=canvas.getContext('2d');ctx.scale(dpr,dpr);const w=box.width,h=box.height;ctx.clearRect(0,0,w,h);
  const bars=data?.bars?.slice(-80)||[];$('pulseEmpty').style.display=bars.length>1?'none':'grid';if(bars.length<2)return;
  const vals=bars.map(x=>Number(x.c)),lo=Math.min(...vals),hi=Math.max(...vals),span=Math.max(hi-lo,1e-9),pad=18;
  ctx.strokeStyle='#1d2b40';ctx.lineWidth=1;for(let i=1;i<5;i++){const y=(h/5)*i;ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke()}
  ctx.strokeStyle=vals.at(-1)>=vals[0]?'#55dfb4':'#ff7897';ctx.lineWidth=2;ctx.beginPath();vals.forEach((v,i)=>{const x=pad+i*(w-pad*2)/(vals.length-1),y=pad+(hi-v)*(h-pad*2)/span;i?ctx.lineTo(x,y):ctx.moveTo(x,y)});ctx.stroke();
  const grad=ctx.createLinearGradient(0,0,0,h);grad.addColorStop(0,'rgba(215,184,91,.16)');grad.addColorStop(1,'rgba(215,184,91,0)');ctx.lineTo(w-pad,h-pad);ctx.lineTo(pad,h-pad);ctx.closePath();ctx.fillStyle=grad;ctx.fill();
}
async function homeMarket(ticker){
  const target=document.querySelector('[data-market="'+ticker+'"]'),row=document.querySelector('[data-quote="'+ticker+'"]');
  try{
    const res=cloud?await cloud.market(ticker):await fetch('/api/market?tf=M5&symbol='+encodeURIComponent(ticker),{cache:'no-store',signal:AbortSignal.timeout(4500)});
    const data=await res.json();if(!res.ok||data.symbol!==ticker||!data.bars?.length)throw Error(data.error||'Sin cotización válida.');
    const digits=data.digits,spread=data.ask-data.bid,r=wilderRsi(data.bars,RSI_LENGTH).at(-1);
    if(target){target.querySelector('b').textContent=data.bid.toFixed(digits);target.querySelector('p').textContent='Ask '+data.ask.toFixed(digits)+' · Spread '+spread.toFixed(digits)+(Number.isFinite(r)?' · RSI '+r.toFixed(1):'');target.querySelector('small').textContent=(data.active?'EN DIRECTO · ':'ÚLTIMO DATO · ')+timeText(data.tick_time,true)}
    if(row){const cells=row.children;cells[1].textContent=data.bid.toFixed(digits);cells[2].textContent=data.ask.toFixed(digits)+' / '+spread.toFixed(digits);cells[3].textContent=data.active?'● LIVE':'ÚLTIMO';cells[3].classList.toggle('live',!!data.active)}
    if(ticker===pulseSymbol){pulseData=data;drawPulse(data)}
    return data;
  }catch(e){if(target){target.querySelector('b').textContent='—';target.querySelector('p').textContent=e.message;target.querySelector('small').textContent='Sin datos reales'}if(row){row.children[1].textContent='—';row.children[2].textContent='—';row.children[3].textContent='Sin datos';row.children[3].classList.remove('live')}return null}
}
async function refreshHome(){
  if(homePending||!$('home').classList.contains('active'))return;homePending=true;
  try{const values=await Promise.all(['XAUUSD','NAS100ft.r'].map(homeMarket));const live=values.filter(Boolean);$('marketUpdated').textContent=live.length?('Actualizado '+new Date().toLocaleTimeString('es-ES')):'Sin feed de mercado'}finally{homePending=false}
}
document.querySelectorAll('[data-pulse]').forEach(btn=>btn.addEventListener('click',()=>{pulseSymbol=btn.dataset.pulse;document.querySelectorAll('[data-pulse]').forEach(x=>x.classList.toggle('active',x===btn));$('pulseTitle').textContent=(pulseSymbol==='XAUUSD'?'XAUUSD':'NASDAQ 100')+' · M5';homeMarket(pulseSymbol)}));
addEventListener('resize',()=>{if(pulseData)drawPulse(pulseData)});
if(!cloud)setInterval(refreshHome,2000);
$('calc').onclick = () => {
  const fields = riskFields.map($);
  const [capital,risk,entry,stop,contract,step] = fields.map(input => input.valueAsNumber);
  const dist = Math.abs(entry-stop);
  if (!fields.every(f=> f.checkValidity() && f.valueAsNumber > 0) || !dist) {
    $('riskResult').textContent = 'Revisa todos los campos. Usa precios positivos y distintos para la entrada y el stop.';
    return;
  }
  const dollars = capital * risk / 100, raw = dollars / (dist * contract);
  const lots = Math.floor((raw + 1e-12) / step) * step;
  $('riskResult').textContent = 'Riesgo teórico $' + dollars.toFixed(2) + ' · Distancia ' + dist.toFixed(3) +
    ' · Tamaño ajustado ' + lots.toFixed(4) + ' lotes · Pérdida teórica $' + (lots * dist * contract).toFixed(2) +
    (lots ? '.' : '. El tamaño es inferior al paso indicado.');
};
function displayAlias(name) {
  $('who').textContent = name || 'Perfil local';
  $('avatar').textContent = name ? name[0].toUpperCase() : 'P';
  $('avatar').title = $('who').textContent + ' · Cambiar alias';
}
$('avatar').onclick = $('logout').onclick = () => {
  $('alias').value = load('alias','');
  $('auth').classList.remove('hidden');
  $('alias').focus();
};
$('enter').onclick = () => {
  const name = $('alias').value.trim();
  save('alias',name); displayAlias(name);
  $('auth').classList.add('hidden');
};
$('alias').onkeydown = e => {if (e.key === 'Enter') $('enter').click();};
displayAlias(load('alias',''));
if(cloud){
  $('avatar').onclick=$('logout').onclick=cloud.manage;
  document.addEventListener('pf-profile',()=>displayAlias(cloud.alias()));
  displayAlias(cloud.alias());
  $('avatar').title='Perfil y cuentas';
}
function renderChat() {
  $('chatlog').replaceChildren();
  const chat = load(chatKey(),[]);
  if (chat.length) chat.forEach(v => addBubble(v.txt,v.type,false));
  else addBubble(symbol === GOLD ?
    'Elige una temporalidad y pregúntame por la estructura de XAUUSD, sus medias o el rango de las últimas 20 velas.' :
    'Pregúntame por el delta, la presión por ticks o la estructura del Nasdaq 100 en la temporalidad seleccionada.','bot',false);
}
renderChat();
if(Object.hasOwn(pageTitles,location.hash.slice(1)))navigate(location.hash.slice(1));
if (location.hash === '#nasdaq') {
  instruments.find(button => button.dataset.symbol === NASDAQ).click();
} else {
  render();
  refresh();
}
if(!cloud)setInterval(refresh,2000);
else document.addEventListener('pf-sync',()=>{refreshHome();refresh();});

const labRun=$('runBacktest');
if(labRun)labRun.addEventListener('click',()=>{
 const status=$('labStatus');status.textContent='Histórico requerido';
 const box=document.querySelector('.lab-placeholder');box.innerHTML='<span>!</span><strong>No se ejecutó ningún backtest</strong><small>Conecta o importa histórico real para '+$('labSymbol').value+' antes de calcular resultados.</small>';
});
