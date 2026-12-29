# DX Server 3.1.2: Recarga automática

En `--dev`, DX Server agrega un pequeño script al principio del `<head>` de cada página HTML. El script mantiene una conexión abierta (Server-Sent Events) y recarga la página cuando el servidor lo indica. Sus archivos no se modifican.

La página se recarga dos segundos después del último cambio, así que guardar varios archivos a la vez produce una sola recarga.

## Sin un empaquetador

```bash
npx dx-server-js --no-bundler
```

Cualquier cambio en la carpeta pública recarga la página: HTML, CSS, JavaScript, imágenes. También funciona en sitios con muchas páginas: `/about.html` y `/about/` reciben el script igualmente.

## Con un empaquetador

Por defecto, DX Server espera a su compilación, porque recargar a la mitad de una muestra una página rota. Recarga:

*   cuando cambia `index.html`, o
*   cuando se conoce el estado de la compilación (vea [Lectura de la compilación](https://github.com/okzgn/dx-server-js/blob/main/README.es.md#lectura-de-la-compilación)), un segundo después de que los scripts, estilos y páginas de la carpeta pública dejan de cambiar, si la compilación terminó bien.

Si su empaquetador no reescribe `index.html`, use la lectura de la compilación.

## Cuando el servidor se reinicia

Las pestañas abiertas se reconectan y se recargan solas una vez. Si vuelve a iniciar el servidor antes de un minuto, no se abre otra pestaña.
