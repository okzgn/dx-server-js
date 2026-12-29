# DX Server 3.1.2: Comandos al cambiar archivos

Ejecute un comando cuando cambien los archivos de una carpeta:

```bash
npx dx-server-js --watch ./src --watch-command "node build.js"
```

El comando se ejecuta en la raíz del proyecto, una vez al inicio (o cuando se crea la carpeta) y después de cada cambio, cuando pasan `--watch-command-timeout` milisegundos (5 segundos por defecto) sin más cambios. En su terminal se muestra la salida del comando y, si falla, su código de salida.

*   **Las comillas** agrupan un argumento: `"node build.js --name 'a b'"`. Dentro de comillas dobles, `\"` es una comilla.
*   **`--shell`** ejecuta el comando en un shell. Lo necesita para las tuberías, para los comandos propios del shell y, en Windows, para `npm`, `npx` y otros scripts `.cmd`.
*   **`--watch-depth`** limita cuántos niveles de carpetas se vigilan, y **`--watch-ignore`** excluye rutas. Por defecto se excluyen `node_modules` y los archivos y carpetas ocultos (su nombre empieza con un punto).

La vigilancia funciona en `--dev` y en `--built --ingest`. Con `--prod`, estas opciones muestran una advertencia y se ignoran.

## Cómo se detiene la ejecución anterior

Si el comando sigue en ejecución cuando tiene que empezar de nuevo, DX Server lo detiene primero:

*   **Linux y macOS:** `SIGTERM` a su grupo de procesos y, después de un segundo, `SIGKILL` si queda alguno. Un proceso que salió del grupo no se detiene.
*   **Windows:** `taskkill /T /F` al proceso y a sus hijos. Si el proceso principal ya había terminado, no se buscan sus hijos.

Si no se pueden detener a tiempo, se muestra una advertencia y la siguiente ejecución empieza de todos modos.
