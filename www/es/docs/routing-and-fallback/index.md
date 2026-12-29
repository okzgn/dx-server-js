# DX Server 3.1.2: Enrutamiento y archivo alternativo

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

## El archivo alternativo

El archivo alternativo (fallback) es el `404.html` de la carpeta pública, si existe. `--fallback` elige otro archivo de esa carpeta, y **el nombre del archivo es el código de estado HTTP**:

```bash
npx dx-server-js --prod --fallback 403.html
```

*   `404.html` responde `404 Not Found`.
*   `403.html` responde `403 Forbidden`.
*   `200.html` responde `200 OK`.

Un nombre que no es un código de estado, y los códigos que no pueden tener contenido (`204`, `205` y `304`), responden `404`. Sin un archivo alternativo, la respuesta es un `404` vacío.
