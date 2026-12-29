# DX Server 3.1.2: Inicio rápido

De una carpeta vacía a una página que se recarga al guardarla, en cuatro pasos. Necesita Node.js 22.22.0 o superior.

## 1. Instálelo en su proyecto

```bash
npm install -D dx-server-js
```

## 2. Cree la página

DX Server sirve la carpeta `www`. Guarde esto como `www/index.html`:

```html www/index.html
<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <title>Mi app</title>
</head>
<body>
    <h1>Hola</h1>
</body>
</html>
```

## 3. Inicie el servidor

```bash
npx dx-server-js
```

Su navegador abre `http://localhost:8080`. Edite `index.html`, guárdelo y la página se recarga.

> 💡 **Consejo:** si escribe CSS y JavaScript sin compilar, agregue `--no-bundler` y la página se recargará cuando cambie cualquier archivo. En [Elegir una configuración](https://github.com/okzgn/dx-server-js/blob/main/README.es.md#elegir-una-configuración) está el comando para cada tipo de proyecto.

## 4. Guarde los comandos en `package.json`

```json package.json
{
  "scripts": {
    "dev": "dx-server-js",
    "start": "dx-server-js --prod --port 8080"
  }
}
```

`npm run dev` inicia el servidor de desarrollo y `npm start`, el de producción.

## Estructura del proyecto

Solo la carpeta pública es obligatoria.

```text
my-app/
├─ www/                       Carpeta pública: todo lo que se sirve
│  ├─ index.html              Punto de entrada
│  └─ 404.html                Página para archivos que no existen (opcional)
├─ lang/                      Archivos de traducción (opcional)
├─ dx-server.middleware.js    Su middleware (opcional)
└─ dx-server/                 Estado interno: agréguela a .gitignore
```
