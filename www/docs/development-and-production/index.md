# DX Server 3.1.2: Development and production

`--dev` is the default. `--prod` is another set of defaults, made for deployments. They cannot be combined.

| | `--dev` | `--prod` |
| :--- | :--- | :--- |
| Listens on | `127.0.0.1`: only your machine | `::`: every network interface |
| Default port | `8080`, or `8443` with `--ssl` | `80`, or `443` with `--ssl` |
| Live reload and watcher | Yes | No |
| Static files | Not cached | Cached for a day, compressed with gzip |
| HTML files | Not cached | Revalidated in each request (`no-cache` and `ETag`) |
| `POST /dx-lang` | Yes, only from your machine | No |
| Accepted `Host` | Local names and `--allow-host` | Any |
| Sites that can read the responses | Local ones | Any, without credentials |
| When the port is busy | Stops the previous server of the same project | Exits with code `1` |
| Opens the browser | Yes | Only when it is started from a terminal |
| Middleware that cannot be loaded | Reported; requests continue without it | The server does not start |
| Middleware that fails in a request | Reported; the request continues | The request gets a `500` |
| Missing `index.html` | Page that waits for it and shows the build error | `--fallback` file, or an empty `404` |
| Writes to disk | State files in `dx-server/` | Nothing, except with `--built` or a generated certificate |

> ⚠️ **Warning:** `--dev` serves your sources and has an endpoint that writes to disk, without authentication. Never expose it to a public network: deploy with `--prod`.

## Run it in production

`--prod` uses ports `80` and `443`, which usually need privileges on Linux. Behind a reverse proxy, choose a higher one and listen only on your machine:

```bash
npx dx-server-js --prod --port 8080 --network 127.0.0.1
```

It works on read-only file systems. If the system has no IPv6 and the start fails with `Server ADDRESS NOT AVAILABLE`, use `--network 0.0.0.0`.

On `SIGTERM` or `SIGINT` (Ctrl+C) the server stops accepting connections, lets the requests in progress finish, and exits. It never takes more than five seconds, so it fits containers and process managers.
