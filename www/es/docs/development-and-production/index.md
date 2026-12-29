# DX Server 3.1.2: Desarrollo y producción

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

## Usarlo en producción

`--prod` usa los puertos `80` y `443`, que en Linux suelen requerir privilegios. Detrás de un proxy inverso, elija uno más alto y escuche solo en su equipo:

```bash
npx dx-server-js --prod --port 8080 --network 127.0.0.1
```

Funciona en sistemas de archivos de solo lectura. Si el sistema no tiene IPv6 y el inicio falla con `Server ADDRESS NOT AVAILABLE`, use `--network 0.0.0.0`.

Al recibir `SIGTERM` o `SIGINT` (Ctrl+C), el servidor deja de aceptar conexiones, permite que terminen las peticiones en curso y se cierra. Nunca tarda más de cinco segundos, así que es adecuado para contenedores y gestores de procesos.
