'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const { bin, browser, sleep, waitFor, makeProject, startServer, stopServer, removeDir, request, openLiveReload } = require('./helpers');

const decode = function(value){ return Buffer.from(value, 'base64').toString('utf8'); };

async function clientCredentials(port){
    await request(port, { path: '/', headers: browser });
    const script = (await request(port, { path: '/dx-client.js' })).body;
    return { script, token: /dxToken = '([^']+)'/.exec(script)[1], ip: /dxIP = '([^']*)'/.exec(script)[1] };
}

function ipv6Available(){
    return new Promise(function(resolve){
        const probe = net.createServer();
        probe.once('error', function(){ resolve(false); });
        probe.listen(0, '::1', function(){ probe.close(function(){ resolve(true); }); });
    });
}

// Runs the injected client script with fake browser objects.
function runClient(script){
    const page = { timers: [], warnings: [], reloaded: false, streams: [] };
    const sandbox = {
        console: { info(){}, log(){}, error(){}, warn(){ page.warnings.push(Array.from(arguments)); } },
        setTimeout(fn, ms){ page.timers.push({ fn, ms }); return page.timers.length; },
        clearTimeout(id){ if(page.timers[id - 1]){ page.timers[id - 1].cleared = true; } },
        EventSource: function(){ page.streams.push(this); },
        AbortController: AbortController,
        location: { reload(){ page.reloaded = true; } },
        fetch(){ return Promise.resolve({ ok: true }); }
    };
    sandbox.window = sandbox;
    vm.runInNewContext(script, sandbox);
    page.window = sandbox;
    page.runTimers = function(){
        const pending = page.timers.filter(function(timer){ return !timer.cleared && !timer.done; });
        for(const timer of pending){ timer.done = true; timer.fn(); }
    };
    return page;
}

describe('live-reload clients', function(){
    let root;
    before(function(){ root = makeProject(); });
    after(function(){ removeDir(root); });

    it('IPv4 and IPv6 loopback connections are the same client ("localhost")', async function(t){
        if(!await ipv6Available()){ return t.skip('IPv6 is not available'); }
        const server = await startServer(root, ['--dev', '--network', '::']);
        let stream;
        try {
            const credentials = await clientCredentials(server.port);
            assert.equal(decode(credentials.ip), 'localhost');

            // The page was loaded through IPv4: the event stream through IPv6 is accepted.
            stream = await new Promise(function(resolve, reject){
                const req = http.get({ host: '::1', port: server.port, path: '/dx-update?dx-token=' + encodeURIComponent(credentials.token) + '&dx-ip=' + encodeURIComponent(credentials.ip) }, function(res){ resolve({ req, status: res.statusCode }); });
                req.on('error', reject);
            });
            assert.equal(stream.status, 200);
        }
        finally {
            if(stream){ stream.req.destroy(); }
            await stopServer(server);
        }
    });

    it('a long wait for the first build never writes an artificial build error', async function(){
        fs.rmSync(path.join(root, 'www', 'index.html'), { force: true });
        const server = await startServer(root, ['--dev']);
        try {
            const credentials = await clientCredentials(server.port);
            const connector = '/dx-start-update?dx-token=' + encodeURIComponent(credentials.token) + '&dx-ip=' + encodeURIComponent(credentials.ip);
            for(let call = 0; call < 45; call++){
                assert.equal((await request(server.port, { method: 'HEAD', path: connector })).status, 200);
            }
            const errorFile = path.join(root, 'dx-server', '_error.tmp');
            assert.ok(!fs.existsSync(errorFile), '_error.tmp should be written only by the build');
        }
        finally {
            await stopServer(server);
            fs.writeFileSync(path.join(root, 'www', 'index.html'), '<!DOCTYPE html><html><body>home</body></html>');
        }
    });
});

