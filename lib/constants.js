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
    fallback: '404.html',
    // The first one that exists is loaded. ".cjs" and ".mjs" fix the module format whatever "type" the project has.
    customMiddlewares: ['dx-server.middleware.js', 'dx-server.middleware.cjs', 'dx-server.middleware.mjs'],
    builtReference: '_built.tmp',
    builtReferenceStdoutExt: '.stdout',
    errorReference: '_error.tmp',
    buildStatus: '_buildStatus.tmp',
    browserOpenReference: '_browserOpen.tmp',
    serverReference: '_server-', // + "<port>.tmp": the PID of the "--dev" server listening on that port.
    cert: 'cert.crt',
    certKey: 'cert.key',
    certCA: 'ca.crt',
    certCAKey: 'ca.key'
};

const endpoints = {
    update: '/dx-update',
    startUpdate: '/dx-start-update',
    lang: '/dx-lang',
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

// "--dev" does not use the standard ports: they need privileges on some systems, and they are the usual ones of other
// servers of the machine.
const defaultPorts = {
    dev: { http: 8080, https: 8443 },
    prod: { http: 80, https: 443 }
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
// Extensions of the files that pages load or link to: a browser navigation to a missing one is answered with a 404. Any
// other dot belongs to a route ("/users/jane.doe").
const fileExtensions = new Set(('js mjs cjs css map json xml txt csv md wasm webmanifest rss atom ics yaml yml toml log ts tsx jsx vue scss sass less ' +
    'png apng jpg jpeg gif svg webp avif bmp ico tif tiff heic woff woff2 ttf otf eot mp3 mp4 m4a m4v aac flac opus webm ogg oga ogv wav mov avi mkv ' +
    'pdf doc docx xls xlsx ppt pptx odt ods odp rtf epub zip gz tgz tar bz2 xz 7z rar exe msi dmg pkg deb rpm apk iso').split(' ').map(function(extension){ return '.' + extension; }));
// The word "error", not as a part of a file name or a path ("error-page.js", "src/error/index.js"). "Building...ERROR" is one.
const builtIngestErrorKeywordsDefaultList = [{ label: '\\bERROR\\b', pattern: '(?<![/\\\\]|\\w[-.])\\bERROR\\b(?![/\\\\]|[-.]\\w)' }, 'bundle generation failed'];
const builtIngestConfirmKeywordsDefaultList = [];
// A line that announces a build in progress ("Compiling...", "vite building for production..."). The length is limited: a
// search without limit takes minutes in a line of minified code that repeats one of the words.
const builtIngestProgressLine = /\b(?:compiling|building|rebuilding|bundling)\b[^\r\n]{0,200}?(?:\.\.\.|…)[ \t]*(?=[\r\n]|$)/gi;
// A line of a process that only waits ("Watching for file changes.", "10:00:01 PM - Watching...", "[watch] waiting"): it
// does not start a new build. "build finished, watching for changes..." tells something else first.
const builtIngestIdleLine = /^[^a-z[]*(?:\[[^\]]*\][^a-z[]*)?(?:[ap]m\b[^a-z]*)?(?:still |now )?(?:watching|waiting)\b/i;

const times = {
    certRenewBeforeExpiration: 1000 * 60 * 60 * 24 * 7,
    certCARenewBeforeExpiration: 1000 * 60 * 60 * 24 * 30,
    polling: 2500,
    checkingSinceDisconnection: 3000,
    // Tabs that were open when the server stopped reload themselves when it starts again within this time: no new tab.
    restartReconnect: 60000,
    builtStateLong: 15000,
    entryPointConnectReload: 2000,
    entryPointStateToUpdate: 2000,
    buildStatusRefresh: 1000, // "--built": how often the state files are rewritten while the state does not change.
    buildOutputQuiet: 1000, // "--built": silence of the public folder after which a successful build has written its files.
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
    defaultPorts,
    limits,
    times,
    states,
    defaultIgnoredOnWatching,
    fileExtensions,
    builtIngestErrorKeywordsDefaultList,
    builtIngestConfirmKeywordsDefaultList,
    builtIngestProgressLine,
    builtIngestIdleLine,
    entryPointTimeoutMessage
};
