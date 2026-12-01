# DX Server

**DX Server** is a lightweight development/production server and build tool designed for modern frontend applications. It provides essential developer experience (DX) features out of the box, including live-reload, Single Page Application (SPA) routing, automatic SSL generation, and a unique Build Ingestion system to monitor your build processes directly from the browser.

## Key Features

*   ⚡ **Live-Reload:** Automatic full-page browser refresh on file changes via Server-Sent Events (SSE). (It reloads the page; it is not a module-level HMR.) Open tabs reload themselves when DX Server restarts.
*   🍦 **Vanilla / No-Bundler Mode:** Reload on any file edit (HTML, CSS, JS) without requiring a bundler, build step, or touching `index.html`.
*   🧭 **SPA Support:** Smart fallback routing. Serves `index.html` automatically for client-side routes requested by the browser (navigations that accept `text/html`).
*   🛠️ **Build Ingestion:** Pipe your bundler's `stdout` directly to DX Server. It analyzes the logs to detect build states (success, error) and reloads the browser accordingly. The piped output is still printed in your terminal.
*   🔒 **Zero-Config SSL:** Automatic self-signed SSL certificate generation using `mkcert` (valid for `localhost`, `127.0.0.1` and `::1`, and for the names and addresses of your machine when the server is reachable from your network). A local CA is generated once and reused, so you trust it only once to remove the browser warning.
*   🩹 **Frontend Patches:** Optional injection to wrap `console.error` (for better object inspection) and enforce global `fetch` timeouts (preventing browser freezes during reloads or infinite loops).
*   🌍 **Language Management:** Built-in same-origin endpoint (`/dx-lang`) to update translation JSON files dynamically (keeping their formatting).
*   🔄 **Watch Commands:** Execute custom CLI commands (like linters, bundlers, compilers) automatically when files change.
*   🚪 **Auto Port-Killing:** In `--dev`, automatically frees up the requested port if it's already in use (only the process listening on that exact port is stopped). `--prod` never stops another process unless you pass `--kill`.
*   🔌 **Custom Middleware Support:** Drop a `dx-server.middleware.js` file into your project root to handle custom HTTP headers, route rules, or API mocking, using Express syntax. Compatible with live-reload.
*   🛑 **Graceful Shutdown:** `SIGTERM`/`SIGINT` let the requests in progress finish before the process exits (containers, process managers).

## Requirements

*   **Node.js:** v22.22.0 or higher.

## Installation

You can install DX Server via NPM: 

```bash
npm install dx-server-js

# or
# as a dev dependency in your project:

npm install -D dx-server-js
```

## Quick Start

Run the server from your project root (defaults to serving the `www` folder on port `80`):

```bash
npx dx-server-js --dev
```

---

## CLI Options & Configuration

Run `npx dx-server-js --help` to print the list of options. Invalid options print the same list and exit with code `1`.

Invalid values never fall back silently to another place: an invalid `--port` or `--network`, a `--root` or `--public` folder that does not exist, custom SSL files that cannot be read, or contradictory flags (`--dev --prod`, `--ssl --no-ssl`) exit with code `1` and an explanation. Invalid numbers (`--cache abc`) print a warning with the default value in use, and options without effect in the current mode print a warning.

Relative paths (`--root`, `--public`, `--lang`, `--watch`, `--cert`, `--key`) are resolved from the current directory, like any command line tool. Only `--fallback` is resolved from the public folder.

### 🚀 Server Modes
| Flag | Description |
| :--- | :--- |
| `--dev` | **(Default)** Enables live-reload, caching disabled, custom middleware reload, and activates the `/dx-lang` endpoint. Only reachable from your machine unless `--network` says otherwise, and frees a busy port. It cannot be combined with `--prod`. |
| `--prod` | Disables live-reload and lang endpoints. Enables gzip compression and static file caching. Listens on every interface (`::`) and never stops another process that uses the port (unless `--kill`). Writes nothing to disk (works on read-only file systems; only `--built`, and `--ssl` without `--cert`/`--key`, write their files in `dx-server/`). |
| `--built` | Enables **Build Ingestion** mode to monitor another process's `stdout` piped into DX Server. |
| `--ingest` | Enables *only* ingestion (does not start the HTTP server). Requires `--built`. Useful when combined with `--watch` and `--watch-command`. HTTP-only options are reported and not validated in this mode. |
| `--no-bundler` | Enables **Vanilla / No-Bundler mode**. Reloads the browser immediately on any file change (HTML, CSS, JS) and supports multi-page websites. |

