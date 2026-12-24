# DX Server 3.1.1: Build ingestion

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

## Build states

| State | When | Browser |
| :--- | :--- | :--- |
| `compilation` | At the start, and when a line announces a build (`Compiling...`, `building for production...`) | Waits |
| `built` | A success pattern appears or, if there is none, there is new output without errors | Reloads if the files changed |
| `error` | An error pattern appears | Keeps the page, or shows the error if there is no `index.html` |

*   The patterns of a piece of output are read in order: an error wins if it is on a later line than the success.
*   **Without success patterns**, the output that follows about 1.5 seconds of silence is a new build. Messages of a tool that only waits, such as `Watching for file changes.`, are not.
*   **With success patterns**, only a success or a new build ends an error. Use text that every successful build prints.

## Choose the patterns

By default an error is the word `ERROR` or the text `bundle generation failed`. The word is not searched inside file names, and `Found 0 errors.` is not an error.

```bash
npm run build:watch | npx dx-server-js --built --built-confirm-keywords "compiled successfully" --built-error-keywords "SyntaxError, Failed to compile"
```

Each list replaces its default one. See [how patterns are written](https://github.com/okzgn/dx-server-js#patterns).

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

## Only the ingestion

`--ingest` reads the build and runs a watch command, without an HTTP server:

```bash
npm run build:watch | npx dx-server-js --built --ingest --watch ./src --watch-command "npm run lint" --shell
```

Another `--dev` server of the same project reads the state that this process publishes, so the bundler and the server can run in different terminals.

## Details of the analysis

*   Colors and other terminal sequences are removed before the analysis, also when they arrive split.
*   A pattern can match across two pieces of output if it fits in the last 256 characters of the previous one plus the new one. A match that ends in a letter, a digit or an underscore at the end of a piece waits for more output, so `Found 0 error` followed by `s.` is not an error.
*   The error detail is the line that contains it, cut around the match when it is very long.
*   The last output is kept in `dx-server/_built.tmp.stdout`, up to `--ingest-limit` bytes.
*   When the piped process ends, a warning is printed.
*   With `--prod`, `--built` prints the output and records the state, without live reload nor error page.
