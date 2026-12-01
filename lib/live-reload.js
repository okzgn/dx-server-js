'use strict';

const crypto = require('crypto');
const path = require('path');

const { endpoints, query, host, times, states } = require('./constants');
const { chalk } = require('./console');
const { decodeB64 } = require('./utils');
const { clientKey } = require('./request-trust');
const { isInsideResolved } = require('./paths');
const { readBuildStatus } = require('./build-state');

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

        if(options.always){
            if(typeof options.always_callback === 'function'){ await options.always_callback(options.counter); }
            if((options.counter % options.always) === 0){ Console[options.always_type || 'log'](options.prefix, options.always_message); }
        }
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

    // Shutdown: the event streams never end by themselves.
    function endAllStreams(){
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
    function initializeConnectedIP(req, defaultConfig){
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
        clients[ip] = clients[ip] || Object.assign({}, defaultConfig);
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
        always_message: statusHandlerMessage,
        always_type: 'warn'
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
                connectedIP = initializeConnectedIP(req, statusHandlerWritesConfig);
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
                connectedIP = initializeConnectedIP(req, statusHandlerWritesConfig);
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

        if(!entryPointStat){
            const state = build.state === states.error || build.state === states.compilation ? build.state : states.fileMissing;
            if(state !== lastUnavailableState){
                lastUnavailableState = state;
                writeToAllSubscribers(state);
            }
            return;
        }

        const changedOutsideCore = (burst && burst.length ? burst : [{ path: changedPath }]).some(function(change){
            return change.path && !isInsideResolved(ctx.coreFolder, path.resolve(change.path));
        });
        const vanillaEdit = ctx.noBundlerModeON && changedOutsideCore;
        const status = vanillaEdit || lastUnavailableState || lastInodeReference !== entryPointStat.mtimeMs ? states.update : entryPointStat.mtimeMs;
        lastStatusReference = status;
        lastUnavailableState = undefined;
        lastInodeReference = entryPointStat.mtimeMs;
        writeToAllSubscribers(status);
    }

    // Starts the watcher of the project files ("--watch" folder too) for the live-reload.
    async function startWatching(watcher, watchCommand){
        const initialEntryPointStat = await files.stat(ctx.versionReferenceFilePath);
        lastInodeReference = initialEntryPointStat ? initialEntryPointStat.mtimeMs : undefined;

        const filesAndFoldersToWatch = [ctx.coreFolder, ctx.publicFolder, ctx.entryPointFilePath, ctx.customMiddlewareFilePath];
        if(ctx.watchModeON){
            filesAndFoldersToWatch.push(ctx.watchFolder);
        }

        watcher.filesWatching(filesAndFoldersToWatch, async function(watcherEvent, changedPath, burst){
            const stat = await files.stat(ctx.versionReferenceFilePath);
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
