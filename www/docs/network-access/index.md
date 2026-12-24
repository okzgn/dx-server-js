# DX Server 3.1.2: Network access

`--dev` listens only on your machine. To open it from a phone or another computer:

```bash
npx dx-server-js --network 0.0.0.0
```

Then use the address of your machine, for example `http://192.168.1.20:8080`. DX Server prints a warning, because everyone in that network can read your sources.

## Docker, WSL and virtual machines

The browser is outside of the container, so the server must listen on the network of the container:

```bash
npx dx-server-js --network 0.0.0.0 --no-open
```

If another container calls it by its service name, add it: `--allow-host web`.

## Your own domain names

`--dev` only answers when the `Host` of the request is one of these. Any other gets a `403`:

*   `localhost` and `*.localhost`
*   An IP address
*   The name of your machine
*   The names of `--allow-host`

It stops a website from reading your server through a domain that points to your machine (DNS rebinding). If you use a tunnel, a reverse proxy or a name of `/etc/hosts`, add it:

```bash
npx dx-server-js --allow-host app.test --allow-host .example.com
```

## Other origins (CORS)

Without `--cors`, `--dev` only lets local pages read its responses: `localhost`, `127.0.0.1` and `[::1]` in any port, and pages of the same host name as the server. If your frontend is somewhere else, name it:

```bash
npx dx-server-js --cors "http://localhost:3000, https://app.test"
```

Those origins can send credentials (cookies, HTTP authentication). "Any origin", with `"*"` or by default in `--prod`, never can.
