'use strict';

const path = require('path');
const net = require('net');
const { parseArgs } = require('util');

const { DXServer, modes, host, files: fileNames, defaultPorts, limits, defaultIgnoredOnWatching } = require('./constants');
const { setRootFolder, setPublicFolder } = require('./context');
const { isInside } = require('./paths');
const { isLoopbackAddress, peerAllowlist } = require('./request-trust');
const { compileCliRules, loadBuildRules } = require('./build-rules');

const version = require('../package.json').version;

const booleanOptions = ['built', 'ingest', 'prod', 'dev', 'ssl', 'no-ssl', 'kill', 'no-kill', 'silent', 'shell', 'frontend', 'no-bundler', 'no-open', 'no-csp', 'no-lang', 'lang-reject-proxy', 'version', 'help'];
const stringOptions = ['built-confirm-keywords', 'built-error-keywords', 'ingest-limit', 'cert', 'key', 'port', 'cors', 'frontend-fetch-timeout', 'root', 'public', 'lang', 'watch', 'watch-command', 'watch-command-timeout', 'watch-depth', 'watch-ignore', 'network', 'cache', 'fallback'];
const repeatableOptions = ['built-config', 'lang-allow-from', 'allow-host'];

function optionsDefinition(){
    const options = {};
    for(const name of booleanOptions){ options[name] = { type: 'boolean' }; }
    for(const name of stringOptions){ options[name] = { type: 'string' }; }
    for(const name of repeatableOptions){ options[name] = { type: 'string', multiple: true }; }
    return options;
}

