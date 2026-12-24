'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');

const { bin, version, browser, sleep, waitFor, makeProject, startServer, stopServer, removeDir, request, openLiveReload, watchReady, run } = require('./helpers');

describe('command line', function(){
    let root;
    before(function(){ root = makeProject(); });
    after(function(){ removeDir(root); });

    it('--version prints only the package version', function(){
        const result = run(root, ['--version']);
        assert.equal(result.status, 0);
        assert.equal(result.stdout.trim(), version);
    });

    it('--help lists the options and exits with 0', function(){
        const result = run(root, ['--help']);
        assert.equal(result.status, 0);
        assert.match(result.stdout, /--port <number>/);
        assert.match(result.stdout, /--no-bundler/);
    });

    it('an unknown option exits with 1', function(){
        const result = run(root, ['--bogus']);
        assert.equal(result.status, 1);
        assert.match(result.stderr, /Args error/);
    });

    it('warns that --watch-command is ignored with --prod', async function(){
        const server = await startServer(root, ['--prod', '--watch', root, '--watch-command', 'node -v']);
        try {
            assert.match(server.output(), /do not run with "--prod"/);
        }
        finally {
            await stopServer(server);
        }
    });

    it('an invalid port exits with 1', function(){
        const result = run(root, ['--port', 'abc', '--no-open']);
        assert.equal(result.status, 1);
        assert.match(result.stderr, /Invalid port/);
    });
});

describe('--prod', function(){
    let root;
    let server;
    before(async function(){
        root = makeProject();
        server = await startServer(root, ['--prod', '--fallback', '403.html']);
    });
    after(async function(){ await stopServer(server); removeDir(root); });

    it('compresses static files', async function(){
        const res = await request(server.port, { path: '/big.txt', headers: { 'Accept-Encoding': 'gzip' } });
        assert.equal(res.status, 200);
        assert.equal(res.headers['content-encoding'], 'gzip');
    });

    it('uses the status code from the fallback file name', async function(){
        const res = await request(server.port, { path: '/missing.png' });
        assert.equal(res.status, 403);
        assert.match(res.body, /forbidden/);
    });

    it('does not inject the client script', async function(){
        const res = await request(server.port, { path: '/', headers: browser });
        assert.equal(res.status, 200);
        assert.doesNotMatch(res.body, /dx-client\.js/);
    });

    it('does not serve folders that only share the prefix of the public folder', async function(){
        const res = await request(server.port, { path: '/../www-secret/a.html', headers: browser });
        assert.doesNotMatch(res.body, /SECRET/);
    });

    it('a dot in a route does not make it a file: only known file types are missing files', async function(){
        const route = await request(server.port, { path: '/users/jane.doe', headers: browser });
        assert.equal(route.status, 200);
        assert.match(route.body, /home/);
        for(const options of [{ path: '/users/jane.doe' }, { path: '/missing.png', headers: browser }, { path: '/reports/missing.pdf', headers: browser }, { path: '/reports/missing.XLSX', headers: browser }]){
            assert.equal((await request(server.port, options)).status, 403, options.path);
        }
    });

    it('a missing file requested by parts keeps the status of the fallback', async function(){
        const res = await request(server.port, { path: '/missing.mp4', headers: { Range: 'bytes=0-9' } });
        assert.equal(res.status, 403);
        assert.match(res.body, /<html><body>forbidden/);
    });

    it('serves extensionless files as static files, not as HTML', async function(){
        const res = await request(server.port, { path: '/data', headers: browser });
        assert.equal(res.status, 200);
        assert.equal(res.body, 'plain extensionless file');
        assert.doesNotMatch(res.headers['content-type'], /text\/html/);
    });

    it('writes nothing to disk (no "dx-server" folder)', function(){
        assert.equal(fs.existsSync(path.join(root, 'dx-server')), false);
    });

    it('the entry point is always revalidated, static files use "--cache"', async function(){
        const navigation = await request(server.port, { path: '/', headers: browser });
        assert.equal(navigation.headers['cache-control'], 'no-cache');
        assert.ok(navigation.headers.etag, 'ETag expected');

        const fetched = await request(server.port, { path: '/index.html', headers: { Accept: '*/*' } });
        assert.equal(fetched.status, 200);
        assert.equal(fetched.headers['cache-control'], 'no-cache');

        const asset = await request(server.port, { path: '/big.txt' });
        assert.equal(asset.headers['cache-control'], 'public, max-age=86400');
    });

    it('does not parse JSON bodies of other routes (no 1MB limit)', async function(){
        const res = await request(server.port, { method: 'POST', path: '/api/upload', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data: 'x'.repeat(2 * 1024 * 1024) }) });
        assert.notEqual(res.status, 413);
    });
});

