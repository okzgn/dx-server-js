'use strict';

// Shared helpers of the test files (this file has no tests of its own).

const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

// DX_SERVER_BIN runs the same tests against another build (e.g. a previous version, to check that a test detects a bug).
const bin = process.env.DX_SERVER_BIN ? path.resolve(process.env.DX_SERVER_BIN) : path.join(__dirname, '..', 'bin', 'index.js');
const version = require('../package.json').version;
const baseArgs = ['--no-kill', '--no-open', '--network', '127.0.0.1'];
const browser = { Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' };
// The server colors its output when the terminal supports it. Tests compare messages, not escape sequences.
const ansiPattern = /\x1B\[[0-?]*[ -/]*[@-~]/g;
const stripAnsi = function(text){ return String(text).replace(ansiPattern, ''); };

const sleep = function(ms){ return new Promise(function(resolve){ setTimeout(resolve, ms); }); };

async function waitFor(check, timeout, step){
    const limit = Date.now() + (timeout || 8000);
    while(Date.now() < limit){
        const result = await check();
        if(result){ return result; }
        await sleep(step || 50);
    }
    return false;
}

function freePort(){
    return new Promise(function(resolve, reject){
        const probe = net.createServer();
        probe.once('error', reject);
        probe.listen(0, '127.0.0.1', function(){
            const { port } = probe.address();
            probe.close(function(){ resolve(port); });
        });
    });
}

function canConnect(port, host){
    return new Promise(function(resolve){
        const socket = net.connect({ host: host || '127.0.0.1', port }, function(){ socket.destroy(); resolve(true); });
        socket.on('error', function(){ resolve(false); });
    });
}

// First IPv4 address of this machine that is not a loopback one (null when there is none).
function lanIPv4(){
    for(const addresses of Object.values(os.networkInterfaces())){
        for(const address of addresses || []){
            if(address.family === 'IPv4' && !address.internal){ return address.address; }
        }
    }
    return null;
}

function makeProject(){
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dx-server-test-'));
    fs.mkdirSync(path.join(root, 'www'));
    fs.mkdirSync(path.join(root, 'www-secret'));
    fs.mkdirSync(path.join(root, 'lang', 'en'), { recursive: true });
    fs.writeFileSync(path.join(root, 'www', 'index.html'), '<!DOCTYPE html><html><body>home</body></html>');
    fs.writeFileSync(path.join(root, 'www', '403.html'), '<html><body>forbidden</body></html>');
    fs.writeFileSync(path.join(root, 'www', 'big.txt'), 'lorem ipsum dolor sit amet '.repeat(2000));
    fs.writeFileSync(path.join(root, 'www', 'data'), 'plain extensionless file');
    fs.writeFileSync(path.join(root, 'www-secret', 'a.html'), '<html><body>SECRET</body></html>');
    fs.writeFileSync(path.join(root, 'lang', 'en', 'nav.json'), JSON.stringify({ a: '1' }));
    return root;
}

// options.kill: do not pass "--no-kill" (the port-killing of the given arguments applies). options.network === false: do not pass "--network" (default binding).
// options.quiet: the server prints nothing ("--silent"), wait until it answers a request instead. options.port: use this port.
function startServer(root, args, options){
    options = options || {};
    return new Promise(function(resolve, reject){
        (options.port ? Promise.resolve(options.port) : freePort()).then(function(port){
            let fixedArgs = options.kill ? baseArgs.filter(function(arg){ return arg !== '--no-kill'; }) : baseArgs;
            if(options.network === false){ fixedArgs = fixedArgs.filter(function(arg){ return arg !== '--network' && arg !== '127.0.0.1'; }); }
            const child = spawn(process.execPath, [bin, '--port', String(port)].concat(fixedArgs, args || []), { cwd: root, stdio: ['pipe', 'pipe', 'pipe'] });
            let output = '';
            let started = false;
            const ready = function(){
                if(started){ return; }
                started = true;
                resolve({ child, port, output: function(){ return stripAnsi(output); } });
            };
            const onData = function(data){
                output += data;
                if(!options.quiet && output.includes('LISTENING')){ ready(); }
            };
            child.stdout.on('data', onData);
            child.stderr.on('data', onData);
            child.once('exit', function(code){ reject(new Error('Server exited (' + code + '):\n' + output)); });
            setTimeout(function(){ reject(new Error('Server start timeout:\n' + output)); }, 15000);
            if(options.quiet){
                // A request, not only a connection: before listening, the server probes the port and takes connections.
                const answers = function(){ return request(port, { path: '/' }).then(function(){ return true; }, function(){ return false; }); };
                waitFor(answers, 14000).then(function(answered){ if(answered){ ready(); } });
            }
        }, reject);
    });
}

function stopServer(server){
    return new Promise(function(resolve){
        if(!server || !server.child || server.child.exitCode !== null){ return resolve(); }
        server.child.removeAllListeners('exit');
        server.child.once('exit', function(){ resolve(); });
        server.child.kill();
        setTimeout(resolve, 3000);
    });
}

function removeDir(dir){
    // On Windows a folder cannot be removed while a just stopped process still holds it as its working directory.
    try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }
    catch(e){ /* temporary files: the OS cleans them up */ }
}

// options: method, path, headers, body, host, secure (HTTPS without certificate validation).
function request(port, options){
    return new Promise(function(resolve, reject){
        const client = options.secure ? https : http;
        const req = client.request({ host: options.host || '127.0.0.1', port, method: options.method || 'GET', path: options.path, headers: options.headers || {}, rejectUnauthorized: false }, function(res){
            const chunks = [];
            res.on('data', function(chunk){ chunks.push(chunk); });
            res.on('end', function(){ resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }); });
        });
        req.on('error', reject);
        if(options.body){ req.write(options.body); }
        req.end();
    });
}

// Opens the live-reload event stream like the injected client does, and collects the received messages.
async function openLiveReload(port, ip){
    await request(port, { path: '/', headers: browser }); // A navigation registers the client IP.
    const script = (await request(port, { path: '/dx-client.js' })).body;
    const token = /dxToken = '([^']+)'/.exec(script)[1];
    const dxIP = ip ? Buffer.from(ip).toString('base64') : /dxIP = '([^']*)'/.exec(script)[1];
    const stream = { messages: [], status: 0 };
    return new Promise(function(resolve){
        stream.request = http.get({ host: '127.0.0.1', port, path: '/dx-update?dx-token=' + encodeURIComponent(token) + '&dx-ip=' + encodeURIComponent(dxIP) }, function(res){
            stream.status = res.statusCode;
            res.setEncoding('utf8');
            let pending = '';
            res.on('data', function(chunk){
                pending += chunk;
                const events = pending.split('\n\n');
                pending = events.pop();
                for(const event of events){ stream.messages.push(event.replace(/^data: /, '')); }
            });
            res.on('error', function(){});
            resolve(stream);
        });
        stream.request.on('error', function(){});
    });
}

function run(root, args){
    return spawnSync(process.execPath, [bin].concat(args), { cwd: root, encoding: 'utf8', timeout: 15000 });
}

// Runs the binary with the safe base arguments and a free port first (so a server that does not exit never kills nor
// binds port 80). The given arguments go last: they override the base ones ("--network"...).
async function runSafe(root, args){
    const port = await freePort();
    return run(root, baseArgs.concat(['--port', String(port)], args));
}

module.exports = {
    bin,
    version,
    browser,
    sleep,
    waitFor,
    canConnect,
    lanIPv4,
    makeProject,
    startServer,
    stopServer,
    removeDir,
    request,
    openLiveReload,
    run,
    runSafe
};
