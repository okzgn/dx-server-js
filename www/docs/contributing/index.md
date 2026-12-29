# DX Server 3.1.2: Contributing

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

Security reports are private: see [SECURITY.md](https://github.com/okzgn/dx-server-js/blob/main/SECURITY.md). The changes of each version are in [CHANGELOG.md](https://github.com/okzgn/dx-server-js/blob/main/CHANGELOG.md).

## License

[MIT](https://github.com/okzgn/dx-server-js/blob/main/LICENSE). Copyright © 2026 [OKZGN](https://okzgn.com).