describe('--dev', function(){
    let root;
    let server;
    before(async function(){
        root = makeProject();
        server = await startServer(root, ['--dev']);
    });
    after(async function(){ await stopServer(server); removeDir(root); });

    const post = function(body, headers){
        return request(server.port, { method: 'POST', path: '/dx-lang', headers: Object.assign({ 'Content-Type': 'application/json' }, headers || {}), body: typeof body === 'string' ? body : JSON.stringify(body) });
    };
    const langFile = function(dir, code){ return path.join(root, 'lang', dir, code + '.json'); };

    it('injects the client script on browser navigations (SPA routes)', async function(){
        for(const route of ['/', '/some/client/route']){
            const res = await request(server.port, { path: route, headers: browser });
            assert.equal(res.status, 200);
            assert.match(res.body, /home/);
            assert.match(res.body, /dx-client\.js/);
        }
    });

    it('routes with a dot get the entry point, existing files of any extension are served as they are', async function(){
        fs.writeFileSync(path.join(root, 'www', 'notes.doe'), '<p>plain</p>');
        fs.mkdirSync(path.join(root, 'www', 'v1.2'));
        fs.writeFileSync(path.join(root, 'www', 'v1.2', 'index.html'), '<html><body>version</body></html>');
        for(const [route, expected] of [['/users/jane.doe', /home/], ['/releases/v2.0.1', /home/], ['/v1.2/', /version/]]){
            const res = await request(server.port, { path: route, headers: browser });
            assert.equal(res.status, 200, route);
            assert.match(res.body, expected, route);
            assert.match(res.body, /dx-client\.js/, route);
        }
        const file = await request(server.port, { path: '/notes.doe', headers: browser });
        assert.equal(file.body, '<p>plain</p>');
    });

    it('does not answer fetch/XHR calls (Accept: */*) with the entry point', async function(){
        const res = await request(server.port, { path: '/api/users', headers: { Accept: '*/*' } });
        assert.equal(res.status, 404);
    });

    it('does not serve folders that only share the prefix of the public folder', async function(){
        const res = await request(server.port, { path: '/../www-secret/a.html', headers: browser });
        assert.doesNotMatch(res.body, /SECRET/);
    });

    it('/dx-lang adds keys and edits values of existing keys', async function(){
        assert.equal((await post({ dir: 'en', code: 'nav', keys: { a: '1', b: '2' } })).status, 200);
        assert.equal((await post({ dir: 'en', code: 'nav', keys: { a: 'CHANGED', b: '2' } })).status, 200);
        assert.deepEqual(JSON.parse(fs.readFileSync(langFile('en', 'nav'), 'utf8')), { a: 'CHANGED', b: '2' });
    });

    it('/dx-lang never removes existing keys', async function(){
        const res = await post({ dir: 'en', code: 'nav', keys: { a: 'CHANGED' } });
        assert.equal(res.status, 400);
        assert.deepEqual(JSON.parse(fs.readFileSync(langFile('en', 'nav'), 'utf8')), { a: 'CHANGED', b: '2' });
    });

    it('/dx-lang creates new language files and folders', async function(){
        const res = await post({ dir: 'es', code: 'home', keys: { hola: 'mundo' } });
        assert.equal(res.status, 200);
        assert.deepEqual(JSON.parse(fs.readFileSync(langFile('es', 'home'), 'utf8')), { hola: 'mundo' });
    });

    it('/dx-lang keeps working after a failed request', async function(){
        fs.writeFileSync(langFile('en', 'broken'), '{ not json');
        assert.equal((await post({ dir: 'en', code: 'broken', keys: { a: '1' } })).status, 409);
        assert.equal((await post({ dir: 'en', code: 'nav', keys: { a: 'again', b: '2', c: '3' } })).status, 200);
        assert.equal(JSON.parse(fs.readFileSync(langFile('en', 'nav'), 'utf8')).c, '3');
    });

    it('/dx-lang rejects invalid bodies and path traversal', async function(){
        assert.equal((await post('{"dir":"en"}')).status, 400);
        assert.equal((await post({ dir: '..', code: 'nav', keys: { a: '1' } })).status, 400);
        assert.equal((await post({ dir: 'en', code: '..', keys: { a: '1' } })).status, 400);
        assert.equal(fs.existsSync(path.join(root, 'nav.json')), false);
    });

    it('/dx-lang rejects cross-origin requests', async function(){
        const res = await post({ dir: 'en', code: 'nav', keys: { a: 'x', b: '2', c: '3' } }, { Origin: 'http://evil.example' });
        assert.equal(res.status, 403);
        assert.notEqual(JSON.parse(fs.readFileSync(langFile('en', 'nav'), 'utf8')).a, 'x');
    });

    it('/dx-lang rejects untrusted host names (DNS rebinding)', async function(){
        const res = await post({ dir: 'en', code: 'nav', keys: { a: 'x', b: '2', c: '3' } }, { Host: 'attacker.example' });
        assert.equal(res.status, 403);
    });

    it('--frontend patches are served without the known problems', async function(){
        const framed = await startServer(root, ['--dev', '--frontend']);
        try {
            const res = await request(framed.port, { path: '/dx-client.js' });
            assert.equal(res.status, 200);
            assert.doesNotMatch(res.body, /setTimeout\(requestAbortController\.abort/);
            assert.match(res.body, /fetchPromise\.then\(clearAbortAndTimeout, clearAbortAndTimeout\)/);
            assert.doesNotThrow(function(){ new Function(res.body); });
        }
        finally {
            await stopServer(framed);
        }
    });
});

describe('--root', function(){
    let root;
    let elsewhere;
    before(function(){
        root = makeProject();
        elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), 'dx-server-cwd-'));
    });
    after(function(){
        removeDir(root);
        removeDir(elsewhere);
    });

    it('keeps the state files and the custom middleware inside the root folder', async function(){
        fs.writeFileSync(path.join(root, 'dx-server.middleware.js'), 'module.exports = function(req, res, next){ if(req.path === "/hello"){ return res.end("from middleware"); } next(); };');
        const server = await startServer(elsewhere, ['--dev', '--root', root]);
        try {
            const res = await request(server.port, { path: '/hello', headers: { Accept: '*/*' } });
            assert.equal(res.body, 'from middleware');
            assert.equal(fs.existsSync(path.join(elsewhere, 'dx-server')), false);
        }
        finally {
            await stopServer(server);
        }
    });
});

