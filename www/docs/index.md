# DX Server 3.1.1: Quick start

From an empty folder to a page that reloads when you save it, in four steps. You need Node.js 22.22.0 or higher.

## 1. Install it in your project

```bash
npm install -D dx-server-js
```

## 2. Create the page

DX Server serves the `www` folder. Save this as `www/index.html`:

```html www/index.html
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>My app</title>
</head>
<body>
    <h1>Hello</h1>
</body>
</html>
```

## 3. Start the server

```bash
npx dx-server-js
```

Your browser opens `http://localhost:8080`. Edit `index.html`, save it, and the page reloads.

> 💡 **Tip:** if you write plain CSS and JavaScript, without a build, add `--no-bundler` and the page reloads when any file changes. [Choose a setup](https://github.com/okzgn/dx-server-js#choose-a-setup) has the command for each kind of project.

## 4. Keep the commands in `package.json`

```json package.json
{
  "scripts": {
    "dev": "dx-server-js",
    "start": "dx-server-js --prod --port 8080"
  }
}
```

`npm run dev` starts the development server and `npm start` the production one.

## Project layout

Only the public folder is required.

```text
my-app/
├─ www/                       Public folder: everything that is served
│  ├─ index.html              Entry point
│  └─ 404.html                Page for missing files (optional)
├─ lang/                      Translation files (optional)
├─ dx-server.middleware.js    Your middleware (optional)
└─ dx-server/                 Internal state: add it to .gitignore
```