describe('build states and the open tabs', function(){
    let root;
    let server;
    let stream;
    const builtFile = function(){ return path.join(root, 'dx-server', '_built.tmp'); };

    before(async function(){
        root = makeProject();
        server = await startServer(root, ['--dev']);
        stream = await openLiveReload(server.port);
        await waitFor(function(){ return stream.messages.includes('1'); });
    });
    after(async function(){
        if(stream){ stream.request.destroy(); }
        await stopServer(server);
        removeDir(root);
    });

    it('with the entry point available, a build error is logged and retained without reloading the current page', async function(){
        stream.messages.length = 0;
        fs.writeFileSync(builtFile(), 'error');
        assert.ok(await waitFor(function(){ return server.output().includes('Build error.'); }), server.output());
        await request(server.port, { path: '/', headers: browser });
        assert.equal(fs.readFileSync(builtFile(), 'utf8'), 'error');
        assert.ok(!stream.messages.some(function(message){ return ['update', 'error'].includes(message); }), 'got: ' + stream.messages.join(','));
    });

    it('a dev viewer does not delete build state owned by another process', async function(){
        fs.writeFileSync(builtFile(), 'error');
        const viewer = await startServer(root, ['--dev']);
        try {
            await sleep(300);
            assert.equal(fs.readFileSync(builtFile(), 'utf8'), 'error');
        }
        finally {
            await stopServer(viewer);
            assert.equal(fs.readFileSync(builtFile(), 'utf8'), 'error');
        }
    });

    it('with the entry point unavailable, the build states reach the open tabs and every new message is reported', async function(){
        fs.rmSync(path.join(root, 'www', 'index.html'));
        assert.ok(await waitFor(function(){ return stream.messages.includes('error'); }, 3000), 'got: ' + stream.messages.join(','));
        await sleep(400);
        fs.writeFileSync(builtFile(), 'compilation');
        assert.ok(await waitFor(function(){ return stream.messages.includes('compilation'); }, 3000), 'got: ' + stream.messages.join(','));

        // A different message is always printed, also right after the previous one.
        assert.ok(await waitFor(function(){ return /Build error\.[\s\S]*Building\.\.\./.test(server.output()); }, 3000), server.output());
    });
});

describe('--watch-command', function(){
    let root;
    before(function(){
        root = makeProject();
        fs.mkdirSync(path.join(root, 'src'));
        fs.writeFileSync(path.join(root, 'log.js'), 'require("fs").appendFileSync(require("path").join(__dirname, "log.txt"), "run\\n");');
        fs.writeFileSync(path.join(root, 'args.js'), 'require("fs").writeFileSync(require("path").join(__dirname, "args.json"), JSON.stringify({ args: process.argv.slice(2), cwd: process.cwd() })); console.log("x".repeat(500));');
    });
    after(function(){ removeDir(root); });

    const runs = function(){
        const file = path.join(root, 'log.txt');
        return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).length : 0;
    };

    it('runs once at startup and is never lost in a burst of changes of other folders', async function(){
        const server = await startServer(root, ['--dev', '--watch', path.join(root, 'src'), '--watch-command', 'node log.js', '--watch-command-timeout', '100']);
        try {
            assert.ok(await waitFor(function(){ return runs() === 1; }, 5000), 'startup run expected, got ' + runs());
            await sleep(500);

            fs.writeFileSync(path.join(root, 'src', 'x.js'), '// x');
            fs.writeFileSync(path.join(root, 'www', 'y.txt'), 'y');

            assert.ok(await waitFor(function(){ return runs() === 2; }, 5000), 'run after the change expected, got ' + runs());
        }
        finally {
            await stopServer(server);
        }
    });

    it('keeps quoted arguments, runs in the --root folder and prints the whole output', async function(){
        const elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), 'dx-server-cwd-'));
        const child = spawn(process.execPath, [bin, '--built', '--ingest', '--root', root, '--watch', path.join(root, 'src'), '--watch-command', 'node args.js --name="a b" \'c d\'', '--watch-command-timeout', '100'], { cwd: elsewhere, stdio: ['pipe', 'pipe', 'pipe'] });
        let output = '';
        child.stdout.on('data', function(data){ output += data; });
        try {
            const file = path.join(root, 'args.json');
            assert.ok(await waitFor(function(){ return fs.existsSync(file); }, 8000), 'the watch command was not executed:\n' + output);
            const result = JSON.parse(fs.readFileSync(file, 'utf8'));
            assert.deepEqual(result.args, ['--name=a b', 'c d']);
            assert.equal(fs.realpathSync(result.cwd), fs.realpathSync(root));
            assert.ok(await waitFor(function(){ return output.includes('x'.repeat(500)); }, 3000), 'the output was cut');
        }
        finally {
            await stopServer({ child });
            removeDir(elsewhere);
        }
    });
});