describe('--built (build ingestion)', function(){
    let root;
    let server;
    before(async function(){
        root = makeProject();
        server = await startServer(root, ['--built', '--dev']);
    });
    after(async function(){ await stopServer(server); removeDir(root); });

    const state = function(){
        const file = path.join(root, 'dx-server', '_built.tmp');
        return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    };
    // Sends a piece of output and waits until the server has read it (it prints what it reads).
    const feed = async function(text){
        const printed = server.output().length;
        server.child.stdin.write(text);
        assert.ok(await waitFor(function(){ return server.output().slice(printed).includes(text.trim()); }, null, 10), 'not read: ' + text);
    };

    it('detects errors, and an old error does not stick to the next build', async function(){
        server.child.stdin.write('Compiling...\nERROR in ./src/main.js\n');
        assert.ok(await waitFor(function(){ return state() === 'error'; }), 'error state expected, got: ' + state());

        await sleep(2000); // Quiet period: the next output is a new build cycle.

        server.child.stdin.write('Compiled successfully.\n');
        assert.ok(await waitFor(function(){ return state() === 'built'; }), 'built state expected, got: ' + state());
    });

    it('finds a keyword split between two chunks', async function(){
        await sleep(2000);
        await feed('Build failed: ER');
        await feed('ROR in module\n');
        assert.ok(await waitFor(function(){ return state() === 'error'; }), 'error state expected, got: ' + state());
    });

    // The state is "built" from the first piece, and the rest of the word must not change it.
    for(const [name, pause] of [['at a chunk boundary', 0], ['by a pause longer than the stdout debounce', 600], ['by a pause longer than the quiet period', 1800]]){
        it('does not flag clean output split ' + name, async function(){
            await sleep(2000);
            await feed('Found 0 error');
            assert.ok(await waitFor(function(){ return state() === 'built'; }), 'built state expected, got: ' + state());
            await sleep(pause);
            assert.equal(state(), 'built', 'flagged during the pause');
            await feed('s.\n');
            await sleep(500);
            assert.equal(state(), 'built');
        });
    }

    it('finds a keyword completed after a pause', async function(){
        await sleep(2000);
        await feed('Build failed: ER');
        await sleep(600);
        await feed('ROR in module\n');
        assert.ok(await waitFor(function(){ return state() === 'error'; }), 'error state expected, got: ' + state());
    });

    it('publishes one atomic snapshot with the state and its detail', async function(){
        await sleep(2000);
        server.child.stdin.write('Build failed: ERROR in module\n');
        assert.ok(await waitFor(function(){ return state() === 'error'; }), 'error state expected, got: ' + state());
        const file = path.join(root, 'dx-server', '_buildStatus.tmp');
        assert.ok(await waitFor(function(){ return fs.existsSync(file); }), 'build snapshot expected');
        const snapshot = JSON.parse(fs.readFileSync(file, 'utf8'));
        assert.equal(snapshot.state, 'error');
        // The detail is the output line of the error, not the keyword that found it.
        assert.equal(snapshot.error, 'Build failed: ERROR in module');
    });
});

