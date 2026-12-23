# DX Server 3.1.0: Routing and fallback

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

## The fallback file

The fallback is `404.html` of the public folder, if it exists. `--fallback` chooses another file of that folder, and **the name of the file is the HTTP status**:

```bash
npx dx-server-js --prod --fallback 403.html
```

*   `404.html` answers `404 Not Found`.
*   `403.html` answers `403 Forbidden`.
*   `200.html` answers `200 OK`.

A name that is not a status, and the statuses that cannot have a body (`204`, `205` and `304`), answer `404`. Without a fallback file, the response is an empty `404`.
