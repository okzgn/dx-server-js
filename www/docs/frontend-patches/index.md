# DX Server 3.1.2: Frontend patches

`--frontend` adds some patches to your pages while you develop. They run before your scripts.

```bash
npx dx-server-js --frontend --frontend-fetch-timeout 10000
```

*   **`fetch` with a time limit.** A request without a response in 30 seconds is aborted, with a warning in the console, so a loop of requests does not freeze the browser. The limit ends when the response arrives: slow bodies and streams are not aborted. Calls with their own `signal`, or made with a `Request` object, are not touched.
*   **Readable errors.** `console.error` also prints the error as text, for phones and consoles that do not let you inspect objects.
*   **Old browsers.** `Object.hasOwn` and `Promise.prototype.finally` are added when they are missing.
