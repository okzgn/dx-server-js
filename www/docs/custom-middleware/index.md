# DX Server 3.1.0: Custom middleware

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

## Proxy an API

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

## Change a header

```javascript dx-server.middleware.js
module.exports = function(req, res, next){
    res.setHeader('X-Robots-Tag', 'noindex');
    next();
};
```

`res.setHeader` also replaces any of the [security headers](https://github.com/okzgn/dx-server-js#security-headers).

## ES modules

Use `export default` in a project with `"type": "module"`:

```javascript dx-server.middleware.js
export default function(req, res, next){
    next();
}
```

Or fix the format with the extension: `dx-server.middleware.cjs` or `dx-server.middleware.mjs`. The first file that exists is loaded, in this order: `.js`, `.cjs`, `.mjs`.

## Errors

| | `--dev` | `--prod` |
| :--- | :--- | :--- |
| The file cannot be loaded | Reported once; requests continue without it until you fix it | The server exits with code `1` |
| It throws, or its promise is rejected | Reported; the request continues | The request gets a `500` and never continues |

`--prod` is strict because your middleware may be what protects a page. The browser only receives the status of an error, never its message nor its stack: they are printed in your terminal.

## `OPTIONS` requests

Your middleware receives them too, CORS preflights included. A preflight that you pass to `next()` is answered with `204`. If your middleware asks for credentials, let `OPTIONS` pass: browsers send preflights without them.

## Reserved paths

These paths belong to DX Server and do not reach your middleware while they are active:

| Path | Method | Active in |
| :--- | :--- | :--- |
| `/dx-client.js` | `GET` | `--dev` and `--prod` (in `--prod` it is an empty script) |
| `/dx-update` | `GET` | `--dev` |
| `/dx-start-update` | `GET` | `--dev` |
| `/dx-lang` | `POST` | `--dev`, unless `--no-lang` |

With another mode or method they are normal paths, but `--cors` never applies to them.
