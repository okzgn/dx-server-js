# DX Server 3.1.2: Security headers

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

## When something is blocked

The console of the browser says `violates the following Content Security Policy directive`. You can:

*   Move inline scripts to files, and serve the libraries from your public folder.
*   [Proxy the API](https://github.com/okzgn/dx-server-js#proxy-an-api), so it has the same origin.
*   With Webpack, choose a `devtool` without `eval`, such as `source-map`.
*   Use `--no-csp`, which removes this header and keeps the others.

For your own policy, use `--no-csp` and set the header in your [middleware](https://github.com/okzgn/dx-server-js#custom-middleware):

```javascript dx-server.middleware.js
const policy = "default-src 'self'; script-src 'self' https://cdn.example.com";

module.exports = function(req, res, next){
    res.setHeader('Content-Security-Policy', policy);
    next();
};
```

## The complete policy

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

## The other headers

They are sent in both modes, also with `--no-csp`:

*   `Cross-Origin-Resource-Policy: same-origin`: other sites cannot embed your files with `<img>` or `<script>`.
*   `Cross-Origin-Opener-Policy: same-origin`
*   `X-Frame-Options: SAMEORIGIN`
*   `X-Content-Type-Options: nosniff`
*   `Referrer-Policy: no-referrer`
*   `Origin-Agent-Cluster: ?1`

`Strict-Transport-Security` is only sent with `--prod --ssl` and your own certificate.