### ⚙️ General Settings
| Flag | Default | Description |
| :--- | :--- | :--- |
| `--port <number>` | `80` / `443` | Set the server port (1-65535, otherwise the server exits with code `1`). Defaults to `443` if `--ssl` is enabled, otherwise `80`. An explicit port is always respected (for example `--ssl --port 80`). |
| `--root <path>` | `cwd()` | Set the project root directory (it must exist). The `www`, `lang` and `dx-server` folders and `dx-server.middleware.js` are resolved from it, and the `--watch-command` runs in it. |
| `--public <path>` | `www` | Set the public folder to serve static files from (it must exist). |
| `--lang <path>` | `lang` | Set the directory for saving translation JSON files. If missing, DX Server creates it during the first save attempt that passes request validation, before writing the file. |
| `--no-lang` | `false` | Disable the `/dx-lang` write endpoint, even in `--dev`. |
| `--lang-reject-proxy` | `false` | Reject translation requests that have proxy forwarding headers even when `--network` allows LAN access. Without LAN opt-in, those requests are already rejected. |
| `--lang-allow-from <ip-or-cidr>` | - | Restrict `/dx-lang` to these direct peer IPs or CIDR ranges (IPv4 or IPv6; repeatable). This does not grant LAN access by itself. |
| `--network <ip>` | `127.0.0.1` in `--dev`, `::` in `--prod` | Bind to a specific network interface: an IPv4 or IPv6 address, or `localhost` (e.g., `127.0.0.1` for this machine only, `0.0.0.0` for local network access). `--dev` is only reachable from your machine unless you set it. |
| `--cors <origins>` | any origin | Comma-separated list of origins allowed by CORS, with credentials (cookies, HTTP authentication), e.g. `"http://localhost:3000, https://app.test"`. By default (and with `"*"`) any origin is reflected **without credentials**. Built-in CORS skips the four [internal endpoint paths](#5-custom-server-middleware-dx-servermiddlewarejs), regardless of mode or method. |
| `--silent` | `false` | Suppresses non-critical terminal output (logs, info, warnings, banner) and the passthrough of the piped output in `--built` mode. Errors are always printed. |
| `--no-kill` | `false` | Disables the automatic port-killing feature of `--dev`: if the port is busy, the server exits with code `1`. |
| `--kill` | `false` | Enables the port-killing feature in `--prod`, where it is off by default (a busy port exits with code `1`). See *Port Killing* in *Important Considerations*. |
| `--no-open` | `false` | Does not open the browser automatically. In `--prod` the browser is only opened when the server is started from a terminal (never as a service). |
| `--no-csp` | `false` | Does not send the `Content-Security-Policy` header (the policy of `--prod` blocks inline scripts and external CDNs; the one of `--dev` blocks external CDN scripts and `eval`). See [Content-Security-Policy](#7-content-security-policy-and-security-headers). |
| `--cache <ms>` | `86400000` in `--prod`, `0` in `--dev` | Set `maxAge` (in ms) for static files caching. `index.html` is never cached: it is always sent with `Cache-Control: no-cache` (revalidated with its `ETag`), also when it is requested as a file (`fetch('/index.html')`). In `--dev` it is `0` to prevent stale assets, unless you set it explicitly. |
| `--fallback <path>` | `404.html` | Define a custom HTML fallback file to be served when no route or static file matches the request: missing assets, `fetch`/XHR calls to routes that do not exist, other methods than `GET`/`HEAD`, and `--prod` navigations while `index.html` is unavailable (browser navigations get `index.html`, see [SPA Routing Logic](#4-spa-routing-logic)). It must be inside the public folder. The HTTP status is taken from the file name (see below). |
| `--version` | - | Prints the current DX Server version and exits. |
| `--help` | - | Prints the list of available server modes and options. |

### 🔒 SSL Configuration
| Flag | Description |
| :--- | :--- |
| `--no-ssl` | **(Default)** Runs the server over HTTP. |
| `--ssl` | Enables HTTPS. Automatically generates self-signed certificates using `mkcert` if custom certs are not provided. Generated certificates are renewed automatically when they are about to expire, or when they do not cover the current names and addresses of your machine. |
| `--cert <path>` | Path to a custom SSL `.crt` file (Requires `--ssl` and `--key`). |
| `--key <path>` | Path to a custom SSL `.key` file (Requires `--ssl` and `--cert`). |

With `--cert`/`--key`, both files must exist: otherwise the server exits with code `1` (it never falls back to self-signed `localhost` certificates). They are never served, even if the public folder contains them. The HTTPS server validates the pair before freeing the requested port, so an invalid certificate cannot stop an existing service and then fail to start.

Generated files live in `dx-server/self-signed-certificates/` (with a `.gitignore`, so the private keys are never committed; on Linux/macOS the keys are only readable by your user). The certificate is signed by a local CA that is **not** installed in your system. Browsers will show a warning until you trust `ca.crt` (from that same folder) in your OS or browser. The CA and its key (`ca.key`) are kept and reused when the certificate is renewed, so you only trust it once (a new CA, with a warning, is only created when it is missing, invalid or expires in less than 30 days). Keep `ca.key` private: anyone with it can create certificates that your browser trusts. The certificate covers `localhost`, `127.0.0.1` and `::1`, plus the host name and the network addresses of your machine when the server is reachable from your network (`--network 0.0.0.0`, `::` or a network address, and `--prod` by default), so other devices of your LAN can use HTTPS once they trust the CA.

### 👁️ Watcher & Commands
| Flag | Default | Description |
| :--- | :--- | :--- |
| `--watch <path>` | - | Extra directory to observe for live-reload and command execution (a relative path is resolved from the current directory). Required by the other `--watch-*` options and by `--shell`. |
| `--watch-command <cmd>` | - | CLI command to execute (in the root folder) when the server starts and when files in the watch folder change. Quoted arguments are supported anywhere in an argument (`"node build.js --name 'a b' --define:ENV=\"production build\""`); inside double quotes `\"` is a quote. |
| `--watch-command-timeout <ms>`| `5000` | Debounce timeout (in ms) before executing the watch command. |
| `--watch-depth <number>` | `5` | Maximum subdirectory depth the watcher will traverse. |
| `--watch-ignore <string>` | `node_modules, .*`| Comma-separated list of regular expressions (matched against the full path) to ignore. Commas inside `{}`, `()` or `[]` belong to the expression (`\d{2,4}`), and `\,` is a literal comma. An entry that is not a valid regular expression is used as a folder or file name (with a warning). The default ignores `node_modules` folders and dotfiles/dotfolders. |
| `--shell` | `false` | Executes the `--watch-command` in shell mode (pipelines, shell builtins and `.cmd` scripts such as `npm` on Windows). Requires `--watch-command`. |

The watch command runs once when the watcher is ready (if the watch folder exists) and then after changes to that folder, subject to the debounce delay. Changes in other folders do not cancel it. DX Server prints the command's output in your terminal.

Before starting another run, DX Server attempts to stop the previous one. On Linux and macOS it sends `SIGTERM` to the process group, even if its leader has exited, and sends `SIGKILL` if the group remains after one second. Processes that leave the group are outside this check. On Windows it uses `taskkill /T /F` while the leader is running; if the leader has already exited, DX Server does not check for remaining descendants. DX Server warns when the stop attempt times out and can start the next run even if a process remains.

The watcher only runs in `--dev` and in `--built --ingest`. With `--prod` there is no watcher: `--watch` and `--watch-command` print a warning and are ignored.

### 🏗️ Build Ingestion Options (Requires `--built`)
| Flag | Default | Description |
| :--- | :--- | :--- |
| `--built-config <file>` | - | Load a JSON rules file, resolved from the current directory. Repeat to combine files. |
| `--built-confirm-keywords <str>`| - | Comma-separated patterns that identify a successful build. Replaces the `confirm` list from the files. |
| `--built-error-keywords <str>` | `\bERROR\b, bundle generation failed` | Comma-separated patterns that identify build errors. Replaces the `error` list from the files. |
| `--ingest-limit <bytes>` | `1048576` (1MB)| Maximum size (UTF-8 bytes) of the `stdout` retained in `dx-server/_built.tmp.stdout`. |

Plain keyword strings are case-insensitive regex patterns. Use `/pattern/flags` to set flags explicitly (`/FAIL/` is case-sensitive; `/fatal, retry/i` is one pattern). Commas inside slash-delimited expressions, `{}`, `()` or `[]` are preserved; use `\,` for a literal comma in a plain keyword. Build rules support `d`, `i`, `m`, `s` and `u`; `g` is implicit and `y` is unsupported. An invalid CLI pattern is searched as literal text with a warning. `--watch-ignore` accepts the same slash syntax, but discards `g` and `y` with a warning so matches do not depend on previous paths.

With `--prod`, `--built` prints and saves piped output and records the build state. There is no live-reload or build error page in `--prod`.

### 🩹 Frontend Patching
| Flag | Default | Description |
| :--- | :--- | :--- |
| `--frontend` | `false` | Injects polyfills and patches `fetch` and `console.error` into the client (`--dev` only). |
| `--frontend-fetch-timeout <ms>`| `30000` | Timeout (in ms) for the injected `fetch` interceptor. Requires `--frontend`. |

---

## Advanced Usage Guide

### 1. Build Ingestion (Piping `stdout`)
DX Server can read the output of your bundler (Webpack, Vite, Esbuild, etc.) to understand the state of your build. If an error is detected, DX Server reports it in the terminal and shows the output line of the error (for example `ERROR in ./src/app.ts:3:1`) in the browser while the entry point is unavailable.

**Example:**
```bash
# Pipe your bundler's watch mode into DX Server
npm run build:watch | npx dx-server-js --built --built-error-keywords "SyntaxError, Failed to compile"
```
*How it works:*
*   The piped output is printed in your terminal as it arrives (unless `--silent`).
*   Terminal escape sequences (colors, hyperlinks) are removed before the output is scanned, also when a chunk splits them, so colored output is detected like plain text (some tools color their output even when it is piped). Your terminal still shows the colors; `_built.tmp.stdout` keeps the plain text.
*   Each new piece of output is scanned for error and confirm keywords along with a tail of up to 256 UTF-16 code units from preceding output. A match across chunks needs to fit within that overlap and the new text.
*   An error keyword sets the state to `error`, and it stays in `error` while the bundler keeps printing. After a quiet period of about 1.5 seconds, the next output is considered a new build cycle. A confirm keyword always sets the state to `built`.
*   The default `\bERROR\b` matches `ERROR in ./src/index.ts`, but not TypeScript's `Found 0 errors.`. Use confirm patterns to identify successful completions specific to a tool.
*   The server reads and reports build problems even when `index.html` exists. Build errors alone do not reload a working page. When the entry point is unavailable, open tabs reload to the connecting page, which can show the error. The producer publishes the state and its error detail (the output line that contains the error, cut around the match when it is very long) together in an atomic `_buildStatus.tmp` snapshot and still writes the legacy `_built.tmp`/`_error.tmp` pair for compatibility. Readers fall back to the legacy pair when no usable snapshot is available. A `--dev` server without `--built` only reads those files. On orderly shutdown, the producer removes the transient build state and retains the latest `_built.tmp.stdout`.
*   If a chunk ends in a letter, digit or underscore, a match ending at that boundary is deferred until more output arrives or the input closes. Saving the retained output does not finalize a pending match, so `Found 0 error` followed by `s.` is not confused with an error even after a pause.
*   When the piped process ends (it finished or crashed), a warning is printed.

**Example `build-rules.json`:**

```json
{
  "error": ["/\\bERROR\\b/i", { "pattern": "fatal: ", "literal": true }],
  "confirm": ["/compiled successfully/i", { "pattern": "Found 0 errors", "flags": "i" }]
}
```

Pass `--built --built-config ./build-rules.json`. Each list accepts strings or objects with `pattern` and optional `flags` and `literal`. `literal: true` matches text without regex metacharacters; plain strings and objects without flags default to case-insensitive matching. Lists from multiple files are concatenated in order. A section present in any file replaces that section's defaults; a CLI list overrides the entire corresponding section. An empty list disables that section if there are no other entries for it; an explicit empty CLI value always disables it. A missing file, malformed JSON or invalid file rule stops startup with exit code `1`.

**Ingestion only (no HTTP server)** is useful to run a command when your sources change:
```bash
npm run build:watch | npx dx-server-js --built --ingest --watch ./src --watch-command "npm run lint" --shell
```

### 2. Frontend Mode (`--frontend`)
When enabled (in `--dev`), DX Server injects a lightweight script into your pages that provides the following. The client script is injected at the beginning of `<head>`, so the patches are ready before the scripts of your page run.
*   **Fetch Interceptor:** Automatically attaches an `AbortController` to global `fetch` calls. If the response (its headers) does not arrive within `--frontend-fetch-timeout`, the request is aborted and a warning is printed in the browser console. Once the response arrives, slow or streamed bodies are never aborted. This prevents the browser from freezing during reloads or development if you accidentally create an infinite fetch loop. Calls that already have their own `signal` (or are made with a `Request` object) keep their own cancellation.
*   **Console Error Wrapper:** Enhances `console.error` to also print a JSON summary of error-like objects. This is highly useful for debugging on mobile devices or environments with limited object inspection capabilities.
*   **Polyfills:** Injects safe fallbacks for `Object.hasOwn` and `Promise.prototype.finally`. When `AbortController` is not available, timeouts are simply not applied.

### 3. Language Management Endpoint
In `--dev` mode, DX Server exposes a `POST /dx-lang` endpoint. This allows your frontend application (e.g., an admin panel or translation UI) to save JSON translation files directly to the disk.

**Frontend Fetch Example:**
```javascript
fetch('/dx-lang', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    dir: 'en',          // Target language sub-folder
    code: 'navbar',     // Filename (will become "en/navbar.json")
    keys: {             // The JSON content to save
      "welcome": "Welcome to my app!"
    }
  })
});
```

**Rules and responses:**
*   New folders and files are created when they don't exist. Existing keys can be edited, and new keys can be added, but **no existing key can be removed**: a request with fewer keys than the file already has is rejected, so you don't accidentally delete translations.
*   Status codes: `200` saved, `400` invalid body or keys missing, `403` rejected request, `409` the existing file is not a valid JSON object, `503` timed out waiting for the file lock (retry), `500` write error. Errors are never reported as success.
*   Only `dir` and `code` names are used (no sub-paths): the file is always inside the lang folder. Names must be valid on every OS (no `<>:"/\|?*`, no trailing dot or space, no Windows reserved names such as `con` or `nul`), so the lang folder can be shared between platforms.
*   Each instance queues saves and replaces the JSON atomically using a unique temporary file. Instances running this version use a lock file in the lang folder to coordinate saves to the same target. Each request checks for missing keys after acquiring the lock. A request that times out waiting for the lock receives `503`. The lock is cooperative: it does not coordinate with older versions or external editors. The formatting of an existing file is kept (indentation, line endings and final new line); new files are written with 2 spaces.
*   *Origin protection:* because it writes to disk, the endpoint only accepts same-origin requests (no cross-site `Origin`/`Sec-Fetch-Site`) addressed to `localhost`, an IP address or the machine name (this blocks DNS-rebinding). Call it from the page served by DX Server, using the same host you opened it with.
*   *This machine only:* by default `--dev` only listens on this machine (`127.0.0.1`), and the endpoint only accepts requests from this machine (any client of your network could forge the `Origin` and `Host` headers). To use it from other devices of your network, bind the server explicitly to a network address (for example `--network 0.0.0.0` or `--network 192.168.1.20`): then browser requests (with `Origin`) from the network are accepted too. In Docker, WSL or a VM, requests from the host come from another address: use `--network` there too.
*   *Proxy policy:* without explicit LAN access, the endpoint rejects `Forwarded`, `X-Forwarded-*`, `Via` and other recognized forwarding headers. Add `--lang-reject-proxy` to keep that rejection with LAN access enabled. `--lang-allow-from` checks only the peer that opened the connection, never an IP claimed in a header. For example, `--network 0.0.0.0 --lang-reject-proxy --lang-allow-from 192.168.1.0/24` permits only direct LAN peers in that range, subject to the origin and host checks. The browser `Origin` must match the scheme and host seen by DX Server. A local proxy that omits forwarding headers appears local; use `--no-lang` when proxied writes must not be possible at all.
*   *Payload Limit:* the JSON body is limited to 1MB by default (equivalent to roughly 1,000 large key-value pairs).

### 4. SPA Routing Logic
DX Server is optimized for Single Page Applications with an in-memory cache for the entry point. 
When a `GET`/`HEAD` request hits the server, a middleware evaluates it before serving static files:
1. It checks the request path and the `Accept` header. Requests for assets (paths with extensions other than `.html`/`.htm`) and requests that don't explicitly accept `text/html` (for example `fetch` or XHR calls with `Accept: */*`) bypass the interceptor and continue static serving. If the asset is missing, it serves the `--fallback` file (e.g., `404.html`) with its status.
2. If the browser asks for an HTML document (a client-side route navigation), the middleware intercepts it. In `--dev`, existing `.html`/`.htm` files of the public folder are served with the hot-reload script injected; existing files without extension are served as normal static files. Files inside dot folders (`.git`, `.cache`...) are never served.
3. A folder with its own `index.html` (multi-page sites) is served like a web server does: `/about/` serves `about/index.html`, and `/about` redirects to `/about/`.
4. Any other route gets `index.html` (also a `.html` path that does not exist): it is read, the hot-reload script is injected (`--dev` only), and the result is **cached in memory**. It is served instantly on subsequent requests, and only re-read if its modification time changes.
5. If `index.html` is unavailable, `--dev` shows a connecting page that reloads itself until it is available (with the build error, see Build Ingestion), and `--prod` answers with the `--fallback` file (or an empty `404`).

### 5. Custom Server Middleware (`dx-server.middleware.js`)
DX Server allows you to extend its functionality by placing a `dx-server.middleware.js` file in your project root (or in the `--root` folder) using Express syntax. This is useful for adding custom HTTP response headers, CORS policies, request logging, or mocking API endpoints.

**Example `dx-server.middleware.js`:**
```javascript
module.exports = function customMiddleware(req, res, next) {
  // Add custom headers to specific API routes
  if (req.path.startsWith('/api')) {
    res.setHeader('X-Custom-Header', 'MyValue');
    res.setHeader('Access-Control-Allow-Origin', '*');
  }

  // Always pass control to the next middleware/static handler
  next();
};
```

**Key Features of Custom Middleware:**
*   **Zero Configuration:** DX Server automatically detects and loads `dx-server.middleware.js`, which must export a middleware function (`module.exports = function(req, res, next){ ... }`). In `--prod` it is loaded once at startup, and the server does not start (exit code `1`) if it cannot be loaded (for example a syntax error, or a module that does not export a function). In `--dev` it is loaded at startup too and checked on every request (so you can create or remove it while running): a file that cannot be loaded is reported in the terminal, and the requests continue without it until you fix it.
*   **Reloadable:** In `--dev` mode the file is loaded again when it changes, without restarting `dx-server`. Between changes the module is kept, so its state (mock data, counters, connections) lives across requests like in `--prod`. Other modules that your middleware requires stay cached.
*   **Protected Core:** The internal DX Server endpoints that are active for the current mode and method (`/dx-update`, `/dx-start-update`, `/dx-lang` and `/dx-client.js`) bypass your custom middleware. This ensures that custom errors or unhandled redirects in user code will never break core features like Live-Reload. A route that is not active in that mode (for example `/dx-lang` with `--no-lang`, or `/dx-update` in `--prod`) or with that method (a `GET` to the `POST`-only `/dx-lang`) is a normal route and reaches your middleware. Your own routes can use any other path (also `/dx-panel`).
*   **CORS on those paths:** `--cors` skips all four paths, including case variants and trailing slashes, even when a request reaches your middleware because the corresponding endpoint is inactive.
*   **Raw requests:** DX Server does not parse the request bodies for your middleware (only `/dx-lang` parses JSON), so it can stream, proxy or verify raw bodies. To read a JSON body, parse it yourself (for example with `express.json()` in your own project).
*   **Safe Execution:** User middleware runs inside a `try...catch` boundary, and rejected promises of `async` middleware are handled too. Any exception is logged to the terminal without crashing the server process. In `--dev` the request continues to the next handler; in `--prod` it is answered with `500` and never continues (your middleware may be an access control).

### 6. Vanilla Development (`--no-bundler`)
If you are developing a traditional website with plain HTML, CSS, and JavaScript (without Webpack, Vite, or any build tool), use the `--no-bundler` flag.

**Example:**
```bash
npx dx-server-js --dev --no-bundler --port 3000
```

**How it works:**
*   **Universal Live-Reload:** Any change made to `.css`, `.js`, or sub-page `.html` files immediately triggers a browser refresh (unlike bundler mode, which waits for `index.html` modification).
*   **Multi-Page Injection:** DX Server automatically detects and injects the live-reload client script into all requested `.html` and `.htm` files (e.g., `/about.html`, `/contact.html`, or `/about/` for `about/index.html`), not just the root `index.html`.

### 7. Content-Security-Policy and Security Headers
DX Server sends the security headers of [helmet](https://helmetjs.github.io/) in `--dev` and in `--prod`, including a `Content-Security-Policy` (CSP). **The policy is different in each mode**, and both are strict by default:

| Directive | `--prod` | `--dev` |
| :--- | :--- | :--- |
| `script-src` | `'self'` (no inline scripts, no external CDNs, no `eval`) | `'self' 'unsafe-inline'` (inline scripts allowed; external CDNs and `eval` blocked) |
| `style-src` | `'self' https: 'unsafe-inline'` (inline styles and external `https:` stylesheets allowed) | `'self' 'unsafe-inline'` (external stylesheets, such as the Google Fonts CSS, blocked) |
| `img-src` | `'self' data:` | `'self' data: blob:` |
| `font-src` | `'self' https: data:` | `'self' https: data:` |
| `connect-src` | `'self'` (inherited from `default-src`: `fetch`/XHR/WebSocket to another origin are blocked) | `'self' *` (any origin) |
| Other | `default-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'self'`, `script-src-attr 'none'` (inline event handlers such as `onclick="..."` are blocked) | same |

`upgrade-insecure-requests` is only sent with `--ssl`, and `Strict-Transport-Security` only with `--prod --ssl`.

**Typical symptoms** of the policy (the browser console shows `Refused to ... because it violates the following Content Security Policy directive`):
*   A `<script src="https://cdn...">` or an inline `<script>` that does not load/run in `--prod`.
*   A bundle that fails in `--dev` because the bundler emits `eval` (for example Webpack with `devtool: 'eval'`): use another `devtool` (such as `source-map`) or `--no-csp`.
*   Calls from your frontend to an API on another origin (for example `http://localhost:4000`) that fail in `--prod`.
*   Images from other hosts, or `blob:` images in `--prod`, that are not shown.

**How to fix it:** adjust your application (move inline scripts to files served by the public folder) or use `--no-csp`, which removes only the `Content-Security-Policy` header. If you prefer a custom policy, `--no-csp` plus a `Content-Security-Policy` header set in `dx-server.middleware.js` works too.

The other helmet headers are always sent, also with `--no-csp`: `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin`, `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer` and `Origin-Agent-Cluster`. Note that `Cross-Origin-Resource-Policy: same-origin` prevents other origins from embedding your files with `<img>` or `<script>` (`fetch` with CORS is controlled by `--cors`). Your `dx-server.middleware.js` can override any of them with `res.setHeader`.

### 💡 Pro Tip: Smart HTTP Status Detection
DX Server includes an intelligent feature for custom fallbacks: **it automatically detects the HTTP status code from your filename.**

If you name your fallback file with a valid HTTP status code (e.g., `404.html`, `403.html`, or `500.html`) and pass it with `--fallback`, the server will parse that number and use it as the HTTP response status. This allows you to serve semantic error pages automatically without any extra configuration.
Statuses that prohibit a response body (`204`, `205` and `304`) use `404` for a fallback file instead.
*   `404.html` → Server responds with `404 Not Found`.
*   `403.html` → Server responds with `403 Forbidden`.
*   `200.html` → Server responds with `200 OK` (useful for specific SPA configurations).

```bash
npx dx-server-js --prod --fallback 403.html
```

---

## Internal Architecture & Files

DX Server uses a `dx-server` folder in your project root for internal state. In `--prod`, DX Server writes there only for `--built` or when `--ssl` uses generated certificates:
*   `dx-server/self-signed-certificates/`: Stores the `cert.crt` and `cert.key` generated by `mkcert`, and the local CA (`ca.crt` and its private key `ca.key`) that signed them, with a `.gitignore`.
*   `dx-server/_buildStatus.tmp`: Atomic snapshot of the current build state and its detail (`{"state":"error","error":"..."}`). It is written to a temporary file and renamed, so a reader never sees a half-written state.
*   `dx-server/_built.tmp`: Tracks the current build state (`compilation`, `built`, `error`) for compatibility with previous versions and external watchers.
*   `dx-server/_built.tmp.stdout`: The latest retained output of the ingested process (plain text, without terminal escape sequences).
*   `dx-server/_error.tmp`: Stores the output line of the latest build error, for compatibility with previous versions.
*   `dx-server/_browserOpen.tmp`: Remembers that a tab is open (it is written when a tab connects, and when `--dev` stops with tabs open). Starting the server again within a minute does not open another tab: the open tabs reload themselves.
*   `dx-server.middleware.js`: Optional custom middleware in your project root.

These files (and the files of `--cert`/`--key`) are never served, even if the public folder contains them (for example `--public .`) or a symlink inside the public folder points to them.

*Note: It is recommended to add `dx-server/` to your `.gitignore`.*

---

## ⚠️ Important Considerations

1. **Network Binding (`--network`):** By default, `--dev` binds to `127.0.0.1`, so it is only reachable from your machine (`http://localhost` works in the browsers). To test from other devices of your network (a phone, a VM), use `--network 0.0.0.0` or the address of your machine: a warning is printed, because `--dev` serves your sources and has endpoints that write to disk. `--prod` binds to `::` (IPv6 Unspecified), which usually covers both IPv4 and IPv6 on modern OS; if you encounter network availability errors (`EADDRNOTAVAIL`), explicitly set it to IPv4 using `--network 0.0.0.0`. In Docker, WSL or a VM, a `--dev` server must use `--network 0.0.0.0` to be reachable from the host. A value that is not an IP address (or `localhost`) exits with code `1`: it never falls back to all the interfaces.
2. **Root Directory:** DX Server automatically uses your terminal's current directory (`process.cwd()`) as the root. If you need to run it from a different folder, use the `--root ./path/to/project` argument to ensure the `www`, `lang` and `dx-server` folders and the custom middleware are resolved correctly (and the `--watch-command` runs there).
3. **Ports 80 / 443:** Binding to standard web ports on Linux usually requires `sudo` privileges (and macOS on older versions). If you don't want to run as root, use a higher port (e.g., `--port 8080`).
4. **Port Killing:** By default, `--dev` frees up the requested port (usually taken by a previous run of your project): only processes listening on that exact port and on the requested interface (or a conflicting wildcard interface) are stopped (`SIGTERM`, then `SIGKILL`; `taskkill` on Windows). If you have a Docker container or a database unexpectedly running on that port, DX Server will stop it. When the port is free, nothing is done. Use `--no-kill` if you want traditional safe behavior (recommended on shared machines). `--prod` never stops another process by default: a busy port exits with code `1` (so a deployment never stops another service of the server, such as a web server on port 80); add `--kill` to free it there too. A busy port that is not freed always stops the start with code `1`, also on Windows and macOS, which would let a server bind `127.0.0.1` next to another process listening on `::` or `0.0.0.0`. A server on this machine (`127.0.0.1`, the `--dev` default) is opened as `localhost`, so the listeners that `localhost` reaches (`127.0.0.1`, `::1` and the wildcard addresses) count as using its port. It uses `lsof` or `ss` on Linux/macOS and `netstat` on Windows.
5. **Security:** CORS restrictions are disabled by default for your files (any origin is reflected, without credentials; use `--cors` to restrict them and to allow credentials), but never for the internal `/dx-*` endpoints. The `--dev` mode exposes endpoints that allow disk writes (`/dx-lang`, only from this machine by default, protected against cross-origin requests but not authenticated). The live-reload token only prevents other sites from using the event stream: it is not an authentication. **Never** use `--dev` in a publicly exposed network or a production environment. Always use `--prod` for deployments. See [SECURITY.md](SECURITY.md).
6. **Content-Security-Policy:** both `--prod` (default [helmet](https://helmetjs.github.io/) policy: blocks inline scripts and external scripts, API calls and images) and `--dev` (allows inline scripts, blocks external CDN scripts and `eval`) send a policy. Use `--no-csp` if your application needs more freedom. Without `--ssl`, `upgrade-insecure-requests` is removed from the policy (it would break a server that only listens on HTTP), and `Strict-Transport-Security` is only sent with `--prod --ssl` (in `--dev` it would force `localhost` to HTTPS on every port of your browser). Details: [Content-Security-Policy and Security Headers](#7-content-security-policy-and-security-headers).
7. **Errors:** request errors (invalid JSON bodies, failing custom middleware) are logged in the terminal and answered with their status code only, never with stack traces.
8. **Watch commands on Windows:** without `--shell`, the command is started directly, so scripts such as `npm` (`npm.cmd`) can't be launched. Use `--shell` for them.
9. **Stopping the server:** on `SIGTERM` or `SIGINT` (Ctrl+C), DX Server stops accepting connections, gives requests in progress time to finish, closes its watchers, and attempts to stop the watch command as described above. It drains pending ingestion writes before removing transient build state. Shutdown has a five-second deadline; repeated signals are ignored while it stops. In `--dev`, the tabs that are open reload themselves when the server starts again (and no other tab is opened if it starts within a minute).

---

## Development

```bash
npm install
npm run lint
npm test
```

The code lives in `lib/` (one module per subsystem: configuration, SSL, port, live-reload, ingestion, watcher, SPA routing...) and `bin/index.js` only starts it. The browser code is in real files (`lib/client/`, linted as ES5 browser code). Requiring the package has no side effects.

The test suite (`test/`) uses the built-in Node.js test runner: unit tests of the modules (`test/unit/`) and tests that start real DX Server processes on free ports. Lint and tests run on every push and pull request (Linux, Windows and macOS, Node.js 22.22 and 24), and before publishing (`prepublishOnly`). Set `DX_SERVER_BIN` to run the same tests against another build (for example a previous version).

---

## License

MIT License.

Copyright © 2026 [OKZGN](https://okzgn.com)
