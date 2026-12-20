// Ejemplos autónomos. No se leen precios ni se exportan datos al panel de MT5.
export const frames = ['D1','H4','H1','M15','M5','M1'];
export const states = ['Mercado alcista','Mercado bajista','Mercado lateral'];
export const bias = ['Alcista','Bajista','Lateral'];
export const scenarios = [
  {asset:'XAUUSD', session:'Londres', trends:[0,0,0,0,2,0],
   buy:690, sell:310, previous:1240, avg:625, structure:'BOS alcista', sweep:'SSL · mínimos',
   vwap:'Por encima', fvg:'Alta', block:'Alta', long:86, short:18,
   note:'H4 y M15 coinciden. El retroceso de M5 aún exige revisar la reacción en la zona.'},
  {asset:'NAS100', session:'Nueva York', trends:[0,1,1,1,1,1],
   buy:350, sell:900, previous:-1790, avg:625, structure:'BOS bajista', sweep:'BSL · máximos',
   vwap:'Por debajo', fvg:'Alta', block:'Media', long:14, short:89,
   note:'H4 y M15 son bajistas. D1 sigue alcista, así que las temporalidades no coinciden por completo.'},
  {asset:'XAUUSD', session:'Asia', trends:[0,2,1,2,0,1],
   buy:392, sell:408, previous:44, avg:1000, structure:'CHoCH bajista', sweep:'BSL · máximos',
   vwap:'Cerca del VWAP', fvg:'Baja', block:'Baja', long:43, short:47,
   note:'Las tendencias se contradicen y el volumen es inferior a la media. El último CHoCH sigue dentro del rango.'}
].map((s, index) => {
  const total = s.buy + s.sell;
  return {...s, index, label:bias[index], buyers:100*s.buy/total, sellers:100*s.sell/total,
    delta:s.buy-s.sell, cvd:s.previous+s.buy-s.sell, relative:total/s.avg};
});

export const modules = [
  ['trend','Trend Engine','Compara las EMA 9 y 21 en D1, H4, H1, M15, M5 y M1 para distinguir la dirección dominante de un retroceso local.','method'],
  ['gap','Advanced Imbalance Engine','Filtra los Fair Value Gaps por volatilidad, desplazamiento, volumen y estructura. Ajusta la zona pendiente cuando el precio cubre solo una parte.','fvg'],
  ['block','Order Block Engine','Delimita posibles zonas de oferta y demanda. Su calidad técnica orienta qué zonas revisar y no acredita órdenes institucionales.','ob'],
  ['structure','Market Structure Engine','Distingue una ruptura de continuidad (BOS) de la primera ruptura contraria al contexto (CHoCH).','bos'],
  ['waves','Liquidity Engine','Localiza barridos de máximos (BSL) y mínimos (SSL) cuando el precio supera una referencia y regresa al rango.','sweep'],
  ['volume','Volume Intelligence','Compara presión compradora y vendedora estimada, Delta, Cumulative Delta diario y volumen relativo.','delta'],
  ['vwap','VWAP Engine','Sitúa el precio por encima o por debajo de la media ponderada por volumen de la sesión.','vwap'],
  ['clock','Session Engine','Identifica los tramos de Asia, Londres y Nueva York para situar cada lectura en su sesión operativa.','home'],
  ['score','Confluence Engine','Resume la alineación de los criterios técnicos con dos puntuaciones independientes, LONG y SHORT, de 0 a 100.','score']
];

export const checklist = [
  'He identificado la dirección del mercado.',
  'He revisado las temporalidades superiores.',
  'He localizado una zona relevante.',
  'He comprobado la posición respecto al VWAP.',
  'He revisado el volumen y la presión estimada.',
  'He identificado una reacción y confirmación estructural.',
  'He definido el riesgo y la invalidación.'
];

export const topics = [
  ['fvg','Fair Value Gap','FVG','Hueco entre la primera y la tercera vela de un impulso. Las mechas marcan sus límites.'],
  ['ob','Order Block','OB','Zona de referencia de la última vela contraria antes de un impulso que rompe estructura. Aquí se usa su rango completo.'],
  ['bos','Ruptura de estructura','BOS','Un cierre que supera el extremo anterior en la dirección de la tendencia sugiere continuidad.'],
  ['choch','Cambio de carácter','CHoCH','Primera ruptura en sentido contrario a la secuencia previa. Por sí sola no confirma una nueva tendencia.'],
  ['sweep','Barrido de liquidez','BSL / SSL','El precio atraviesa un extremo con la mecha y cierra otra vez dentro del rango.'],
  ['vwap','Precio ponderado','VWAP','Cada precio típico se pondera por el volumen de su vela. La línea se recalcula acumulando desde el inicio de sesión.'],
  ['delta','Delta y Cumulative Delta','Δ / CVD','Delta es la diferencia entre volumen comprador y vendedor estimados. El CVD diario acumula las diferencias desde el inicio del día.'],
  ['rvol','Volumen relativo','RVOL','Compara el volumen de una vela con la media de las velas anteriores. Un valor de 1× coincide con la referencia.'],
  ['score','Confluencias técnicas','Neo Score','LONG y SHORT valoran por separado la coincidencia entre criterios. Ninguno representa una probabilidad de ganar.']
];

export const phases = [
  ['H4','Dirección','bos','Lee los máximos y mínimos de H4 y compáralos con la dirección de las EMA 9 y 21.'],
  ['M15','Ubicación','ob','Localiza un Order Block o FVG en M15. Comprueba su posición respecto al VWAP y al rango de H4.'],
  ['M15','Reacción','sweep','Observa si el precio barre un extremo y recupera la zona. Un simple contacto no basta.'],
  ['M1','Confirmación','choch','Comprueba si M1 rompe con cierre el último pivote contrario. Revisa antes el riesgo y el nivel de invalidación.']
];
export const examples = [
  ['H4 mantiene máximos y mínimos crecientes.','En M15 el retroceso llega a una zona de demanda.','M15 barre un mínimo (SSL) y vuelve a cerrar por encima.','En M1 una vela cierra sobre el último máximo descendente.','El escenario se invalida si M15 cierra por debajo de la base de la demanda o H4 pierde el mínimo que sostiene la estructura.'],
  ['H4 marca máximos y mínimos descendentes.','El rebote de M15 alcanza una zona de oferta.','M15 supera un máximo (BSL) y cierra de nuevo por debajo.','En M1 aparece un cierre por debajo del último mínimo ascendente.','El escenario se invalida si M15 cierra por encima del techo de la oferta o H4 supera el máximo que sostiene la estructura.']
];

export function publicationURL(input) {
  try {
    const url = new URL(input.trim());
    if (url.protocol !== 'https:' || url.username || url.password || url.port ||
        !/^(?:[a-z]{2,3}\.)?tradingview\.com$/.test(url.hostname) ||
        !/^\/script\/[a-zA-Z0-9_-]+\/?$/.test(url.pathname)) return '';
    return url.origin + url.pathname;
  } catch {return '';}
}
