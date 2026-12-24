# DX Server 3.1.2: Choose a setup

The only thing to decide is how DX Server knows that it has to reload the page.

| Your project | Command | The page reloads when |
| :--- | :--- | :--- |
| Plain HTML, CSS and JavaScript | `npx dx-server-js --no-bundler` | Any file of the public folder changes |
| A bundler that rewrites `index.html` in each build | `npx dx-server-js` | `index.html` changes |
| A bundler with a watch mode | `npm run build:watch \| npx dx-server-js --built` | The build finishes without errors |
| A build command without a watch mode | `npx dx-server-js --no-bundler --watch ./src --watch-command "node build.js"` | A source or its result changes |
| Production | `npx dx-server-js --prod --port 8080` | Never |

If your files are not in `www`, add `--public ./dist` (or the folder of your build) to any of them.
