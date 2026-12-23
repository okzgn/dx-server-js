'use strict';

const fs = require('fs');
const path = require('path');
const express = require('express');

const { entryPointTimeoutMessage, fileExtensions, files: fileNames, limits } = require('./constants');
const { readBuildStatus } = require('./build-state');
const { resolveRealPath, isInsideResolved, hasDotSegment } = require('./paths');
const { escapeHTML } = require('./utils');
const { requestAcceptsHTMLDocument, clientKey } = require('./request-trust');
const client = require('./client');

function setDefaultHeaders(ctx, res, contentType){
    if(ctx.devModeON){
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
    }
    else if(contentType === 'text/html'){
        // HTML documents (the entry point) must be revalidated (ETag): they reference the current bundles.
        res.setHeader('Cache-Control', 'no-cache');
    }
    if(contentType){ res.setHeader('Content-Type', contentType); }
}

async function sendFallback(ctx, res, isBlocked){
    if(ctx.fallbackFilePath && !await isBlocked(ctx.fallbackFilePath)){
        setDefaultHeaders(ctx, res, 'text/html');
        // "isBlocked" already refused the dot files of the public folder: folders above it can start with a dot.
        // Without ranges: a missing file requested by parts would be a "206" with a part of this page.
        return res.status(ctx.fallbackStatus).sendFile(ctx.fallbackFilePath, { dotfiles: 'allow', acceptRanges: false });
    }
    return res.status(404).end();
}

// DX Server internal files and the custom SSL certificate and key are never served: also when the public folder contains
// them (e.g. "--public .") or when a symlink inside the public folder points to them.
function registerProtectedFiles(app, ctx){
    const comparablePath = (process.platform === 'win32' || process.platform === 'darwin') ? function(file){ return file.toLowerCase(); } : function(file){ return file; };
    const protectedPaths = [ctx.coreFolder, ctx.serverSSLCert, ctx.serverSSLKey].concat(ctx.customMiddlewareFilePaths)
        .filter(Boolean).flatMap(function(file){ return [file, resolveRealPath(file)].map(comparablePath); });
    const isProtectedPath = function(file){
        const comparableFile = comparablePath(file);
        return protectedPaths.some(function(protectedPath){ return isInsideResolved(protectedPath, comparableFile); });
    };

    // Dot files and folders are hidden, except ".well-known" of the public folder, which exists to be read by others
    // (certificate challenges, "security.txt"...).
    const isHidden = function(relativePath){ return hasDotSegment(relativePath.replace(/^\.well-known(?=$|[\\/])/, '')); };

    // Resolved with the first file that exists: the public folder can be created (as a link too) after the start.
    let realPublicFolder;
    const wellKnownFolder = path.join(ctx.publicFolder, '.well-known');

    // ".well-known" can be a link to a folder with the same name outside of the public folder (shared by several sites).
    async function isInSharedWellKnown(file, realFile){
        if(!isInsideResolved(wellKnownFolder, file)){ return false; }
        const realFolder = comparablePath(await fs.promises.realpath(wellKnownFolder));
        return path.basename(realFolder) === '.well-known' && isInsideResolved(realFolder, realFile) && !hasDotSegment(path.relative(realFolder, realFile));
    }

    async function isBlocked(file){
        if(isProtectedPath(file) || isHidden(path.relative(ctx.publicFolder, file))){ return true; }
        try {
            const realFile = comparablePath(await fs.promises.realpath(file));
            if(isProtectedPath(realFile)){ return true; }
            if(!realPublicFolder){ realPublicFolder = comparablePath(await fs.promises.realpath(ctx.publicFolder)); }
            return isHidden(path.relative(realPublicFolder, realFile)) && !await isInSharedWellKnown(file, realFile);
        }
        catch(e){
            // Nothing can be served at a missing path. Other resolution failures do not establish that it is public.
            return e.code !== 'ENOENT' && e.code !== 'ENOTDIR';
        }
    }

    app.use(async function(req, res, next){
        if(req.method !== 'GET' && req.method !== 'HEAD'){ return next(); }

        let requestedPath;
        try {
            requestedPath = decodeURIComponent(req.path);
        }
        catch(e){
            return next();
        }

        const requestedFile = path.join(ctx.publicFolder, requestedPath);
        if(await isBlocked(requestedFile) || (/[\\/]$/.test(requestedPath) && await isBlocked(path.join(requestedFile, fileNames.entryPoint)))){
            return sendFallback(ctx, res, isBlocked);
        }
        next();
    });
    return isBlocked;
}

