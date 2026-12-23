# Security Policy

## Supported versions

Only the latest published version of `dx-server-js` receives security fixes.

## Reporting a vulnerability

Please report vulnerabilities privately through [GitHub Security Advisories](https://github.com/okzgn/dx-server-js/security/advisories/new) instead of opening a public issue. Include the version, the command line used and the steps to reproduce.

## Threat model

* `--dev` is a development server. It exposes an endpoint that writes to disk (`/dx-lang`) and serves your sources without authentication. By default it only listens on this machine (`127.0.0.1`); `--network` (for example `0.0.0.0`) makes it reachable from your local network, and a warning is printed. `/dx-lang` only accepts requests from this machine unless `--network` binds the server to a network address explicitly. Never expose `--dev` to the internet.
* `--dev` only answers requests whose `Host` is `localhost`, an IP address, the machine name or an `--allow-host` name (against DNS rebinding), and without `--cors` only lets local origins (or the same host name on another port) read its responses. Neither is an authentication: any client that reaches the port can read the served files.
* `/dx-lang` rejects requests with recognized forwarding headers by default unless LAN access is enabled. `--lang-reject-proxy` also rejects them with LAN access enabled, and `--lang-allow-from` restricts the immediate socket peer to configured IPs or CIDRs. Neither authenticates a client behind a proxy. A proxy that omits forwarding headers is indistinguishable from a direct connection from the proxy's machine. Use `--no-lang` to disable the write endpoint when it is not needed.
* `/dx-lang` uses a cooperative lock in the lang folder for the saves of its instances. A save attempting to acquire the lock treats it as stale after 10 seconds without modification and tries to remove it. This happens during lock acquisition and is based on the file's age, regardless of whether the owning process is still running.
* `--prod` serves static files, the inert `/dx-client.js` script and any routes provided by your optional `dx-server.middleware.js`. In production the custom middleware fails closed: a failing request is answered with `500`. DX Server writes internal files only for `--built` (state files) or `--ssl` without `--cert`/`--key` (generated certificates). Build-state readers prefer the atomic `_buildStatus.tmp` snapshot, which pairs the state with its detail, and fall back to the legacy files if no usable snapshot is available. Put it behind a reverse proxy with real certificates for public deployments.
* CORS: by default `--prod` reflects any origin and `--dev` only local ones, without credentials (cookies, HTTP authentication); credentials are only allowed for the explicit origins listed in `--cors`. Built-in CORS skips `/dx-update`, `/dx-start-update`, `/dx-lang` and `/dx-client.js`, including case variants and trailing slashes, regardless of mode or method.
* The live-reload token only stops other websites from using the event stream. It is not an authentication.
* A busy port stops the start with exit code `1`. The exceptions: `--dev` stops a previous instance of the same project (identified by the process id saved in `dx-server/`, with its child processes on Windows), and `--kill` stops whatever process listens on exactly that port.
* The generated local CA key (`dx-server/self-signed-certificates/ca.key`) can create certificates trusted by the browsers where you installed `ca.crt`: keep it private (it is only readable by your user on Linux/macOS, and the folder has a `.gitignore`). Delete the folder and remove `ca.crt` from your trust store if it leaks.
* `dx-server.middleware.js` (or `.cjs`, `.mjs`) and `--watch-command` run your own code with your user permissions.
