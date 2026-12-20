# Publicación de Neo Trading Lab desde GitHub

Sube el contenido de esta carpeta a la raíz del repositorio de Neo Trading Lab, conservando las subcarpetas web y supabase. Extrae primero el ZIP. No subas el ZIP como único archivo.

En Cloudflare Workers, configura la rama main y el directorio raíz del repositorio.

Comando de compilación

```sh
python3 build_web.py
```

Comando de despliegue (instalación existente: conserva el nombre del Worker para no cambiar la URL publicada)

```sh
npx wrangler deploy --name pipsforever-trading-lab --assets ./dist
```

Añade estas variables de compilación en Cloudflare antes de desplegar.

- SUPABASE_URL con la URL HTTPS del proyecto Supabase.
- SUPABASE_PUBLISHABLE_KEY con la clave publicable sb_publishable_ del mismo proyecto.

Nunca uses una clave secreta ni service_role. El compilador rechaza claves que no sean publicables.

Los paquetes MetaTrader5 y NumPy solo se instalan en Windows. El compilador web usa exclusivamente la biblioteca estándar de Python. El lector Windows sigue siendo necesario para sincronizar MT5 con contraseña de inversor.

La migración 001_private.sql ya se aplicó al proyecto original. No volver a ejecutarla allí. La prueba transaccional verify.sql devolvió OK. La publicación y las pruebas integrales de autenticación y datos reales siguen pendientes.


Tras renombrar el repositorio en GitHub, comprueba la integración de Cloudflare con la misma rama main. No crees un Worker nuevo ni un proyecto Supabase nuevo únicamente por el cambio de marca.