// Browser navigations (GET/HEAD accepting "text/html"): HTML files of the public folder (DEV: with the client script),
// folders with their own "index.html", and any other route gets the entry point (SPA). On DEV, when the entry point is
// unavailable, the connecting page is shown instead. Existing files are served as they are.
function registerSpa(app, ctx, files, liveReload, isBlocked){
    let entryPointTimestamp;

    const sendHTML = async function(res, file){
        setDefaultHeaders(ctx, res, 'text/html');
        const html = await files.readFile(file);
        return res.status(200).send(ctx.devModeON ? client.injectClientScript(html) : html);
    };

    const connectingPage = function(ipFrom, errorReference){
        const attempts = ctx.clientRegistry.attempts(ipFrom);
        let status = 'Trying to connect entry point (' + attempts + ') ...';
        if(errorReference){
            // The output line of the error (other producers may write a longer detail).
            status = errorReference.length > limits.buildErrorLength ? errorReference.slice(0, limits.buildErrorLength) + ' …' : errorReference;
            status = 'Build error: ' + escapeHTML(status);
        }
        else if(attempts > 40){ status = entryPointTimeoutMessage; }
        const relativeEntryPoint = path.relative(ctx.mainFolder, ctx.entryPointFilePath);
        const entryPoint = escapeHTML(relativeEntryPoint && !path.isAbsolute(relativeEntryPoint) ? relativeEntryPoint : fileNames.entryPoint);
        return client.connectingPage(ctx, ipFrom, status + '<br><br>( ' + entryPoint + ' )');
    };

    app.use(async function(req, res, next){
        if(req.method !== 'GET' && req.method !== 'HEAD'){
            return next();
        }

        const ext = path.extname(req.path).toLowerCase();

        // Only browser navigations (explicit "text/html" in Accept) are routed to the entry point; "fetch" and "XHR"
        // calls (Accept: */*) are not. Assets never reach the clients control below, so they are always served.
        if(fileExtensions.has(ext) || !requestAcceptsHTMLDocument(req)){
            return next();
        }

        const ipFrom = clientKey(req.ip);

        // Only DEV mode needs to know the clients (live-reload): PROD never registers nor limits them.
        if(ctx.devModeON){
            const forgotten = ctx.clientRegistry.touch(ipFrom);
            if(forgotten !== null){ liveReload.closeClient(forgotten); }
        }

        if(req.path !== '/' && req.path !== '/' + fileNames.entryPoint){
            let requestedPath;
            try {
                requestedPath = decodeURIComponent(req.path);
            }
            catch(e){
                return next();
            }

            const htmlFilePath = path.join(ctx.publicFolder, requestedPath);
            // Lexical check ("path.join" already resolved any ".."): no blocking file system call per request.
            if(isInsideResolved(ctx.publicFolder, htmlFilePath)){
                const htmlFileStat = await files.stat(htmlFilePath);
                if(htmlFileStat && htmlFileStat.isFile()){
                    // Existing files without HTML extension, any file on PROD (nothing to inject) and dotfiles (".git",
                    // ".cache"...: ignored by the static handler) are never read here.
                    if((ext !== '.html' && ext !== '.htm') || ctx.prodModeON || hasDotSegment(requestedPath)){
                        return next();
                    }
                    return sendHTML(res, htmlFilePath);
                }

                // A folder with its own "index.html" (multi-page sites): "/about/" serves "about/index.html".
                if(htmlFileStat && htmlFileStat.isDirectory() && !hasDotSegment(requestedPath)){
                    const folderIndexPath = path.join(htmlFilePath, fileNames.entryPoint);
                    const folderIndexStat = await files.stat(folderIndexPath);
                    if(folderIndexStat && folderIndexStat.isFile()){
                        if(await isBlocked(folderIndexPath)){ return sendFallback(ctx, res, isBlocked); }
                        // PROD: the static handler serves it (and redirects "/about" to "/about/").
                        if(ctx.prodModeON){
                            return next();
                        }
                        if(!req.path.endsWith('/')){
                            // Leading slashes are collapsed: "//host/path" would be another site.
                            const queryIndex = req.originalUrl.indexOf('?');
                            return res.redirect(302, '/' + req.path.replace(/^\/+/, '') + '/' + (queryIndex === -1 ? '' : req.originalUrl.slice(queryIndex)));
                        }
                        return sendHTML(res, folderIndexPath);
                    }
                }
            }
        }

        try {
            const currentEntryPointStat = await files.stat(ctx.entryPointFilePath);
            if(!currentEntryPointStat || !currentEntryPointStat.isFile() || await isBlocked(ctx.entryPointFilePath)){
                throw new Error('Cannot verify entry point.');
            }
            setDefaultHeaders(ctx, res, 'text/html');
            if(ctx.entryPointCache === null || (currentEntryPointStat.mtimeMs !== entryPointTimestamp)){
                const html = await files.readFile(ctx.entryPointFilePath);
                ctx.entryPointCache = ctx.devModeON ? client.injectClientScript(html) : html;
                entryPointTimestamp = currentEntryPointStat.mtimeMs;
            }
            return res.status(200).send(ctx.entryPointCache);
        }
        catch(e){
            ctx.entryPointCache = null;
            entryPointTimestamp = 0;

            // The connecting page (with the live-reload token) only exists on DEV mode: PROD answers with the fallback.
            if(ctx.prodModeON){
                return sendFallback(ctx, res, isBlocked);
            }

            ctx.clientRegistry.addAttempt(ipFrom);
            // Same-origin only, like the internal endpoints: it contains the live-reload token.
            res.removeHeader('Access-Control-Allow-Origin');
            res.removeHeader('Access-Control-Allow-Credentials');
            const build = await readBuildStatus(ctx, files);
            return res.status(404).send(connectingPage(ipFrom, build.error));
        }
    });
}