describe('--built --ingest with --watch-command', function(){
    let root;
    before(function(){ root = makeProject(); });
    after(function(){ removeDir(root); });

    it('runs the watch command when the watched folder changes', async function(){
        const watched = path.join(root, 'src');
        fs.mkdirSync(watched);
        fs.writeFileSync(path.join(root, 'marker.js'), 'require("fs").writeFileSync("marker.txt", "ran");');
        fs.writeFileSync(path.join(watched, 'a.js'), '// a');

        const child = spawn(process.execPath, [bin, '--built', '--ingest', '--no-open', '--watch', watched, '--watch-command', 'node marker.js', '--watch-command-timeout', '100'], { cwd: root, stdio: ['pipe', 'pipe', 'pipe'] });
        try {
            assert.ok(await waitFor(function(){ return fs.existsSync(path.join(root, 'marker.txt')); }), 'the watch command was not executed');
        }
        finally {
            await stopServer({ child });
        }
    });
});

describe('security', function(){
    let root;
    let server;
    before(async function(){
        root = makeProject();
        server = await startServer(root, ['--dev']);
    });
    after(async function(){ await stopServer(server); removeDir(root); });

    it('rejects a client IP that is not a plain key ("__proto__")', async function(){
        const stream = await openLiveReload(server.port, '__proto__');
        stream.request.destroy();
        assert.equal(stream.status, 400);
    });

    it('rejects the live-reload stream without a valid token', async function(){
        const res = await request(server.port, { path: '/dx-update?dx-token=bad&dx-ip=bad' });
        assert.equal(res.status, 400);
    });

    it('internal endpoints are not readable by other origins, static files are readable by local ones', async function(){
        const internal = await request(server.port, { path: '/dx-client.js', headers: { Origin: 'http://localhost:3000' } });
        assert.equal(internal.headers['access-control-allow-origin'], undefined);

        const asset = await request(server.port, { path: '/big.txt', headers: { Origin: 'http://localhost:3000' } });
        assert.equal(asset.headers['access-control-allow-origin'], 'http://localhost:3000');
    });

    it('errors are answered without stack traces', async function(){
        const res = await request(server.port, { method: 'POST', path: '/dx-lang', headers: { 'Content-Type': 'application/json' }, body: '{not json' });
        assert.equal(res.status, 400);
        assert.equal(res.body, '');
    });

    it('JSON bodies are only parsed by /dx-lang (other routes and the custom middleware get the raw body)', async function(){
        const res = await request(server.port, { method: 'POST', path: '/anything', headers: { 'Content-Type': 'application/json' }, body: '{not json' });
        assert.equal(res.status, 404);
    });

    it('does not send HSTS nor "upgrade-insecure-requests" over HTTP', async function(){
        const res = await request(server.port, { path: '/', headers: browser });
        assert.equal(res.headers['strict-transport-security'], undefined);
        assert.doesNotMatch(res.headers['content-security-policy'], /upgrade-insecure-requests/);
    });

    it('/dx-lang rejects names that are not valid on every OS', async function(){
        for(const body of [{ dir: 'con', code: 'nav' }, { dir: 'en', code: 'a|b' }, { dir: 'en', code: '<b>' }, { dir: 'en', code: 'nav.' }]){
            const res = await request(server.port, { method: 'POST', path: '/dx-lang', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ keys: { a: '1' } }, body)) });
            assert.equal(res.status, 400, JSON.stringify(body));
        }
    });

    it('--cors restricts the allowed origins', async function(){
        const restricted = await startServer(root, ['--dev', '--cors', 'http://allowed.example']);
        try {
            const allowed = await request(restricted.port, { path: '/big.txt', headers: { Origin: 'http://allowed.example' } });
            assert.equal(allowed.headers['access-control-allow-origin'], 'http://allowed.example');
            const other = await request(restricted.port, { path: '/big.txt', headers: { Origin: 'http://other.example' } });
            assert.equal(other.headers['access-control-allow-origin'], undefined);
        }
        finally {
            await stopServer(restricted);
        }
    });

    it('--public pointing to the project root never serves DX Server internal files', async function(){
        fs.writeFileSync(path.join(root, 'dx-server.middleware.js'), 'module.exports = function(req, res, next){ next(); };');
        fs.writeFileSync(path.join(root, 'index.html'), '<html><body>root</body></html>');
        const exposed = await startServer(root, ['--prod', '--public', root]);
        try {
            fs.writeFileSync(path.join(root, 'dx-server', 'private.txt'), 'private');
            assert.equal((await request(exposed.port, { path: '/index.html' })).status, 200);
            assert.equal((await request(exposed.port, { path: '/dx-server.middleware.js' })).status, 404);
            assert.equal((await request(exposed.port, { path: '/dx-server/private.txt' })).status, 404);
        }
        finally {
            await stopServer(exposed);
            fs.rmSync(path.join(root, 'dx-server.middleware.js'));
        }
    });
});

