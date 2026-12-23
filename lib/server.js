'use strict';

const http = require('http');
const https = require('https');
const express = require('express');

const { DXServer, modes, endpoints, times, states } = require('./constants');
const { createContext } = require('./context');
const { chalk, createConsole } = require('./console');
const { createFiles } = require('./files');
const { parseConfig } = require('./config');
const { isLoopbackAddress, clientKey } = require('./request-trust');
const { freePortFromOtherProcesses, isPortInUse } = require('./port');
const { loadServerCertificates } = require('./ssl');
const { createWatcher } = require('./watcher');
const { createWatchCommand } = require('./watch-command');
const { createBuildState } = require('./build-state');
const { createIngestion } = require('./ingestion');
const { createBrowser } = require('./browser');
const { createLiveReload } = require('./live-reload');
const { registerLangEndpoint } = require('./lang');
const { registerSecurity, answerPreflights } = require('./security');
const { registerCustomMiddleware } = require('./custom-middleware');
const { setDefaultHeaders, registerProtectedFiles, registerSpa, registerStatic } = require('./spa');
const client = require('./client');

function createApp(){
    const app = express();
    // Routes match exactly: "/DX-client.js" or "/dx-client.js/" never reach an internal endpoint (with other CORS rules).
    app.set('case sensitive routing', true);
    app.set('strict routing', true);
    return app;
}

