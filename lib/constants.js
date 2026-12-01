'use strict';

// Names, defaults and timings shared by the modules of DX Server (nothing here changes at runtime).

const DXServer = 'DX Server';
const DXClient = 'DX Client';

const modes = {
    dev: '--dev',
    prod: '--prod',
    noSSL: '--no-ssl',
    SSL: '--ssl',
    built: '--built',
    kill: '--kill',
    noKill: '--no-kill',
    silent: '--silent',
    ingest: '--ingest',
    shell: '--shell',
    frontend: '--frontend',
    noBundler: '--no-bundler',
    noOpen: '--no-open',
    noCSP: '--no-csp'
};

const folders = {
    dxServer: 'dx-server',
    selfSignedCertificates: 'self-signed-certificates',
    public: 'www',
    lang: 'lang'
};

const files = {
    entryPoint: 'index.html',
    versionReference: 'index.html',
    fallback: '404.html',
    customMiddleware: 'dx-server.middleware.js',
    builtReference: '_built.tmp',
    builtReferenceStdoutExt: '.stdout',
    errorReference: '_error.tmp',
    buildStatus: '_buildStatus.tmp',
    browserOpenReference: '_browserOpen.tmp',
    cert: 'cert.crt',
    certKey: 'cert.key',
    certCA: 'ca.crt',
    certCAKey: 'ca.key'
};

const endpoints = {
    update: '/dx-update',
    startUpdate: '/dx-start-update',
    lang: '/dx-lang',
    clientFileName: 'dx-client.js',
    client: '/dx-client.js'
};
// Same-origin only, never handled by the custom middleware.
endpoints.internal = [endpoints.update, endpoints.startUpdate, endpoints.lang, endpoints.client];

const query = {
    ip: 'dx-ip',
    token: 'dx-token'
};

const host = {
    localhost: 'localhost',
    localhostIP: '127.0.0.1',
    localhostIPv6: '::1',
    // "--dev" only listens on this machine unless "--network" says otherwise; "--prod" listens on every interface.
    defaultDevNetwork: '127.0.0.1',
    defaultNetwork: '::'
};

const limits = {
    minFetchTimeout: 1000,
    defaultFetchTimeout: 30000,

    minWatchCommandTimeout: 100,
    defaultWatchCommandTimeout: 5000,

    minWatchDepth: 1,
    defaultWatchDepth: 5,

    minIngestChunks: 1024,
    defaultIngestChunks: 1048576,
    ingestOverlapLength: 256, // Tail of the previous data analyzed again, to detect keywords split between two chunks.
    buildErrorLength: 300, // Characters of the output line of a build error kept as its detail (and shown in the browser).
    ansiSequenceLength: 2048, // Longest escape sequence (a terminal hyperlink) that can be split between two chunks.
    ingestQuietGapTime: 1500, // Silence (ms) after which the next output is considered a new build cycle.
    ingestStdoutWriteDelay: 300,

    langJSON: 1024 * 1024, // JSON of 1000 keys (1 to 64 bytes) and values (2 to 256 bytes) = 330 Kb. max.
    langFileLockTimeout: 5000, // Waiting for another instance that is saving the same translation file.
    langFileLockStale: 10000, // A lock older than this is from a process that died without releasing it.

    minMaxAgeCache: 1000 * 60,
    defaultMaxAgeCache: 1000 * 60 * 60 * 24,

    connectedIPs: 1000,
    watchCommandOutput: 4096,
    watchCommandLength: 4096
};

const defaultIgnoredOnWatching = ['node_modules', /(^|[\\/])\.[^\\/]+$/];
const builtIngestErrorKeywordsDefaultList = ['\\bERROR\\b', 'bundle generation failed'];
const builtIngestConfirmKeywordsDefaultList = [];

const times = {
    certRenewBeforeExpiration: 1000 * 60 * 60 * 24 * 7,
    certCARenewBeforeExpiration: 1000 * 60 * 60 * 24 * 30,
    polling: 2500,
    checkingSinceDisconnection: 3000,
    recentReference: 5000,
    // Tabs that were open when the server stopped reload themselves when it starts again within this time: no new tab.
    restartReconnect: 60000,
    builtStateLong: 15000,
    entryPointConnectReload: 2000,
    entryPointStateToUpdate: 2000,
    heartbeat: 60000,
    killProcessTree: 3000,
    shutdown: 5000,
    watcherDebounce: 100
};

const states = {
    compilation: 'compilation',
    built: 'built',
    error: 'error',
    update: 'update',
    fileMissing: 'file-missing'
};

const entryPointTimeoutMessage = 'the entry point is still unavailable (no finished build)';

module.exports = {
    DXServer,
    DXClient,
    modes,
    folders,
    files,
    endpoints,
    query,
    host,
    limits,
    times,
    states,
    defaultIgnoredOnWatching,
    builtIngestErrorKeywordsDefaultList,
    builtIngestConfirmKeywordsDefaultList,
    entryPointTimeoutMessage
};
