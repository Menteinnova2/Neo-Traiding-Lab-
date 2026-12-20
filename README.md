# Neo Trading Lab · V1.4

Laboratorio de trading de Menteinnova2: terminal local de solo lectura y espacio privado en la nube. El indicador externo conserva su nombre publicado en TradingView.

**Actualización desde versiones anteriores:** copia tus archivos de datos solo siguiendo su ubicación original. El lanzador antiguo se conserva como acceso compatible; no se renombran las claves de almacenamiento ni las tablas existentes, y no necesitas volver a vincular cuentas por este cambio de marca.

Panel local de XAUUSD y Nasdaq 100 para Windows x64. La fuente es la sesión ya abierta de VantageMarkets-Live 6 en MetaTrader 5.

## Inicio

1. Abre un solo terminal MT5 con esa sesión. Muestra XAUUSD y NAS100ft.r en Observación del mercado. Cada instrumento funciona de manera independiente.
2. Ejecuta `Iniciar_Neo_Trading_Lab.bat`. El navegador se abre automáticamente. Usa la dirección que aparece en la consola.
3. En **Ajustes** comprueba la hora del último tick y el recuento por temporalidad. Abre **Panel** y elige el instrumento en la cabecera. Selecciona H4, H1, M15, M5 o M1.
4. Mantén abierta la consola. Para detener el servidor pulsa Ctrl+C. El terminal se mantiene abierto.

El iniciador funciona con doble clic. No modifica el inicio de sesión de Windows. Si el servidor ya está en marcha, abre su página. El puerto preferido es 8765. Si lo usa otro servicio, comprueba los puertos siguientes hasta 8775.