// Static files of the public folder, the fallback, and the error handler (last).
function registerStatic(app, ctx, Console, isBlocked){
    // The client script cannot be injected in the HTML files of the static handler: it goes after the SPA handler.
    // HTML documents are never cached by "--cache" (the entry point and the other pages reference the current bundles).
    const setStaticHeaders = function(res, filePath){
        if(/\.html?$/i.test(filePath)){ res.setHeader('Cache-Control', 'no-cache'); }
    };
    const staticOptions = ctx.prodModeON ? { maxAge: ctx.maxAgeCache, etag: true, lastModified: true, setHeaders: setStaticHeaders } : { maxAge: ctx.maxAgeCache, etag: false, setHeaders: setStaticHeaders };
    // ".well-known" is a dot folder, ignored by the static handler of the public folder. "isBlocked" already refused the
    // hidden files inside it.
    app.use('/.well-known', express.static(path.join(ctx.publicFolder, '.well-known'), Object.assign({ dotfiles: 'allow' }, staticOptions)));
    app.use(express.static(ctx.publicFolder, staticOptions));

    app.use(function(req, res){ return sendFallback(ctx, res, isBlocked); });

    // Errors (invalid JSON bodies, failing custom middleware...) are logged, never sent to the client with their stack trace.
    app.use(function(e, req, res, next){
        const errorStatus = Number(e.status || e.statusCode);
        const status = (Number.isInteger(errorStatus) && errorStatus >= 400 && errorStatus < 600) ? errorStatus : 500;
        Console[status >= 500 ? 'error' : 'warn']('Request error:', req.method, req.path, status, e.message);
        if(res.headersSent){ return next(e); }
        return res.status(status).end();
    });
}

module.exports = {
    setDefaultHeaders,
    registerProtectedFiles,
    registerSpa,
    registerStatic
};
