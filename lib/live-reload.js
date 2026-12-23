'use strict';

const crypto = require('crypto');
const path = require('path');

const { endpoints, query, host, times, states } = require('./constants');
const { chalk } = require('./console');
const { decodeB64 } = require('./utils');
const { clientKey } = require('./request-trust');
const { isInsideResolved } = require('./paths');
const { readBuildStatus } = require('./build-state');

// Files of the public folder that a build writes and that a page runs.
const buildOutputFile = /\.(?:[cm]?js|css|html?)$/i;

// Escalation levels of "writeSlowly", from the most severe. Each one is active once the counter exceeds "options[name]",
// runs "options[name + '_callback']" and prints "options[name + '_message']" the first time and then every "every" calls.
const writeSlowlyLevels = [
    { name: 'last', every: 12, type: 'error' },
    { name: 'very_slow', every: 10, type: 'error' },
    { name: 'slow', every: 8, type: 'warn' },
    { name: 'normal', every: 6, type: 'warn' },
    { name: 'fast', every: 4, type: 'info' },
    { name: 'first', every: 2, type: 'log', fromStart: true }
];

function writeToSubscriber(Console, connection, message, connections, mode){
    if(connection.writableEnded || connection.destroyed){
        if(connections){ connections.delete(connection); }
        return false;
    }
    try {
        connection.write('data: ' + String(message) + '\n\n');
        if(mode !== false){ return true; }
    }
    catch(e){
        Console.warn('Write to connection error:', e.message);
    }

    if(connections){
        connection.end();
        connections.delete(connection);
    }

    return false;
}

