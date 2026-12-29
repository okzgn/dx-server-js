# DX Server 3.1.2: Troubleshooting

## The page does not reload

*   **You do not use a bundler:** add `--no-bundler`. By default DX Server waits for `index.html` to change.
*   **Your bundler does not rewrite `index.html`:** use [build ingestion](https://github.com/okzgn/dx-server-js#build-ingestion).
*   **You pipe the build and it stays in `error`:** with `--built-confirm-keywords`, only that text ends an error. Check that every successful build prints it.
*   **The errors are not detected:** they may go to the standard error, which a pipe does not carry. [Join both outputs](https://github.com/okzgn/dx-server-js#build-ingestion) with `2>&1`.
*   **The page has no `/dx-client.js` script:** it is only added in `--dev`, to pages that DX Server serves.

## `Server PORT IN USE`

Another program uses the port. Stop it, choose another one with `--port`, or [stop it with `--kill`](https://github.com/okzgn/dx-server-js#ports-and-processes).

## `Server PORT requires elevated privileges`

Ports below 1024 need privileges on some systems, and Windows reserves some ranges. Use another one, for example `--port 8080`.

## `Request rejected, untrusted "Host" header`

The server answers `403` because you opened it with a name that it does not know. Add it with [`--allow-host`](https://github.com/okzgn/dx-server-js#your-own-domain-names).

## It works in `--dev` and not in `--prod`

It is almost always the [Content-Security-Policy](https://github.com/okzgn/dx-server-js#security-headers): `--prod` blocks inline scripts and calls to other origins. The console of the browser tells which one.

## Another device cannot open it

`--dev` only listens on your machine. Use [`--network 0.0.0.0`](https://github.com/okzgn/dx-server-js#network-access), and check that the firewall allows the port.

## The browser says that the connection is not private

The certificate is signed by an authority that your system does not know yet. [Trust `ca.crt`](https://github.com/okzgn/dx-server-js#remove-the-browser-warning).

## The watch command does not start on Windows

`npm`, `npx` and other `.cmd` scripts need a shell. Add `--shell`.

## `Cannot load the custom middleware`

The file has an error, or it does not export a function. In a project with `"type": "module"`, use `export default` or [another extension](https://github.com/okzgn/dx-server-js#es-modules).