describe('live-reload', function(){
    let root;
    before(function(){ root = makeProject(); });
    after(function(){ removeDir(root); });

    const buildState = function(project){
        try { return JSON.parse(fs.readFileSync(path.join(project, 'dx-server', '_buildStatus.tmp'), 'utf8')).state; }
        catch(e){ return ''; }
    };

    it('sends "update" to the open tabs when the entry point changes', async function(){
        const server = await startServer(root, ['--dev']);
        let stream;
        try {
            stream = await openLiveReload(server.port);
            assert.equal(stream.status, 200);
            await watchReady(stream, root);
            const later = new Date(Date.now() + 5000);
            fs.writeFileSync(path.join(root, 'www', 'index.html'), '<!DOCTYPE html><html><body>changed</body></html>');
            fs.utimesSync(path.join(root, 'www', 'index.html'), later, later);

            assert.ok(await waitFor(function(){ return stream.messages.includes('update'); }), 'update expected, got: ' + stream.messages.join(','));
        }
        finally {
            if(stream){ stream.request.destroy(); }
            await stopServer(server);
        }
    });

    it('--built: reloads when a successful build only rewrites scripts or styles, not after a failed one', async function(){
        const server = await startServer(root, ['--dev', '--built']);
        const script = function(content){ fs.writeFileSync(path.join(root, 'www', 'bundle.js'), content); };
        const updated = function(){ return stream.messages.includes('update'); };
        let stream;
        try {
            stream = await openLiveReload(server.port);
            await watchReady(stream, root);
            server.child.stdin.write('built\n');
            assert.ok(await waitFor(function(){ return buildState(root) === 'built'; }), buildState(root));
            await sleep(500);
            stream.messages.length = 0;
            script('console.log(1);');
            assert.ok(await waitFor(updated), 'update expected, got: ' + stream.messages.join(','));

            server.child.stdin.write('ERROR in ./src/main.js\n');
            assert.ok(await waitFor(function(){ return buildState(root) === 'error'; }), buildState(root));
            await sleep(500);
            stream.messages.length = 0;
            script('console.log(2);');
            await sleep(2000);
            assert.equal(updated(), false, 'reloaded after a failed build');

            // The next build succeeds, also without writing the file again.
            server.child.stdin.write('build finished\n');
            assert.ok(await waitFor(updated), 'update expected after the fix, got: ' + stream.messages.join(','));
        }
        finally {
            if(stream){ stream.request.destroy(); }
            await stopServer(server);
        }
    });

    it('--built: a producer that only announces the build and finishes has built it', async function(){
        const project = makeProject();
        const server = await startServer(project, ['--dev', '--built']);
        try {
            server.child.stdin.write('Building...\n');
            assert.ok(await waitFor(function(){ return buildState(project) === 'compilation'; }), buildState(project));
            server.child.stdin.end();
            assert.ok(await waitFor(function(){ return buildState(project) === 'built'; }), buildState(project));
        }
        finally {
            await stopServer(server);
            removeDir(project);
        }
    });

    it('without a build state, only the entry point reloads the page', async function(){
        const project = makeProject();
        const server = await startServer(project, ['--dev']);
        let stream;
        try {
            stream = await openLiveReload(server.port);
            await watchReady(stream, project);
            fs.writeFileSync(path.join(project, 'www', 'bundle.js'), 'console.log(1);');
            await sleep(2000);
            assert.equal(stream.messages.includes('update'), false, stream.messages.join(','));
        }
        finally {
            if(stream){ stream.request.destroy(); }
            await stopServer(server);
            removeDir(project);
        }
    });

    it('a build state left by a producer that was killed does not count', async function(){
        const project = makeProject();
        const status = path.join(project, 'dx-server', '_buildStatus.tmp');
        fs.mkdirSync(path.join(project, 'dx-server'));
        fs.writeFileSync(status, JSON.stringify({ state: 'built', error: '', time: 1 }));
        fs.utimesSync(status, new Date(Date.now() - 60000), new Date(Date.now() - 60000));
        const server = await startServer(project, ['--dev']);
        let stream;
        const script = function(content){ fs.writeFileSync(path.join(project, 'www', 'bundle.js'), content); };
        const updated = function(){ return stream.messages.includes('update'); };
        try {
            stream = await openLiveReload(server.port);
            await watchReady(stream, project);
            script('1');
            await sleep(2000);
            assert.equal(updated(), false, stream.messages.join(','));
            // Another terminal runs "--built --ingest".
            fs.writeFileSync(status, JSON.stringify({ state: 'built', error: '', time: Date.now() }));
            script('2');
            assert.ok(await waitFor(updated), stream.messages.join(','));
        }
        finally {
            if(stream){ stream.request.destroy(); }
            await stopServer(server);
            removeDir(project);
        }
    });

    it('--no-bundler reloads a site without "index.html" in its root', async function(){
        const project = makeProject();
        fs.rmSync(path.join(project, 'www', 'index.html'));
        const server = await startServer(project, ['--dev', '--no-bundler']);
        let stream;
        try {
            stream = await openLiveReload(server.port);
            await watchReady(stream, project);
            for(const content of ['one', 'two', 'three']){
                stream.messages.length = 0;
                fs.writeFileSync(path.join(project, 'www', 'about.html'), content);
                assert.ok(await waitFor(function(){ return stream.messages.some(function(message){ return isNaN(Number(message)); }); }), content);
            }
        }
        finally {
            if(stream){ stream.request.destroy(); }
            await stopServer(server);
            removeDir(project);
        }
    });

    it('--no-bundler sends "update" on any file change', async function(){
        const server = await startServer(root, ['--dev', '--no-bundler']);
        let stream;
        try {
            stream = await openLiveReload(server.port);
            await watchReady(stream, root);
            fs.writeFileSync(path.join(root, 'www', 'style.css'), 'body { color: red; }');
            assert.ok(await waitFor(function(){ return stream.messages.includes('update'); }), 'update expected, got: ' + stream.messages.join(','));

            // A core state write in the same watcher burst must not hide the CSS/JS change.
            stream.messages.length = 0;
            fs.writeFileSync(path.join(root, 'www', 'app.js'), 'console.log(1);');
            fs.writeFileSync(path.join(root, 'dx-server', '_built.tmp'), 'built');
            assert.ok(await waitFor(function(){ return stream.messages.includes('update'); }), 'burst update expected, got: ' + stream.messages.join(','));
        }
        finally {
            if(stream){ stream.request.destroy(); }
            await stopServer(server);
        }
    });
});

describe('--ssl', function(){
    let root;
    before(function(){ root = makeProject(); });
    after(function(){ removeDir(root); });

    it('generates self signed certificates and serves over HTTPS', async function(){
        const server = await startServer(root, ['--dev', '--ssl']);
        try {
            const res = await new Promise(function(resolve, reject){
                https.get({ host: '127.0.0.1', port: server.port, path: '/', headers: browser, rejectUnauthorized: false }, function(response){
                    response.resume();
                    response.on('end', function(){ resolve(response); });
                }).on('error', reject);
            });
            assert.equal(res.statusCode, 200);
            assert.equal(res.headers['strict-transport-security'], undefined); // Never pinned to HTTPS on DEV.
            for(const file of ['cert.crt', 'cert.key', 'ca.crt']){
                assert.ok(fs.existsSync(path.join(root, 'dx-server', 'self-signed-certificates', file)), file);
            }
        }
        finally {
            await stopServer(server);
        }
    });
});
