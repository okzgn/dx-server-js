# DX Server 3.1.2: Acceso desde la red

`--dev` escucha solo en su equipo. Para abrirlo desde un teléfono u otro equipo:

```bash
npx dx-server-js --network 0.0.0.0
```

Después use la dirección de su equipo, por ejemplo `http://192.168.1.20:8080`. DX Server muestra una advertencia, porque cualquiera en esa red puede leer su código fuente.

## Docker, WSL y máquinas virtuales

El navegador está fuera del contenedor, así que el servidor debe escuchar en la red del contenedor:

```bash
npx dx-server-js --network 0.0.0.0 --no-open
```

Si otro contenedor lo llama por su nombre de servicio, agréguelo: `--allow-host web`.

## Sus propios nombres de dominio

`--dev` solo responde cuando el `Host` de la petición es uno de estos. Cualquier otro recibe un `403`:

*   `localhost` y `*.localhost`
*   Una dirección IP
*   El nombre de su equipo
*   Los nombres de `--allow-host`

Esto impide que un sitio web lea su servidor a través de un dominio que apunta a su equipo (DNS rebinding). Si usa un túnel, un proxy inverso o un nombre de `/etc/hosts`, agréguelo:

```bash
npx dx-server-js --allow-host app.test --allow-host .example.com
```

## Otros orígenes (CORS)

Sin `--cors`, `--dev` solo permite que lean sus respuestas las páginas locales: `localhost`, `127.0.0.1` y `[::1]` en cualquier puerto, y las páginas con el mismo nombre de host que el servidor. Si su frontend está en otro lugar, indíquelo:

```bash
npx dx-server-js --cors "http://localhost:3000, https://app.test"
```

Esos orígenes pueden enviar credenciales (cookies, autenticación HTTP). «Cualquier origen», con `"*"` o por defecto en `--prod`, nunca puede.
