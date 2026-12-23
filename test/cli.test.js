'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { makeProject, startServer, stopServer, removeDir, request, runSafe } = require('./helpers');

describe('invalid command line values', function(){
    let root;
    before(function(){ root = makeProject(); });
    after(function(){ removeDir(root); });

    for(const network of ['127.0.0.256', 'my-machine', '']){
        it('--network "' + network + '" exits with 1 (it never falls back to all the interfaces)', async function(){
            const result = await runSafe(root, ['--network', network]);
            assert.equal(result.status, 1, result.stdout + result.stderr);
            assert.match(result.stderr, /Invalid network address/);
        });
    }

    it('--network localhost binds this machine only', async function(){
        const server = await startServer(root, ['--prod', '--network', 'localhost']);
        try {
            assert.match(server.output(), /exposed to the network: "127\.0\.0\.1"/);
        }
        finally {
            await stopServer(server);
        }
    });

    it('--dev binds this machine only when --network is not set', async function(){
        const server = await startServer(root, ['--dev'], { network: false });
        try {
            assert.match(server.output(), /exposed to the network: "127\.0\.0\.1"/);
            assert.doesNotMatch(server.output(), /reachable from the network/);
        }
        finally {
            await stopServer(server);
        }
    });

    for(const option of ['--root', '--public']){
        it(option + ' with a folder that does not exist exits with 1', async function(){
            const result = await runSafe(root, [option, path.join(root, 'missing-folder')]);
            assert.equal(result.status, 1, result.stdout + result.stderr);
            assert.match(result.stderr, /missing-folder/);
        });
    }

    it('warns when the default public folder does not exist, and serves it once created', async function(){
        const empty = makeProject();
        fs.rmSync(path.join(empty, 'www'), { recursive: true });
        const server = await startServer(empty, ['--dev']);
        try {
            assert.match(server.output(), /PUBLIC folder doesn't exist/);
            fs.mkdirSync(path.join(empty, 'www'));
            fs.writeFileSync(path.join(empty, 'www', 'index.html'), '<html><body>late</body></html>');
            assert.match((await request(server.port, { path: '/' })).body, /late/);
        }
        finally {
            await stopServer(server);
            removeDir(empty);
        }

        const complete = await startServer(root, ['--dev']);
        try {
            assert.doesNotMatch(complete.output(), /PUBLIC folder/);
        }
        finally {
            await stopServer(complete);
        }
    });

    it('--lang with a folder that does not exist warns and uses it', async function(){
        const server = await startServer(root, ['--dev', '--lang', 'new-lang']);
        try {
            assert.match(server.output(), /LANG folder does not exist/);
            const res = await request(server.port, { method: 'POST', path: '/dx-lang', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dir: 'en', code: 'nav', keys: { a: '1' } }) });
            assert.equal(res.status, 200);
            assert.ok(fs.existsSync(path.join(root, 'new-lang', 'en', 'nav.json')));
        }
        finally {
            await stopServer(server);
        }
    });

    for(const pair of [['--dev', '--prod'], ['--ssl', '--no-ssl'], ['--kill', '--no-kill']]){
        it(pair.join(' ') + ' cannot be used together', async function(){
            const result = await runSafe(root, pair);
            assert.equal(result.status, 1, result.stdout + result.stderr);
            assert.match(result.stderr, /cannot be used together/);
        });
    }

    it('invalid numbers print a warning with the default value in use', async function(){
        const server = await startServer(root, ['--prod', '--cache', 'abc']);
        try {
            assert.match(server.output(), /Invalid "--cache" value "abc": using the default 86400000/);
        }
        finally {
            await stopServer(server);
        }
    });
});

describe('warnings of options without effect', function(){
    let root;
    before(function(){ root = makeProject(); });
    after(function(){ removeDir(root); });

    it('--built-error-keywords without --built', async function(){
        const server = await startServer(root, ['--dev', '--built-error-keywords', 'boom']);
        try {
            assert.match(server.output(), /"--built-error-keywords" requires "--built"/);
        }
        finally {
            await stopServer(server);
        }
    });

    it('rejects invalid JSON rules and invalid section entries before starting', async function(){
        const ruleFile = path.join(root, 'invalid-build-rules.json');
        for(const source of ['{', '{"error":[{"pattern":"(","flags":"i"}]}']){
            fs.writeFileSync(ruleFile, source);
            const result = await runSafe(root, ['--built', '--built-config', ruleFile]);
            assert.equal(result.status, 1, result.stdout + result.stderr);
            assert.match(result.stderr, /Cannot load "--built-config"/);
        }
    });

    it('--frontend and --no-bundler with --prod', async function(){
        const server = await startServer(root, ['--prod', '--frontend', '--no-bundler']);
        try {
            assert.match(server.output(), /"--frontend", "--no-bundler" only work in "--dev"/);
        }
        finally {
            await stopServer(server);
        }
    });
});

describe('--silent', function(){
    let root;
    before(function(){ root = makeProject(); });
    after(function(){ removeDir(root); });

    it('prints nothing while everything works', async function(){
        const server = await startServer(root, ['--dev', '--silent'], { quiet: true });
        try {
            assert.equal((await request(server.port, { path: '/big.txt' })).status, 200);
            assert.equal(server.output(), '');
        }
        finally {
            await stopServer(server);
        }
    });
});
