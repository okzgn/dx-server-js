# DX Server 3.1.2: Puertos y procesos

Cuando el puerto está libre, DX Server no detiene nada. Cuando está ocupado:

| | Por defecto | Con `--kill` | Con `--no-kill` |
| :--- | :--- | :--- | :--- |
| `--dev` | Detiene el servidor `--dev` anterior del mismo proyecto, y el comando que este ejecuta al cambiar los archivos. Si es otro programa, termina con el código `1` y muestra el identificador del proceso. | Detiene el proceso que escucha en el puerto | Termina con el código `1` |
| `--prod` | Termina con el código `1` | Detiene el proceso que escucha en el puerto | Termina con el código `1` |

> ⚠️ **Advertencia:** `--kill` detiene lo que sea que escuche ahí: una base de datos, un contenedor de Docker. Solo detiene ese proceso, en ese puerto y en una dirección que entre en conflicto con la suya.

`localhost` puede ser `127.0.0.1` o `::1`, así que un proceso que escucha en cualquiera de las dos, o en todas las interfaces, cuenta como que usa el puerto. Windows y macOS permitirían que dos servidores lo compartieran, y su navegador podría llegar al equivocado.

El proceso se busca con `lsof` o `ss` en Linux y macOS, y con `netstat` en Windows. Se detiene con `SIGTERM` y después `SIGKILL`, o con `taskkill /F` en Windows.
