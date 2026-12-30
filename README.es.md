# DX Server

[English](README.md) | **Español**

Un servidor de desarrollo y de producción para proyectos frontend. Sirve una carpeta, recarga el navegador cuando termina la compilación y avisa cuando falla. Funciona con cualquier empaquetador (bundler) que escriba en una terminal, y también sin ninguno.

```bash
npm install -D dx-server-js
npx dx-server-js
```

Sirve `www` en `http://localhost:8080` y lo abre en su navegador. No hay archivo de configuración.

*   **[Recarga automática](#recarga-automática)** de las pestañas abiertas, también después de reiniciar el servidor.
*   **[Lectura de la compilación](#lectura-de-la-compilación)**: conecte la salida de su empaquetador a DX Server y este sabrá si la compilación está en curso, terminó o falló.
*   **[Comandos al cambiar archivos](#comandos-al-cambiar-archivos)**: ejecute un linter o un compilador cuando cambien sus archivos.
*   **[Enrutamiento](#enrutamiento-y-archivo-alternativo)** para aplicaciones de una sola página y para sitios con muchas páginas.
*   **[Middleware personalizado](#middleware-personalizado)** en un solo archivo de Express: simule una API, use un proxy, agregue cabeceras.
*   **[HTTPS](#https)** con un certificado que se genera por usted, o con el suyo.
*   **[Archivos de traducción](#archivos-de-traducción)** que se guardan desde su propia página mientras desarrolla.
*   **[Modo de producción](#desarrollo-y-producción)** con compresión, caché y un cierre ordenado.

DX Server recarga la página completa. Si necesita reemplazar un módulo y conservar el estado de la página (HMR), use el servidor de desarrollo de su empaquetador.

**Contenido**

*   **Primeros pasos:** [Inicio rápido](#inicio-rápido) · [Elegir una configuración](#elegir-una-configuración) · [Desarrollo y producción](#desarrollo-y-producción)
*   **Guías:** [Recarga automática](#recarga-automática) · [Lectura de la compilación](#lectura-de-la-compilación) · [Comandos al cambiar archivos](#comandos-al-cambiar-archivos) · [Enrutamiento y archivo alternativo](#enrutamiento-y-archivo-alternativo) · [Middleware personalizado](#middleware-personalizado) · [HTTPS](#https) · [Archivos de traducción](#archivos-de-traducción) · [Parches para el frontend](#parches-para-el-frontend)
*   **Referencia:** [Línea de comandos](#línea-de-comandos) · [Acceso desde la red](#acceso-desde-la-red) · [Puertos y procesos](#puertos-y-procesos) · [Cabeceras de seguridad](#cabeceras-de-seguridad) · [Archivos y carpetas](#archivos-y-carpetas) · [Solución de problemas](#solución-de-problemas)
*   **Proyecto:** [Cómo contribuir](#cómo-contribuir) · [Licencia](#licencia)

## Primeros pasos

### Inicio rápido

De una carpeta vacía a una página que se recarga al guardarla, en cuatro pasos. Necesita Node.js 22.22.0 o superior.

#### 1. Instálelo en su proyecto

```bash
npm install -D dx-server-js
```

#### 2. Cree la página

DX Server sirve la carpeta `www`. Guarde esto como `www/index.html`:

```html www/index.html
<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <title>Mi app</title>
</head>
<body>
    <h1>Hola</h1>
</body>
</html>
```

#### 3. Inicie el servidor

```bash
npx dx-server-js
```

Su navegador abre `http://localhost:8080`. Edite `index.html`, guárdelo y la página se recarga.

> 💡 **Consejo:** si escribe CSS y JavaScript sin compilar, agregue `--no-bundler` y la página se recargará cuando cambie cualquier archivo. En [Elegir una configuración](#elegir-una-configuración) está el comando para cada tipo de proyecto.

#### 4. Guarde los comandos en `package.json`

```json package.json
{
  "scripts": {
    "dev": "dx-server-js",
    "start": "dx-server-js --prod --port 8080"
  }
}
```

`npm run dev` inicia el servidor de desarrollo y `npm start`, el de producción.

#### Estructura del proyecto

Solo la carpeta pública es obligatoria.

```text
my-app/
├─ www/                       Carpeta pública: todo lo que se sirve
│  ├─ index.html              Punto de entrada
│  └─ 404.html                Página para archivos que no existen (opcional)
├─ lang/                      Archivos de traducción (opcional)
├─ dx-server.middleware.js    Su middleware (opcional)
└─ dx-server/                 Estado interno: agréguela a .gitignore
```

### Elegir una configuración

Lo único que hay que decidir es cómo sabe DX Server que tiene que recargar la página.

| Su proyecto | Comando | La página se recarga cuando |
| :--- | :--- | :--- |
| HTML, CSS y JavaScript sin compilar | `npx dx-server-js --no-bundler` | Cambia cualquier archivo de la carpeta pública |
| Un empaquetador que reescribe `index.html` en cada compilación | `npx dx-server-js` | Cambia `index.html` |
| Un empaquetador que vigila los cambios (modo watch) | `npm run build:watch \| npx dx-server-js --built` | La compilación termina sin errores |
| Un comando de compilación que no vigila los cambios | `npx dx-server-js --no-bundler --watch ./src --watch-command "node build.js"` | Cambia un archivo fuente o su resultado |
| Producción | `npx dx-server-js --prod --port 8080` | Nunca |

Si sus archivos no están en `www`, agregue `--public ./dist` (o la carpeta de su compilación) a cualquiera de ellos.

### Desarrollo y producción

`--dev` es el modo por defecto. `--prod` es otro conjunto de valores por defecto, pensado para despliegues. No se pueden combinar.

| | `--dev` | `--prod` |
| :--- | :--- | :--- |
| Escucha en | `127.0.0.1`: solo su equipo | `::`: todas las interfaces de red |
| Puerto por defecto | `8080`, u `8443` con `--ssl` | `80`, o `443` con `--ssl` |
| Recarga automática y vigilancia de archivos | Sí | No |
| Archivos estáticos | Sin caché | En caché durante un día, comprimidos con gzip |
| Archivos HTML | Sin caché | Se validan de nuevo en cada petición (`no-cache` y `ETag`) |
| `POST /dx-lang` | Sí, solo desde su equipo | No |
| `Host` aceptado | Nombres locales y `--allow-host` | Cualquiera |
| Sitios que pueden leer las respuestas | Los locales | Cualquiera, sin credenciales |
| Cuando el puerto está ocupado | Detiene el servidor anterior del mismo proyecto | Termina con el código `1` |
| Abre el navegador | Sí | Solo cuando se inicia desde una terminal |
| Middleware que no se puede cargar | Avisa; las peticiones continúan sin él | El servidor no se inicia |
| Middleware que falla en una petición | Avisa; la petición continúa | La petición recibe un `500` |
| Falta `index.html` | Una página que lo espera y muestra el error de compilación | El archivo de `--fallback`, o un `404` vacío |
| Escribe en el disco | Archivos de estado en `dx-server/` | Nada, excepto con `--built` o con un certificado generado |

> ⚠️ **Advertencia:** `--dev` sirve su código fuente y tiene una ruta que escribe en el disco, sin autenticación. Nunca lo exponga a una red pública: despliegue con `--prod`.

#### Usarlo en producción

`--prod` usa los puertos `80` y `443`, que en Linux suelen requerir privilegios. Detrás de un proxy inverso, elija uno más alto y escuche solo en su equipo:

```bash
npx dx-server-js --prod --port 8080 --network 127.0.0.1
```

Funciona en sistemas de archivos de solo lectura. Si el sistema no tiene IPv6 y el inicio falla con `Server ADDRESS NOT AVAILABLE`, use `--network 0.0.0.0`.

Al recibir `SIGTERM` o `SIGINT` (Ctrl+C), el servidor deja de aceptar conexiones, permite que terminen las peticiones en curso y se cierra. Nunca tarda más de cinco segundos, así que es adecuado para contenedores y gestores de procesos.

## Guías

### Recarga automática

En `--dev`, DX Server agrega un pequeño script al principio del `<head>` de cada página HTML. El script mantiene una conexión abierta (Server-Sent Events) y recarga la página cuando el servidor lo indica. Sus archivos no se modifican.

La página se recarga dos segundos después del último cambio, así que guardar varios archivos a la vez produce una sola recarga.

#### Sin un empaquetador

```bash
npx dx-server-js --no-bundler
```

Cualquier cambio en la carpeta pública recarga la página: HTML, CSS, JavaScript, imágenes. También funciona en sitios con muchas páginas: `/about.html` y `/about/` reciben el script igualmente.

#### Con un empaquetador

Por defecto, DX Server espera a su compilación, porque recargar a la mitad de una muestra una página rota. Recarga:

*   cuando cambia `index.html`, o
*   cuando se conoce el estado de la compilación (vea [Lectura de la compilación](#lectura-de-la-compilación)), un segundo después de que los scripts, estilos y páginas de la carpeta pública dejan de cambiar, si la compilación terminó bien.

Si su empaquetador no reescribe `index.html`, use la lectura de la compilación.

#### Cuando el servidor se reinicia

Las pestañas abiertas se reconectan y se recargan solas una vez. Si vuelve a iniciar el servidor antes de un minuto, no se abre otra pestaña.

### Lectura de la compilación

Conecte la salida de su empaquetador a DX Server con una tubería (`|`). DX Server lee esa salida (build ingestion), detecta si la compilación está en curso, terminó o falló, y recarga el navegador solo cuando hay algo nuevo que ver.

```bash
npm run build:watch | npx dx-server-js --built
```

Funciona con cualquier herramienta que escriba su progreso, como Webpack, Vite, esbuild o `tsc`. La salida se sigue mostrando en su terminal, con sus colores.

```console
Compiling...
DX Server Build result: compilation
ERROR in ./src/app.js:3:1
DX Server Build result: error
Error keyword detected: \bERROR\b
```

Un error no recarga una página que funciona: usted conserva la última versión correcta mientras lo corrige. Si el empaquetador vació la carpeta pública, el navegador muestra la línea del error hasta que `index.html` vuelva a existir.

> 💡 **Consejo:** una tubería solo transmite la salida estándar. Algunas herramientas, como esbuild, escriben sus errores en la salida de error estándar: una ambas con `npm run build:watch 2>&1 | npx dx-server-js --built`.

#### Estados de la compilación

| Estado | Cuándo | Navegador |
| :--- | :--- | :--- |
| `compilation` | Al inicio, y cuando una línea anuncia una compilación (`Compiling...`, `building for production...`) | Espera |
| `built` | Aparece un patrón de éxito o, si no hay ninguno definido, hay salida nueva sin errores | Se recarga si los archivos cambiaron |
| `error` | Aparece un patrón de error | Conserva la página, o muestra el error si no hay `index.html` |

*   Los patrones de un fragmento de la salida se leen en orden: el error prevalece si está en una línea posterior a la del éxito.
*   **Sin patrones de éxito**, la salida que llega después de unos 1,5 segundos de silencio es una compilación nueva. No lo son los mensajes de una herramienta que solo espera, como `Watching for file changes.`.
*   **Con patrones de éxito**, solo un éxito o una compilación nueva ponen fin a un error. Use un texto que aparezca en todas las compilaciones correctas.

#### Elegir los patrones

Por defecto, un error es la palabra `ERROR` o el texto `bundle generation failed`. La palabra no se busca dentro de los nombres de archivo, y `Found 0 errors.` no es un error.

```bash
npm run build:watch | npx dx-server-js --built --built-confirm-keywords "compiled successfully" --built-error-keywords "SyntaxError, Failed to compile"
```

Cada lista reemplaza a la lista por defecto. Vea [cómo se escriben los patrones](#patrones).

Para compartir las reglas con su equipo de trabajo, guárdelas en un archivo:

```json build-rules.json
{
  "error": [
    "/\\bERROR\\b/i",
    { "pattern": "fatal: ", "literal": true }
  ],
  "confirm": [
    "/compiled successfully/i",
    { "pattern": "Found 0 errors", "flags": "i" }
  ]
}
```

```bash
npm run build:watch | npx dx-server-js --built --built-config ./build-rules.json
```

*   Cada elemento es un patrón, o un objeto con `pattern` y, opcionalmente, `flags` y `literal`. Con `"literal": true`, el texto se busca tal cual.
*   `--built-config` se puede repetir: las listas se unen en orden.
*   La lista de un archivo reemplaza a la lista por defecto, y la de la línea de comandos reemplaza a las de los archivos. Una lista vacía desactiva esa detección.
*   Un archivo que no existe, un JSON no válido o una regla no válida impiden el inicio, con el código `1`.

#### Solo la lectura

`--ingest` lee la compilación y ejecuta un comando cuando cambian los archivos, sin servidor HTTP:

```bash
npm run build:watch | npx dx-server-js --built --ingest --watch ./src --watch-command "npm run lint" --shell
```

Otro servidor `--dev` del mismo proyecto lee el estado que publica este proceso, así que el empaquetador y el servidor pueden ejecutarse en terminales distintas.

#### Detalles del análisis

*   Los colores y otras secuencias de la terminal se eliminan antes del análisis, aunque lleguen divididos.
*   Un patrón puede coincidir entre dos fragmentos de la salida si cabe en los últimos 256 caracteres del anterior más el nuevo. Una coincidencia que termina en una letra, un dígito o un guion bajo al final de un fragmento espera más salida, así que `Found 0 error` seguido de `s.` no es un error.
*   El detalle del error es la línea que lo contiene, recortada alrededor de la coincidencia cuando es muy larga.
*   La última salida se guarda en `dx-server/_built.tmp.stdout`, hasta un máximo de `--ingest-limit` bytes.
*   Cuando termina el proceso conectado por la tubería, se muestra una advertencia.
*   Con `--prod`, `--built` muestra la salida y registra el estado, sin recarga automática ni página de error.

### Comandos al cambiar archivos

Ejecute un comando cuando cambien los archivos de una carpeta:

```bash
npx dx-server-js --watch ./src --watch-command "node build.js"
```

El comando se ejecuta en la raíz del proyecto, una vez al inicio (o cuando se crea la carpeta) y después de cada cambio, cuando pasan `--watch-command-timeout` milisegundos (5 segundos por defecto) sin más cambios. En su terminal se muestra la salida del comando y, si falla, su código de salida.

*   **Las comillas** agrupan un argumento: `"node build.js --name 'a b'"`. Dentro de comillas dobles, `\"` es una comilla.
*   **`--shell`** ejecuta el comando en un shell. Lo necesita para las tuberías, para los comandos propios del shell y, en Windows, para `npm`, `npx` y otros scripts `.cmd`.
*   **`--watch-depth`** limita cuántos niveles de carpetas se vigilan, y **`--watch-ignore`** excluye rutas. Por defecto se excluyen `node_modules` y los archivos y carpetas ocultos (su nombre empieza con un punto).

La vigilancia funciona en `--dev` y en `--built --ingest`. Con `--prod`, estas opciones muestran una advertencia y se ignoran.

#### Cómo se detiene la ejecución anterior

Si el comando sigue en ejecución cuando tiene que empezar de nuevo, DX Server lo detiene primero:

*   **Linux y macOS:** `SIGTERM` a su grupo de procesos y, después de un segundo, `SIGKILL` si queda alguno. Un proceso que salió del grupo no se detiene.
*   **Windows:** `taskkill /T /F` al proceso y a sus hijos. Si el proceso principal ya había terminado, no se buscan sus hijos.

Si no se pueden detener a tiempo, se muestra una advertencia y la siguiente ejecución empieza de todos modos.

### Enrutamiento y archivo alternativo

Pedir una página y pedir un archivo son cosas distintas, y DX Server las distingue por la ruta y por la cabecera `Accept`.

| Petición | Respuesta |
| :--- | :--- |
| Un archivo que existe | El archivo |
| Una carpeta con su propio `index.html` (`/about/`) | Esa página; `/about` redirige a `/about/` |
| Cualquier otra página a la que navegue el navegador (`/users/42`, `/users/jane.doe`) | `index.html`, para que su enrutador se encargue de la ruta |
| Un archivo que no existe (`/app.js`, `/logo.png`) | El archivo alternativo |
| Un `fetch` a una ruta que no existe, u otro método (`POST`) que nada atiende | El archivo alternativo |
| Archivos y carpetas ocultos (`/.git/config`) | El archivo alternativo: nunca se sirven, excepto `.well-known/` |

Una navegación es un `GET` o `HEAD` que acepta `text/html`. Una ruta con la extensión de un tipo de archivo conocido (scripts, estilos, imágenes, fuentes, multimedia, documentos, archivos comprimidos) siempre es un archivo.

`index.html` se mantiene en memoria y se vuelve a leer cuando cambia.

#### El archivo alternativo

El archivo alternativo (fallback) es el `404.html` de la carpeta pública, si existe. `--fallback` elige otro archivo de esa carpeta, y **el nombre del archivo es el código de estado HTTP**:

```bash
npx dx-server-js --prod --fallback 403.html
```

*   `404.html` responde `404 Not Found`.
*   `403.html` responde `403 Forbidden`.
*   `200.html` responde `200 OK`.

Un nombre que no es un código de estado, y los códigos que no pueden tener contenido (`204`, `205` y `304`), responden `404`. Sin un archivo alternativo, la respuesta es un `404` vacío.

### Middleware personalizado

Cree `dx-server.middleware.js` en la raíz de su proyecto. Es un middleware de Express que recibe cada petición antes que los archivos:

```javascript dx-server.middleware.js
module.exports = function(req, res, next){
    if(req.path === '/api/user'){
        return res.json({ name: 'Ada' });
    }
    next();
};
```

En `--dev` puede crear, editar o eliminar el archivo sin reiniciar el servidor. Entre un cambio y otro, el módulo sigue cargado, así que sus variables conservan sus valores, igual que en `--prod`. Los módulos que este requiere no se vuelven a cargar.

#### Proxy hacia una API

Su página y su API comparten el origen, así que no hay que configurar CORS:

```javascript dx-server.middleware.js
const http = require('http');

module.exports = function(req, res, next){
    if(!req.path.startsWith('/api/')){ return next(); }

    const request = http.request({
        host: '127.0.0.1',
        port: 4000,
        method: req.method,
        path: req.url,
        headers: req.headers
    }, function(response){
        res.writeHead(response.statusCode, response.headers);
        response.pipe(res);
    });
    request.on('error', function(){ res.status(502).end(); });
    req.pipe(request);
};
```

El contenido de las peticiones llega a su middleware sin procesar, así que puede transmitirlo a medida que llega. Para leer JSON, instale Express en su proyecto y use `express.json()`.

#### Cambiar una cabecera

```javascript dx-server.middleware.js
module.exports = function(req, res, next){
    res.setHeader('X-Robots-Tag', 'noindex');
    next();
};
```

`res.setHeader` también reemplaza cualquiera de las [cabeceras de seguridad](#cabeceras-de-seguridad).

#### Módulos ES

Use `export default` en un proyecto con `"type": "module"`:

```javascript dx-server.middleware.js
export default function(req, res, next){
    next();
}
```

O fije el formato con la extensión: `dx-server.middleware.cjs` o `dx-server.middleware.mjs`. Se carga el primer archivo que exista, en este orden: `.js`, `.cjs`, `.mjs`.

#### Errores

| | `--dev` | `--prod` |
| :--- | :--- | :--- |
| El archivo no se puede cargar | Avisa una vez; las peticiones continúan sin él hasta que lo corrija | El servidor termina con el código `1` |
| Lanza un error, o su promesa se rechaza | Avisa; la petición continúa | La petición recibe un `500` y nunca continúa |

`--prod` es estricto porque su middleware puede ser lo que protege una página. El navegador solo recibe el código de estado de un error, nunca su mensaje ni su traza: ambos se muestran en su terminal.

#### Peticiones `OPTIONS`

Su middleware también las recibe, incluidas las peticiones previas de CORS (preflight). Una petición previa que usted pasa a `next()` se responde con `204`. Si su middleware pide credenciales, deje pasar `OPTIONS`: los navegadores envían las peticiones previas sin ellas.

#### Rutas reservadas

Estas rutas pertenecen a DX Server y no llegan a su middleware mientras están activas:

| Ruta | Método | Activa en |
| :--- | :--- | :--- |
| `/dx-client.js` | `GET` | `--dev` y `--prod` (en `--prod` es un script vacío) |
| `/dx-update` | `GET` | `--dev` |
| `/dx-start-update` | `GET` | `--dev` |
| `/dx-lang` | `POST` | `--dev`, salvo con `--no-lang` |

Con otro modo o método son rutas normales, pero `--cors` nunca se les aplica.

### HTTPS

`--ssl` sirve su proyecto con HTTPS, con un certificado que DX Server genera por usted o con el suyo:

```bash
npx dx-server-js --ssl
```

Abre `https://localhost:8443` con un certificado generado por `mkcert`. El navegador muestra una advertencia hasta que usted confíe en la autoridad de certificación local.

#### Quitar la advertencia del navegador

Agregue `dx-server/self-signed-certificates/ca.crt` a las autoridades de confianza de su sistema o navegador. Se hace una sola vez: la autoridad se reutiliza cuando se renueva el certificado.

> ⚠️ **Advertencia:** mantenga en privado `ca.key`, que está en la misma carpeta. Quien la tenga puede crear certificados en los que su navegador confía. La carpeta tiene un `.gitignore`, y en Linux y macOS solo su usuario puede leer las claves.

#### Nombres del certificado

Cubre `localhost`, `127.0.0.1` y `::1`. Cuando se puede acceder al servidor desde su red (`--network 0.0.0.0`, o `--prod`), también cubre el nombre y las direcciones de su equipo, así que un teléfono puede usar HTTPS una vez que confía en `ca.crt`.

El certificado se genera de nuevo cuando le queda menos de una semana de validez, o cuando no cubre los nombres y direcciones actuales. Solo se crea una autoridad nueva, con una advertencia, cuando la anterior no existe, no es válida o vence en menos de 30 días.

#### Usar su propio certificado

```bash
npx dx-server-js --prod --ssl --cert ./fullchain.crt --key ./private.key
```

Se necesitan los dos archivos. Si falta uno o no se corresponden, el servidor termina con el código `1` antes de tocar el puerto: nunca usa en su lugar un certificado generado. Estos archivos nunca se sirven, aunque estén dentro de la carpeta pública.

### Archivos de traducción

En `--dev`, su página puede guardar sus propios archivos de traducción. Es útil para editar los textos en la misma página, o para crear un pequeño panel de traducción.

```javascript
fetch('/dx-lang', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
        dir: 'es',
        code: 'navbar',
        keys: { welcome: '¡Hola! Esta es mi app.' }
    })
});
```

Guarda `lang/es/navbar.json`. Las carpetas se crean cuando no existen, y `--lang` cambia la principal.

#### Reglas

*   Envíe todas las claves del archivo: puede editar y agregar claves, pero **se rechaza una petición a la que le falte una clave existente**, en cualquier nivel. Nadie elimina una traducción por accidente.
*   `dir` y `code` son nombres simples, válidos en todos los sistemas: sin `/`, `\` ni ninguno de `<>:"|?*`, sin un punto o un espacio al final, y distintos de los nombres reservados de Windows (`con`, `nul`...).
*   El contenido de la petición tiene un límite de 1 MB.
*   Se conserva el formato de un archivo existente: su sangría, sus finales de línea y su última línea. Los archivos nuevos usan dos espacios.
*   El archivo se reemplaza en un solo paso, y varios servidores pueden guardar el mismo archivo: se esperan entre sí con un archivo de bloqueo en la carpeta `lang`. Los editores de texto no participan en ese bloqueo.

#### Códigos de estado

| Código | Significado |
| :--- | :--- |
| `200` | Guardado |
| `400` | El contenido no es válido, o faltan claves existentes |
| `403` | La petición no está permitida (vea más abajo) |
| `409` | El archivo existente no es un objeto JSON |
| `503` | Otro servidor está guardando el mismo archivo: inténtelo de nuevo |
| `500` | No se pudo escribir el archivo |

#### Quién puede guardar

Por defecto, solo las páginas de este servidor abiertas en su equipo. La petición debe tener el mismo origen que el servidor, y dirigirse a `localhost`, a una dirección IP, al nombre de su equipo o a un nombre de `--allow-host`.

*   **Otros dispositivos de su red** pueden guardar cuando usa `--network` con una dirección de red, por ejemplo `--network 0.0.0.0`. También lo necesita cuando el servidor se ejecuta en Docker, WSL o una máquina virtual.
*   **`--lang-allow-from 192.168.1.0/24`** lo limita a esas direcciones. Se fija en el equipo que se conecta, nunca en una dirección escrita en una cabecera.
*   **Proxies:** sin acceso desde la red, se rechazan las peticiones con cabeceras de reenvío (`Forwarded`, `X-Forwarded-*`, `Via`...). `--lang-reject-proxy` las rechaza también con acceso desde la red. Un proxy que no envía esas cabeceras parece su propio equipo.
*   **`--no-lang`** desactiva esta función.

### Parches para el frontend

`--frontend` agrega algunos parches a sus páginas mientras desarrolla. Se ejecutan antes que sus scripts.

```bash
npx dx-server-js --frontend --frontend-fetch-timeout 10000
```

*   **`fetch` con un tiempo límite.** Una petición sin respuesta en 30 segundos se cancela, con una advertencia en la consola, para que un bucle de peticiones no congele el navegador. El límite termina cuando llega la respuesta: no se cancelan los contenidos lentos ni las transmisiones continuas. No se modifican las llamadas con su propio `signal`, ni las hechas con un objeto `Request`.
*   **Errores legibles.** `console.error` también muestra el error como texto, para teléfonos y consolas que no permiten inspeccionar objetos.
*   **Navegadores antiguos.** Se agregan `Object.hasOwn` y `Promise.prototype.finally` cuando faltan.

## Referencia

### Línea de comandos

Todos los ajustes son opciones del comando: no hay archivo de configuración. Un valor puede ir después de un espacio o de un signo igual: `--port 3000` o `--port=3000`.

```bash
npx dx-server-js [opciones]
```

`npx dx-server-js --help` muestra esta lista en su terminal, en inglés.

#### Modos

| Opción | Por defecto | Descripción |
| :--- | :--- | :--- |
| `--dev` | activada | [Modo de desarrollo](#desarrollo-y-producción). |
| `--prod` | desactivada | [Modo de producción](#desarrollo-y-producción). |
| `--no-bundler` | desactivada | Recarga con cualquier cambio, sin esperar una compilación. Vea [Recarga automática](#recarga-automática). Solo en `--dev`. |
| `--built` | desactivada | Lee la compilación que llega a DX Server por una tubería. Vea [Lectura de la compilación](#lectura-de-la-compilación). |
| `--ingest` | desactivada | Solo lee la compilación y ejecuta el comando de `--watch-command`, sin servidor HTTP. Requiere `--built`. |

#### Opciones del servidor

| Opción | Por defecto | Descripción |
| :--- | :--- | :--- |
| `--port <número>` | `8080` en `--dev`, `80` en `--prod` | Puerto, de 1 a 65535. Con `--ssl`, los valores por defecto son `8443` y `443`. |
| `--network <ip>` | `127.0.0.1` en `--dev`, `::` en `--prod` | Dirección en la que escucha: IPv4, IPv6 o `localhost`. `0.0.0.0` son todas las interfaces IPv4. Vea [Acceso desde la red](#acceso-desde-la-red). |
| `--allow-host <nombre>` | ninguno | Acepta este nombre en la cabecera `Host`. `.example.com` incluye sus subdominios. Se puede repetir. Solo en `--dev`. |
| `--cors <orígenes>` | Los locales en `--dev`, cualquiera en `--prod` | Orígenes separados por comas que pueden leer las respuestas, con credenciales. `"*"` es cualquier origen, sin credenciales. |
| `--no-csp` | desactivada | No envía la cabecera `Content-Security-Policy`. Vea [Cabeceras de seguridad](#cabeceras-de-seguridad). |
| `--kill` | desactivada | Detiene cualquier proceso que escuche en el puerto. Vea [Puertos y procesos](#puertos-y-procesos). |
| `--no-kill` | desactivada | No detiene nada, ni siquiera el servidor anterior de este proyecto. |
| `--no-open` | desactivada | No abre el navegador. |
| `--silent` | desactivada | Muestra solo los errores. También oculta la salida de la compilación conectada por la tubería. |

#### Archivos y caché

| Opción | Por defecto | Descripción |
| :--- | :--- | :--- |
| `--root <ruta>` | Directorio actual | Raíz del proyecto. En ella se buscan las carpetas `www`, `lang` y `dx-server`, y el middleware. Debe existir. |
| `--public <ruta>` | `www` | Carpeta que se sirve. Debe existir; la carpeta por defecto se puede crear después. |
| `--fallback <ruta>` | `404.html` | Página para los archivos que no existen, relativa a la carpeta pública. Su nombre es el [código de estado HTTP](#el-archivo-alternativo). |
| `--cache <ms>` | `86400000` en `--prod`, `0` en `--dev` | Cuánto tiempo conservan los navegadores los archivos estáticos: `0`, o un minuto o más. Los archivos HTML nunca se guardan en caché. |

#### Opciones de HTTPS

| Opción | Por defecto | Descripción |
| :--- | :--- | :--- |
| `--ssl` | desactivada | Usa [HTTPS](#https), con un certificado generado, salvo que indique el suyo. |
| `--no-ssl` | activada | Usa HTTP. |
| `--cert <ruta>` | ninguno | Su certificado. Requiere `--ssl` y `--key`. |
| `--key <ruta>` | ninguna | Clave privada de su certificado. Requiere `--ssl` y `--cert`. |

#### Opciones de vigilancia

| Opción | Por defecto | Descripción |
| :--- | :--- | :--- |
| `--watch <ruta>` | ninguna | Otra carpeta que vigilar. La requieren las opciones siguientes. |
| `--watch-command <cmd>` | ninguno | [Comando que se ejecuta](#comandos-al-cambiar-archivos) al inicio y cuando cambia esa carpeta. |
| `--watch-command-timeout <ms>` | `5000` | Tiempo sin cambios antes de ejecutar el comando. |
| `--watch-depth <número>` | `5` | Niveles de carpetas que se vigilan, de 1 a 25. |
| `--watch-ignore <lista>` | `node_modules` y archivos ocultos | [Patrones](#patrones) de las rutas que se ignoran, comparados con la ruta completa. |
| `--shell` | desactivada | Ejecuta el comando en un shell. Requiere `--watch-command`. |

#### Opciones de lectura de la compilación

Todas requieren `--built`.

| Opción | Por defecto | Descripción |
| :--- | :--- | :--- |
| `--built-confirm-keywords <lista>` | ninguno | [Patrones](#patrones) de una compilación correcta. |
| `--built-error-keywords <lista>` | `\bERROR\b, bundle generation failed` | [Patrones](#patrones) de una compilación fallida. |
| `--built-config <archivo>` | ninguno | Archivo JSON con las [reglas](#elegir-los-patrones). Se puede repetir. |
| `--ingest-limit <bytes>` | `1048576` | Tamaño de la salida que se conserva, de 1 KB a 10 MB. |

#### Opciones de traducción

Todas son para `--dev`. Vea [Archivos de traducción](#archivos-de-traducción).

| Opción | Por defecto | Descripción |
| :--- | :--- | :--- |
| `--lang <ruta>` | `lang` | Carpeta de los archivos de traducción. Se crea con el primero. |
| `--no-lang` | desactivada | Desactiva `POST /dx-lang`. |
| `--lang-allow-from <ip-o-cidr>` | ninguna | Acepta solo estas direcciones, por ejemplo `192.168.1.0/24`. Se puede repetir. Por sí sola no da acceso desde la red. |
| `--lang-reject-proxy` | desactivada | Rechaza las peticiones que llegan a través de un proxy, también con acceso desde la red. |

#### Opciones del frontend

| Opción | Por defecto | Descripción |
| :--- | :--- | :--- |
| `--frontend` | desactivada | Agrega los [parches para el frontend](#parches-para-el-frontend). Solo en `--dev`. |
| `--frontend-fetch-timeout <ms>` | `30000` | Tiempo de espera de la respuesta de un `fetch`. Requiere `--frontend`. |

#### Información

| Opción | Por defecto | Descripción |
| :--- | :--- | :--- |
| `--help` | desactivada | Muestra las opciones y termina. |
| `--version` | desactivada | Muestra la versión y termina. |

#### Rutas

Las rutas relativas parten del directorio actual, como en cualquier otro comando. Solo `--fallback` parte de la carpeta pública, y debe estar dentro de ella.

#### Valores no válidos

DX Server nunca sirve una carpeta, un puerto o un certificado distinto del que usted pidió:

*   **Termina con el código `1`** cuando una opción no existe, un puerto o una dirección no es válido, no existe la carpeta de `--root` o de `--public` o un certificado, o dos opciones se contradicen (`--dev --prod`, `--ssl --no-ssl`, `--kill --no-kill`).
*   **Muestra una advertencia** cuando un número no es válido (y usa el valor por defecto), cuando el archivo de `--fallback` no existe (y responde con un `404` vacío) y cuando una opción no tiene efecto junto con las demás.

#### Patrones

`--built-confirm-keywords`, `--built-error-keywords` y `--watch-ignore` son listas de expresiones regulares separadas por comas.

*   Escríbalas como texto (`Failed to compile`) o entre barras con indicadores (`/FAIL/`, `/fatal: \d+/i`).
*   En las listas de la compilación, el texto sin barras no distingue mayúsculas de minúsculas, y `/FAIL/` sí. En `--watch-ignore`, ambos las distinguen.
*   Una coma dentro de barras, `{}`, `()` o `[]` forma parte del patrón. En cualquier otro lugar, escriba `\,`.
*   Las listas de la compilación aceptan los indicadores `d`, `i`, `m`, `s` y `u`. `--watch-ignore` ignora `g` e `y`, con una advertencia.
*   Un patrón que no es válido se busca tal como está escrito, con una advertencia. En `--watch-ignore` es el nombre de un archivo o carpeta.

### Acceso desde la red

`--dev` escucha solo en su equipo. Para abrirlo desde un teléfono u otro equipo:

```bash
npx dx-server-js --network 0.0.0.0
```

Después use la dirección de su equipo, por ejemplo `http://192.168.1.20:8080`. DX Server muestra una advertencia, porque cualquiera en esa red puede leer su código fuente.

#### Docker, WSL y máquinas virtuales

El navegador está fuera del contenedor, así que el servidor debe escuchar en la red del contenedor:

```bash
npx dx-server-js --network 0.0.0.0 --no-open
```

Si otro contenedor lo llama por su nombre de servicio, agréguelo: `--allow-host web`.

#### Sus propios nombres de dominio

`--dev` solo responde cuando el `Host` de la petición es uno de estos. Cualquier otro recibe un `403`:

*   `localhost` y `*.localhost`
*   Una dirección IP
*   El nombre de su equipo
*   Los nombres de `--allow-host`

Esto impide que un sitio web lea su servidor a través de un dominio que apunta a su equipo (DNS rebinding). Si usa un túnel, un proxy inverso o un nombre de `/etc/hosts`, agréguelo:

```bash
npx dx-server-js --allow-host app.test --allow-host .example.com
```

#### Otros orígenes (CORS)

Sin `--cors`, `--dev` solo permite que lean sus respuestas las páginas locales: `localhost`, `127.0.0.1` y `[::1]` en cualquier puerto, y las páginas con el mismo nombre de host que el servidor. Si su frontend está en otro lugar, indíquelo:

```bash
npx dx-server-js --cors "http://localhost:3000, https://app.test"
```

Esos orígenes pueden enviar credenciales (cookies, autenticación HTTP). «Cualquier origen», con `"*"` o por defecto en `--prod`, nunca puede.

### Puertos y procesos

Cuando el puerto está libre, DX Server no detiene nada. Cuando está ocupado:

| | Por defecto | Con `--kill` | Con `--no-kill` |
| :--- | :--- | :--- | :--- |
| `--dev` | Detiene el servidor `--dev` anterior del mismo proyecto, y el comando que este ejecuta al cambiar los archivos. Si es otro programa, termina con el código `1` y muestra el identificador del proceso. | Detiene el proceso que escucha en el puerto | Termina con el código `1` |
| `--prod` | Termina con el código `1` | Detiene el proceso que escucha en el puerto | Termina con el código `1` |

> ⚠️ **Advertencia:** `--kill` detiene lo que sea que escuche ahí: una base de datos, un contenedor de Docker. Solo detiene ese proceso, en ese puerto y en una dirección que entre en conflicto con la suya.

`localhost` puede ser `127.0.0.1` o `::1`, así que un proceso que escucha en cualquiera de las dos, o en todas las interfaces, cuenta como que usa el puerto. Windows y macOS permitirían que dos servidores lo compartieran, y su navegador podría llegar al equivocado.

El proceso se busca con `lsof` o `ss` en Linux y macOS, y con `netstat` en Windows. Se detiene con `SIGTERM` y después `SIGKILL`, o con `taskkill /F` en Windows.

### Cabeceras de seguridad

DX Server envía las cabeceras de [helmet](https://helmetjs.github.io/) en ambos modos. La que usted notará es `Content-Security-Policy` (CSP), que decide qué puede cargar su página.

| Su página quiere | `--dev` | `--prod` |
| :--- | :--- | :--- |
| Ejecutar un `<script>` incrustado en el HTML | Permitido | **Bloqueado** |
| Ejecutar un script de un CDN | **Bloqueado** | **Bloqueado** |
| Usar `eval` | **Bloqueado** | **Bloqueado** |
| Usar `onclick="..."` en el HTML | **Bloqueado** | **Bloqueado** |
| Usar estilos incrustados en el HTML | Permitido | Permitido |
| Cargar una hoja de estilos de un CDN (Google Fonts) | **Bloqueado** | Permitido con HTTPS |
| Cargar fuentes de otro sitio | Permitido con HTTPS | Permitido con HTTPS |
| Mostrar imágenes de otro sitio | **Bloqueado** | **Bloqueado** |
| Mostrar imágenes `data:` | Permitido | Permitido |
| Mostrar imágenes `blob:` | Permitido | **Bloqueado** |
| Llamar a una API de otro origen | Permitido | **Bloqueado** |

#### Cuando algo se bloquea

La consola del navegador dice `violates the following Content Security Policy directive`. Usted puede:

*   Mover los scripts incrustados a archivos, y servir las bibliotecas desde su carpeta pública.
*   [Usar un proxy hacia la API](#proxy-hacia-una-api), para que tenga el mismo origen.
*   Con Webpack, elegir un `devtool` sin `eval`, como `source-map`.
*   Usar `--no-csp`, que quita esta cabecera y conserva las demás.

Para tener su propia política, use `--no-csp` y defina la cabecera en su [middleware](#middleware-personalizado):

```javascript dx-server.middleware.js
const policy = "default-src 'self'; script-src 'self' https://cdn.example.com";

module.exports = function(req, res, next){
    res.setHeader('Content-Security-Policy', policy);
    next();
};
```

#### La política completa

| Directiva | `--dev` | `--prod` |
| :--- | :--- | :--- |
| `default-src` | `'self'` | `'self'` |
| `script-src` | `'self' 'unsafe-inline'` | `'self'` |
| `script-src-attr` | `'none'` | `'none'` |
| `style-src` | `'self' 'unsafe-inline'` | `'self' https: 'unsafe-inline'` |
| `img-src` | `'self' data: blob:` | `'self' data:` |
| `font-src` | `'self' https: data:` | `'self' https: data:` |
| `connect-src` | `'self' *` | `'self'`, por `default-src` |
| `object-src` | `'none'` | `'none'` |
| `base-uri`, `form-action`, `frame-ancestors` | `'self'` | `'self'` |
| `upgrade-insecure-requests` | Con `--ssl` | Con `--ssl` |

#### Las demás cabeceras

Se envían en ambos modos, también con `--no-csp`:

*   `Cross-Origin-Resource-Policy: same-origin`: otros sitios no pueden incluir sus archivos con `<img>` o `<script>`.
*   `Cross-Origin-Opener-Policy: same-origin`
*   `X-Frame-Options: SAMEORIGIN`
*   `X-Content-Type-Options: nosniff`
*   `Referrer-Policy: no-referrer`
*   `Origin-Agent-Cluster: ?1`

`Strict-Transport-Security` solo se envía con `--prod --ssl` y su propio certificado.

### Archivos y carpetas

DX Server guarda su estado en la carpeta `dx-server` de su proyecto. Agréguela a `.gitignore`. Puede eliminarla cuando el servidor está detenido, pero después tendrá que confiar en un nuevo `ca.crt`.

| Archivo | Contenido |
| :--- | :--- |
| `_buildStatus.tmp` | Estado de la compilación y su error: `{"state":"error","error":"..."}`. Se reemplaza en un solo paso, así que nunca se lee a medio escribir. |
| `_built.tmp` | Estado de la compilación como texto (`compilation`, `built`, `error`), para otros programas y versiones anteriores. |
| `_error.tmp` | Línea del último error de compilación, para otros programas y versiones anteriores. |
| `_built.tmp.stdout` | Última salida de la compilación conectada por la tubería, sin colores. Es el único de los archivos de la compilación que se conserva cuando el servidor se detiene. |
| `_browserOpen.tmp` | Hay una pestaña abierta: el siguiente inicio no abre otra. |
| `_server-<port>.tmp` | Identificador del proceso del servidor `--dev` de ese puerto. |
| `self-signed-certificates/` | Certificado generado (`cert.crt`, `cert.key`) y su autoridad (`ca.crt`, `ca.key`). |

`--prod` escribe los archivos de la compilación solo con `--built`, y los certificados solo con `--ssl` sin `--cert` ni `--key`.

Esta carpeta, su middleware y los archivos de `--cert` y `--key` nunca se sirven, ni siquiera con `--public .` o a través de un enlace simbólico.

### Solución de problemas

#### La página no se recarga

*   **No usa un empaquetador:** agregue `--no-bundler`. Por defecto, DX Server espera a que cambie `index.html`.
*   **Su empaquetador no reescribe `index.html`:** use la [lectura de la compilación](#lectura-de-la-compilación).
*   **Conecta la compilación con una tubería y se queda en `error`:** con `--built-confirm-keywords`, solo ese texto pone fin a un error. Compruebe que aparece en todas las compilaciones correctas.
*   **No se detectan los errores:** es posible que vayan a la salida de error estándar, que una tubería no transmite. [Una ambas salidas](#lectura-de-la-compilación) con `2>&1`.
*   **La página no tiene el script `/dx-client.js`:** solo se agrega en `--dev`, a las páginas que sirve DX Server.

#### `Server PORT IN USE`

Otro programa usa el puerto. Deténgalo, elija otro puerto con `--port`, o [deténgalo con `--kill`](#puertos-y-procesos).

#### `Server PORT requires elevated privileges`

Los puertos inferiores a 1024 requieren privilegios en algunos sistemas, y Windows reserva algunos rangos. Use otro, por ejemplo `--port 8080`.

#### `Request rejected, untrusted "Host" header`

El servidor responde `403` porque usted lo abrió con un nombre que no conoce. Agréguelo con [`--allow-host`](#sus-propios-nombres-de-dominio).

#### Funciona en `--dev` y no en `--prod`

Casi siempre es la [Content-Security-Policy](#cabeceras-de-seguridad): `--prod` bloquea los scripts incrustados y las llamadas a otros orígenes. La consola del navegador indica cuál.

#### Otro dispositivo no puede abrirlo

`--dev` solo escucha en su equipo. Use [`--network 0.0.0.0`](#acceso-desde-la-red), y compruebe que el cortafuegos (firewall) permite el puerto.

#### El navegador dice que la conexión no es privada

El certificado está firmado por una autoridad que su sistema aún no conoce. [Confíe en `ca.crt`](#quitar-la-advertencia-del-navegador).

#### El comando de `--watch-command` no se inicia en Windows

`npm`, `npx` y otros scripts `.cmd` necesitan un shell. Agregue `--shell`.

#### `Cannot load the custom middleware`

El archivo tiene un error, o no exporta una función. En un proyecto con `"type": "module"`, use `export default` u [otra extensión](#módulos-es).

## Proyecto

### Cómo contribuir

DX Server es JavaScript puro que Node.js ejecuta tal cual, sin un paso de compilación. Para comprobar un cambio:

```bash
npm install
npm run lint
npm test
```

*   `bin/index.js` solo inicia el programa. El código está en `lib/`, con un módulo para cada parte: configuración, HTTPS, puerto, recarga automática, lectura de la compilación, vigilancia, enrutamiento.
*   `lib/client/` es el código que se ejecuta en el navegador. Está escrito en ES5, para navegadores antiguos.
*   `test/` tiene pruebas unitarias y pruebas que inician servidores reales en puertos libres. `DX_SERVER_BIN` las ejecuta con otra compilación de DX Server.
*   `www/` es el sitio de la documentación. `node bin/index.js --no-bundler` lo abre. Las tipografías de `www/fonts/` tienen su propia licencia, junto a ellas.

**`README.md` es la fuente de la documentación**, y `README.es.md` es la de su traducción al español, con los mismos títulos en el mismo orden. Las páginas de `www/docs/` y `www/es/docs/` se generan a partir de ellos: después de editar uno, actualice el otro, ejecute `npm run docs` y haga commit del resultado. Una prueba falla si lo olvida. La primera línea de un bloque de código puede tener el nombre de su archivo después del lenguaje, como `json package.json`.

Las pruebas se ejecutan en Linux, Windows y macOS, con Node.js 22.22, 24 y 26, en cada push y pull request.

Los informes de seguridad son privados: vea [SECURITY.md](SECURITY.md). Los cambios de cada versión están en [CHANGELOG.md](CHANGELOG.md).

#### Licencia

[MIT](LICENSE). Copyright © 2026 [OKZGN](https://okzgn.com).
