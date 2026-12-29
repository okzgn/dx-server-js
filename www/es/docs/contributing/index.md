# DX Server 3.1.2: Cómo contribuir

DX Server es JavaScript puro que Node.js ejecuta tal cual, sin un paso de compilación. Para comprobar un cambio:

```bash
npm install
npm run lint
npm test
```

*   `bin/index.js` solo inicia el programa. El código está en `lib/`, con un módulo para cada parte: configuración, HTTPS, puerto, recarga automática, lectura de la compilación, vigilancia, enrutamiento.
*   `lib/client/` es el código que se ejecuta en el navegador. Está escrito en ES5, para navegadores antiguos.
*   `test/` tiene pruebas unitarias y pruebas que inician servidores reales en puertos libres. `DX_SERVER_BIN` las ejecuta con otra compilación de DX Server.
*   `www/` es el sitio de la documentación. `node bin/index.js --no-bundler` lo abre. Las tipografías de `www/fonts/` tienen su propia licencia, junto a ellas.

**`README.md` es la fuente de la documentación**, y `README.es.md` es la de su traducción al español, con los mismos títulos en el mismo orden. Las páginas de `www/docs/` y `www/es/docs/` se generan a partir de ellos: después de editar uno, actualice el otro, ejecute `npm run docs` y haga commit del resultado. Una prueba falla si lo olvida. La primera línea de un bloque de código puede tener el nombre de su archivo después del lenguaje, como `json package.json`.

Las pruebas se ejecutan en Linux, Windows y macOS, con Node.js 22.22, 24 y 26, en cada push y pull request.

Los informes de seguridad son privados: vea [SECURITY.md](https://github.com/okzgn/dx-server-js/blob/main/SECURITY.md). Los cambios de cada versión están en [CHANGELOG.md](https://github.com/okzgn/dx-server-js/blob/main/CHANGELOG.md).

## Licencia

[MIT](https://github.com/okzgn/dx-server-js/blob/main/LICENSE). Copyright © 2026 [OKZGN](https://okzgn.com).
