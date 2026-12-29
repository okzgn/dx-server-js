# DX Server 3.1.2: Parches para el frontend

`--frontend` agrega algunos parches a sus páginas mientras desarrolla. Se ejecutan antes que sus scripts.

```bash
npx dx-server-js --frontend --frontend-fetch-timeout 10000
```

*   **`fetch` con un tiempo límite.** Una petición sin respuesta en 30 segundos se cancela, con una advertencia en la consola, para que un bucle de peticiones no congele el navegador. El límite termina cuando llega la respuesta: no se cancelan los contenidos lentos ni las transmisiones continuas. No se modifican las llamadas con su propio `signal`, ni las hechas con un objeto `Request`.
*   **Errores legibles.** `console.error` también muestra el error como texto, para teléfonos y consolas que no permiten inspeccionar objetos.
*   **Navegadores antiguos.** Se agregan `Object.hasOwn` y `Promise.prototype.finally` cuando faltan.
