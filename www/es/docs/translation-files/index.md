# DX Server 3.1.2: Archivos de traducción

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

## Reglas

*   Envíe todas las claves del archivo: puede editar y agregar claves, pero **se rechaza una petición a la que le falte una clave existente**, en cualquier nivel. Nadie elimina una traducción por accidente.
*   `dir` y `code` son nombres simples, válidos en todos los sistemas: sin `/`, `\` ni ninguno de `<>:"|?*`, sin un punto o un espacio al final, y distintos de los nombres reservados de Windows (`con`, `nul`...).
*   El contenido de la petición tiene un límite de 1 MB.
*   Se conserva el formato de un archivo existente: su sangría, sus finales de línea y su última línea. Los archivos nuevos usan dos espacios.
*   El archivo se reemplaza en un solo paso, y varios servidores pueden guardar el mismo archivo: se esperan entre sí con un archivo de bloqueo en la carpeta `lang`. Los editores de texto no participan en ese bloqueo.

## Códigos de estado

| Código | Significado |
| :--- | :--- |
| `200` | Guardado |
| `400` | El contenido no es válido, o faltan claves existentes |
| `403` | La petición no está permitida (vea más abajo) |
| `409` | El archivo existente no es un objeto JSON |
| `503` | Otro servidor está guardando el mismo archivo: inténtelo de nuevo |
| `500` | No se pudo escribir el archivo |

## Quién puede guardar

Por defecto, solo las páginas de este servidor abiertas en su equipo. La petición debe tener el mismo origen que el servidor, y dirigirse a `localhost`, a una dirección IP, al nombre de su equipo o a un nombre de `--allow-host`.

*   **Otros dispositivos de su red** pueden guardar cuando usa `--network` con una dirección de red, por ejemplo `--network 0.0.0.0`. También lo necesita cuando el servidor se ejecuta en Docker, WSL o una máquina virtual.
*   **`--lang-allow-from 192.168.1.0/24`** lo limita a esas direcciones. Se fija en el equipo que se conecta, nunca en una dirección escrita en una cabecera.
*   **Proxies:** sin acceso desde la red, se rechazan las peticiones con cabeceras de reenvío (`Forwarded`, `X-Forwarded-*`, `Via`...). `--lang-reject-proxy` las rechaza también con acceso desde la red. Un proxy que no envía esas cabeceras parece su propio equipo.
*   **`--no-lang`** desactiva esta función.
