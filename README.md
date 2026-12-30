# DX Server

**English** | [Español](README.es.md)

A development and production server for frontend projects. It serves a folder, reloads the browser when your build finishes, and tells you when the build fails. It works with any bundler that prints to a terminal, and without one.

```bash
npm install -D dx-server-js
npx dx-server-js
```

It serves `www` at `http://localhost:8080` and opens it in your browser. There is no configuration file.

*   **[Live reload](#live-reload)** of the open tabs, also after the server restarts.
*   **[Build ingestion](#build-ingestion)**: pipe your bundler into DX Server and it knows if the build is running, finished or broken.
*   **[Watch commands](#watch-commands)**: run a linter or a compiler when your files change.
*   **[Routing](#routing-and-fallback)** for single page applications and for sites with many pages.
*   **[Custom middleware](#custom-middleware)** in one Express file: mock an API, proxy it, add headers.
*   **[HTTPS](#https)** with a certificate that is generated for you, or with your own.
*   **[Translation files](#translation-files)** saved from your own page while you develop.
*   **[Production mode](#development-and-production)** with compression, caching and a clean shutdown.

DX Server reloads the whole page. If you need to replace a module and keep the state of the page (HMR), use the development server of your bundler.

**Contents**

*   **Getting started:** [Quick start](#quick-start) · [Choose a setup](#choose-a-setup) · [Development and production](#development-and-production)
*   **Guides:** [Live reload](#live-reload) · [Build ingestion](#build-ingestion) · [Watch commands](#watch-commands) · [Routing and fallback](#routing-and-fallback) · [Custom middleware](#custom-middleware) · [HTTPS](#https) · [Translation files](#translation-files) · [Frontend patches](#frontend-patches)
*   **Reference:** [Command line](#command-line) · [Network access](#network-access) · [Ports and processes](#ports-and-processes) · [Security headers](#security-headers) · [Files and folders](#files-and-folders) · [Troubleshooting](#troubleshooting)
*   **Project:** [Contributing](#contributing) · [License](#license)

## Getting started

### Quick start

From an empty folder to a page that reloads when you save it, in four steps. You need Node.js 22.22.0 or higher.

#### 1. Install it in your project

```bash
npm install -D dx-server-js
```

#### 2. Create the page

DX Server serves the `www` folder. Save this as `www/index.html`:

```html www/index.html
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>My app</title>
</head>
<body>
    <h1>Hello</h1>
</body>
</html>
```

#### 3. Start the server

```bash
npx dx-server-js
```

Your browser opens `http://localhost:8080`. Edit `index.html`, save it, and the page reloads.

> 💡 **Tip:** if you write plain CSS and JavaScript, without a build, add `--no-bundler` and the page reloads when any file changes. [Choose a setup](#choose-a-setup) has the command for each kind of project.

#### 4. Keep the commands in `package.json`

```json package.json
{
  "scripts": {
    "dev": "dx-server-js",
    "start": "dx-server-js --prod --port 8080"
  }
}
```

`npm run dev` starts the development server and `npm start` the production one.

#### Project layout

Only the public folder is required.

```text
my-app/
├─ www/                       Public folder: everything that is served
│  ├─ index.html              Entry point
│  └─ 404.html                Page for missing files (optional)
├─ lang/                      Translation files (optional)
├─ dx-server.middleware.js    Your middleware (optional)
└─ dx-server/                 Internal state: add it to .gitignore
```

### Choose a setup

The only thing to decide is how DX Server knows that it has to reload the page.

| Your project | Command | The page reloads when |
| :--- | :--- | :--- |
| Plain HTML, CSS and JavaScript | `npx dx-server-js --no-bundler` | Any file of the public folder changes |
| A bundler that rewrites `index.html` in each build | `npx dx-server-js` | `index.html` changes |
| A bundler with a watch mode | `npm run build:watch \| npx dx-server-js --built` | The build finishes without errors |
| A build command without a watch mode | `npx dx-server-js --no-bundler --watch ./src --watch-command "node build.js"` | A source or its result changes |
| Production | `npx dx-server-js --prod --port 8080` | Never |

If your files are not in `www`, add `--public ./dist` (or the folder of your build) to any of them.

### Development and production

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

#### Run it in production

`--prod` uses ports `80` and `443`, which usually need privileges on Linux. Behind a reverse proxy, choose a higher one and listen only on your machine:

```bash
npx dx-server-js --prod --port 8080 --network 127.0.0.1
```

It works on read-only file systems. If the system has no IPv6 and the start fails with `Server ADDRESS NOT AVAILABLE`, use `--network 0.0.0.0`.

On `SIGTERM` or `SIGINT` (Ctrl+C) the server stops accepting connections, lets the requests in progress finish, and exits. It never takes more than five seconds, so it fits containers and process managers.

## Guides

### Live reload

In `--dev`, DX Server adds a small script at the beginning of the `<head>` of every HTML page. The script keeps a connection open (Server-Sent Events) and reloads the page when the server says so. Your files are not modified.

The page reloads two seconds after the last change, so saving several files at once is a single reload.

#### Without a bundler

```bash
npx dx-server-js --no-bundler
```

Any change in the public folder reloads the page: HTML, CSS, JavaScript, images. It also works in sites with many pages: `/about.html` and `/about/` get the script too.

#### With a bundler

By default DX Server waits for your build, because reloading in the middle of one shows a broken page. It reloads:

*   when `index.html` changes, or
*   when the build state is known (see [Build ingestion](#build-ingestion)), one second after the scripts, styles and pages of the public folder stop changing, if the build was successful.

If your bundler does not rewrite `index.html`, use build ingestion.

#### When the server restarts

The open tabs reconnect and reload themselves once. If you start the server again within a minute, it does not open another tab.

### Build ingestion

Pipe the output of your bundler into DX Server. It reads the output, detects if the build is running, finished or broken, and reloads the browser only when there is something new to see.

```bash
npm run build:watch | npx dx-server-js --built
```

It works with any tool that prints its progress, such as Webpack, Vite, esbuild or `tsc`. The output is still printed in your terminal, with its colors.

```console
Compiling...
DX Server Build result: compilation
ERROR in ./src/app.js:3:1
DX Server Build result: error
Error keyword detected: \bERROR\b
```

An error does not reload a page that works: you keep the last good version while you fix it. If the bundler has emptied the public folder, the browser shows the line of the error until `index.html` is back.

> 💡 **Tip:** a pipe only carries the standard output. Some tools, such as esbuild, write their errors to the standard error: join both with `npm run build:watch 2>&1 | npx dx-server-js --built`.

#### Build states

| State | When | Browser |
| :--- | :--- | :--- |
| `compilation` | At the start, and when a line announces a build (`Compiling...`, `building for production...`) | Waits |
| `built` | A success pattern appears or, if there is none, there is new output without errors | Reloads if the files changed |
| `error` | An error pattern appears | Keeps the page, or shows the error if there is no `index.html` |

*   The patterns of a piece of output are read in order: an error wins if it is on a later line than the success.
*   **Without success patterns**, the output that follows about 1.5 seconds of silence is a new build. Messages of a tool that only waits, such as `Watching for file changes.`, are not.
*   **With success patterns**, only a success or a new build ends an error. Use text that every successful build prints.

#### Choose the patterns

By default an error is the word `ERROR` or the text `bundle generation failed`. The word is not searched inside file names, and `Found 0 errors.` is not an error.

```bash
npm run build:watch | npx dx-server-js --built --built-confirm-keywords "compiled successfully" --built-error-keywords "SyntaxError, Failed to compile"
```

Each list replaces its default one. See [how patterns are written](#patterns).

To share the rules with your team, save them in a file:

```json build-rules.json
{
  "error": [
    "/\\bERROR\\b/i",
    { "pattern": "fatal: ", "literal": true }
  ],
  "confirm": [
    "/compiled successfully/i",
    { "pattern": "Found 0 errors", "flags": "i" }
  ]
}
```

```bash
npm run build:watch | npx dx-server-js --built --built-config ./build-rules.json
```

*   Each entry is a pattern, or an object with `pattern` and, optionally, `flags` and `literal`. With `"literal": true` the text is searched as it is.
*   `--built-config` can be repeated: the lists are joined in order.
*   A list of a file replaces the default one, and a list of the command line replaces the ones of the files. An empty list disables that detection.
*   A missing file, invalid JSON or an invalid rule stops the start with code `1`.

#### Only the ingestion

`--ingest` reads the build and runs a watch command, without an HTTP server:

```bash
npm run build:watch | npx dx-server-js --built --ingest --watch ./src --watch-command "npm run lint" --shell
```

Another `--dev` server of the same project reads the state that this process publishes, so the bundler and the server can run in different terminals.

#### Details of the analysis

*   Colors and other terminal sequences are removed before the analysis, also when they arrive split.
*   A pattern can match across two pieces of output if it fits in the last 256 characters of the previous one plus the new one. A match that ends in a letter, a digit or an underscore at the end of a piece waits for more output, so `Found 0 error` followed by `s.` is not an error.
*   The error detail is the line that contains it, cut around the match when it is very long.
*   The last output is kept in `dx-server/_built.tmp.stdout`, up to `--ingest-limit` bytes.
*   When the piped process ends, a warning is printed.
*   With `--prod`, `--built` prints the output and records the state, without live reload nor error page.

### Watch commands

Run a command when the files of a folder change:

```bash
npx dx-server-js --watch ./src --watch-command "node build.js"
```

The command runs in the project root, once at the start (or when the folder is created) and then after each change, when `--watch-command-timeout` milliseconds (5 seconds by default) pass without more changes. Its output is printed in your terminal, and its exit code when it fails.

*   **Quotes** group an argument: `"node build.js --name 'a b'"`. Inside double quotes, `\"` is a quote.
*   **`--shell`** runs the command in a shell. You need it for pipes, for commands of the shell and, on Windows, for `npm`, `npx` and other `.cmd` scripts.
*   **`--watch-depth`** limits how many levels of folders are watched, and **`--watch-ignore`** excludes paths. `node_modules`, dot files and dot folders are excluded by default.

The watcher runs in `--dev` and in `--built --ingest`. With `--prod` these options print a warning and are ignored.

#### How the previous run is stopped

If the command is still running when it has to start again, DX Server stops it first:

*   **Linux and macOS:** `SIGTERM` to its group of processes and, after a second, `SIGKILL` if any remains. A process that left the group is not stopped.
*   **Windows:** `taskkill /T /F` to the process and its children. If the main process had already ended, its children are not searched.

If they cannot be stopped in time, a warning is printed and the next run starts anyway.

### Routing and fallback

A request for a page and a request for a file are different things, and DX Server tells them apart by the path and the `Accept` header.

| Request | Response |
| :--- | :--- |
| A file that exists | The file |
| A folder with its own `index.html` (`/about/`) | That page; `/about` redirects to `/about/` |
| Any other page that the browser navigates to (`/users/42`, `/users/jane.doe`) | `index.html`, so your router handles the path |
| A missing file (`/app.js`, `/logo.png`) | The fallback file |
| A `fetch` to a path that does not exist, or another method (`POST`) that nothing handles | The fallback file |
| Dot files and dot folders (`/.git/config`) | The fallback file: they are never served, except `.well-known/` |

A navigation is a `GET` or `HEAD` that accepts `text/html`. A path with the extension of a known type of file (scripts, styles, images, fonts, media, documents, archives) is always a file.

`index.html` is kept in memory and read again when it changes.

#### The fallback file

The fallback is `404.html` of the public folder, if it exists. `--fallback` chooses another file of that folder, and **the name of the file is the HTTP status**:

```bash
npx dx-server-js --prod --fallback 403.html
```

*   `404.html` answers `404 Not Found`.
*   `403.html` answers `403 Forbidden`.
*   `200.html` answers `200 OK`.

A name that is not a status, and the statuses that cannot have a body (`204`, `205` and `304`), answer `404`. Without a fallback file, the response is an empty `404`.

### Custom middleware

Create `dx-server.middleware.js` in the root of your project. It is an Express middleware that sees every request before the files:

```javascript dx-server.middleware.js
module.exports = function(req, res, next){
    if(req.path === '/api/user'){
        return res.json({ name: 'Ada' });
    }
    next();
};
```

In `--dev` you can create, edit or delete the file without restarting the server. Between changes the module stays loaded, so its variables keep their values, like in `--prod`. The modules that it requires are not reloaded.

#### Proxy an API

Your page and your API share the origin, so there is no CORS to configure:

```javascript dx-server.middleware.js
const http = require('http');

module.exports = function(req, res, next){
    if(!req.path.startsWith('/api/')){ return next(); }

    const request = http.request({
        host: '127.0.0.1',
        port: 4000,
        method: req.method,
        path: req.url,
        headers: req.headers
    }, function(response){
        res.writeHead(response.statusCode, response.headers);
        response.pipe(res);
    });
    request.on('error', function(){ res.status(502).end(); });
    req.pipe(request);
};
```

Bodies reach your middleware without being parsed, so you can stream them. To read JSON, install Express in your project and use `express.json()`.

#### Change a header

```javascript dx-server.middleware.js
module.exports = function(req, res, next){
    res.setHeader('X-Robots-Tag', 'noindex');
    next();
};
```

`res.setHeader` also replaces any of the [security headers](#security-headers).

#### ES modules

Use `export default` in a project with `"type": "module"`:

```javascript dx-server.middleware.js
export default function(req, res, next){
    next();
}
```

Or fix the format with the extension: `dx-server.middleware.cjs` or `dx-server.middleware.mjs`. The first file that exists is loaded, in this order: `.js`, `.cjs`, `.mjs`.

#### Errors

| | `--dev` | `--prod` |
| :--- | :--- | :--- |
| The file cannot be loaded | Reported once; requests continue without it until you fix it | The server exits with code `1` |
| It throws, or its promise is rejected | Reported; the request continues | The request gets a `500` and never continues |

`--prod` is strict because your middleware may be what protects a page. The browser only receives the status of an error, never its message nor its stack: they are printed in your terminal.

#### `OPTIONS` requests

Your middleware receives them too, CORS preflights included. A preflight that you pass to `next()` is answered with `204`. If your middleware asks for credentials, let `OPTIONS` pass: browsers send preflights without them.

#### Reserved paths

These paths belong to DX Server and do not reach your middleware while they are active:

| Path | Method | Active in |
| :--- | :--- | :--- |
| `/dx-client.js` | `GET` | `--dev` and `--prod` (in `--prod` it is an empty script) |
| `/dx-update` | `GET` | `--dev` |
| `/dx-start-update` | `GET` | `--dev` |
| `/dx-lang` | `POST` | `--dev`, unless `--no-lang` |

With another mode or method they are normal paths, but `--cors` never applies to them.

### HTTPS

`--ssl` serves your project over HTTPS, with a certificate that DX Server generates for you or with your own:

```bash
npx dx-server-js --ssl
```

It opens `https://localhost:8443` with a certificate generated by `mkcert`. The browser shows a warning until you trust the local certificate authority.

#### Remove the browser warning

Add `dx-server/self-signed-certificates/ca.crt` to the trusted authorities of your system or browser. You do it once: the authority is reused when the certificate is renewed.

> ⚠️ **Warning:** keep `ca.key`, in the same folder, private. Anyone who has it can create certificates that your browser trusts. The folder has a `.gitignore`, and on Linux and macOS only your user can read the keys.

#### Names of the certificate

It covers `localhost`, `127.0.0.1` and `::1`. When the server is reachable from your network (`--network 0.0.0.0`, or `--prod`), it also covers the name and the addresses of your machine, so a phone can use HTTPS once it trusts `ca.crt`.

The certificate is generated again when it expires in less than a week, or when it does not cover the current names and addresses. A new authority is only created, with a warning, when the previous one is missing, invalid, or expires in less than 30 days.

#### Use your own certificate

```bash
npx dx-server-js --prod --ssl --cert ./fullchain.crt --key ./private.key
```

Both files are required. If one is missing or they do not match, the server exits with code `1` before touching the port: it never uses a generated certificate instead. They are never served, even if they are inside the public folder.

### Translation files

In `--dev`, your page can save its own translation files. It is useful to edit texts in place, or to build a small translation panel.

```javascript
fetch('/dx-lang', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
        dir: 'en',
        code: 'navbar',
        keys: { welcome: 'Welcome to my app!' }
    })
});
```

It saves `lang/en/navbar.json`. The folders are created when they do not exist, and `--lang` changes the main one.

#### Rules

*   Send all the keys of the file: you can edit and add keys, but **a request that lacks an existing key is rejected**, at any depth. Nobody deletes a translation by accident.
*   `dir` and `code` are single names, valid in every system: without `/`, `\` or any of `<>:"|?*`, without a dot or a space at the end, and other than the reserved names of Windows (`con`, `nul`...).
*   The body is limited to 1 MB.
*   The format of an existing file is kept: its indentation, line endings and last line. New files use two spaces.
*   The file is replaced in one step, and several servers can save the same file: they wait for each other with a lock file in the `lang` folder. Text editors do not take part in it.

#### Status codes

| Status | Meaning |
| :--- | :--- |
| `200` | Saved |
| `400` | Invalid body, or existing keys are missing |
| `403` | The request is not allowed (see below) |
| `409` | The existing file is not a JSON object |
| `503` | Another server is saving the same file: try again |
| `500` | The file could not be written |

#### Who can save

By default, only pages of this server opened on your machine. The request must have the same origin as the server, and be addressed to `localhost`, an IP address, the name of your machine or an `--allow-host` name.

*   **Other devices of your network** can save when you use `--network` with a network address, for example `--network 0.0.0.0`. You also need it when the server runs in Docker, WSL or a virtual machine.
*   **`--lang-allow-from 192.168.1.0/24`** limits it to those addresses. It looks at the machine that connects, never at an address written in a header.
*   **Proxies:** without network access, requests with forwarding headers (`Forwarded`, `X-Forwarded-*`, `Via`...) are rejected. `--lang-reject-proxy` rejects them also with network access. A proxy that does not send those headers looks like your own machine.
*   **`--no-lang`** disables the endpoint.

### Frontend patches

`--frontend` adds some patches to your pages while you develop. They run before your scripts.

```bash
npx dx-server-js --frontend --frontend-fetch-timeout 10000
```

*   **`fetch` with a time limit.** A request without a response in 30 seconds is aborted, with a warning in the console, so a loop of requests does not freeze the browser. The limit ends when the response arrives: slow bodies and streams are not aborted. Calls with their own `signal`, or made with a `Request` object, are not touched.
*   **Readable errors.** `console.error` also prints the error as text, for phones and consoles that do not let you inspect objects.
*   **Old browsers.** `Object.hasOwn` and `Promise.prototype.finally` are added when they are missing.

## Reference

### Command line

Every setting is an option of the command: there is no configuration file. A value can follow a space or an equals sign: `--port 3000` or `--port=3000`.

```bash
npx dx-server-js [options]
```

`npx dx-server-js --help` prints this list in your terminal.

#### Modes

| Option | Default | Description |
| :--- | :--- | :--- |
| `--dev` | on | [Development mode](#development-and-production). |
| `--prod` | off | [Production mode](#development-and-production). |
| `--no-bundler` | off | Reload on any change, without waiting for a build. See [Live reload](#live-reload). `--dev` only. |
| `--built` | off | Read the build that is piped into DX Server. See [Build ingestion](#build-ingestion). |
| `--ingest` | off | Only read the build and run the watch command, without an HTTP server. Requires `--built`. |

#### Server options

| Option | Default | Description |
| :--- | :--- | :--- |
| `--port <number>` | `8080` in `--dev`, `80` in `--prod` | Port, from 1 to 65535. With `--ssl` the defaults are `8443` and `443`. |
| `--network <ip>` | `127.0.0.1` in `--dev`, `::` in `--prod` | Address to listen on: IPv4, IPv6 or `localhost`. `0.0.0.0` is every IPv4 interface. See [Network access](#network-access). |
| `--allow-host <name>` | none | Accept this name in the `Host` header. `.example.com` includes its subdomains. Repeatable. `--dev` only. |
| `--cors <origins>` | Local ones in `--dev`, any in `--prod` | Comma-separated origins that can read the responses, with credentials. `"*"` is any origin, without credentials. |
| `--no-csp` | off | Do not send the `Content-Security-Policy` header. See [Security headers](#security-headers). |
| `--kill` | off | Stop any process that listens on the port. See [Ports and processes](#ports-and-processes). |
| `--no-kill` | off | Stop nothing, not even the previous server of this project. |
| `--no-open` | off | Do not open the browser. |
| `--silent` | off | Print only errors. The output of the piped build is hidden too. |

#### Files and caching

| Option | Default | Description |
| :--- | :--- | :--- |
| `--root <path>` | Current directory | Project root. The `www`, `lang` and `dx-server` folders and the middleware are searched in it. It must exist. |
| `--public <path>` | `www` | Folder to serve. It must exist; the default one can be created later. |
| `--fallback <path>` | `404.html` | Page for missing files, relative to the public folder. Its name is the [HTTP status](#the-fallback-file). |
| `--cache <ms>` | `86400000` in `--prod`, `0` in `--dev` | How long browsers keep the static files: `0`, or a minute or more. HTML files are never cached. |

#### HTTPS options

| Option | Default | Description |
| :--- | :--- | :--- |
| `--ssl` | off | Use [HTTPS](#https), with a generated certificate unless you give yours. |
| `--no-ssl` | on | Use HTTP. |
| `--cert <path>` | none | Your certificate. Requires `--ssl` and `--key`. |
| `--key <path>` | none | Private key of your certificate. Requires `--ssl` and `--cert`. |

#### Watcher options

| Option | Default | Description |
| :--- | :--- | :--- |
| `--watch <path>` | none | Another folder to watch. Required by the options below. |
| `--watch-command <cmd>` | none | [Command to run](#watch-commands) at the start and when that folder changes. |
| `--watch-command-timeout <ms>` | `5000` | Time without changes before running the command. |
| `--watch-depth <number>` | `5` | Levels of folders to watch, from 1 to 25. |
| `--watch-ignore <list>` | `node_modules` and dot files | [Patterns](#patterns) of the paths to ignore, compared with the full path. |
| `--shell` | off | Run the command in a shell. Requires `--watch-command`. |

#### Build ingestion options

All of them require `--built`.

| Option | Default | Description |
| :--- | :--- | :--- |
| `--built-confirm-keywords <list>` | none | [Patterns](#patterns) of a successful build. |
| `--built-error-keywords <list>` | `\bERROR\b, bundle generation failed` | [Patterns](#patterns) of a failed build. |
| `--built-config <file>` | none | JSON file with the [rules](#choose-the-patterns). Repeatable. |
| `--ingest-limit <bytes>` | `1048576` | Size of the output that is kept, from 1 KB to 10 MB. |

#### Translation options

All of them are for `--dev`. See [Translation files](#translation-files).

| Option | Default | Description |
| :--- | :--- | :--- |
| `--lang <path>` | `lang` | Folder of the translation files. It is created with the first one. |
| `--no-lang` | off | Disable `POST /dx-lang`. |
| `--lang-allow-from <ip-or-cidr>` | none | Accept only these addresses, for example `192.168.1.0/24`. Repeatable. It does not give network access by itself. |
| `--lang-reject-proxy` | off | Reject requests that come through a proxy, also with network access. |

#### Frontend options

| Option | Default | Description |
| :--- | :--- | :--- |
| `--frontend` | off | Add the [frontend patches](#frontend-patches). `--dev` only. |
| `--frontend-fetch-timeout <ms>` | `30000` | Time to wait for the response of a `fetch`. Requires `--frontend`. |

#### Information

| Option | Default | Description |
| :--- | :--- | :--- |
| `--help` | off | Print the options and exit. |
| `--version` | off | Print the version and exit. |

#### Paths

Relative paths start in the current directory, like in any other command. Only `--fallback` starts in the public folder, and it must be inside it.

#### Invalid values

DX Server never serves another folder, port or certificate than the one you asked for:

*   **It exits with code `1`** when an option does not exist, a port or an address is not valid, the folder of `--root` or `--public` or a certificate does not exist, or two options contradict each other (`--dev --prod`, `--ssl --no-ssl`, `--kill --no-kill`).
*   **It prints a warning** when a number is not valid (and uses the default one), when the `--fallback` file does not exist (and answers with an empty `404`), and when an option has no effect with the others.

#### Patterns

`--built-confirm-keywords`, `--built-error-keywords` and `--watch-ignore` are comma-separated lists of regular expressions.

*   Write them as text (`Failed to compile`) or between slashes with flags (`/FAIL/`, `/fatal: \d+/i`).
*   In the build lists, text without slashes ignores case, and `/FAIL/` does not. In `--watch-ignore`, both are case-sensitive.
*   A comma inside slashes, `{}`, `()` or `[]` belongs to the pattern. In any other place, write `\,`.
*   The build lists accept the flags `d`, `i`, `m`, `s` and `u`. `--watch-ignore` ignores `g` and `y`, with a warning.
*   A pattern that is not valid is searched as it is written, with a warning. In `--watch-ignore` it is the name of a file or folder.

### Network access

`--dev` listens only on your machine. To open it from a phone or another computer:

```bash
npx dx-server-js --network 0.0.0.0
```

Then use the address of your machine, for example `http://192.168.1.20:8080`. DX Server prints a warning, because everyone in that network can read your sources.

#### Docker, WSL and virtual machines

The browser is outside of the container, so the server must listen on the network of the container:

```bash
npx dx-server-js --network 0.0.0.0 --no-open
```

If another container calls it by its service name, add it: `--allow-host web`.

#### Your own domain names

`--dev` only answers when the `Host` of the request is one of these. Any other gets a `403`:

*   `localhost` and `*.localhost`
*   An IP address
*   The name of your machine
*   The names of `--allow-host`

It stops a website from reading your server through a domain that points to your machine (DNS rebinding). If you use a tunnel, a reverse proxy or a name of `/etc/hosts`, add it:

```bash
npx dx-server-js --allow-host app.test --allow-host .example.com
```

#### Other origins (CORS)

Without `--cors`, `--dev` only lets local pages read its responses: `localhost`, `127.0.0.1` and `[::1]` in any port, and pages of the same host name as the server. If your frontend is somewhere else, name it:

```bash
npx dx-server-js --cors "http://localhost:3000, https://app.test"
```

Those origins can send credentials (cookies, HTTP authentication). "Any origin", with `"*"` or by default in `--prod`, never can.

### Ports and processes

When the port is free, DX Server stops nothing. When it is busy:

| | By default | With `--kill` | With `--no-kill` |
| :--- | :--- | :--- | :--- |
| `--dev` | Stops the previous `--dev` server of the same project, and its watch command. Otherwise it exits with code `1` and prints the process id. | Stops the process that listens on the port | Exits with code `1` |
| `--prod` | Exits with code `1` | Stops the process that listens on the port | Exits with code `1` |

> ⚠️ **Warning:** `--kill` stops whatever listens there: a database, a Docker container. It only stops that process, on that port and on an address that conflicts with yours.

`localhost` can be `127.0.0.1` or `::1`, so a process that listens on any of them, or on every interface, counts as using the port. Windows and macOS would let two servers share it, and your browser could reach the wrong one.

The process is found with `lsof` or `ss` on Linux and macOS, and with `netstat` on Windows. It is stopped with `SIGTERM` and then `SIGKILL`, or with `taskkill /F` on Windows.

### Security headers

DX Server sends the headers of [helmet](https://helmetjs.github.io/) in both modes. The one that you will notice is `Content-Security-Policy` (CSP), which decides what your page can load.

| Your page wants to | `--dev` | `--prod` |
| :--- | :--- | :--- |
| Run an inline `<script>` | Allowed | **Blocked** |
| Run a script of a CDN | **Blocked** | **Blocked** |
| Use `eval` | **Blocked** | **Blocked** |
| Use `onclick="..."` in the HTML | **Blocked** | **Blocked** |
| Use inline styles | Allowed | Allowed |
| Load a stylesheet of a CDN (Google Fonts) | **Blocked** | Allowed over HTTPS |
| Load fonts of another site | Allowed over HTTPS | Allowed over HTTPS |
| Show images of another site | **Blocked** | **Blocked** |
| Show `data:` images | Allowed | Allowed |
| Show `blob:` images | Allowed | **Blocked** |
| Call an API of another origin | Allowed | **Blocked** |

#### When something is blocked

The console of the browser says `violates the following Content Security Policy directive`. You can:

*   Move inline scripts to files, and serve the libraries from your public folder.
*   [Proxy the API](#proxy-an-api), so it has the same origin.
*   With Webpack, choose a `devtool` without `eval`, such as `source-map`.
*   Use `--no-csp`, which removes this header and keeps the others.

For your own policy, use `--no-csp` and set the header in your [middleware](#custom-middleware):

```javascript dx-server.middleware.js
const policy = "default-src 'self'; script-src 'self' https://cdn.example.com";

module.exports = function(req, res, next){
    res.setHeader('Content-Security-Policy', policy);
    next();
};
```

#### The complete policy

| Directive | `--dev` | `--prod` |
| :--- | :--- | :--- |
| `default-src` | `'self'` | `'self'` |
| `script-src` | `'self' 'unsafe-inline'` | `'self'` |
| `script-src-attr` | `'none'` | `'none'` |
| `style-src` | `'self' 'unsafe-inline'` | `'self' https: 'unsafe-inline'` |
| `img-src` | `'self' data: blob:` | `'self' data:` |
| `font-src` | `'self' https: data:` | `'self' https: data:` |
| `connect-src` | `'self' *` | `'self'`, from `default-src` |
| `object-src` | `'none'` | `'none'` |
| `base-uri`, `form-action`, `frame-ancestors` | `'self'` | `'self'` |
| `upgrade-insecure-requests` | With `--ssl` | With `--ssl` |

#### The other headers

They are sent in both modes, also with `--no-csp`:

*   `Cross-Origin-Resource-Policy: same-origin`: other sites cannot embed your files with `<img>` or `<script>`.
*   `Cross-Origin-Opener-Policy: same-origin`
*   `X-Frame-Options: SAMEORIGIN`
*   `X-Content-Type-Options: nosniff`
*   `Referrer-Policy: no-referrer`
*   `Origin-Agent-Cluster: ?1`

`Strict-Transport-Security` is only sent with `--prod --ssl` and your own certificate.

### Files and folders

DX Server keeps its state in the `dx-server` folder of your project. Add it to `.gitignore`. You can delete it when the server is stopped, but then you have to trust a new `ca.crt`.

| File | Content |
| :--- | :--- |
| `_buildStatus.tmp` | State of the build and its error: `{"state":"error","error":"..."}`. It is replaced in one step, so it is never read half-written. |
| `_built.tmp` | State of the build as text (`compilation`, `built`, `error`), for other programs and previous versions. |
| `_error.tmp` | Line of the last build error, for other programs and previous versions. |
| `_built.tmp.stdout` | Last output of the piped build, without colors. It is the only one of the build files kept when the server stops. |
| `_browserOpen.tmp` | A tab is open: the next start does not open another one. |
| `_server-<port>.tmp` | Process id of the `--dev` server of that port. |
| `self-signed-certificates/` | Generated certificate (`cert.crt`, `cert.key`) and its authority (`ca.crt`, `ca.key`). |

`--prod` writes the build files only with `--built`, and the certificates only with `--ssl` without `--cert` and `--key`.

This folder, your middleware and the files of `--cert` and `--key` are never served, even with `--public .` or through a symbolic link.

### Troubleshooting

#### The page does not reload

*   **You do not use a bundler:** add `--no-bundler`. By default DX Server waits for `index.html` to change.
*   **Your bundler does not rewrite `index.html`:** use [build ingestion](#build-ingestion).
*   **You pipe the build and it stays in `error`:** with `--built-confirm-keywords`, only that text ends an error. Check that every successful build prints it.
*   **The errors are not detected:** they may go to the standard error, which a pipe does not carry. [Join both outputs](#build-ingestion) with `2>&1`.
*   **The page has no `/dx-client.js` script:** it is only added in `--dev`, to pages that DX Server serves.

#### `Server PORT IN USE`

Another program uses the port. Stop it, choose another one with `--port`, or [stop it with `--kill`](#ports-and-processes).

#### `Server PORT requires elevated privileges`

Ports below 1024 need privileges on some systems, and Windows reserves some ranges. Use another one, for example `--port 8080`.

#### `Request rejected, untrusted "Host" header`

The server answers `403` because you opened it with a name that it does not know. Add it with [`--allow-host`](#your-own-domain-names).

#### It works in `--dev` and not in `--prod`

It is almost always the [Content-Security-Policy](#security-headers): `--prod` blocks inline scripts and calls to other origins. The console of the browser tells which one.

#### Another device cannot open it

`--dev` only listens on your machine. Use [`--network 0.0.0.0`](#network-access), and check that the firewall allows the port.

#### The browser says that the connection is not private

The certificate is signed by an authority that your system does not know yet. [Trust `ca.crt`](#remove-the-browser-warning).

#### The watch command does not start on Windows

`npm`, `npx` and other `.cmd` scripts need a shell. Add `--shell`.

#### `Cannot load the custom middleware`

The file has an error, or it does not export a function. In a project with `"type": "module"`, use `export default` or [another extension](#es-modules).

## Project

### Contributing

DX Server is plain JavaScript that Node.js runs as it is, without a build step. To check a change:

```bash
npm install
npm run lint
npm test
```

*   `bin/index.js` only starts the program. The code is in `lib/`, with a module for each part: configuration, HTTPS, port, live reload, ingestion, watcher, routing.
*   `lib/client/` is the code that runs in the browser. It is written in ES5, for old browsers.
*   `test/` has unit tests and tests that start real servers on free ports. `DX_SERVER_BIN` runs them against another build of DX Server.
*   `www/` is the documentation site. `node bin/index.js --no-bundler` opens it. The typefaces of `www/fonts/` have their own license, next to them.

**This file is the source of the documentation**, and `README.es.md` is the one of its Spanish translation, with the same headings in the same order. The pages of `www/docs/` and `www/es/docs/` are generated from them: after editing one, update the other, run `npm run docs` and commit the result. A test fails if you forget it. The first line of a code block can have the name of its file after the language, such as `json package.json`.

The tests run on Linux, Windows and macOS, with Node.js 22.22, 24 and 26, in each push and pull request.

Security reports are private: see [SECURITY.md](SECURITY.md). The changes of each version are in [CHANGELOG.md](CHANGELOG.md).

#### License

[MIT](LICENSE). Copyright © 2026 [OKZGN](https://okzgn.com).
