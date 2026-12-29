# DX Server 3.1.2: Lectura de la compilación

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

## Estados de la compilación

| Estado | Cuándo | Navegador |
| :--- | :--- | :--- |
| `compilation` | Al inicio, y cuando una línea anuncia una compilación (`Compiling...`, `building for production...`) | Espera |
| `built` | Aparece un patrón de éxito o, si no hay ninguno definido, hay salida nueva sin errores | Se recarga si los archivos cambiaron |
| `error` | Aparece un patrón de error | Conserva la página, o muestra el error si no hay `index.html` |

*   Los patrones de un fragmento de la salida se leen en orden: el error prevalece si está en una línea posterior a la del éxito.
*   **Sin patrones de éxito**, la salida que llega después de unos 1,5 segundos de silencio es una compilación nueva. No lo son los mensajes de una herramienta que solo espera, como `Watching for file changes.`.
*   **Con patrones de éxito**, solo un éxito o una compilación nueva ponen fin a un error. Use un texto que aparezca en todas las compilaciones correctas.

## Elegir los patrones

Por defecto, un error es la palabra `ERROR` o el texto `bundle generation failed`. La palabra no se busca dentro de los nombres de archivo, y `Found 0 errors.` no es un error.

```bash
npm run build:watch | npx dx-server-js --built --built-confirm-keywords "compiled successfully" --built-error-keywords "SyntaxError, Failed to compile"
```

Cada lista reemplaza a la lista por defecto. Vea [cómo se escriben los patrones](https://github.com/okzgn/dx-server-js/blob/main/README.es.md#patrones).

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

## Solo la lectura

`--ingest` lee la compilación y ejecuta un comando cuando cambian los archivos, sin servidor HTTP:

```bash
npm run build:watch | npx dx-server-js --built --ingest --watch ./src --watch-command "npm run lint" --shell
```

Otro servidor `--dev` del mismo proyecto lee el estado que publica este proceso, así que el empaquetador y el servidor pueden ejecutarse en terminales distintas.

## Detalles del análisis

*   Los colores y otras secuencias de la terminal se eliminan antes del análisis, aunque lleguen divididos.
*   Un patrón puede coincidir entre dos fragmentos de la salida si cabe en los últimos 256 caracteres del anterior más el nuevo. Una coincidencia que termina en una letra, un dígito o un guion bajo al final de un fragmento espera más salida, así que `Found 0 error` seguido de `s.` no es un error.
*   El detalle del error es la línea que lo contiene, recortada alrededor de la coincidencia cuando es muy larga.
*   La última salida se guarda en `dx-server/_built.tmp.stdout`, hasta un máximo de `--ingest-limit` bytes.
*   Cuando termina el proceso conectado por la tubería, se muestra una advertencia.
*   Con `--prod`, `--built` muestra la salida y registra el estado, sin recarga automática ni página de error.
