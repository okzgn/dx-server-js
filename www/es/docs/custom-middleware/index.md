# DX Server 3.1.2: Middleware personalizado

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

## Proxy hacia una API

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

## Cambiar una cabecera

```javascript dx-server.middleware.js
module.exports = function(req, res, next){
    res.setHeader('X-Robots-Tag', 'noindex');
    next();
};
```

`res.setHeader` también reemplaza cualquiera de las [cabeceras de seguridad](https://github.com/okzgn/dx-server-js/blob/main/README.es.md#cabeceras-de-seguridad).

## Módulos ES

Use `export default` en un proyecto con `"type": "module"`:

```javascript dx-server.middleware.js
export default function(req, res, next){
    next();
}
```

O fije el formato con la extensión: `dx-server.middleware.cjs` o `dx-server.middleware.mjs`. Se carga el primer archivo que exista, en este orden: `.js`, `.cjs`, `.mjs`.

## Errores

| | `--dev` | `--prod` |
| :--- | :--- | :--- |
| El archivo no se puede cargar | Avisa una vez; las peticiones continúan sin él hasta que lo corrija | El servidor termina con el código `1` |
| Lanza un error, o su promesa se rechaza | Avisa; la petición continúa | La petición recibe un `500` y nunca continúa |

`--prod` es estricto porque su middleware puede ser lo que protege una página. El navegador solo recibe el código de estado de un error, nunca su mensaje ni su traza: ambos se muestran en su terminal.

## Peticiones `OPTIONS`

Su middleware también las recibe, incluidas las peticiones previas de CORS (preflight). Una petición previa que usted pasa a `next()` se responde con `204`. Si su middleware pide credenciales, deje pasar `OPTIONS`: los navegadores envían las peticiones previas sin ellas.

## Rutas reservadas

Estas rutas pertenecen a DX Server y no llegan a su middleware mientras están activas:

| Ruta | Método | Activa en |
| :--- | :--- | :--- |
| `/dx-client.js` | `GET` | `--dev` y `--prod` (en `--prod` es un script vacío) |
| `/dx-update` | `GET` | `--dev` |
| `/dx-start-update` | `GET` | `--dev` |
| `/dx-lang` | `POST` | `--dev`, salvo con `--no-lang` |

Con otro modo o método son rutas normales, pero `--cors` nunca se les aplica.