describe('client script', function(){
    let root;
    before(function(){
        root = makeProject();
        fs.writeFileSync(path.join(root, 'www', 'index.html'), '<!DOCTYPE html><html><head><title>t</title></head><body><script>var boot = 1;</script></body></html>');
    });
    after(function(){ removeDir(root); });

    it('is injected in <head>, before the scripts of the page', async function(){
        const server = await startServer(root, ['--dev', '--frontend']);
        try {
            const body = (await request(server.port, { path: '/', headers: browser })).body;
            assert.ok(body.indexOf('dx-client.js') !== -1 && body.indexOf('dx-client.js') < body.indexOf('var boot'), body);
        }
        finally {
            await stopServer(server);
        }
    });

    it('only reloads on non-numeric messages, and only warns about fetches that were really aborted', async function(){
        const server = await startServer(root, ['--dev', '--frontend']);
        try {
            const page = runClient((await request(server.port, { path: '/dx-client.js' })).body);
            const stream = page.streams[0];
            await sleep(10); // The client's own fetch ("/dx-start-update") is answered.

            stream.onmessage({ data: '1' });
            page.runTimers();
            assert.equal(page.reloaded, false);

            await page.window.fetch('/api/data');
            await sleep(10);
            page.runTimers();
            assert.deepEqual(page.warnings, []);

            stream.onmessage({ data: 'update' });
            page.runTimers();
            assert.equal(page.reloaded, true);
        }
        finally {
            await stopServer(server);
        }
    });

    it('reloads once when a restarted server rejects a stream that was open, and never in a loop', async function(){
        const server = await startServer(root, ['--dev']);
        try {
            const script = (await request(server.port, { path: '/dx-client.js' })).body;

            // While the server is stopped the browser reconnects by itself (CONNECTING): nothing to do.
            let page = runClient(script);
            let stream = page.streams[0];
            stream.onopen();
            stream.readyState = 0;
            stream.onerror();
            page.runTimers();
            assert.equal(page.reloaded, false);

            // The new process rejects the old token (CLOSED): the page is reloaded to get the new one.
            stream.readyState = 2;
            stream.onerror();
            page.runTimers();
            assert.equal(page.reloaded, true);

            // A stream rejected before it ever opened is not retried: a rejected page never reloads in a loop.
            page = runClient(script);
            stream = page.streams[0];
            stream.readyState = 2;
            stream.onerror();
            page.runTimers();
            assert.equal(page.reloaded, false);
        }
        finally {
            await stopServer(server);
        }
    });
});

describe('multi-page sites', function(){
    let root;
    before(function(){
        root = makeProject();
        fs.mkdirSync(path.join(root, 'www', 'about'));
        fs.writeFileSync(path.join(root, 'www', 'about', 'index.html'), '<html><head></head><body>about page</body></html>');
        fs.mkdirSync(path.join(root, 'www', 'empty'));
    });
    after(function(){ removeDir(root); });

    for(const mode of ['--dev', '--prod']){
        it(mode + ': a folder with its own index.html is served', async function(){
            const server = await startServer(root, [mode]);
            try {
                const page = await request(server.port, { path: '/about/', headers: browser });
                assert.equal(page.status, 200);
                assert.match(page.body, /about page/);
                assert.equal(/dx-client\.js/.test(page.body), mode === '--dev');

                const redirect = await request(server.port, { path: '/about?x=1', headers: browser });
                assert.ok([301, 302].includes(redirect.status), String(redirect.status));
                assert.equal(redirect.headers.location, '/about/?x=1');

                const spa = await request(server.port, { path: '/empty/', headers: browser });
                assert.match(spa.body, /home/);
            }
            finally {
                await stopServer(server);
            }
        });
    }
});