// One DX Server process: its context (configuration and state) and its modules.
function createDXServer(){
    const ctx = createContext();
    const Console = createConsole(ctx);
    const files = createFiles(Console);
    const buildState = createBuildState(ctx, files);
    const watcher = createWatcher(ctx, Console);
    const watchCommand = createWatchCommand(ctx, Console, files);
    const ingestion = createIngestion(ctx, Console, files);
    const browser = createBrowser(ctx, Console, files);
    const liveReload = createLiveReload(ctx, Console, files, browser);
    const app = createApp();

    function reportPortInUse(pids){
        Console.error('Server PORT IN USE.');
        if(ctx.killAnyProcess || ctx.args['no-kill']){ return; }

        // Other processes are not stopped by default: tell how to continue.
        const owner = ctx.port + (pids && pids.length ? ' (PID ' + pids.join(', ') + ')' : '');
        if(ctx.prodModeON){
            Console.error('"--prod" does not stop other processes: stop the one that uses port ' + owner + ', or start DX Server with "--kill".');
        }
        else {
            Console.error('DX Server only stops a previous instance of this project: stop the process that uses port ' + owner + ', choose another one with "--port", or start DX Server with "--kill".');
        }
    }

    // The PID written by the "--dev" server of this project that listens (or listened) on this port, or null.
    async function recordedServerPid(){
        return Number((await files.readFile(ctx.serverReferenceFilePath, true)).trim()) || null;
    }

    // A busy port stops the start, also where the system would let both servers listen (Windows and macOS allow a specific
    // address next to the wildcard address of another process): "localhost" could reach the other one. Before that,
    // "--dev" stops a previous instance of this project (and its watch command), and "--kill" any process that listens on
    // exactly this port (only that process).
    async function preparePort(){
        if(ctx.killModeOFF){
            if(await isPortInUse(ctx.port, ctx.networkExposedTo)){
                reportPortInUse();
                process.exit(1);
            }
            return;
        }

        let result;
        try {
            const options = { previousPid: await recordedServerPid(), onlyPrevious: !ctx.killAnyProcess };
            result = await freePortFromOtherProcesses(ctx.port, ctx.networkExposedTo, Console, options);
        }
        catch(e){
            // Unexpected: "listen" reports a port that is really busy.
            Console.warn('Cannot stop the process on port:', ctx.port, e.message);
            return;
        }
        if(!result.freed){
            if(!result.foreign){ Console.error('Cannot stop the process on port:', ctx.port); }
            reportPortInUse(result.pids);
            process.exit(1);
        }
    }

    function onListening(){
        Console.info('LISTENING on port:', ctx.port, 'exposed to the network:', '"' + ctx.networkExposedTo + '"');

        // The next start of this project on this port can stop this process. "--prod" writes nothing to disk.
        if(ctx.devModeON){ files.writeFile(ctx.serverReferenceFilePath, String(process.pid), true); }

        if(ctx.devModeON && !isLoopbackAddress(ctx.networkExposedTo)){
            Console.warn('DEV mode is reachable from the network ("--network ' + ctx.networkExposedTo + '"): never use it on a public network. Use "--prod" for deployments.');
        }

        // "--prod" only opens the browser when it is started from a terminal (a local preview), never as a service.
        if(ctx.devModeON || process.stdout.isTTY){
            browser.openBrowser(browser.localhostURL());
        }
    }

    function onServerError(e){
        let closeAndExit = true;

        if(e.code === 'EADDRINUSE'){
            reportPortInUse();
        }
        else if(e.code === 'EADDRNOTAVAIL'){
            Console.error('Server ADDRESS NOT AVAILABLE.');
        }
        else if(e.code === 'EACCES'){
            Console.error('Server PORT requires elevated privileges. Use a port above 1024 (e.g. "--port 8080").');
        }
        else {
            closeAndExit = false;
        }

        if(closeAndExit){
            ctx.server.close();
            process.exit(1);
        }

        Console.error('Server error detected:', e.message);
    }

    // The HTTP(S) server. The order of the handlers matters: security headers, compression and CORS first; then the
    // internal endpoints; the custom middleware; the protected files; the SPA navigations; the static files; the fallback.
    async function startServer(){
        // Tabs that were open when the server stopped (a restart) reload themselves: no new tab is opened for them.
        if(ctx.devModeON){ await buildState.deleteOldBrowserOpenReference(); }
        if(ctx.shuttingDown){ return; }

        Console.info('Server mode:', (ctx.prodModeON ? modes.prod : modes.dev) + (ctx.builtModeON ? ' ' + modes.built : ''));

        registerSecurity(app, ctx, Console);

        if(ctx.devModeON){
            liveReload.registerEndpoints(app);
            await liveReload.startWatching(watcher, watchCommand);
            if(ctx.shuttingDown){ return; }
            if(ctx.langEnabled){ registerLangEndpoint(app, ctx, Console, files); }
        }

        app.get(endpoints.client, function(req, res){
            setDefaultHeaders(ctx, res, 'text/javascript');
            return res.status(200).send(ctx.prodModeON ? client.prodModeScript() : client.devModeScript(ctx, clientKey(req.ip)));
        });

        await registerCustomMiddleware(app, ctx, Console);
        if(ctx.shuttingDown){ return; }
        answerPreflights(app);
        const isBlocked = registerProtectedFiles(app, ctx);
        registerSpa(app, ctx, files, liveReload, isBlocked);
        registerStatic(app, ctx, Console, isBlocked);

        const certificates = ctx.SSLModeON ? await loadServerCertificates(ctx, Console, files) : null;
        if(ctx.shuttingDown){ return; }

        // Build the server before freeing the port: an invalid certificate/key pair must not stop another service.
        let server;
        try {
            server = ctx.SSLModeON ? https.createServer(certificates, app) : http.createServer(app);
        }
        catch(e){
            Console.error('NOT READY on port:', ctx.port);
            Console.error('Because:', e);
            process.exit(1);
        }

        try {
            await preparePort();
            if(ctx.shuttingDown){ server.close(); return; }

            ctx.protocol = ctx.SSLModeON ? 'https://' : 'http://';
            ctx.server = server.listen(ctx.port, ctx.networkExposedTo, onListening);
        }
        catch(e){
            Console.error('NOT READY on port:', ctx.port);
            Console.error('Because:', e);
            process.exit(1);
        }

        ctx.server.on('error', onServerError);
    }

    // "--built --ingest": no HTTP server, only the ingestion and the watch command.
    function startWatchCommandOnly(){
        if(!ctx.watchCommandModeON){
            if(ctx.watchModeON){ Console.warn('Ingest only mode: "--watch" has no effect without "--watch-command".'); }
            return;
        }

        Console.info('Watching (ingest only):', ctx.watchFolder);
        watcher.filesWatching([ctx.watchFolder], null, { onEvent: watchCommand.onEvent, onReady: watchCommand.onReady });
    }

    function closeServer(){
        if(!ctx.server || !ctx.server.listening){ return Promise.resolve(); }

        liveReload.endAllStreams();

        return new Promise(function(resolve){
            // Keep-alive connections become idle when their request in progress finishes: they are closed too.
            const closeIdle = setInterval(function(){ ctx.server.closeIdleConnections(); }, 100);
            ctx.server.close(function(){
                clearInterval(closeIdle);
                resolve();
            });
            ctx.server.closeIdleConnections();
        });
    }

    // Stops accepting connections, lets the requests in progress finish, stops the watchers and the watch command,
    // waits for the pending writes of the ingestion and deletes the temporary files. Repeated signals are ignored.
    async function shutdown(kind){
        if(ctx.shuttingDown){ return; }
        ctx.shuttingDown = true;
        // Checked before the streams are closed: the connected tabs reload themselves when the server starts again.
        const tabsOpen = ctx.devModeON && liveReload.hasOpenStreams();

        Console.blue('Shutting down...');
        const endPrefix = 'END';

        // It never hangs: connections that do not finish in time are closed by the exit.
        setTimeout(function(){
            Console.error(DXServer, endPrefix, kind, '(timeout: connections closed)');
            process.exit(1);
        }, times.shutdown).unref();

        try {
            // Removed while the port is still taken: a newer instance writes its own after this one stops listening.
            if(ctx.devModeON && await recordedServerPid() === process.pid){
                await files.deleteFile(ctx.serverReferenceFilePath, true);
            }
            await Promise.all([ingestion.stop(), watchCommand.stop(), watcher.closeWatchers(), closeServer()]);
            if(ctx.builtModeON){
                Console.info('Deleting temporary files...');
                await buildState.cleanBuiltStateFiles();
            }
            if(ctx.devModeON && !ctx.ingestModeON){
                if(tabsOpen){ await buildState.markBrowserOpen(); }
                else { await buildState.deleteBrowserOpenReference(); }
            }
        }
        catch(e){
            Console.error('Shutting down error:', e.message);
            Console.error(DXServer, endPrefix, kind);
            process.exit(1);
        }

        Console.green(DXServer, endPrefix, kind);
        process.exit(0);
    }

    async function start(argv){
        process.on('uncaughtException', function(e){
            console.error(chalk.red(DXServer), chalk.red('Uncaught exception.'));
            console.error(chalk.red('Error details:'), e.message);
            console.error(e);
            process.exit(1);
        });

        // Registered first: a signal received while starting also stops the server in order.
        for(const signal of ['SIGTERM', 'SIGINT']){
            process.on(signal, function(){ shutdown(signal); });
        }

        await parseConfig(ctx, Console, files, argv);
        if(ctx.shuttingDown){ return; }

        // "--prod" writes nothing to disk (read-only file systems): only "--dev" and "--built" need the "dx-server" folder.
        if(!ctx.prodModeON || ctx.builtModeON){
            await buildState.createMainFolders();
        }
        if(ctx.shuttingDown){ return; }

        if(ctx.builtModeON){
            try {
                await buildState.cleanBuiltStateFiles();
                await buildState.writeStatus(states.compilation, '');
                if(ctx.shuttingDown){ return; }
                ingestion.start();
            }
            catch(e){
                Console.error('Ingestion error:', e.message);
            }
        }

        if(ctx.ingestModeON){
            startWatchCommandOnly();
        }
        else {
            await startServer();
        }

        // Once running, a failing promise is logged and the server keeps serving (while starting, it stops the process).
        process.on('unhandledRejection', function(reason, promise){
            Console.error(DXServer, 'Unhandled rejection:', reason);
            Console.error(DXServer, 'Unhandled promise:', promise);
        });

        process.on('exit', function(){
            Console.info('Exit');
        });
    }

    return {
        start
    };
}

// Runs DX Server with the command line arguments ("argv", without the node and script paths).
function main(argv){
    return createDXServer().start(argv).catch(function(e){
        console.error(chalk.red(DXServer), chalk.red('Cannot start:'), e && e.message);
        console.error(e);
        process.exit(1);
    });
}

module.exports = {
    main
};