function availableModesDescription(){
    const description = {};
    description[modes.dev] = 'Turn ON hot-reload and lang endpoints (default).';
    description[modes.prod] = 'Turn OFF hot-reload and lang endpoints.';
    description[modes.noSSL] = 'DISABLE automatic self signed SSL certificates (default).';
    description[modes.SSL] = 'ENABLE automatic self signed SSL certificates.';
    description[modes.built] = 'ENABLE ingestion for another process stdout, to know building states and use it for hot-reload.';
    description[modes.noKill] = 'DISABLE stopping the previous "--dev" server of this project too. If the port is busy, the server exits with an error.';
    description[modes.kill] = 'ENABLE stopping any process listening on exactly that port and interface (only that process). Without it "--dev" only stops a previous instance of this project, and "--prod" stops nothing.';
    description[modes.silent] = 'ENABLE suppresses non-critical terminal logs and warnings.';
    description[modes.ingest] = 'ENABLE ONLY ingestion for another process stdout, without server listen (requires "--built"). Useful for "--watch-command".';
    description[modes.shell] = 'ENABLE "--watch-command" execution as shell mode.';
    description[modes.noBundler] = 'ENABLE vanilla mode: reload the browser on any file change (HTML, CSS, JS) without a bundler.';
    description[modes.noOpen] = 'DISABLE opening the browser automatically.';
    description[modes.noCSP] = 'DISABLE the Content-Security-Policy header (useful in "--prod" for apps with inline scripts or external CDNs).';
    description['--port <number>'] = 'Set the server port. Defaults to ' + defaultPorts.dev.http + ' (' + defaultPorts.dev.https + ' with "--ssl") in "--dev", and to ' + defaultPorts.prod.http + ' (' + defaultPorts.prod.https + ') in "--prod".';
    description['--version'] = 'Print the DX Server version and exit.';
    description['--help'] = 'Print this list and exit.';
    description[modes.frontend] = 'ENABLE some backwards compatibility and patches native frontend functions to implement global "fetch" timeouts and aborts (to avoid browser freeze with a lot of fetches) and ensure "console.error" outputs strings (for platforms with limited object inspection capabilities).';
    description['--frontend-fetch-timeout <number>'] = 'Set the timeout in milliseconds for the client fetch interceptor. Defaults to ' + limits.defaultFetchTimeout + '.';
    description['--ingest-limit <number>'] = 'Set the total bytes limit of the output retained for analysis. Defaults to ' + limits.defaultIngestChunks + '.';
    description['--built-config <file>'] = 'Load build rules from a JSON file (repeatable, requires "--built").';
    description['--built-confirm-keywords <string>'] = 'Set a comma-separated list of patterns (also /pattern/flags) identifying a successful build.';
    description['--built-error-keywords <string>'] = 'Set a comma-separated list of patterns (also /pattern/flags) identifying build errors.';
    description['--cert <file_path>'] = 'Set custom SSL cert file (requires "--key"; the server does not start if it cannot be read).';
    description['--key <file_path>'] = 'Set custom SSL key file (requires "--cert").';
    description['--root <folder_path>'] = 'Set the project root directory (it must exist). Defaults to the current directory.';
    description['--public <folder_path>'] = 'Set custom public folder to serve (it must exist).';
    description['--lang <folder_path>'] = 'Set custom lang folder for saving.';
    description['--no-lang'] = 'Disable the "/dx-lang" write endpoint, including in "--dev".';
    description['--lang-reject-proxy'] = 'Reject "/dx-lang" requests with forwarding headers even when "--network" allows LAN access.';
    description['--lang-allow-from <ip_or_cidr>'] = 'Restrict "/dx-lang" to this direct peer IP or CIDR (repeatable; does not grant LAN access).';
    description['--watch <folder_path>'] = 'Add an extra directory for the hot-reload watcher to observe (required by the other "--watch-*" and "--shell" options).';
    description['--watch-ignore <string>'] = 'Set a comma-separated list of regular expressions (matched against the full path) to be ignored on watching. Defaults to [' + defaultIgnoredOnWatching.map(function(element){ return (typeof element === 'string' ? '"' + element + '"' : String(element)); }).join(', ') + ']';
    description['--watch-depth <number>'] = 'Set limits how many levels of subdirectories will be traversed for watching. Defaults to ' + limits.defaultWatchDepth + '.';
    description['--watch-command <cli_command>'] = 'Set a CLI command to execute (in the root folder) when the "--watch" folder has changed.';
    description['--watch-command-timeout <number>'] = 'Set the debounce timeout in milliseconds for the "--watch-command" execution. Defaults ' + limits.defaultWatchCommandTimeout + '.';
    description['--network <ip>'] = 'Set the network interface address (IPv4 or IPv6, or "localhost") that the server will bind to. Defaults to "' + host.defaultDevNetwork + '" in "--dev" (this machine only; e.g. "0.0.0.0" to test from other devices) and "' + host.defaultNetwork + '" in "--prod".';
    description['--cors <origins>'] = 'Set a comma-separated list of origins allowed by CORS, with credentials (e.g. "http://localhost:3000, https://app.test"). Defaults to any origin in "--prod" and to local origins in "--dev" (reflected, without credentials; "*" is any origin). Internal "/dx-*" endpoints are always same-origin only.';
    description['--allow-host <name>'] = 'Accept this name in the "Host" header in "--dev" (repeatable; ".example.com" also accepts its subdomains). "localhost", IP addresses and the machine name are always accepted.';
    description['--cache <number>'] = 'Set the "maxAge" in milliseconds for static files caching (not for "index.html"). Defaults to "' + limits.defaultMaxAgeCache + '" in "--prod" and 0 in "--dev" unless set explicitly.';
    description['--fallback <file_path>'] = 'Define the fallback file to be served when no route or static file matches the request.';
    return description;
}

function printVersion(){
    console.log(version);
    process.exit(0);
}

// The text in lines of at most "width" characters. A word that is longer than a line is not split.
function wrapText(text, width){
    const lines = [''];
    for(const word of text.split(' ')){
        const line = lines[lines.length - 1];
        if(line && line.length + 1 + word.length > width){ lines.push(word); }
        else { lines[lines.length - 1] = line ? line + ' ' + word : word; }
    }
    return lines;
}