describe('--built keywords', function(){
    let root;
    before(function(){ root = makeProject(); });
    after(function(){ removeDir(root); });

    const state = function(){
        const file = path.join(root, 'dx-server', '_built.tmp');
        return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    };

    it('regular expressions with commas are not split', async function(){
        const server = await startServer(root, ['--built', '--dev', '--built-error-keywords', 'fatal, /boom.{2,4}end, last/i']);
        try {
            server.child.stdin.write('BOOM123END, LAST\n');
            assert.ok(await waitFor(function(){ return state() === 'error'; }), server.output());
        }
        finally {
            await stopServer(server);
        }
    });

    it('defaults distinguish a clean TypeScript build from an ERROR diagnostic', async function(){
        const server = await startServer(root, ['--built']);
        try {
            server.child.stdin.write('Found 0 errors. Watching for file changes.\n');
            assert.ok(await waitFor(function(){ return state() === 'built'; }), server.output());
            server.child.stdin.write('ERROR in ./src/index.ts\n');
            assert.ok(await waitFor(function(){ return state() === 'error'; }), server.output());
        }
        finally {
            await stopServer(server);
        }
    });

    it('finds the keywords of colored output and keeps the output line as the error detail', async function(){
        const server = await startServer(root, ['--built']);
        const snapshot = function(){
            try { return JSON.parse(fs.readFileSync(path.join(root, 'dx-server', '_buildStatus.tmp'), 'utf8')); }
            catch(e){ return {}; }
        };
        try {
            server.child.stdin.write('\u001b[90m10:00:00\u001b[39m \u001b[31m\u001b[1mERROR\u001b[22m\u001b[39m in ./src/app.ts:3:1\n');
            assert.ok(await waitFor(function(){ return snapshot().error === '10:00:00 ERROR in ./src/app.ts:3:1'; }), JSON.stringify(snapshot()) + '\n' + server.output());
            assert.equal(state(), 'error');

            // The connecting page (entry point unavailable) shows that line.
            fs.renameSync(path.join(root, 'www', 'index.html'), path.join(root, 'www', 'index.html.bak'));
            try {
                const connecting = await request(server.port, { path: '/', headers: browser });
                assert.match(connecting.body, /Build error: 10:00:00 ERROR in \.\/src\/app\.ts:3:1/);
            }
            finally {
                fs.renameSync(path.join(root, 'www', 'index.html.bak'), path.join(root, 'www', 'index.html'));
            }
        }
        finally {
            await stopServer(server);
        }
    });

    it('combines JSON files and allows the CLI to replace one list', async function(){
        fs.writeFileSync(path.join(root, 'first.json'), JSON.stringify({ error: ['FIRST'], confirm: ['/successful, all/i'] }));
        fs.writeFileSync(path.join(root, 'second.json'), JSON.stringify({ error: [{ pattern: 'failed [build]', literal: true }], confirm: ['COMPLETE'] }));
        const args = ['--built', '--built-config', 'first.json', '--built-config', 'second.json'];
        const server = await startServer(root, args.concat(['--built-confirm-keywords', '/Done/']));
        try {
            server.child.stdin.write('FIRST\n');
            assert.ok(await waitFor(function(){ return state() === 'error'; }), server.output());
            server.child.stdin.write('failed [build]; successful, all and COMPLETE\n');
            assert.ok(await waitFor(function(){ return server.output().includes('Error keyword detected: failed [build]'); }), server.output());
            assert.equal(state(), 'error');
            server.child.stdin.write('Done\n');
            assert.ok(await waitFor(function(){ return state() === 'built'; }), server.output());
        }
        finally {
            await stopServer(server);
        }
    });
});

it('uses 404 when a fallback filename declares a status that cannot have a body', async function(){
    const root = makeProject();
    let server;
    try {
        fs.writeFileSync(path.join(root, 'www', '204.html'), '<p>Missing resource</p>');
        server = await startServer(root, ['--prod', '--fallback', '204.html']);
        const response = await request(server.port, { path: '/missing.png' });
        assert.equal(response.status, 404);
        assert.equal(response.body, '<p>Missing resource</p>');
    }
    finally {
        await stopServer(server);
        removeDir(root);
    }
});

