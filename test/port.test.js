'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');

const { isPortInUse } = require('../lib/port');
const { longWait, makeProject, startServer, stopServer, removeDir, run, waitFor } = require('./helpers');

// The processes listening on a port are found with "netstat" (Windows), "lsof" or "ss".
const toolAvailable = process.platform === 'win32' || ['lsof', 'ss'].some(function(tool){
    return !spawnSync(tool, ['-v'], { stdio: 'ignore' }).error;
});

// Nobody listens on the port on any of the addresses of this machine: these tests stop the programs that use it.
async function isFree(port){
    if(await isPortInUse(port, '127.0.0.1')){ return false; }
    return new Promise(function(resolve){
        const probe = net.createServer();
        probe.once('error', function(){ resolve(false); });
        probe.listen(port, '127.0.0.1', function(){ probe.close(function(){ resolve(true); }); });
    });
}

// A port P (and its "prefix" port P*10+1, e.g. 2345 and 23451) that are both free.
async function freePortPair(){
    for(let attempt = 0; attempt < 50; attempt++){
        const port = 2000 + Math.floor(Math.random() * 4500);
        const prefixed = Number(String(port) + '1');
        if(await isFree(port) && await isFree(prefixed)){ return [port, prefixed]; }
    }
    throw new Error('No free ports found.');
}

// A process listening on the port (on "127.0.0.1" by default), or null when it cannot listen on that address.
function listenIn(port, host){
    return new Promise(function(resolve, reject){
        const child = spawn(process.execPath, ['-e', 'require("net").createServer().listen(' + port + ', "' + (host || '127.0.0.1') + '", function(){ console.log("ready"); });'], { stdio: ['ignore', 'pipe', 'ignore'] });
        child.stdout.once('data', function(){ resolve(child); });
        child.once('error', reject);
        child.once('exit', function(){ resolve(null); });
    });
}

const alive = function(pid){
    try { process.kill(pid, 0); return true; }
    catch(e){ return false; }
};

