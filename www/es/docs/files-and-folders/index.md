# DX Server 3.1.2: Archivos y carpetas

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
