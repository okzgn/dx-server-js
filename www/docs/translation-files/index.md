# DX Server 3.1.0: Translation files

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

## Rules

*   Send all the keys of the file: you can edit and add keys, but **a request that lacks an existing key is rejected**, at any depth. Nobody deletes a translation by accident.
*   `dir` and `code` are single names, valid in every system: without `/`, `\` or any of `<>:"|?*`, without a dot or a space at the end, and other than the reserved names of Windows (`con`, `nul`...).
*   The body is limited to 1 MB.
*   The format of an existing file is kept: its indentation, line endings and last line. New files use two spaces.
*   The file is replaced in one step, and several servers can save the same file: they wait for each other with a lock file in the `lang` folder. Text editors do not take part in it.

## Status codes

| Status | Meaning |
| :--- | :--- |
| `200` | Saved |
| `400` | Invalid body, or existing keys are missing |
| `403` | The request is not allowed (see below) |
| `409` | The existing file is not a JSON object |
| `503` | Another server is saving the same file: try again |
| `500` | The file could not be written |

## Who can save

By default, only pages of this server opened on your machine. The request must have the same origin as the server, and be addressed to `localhost`, an IP address, the name of your machine or an `--allow-host` name.

*   **Other devices of your network** can save when you use `--network` with a network address, for example `--network 0.0.0.0`. You also need it when the server runs in Docker, WSL or a virtual machine.
*   **`--lang-allow-from 192.168.1.0/24`** limits it to those addresses. It looks at the machine that connects, never at an address written in a header.
*   **Proxies:** without network access, requests with forwarding headers (`Forwarded`, `X-Forwarded-*`, `Via`...) are rejected. `--lang-reject-proxy` rejects them also with network access. A proxy that does not send those headers looks like your own machine.
*   **`--no-lang`** disables the endpoint.
