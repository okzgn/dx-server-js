# DX Server 3.1.2: Solución de problemas

## La página no se recarga

*   **No usa un empaquetador:** agregue `--no-bundler`. Por defecto, DX Server espera a que cambie `index.html`.
*   **Su empaquetador no reescribe `index.html`:** use la [lectura de la compilación](https://github.com/okzgn/dx-server-js/blob/main/README.es.md#lectura-de-la-compilación).
*   **Conecta la compilación con una tubería y se queda en `error`:** con `--built-confirm-keywords`, solo ese texto pone fin a un error. Compruebe que aparece en todas las compilaciones correctas.
*   **No se detectan los errores:** es posible que vayan a la salida de error estándar, que una tubería no transmite. [Una ambas salidas](https://github.com/okzgn/dx-server-js/blob/main/README.es.md#lectura-de-la-compilación) con `2>&1`.
*   **La página no tiene el script `/dx-client.js`:** solo se agrega en `--dev`, a las páginas que sirve DX Server.

## `Server PORT IN USE`

Otro programa usa el puerto. Deténgalo, elija otro puerto con `--port`, o [deténgalo con `--kill`](https://github.com/okzgn/dx-server-js/blob/main/README.es.md#puertos-y-procesos).

## `Server PORT requires elevated privileges`

Los puertos inferiores a 1024 requieren privilegios en algunos sistemas, y Windows reserva algunos rangos. Use otro, por ejemplo `--port 8080`.

## `Request rejected, untrusted "Host" header`

El servidor responde `403` porque usted lo abrió con un nombre que no conoce. Agréguelo con [`--allow-host`](https://github.com/okzgn/dx-server-js/blob/main/README.es.md#sus-propios-nombres-de-dominio).

## Funciona en `--dev` y no en `--prod`

Casi siempre es la [Content-Security-Policy](https://github.com/okzgn/dx-server-js/blob/main/README.es.md#cabeceras-de-seguridad): `--prod` bloquea los scripts incrustados y las llamadas a otros orígenes. La consola del navegador indica cuál.

## Otro dispositivo no puede abrirlo

`--dev` solo escucha en su equipo. Use [`--network 0.0.0.0`](https://github.com/okzgn/dx-server-js/blob/main/README.es.md#acceso-desde-la-red), y compruebe que el cortafuegos (firewall) permite el puerto.

## El navegador dice que la conexión no es privada

El certificado está firmado por una autoridad que su sistema aún no conoce. [Confíe en `ca.crt`](https://github.com/okzgn/dx-server-js/blob/main/README.es.md#quitar-la-advertencia-del-navegador).

## El comando de `--watch-command` no se inicia en Windows

`npm`, `npx` y otros scripts `.cmd` necesitan un shell. Agregue `--shell`.

## `Cannot load the custom middleware`

El archivo tiene un error, o no exporta una función. En un proyecto con `"type": "module"`, use `export default` u [otra extensión](https://github.com/okzgn/dx-server-js/blob/main/README.es.md#módulos-es).
