# DX Server 3.1.2: Cabeceras de seguridad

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

## Cuando algo se bloquea

La consola del navegador dice `violates the following Content Security Policy directive`. Usted puede:

*   Mover los scripts incrustados a archivos, y servir las bibliotecas desde su carpeta pública.
*   [Usar un proxy hacia la API](https://github.com/okzgn/dx-server-js/blob/main/README.es.md#proxy-hacia-una-api), para que tenga el mismo origen.
*   Con Webpack, elegir un `devtool` sin `eval`, como `source-map`.
*   Usar `--no-csp`, que quita esta cabecera y conserva las demás.

Para tener su propia política, use `--no-csp` y defina la cabecera en su [middleware](https://github.com/okzgn/dx-server-js/blob/main/README.es.md#middleware-personalizado):

```javascript dx-server.middleware.js
const policy = "default-src 'self'; script-src 'self' https://cdn.example.com";

module.exports = function(req, res, next){
    res.setHeader('Content-Security-Policy', policy);
    next();
};
```

## La política completa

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

## Las demás cabeceras

Se envían en ambos modos, también con `--no-csp`:

*   `Cross-Origin-Resource-Policy: same-origin`: otros sitios no pueden incluir sus archivos con `<img>` o `<script>`.
*   `Cross-Origin-Opener-Policy: same-origin`
*   `X-Frame-Options: SAMEORIGIN`
*   `X-Content-Type-Options: nosniff`
*   `Referrer-Policy: no-referrer`
*   `Origin-Agent-Cluster: ?1`

`Strict-Transport-Security` solo se envía con `--prod --ssl` y su propio certificado.
