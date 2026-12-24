'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const { makeProject, startServer, stopServer, removeDir, waitFor, openLiveReload } = require('./helpers');

// On Windows a "signal" sent to a child process always terminates it at once (no handlers run).
const posixOnly = process.platform === 'win32' && 'signals cannot be handled on Windows';

describe('shutdown (SIGTERM / SIGINT)', function(){
    let root;
    before(function(){
        root = makeProject();
        fs.writeFileSync(path.join(root, 'dx-server.middleware.js'), 'module.exports = function(req, res, next){ if(req.path === "/slow"){ console.log("SLOW REQUEST"); return setTimeout(function(){ res.end("slow done"); }, 1000); } next(); };');
    });
    after(function(){ removeDir(root); });

    it('lets the requests in progress finish and exits with 0', { skip: posixOnly }, async function(){
        const server = await startServer(root, ['--prod']);
        try {
            const response = new Promise(function(resolve, reject){
                http.get({ host: '127.0.0.1', port: server.port, path: '/slow' }, function(res){
                    let body = '';
                    res.on('data', function(chunk){ body += chunk; });
                    res.on('end', function(){ resolve({ status: res.statusCode, body }); });
                }).on('error', reject);
            });
            assert.ok(await waitFor(function(){ return server.output().includes('SLOW REQUEST'); }), server.output());

            const exited = new Promise(function(resolve){
                server.child.removeAllListeners('exit');
                server.child.once('exit', function(code){ resolve(code); });
            });
            server.child.kill('SIGTERM');

            const res = await response;
            assert.equal(res.status, 200);
            assert.equal(res.body, 'slow done');
            assert.equal(await exited, 0);
        }
        finally {
            await stopServer(server);
        }
    });

    it('repeated signals are ignored while shutting down', { skip: posixOnly }, async function(){
        const server = await startServer(root, ['--dev']);
        try {
            const exited = new Promise(function(resolve){
                server.child.removeAllListeners('exit');
                server.child.once('exit', function(code){ resolve(code); });
            });
            server.child.kill('SIGTERM');
            server.child.kill('SIGINT');
            assert.equal(await exited, 0);
            assert.ok(await waitFor(function(){ return server.output().includes('END'); }));
            assert.equal(server.output().split('Shutting down...').length - 1, 1);
        }
        finally {
            await stopServer(server);
        }
    });

    it('--dev remembers the tabs open when it stops (they reload themselves), so the next start opens no other', { skip: posixOnly }, async function(){
        const reference = path.join(root, 'dx-server', '_browserOpen.tmp');
        const stop = function(server){
            const exited = new Promise(function(resolve){
                server.child.removeAllListeners('exit');
                server.child.once('exit', resolve);
            });
            server.child.kill('SIGTERM');
            return exited;
        };

        let server = await startServer(root, ['--dev']);
        const stream = await openLiveReload(server.port);
        try {
            assert.ok(await waitFor(function(){ return stream.messages.includes('1'); }));
            fs.rmSync(reference, { force: true });
            const before = Date.now();
            assert.equal(await stop(server), 0);
            assert.ok(Number(fs.readFileSync(reference, 'utf8')) >= before, 'the open tab was not recorded');
        }
        finally {
            stream.request.destroy();
            await stopServer(server);
        }

        // Without open tabs, the next stop removes it.
        server = await startServer(root, ['--dev']);
        try {
            assert.ok(fs.existsSync(reference), 'a recent reference is kept when the server starts');
            assert.equal(await stop(server), 0);
            assert.equal(fs.existsSync(reference), false);
        }
        finally {
            await stopServer(server);
        }
    });
});