// Live-reload ("--dev"): the open tabs of each client (IP) receive Server-Sent Events from "/dx-update" ("update" to
// reload, numbers as heartbeat, build states while the entry point is unavailable). The connecting page calls
// "/dx-start-update" until the entry point is available.
function createLiveReload(ctx, Console, files, browser){
    const clients = ctx.connectedWithHotReload;

    async function writeSlowly(options){
        options.counter = (options.counter || 0) + 1;

        for(const level of writeSlowlyLevels){
            const threshold = options[level.name];
            if(!threshold || (!level.fromStart && options.counter <= threshold)){ continue; }

            const callback = options[level.name + '_callback'];
            if(typeof callback === 'function'){ await callback(); }

            const doneKey = level.name + '_callback_done';
            options[doneKey] = options[doneKey] || 0;
            if((options.counter % level.every) === 0 || !options[doneKey]++){ Console[level.type](options.prefix, options[level.name + '_message']); }
            return;
        }

        if(options.always && (options.counter % options.always) === 0){ Console.warn(options.prefix, options.always_message); }
    }

    function writeToSubscribers(subscribers, message, mode){
        if(subscribers && subscribers.connections){
            subscribers.connections.forEach(function(connection){
                writeToSubscriber(Console, connection, message, subscribers.connections, mode);
            });
        }
    }

    function writeToAllSubscribers(message, mode){
        for(const ip of Object.keys(clients)){
            writeToSubscribers(clients[ip], message, mode);
        }
    }

    // Forgets a client: its tabs receive "update" (they reload, and register again) and its timers are stopped.
    function closeClient(ip){
        if(Object.hasOwn(clients, ip)){
            clearInterval(clients[ip].messages_interval);
            clearInterval(clients[ip].heartbeat_interval);
            writeToSubscribers(clients[ip], states.update, false);
            delete clients[ip];
        }
    }

    // True while a tab is connected (an open event stream).
    function hasOpenStreams(){
        return Object.keys(clients).some(function(ip){
            return !!(clients[ip].connections && clients[ip].connections.size);
        });
    }

    // With a build state published by a producer ("--built"), a successful build that only rewrote scripts or styles
    // reloads the page too: some bundlers do not touch the entry point. Without one, only the entry point tells that a
    // build finished. "outputChanged" stays until a reload, so a failed build reloads once it is fixed.
    let outputChanged = false;
    let outputTimeout;
    const startedAt = Date.now();

    // The state files of another process may have been left by a producer that was killed: they only count when it wrote
    // them after this server started.
    async function hasActiveProducer(){
        if(ctx.builtModeON){ return true; }
        const statusStat = await files.stat(ctx.buildStatusFilePath);
        return !!statusStat && statusStat.mtimeMs >= startedAt;
    }

    function cancelOutputReload(){
        clearTimeout(outputTimeout);
        outputTimeout = undefined;
    }

    function reloadWhenBuilt(){
        cancelOutputReload();
        outputTimeout = setTimeout(async function(){
            outputTimeout = undefined;
            const build = await readBuildStatus(ctx, files);
            if(build.state !== states.built || !await hasActiveProducer()){ return; }
            if(ctx.shuttingDown || !outputChanged){ return; }
            outputChanged = false;
            lastStatusReference = states.update;
            writeToAllSubscribers(states.update);
        }, times.buildOutputQuiet);
    }

    // Shutdown: the event streams never end by themselves.
    function endAllStreams(){
        cancelOutputReload();
        for(const ip of Object.keys(clients)){
            const client = clients[ip];
            clearInterval(client.messages_interval);
            clearInterval(client.heartbeat_interval);
            if(client.connections){
                client.connections.forEach(function(connection){ connection.end(); });
                client.connections.clear();
            }
        }
    }

    // Validates the token and the client IP of a request to the live-reload endpoints, and returns the client key.
    function initializeConnectedIP(req){
        const token = Buffer.from(decodeB64(req.query[query.token]));
        const expectedToken = Buffer.from(ctx.token);
        if(token.length !== expectedToken.length || !crypto.timingSafeEqual(token, expectedToken)){
            throw new Error('Request not authenticated.');
        }

        const ip = clientKey(decodeB64(req.query[query.ip]));
        if(!ctx.clientRegistry.has(ip)){
            closeClient(ip);
            throw new Error('IP not registered or precached request: ' + ip);
        }
        clients[ip] = clients[ip] || Object.assign({}, statusHandlerWritesConfig);
        clients[ip].time = Date.now();
        if(!clients[ip].connections){
            clients[ip].connections = new Set();
        }

        return ip;
    }

    function addSubscriberConnection(ip, res){
        clients[ip].connections.add(res);
        res.on('error', function(e){
            Console.warn('Connection stream error:', e.message);
            // The client may have been removed meanwhile (closeClient).
            if(clients[ip] && clients[ip].connections){ clients[ip].connections.delete(res); }
        });
    }

    const statusHandlerMessage = 'Connect to "' + host.localhost + '"';
    const statusHandlerWritesConfig = {
        prefix: chalk.bold('Notice:'),

        fast: 10,
        fast_message: statusHandlerMessage,

        always: 2,
        always_message: statusHandlerMessage
    };

    // Messages while the connecting page waits for the entry point (shared by every client).
    const statusWritesConfig = {
        prefix: endpoints.startUpdate,

        last: 40,
        last_message: 'The frontend is still waiting for the entry point.',

        very_slow: 30,
        very_slow_message: 'Frontend cannot connect...',

        slow: 20,
        slow_message: 'Frontend connecting is taking extremely long...',

        normal: 10,
        normal_message: 'Frontend connecting is taking too long...',

        fast: 5,
        fast_message: 'Frontend connecting... Something slow...',

        first: 1,
        first_message: 'Frontend connecting...'
    };

    let lastStatusReference;

    function registerEndpoints(app){
        clients[host.localhost] = Object.assign({ time: Date.now() }, statusHandlerWritesConfig);

        // Called (HEAD) by the connecting page every few seconds while the entry point is unavailable. It is not an event
        // stream: the response ends at once and it is never added to the open connections (only its time is updated).
        app.get(endpoints.startUpdate, async function(req, res){
            let connectedIP;
            try {
                connectedIP = initializeConnectedIP(req);
            }
            catch(e){
                Console.error(endpoints.startUpdate, 'error:', e.message);
                return res.status(400).end();
            }

            if(!clients[connectedIP].has_connected){ writeSlowly(statusWritesConfig); }
            else { clients[connectedIP].counter = 0; }

            await files.writeFile(ctx.browserOpenReferenceFilePath, Date.now() + '', true);
            res.status(200).end();
        });

        app.get(endpoints.update, async function(req, res){
            let connectedIP;
            try {
                connectedIP = initializeConnectedIP(req);
                addSubscriberConnection(connectedIP, res);
            }
            catch(e){
                Console.error(endpoints.update, 'error:', e.message);
                return res.status(400).end();
            }

            const client = clients[connectedIP];
            res.setHeader('Content-Type', 'text/event-stream');
            res.setHeader('Cache-Control', 'no-cache');
            res.setHeader('Connection', 'keep-alive');
            res.on('close', function(){
                if(lastStatusReference === states.update){
                    Console.info(endpoints.update, 'Frontend reloaded.');
                }
                else if(lastStatusReference){
                    Console.info(endpoints.update, 'Frontend interaction.');
                }
                Console.info(endpoints.update, 'Frontend disconnected.');

                client.connections.delete(res);
                if(client.connections.size === 0){
                    clearInterval(client.heartbeat_interval);
                    client.heartbeat_interval = undefined;
                }
            });
            client.has_connected = true;
            statusWritesConfig.counter = 0;
            if(!client.heartbeat_interval){
                client.heartbeat_interval = setInterval(function(){
                    writeToSubscribers(client, Date.now());
                }, times.heartbeat);
            }
            writeToSubscriber(Console, res, '1', client.connections);
            await files.writeFile(ctx.browserOpenReferenceFilePath, Date.now() + '', true);
        });
    }

    // Clients without open tabs while the entry point is unavailable: the tabs are reloaded, or a new tab is opened.
    function disconnectionWatcher(watcherEvent, builtIndexFile){
        for(const ip of Object.keys(clients)){
            const timeDiffing = Date.now() - clients[ip].time;
            const fromPollingCallback = (!watcherEvent && !builtIndexFile);
            const fromWatcherCallback = (watcherEvent && (timeDiffing > times.checkingSinceDisconnection) && !builtIndexFile);

            if(fromPollingCallback || fromWatcherCallback){
                if(typeof clients[ip].fast_callback !== 'function'){
                    clients[ip].fast_callback = function(){
                        const client = clients[ip];
                        if(!client){ return; }

                        // An open stream or a connecting page already has a tab. Never open one for a remote client.
                        if(ip === host.localhost && (!client.connections || !client.connections.size) &&
                            (Date.now() - client.time) >= (times.checkingSinceDisconnection * 2)){
                            browser.openBrowser(browser.localhostURL(), true);
                            client.time = Date.now();
                        }
                    };
                }
                if(fromPollingCallback){
                    writeSlowly(clients[ip]);
                }
                else {
                    clients[ip].messages_counter = 0;
                    clearInterval(clients[ip].messages_interval);
                    clients[ip].messages_interval = setInterval(function(){
                        const client = clients[ip];
                        if(!client || client.messages_counter++ > 10){
                            return client && clearInterval(client.messages_interval);
                        }
                        writeSlowly(client);
                    }, times.polling);
                }
            }
            else {
                clients[ip].counter = 0;
                if(builtIndexFile){
                    clients[ip].time = Date.now();
                    clearInterval(clients[ip].messages_interval);
                }
            }
        }
    }

    // Modification time of the entry point when the server starts: only a real change sends "update".
    let lastInodeReference;
    let firstErrorReference;
    let lastMessageErrorReference;
    let lastUnavailableState;

    async function buildingWatcher(entryPointStat, changedPath, burst){
        // The producer owns these files. Keeping the latest state avoids unlinking a newer result from another build.
        const build = await readBuildStatus(ctx, files);
        if(ctx.shuttingDown){ return; }
        const message = build.state === states.compilation ? 'Building...' : build.error;

        if(!message){
            firstErrorReference = undefined;
            lastMessageErrorReference = undefined;
        }
        else {
            const now = Date.now();
            if(!firstErrorReference || message !== lastMessageErrorReference || (now - firstErrorReference) > times.builtStateLong){
                Console.warn(endpoints.update, message);
                firstErrorReference = now;
            }
            lastMessageErrorReference = message;
        }

        const changes = (burst && burst.length ? burst : [{ path: changedPath }]).filter(function(change){
            return change.path && !isInsideResolved(ctx.coreFolder, path.resolve(change.path));
        });
        const vanillaEdit = ctx.noBundlerModeON && changes.length > 0;

        if(!entryPointStat){
            const state = build.state === states.error || build.state === states.compilation ? build.state : states.fileMissing;
            if(state !== lastUnavailableState){
                lastUnavailableState = state;
                writeToAllSubscribers(state);
            }
            // A site without "index.html" in its root: the other pages are edited too. (Any state already reloads the tabs.)
            else if(vanillaEdit){ writeToAllSubscribers(states.update); }
            return;
        }

        const status = vanillaEdit || lastUnavailableState || lastInodeReference !== entryPointStat.mtimeMs ? states.update : entryPointStat.mtimeMs;
        lastStatusReference = status;
        lastUnavailableState = undefined;
        lastInodeReference = entryPointStat.mtimeMs;
        writeToAllSubscribers(status);

        const writesOutput = changes.some(function(change){
            return buildOutputFile.test(change.path) && isInsideResolved(ctx.publicFolder, path.resolve(change.path));
        });
        if(status === states.update){
            outputChanged = false;
            cancelOutputReload();
        }
        // Each new file restarts the quiet period. Other events (the build state) only start it again when it already
        // ended without a successful build: the state files are rewritten while the producer prints.
        else if(writesOutput || (outputChanged && !outputTimeout)){
            outputChanged = true;
            reloadWhenBuilt();
        }
    }

    // Starts the watcher of the project files ("--watch" folder too) for the live-reload.
    async function startWatching(watcher, watchCommand){
        const initialEntryPointStat = await files.stat(ctx.entryPointFilePath);
        lastInodeReference = initialEntryPointStat ? initialEntryPointStat.mtimeMs : undefined;

        const filesAndFoldersToWatch = [ctx.coreFolder, ctx.publicFolder, ctx.entryPointFilePath].concat(ctx.customMiddlewareFilePaths);
        if(ctx.watchModeON){
            filesAndFoldersToWatch.push(ctx.watchFolder);
        }

        watcher.filesWatching(filesAndFoldersToWatch, async function(watcherEvent, changedPath, burst){
            const stat = await files.stat(ctx.entryPointFilePath);
            const entryPointStat = stat && stat.isFile() ? stat : null;
            if(ctx.shuttingDown){ return; }
            disconnectionWatcher(watcherEvent, !!entryPointStat);
            await buildingWatcher(entryPointStat, changedPath, burst);
        }, { onEvent: watchCommand.onEvent, onReady: watchCommand.onReady });
    }

    return {
        registerEndpoints,
        startWatching,
        closeClient,
        hasOpenStreams,
        endAllStreams
    };
}

module.exports = {
    createLiveReload
};
