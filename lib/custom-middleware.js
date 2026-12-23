'use strict';

const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const { isActiveInternalRoute } = require('./request-trust');

// Loads the module and returns its Express middleware: "module.exports = fn" (CommonJS) or "export default fn" (ES
// modules, for example in a project with "type": "module"). The same check in "--dev" and in "--prod". "version" gives a
// changed file a new URL: Node.js never loads the same ES module URL twice.
async function loadMiddleware(file, version){
    const url = pathToFileURL(file).href + (version ? '?v=' + version : '');
    let middleware = (await import(url)).default;
    // CommonJS transpiled from an ES module: "exports.default = fn".
    if(middleware && typeof middleware !== 'function'){ middleware = middleware.default; }
    if(typeof middleware !== 'function'){
        throw new TypeError('the module must export a middleware function: module.exports = function(req, res, next){ ... } ("export default" in an ES module)');
    }
    return middleware;
}

// How to fix a file written in the other module format.
function loadHint(message){
    if(/in ES module scope/.test(message)){
        return 'The project is an ES module ("type": "module"): use "export default function(req, res, next){ ... }", or rename the file to "dx-server.middleware.cjs".';
    }
    if(/Unexpected token 'export'|import statement outside a module/.test(message)){
        return 'To write it as an ES module, name the file "dx-server.middleware.mjs".';
    }
    return '';
}

// Removes the loaded version of a CommonJS module, so it is read again. Old versions must not stay referenced by the
// parent module either. "import" still keeps the code of each version until the server stops (some KB per edit, "--dev").
function forgetModule(file){
    const resolved = require.resolve(file);
    const previous = require.cache[resolved];
    if(previous){
        const children = (previous.parent || module).children || [];
        const position = children.indexOf(previous);
        if(position !== -1){ children.splice(position, 1); }
        delete require.cache[resolved];
    }
}

// "dx-server.middleware.js" (or ".cjs", ".mjs") of the project root: an Express middleware written by the user.
// - PROD: loaded once, at startup. A middleware that cannot be loaded (it may be an access control) stops the server, and
//   a failing request is answered with 500 (fail closed).
// - DEV: loaded at startup too, and again only when the file changes, so the state of the module (mocks, counters...)
//   is kept between requests, like in PROD. The file can be created, changed or removed without restarting the server.
//   A file that cannot be loaded (the same files that PROD refuses) is reported once, and the requests continue without
//   it until the file changes. A failing request continues to the next handlers.
async function registerCustomMiddleware(app, ctx, Console){
    // The first of the supported files that exists, with its "stat"; null when there is none.
    async function findMiddleware(){
        for(const file of ctx.customMiddlewareFilePaths){
            try { return { file, stat: await fs.promises.stat(file) }; }
            catch(e){
                if(e.code !== 'ENOENT'){ throw e; }
            }
        }
        return null;
    }

    function reportLoadError(file, e){
        Console.error('Cannot load the custom middleware:', file, '>', e.message);
        const hint = loadHint(e.message);
        if(hint){ Console.warn(hint); }
    }

    const startFile = await findMiddleware();
    const foundOnStart = !!startFile;
    if(foundOnStart){
        Console.info('Loading custom middleware from:', path.basename(startFile.file));
    }

    let prodMiddleware;
    if(ctx.prodModeON && foundOnStart){
        try {
            prodMiddleware = await loadMiddleware(startFile.file);
        }
        catch(e){
            reportLoadError(startFile.file, e);
            process.exit(1);
        }
    }

    let currentVersion;
    let currentLoad;
    let loads = 0;

    async function reload(file){
        try {
            forgetModule(file);
            const middleware = await loadMiddleware(file, ++loads);
            Console.info('Custom middleware (re)loaded:', path.basename(file));
            return middleware;
        }
        catch(e){
            reportLoadError(path.basename(file), e);
            Console.warn('The requests continue without it until the file changes ("--prod" does not start with this file).');
        }
    }

    const loadCustomMiddleware = async function(){
        if(ctx.prodModeON){ return prodMiddleware; }

        const found = await findMiddleware();
        if(!found){
            if(currentVersion !== undefined){ Console.info('Custom middleware removed.'); }
            currentVersion = undefined;
            currentLoad = undefined;
            return undefined;
        }

        const version = found.file + ':' + found.stat.mtimeMs + ':' + found.stat.size;
        if(version !== currentVersion){
            // Set first: a file with errors is reported once, and loaded again only when it changes. Requests that arrive
            // while it is loading wait for the same load, they never continue without it.
            currentVersion = version;
            currentLoad = reload(found.file);
        }
        return currentLoad;
    };

    // DEV: a file that cannot be loaded is reported when the server starts, not with the first request.
    if(ctx.devModeON && foundOnStart){
        await loadCustomMiddleware();
    }

    app.use(async function(req, res, next){
        // Only the internal routes registered for this mode and method bypass the custom middleware. A route that is not
        // active (for example "/dx-lang" with "--no-lang" or "/dx-update" in "--prod") can be handled by user middleware.
        if(isActiveInternalRoute(ctx, req.method, req.path)){
            return next();
        }

        if(ctx.prodModeON && !foundOnStart){
            return next();
        }

        let nextCalled = false;
        const safeNext = function(error){
            if(nextCalled){ return; }
            nextCalled = true;
            return next(error);
        };
        const recover = function(e){
            Console.error('Custom middleware error:', e instanceof Error ? e.message : e);
            if(nextCalled){ return; }
            nextCalled = true;

            // PROD fails closed: the middleware may be an access control, the request never continues without it.
            if(ctx.prodModeON){
                if(res.headersSent){ return res.destroy(); }
                return res.status(500).end();
            }
            if(!res.headersSent){ next(); }
        };

        try {
            const userMiddleware = await loadCustomMiddleware();

            if(typeof userMiddleware !== 'function'){
                return next();
            }

            const result = userMiddleware(req, res, safeNext);
            if(result && typeof result.then === 'function'){
                result.then(undefined, recover);
            }
        }
        catch(e){
            recover(e);
        }
    });
}

module.exports = {
    registerCustomMiddleware
};