La interfaz necesita el servidor Python incluido. Abrir el HTML como archivo o usar un servidor estático no permite consultar MT5. La dirección del servidor es local, normalmente [127.0.0.1](http://127.0.0.1:8765/). El alias y el historial se guardan por navegador y dirección.

## Trading Journal y navegación

El inicio conserva **Gráficos MT5**. El botón ☰ abre el menú completo, incluido el historial anterior de análisis. **Dashboard** compara las dos cotizaciones de M5. **AI Copilot** y **Risk Manager** abren el chat local y la calculadora. **Academia** reúne la ayuda y los accesos a la guía de PRO. Smart Radar, Backtesting y Calendario económico están identificados como próximos módulos.

Abre [Trading Journal](http://127.0.0.1:8765/#journal) para consultar el historial de la cuenta activa. El diario solicita la lectura al entrar, al pulsar **Actualizar** y cada 30 segundos mientras esté visible fuera de la ficha. Las rutas de lectura son `/api/journal` y `/api/journal/chart?id=…`. MT5 se consulta exclusivamente desde su hilo lector. El servidor mantiene los cierres en memoria. Nunca publica el login, saldo, números de orden, comentarios de MT5 ni credenciales.

- Se agrupan las ejecuciones por posición. Solo se incluyen ciclos totalmente cerrados. Las entradas y salidas se ponderan por volumen. Una reversión separa los dos ciclos y distribuye sus comisiones por volumen. El neto se calcula en la divisa de la cuenta con beneficio, tasas, comisión y swap asociados. Los ajustes generales de cuenta y movimientos de efectivo quedan fuera.
- Los filtros y la curva usan la fecha de cierre de MT5. La curva es la suma del neto filtrado desde cero. El filtro por sesión usa la hora de entrada de MT5 con franjas orientativas editables por operación. Se considera Asia de 00 a 08 h, Londres de 08 a 14 h y Nueva York de 14 a 22 h. Son intervalos fijos sin ajuste estacional. **Ver patrones** compara medias históricas con un mínimo descriptivo de cinco ejemplos por grupo. No se envían datos a servicios de IA.
- Pulsa una fila para consultar las velas históricas disponibles y registrar estrategia, emoción, cumplimiento, riesgo, notas y una captura PNG, JPEG o WebP de hasta 8 MB. Las revisiones se conservan en IndexedDB, vinculadas al cierre y la cuenta por una clave opaca. Usa el mismo navegador, dirección y puerto. El borrado de datos del sitio elimina las revisiones. Borrar una revisión deja intacto el historial del bróker.
- La relación prevista compara distancias al objetivo y al stop de la orden de entrada cuando ambos son válidos. La R en precio usa la distancia al stop inicial. La R neta divide el neto entre el riesgo monetario que indiques. Se omiten las métricas sin datos suficientes. Si MT5 no cubre toda la operación, la ficha permite adjuntar una captura.

## Performance Calendar

En **Trading Journal**, pulsa **Calendario ↓** o entra por el [acceso directo al calendario](http://127.0.0.1:8765/?calendar=1#journal). Usa las flechas o selecciona el mes y el año en la cabecera. La vista anual permite abrir cualquiera de los doce meses. La semana va de domingo a sábado. Pulsa una fecha para ver sus cierres y **Ver** para abrir una ficha. **Último cierre** te lleva al mes más reciente con actividad del instrumento elegido.

- El calendario y la tabla comparten el activo y la misma sincronización de MT5. La fecha, la sesión y el estado de la tabla no restringen el calendario. En móvil la cabecera identifica la divisa.
- El verde representa ganancias, el rojo pérdidas y el amarillo un neto de cero tras costes. Las fechas sin cierres muestran solo el día. **Acierto** es el porcentaje de posiciones cerradas con beneficio.
- La rentabilidad de cierres divide el neto del período por el saldo inicial ajustado por los movimientos externos de efectivo, ponderados por la fracción de tiempo que afectaron al capital. En el primer período se cuenta desde la primera aportación y en el actual hasta la hora disponible de MT5. Un ingreso o una retirada nunca suma beneficio operativo. El resultado flotante queda fuera. La rentabilidad mensual y anual se vuelve a calcular sobre su propio período. Si hay variaciones importantes de capital, este porcentaje puede superar el 100 % en valor absoluto.
- Al elegir un instrumento verás su aportación porcentual sobre el capital de la cuenta. Si falta historial, el saldo no cuadra, el capital ajustado es insuficiente o no se pueden clasificar los ajustes del período, se muestra **N/D**. Consulta **Cómo se calcula** en el pie del calendario.

## Panel compacto y TradingView

En **Panel**, la pestaña **Análisis** resume las cinco temporalidades con su sesgo EMA 21/50 y RSI (14). Pulsa una fila para cambiar el gráfico. Las pestañas **Copiloto** y **Riesgo** dan acceso al chat local y a la calculadora. En ventanas estrechas pulsa **Gráfico** para volver a las velas.

La pestaña **TradingView** abre el gráfico avanzado de VANTAGE:XAUUSD o VANTAGE:NAS100FT. Solo se solicita el gráfico externo al seleccionarlo. Requiere internet. Empieza en el periodo elegido en el panel y usa el horario de Madrid. Cada gráfico se conserva al cambiar de pestaña o símbolo durante la sesión. Recargar reinicia el gráfico externo seleccionado. No se sincronizan plantillas ni scripts Pine de la cuenta personal.

La página del gráfico se sirve en /tradingview.html. Su política de contenido restringe el marco externo al gráfico de TradingView. No se pasan credenciales, cotizaciones ni registros de MT5. Las cotizaciones externas pueden ser orientativas o diferir de MT5. Ninguna lectura del widget entra en el análisis del panel ni sustituye una conexión fallida.

## Neo Trading Lab PRO · V2.0 Advanced Edition

Entra desde el menú lateral, la barra superior o [la sección PRO](http://127.0.0.1:8765/#pro) con el servidor en marcha. Si el puerto ha cambiado, usa el que muestre la consola y añade `/#pro`. El número V2.0 corresponde al indicador de BrayamPips. El panel de mercado conserva su propia versión.

- **Vista general** permite alternar tres escenarios educativos. **Ver panel del indicador** muestra las mismas lecturas en una tabla junto a las velas. Los datos didácticos y los pesos de ejemplo son independientes de MT5, del widget de TradingView y de la fórmula de Pine. Nunca se utilizan para sustituir cotizaciones ausentes.
- **Funcionalidades** presenta nueve motores. En **Guía visual** elige el concepto, la dirección y el paso. **Método** recorre H4 → M15 → M1 e incluye la invalidación de cada caso.
- **Checklist** conserva las siete casillas solo en el navegador de esa dirección local, sin generar señales ni órdenes. **Reiniciar checklist** borra las marcas.
- **Acceso** contiene la instalación, la configuración inicial y el registro de versiones. El botón abre la publicación privada de TradingView en una pestaña independiente. Puedes cambiar la URL en **Configurar enlace oficial** o restaurarla. Para actualizar el valor común edita `OFFICIAL_URL` en `pro.js`. Las sustituciones locales tienen prioridad. Conserva el enlace privado al compartir el proyecto.

## Entorno

El proyecto utiliza CPython 3.12 x64, NumPy 2.3.5 y MetaTrader5 5.0.6231. El iniciador usa primero `.venv`. Si el intérprete deja de estar disponible, busca Python 3.12 instalado o el entorno compatible de Codex en Windows. Las distribuciones binarias, si están disponibles en `.packages`, se validan con los hashes de `requirements.txt` cuando es necesario reinstalarlas. Si faltan, se intenta la descarga con pip.

- `Iniciar_Neo_Trading_Lab.bat --check` comprueba las versiones y dependencias sin abrir el servidor.
- `Iniciar_Neo_Trading_Lab.bat --no-browser` inicia el servidor sin abrir pestañas.
- `.venv\Scripts\python.exe -m unittest -v test_server test_journal test_performance` ejecuta las pruebas locales sin iniciar una sesión en MT5.
- `node --test test_pro.mjs test_journal.mjs test_calendar.mjs` ejecuta las pruebas opcionales de PRO, del diario y del calendario. La aplicación funciona sin Node.js.

## Fuente y estado

El lector de mercado verifica el terminal abierto y la sesión antes y después de consultar el tick y las series. No solicita credenciales, no selecciona símbolos, no cambia de cuenta y no envía órdenes. No hay que habilitar operaciones automáticas. Los datos de cuenta, las posiciones y el saldo no se publican en la interfaz.

- Se consulta cada serie nativa cada dos segundos. Se piden hasta 500 velas, incluida la actual. Se exigen al menos 50 para calcular las dos medias. No se reconstruyen temporalidades ni se rellenan huecos.
- Se muestran los precios bid y ask del tick y el precio de cierre observado de cada vela. La vela más reciente puede cambiar. La hora se presenta según los campos de MT5, sin convertir al huso del navegador.
- El punto verde identifica una serie disponible. La etiqueta de actividad se enciende al avanzar el tick. Pasados 60 segundos sin cambios se avisa de que el último tick no es reciente. Si falla la conexión se retiran los datos. Si una lectura se bloquea, la instantánea caduca a los ocho segundos.
- La rueda ajusta el zoom, el arrastre desplaza la vista y un doble clic vuelve a las velas más recientes. El cursor muestra fecha y OHLC. El análisis se calcula sobre las últimas velas disponibles.
- El RSI (14) de ambos instrumentos usa los cierres de toda la serie disponible y el suavizado de Wilder. Comienza en la vela 15. Si todos los cierres son iguales toma el valor neutro 50. La franja violeta marca 30, 50 y 70 y sigue la vela bajo el cursor. La tarjeta superior y el análisis guardado usan la última vela, cuyo valor puede cambiar.
- El copiloto usa reglas locales. Se calculan EMA 21/50 y el máximo y mínimo de las últimas 20 velas. No se confirman patrones complejos ni se conecta una API de IA. La calculadora es manual.

## Flujo del Nasdaq 100

Solo se leen ticks de NAS100ft.r para el histograma y los puntos. El precio y las velas de XAUUSD conservan su ruta anterior. El chat y los campos de la calculadora se separan por instrumento. El historial anterior se interpreta como XAUUSD.

El lector solicita ticks de MT5 por bloques de dos horas, hasta 48 horas de reloj del bróker. Actualiza el minuto actual y el anterior sin duplicar operaciones. Las velas fuera de esa ventana no tienen indicadores de flujo. La vista Ajustes muestra cuántos ticks y ejecuciones con lado y cantidad se han recibido. Los datos se mantienen en memoria y se vuelven a consultar al reiniciar.

- **Delta de volumen**. Solo se utiliza cuando la muestra contiene ejecuciones con precio y volumen positivos y una única dirección identificable por las marcas de compra o venta de MT5. El saldo es volumen comprador menos vendedor. Se excluyen del cálculo de volumen las actualizaciones de bid y ask sin ejecución. No se asigna un delta cero a velas sin ejecuciones.
- **Presión por ticks**. Si la muestra carece de ejecuciones utilizables o contiene operaciones sin clasificar, el panel lo indica y cuenta cambios del precio medio de bid y ask. Cada subida suma uno y cada bajada resta uno. Se ignoran repeticiones, cotizaciones inválidas y saltos de más de un minuto entre ticks. No mide contratos ni permite inferir el volumen de compradores y vendedores.
- **Puntos**. Marcan velas con un saldo absoluto inusual frente a las 40 velas anteriores con datos, con un mínimo de 8. Se puede seleccionar el percentil 80, 90 o 95 y ocultarlos. Verde indica saldo positivo y rojo negativo. Un punto en la vela abierta es provisional. La ubicación al lado de la mecha identifica la vela, no un precio exacto de ejecución.
- **Errores**. Sin ticks válidos se ocultan el histograma y los puntos. No se calcula una aproximación desde el color, la altura o el volumen agregado de las velas.

## Diagnóstico local

El servicio solo escucha en 127.0.0.1 y expone una lista limitada de recursos. Las rutas de lectura son `/api/health`, `/api/market?tf=all` y `/api/market?tf=M5` (o cualquier otra temporalidad admitida). Esas rutas aceptan el parámetro opcional de instrumento, por ejemplo `/api/market?symbol=NAS100ft.r&tf=all`. Por defecto se usa XAUUSD. No hay rutas de escritura. El estado HTTP 503 en mercado indica que no hay datos disponibles. La página puede abrirse igualmente.

Si no aparece el terminal, usa la misma sesión de Windows y el mismo nivel de permisos en MT5 y Neo Trading Lab. Si aparece un error IPC, comprueba que no haya otro terminal abierto y que Vantage esté conectado. Si falta historial, comprueba el símbolo en Observación del mercado y abre el gráfico correspondiente en MT5. La aplicación vuelve a intentarlo automáticamente.

## Referencias educativas originales

Los manuales de BrayamPips tratan soportes y resistencias (1), Fibonacci (2), medias móviles (3) y osciladores (5). La edición inicial señalaba una posible duplicación entre los manuales 3 y 4. Los manuales no forman parte de esta carpeta.