// The list of options: { "--port <number>": "Set the server port..." }. In a terminal ("columns" is its width) a long
// description continues under its own column, or under the option when the terminal is narrow. Without a terminal
// ("columns" is 0: a pipe, a file) each option is one line, which is what a script expects.
function optionLines(description, columns){
    const flags = Object.keys(description);
    const width = Math.max(...flags.map(function(flag){ return flag.length; })) + 4;
    // A line that fills the terminal makes some of them add an empty line, and a very long one is hard to read.
    const room = Math.min(columns, 100) - 1;
    const isNarrow = room - width < 40;
    const indent = ' '.repeat(isNarrow ? 6 : width);

    return flags.map(function(flag){
        const start = ('  ' + flag).padEnd(width);
        if(!columns){ return start + description[flag]; }
        const text = wrapText(description[flag], Math.max(20, room - indent.length)).join('\n' + indent);
        return isNarrow ? '  ' + flag + '\n' + indent + text : start + text;
    });
}

function printAvailableModes(isHelp){
    // Usage output is never silenced and goes to stderr when it is the result of an error.
    const stream = isHelp ? process.stdout : process.stderr;
    const lines = optionLines(availableModesDescription(), stream.isTTY ? stream.columns : 0);

    console[isHelp ? 'log' : 'error'](['Available server modes:'].concat(lines).join('\n'));
    process.exit(isHelp ? 0 : 1);
}

// Numeric option inside [min, max]: an invalid value is never silently replaced, a warning tells the default in use.
function numberOption(ctx, Console, name, min, max, defaultNumber, allowZero){
    const value = Number(ctx.args[name]);
    if((allowZero && value === 0 && String(ctx.args[name]).trim() !== '') || (Number.isInteger(value) && value >= min && value <= max)){
        return value;
    }
    Console.warn('Invalid "--' + name + '" value "' + ctx.args[name] + '": using the default ' + defaultNumber + ' (valid range: ' + (allowZero ? '0 or ' : '') + min + ' to ' + max + ').');
    return defaultNumber;
}

function warnIgnoredArguments(args, Console){
    const dependencies = [
        ['ingest', 'built'],
        ['ingest-limit', 'built'],
        ['built-config', 'built'],
        ['built-confirm-keywords', 'built'],
        ['built-error-keywords', 'built'],
        ['watch-command', 'watch'],
        ['watch-command-timeout', 'watch'],
        ['watch-depth', 'watch'],
        ['watch-ignore', 'watch'],
        ['shell', 'watch-command'],
        ['frontend-fetch-timeout', 'frontend']
    ];

    for(const [flag, requires] of dependencies){
        if(typeof args[flag] !== 'undefined' && !args[requires]){
            Console.warn('"--' + flag + '" requires "--' + requires + '" and it will be ignored.');
        }
    }

    const used = function(flags){
        return flags.filter(function(flag){ return typeof args[flag] !== 'undefined'; }).map(function(flag){ return '"--' + flag + '"'; });
    };

    // Without HTTP server ("--built --ingest") the server options have no effect.
    if(args.built && args.ingest){
        const serverOptions = used(['port', 'ssl', 'no-ssl', 'cert', 'key', 'cors', 'allow-host', 'cache', 'public', 'fallback', 'network', 'no-csp', 'kill', 'no-kill', 'no-open', 'no-bundler', 'frontend', 'lang', 'no-lang', 'lang-reject-proxy', 'lang-allow-from', 'prod']);
        if(serverOptions.length){
            Console.warn(serverOptions.join(', ') + ' have no effect with "--built --ingest" (no HTTP server) and they will be ignored.');
        }
        return;
    }

    if(args.prod){
        const devOptions = used(['frontend', 'no-bundler', 'lang', 'no-lang', 'lang-reject-proxy', 'lang-allow-from', 'allow-host']);
        if(devOptions.length){
            Console.warn(devOptions.join(', ') + ' only work in "--dev" and they will be ignored with "--prod".');
        }

        // The watcher (live-reload and watch command) is only started in "--dev" and in "--built --ingest".
        if(args.watch || args['watch-command']){
            Console.warn('"--watch" and "--watch-command" do not run with "--prod" (the watcher only runs in "--dev" or with "--built --ingest") and they will be ignored.');
        }

        if(args.built){
            Console.warn('"--built" with "--prod" records the piped output and build state, without live-reload or a build error page.');
        }
    }
    else if(args['no-lang']){
        const langOptions = used(['lang', 'lang-reject-proxy', 'lang-allow-from']);
        if(langOptions.length){ Console.warn(langOptions.join(', ') + ' have no effect with "--no-lang".'); }
    }
}

