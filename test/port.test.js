'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');

const { bin, makeProject, startServer, stopServer, removeDir, waitFor } = require('./helpers');

// The processes listening on a port are found with "netstat" (Windows), "lsof" or "ss".
const toolAvailable = process.platform === 'win32' || ['lsof', 'ss'].some(function(tool){
    return !spawnSync(tool, ['-v'], { stdio: 'ignore' }).error;
});

function isFree(port){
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

function listenIn(port){
    return new Promise(function(resolve, reject){
        const child = spawn(process.execPath, ['-e', 'require("net").createServer().listen(' + port + ', "127.0.0.1", function(){ console.log("ready"); });'], { stdio: ['ignore', 'pipe', 'ignore'] });
        child.stdout.once('data', function(){ resolve(child); });
        child.once('error', reject);
    });
}

describe('freeing the port (without --no-kill)', function(){
    let root;
    before(function(){ root = makeProject(); });
    after(function(){ removeDir(root); });

    it('starts on a free port, without killing anything', async function(){
        const server = await startServer(root, ['--prod'], { kill: true });
        try {
            assert.doesNotMatch(server.output(), /Ending process|Cannot stop/);
        }
        finally {
            await stopServer(server);
        }
    });

    it('stops only the process listening on exactly that port', { skip: !toolAvailable && 'no lsof/ss' }, async function(){
        const [port, prefixed] = await freePortPair();
        const victim = await listenIn(port);
        const decoy = await listenIn(prefixed);
        let server;
        try {
            server = await startServer(root, ['--prod'], { kill: true, port: port });
            assert.match(server.output(), /Ending process on port/);
            assert.ok(await waitFor(function(){ return victim.exitCode !== null || victim.signalCode !== null; }, 5000), 'the process of the port was not stopped');
            assert.equal(decoy.exitCode, null, 'a process of another port (same prefix) was stopped');
            assert.equal(decoy.signalCode, null, 'a process of another port (same prefix) was stopped');
        }
        finally {
            await stopServer(server);
            victim.kill();
            decoy.kill();
        }
    });

    it('validates custom certificates before freeing the port', async function(){
        const [port] = await freePortPair();
        const victim = await listenIn(port);
        try {
            fs.writeFileSync(path.join(root, 'bad.crt'), 'not a certificate');
            fs.writeFileSync(path.join(root, 'bad.key'), 'not a key');
            const result = spawnSync(process.execPath, [bin, '--port', String(port), '--ssl', '--cert', 'bad.crt', '--key', 'bad.key', '--no-open', '--network', '127.0.0.1'], { cwd: root, encoding: 'utf8', timeout: 15000 });
            assert.equal(result.status, 1, result.stdout + result.stderr);
            assert.equal(victim.exitCode, null, 'the process on the port was stopped before TLS validation');
            assert.equal(victim.signalCode, null, 'the process on the port was stopped before TLS validation');
        }
        finally {
            victim.kill();
        }
    });
});
