# DX Server 3.1.0: Live reload

In `--dev`, DX Server adds a small script at the beginning of the `<head>` of every HTML page. The script keeps a connection open (Server-Sent Events) and reloads the page when the server says so. Your files are not modified.

The page reloads two seconds after the last change, so saving several files at once is a single reload.

## Without a bundler

```bash
npx dx-server-js --no-bundler
```

Any change in the public folder reloads the page: HTML, CSS, JavaScript, images. It also works in sites with many pages: `/about.html` and `/about/` get the script too.

## With a bundler

By default DX Server waits for your build, because reloading in the middle of one shows a broken page. It reloads:

*   when `index.html` changes, or
*   when the build state is known (see [Build ingestion](https://github.com/okzgn/dx-server-js#build-ingestion)), one second after the scripts, styles and pages of the public folder stop changing, if the build was successful.

If your bundler does not rewrite `index.html`, use build ingestion.

## When the server restarts

The open tabs reconnect and reload themselves once. If you start the server again within a minute, it does not open another tab.
