# DX Server 3.1.2: Command line

Every setting is an option of the command: there is no configuration file. A value can follow a space or an equals sign: `--port 3000` or `--port=3000`.

```bash
npx dx-server-js [options]
```

`npx dx-server-js --help` prints this list in your terminal.

## Modes

| Option | Default | Description |
| :--- | :--- | :--- |
| `--dev` | on | [Development mode](https://github.com/okzgn/dx-server-js#development-and-production). |
| `--prod` | off | [Production mode](https://github.com/okzgn/dx-server-js#development-and-production). |
| `--no-bundler` | off | Reload on any change, without waiting for a build. See [Live reload](https://github.com/okzgn/dx-server-js#live-reload). `--dev` only. |
| `--built` | off | Read the build that is piped into DX Server. See [Build ingestion](https://github.com/okzgn/dx-server-js#build-ingestion). |
| `--ingest` | off | Only read the build and run the watch command, without an HTTP server. Requires `--built`. |

## Server options

| Option | Default | Description |
| :--- | :--- | :--- |
| `--port <number>` | `8080` in `--dev`, `80` in `--prod` | Port, from 1 to 65535. With `--ssl` the defaults are `8443` and `443`. |
| `--network <ip>` | `127.0.0.1` in `--dev`, `::` in `--prod` | Address to listen on: IPv4, IPv6 or `localhost`. `0.0.0.0` is every IPv4 interface. See [Network access](https://github.com/okzgn/dx-server-js#network-access). |
| `--allow-host <name>` | none | Accept this name in the `Host` header. `.example.com` includes its subdomains. Repeatable. `--dev` only. |
| `--cors <origins>` | Local ones in `--dev`, any in `--prod` | Comma-separated origins that can read the responses, with credentials. `"*"` is any origin, without credentials. |
| `--no-csp` | off | Do not send the `Content-Security-Policy` header. See [Security headers](https://github.com/okzgn/dx-server-js#security-headers). |
| `--kill` | off | Stop any process that listens on the port. See [Ports and processes](https://github.com/okzgn/dx-server-js#ports-and-processes). |
| `--no-kill` | off | Stop nothing, not even the previous server of this project. |
| `--no-open` | off | Do not open the browser. |
| `--silent` | off | Print only errors. The output of the piped build is hidden too. |

## Files and caching

| Option | Default | Description |
| :--- | :--- | :--- |
| `--root <path>` | Current directory | Project root. The `www`, `lang` and `dx-server` folders and the middleware are searched in it. It must exist. |
| `--public <path>` | `www` | Folder to serve. It must exist; the default one can be created later. |
| `--fallback <path>` | `404.html` | Page for missing files, relative to the public folder. Its name is the [HTTP status](https://github.com/okzgn/dx-server-js#the-fallback-file). |
| `--cache <ms>` | `86400000` in `--prod`, `0` in `--dev` | How long browsers keep the static files: `0`, or a minute or more. HTML files are never cached. |

## HTTPS options

| Option | Default | Description |
| :--- | :--- | :--- |
| `--ssl` | off | Use [HTTPS](https://github.com/okzgn/dx-server-js#https), with a generated certificate unless you give yours. |
| `--no-ssl` | on | Use HTTP. |
| `--cert <path>` | none | Your certificate. Requires `--ssl` and `--key`. |
| `--key <path>` | none | Private key of your certificate. Requires `--ssl` and `--cert`. |

## Watcher options

| Option | Default | Description |
| :--- | :--- | :--- |
| `--watch <path>` | none | Another folder to watch. Required by the options below. |
| `--watch-command <cmd>` | none | [Command to run](https://github.com/okzgn/dx-server-js#watch-commands) at the start and when that folder changes. |
| `--watch-command-timeout <ms>` | `5000` | Time without changes before running the command. |
| `--watch-depth <number>` | `5` | Levels of folders to watch, from 1 to 25. |
| `--watch-ignore <list>` | `node_modules` and dot files | [Patterns](https://github.com/okzgn/dx-server-js#patterns) of the paths to ignore, compared with the full path. |
| `--shell` | off | Run the command in a shell. Requires `--watch-command`. |

## Build ingestion options

All of them require `--built`.

| Option | Default | Description |
| :--- | :--- | :--- |
| `--built-confirm-keywords <list>` | none | [Patterns](https://github.com/okzgn/dx-server-js#patterns) of a successful build. |
| `--built-error-keywords <list>` | `\bERROR\b, bundle generation failed` | [Patterns](https://github.com/okzgn/dx-server-js#patterns) of a failed build. |
| `--built-config <file>` | none | JSON file with the [rules](https://github.com/okzgn/dx-server-js#choose-the-patterns). Repeatable. |
| `--ingest-limit <bytes>` | `1048576` | Size of the output that is kept, from 1 KB to 10 MB. |

## Translation options

All of them are for `--dev`. See [Translation files](https://github.com/okzgn/dx-server-js#translation-files).

| Option | Default | Description |
| :--- | :--- | :--- |
| `--lang <path>` | `lang` | Folder of the translation files. It is created with the first one. |
| `--no-lang` | off | Disable `POST /dx-lang`. |
| `--lang-allow-from <ip-or-cidr>` | none | Accept only these addresses, for example `192.168.1.0/24`. Repeatable. It does not give network access by itself. |
| `--lang-reject-proxy` | off | Reject requests that come through a proxy, also with network access. |

## Frontend options

| Option | Default | Description |
| :--- | :--- | :--- |
| `--frontend` | off | Add the [frontend patches](https://github.com/okzgn/dx-server-js#frontend-patches). `--dev` only. |
| `--frontend-fetch-timeout <ms>` | `30000` | Time to wait for the response of a `fetch`. Requires `--frontend`. |

## Information

| Option | Default | Description |
| :--- | :--- | :--- |
| `--help` | off | Print the options and exit. |
| `--version` | off | Print the version and exit. |

## Paths

Relative paths start in the current directory, like in any other command. Only `--fallback` starts in the public folder, and it must be inside it.

## Invalid values

DX Server never serves another folder, port or certificate than the one you asked for:

*   **It exits with code `1`** when an option does not exist, a port or an address is not valid, the folder of `--root` or `--public` or a certificate does not exist, or two options contradict each other (`--dev --prod`, `--ssl --no-ssl`, `--kill --no-kill`).
*   **It prints a warning** when a number is not valid (and uses the default one), when the `--fallback` file does not exist (and answers with an empty `404`), and when an option has no effect with the others.

## Patterns

`--built-confirm-keywords`, `--built-error-keywords` and `--watch-ignore` are comma-separated lists of regular expressions.

*   Write them as text (`Failed to compile`) or between slashes with flags (`/FAIL/`, `/fatal: \d+/i`).
*   In the build lists, text without slashes ignores case, and `/FAIL/` does not. In `--watch-ignore`, both are case-sensitive.
*   A comma inside slashes, `{}`, `()` or `[]` belongs to the pattern. In any other place, write `\,`.
*   The build lists accept the flags `d`, `i`, `m`, `s` and `u`. `--watch-ignore` ignores `g` and `y`, with a warning.
*   A pattern that is not valid is searched as it is written, with a warning. In `--watch-ignore` it is the name of a file or folder.
