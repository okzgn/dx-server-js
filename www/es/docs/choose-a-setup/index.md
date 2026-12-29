# DX Server 3.1.2: Elegir una configuración

Lo único que hay que decidir es cómo sabe DX Server que tiene que recargar la página.

| Su proyecto | Comando | La página se recarga cuando |
| :--- | :--- | :--- |
| HTML, CSS y JavaScript sin compilar | `npx dx-server-js --no-bundler` | Cambia cualquier archivo de la carpeta pública |
| Un empaquetador que reescribe `index.html` en cada compilación | `npx dx-server-js` | Cambia `index.html` |
| Un empaquetador que vigila los cambios (modo watch) | `npm run build:watch \| npx dx-server-js --built` | La compilación termina sin errores |
| Un comando de compilación que no vigila los cambios | `npx dx-server-js --no-bundler --watch ./src --watch-command "node build.js"` | Cambia un archivo fuente o su resultado |
| Producción | `npx dx-server-js --prod --port 8080` | Nunca |

Si sus archivos no están en `www`, agregue `--public ./dist` (o la carpeta de su compilación) a cualquiera de ellos.