function exitWithError(Console, ...message){
    Console.error(...message);
    process.exit(1);
}

// Reads the command line ("argv", without the node and script paths) into the context. Invalid values that could serve
// or write another place than the requested one exit with code 1; other invalid values print a warning.
async function parseConfig(ctx, Console, files, argv){
    const args = ctx.args;
    try {
        const { values } = parseArgs({ args: argv, options: optionsDefinition() });
        Object.assign(args, values);
    }
    catch(e){
        Console.error('Args error:', e.message);
        printAvailableModes(false);
    }

    // Set before anything is printed: "--silent" must silence every non-critical message.
    ctx.silentModeON = !!args.silent;

    if(args.version){
        printVersion();
    }

    Console.blue(DXServer);

    if(args.help){
        printAvailableModes(true);
    }

    for(const [first, second] of [['dev', 'prod'], ['ssl', 'no-ssl'], ['kill', 'no-kill']]){
        if(args[first] && args[second]){
            exitWithError(Console, '"--' + first + '" and "--' + second + '" cannot be used together.');
        }
    }

    warnIgnoredArguments(args, Console);
    const ingestionOnly = !!(args.built && args.ingest);

    // "--dev" and "--no-ssl" are the defaults.
    ctx.prodModeON = !!args.prod;
    ctx.devModeON = !ctx.prodModeON;

    if(args.built){
        ctx.builtModeON = true;
        try {
            const rules = await loadBuildRules(args, Console);
            ctx.builtIngestErrorKeywordsList = rules.error;
            ctx.builtIngestConfirmKeywordsList = rules.confirm;
        }
        catch(e){
            exitWithError(Console, e.message);
        }
    }

    if(args.ingest && ctx.builtModeON){
        ctx.ingestModeON = true;
    }

    if(args['ingest-limit'] && ctx.builtModeON){
        ctx.ingestChunksLimit = numberOption(ctx, Console, 'ingest-limit', limits.minIngestChunks, (limits.defaultIngestChunks * 10), limits.defaultIngestChunks);
    }

    ctx.SSLModeON = !!args.ssl;

    if(typeof args.port !== 'undefined' && !ingestionOnly){
        // An explicit port is always respected (also 80 with "--ssl" or 443 without it).
        ctx.port = Number(args.port);
        if(!Number.isInteger(ctx.port) || ctx.port < 1 || ctx.port > 65535){
            exitWithError(Console, 'Invalid port:', args.port);
        }
    }
    else {
        const standardPorts = ctx.prodModeON ? defaultPorts.prod : defaultPorts.dev;
        ctx.port = ctx.SSLModeON ? standardPorts.https : standardPorts.http;
    }

    if(Object.hasOwn(args, 'cert') || Object.hasOwn(args, 'key')){
        if(ctx.SSLModeON && !ctx.ingestModeON){
            // A deployment with custom certificates must never fall back to self signed "localhost" certificates.
            if(!args.cert || !args.key){
                exitWithError(Console, 'Error trying to load your SSL certificates: "--cert" and "--key" must be used together.');
            }

            const certPath = path.resolve(args.cert);
            const keyPath = path.resolve(args.key);
            const missingFiles = [];
            if(!await files.fileExists(certPath)){ missingFiles.push(certPath); }
            if(!await files.fileExists(keyPath)){ missingFiles.push(keyPath); }
            if(missingFiles.length){
                exitWithError(Console, 'Error trying to load your SSL certificates, file not found:', missingFiles.join(', '));
            }

            ctx.serverSSLCert = certPath;
            ctx.serverSSLKey = keyPath;
        }
        else if(!ctx.SSLModeON){
            Console.warn('TURN ON SSL to use custom SSL cert and key.');
        }
    }

    // Another service of the machine is only stopped when "--kill" asks for it. By default "--dev" only stops a previous
    // instance of the same project (unless "--no-kill"), and "--prod" stops nothing.
    ctx.killModeOFF = !!args['no-kill'] || (ctx.prodModeON && !args.kill);
    ctx.killAnyProcess = !!args.kill;

    // Relative paths of "--root", "--public", "--lang", "--watch", "--cert" and "--key" are resolved from the current
    // directory (like any command line tool); only "--fallback" is resolved from the public folder.
    if(typeof args.root !== 'undefined'){
        // Serving or writing another folder than the requested one is never a safe default.
        if(!await files.folderExists(args.root)){
            exitWithError(Console, 'Cannot set ROOT folder, it does not exist:', path.resolve(args.root));
        }
        setRootFolder(ctx, args.root);
    }

    if(typeof args.public !== 'undefined' && !ingestionOnly){
        if(!await files.folderExists(args.public)){
            exitWithError(Console, 'Cannot set PUBLIC folder, it does not exist:', path.resolve(args.public));
        }
        setPublicFolder(ctx, args.public);
    }
    // The default folder may not exist yet (the first build creates it): a warning, also useful from the wrong folder.
    else if(!ingestionOnly && !await files.folderExists(ctx.publicFolder)){
        Console.warn('PUBLIC folder doesn\'t exist, there is nothing to serve until it is created:', ctx.publicFolder);
    }

    ctx.langEnabled = ctx.devModeON && !ctx.ingestModeON && !args['no-lang'];
    ctx.langRejectProxy = !!args['lang-reject-proxy'];
    if(ctx.langEnabled && args['lang-allow-from']){
        try {
            ctx.langAllowedPeers = peerAllowlist(args['lang-allow-from']);
        }
        catch(e){
            exitWithError(Console, e.message);
        }
    }

    if(ctx.langEnabled && typeof args.lang !== 'undefined'){
        ctx.langFolder = path.resolve(args.lang);
        // The lang folder (and its sub-folders) is created with the first saved file.
        if(!await files.folderExists(ctx.langFolder)){
            Console.warn('LANG folder does not exist, it will be created when the first file is saved:', ctx.langFolder);
        }
    }

    if(args.watch){
        ctx.watchFolder = path.resolve(args.watch);
        ctx.watchModeON = true;

        if(!await files.folderExists(ctx.watchFolder)){
            Console.warn('WATCH folder doesn\'t exist, the watcher will start working when it is created.');
        }
    }

    if(args['watch-command'] && ctx.watchModeON){
        ctx.watchCommandModeON = true;
        ctx.watchCommand = args['watch-command'];
    }

    if(args['watch-command-timeout'] && ctx.watchModeON){
        ctx.watchCommandTimeoutTime = numberOption(ctx, Console, 'watch-command-timeout', limits.minWatchCommandTimeout, (limits.defaultWatchCommandTimeout * 120), limits.defaultWatchCommandTimeout);
    }

    if(args['watch-depth'] && ctx.watchModeON){
        ctx.fileWatchingSubFoldersDepth = numberOption(ctx, Console, 'watch-depth', limits.minWatchDepth, (limits.defaultWatchDepth * 5), limits.defaultWatchDepth);
    }

    if(args['watch-ignore'] && ctx.watchModeON){
        ctx.customIgnoredOnWatching = compileCliRules(args['watch-ignore'], 'watch', function(keyword, message){
            Console.warn('"--watch-ignore": "' + keyword + '": ' + message);
        });
    }
    if(!ctx.customIgnoredOnWatching.length){ ctx.customIgnoredOnWatching = defaultIgnoredOnWatching; }

    // "--dev" serves the sources and has endpoints that write to disk: it is only reachable from other machines when
    // "--network" says so. "--prod" listens on every interface.
    ctx.networkExposedTo = ctx.devModeON ? host.defaultDevNetwork : host.defaultNetwork;
    if(typeof args.network !== 'undefined' && !ingestionOnly){
        // "localhost" is the usual intention of "this machine only": it is not an IP address, but it is never exposed.
        const network = (String(args.network).toLowerCase() === host.localhost) ? host.localhostIP : args.network;
        if(net.isIP(network) === 0){
            exitWithError(Console, 'Invalid network address (an IPv4 or IPv6 address is required, e.g. "127.0.0.1" or "0.0.0.0"):', args.network);
        }
        ctx.networkExposedTo = network;
        ctx.langFromNetworkAllowed = !isLoopbackAddress(network);
    }

    if(args.cors){
        ctx.corsOrigins = args.cors.split(',').map(function(origin){ return origin.trim(); }).filter(Boolean);
    }

    if(ctx.devModeON && !ingestionOnly && args['allow-host']){
        ctx.allowedHosts = args['allow-host'].map(function(entry){
            const name = entry.trim().toLowerCase();
            if(!/^\.?[a-z0-9_-]+(\.[a-z0-9_-]+)*$/.test(name)){
                exitWithError(Console, 'Invalid "--allow-host" value "' + entry + '": expected a host name without protocol nor port (e.g. "app.test" or ".example.com").');
            }
            return name;
        });
    }

    ctx.shellModeON = !!args.shell && ctx.watchCommandModeON;
    ctx.frontendModeON = !!args.frontend;

    if(args['frontend-fetch-timeout'] && ctx.frontendModeON){
        ctx.DXServerClientFetchTimeout = numberOption(ctx, Console, 'frontend-fetch-timeout', limits.minFetchTimeout, (limits.defaultFetchTimeout * 100), limits.defaultFetchTimeout);
    }

    ctx.maxAgeCache = ctx.devModeON ? 0 : limits.defaultMaxAgeCache;
    if(args.cache){
        ctx.maxAgeCache = numberOption(ctx, Console, 'cache', limits.minMaxAgeCache, (limits.defaultMaxAgeCache * 365 * 5), ctx.maxAgeCache, true);
    }

    if(!ingestionOnly && args.fallback){
        const resolvedFallback = path.isAbsolute(args.fallback) ? path.resolve(path.normalize(args.fallback)) : path.resolve(ctx.publicFolder, path.normalize(args.fallback));

        if(await files.fileExists(resolvedFallback) && isInside(ctx.publicFolder, resolvedFallback)){
            const statusByBasename = Number(path.basename(resolvedFallback).split('.')[0]);
            if([204, 205, 304].includes(statusByBasename)){
                Console.warn('The fallback is a file, but HTTP ' + statusByBasename + ' cannot include a body: using 404.');
            }
            else if(Number.isInteger(statusByBasename) && statusByBasename > 199 && statusByBasename < 600){
                ctx.fallbackStatus = statusByBasename;
            }
            ctx.fallbackFilePath = resolvedFallback;
        }
        else {
            Console.warn('Fallback file not found or outside of the public folder:', args.fallback);
            ctx.fallbackFilePath = '';
        }
    }
    else if(!ingestionOnly && !await files.fileExists(ctx.fallbackFilePath)){
        ctx.fallbackFilePath = '';
    }

    // Both the port and the root folder are known now.
    ctx.serverReferenceFilePath = path.join(ctx.coreFolder, fileNames.serverReference + ctx.port + '.tmp');

    ctx.noBundlerModeON = !!args['no-bundler'];
    ctx.noOpenModeON = !!args['no-open'];
    ctx.noCSPModeON = !!args['no-csp'];
}

module.exports = {
    parseConfig,
    optionLines
};
