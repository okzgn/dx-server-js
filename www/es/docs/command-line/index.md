# DX Server 3.1.2: Línea de comandos

Todos los ajustes son opciones del comando: no hay archivo de configuración. Un valor puede ir después de un espacio o de un signo igual: `--port 3000` o `--port=3000`.

```bash
npx dx-server-js [opciones]
```

`npx dx-server-js --help` muestra esta lista en su terminal, en inglés.

## Modos

| Opción | Por defecto | Descripción |
| :--- | :--- | :--- |
| `--dev` | activada | [Modo de desarrollo](https://github.com/okzgn/dx-server-js/blob/main/README.es.md#desarrollo-y-producción). |
| `--prod` | desactivada | [Modo de producción](https://github.com/okzgn/dx-server-js/blob/main/README.es.md#desarrollo-y-producción). |
| `--no-bundler` | desactivada | Recarga con cualquier cambio, sin esperar una compilación. Vea [Recarga automática](https://github.com/okzgn/dx-server-js/blob/main/README.es.md#recarga-automática). Solo en `--dev`. |
| `--built` | desactivada | Lee la compilación que llega a DX Server por una tubería. Vea [Lectura de la compilación](https://github.com/okzgn/dx-server-js/blob/main/README.es.md#lectura-de-la-compilación). |
| `--ingest` | desactivada | Solo lee la compilación y ejecuta el comando de `--watch-command`, sin servidor HTTP. Requiere `--built`. |

## Opciones del servidor

| Opción | Por defecto | Descripción |
| :--- | :--- | :--- |
| `--port <número>` | `8080` en `--dev`, `80` en `--prod` | Puerto, de 1 a 65535. Con `--ssl`, los valores por defecto son `8443` y `443`. |
| `--network <ip>` | `127.0.0.1` en `--dev`, `::` en `--prod` | Dirección en la que escucha: IPv4, IPv6 o `localhost`. `0.0.0.0` son todas las interfaces IPv4. Vea [Acceso desde la red](https://github.com/okzgn/dx-server-js/blob/main/README.es.md#acceso-desde-la-red). |
| `--allow-host <nombre>` | ninguno | Acepta este nombre en la cabecera `Host`. `.example.com` incluye sus subdominios. Se puede repetir. Solo en `--dev`. |
| `--cors <orígenes>` | Los locales en `--dev`, cualquiera en `--prod` | Orígenes separados por comas que pueden leer las respuestas, con credenciales. `"*"` es cualquier origen, sin credenciales. |
| `--no-csp` | desactivada | No envía la cabecera `Content-Security-Policy`. Vea [Cabeceras de seguridad](https://github.com/okzgn/dx-server-js/blob/main/README.es.md#cabeceras-de-seguridad). |
| `--kill` | desactivada | Detiene cualquier proceso que escuche en el puerto. Vea [Puertos y procesos](https://github.com/okzgn/dx-server-js/blob/main/README.es.md#puertos-y-procesos). |
| `--no-kill` | desactivada | No detiene nada, ni siquiera el servidor anterior de este proyecto. |
| `--no-open` | desactivada | No abre el navegador. |
| `--silent` | desactivada | Muestra solo los errores. También oculta la salida de la compilación conectada por la tubería. |

## Archivos y caché

| Opción | Por defecto | Descripción |
| :--- | :--- | :--- |
| `--root <ruta>` | Directorio actual | Raíz del proyecto. En ella se buscan las carpetas `www`, `lang` y `dx-server`, y el middleware. Debe existir. |
| `--public <ruta>` | `www` | Carpeta que se sirve. Debe existir; la carpeta por defecto se puede crear después. |
| `--fallback <ruta>` | `404.html` | Página para los archivos que no existen, relativa a la carpeta pública. Su nombre es el [código de estado HTTP](https://github.com/okzgn/dx-server-js/blob/main/README.es.md#el-archivo-alternativo). |
| `--cache <ms>` | `86400000` en `--prod`, `0` en `--dev` | Cuánto tiempo conservan los navegadores los archivos estáticos: `0`, o un minuto o más. Los archivos HTML nunca se guardan en caché. |

## Opciones de HTTPS

| Opción | Por defecto | Descripción |
| :--- | :--- | :--- |
| `--ssl` | desactivada | Usa [HTTPS](https://github.com/okzgn/dx-server-js/blob/main/README.es.md#https), con un certificado generado, salvo que indique el suyo. |
| `--no-ssl` | activada | Usa HTTP. |
| `--cert <ruta>` | ninguno | Su certificado. Requiere `--ssl` y `--key`. |
| `--key <ruta>` | ninguna | Clave privada de su certificado. Requiere `--ssl` y `--cert`. |

## Opciones de vigilancia

| Opción | Por defecto | Descripción |
| :--- | :--- | :--- |
| `--watch <ruta>` | ninguna | Otra carpeta que vigilar. La requieren las opciones siguientes. |
| `--watch-command <cmd>` | ninguno | [Comando que se ejecuta](https://github.com/okzgn/dx-server-js/blob/main/README.es.md#comandos-al-cambiar-archivos) al inicio y cuando cambia esa carpeta. |
| `--watch-command-timeout <ms>` | `5000` | Tiempo sin cambios antes de ejecutar el comando. |
| `--watch-depth <número>` | `5` | Niveles de carpetas que se vigilan, de 1 a 25. |
| `--watch-ignore <lista>` | `node_modules` y archivos ocultos | [Patrones](https://github.com/okzgn/dx-server-js/blob/main/README.es.md#patrones) de las rutas que se ignoran, comparados con la ruta completa. |
| `--shell` | desactivada | Ejecuta el comando en un shell. Requiere `--watch-command`. |

## Opciones de lectura de la compilación

Todas requieren `--built`.

| Opción | Por defecto | Descripción |
| :--- | :--- | :--- |
| `--built-confirm-keywords <lista>` | ninguno | [Patrones](https://github.com/okzgn/dx-server-js/blob/main/README.es.md#patrones) de una compilación correcta. |
| `--built-error-keywords <lista>` | `\bERROR\b, bundle generation failed` | [Patrones](https://github.com/okzgn/dx-server-js/blob/main/README.es.md#patrones) de una compilación fallida. |
| `--built-config <archivo>` | ninguno | Archivo JSON con las [reglas](https://github.com/okzgn/dx-server-js/blob/main/README.es.md#elegir-los-patrones). Se puede repetir. |
| `--ingest-limit <bytes>` | `1048576` | Tamaño de la salida que se conserva, de 1 KB a 10 MB. |

## Opciones de traducción

Todas son para `--dev`. Vea [Archivos de traducción](https://github.com/okzgn/dx-server-js/blob/main/README.es.md#archivos-de-traducción).

| Opción | Por defecto | Descripción |
| :--- | :--- | :--- |
| `--lang <ruta>` | `lang` | Carpeta de los archivos de traducción. Se crea con el primero. |
| `--no-lang` | desactivada | Desactiva `POST /dx-lang`. |
| `--lang-allow-from <ip-o-cidr>` | ninguna | Acepta solo estas direcciones, por ejemplo `192.168.1.0/24`. Se puede repetir. Por sí sola no da acceso desde la red. |
| `--lang-reject-proxy` | desactivada | Rechaza las peticiones que llegan a través de un proxy, también con acceso desde la red. |

## Opciones del frontend

| Opción | Por defecto | Descripción |
| :--- | :--- | :--- |
| `--frontend` | desactivada | Agrega los [parches para el frontend](https://github.com/okzgn/dx-server-js/blob/main/README.es.md#parches-para-el-frontend). Solo en `--dev`. |
| `--frontend-fetch-timeout <ms>` | `30000` | Tiempo de espera de la respuesta de un `fetch`. Requiere `--frontend`. |

## Información

| Opción | Por defecto | Descripción |
| :--- | :--- | :--- |
| `--help` | desactivada | Muestra las opciones y termina. |
| `--version` | desactivada | Muestra la versión y termina. |

## Rutas

Las rutas relativas parten del directorio actual, como en cualquier otro comando. Solo `--fallback` parte de la carpeta pública, y debe estar dentro de ella.

## Valores no válidos

DX Server nunca sirve una carpeta, un puerto o un certificado distinto del que usted pidió:

*   **Termina con el código `1`** cuando una opción no existe, un puerto o una dirección no es válido, no existe la carpeta de `--root` o de `--public` o un certificado, o dos opciones se contradicen (`--dev --prod`, `--ssl --no-ssl`, `--kill --no-kill`).
*   **Muestra una advertencia** cuando un número no es válido (y usa el valor por defecto), cuando el archivo de `--fallback` no existe (y responde con un `404` vacío) y cuando una opción no tiene efecto junto con las demás.

## Patrones

`--built-confirm-keywords`, `--built-error-keywords` y `--watch-ignore` son listas de expresiones regulares separadas por comas.

*   Escríbalas como texto (`Failed to compile`) o entre barras con indicadores (`/FAIL/`, `/fatal: \d+/i`).
*   En las listas de la compilación, el texto sin barras no distingue mayúsculas de minúsculas, y `/FAIL/` sí. En `--watch-ignore`, ambos las distinguen.
*   Una coma dentro de barras, `{}`, `()` o `[]` forma parte del patrón. En cualquier otro lugar, escriba `\,`.
*   Las listas de la compilación aceptan los indicadores `d`, `i`, `m`, `s` y `u`. `--watch-ignore` ignora `g` e `y`, con una advertencia.
*   Un patrón que no es válido se busca tal como está escrito, con una advertencia. En `--watch-ignore` es el nombre de un archivo o carpeta.
