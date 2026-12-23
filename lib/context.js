'use strict';

const path = require('path');
const crypto = require('crypto');

const { folders, files, host, limits } = require('./constants');
const { ClientRegistry } = require('./client-registry');

// The configuration (from the command line) and the runtime state of one DX Server process, shared by its modules.
function createContext(){
    const ctx = {
        args: {},

        // Modes.
        devModeON: true,
        prodModeON: false,
        SSLModeON: false,
        builtModeON: false,
        ingestModeON: false,
        killModeOFF: false,
        killAnyProcess: false, // "--kill": also stop a process that is not a previous instance of this project.
        serverReferenceFilePath: undefined,
        silentModeON: false,
        watchModeON: false,
        watchCommandModeON: false,
        shellModeON: false,
        frontendModeON: false,
        noBundlerModeON: false,
        noOpenModeON: false,
        noCSPModeON: false,

        // Server.
        port: undefined,
        protocol: undefined,
        server: undefined,
        serverSSLCert: undefined,
        serverSSLKey: undefined,
        networkExposedTo: host.defaultNetwork,
        // "/dx-lang" writes to disk: other machines are only accepted when "--network" binds the server to a network address.
        langFromNetworkAllowed: false,
        langEnabled: true,
        langRejectProxy: false,
        langAllowedPeers: null,
        corsOrigins: [], // Empty: "--prod" reflects any origin (without credentials), "--dev" only local ones.
        allowedHosts: [], // "--allow-host": names accepted in the "Host" header by "--dev", besides the local ones.
        maxAgeCache: limits.defaultMaxAgeCache,
        fallbackStatus: 404,

        // Watcher and watch command.
        watchFolder: undefined, // Only with "--watch".
        watchCommand: '',
        watchCommandTimeoutTime: limits.defaultWatchCommandTimeout,
        fileWatchingSubFoldersDepth: limits.defaultWatchDepth,
        customIgnoredOnWatching: [],

        // Build ingestion.
        builtIngestConfirmKeywordsList: [],
        builtIngestErrorKeywordsList: [],
        ingestChunksLimit: limits.defaultIngestChunks,

        // Client.
        DXServerClientFetchTimeout: limits.defaultFetchTimeout,
        token: crypto.randomBytes(16).toString('hex'),

        // Runtime state.
        // Keyed by client IP (partly sent by the client): maps without prototype, so keys like "__proto__" are plain keys.
        connectedWithHotReload: Object.create(null),
        entryPointCache: null, // An empty "index.html" is a valid (empty) cache.
        watcherInterval: undefined,
        shuttingDown: false
    };

    // Clients that navigated to the server ("--dev" only): the live-reload stream is only accepted from them. It never
    // rejects a navigation: when it is full, the least recently seen client without an open live-reload stream is forgotten.
    ctx.clientRegistry = new ClientRegistry(limits.connectedIPs, function(ip){
        const client = ctx.connectedWithHotReload[ip];
        return !!(client && client.connections && client.connections.size > 0);
    });

    setRootFolder(ctx, process.cwd());
    return ctx;
}

// The project root: the "www", "lang" and "dx-server" folders and "dx-server.middleware.js" are resolved from it.
function setRootFolder(ctx, folder){
    ctx.mainFolder = path.resolve(folder);
    ctx.coreFolder = path.join(ctx.mainFolder, folders.dxServer);
    ctx.certsFolder = path.join(ctx.coreFolder, folders.selfSignedCertificates);
    ctx.langFolder = path.join(ctx.mainFolder, folders.lang);

    ctx.builtReferenceFilePath = path.join(ctx.coreFolder, files.builtReference);
    ctx.errorReferenceFilePath = path.join(ctx.coreFolder, files.errorReference);
    ctx.buildStatusFilePath = path.join(ctx.coreFolder, files.buildStatus);
    ctx.browserOpenReferenceFilePath = path.join(ctx.coreFolder, files.browserOpenReference);
    ctx.customMiddlewareFilePaths = files.customMiddlewares.map(function(name){ return path.join(ctx.mainFolder, name); });

    setPublicFolder(ctx, path.join(ctx.mainFolder, folders.public));
}

function setPublicFolder(ctx, folder){
    ctx.publicFolder = path.resolve(folder);
    ctx.entryPointFilePath = path.join(ctx.publicFolder, files.entryPoint);
    ctx.fallbackFilePath = path.join(ctx.publicFolder, files.fallback);
}

module.exports = {
    createContext,
    setRootFolder,
    setPublicFolder
};
