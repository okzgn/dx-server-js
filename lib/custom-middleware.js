'use strict';

const fs = require('fs');

const { files: fileNames } = require('./constants');
const { isActiveInternalRoute } = require('./request-trust');

// Loads the module and checks that it is an Express middleware: the same check in "--dev" and in "--prod".
function requireMiddleware(file){
    const middleware = require(file);
    if(typeof middleware !== 'function'){
        throw new TypeError('the module must export a middleware function: module.exports = function(req, res, next){ ... }');
    }
    return middleware;
}

// Removes the loaded version of the module, so the next "require" reads the file again. Old versions must not stay
// referenced by the parent module either (memory).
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

// "dx-server.middleware.js" of the project root: an Express middleware written by the user.
// - PROD: loaded once, at startup. A middleware that cannot be loaded (it may be an access control) stops the server, and
//   a failing request is answered with 500 (fail closed).
// - DEV: loaded at startup too, and again only when the file changes, so the state of the module (mocks, counters...)
//   is kept between requests, like in PROD. The file can be created, changed or removed without restarting the server.
//   A file that cannot be loaded (the same files that PROD refuses) is reported once, and the requests continue without
//   it until the file changes. A failing request continues to the next handlers.
async function registerCustomMiddleware(app, ctx, Console){
    async function middlewareStat(){
        try { return await fs.promises.stat(ctx.customMiddlewareFilePath); }
        catch(e){
            if(e.code === 'ENOENT'){ return null; }
            throw e;
        }
    }
    const foundOnStart = !!await middlewareStat();
    if(foundOnStart){
        Console.info('Loading custom middleware from:', fileNames.customMiddleware);
    }

    let customMiddleware;
    let customMiddlewareVersion;
    if(ctx.prodModeON && foundOnStart){
        try {
            customMiddleware = requireMiddleware(ctx.customMiddlewareFilePath);
        }
        catch(e){
            Console.error('Cannot load the custom middleware:', ctx.customMiddlewareFilePath, '>', e.message);
            process.exit(1);
        }
    }

    const loadCustomMiddleware = async function(){
        if(ctx.prodModeON){ return customMiddleware; }

        const fileStat = await middlewareStat();
        if(!fileStat){
            if(customMiddlewareVersion !== undefined){ Console.info('Custom middleware removed:', fileNames.customMiddleware); }
            customMiddleware = undefined;
            customMiddlewareVersion = undefined;
            return undefined;
        }

        const version = fileStat.mtimeMs + ':' + fileStat.size;
        if(version !== customMiddlewareVersion){
            // Set first: a file with errors is reported once, and required again only when it changes.
            customMiddlewareVersion = version;
            customMiddleware = undefined;
            try {
                forgetModule(ctx.customMiddlewareFilePath);
                customMiddleware = requireMiddleware(ctx.customMiddlewareFilePath);
                Console.info('Custom middleware (re)loaded:', fileNames.customMiddleware);
            }
            catch(e){
                Console.error('Cannot load the custom middleware:', fileNames.customMiddleware, '>', e.message);
                Console.warn('The requests continue without it until the file changes ("--prod" does not start with this file).');
            }
        }
        return customMiddleware;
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