describe('freeing the port', function(){
    let root;
    before(function(){ root = makeProject(); });
    after(function(){ removeDir(root); });

    it('starts on a free port, without killing anything', async function(){
        const server = await startServer(root, ['--prod', '--kill'], { kill: true });
        try {
            assert.doesNotMatch(server.output(), /Ending process|Cannot stop/);
        }
        finally {
            await stopServer(server);
        }
    });

    it('--prod never stops the process that uses the port unless --kill', async function(){
        const [port] = await freePortPair();
        const service = await listenIn(port);
        try {
            await assert.rejects(startServer(root, ['--prod'], { kill: true, port: port }), /exited \(1\)[\s\S]*PORT IN USE[\s\S]*"--kill"/);
            assert.equal(service.exitCode, null, 'the process of the port was stopped');
            assert.equal(service.signalCode, null, 'the process of the port was stopped');
        }
        finally {
            service.kill();
        }
    });

    it('stops only the process listening on exactly that port', { skip: !toolAvailable && 'no lsof/ss' }, async function(){
        const [port, prefixed] = await freePortPair();
        const victim = await listenIn(port);
        const decoy = await listenIn(prefixed);
        let server;
        try {
            server = await startServer(root, ['--prod', '--kill'], { kill: true, port: port });
            assert.match(server.output(), /Ending process on port/);
            assert.ok(await waitFor(function(){ return victim.exitCode !== null || victim.signalCode !== null; }), 'the process of the port was not stopped');
            assert.equal(decoy.exitCode, null, 'a process of another port (same prefix) was stopped');
            assert.equal(decoy.signalCode, null, 'a process of another port (same prefix) was stopped');
        }
        finally {
            await stopServer(server);
            victim.kill();
            decoy.kill();
        }
    });

    it('--dev does not stop a process that is not a server of this project', { skip: !toolAvailable && 'no lsof/ss' }, async function(){
        const [port] = await freePortPair();
        const service = await listenIn(port);
        // The record of a server that stopped without removing it: another PID uses the port now.
        fs.mkdirSync(path.join(root, 'dx-server'), { recursive: true });
        fs.writeFileSync(path.join(root, 'dx-server', '_server-' + port + '.tmp'), String(process.pid));
        try {
            await assert.rejects(startServer(root, ['--dev'], { kill: true, port: port }), /exited \(1\)[\s\S]*PORT IN USE[\s\S]*only stops a previous instance[\s\S]*"--kill"/);
            assert.equal(alive(service.pid), true, 'the process of the port was stopped');
        }
        finally {
            service.kill();
        }
    });

    for(const extra of [[], ['--kill']]){
        it(['--dev'].concat(extra).join(' ') + ' stops the previous server of this project that uses the port, and its watch command', { skip: !toolAvailable && 'no lsof/ss' }, async function(){
            const [port] = await freePortPair();
            const record = path.join(root, 'dx-server', '_server-' + port + '.tmp');
            const read = function(file){ return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''; };
            const pidFile = path.join(root, 'watch.pid');
            fs.rmSync(pidFile, { force: true });
            fs.mkdirSync(path.join(root, 'src'), { recursive: true });
            fs.writeFileSync(path.join(root, 'wait.js'), 'require("fs").writeFileSync("watch.pid", String(process.pid)); ' + longWait);

            // With "--shell" the command is a grandchild of the server: it survives if only the server is stopped on Windows.
            const first = await startServer(root, ['--dev', '--watch', path.join(root, 'src'), '--watch-command', 'node wait.js', '--shell', '--watch-command-timeout', '100'], { kill: true, port: port });
            let second;
            let command = 0;
            try {
                assert.ok(await waitFor(function(){
                    command = Number(read(pidFile));
                    return command && read(record) === String(first.child.pid);
                }), 'no record of the server, or no watch command');
                second = await startServer(root, ['--dev'].concat(extra), { kill: true, port: port });
                assert.match(second.output(), /Ending process on port/);
                assert.ok(await waitFor(function(){ return first.child.exitCode !== null || first.child.signalCode !== null; }), 'the previous server is still running');
                assert.ok(await waitFor(function(){ return !alive(command); }), 'the watch command of the previous server is still running');
                command = 0; // From now on another program can have that number.
                assert.ok(await waitFor(function(){ return read(record) === String(second.child.pid); }), 'the record is not the one of the new server');
            }
            finally {
                await stopServer(second);
                await stopServer(first);
                if(command && alive(command)){ process.kill(command); }
            }
        });
    }

    it('--kill stops only the process that listens, not its child processes', { skip: !toolAvailable && 'no lsof/ss' }, async function(){
        const [port] = await freePortPair();
        const pidFile = path.join(root, 'child.pid');
        const script = path.join(root, 'owner.js');
        fs.writeFileSync(script, [
            'const { spawn } = require("child_process");',
            'const child = spawn(process.execPath, ["-e", ' + JSON.stringify(longWait) + '], { stdio: "ignore", detached: true });',
            'require("fs").writeFileSync(' + JSON.stringify(pidFile) + ', String(child.pid));',
            'require("net").createServer().listen(' + port + ', "127.0.0.1", function(){ console.log("ready"); });'
        ].join('\n'));
        const owner = spawn(process.execPath, [script], { stdio: ['ignore', 'pipe', 'ignore'] });
        await new Promise(function(resolve){ owner.stdout.once('data', resolve); });
        const child = Number(fs.readFileSync(pidFile, 'utf8'));
        let server;
        try {
            server = await startServer(root, ['--dev', '--kill'], { kill: true, port: port });
            assert.ok(await waitFor(function(){ return !alive(owner.pid); }), 'the process of the port was not stopped');
            assert.equal(alive(child), true, 'a child of the process of the port was stopped');
        }
        finally {
            await stopServer(server);
            if(alive(child)){ process.kill(child); }
            owner.kill();
        }
    });

    for(const wildcard of ['0.0.0.0', '::']){
        it('a server on this machine never shares the port with a listener on "' + wildcard + '" ("localhost" reaches it)', { skip: !toolAvailable && 'no lsof/ss' }, async function(t){
            const [port] = await freePortPair();
            const other = await listenIn(port, wildcard);
            if(!other){ return t.skip('cannot listen on ' + wildcard); }
            let server;
            try {
                // Without port-killing the start stops (Windows and macOS would let both servers listen).
                await assert.rejects(startServer(root, ['--dev'], { port: port }), /exited \(1\)[\s\S]*PORT IN USE/);
                assert.equal(other.exitCode, null, 'the process of the port was stopped with --no-kill');

                // With "--kill", that process is stopped.
                server = await startServer(root, ['--dev', '--kill'], { kill: true, port: port });
                assert.ok(await waitFor(function(){ return other.exitCode !== null || other.signalCode !== null; }), 'the process of the port was not stopped');
            }
            finally {
                await stopServer(server);
                other.kill();
            }
        });
    }

    it('validates custom certificates before freeing the port', async function(){
        const [port] = await freePortPair();
        const victim = await listenIn(port);
        try {
            fs.writeFileSync(path.join(root, 'bad.crt'), 'not a certificate');
            fs.writeFileSync(path.join(root, 'bad.key'), 'not a key');
            const result = run(root, ['--port', String(port), '--ssl', '--cert', 'bad.crt', '--key', 'bad.key', '--no-open', '--network', '127.0.0.1']);
            assert.equal(result.status, 1, result.stdout + result.stderr);
            assert.equal(victim.exitCode, null, 'the process on the port was stopped before TLS validation');
            assert.equal(victim.signalCode, null, 'the process on the port was stopped before TLS validation');
        }
        finally {
            victim.kill();
        }
    });
});
