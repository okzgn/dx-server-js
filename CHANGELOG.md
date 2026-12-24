# Changelog

## 3.1.2

### Fixed
- The first line of the program was published with a Windows line ending. npm corrects it when it installs the package, but with a tool that does not (Yarn 1, for example) `dx-server-js` did not start on Linux and macOS: `env: node\r: No such file or directory`.

## 3.1.1

The program does not change: its code is the same as in 3.1.0.

### Changed
- New design of the documentation site (`www/`).

### Fixed
- The tests could fail on a slow or busy computer, and `npm test` did not end when a server took too long to start.

## 3.1.0

Changes marked **Breaking** alter documented behaviour.

### Security
- **Breaking** `--dev` let any website read the files it served: the CORS headers reflected every origin, and any `Host` was accepted (DNS rebinding also exposed the live-reload token). Without `--cors`, only local origins (or the same host name on another port) can read the responses, and requests whose `Host` is not `localhost`, an IP address or the machine name are answered with `403`. Use the new `--allow-host <name>` for other names and `--cors` for other origins (`--cors "*"` for any).

### Changed
- **Breaking** `--dev` uses port `8080` by default (`8443` with `--ssl`) instead of `80`/`443`. `--prod` does not change.
- **Breaking** `--dev` no longer stops whatever process uses the port: only a previous instance of the same project (its process id is saved in `dx-server/_server-<port>.tmp`). Use `--kill` to stop any other process. A server started by version 3.0.0 has no saved id: stop it yourself, or start once with `--kill`.
- **Breaking** `--kill` on Windows stops only the process that listens, like on the other systems (it also stopped its child processes). A previous instance of the same project is still stopped with them.
- **Breaking** The custom middleware receives the `OPTIONS` requests, CORS preflights included (before, the server answered them itself). One that rejects requests without credentials must let them pass: `if(req.method === 'OPTIONS'){ return next(); }`.
- **Breaking** In `--dev`, when a build state is published (`--built`), a successful build that only rewrites scripts, styles or pages of the public folder reloads the page, also if it did not touch `index.html`.
- **Breaking** `--built`: with confirm keywords, output after a quiet period no longer clears an error (only a confirmation or a new build does); without them, messages of a process that only waits do not clear it. A line such as `Compiling...` is `compilation`, not `built`.
- **Breaking** `--prod --ssl` with the self signed certificate no longer sends `Strict-Transport-Security`.
- **Breaking** HTML files are never cached by `--cache`, not only `index.html`.
- **Breaking** A browser navigation to a path with a dot (`/users/jane.doe`) gets `index.html` instead of a `404`, unless it has the extension of a known file type.
- A warning is printed when the default public folder `www` does not exist.
- `--help` in a terminal continues each long description under its own column instead of filling the width of the terminal. Through a pipe each option is still one line.
- **Breaking** `/dx-lang` rejects a `dir` or `code` with `/` or `\`: it saved in a folder or file named after the last part.
- Unused code and repeated documentation removed. CI also tests Node.js 26.
- New documentation: `README.md` is organized in a quick start, guides, a reference and troubleshooting, and `www/` is the documentation site, generated from it with `npm run docs`.

### Fixed
- The custom middleware could not be written in a `"type": "module"` project: `export default` is now accepted, and so are `dx-server.middleware.cjs` and `dx-server.middleware.mjs`.
- `/dx-lang` only protected the first level of keys: a save could delete nested translations. Nested keys and array positions can no longer be removed.
- `/dx-lang` answered `409` to a translation file that starts with a byte order mark. It is accepted, and the mark is kept.
- On Windows, two processes saving translations at the same time could fail with `EPERM`.
- `--watch-command` did not tell that a command failed: its exit code (or signal) is now reported.
- `--built` rewrote its three state files with every piece of output: they are written when the state changes, and at most once a second while it does not.
- `--built`: a success followed by an error in the same piece of output was `built`, and the default error word was found inside file names (`error-page.js`).
- The files of `.well-known/` of the public folder answered `404`.
- The `--fallback` page was empty when a folder of the project path starts with a dot.
- Two processes could hold the file lock of `/dx-lang` at once after a process died without releasing it.
- On Windows, `/dx-lang` answered `500` while another program was reading the file: the save is retried during half a second.
- `--no-bundler` did not reload a site without `index.html` in the root of its public folder.
- A missing file requested by parts (`Range`) was a `206` with a part of the `--fallback` page, instead of its status.
- On Windows, the files that DX Server writes in `dx-server/` when a tab connects also ran the `--watch-command` when `--watch` contains that folder.
- The first part of the machine name (`pc` when it is `pc.corp.example`) was not accepted as a local host name.
- A public folder created after the start as a link to a dot folder answered `404` until a restart.
- The tests never finished on Linux and macOS.

## 3.0.0

Safer defaults for servers, and the fixes of a review of 2.4.0. Changes marked **Breaking** alter documented behaviour, so this is a major version.

### Changed
- **Breaking** `--prod` no longer frees the port by default: when it is busy the server exits with code `1` and explains how to continue (stop the other process, or use the new `--kill` option). A production server could stop another service of the machine (for example a web server listening on port 80). `--dev` still frees it (`--no-kill` disables it); `--kill --no-kill` together exit with code `1`.
- **Breaking** `--dev` only listens on this machine (`127.0.0.1`) by default: it was reachable from the local network (`::`), with your sources and its endpoints. Use `--network 0.0.0.0` (or a network address) to test from other devices. `--prod` still listens on every interface (`::`).
- `--dev` checks `dx-server.middleware.js` when it starts, and reports a file that cannot be loaded, also a module that does not export a function. That module was ignored in silence (the log said "(re)loaded"), and `--prod` refuses to start with it: the problem only appeared when deploying. The requests continue without it until the file changes.
- Build ingestion: the error detail (connecting page, terminal, `_buildStatus.tmp` and `_error.tmp`) is the output line that contains the error (`ERROR in ./src/app.ts:3:1`), instead of the keyword that found it (`\bERROR\b`). A very long line (minified code) is cut around the match.

### Fixed
- Port: a server on this machine (`--network 127.0.0.1`, now the `--dev` default) did not see a process listening on `::`, `0.0.0.0` or `::1` with the same port on Windows and macOS: both servers listened, and `localhost` reached the other one (a Node.js server started with `app.listen(port)`, for example). The listeners that `localhost` reaches now count as using the port (they are stopped by port-killing). A busy port that is not freed (`--no-kill`, `--prod` without `--kill`, or a process that cannot be stopped) now stops the start with code `1` on every system: it was left to the operating system, and those systems let both servers listen.
- Build ingestion: terminal escape sequences (colors, hyperlinks) are removed before the output is analyzed, also when a chunk splits them. A colored `ERROR` (some tools color their output even when it is piped, for example on Windows) was not detected by `\bERROR\b`. Your terminal still receives the colored output; `_built.tmp.stdout` keeps the plain text.
- Live-reload: the open tabs lost the live-reload when DX Server was restarted (the new process has another token, and the event stream was rejected). They now reload themselves once when the server answers again. A tab whose stream is rejected before it ever opened is not reloaded, so a page never reloads in a loop. The tabs that are open when `--dev` stops (`SIGTERM`/`SIGINT`) are recorded, so starting it again within a minute does not open another tab.
- `--watch-command` on Windows: a `.cmd` or `.bat` command without `--shell` (Node.js refuses to start it: `spawn EINVAL`) now prints the hint to use `--shell`.

## 2.4.0

This version applies a full technical review of DX Server. Some changes alter documented behaviour (marked **Breaking**): invalid values now stop the server instead of falling back to another place, and some defaults are safer.

### Build rules and translation access
- `--built-config <file>` loads JSON build rules and can be repeated. The CLI can override the error and confirmation lists independently. Slash-delimited regexes take explicit flags, and the default `\bERROR\b` no longer matches `Found 0 errors.`.
- Build ingestion defers a match that ends on a letter, digit or underscore at a live chunk boundary until more output arrives or the input closes. Flushing stdout does not finalize the match, so split output such as `Found 0 error` + `s.` is not reported as an error even after a pause. Malformed entries no longer force valid quantifiers in neighbouring entries to be split.
- Build errors are read and logged even while `index.html` is available, without forcing a reload. A `--dev` viewer never deletes build state owned by a separate ingestion process. Orderly shutdown flushes the last stdout snapshot before removing the transient build state. `_buildStatus.tmp` publishes the state and its detail together atomically; the legacy `_built.tmp`/`_error.tmp` pair is still written and read as a fallback.
- `/dx-lang` validates the origin scheme and rejects recognized proxy headers by default when LAN access is off. `--no-lang` disables the endpoint, `--lang-reject-proxy` also applies forwarding-header rejection on LAN, and `--lang-allow-from` limits direct peer addresses. Instances running this version use a cooperative lock in the lang folder when saving to the same target. A request that times out waiting for the lock receives `503`.
- Protected file checks also apply to implicit index files and configured fallbacks. Production rejects a custom middleware that does not export a function; development middleware file checks are asynchronous. Fallback statuses that prohibit a response body are treated as `404`.
- Port freeing resolves the listener by port and interface, so a process on a different interface is not stopped. The HTTPS server is created before the port is freed, so an invalid certificate/key pair cannot stop an existing service and then fail to start.
- The watcher passes every change of a burst to the live-reload decision, so a state-file write cannot hide a CSS/JS change in `--no-bundler`. The watch command attempts to stop the previous run before restarting and warns if that attempt times out.
- Browser HTML detection honours `q=0`, client injection skips comments/scripts/styles, and the fetch timeout is only announced when an AbortController is available. The connecting page never shows an absolute cross-drive path.

### Security
- Internal endpoints: `/DX-client.js`, `/dx-client.js/` and other spellings reached the internal endpoints with the CORS headers of the static files (the live-reload token was readable by other sites). Routes now match exactly (case-sensitive and strict routing), and the internal endpoints are recognized in any spelling.
- **Breaking** CORS: the default (any origin) and `--cors "*"` reflected the origin **with** `Access-Control-Allow-Credentials: true`. Credentials are now only allowed for an explicit list of origins (`--cors "https://app.test"`).
- **Breaking** `--prod` with `index.html` unavailable answered with the connecting page of DEV mode (with the absolute path of the server and the live-reload token, and an inline script blocked by its own CSP). It now answers with the `--fallback` file. In `--dev` the connecting page shows a relative path and never sends CORS headers.
- **Breaking** `/dx-lang`: any machine of the network could write files by forging the `Origin` and `Host` headers (the `Origin` check only stopped clients that did not send it). It now only accepts requests from this machine, unless `--network` binds the server to a network address explicitly. Malformed `Host` headers (`[127.0.0.12`, `[::1].evil.example`) are rejected.
- **Breaking** `--ssl --cert/--key` with a missing file (or only one of them) fell back to self-signed `localhost` certificates. The server now exits with code `1`.
- The files of `--cert`/`--key` were served when the public folder contained them (`--public .`); symlinks of the public folder could expose `dx-server/` and `dx-server.middleware.js`; `--dev` served `.html` files of dot folders (`.git`, `.cache`). They are never served now.
- Private keys (`cert.key`, `ca.key`) are created only readable by the owner (Linux/macOS), and the certificates folder gets a `.gitignore`.
- **Breaking** `dx-server.middleware.js` in `--prod` failed open: a failing (or not loadable) middleware let the request continue to the static files. It is now loaded at startup (the server does not start if it cannot be loaded) and a failing request is answered with `500`.

### Changed
- **Breaking** Port freeing rewritten without `kill-port` (dependency removed): on Linux/macOS the server exited with code `1` when the port was free (and its digits did not appear in `lsof`); on Windows it killed the processes of any port starting with the same digits (`80` killed `8080`). Now only the process listening on exactly that port is stopped (`SIGTERM`, then `SIGKILL`), nothing is done when the port is free (no fixed 1 second delay), and the server never exits because of it.
- **Breaking** Invalid values exit with code `1`: `--network` that is not an IP address (`localhost` is accepted as `127.0.0.1`; it fell back to `::`, all the interfaces), `--root` or `--public` folders that do not exist (they fell back to the current directory), and `--dev --prod` or `--ssl --no-ssl` together. Invalid numbers print a warning with the default in use. More options without effect are warned (`--built-*-keywords` without `--built`, `--frontend`/`--no-bundler`/`--lang` with `--prod`, server options with `--built --ingest`, `--prod --built`).
- **Breaking** `--silent` also silences the banner, the port and shutdown messages (only errors are printed).
- **Breaking** `--prod` writes nothing to disk: the `dx-server/` folder is not created (it failed on read-only file systems), except for `--built` and the generated certificates of `--ssl`.
- **Breaking** JSON bodies are only parsed by `/dx-lang`: other routes and `dx-server.middleware.js` receive the raw request (it was parsed, with a 1 MB limit, for every route).
- **Breaking** `--prod` only opens the browser when it is started from a terminal (never as a service).
- `index.html` is always sent with `Cache-Control: no-cache` in `--prod`, also when it is requested as a file (`fetch('/index.html')` got 24 hours of cache).
- Graceful shutdown: `SIGTERM`/`SIGINT` let the requests in progress finish, close the event streams, the watchers and the watch command, and wait for the pending writes. Repeated signals are ignored. The signals are handled from the start.
- No more `503` responses after 1000 different client IPs: the clients are kept in a limited list where the least recently seen one is forgotten, and `--prod` does not register clients.
- **Breaking** `--watch-command`: it runs once when the watcher is ready and then after debounced changes to the watch folder; a change was lost when another watched folder changed within 100 ms, and it ran (or not) at startup depending on the order of the initial scan. Quoted arguments work anywhere in an argument (`--define:ENV="a b"`), the output is no longer cut at 128 characters, it runs in the `--root` folder, and long commands are accepted with `--shell`.
- **Breaking** `dx-server.middleware.js` in `--dev` is loaded again only when the file changes (it was loaded again on every request, losing its state). Only the internal endpoints that are active for the current mode and method bypass it: `/dx-lang` with `--no-lang`, `/dx-update` in `--prod`, or a method that the endpoint does not handle, are normal routes for the middleware. Other routes starting with `/dx-` reach it.
- The local CA (`ca.crt`) is reused when the certificate is renewed (a new CA was created every year, and the user had to trust it again). Its key is kept in `ca.key`. The certificate also covers the host name and the network addresses of the machine when the server is reachable from the network, and it is renewed when they change.
- Folders with their own `index.html` are served (`/about/` serves `about/index.html`, `/about` redirects), instead of the root `index.html`.
- The client script is injected at the beginning of `<head>`, so the `--frontend` patches are ready before the scripts of the page. The `--frontend` warning about fetch timeouts is only printed when a fetch is really aborted.
- Keyword lists (`--watch-ignore`, `--built-*-keywords`) no longer split the commas of `{m,n}`, `(...)` or `[...]` (`\d{2,4}` became two broken expressions), and `\,` is a literal comma. Invalid expressions are warned. `--ingest-limit` is counted in UTF-8 bytes.
- The code is split in modules (`lib/`), `bin/index.js` only starts it, and requiring the package has no side effects. The browser code lives in real files (`lib/client/`), linted as ES5 browser code. `SECURITY.md` is included in the package (the README links to it).

### Fixed
- Live-reload: IPv4 connections on the default dual-stack socket (`::ffff:127.0.0.1`) were not recognized as `localhost`: the event stream was rejected (`400`) when the page and the script used different IP versions, and new tabs were opened. The `dx-ip` and `dx-token` values are URL-encoded.
- Live-reload: a build error or compilation state reloaded a page that was working (with the entry point available).
- Live-reload: the connecting page (`HEAD /dx-start-update`) was counted as an open tab; after about 80 seconds without a build a timestamp was written as the build error; a `TypeError` was thrown when a tab closed after its client was forgotten; the heartbeat timer of a client never stopped; and closing a tab printed "Frontend reconnected.".
- A second build error was never printed when it happened after a long time (the elapsed time was always zero), and a different error was hidden by the previous one.
- `--watch-command` on Linux and macOS: the stop attempt checks the process group even after its leader exits. Processes that leave that group are outside the check. On Windows, DX Server uses `taskkill /T /F` while the leader is running and does not check for remaining descendants after the leader exits.
- `/dx-lang`: instances running this version coordinate saves with a cooperative lock and unique temporary files. If another request adds a key first, a subsequent save that omits it is rejected.
- The misleading "Build finished." and delayed "Cleaning..." messages were removed.
- The first watcher event after starting sent "update" even when `index.html` had not changed, and `--no-bundler` sent "update" right after starting.
- The URL opened in the browser for `--ssl --port 80` was `https://localhost` (port 443).

### Added
- Tests: unit tests of the modules (`test/unit/`), the published package, the command line, port freeing, shutdown, security, live-reload, watch command, client script, multi-page sites and custom middleware. `DX_SERVER_BIN` runs the tests against another build.

## 2.3.7

### Fixed
- `--public` pointing to the project root: DX Server internal files (`dx-server/` and `dx-server.middleware.js`) could be served when the configured paths went through a symlink (e.g. `/var` → `/private/var` on macOS). Paths are now compared after resolving symlinks.

## 2.3.6

### Added
- GitHub Actions (`.github/workflows/ci.yml`): lint and tests on every push and pull request (Linux, Windows and macOS; Node.js 22.22 and 24).
- Warning when `--watch` or `--watch-command` is used with `--prod`: the watcher only runs in `--dev` and in `--built --ingest`, so they were silently ignored.

### Changed
- The documentation (`README.md`) describes the `Content-Security-Policy` and the other security headers sent in `--dev` and in `--prod`, and that the watcher does not run in `--prod`.
- Corrected the documentation of the requirements: Node.js 22.22.0 or higher (no mention of 20.19), and the CI matrix.
- `globals` (development dependency) updated to 17.14.0.

## 2.3.5

### Requirements
- Node.js **22.22.0** or higher is required (it was 20.19.0, which reached its end of life in April 2026), because of `chalk` 6 and `chokidar` 6. Options and behaviour are unchanged.

### Fixed
- `--prod`: gzip compression was never applied (the middleware was registered after the handlers that end the response).
- `--fallback`: the HTTP status taken from the file name (`403.html`, `200.html`...) never worked.
- `/dx-lang`: new files and folders can be created; a failed request no longer blocks all later ones; real HTTP status codes are returned (they were always `200`); existing keys can be edited (only removing keys is rejected); writes are atomic.
- Invalid arguments exit with code `1` (they exited with `0`); invalid ports are rejected.
- `--root`: state files (`dx-server/_*.tmp`) and `dx-server.middleware.js` are now resolved from the root folder.
- Path checks used a plain `startsWith`, so sibling folders like `www-secret` could be read when the public folder was `www`.
- Existing files without extension were served as `text/html`; `fetch`/XHR calls (`Accept: */*`) received `index.html`; non-GET requests were answered with the entry point.
- `--frontend`: the fetch timeout never aborted anything (unbound `abort`), the derived `finally` promise produced extra `unhandledrejection` events, abort controllers were never released, `console.error()` threw with no or `null` arguments, and `Request` objects lost their own signal.
- Build ingestion: old errors stuck forever in the retained buffer, keywords were detected again on every chunk, `stdout` was swallowed, a 1 MB file was rewritten per chunk and concurrent writes could interleave. Invalid regular expressions in keywords no longer throw.
- `--ingest` with `--watch-command` never started the watcher.
- Watch command: quoted arguments, `spawn` errors no longer crash the server (hint to use `--shell`), the whole process tree is stopped.
- Heartbeat now reaches every open tab; SSL: CA validity option was misspelled, certificates cover `127.0.0.1` and `::1`, expired certificates are regenerated, `Cert path`/`Key path` labels were swapped, the CA is saved as `ca.crt`, and the certificate no longer carries a fixed personal organization.
- `--watch-ignore` defaults now really ignore dotfiles (the regular expression only matched relative paths).
- `EACCES` on the port exits with an explanation instead of leaving a server that is not listening.
- Custom middleware: created/removed in `--dev` without restarting, `async` rejections handled, `next()` is never called twice.
- Build error text and paths are HTML-escaped in the connecting page.
- Security: a client could pollute `Object.prototype` through the `dx-ip` parameter of `/dx-update` and `/dx-start-update` (for example with `__proto__`). The client maps have no prototype now and the token is compared in constant time.
- Security: the internal `/dx-*` endpoints were readable by any website through the reflected CORS headers (including the live-reload token).
- Security: request errors (for example an invalid JSON body) were answered with the stack trace and the paths of the server.
- `Strict-Transport-Security` was sent in `--dev` and over HTTP (it can force `localhost` to HTTPS on every port of the browser), and `upgrade-insecure-requests` broke `--prod` served over HTTP on a LAN address. Now HSTS is only sent with `--prod --ssl`, and `upgrade-insecure-requests` only with `--ssl`.
- An explicit `--port 80` with `--ssl` (or `--port 443` without it) was silently changed to the other port.
- With a public folder that contains the project root (`--public .`), the `dx-server/` folder (including the certificate key) and `dx-server.middleware.js` were served.
- Static assets were answered with `503` when more than 1000 client IPs were registered: only HTML navigations are counted and limited now.
- `/dx-lang`: names that are not valid on every OS (`<>:"|?*`, trailing dot or space, `con`, `nul`...) are rejected, the temporary file is removed when a write fails, and requests without `Origin` (non-browser clients) are only accepted from this machine.
- The `Server mode` log shows the real mode (`--dev`/`--prod`) also with `--built`.

### Added
- `--cors <origins>` to restrict the origins allowed by CORS (by default any origin is still reflected).
- Tests (`npm test`) for live-reload, `--no-bundler`, `--ssl`, `--cors` and the security fixes; ESLint (`npm run lint`); `prepublishOnly` runs lint and tests; `SECURITY.md`; `files` in `package.json`; `CHANGELOG.md`.
- `--no-open` (do not open the browser) and `--no-csp` (disable `Content-Security-Policy`).
- `/dx-lang` only accepts same-origin requests addressed to a trusted host name.
- Warnings for options that are ignored because the option they depend on is missing and for `--dev` reachable from the network.
- Formatted `--help` with every option.

### Changed
- The version is read from `package.json` (it was duplicated in the code).
- `--prod` no longer injects the (empty) client script.
- `--version` prints only the version.
- The documentation (`README.md`) now describes what each option really does.
- `express` 5.3, `helmet` 8.3, `chalk` 6 and `chokidar` 6.
- Code style unified (ESLint), unused code removed, and the connecting-messages logic simplified (same messages and timing).
- `CHANGELOG.md` is included in the published package.