describe('custom middleware', function(){
    let root;
    before(function(){ root = makeProject(); });
    after(function(){ removeDir(root); });

    const middleware = function(source){ fs.writeFileSync(path.join(root, 'dx-server.middleware.js'), source); };

    it('--dev keeps the state of the module between requests and reloads it when the file changes', async function(){
        middleware('let n = 0; module.exports = function(req, res, next){ if(req.path === "/count"){ return res.end(String(++n)); } next(); };');
        const server = await startServer(root, ['--dev']);
        try {
            assert.equal((await request(server.port, { path: '/count' })).body, '1');
            assert.equal((await request(server.port, { path: '/count' })).body, '2');

            middleware('let n = 10; module.exports = function(req, res, next){ if(req.path === "/count"){ return res.end(String(++n)); } next(); };');
            assert.equal((await request(server.port, { path: '/count' })).body, '11');
        }
        finally {
            await stopServer(server);
        }
    });

    it('--prod never continues a request when the middleware fails (fail closed)', async function(){
        middleware('module.exports = function(req, res, next){ if(req.path === "/data"){ throw new Error("access check failed"); } next(); };');
        const server = await startServer(root, ['--prod']);
        try {
            const res = await request(server.port, { path: '/data' });
            assert.equal(res.status, 500);
            assert.doesNotMatch(res.body, /plain extensionless file/);
        }
        finally {
            await stopServer(server);
        }
    });

    it('--prod does not start with a middleware that cannot be loaded', async function(){
        middleware('module.exports = function(req, res, next){ ');
        await assert.rejects(startServer(root, ['--prod']), /exited \(1\)/);
    });

    it('--prod does not start with a middleware that does not export a function', async function(){
        middleware('module.exports = {};');
        await assert.rejects(startServer(root, ['--prod']), /exited \(1\)/);
    });

    it('--dev reports at startup the middleware that --prod refuses, and serves without it until the file changes', async function(){
        middleware('module.exports = {};');
        const server = await startServer(root, ['--dev']);
        try {
            assert.match(server.output(), /Cannot load the custom middleware: dx-server\.middleware\.js > the module must export a middleware function/);
            assert.doesNotMatch(server.output(), /Custom middleware \(re\)loaded/);
            assert.equal((await request(server.port, { path: '/data' })).body, 'plain extensionless file');

            middleware('module.exports = function(req, res, next){ if(req.path === "/fixed"){ return res.end("fixed"); } next(); };');
            assert.equal((await request(server.port, { path: '/fixed' })).body, 'fixed');
            assert.equal(server.output().split('Cannot load the custom middleware').length - 1, 1, 'the error is reported once per version of the file');
        }
        finally {
            await stopServer(server);
            fs.rmSync(path.join(root, 'dx-server.middleware.js'));
        }
    });

    // A project of its own: "type": "module" changes how Node.js reads its ".js" files.
    const moduleProject = function(name, source){
        const project = makeProject();
        fs.writeFileSync(path.join(project, 'package.json'), '{"type":"module"}');
        fs.writeFileSync(path.join(project, name), source);
        return project;
    };
    const esm = function(body){ return 'export default function(req, res, next){ if(req.path === "/who"){ return res.end("' + body + '"); } next(); }'; };
    const cjs = 'module.exports = function(req, res, next){ if(req.path === "/who"){ return res.end("cjs"); } next(); };';

    it('loads "export default" in a "type": "module" project, and reloads it in --dev when it changes', async function(){
        const project = moduleProject('dx-server.middleware.js', esm('first'));
        try {
            for(const mode of ['--prod', '--dev']){
                const server = await startServer(project, [mode]);
                try {
                    assert.equal((await request(server.port, { path: '/who' })).body, 'first', mode);
                    if(mode === '--dev'){
                        fs.writeFileSync(path.join(project, 'dx-server.middleware.js'), esm('second version'));
                        assert.equal((await request(server.port, { path: '/who' })).body, 'second version');
                    }
                }
                finally {
                    await stopServer(server);
                }
            }
        }
        finally {
            removeDir(project);
        }
    });

    for(const [name, source, expected] of [['dx-server.middleware.cjs', cjs, 'cjs'], ['dx-server.middleware.mjs', esm('mjs'), 'mjs']]){
        it('loads "' + name + '" and never serves it', async function(){
            const project = moduleProject(name, source);
            const server = await startServer(project, ['--prod', '--public', project]);
            try {
                assert.equal((await request(server.port, { path: '/who' })).body, expected);
                const res = await request(server.port, { path: '/' + name });
                assert.equal(res.status, 404);
                assert.doesNotMatch(res.body, /req\.path/);
            }
            finally {
                await stopServer(server);
                removeDir(project);
            }
        });
    }

    it('tells how to fix a "module.exports" file in a "type": "module" project', async function(){
        const project = moduleProject('dx-server.middleware.js', cjs);
        const server = await startServer(project, ['--dev']);
        try {
            assert.match(server.output(), /module is not defined in ES module scope/);
            assert.match(server.output(), /use "export default function[\s\S]*dx-server\.middleware\.cjs/);
        }
        finally {
            await stopServer(server);
            removeDir(project);
        }
    });

    it('--dev applies the middleware to the requests that arrive while it is loading', async function(){
        const project = moduleProject('dx-server.middleware.js', esm('first'));
        const server = await startServer(project, ['--dev']);
        try {
            fs.writeFileSync(path.join(project, 'dx-server.middleware.js'), 'await new Promise((done) => setTimeout(done, 300));\n' + esm('slow to load'));
            const bodies = await Promise.all([1, 2, 3, 4].map(async function(){ return (await request(server.port, { path: '/who' })).body; }));
            assert.deepEqual(bodies, Array(4).fill('slow to load'));
        }
        finally {
            await stopServer(server);
            removeDir(project);
        }
    });

    it('receives the "OPTIONS" requests: it can answer them, and the preflights it does not answer get 204', async function(){
        const project = makeProject();
        fs.writeFileSync(path.join(project, 'dx-server.middleware.js'), 'module.exports = function(req, res, next){ if(req.method === "OPTIONS" && req.path === "/own"){ res.statusCode = 200; return res.end("mine"); } next(); };');
        const preflight = { Origin: 'http://localhost:3000', 'Access-Control-Request-Method': 'DELETE' };
        try {
            for(const mode of ['--prod', '--dev']){
                const server = await startServer(project, [mode]);
                try {
                    const own = await request(server.port, { method: 'OPTIONS', path: '/own', headers: preflight });
                    assert.equal(own.body, 'mine', mode);
                    assert.equal(own.headers['access-control-allow-origin'], 'http://localhost:3000', mode);
                    for(const route of ['/api/items', '/', '/big.txt']){
                        const res = await request(server.port, { method: 'OPTIONS', path: route, headers: preflight });
                        assert.equal(res.status, 204, mode + ' ' + route);
                        assert.match(res.headers['access-control-allow-methods'], /DELETE/);
                    }
                }
                finally {
                    await stopServer(server);
                }
            }
        }
        finally {
            removeDir(project);
        }
    });

    it('routes starting with "/dx-" that are not internal endpoints reach the middleware', async function(){
        middleware('module.exports = function(req, res, next){ if(req.path === "/dx-panel" || req.path === "/DX-client.js"){ return res.end("panel"); } next(); };');
        const server = await startServer(root, ['--dev']);
        try {
            assert.equal((await request(server.port, { path: '/dx-panel' })).body, 'panel');
            assert.equal((await request(server.port, { path: '/DX-client.js' })).body, 'panel');
        }
        finally {
            await stopServer(server);
            fs.rmSync(path.join(root, 'dx-server.middleware.js'));
        }
    });

    it('an internal route that is not active in the mode reaches the middleware', async function(){
        middleware('module.exports = function(req, res, next){ if(req.path === "/dx-update" || req.path === "/dx-lang"){ return res.end("middleware"); } next(); };');
        const prod = await startServer(root, ['--prod']);
        try {
            assert.equal((await request(prod.port, { path: '/dx-update' })).body, 'middleware');
        }
        finally {
            await stopServer(prod);
        }

        const noLang = await startServer(root, ['--dev', '--no-lang']);
        try {
            const res = await request(noLang.port, { method: 'POST', path: '/dx-lang', headers: { 'Content-Type': 'application/json' }, body: '{}' });
            assert.equal(res.body, 'middleware');
        }
        finally {
            await stopServer(noLang);
            fs.rmSync(path.join(root, 'dx-server.middleware.js'));
        }
    });

    it('an internal route with a method that it does not handle reaches the middleware', async function(){
        middleware('module.exports = function(req, res, next){ if(req.path === "/dx-lang"){ return res.end("middleware"); } next(); };');
        const server = await startServer(root, ['--dev']);
        try {
            assert.equal((await request(server.port, { path: '/dx-lang' })).body, 'middleware');
        }
        finally {
            await stopServer(server);
            fs.rmSync(path.join(root, 'dx-server.middleware.js'));
        }
    });
});
