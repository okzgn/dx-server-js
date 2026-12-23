'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { browser, canConnect, lanIPv4, makeProject, startServer, stopServer, removeDir, request, runSafe } = require('./helpers');

const evil = { Origin: 'http://evil.example' };
const isWindows = process.platform === 'win32';

async function createCertificates(domains, validity){
    const mkcert = require('mkcert');
    const ca = await mkcert.createCA({ organization: 'DX Server Test', countryCode: 'US', state: 'Test', locality: 'Test', validity: 2 });
    const cert = await mkcert.createCert({ domains: domains || ['localhost', '127.0.0.1'], validity: validity || 2, ca });
    return { ca, cert };
}

describe('custom SSL certificates (--cert / --key)', function(){
    let root;
    before(function(){ root = makeProject(); });
    after(function(){ removeDir(root); });

    it('missing certificate files exit with 1 instead of using self signed "localhost" certificates', async function(){
        const result = await runSafe(root, ['--prod', '--ssl', '--cert', 'nope.crt', '--key', 'nope.key']);
        assert.equal(result.status, 1, result.stdout + result.stderr);
        assert.match(result.stderr, /SSL certificates/);
        assert.equal(fs.existsSync(path.join(root, 'dx-server', 'self-signed-certificates')), false);
    });

    it('"--cert" without "--key" exits with 1', async function(){
        fs.writeFileSync(path.join(root, 'only.crt'), 'x');
        const result = await runSafe(root, ['--prod', '--ssl', '--cert', 'only.crt']);
        assert.equal(result.status, 1, result.stdout + result.stderr);
        assert.match(result.stderr, /must be used together/);
    });

    it('the custom certificate and key are never served, also with "--public" pointing to the project root', async function(){
        const { cert } = await createCertificates();
        fs.writeFileSync(path.join(root, 'cert.pem'), cert.cert);
        fs.writeFileSync(path.join(root, 'key.pem'), cert.key);
        fs.writeFileSync(path.join(root, 'index.html'), '<html><body>root</body></html>');

        const server = await startServer(root, ['--prod', '--public', root, '--ssl', '--cert', 'cert.pem', '--key', 'key.pem']);
        try {
            assert.equal((await request(server.port, { path: '/index.html', secure: true })).status, 200);
            for(const file of ['/key.pem', '/cert.pem', '/KEY.pem']){
                const res = await request(server.port, { path: file, secure: true });
                assert.equal(res.status, 404, file);
                assert.doesNotMatch(res.body, /PRIVATE KEY|CERTIFICATE/, file);
            }
        }
        finally {
            await stopServer(server);
        }
    });
});

describe('HSTS', function(){
    let root;
    before(function(){ root = makeProject(); });
    after(function(){ removeDir(root); });

    it('is only sent with an own certificate, never with the self signed one', async function(){
        const { cert } = await createCertificates();
        fs.writeFileSync(path.join(root, 'cert.pem'), cert.cert);
        fs.writeFileSync(path.join(root, 'key.pem'), cert.key);
        for(const [args, expected] of [[[], undefined], [['--cert', 'cert.pem', '--key', 'key.pem'], 'string']]){
            const server = await startServer(root, ['--prod', '--ssl'].concat(args));
            try {
                const header = (await request(server.port, { path: '/', headers: browser, secure: true })).headers['strict-transport-security'];
                assert.equal(expected ? typeof header : header, expected, args.join(' '));
            }
            finally {
                await stopServer(server);
            }
        }
    });
});

describe('public dot folders', function(){
    // The project itself is inside a dot folder.
    let base;
    let root;
    before(function(){
        base = fs.mkdtempSync(path.join(os.tmpdir(), 'dx-server-dot-'));
        root = path.join(base, '.workspace', 'app');
        const write = function(name, content){
            const file = path.join(root, 'www', name);
            fs.mkdirSync(path.dirname(file), { recursive: true });
            fs.writeFileSync(file, content);
        };
        write('index.html', '<html><body>home</body></html>');
        write('contact.html', '<html><body>contact</body></html>');
        write('404.html', '<html><body>nothing here</body></html>');
        write('.well-known/security.txt', 'Contact: mailto:security@example.com');
        write('.well-known/acme-challenge/token', 'challenge');
        write('.well-known/.private', 'secret');
        write('.hidden/file.txt', 'secret');
        write('.env', 'secret');
    });
    after(function(){ removeDir(base); });

    it('serves ".well-known", the fallback of a project inside a dot folder and never caches HTML pages', async function(){
        for(const mode of ['--prod', '--dev']){
            const server = await startServer(root, [mode]);
            try {
                assert.equal((await request(server.port, { path: '/.well-known/security.txt' })).body, 'Contact: mailto:security@example.com', mode);
                assert.equal((await request(server.port, { path: '/.well-known/acme-challenge/token', headers: browser })).body, 'challenge', mode);
                for(const hidden of ['/.env', '/.hidden/file.txt', '/.well-known/.private', '/.WELL-KNOWN/.private', '/.well-known/..%2f.env']){
                    const res = await request(server.port, { path: hidden });
                    assert.notEqual(res.status, 200, mode + ' ' + hidden);
                    assert.doesNotMatch(res.body, /secret/, mode + ' ' + hidden);
                }

                const missing = await request(server.port, { path: '/missing.png' });
                assert.equal(missing.status, 404);
                assert.match(missing.body, /nothing here/, mode);

                if(mode === '--prod'){
                    const page = await request(server.port, { path: '/contact.html', headers: browser });
                    assert.match(page.body, /contact/);
                    assert.equal(page.headers['cache-control'], 'no-cache');
                }
            }
            finally {
                await stopServer(server);
            }
        }
    });
});

describe('linked public folders', function(){
    it('serves a shared ".well-known" folder and a public folder linked after the start, never their hidden files', async function(){
        const base = fs.mkdtempSync(path.join(os.tmpdir(), 'dx-server-link-'));
        const root = path.join(base, 'site');
        const shared = path.join(base, 'shared', '.well-known');
        const output = path.join(root, '.output', 'public');
        fs.mkdirSync(path.join(shared, '.git'), { recursive: true });
        fs.mkdirSync(output, { recursive: true });
        fs.writeFileSync(path.join(shared, 'token'), 'challenge');
        fs.writeFileSync(path.join(shared, '.private'), 'secret');
        fs.writeFileSync(path.join(shared, '.git', 'config'), 'secret');
        fs.writeFileSync(path.join(output, 'app.js'), 'app');
        fs.writeFileSync(path.join(output, '.env'), 'secret');
        const server = await startServer(root, ['--prod']);
        try {
            // "junction" needs no privileges on Windows; other systems ignore it.
            fs.symlinkSync(shared, path.join(output, '.well-known'), 'junction');
            fs.symlinkSync(path.join(root, '.output'), path.join(output, 'up'), 'junction');
            fs.symlinkSync(output, path.join(root, 'www'), 'junction');
            assert.equal((await request(server.port, { path: '/app.js' })).body, 'app');
            assert.equal((await request(server.port, { path: '/.well-known/token' })).body, 'challenge');
            for(const hidden of ['/.env', '/.well-known/.private', '/.well-known/.git/config', '/up/public/.env']){
                const res = await request(server.port, { path: hidden });
                assert.equal(res.status, 404, hidden);
                assert.doesNotMatch(res.body, /secret/, hidden);
            }
        }
        finally {
            await stopServer(server);
            removeDir(base);
        }
    });
});

describe('protected files', function(){
    let root;
    let server;
    before(async function(){
        root = makeProject();
        server = await startServer(root, ['--dev']);
    });
    after(async function(){ await stopServer(server); removeDir(root); });

    it('a symlink inside the public folder does not expose the dx-server folder', async function(){
        fs.writeFileSync(path.join(root, 'dx-server', 'private.txt'), 'private');
        fs.symlinkSync(path.join(root, 'dx-server'), path.join(root, 'www', 'linked'), isWindows ? 'junction' : 'dir');
        const res = await request(server.port, { path: '/linked/private.txt' });
        assert.equal(res.status, 404);
        assert.doesNotMatch(res.body, /private/);
    });

    it('HTML files inside dot folders are not served (like the static handler)', async function(){
        fs.mkdirSync(path.join(root, 'www', '.cache'));
        fs.writeFileSync(path.join(root, 'www', '.cache', 'report.html'), '<html><body>report</body></html>');
        const res = await request(server.port, { path: '/.cache/report.html', headers: browser });
        assert.equal(res.status, 404);
        assert.doesNotMatch(res.body, /report/);
    });
});

describe('CORS of the internal endpoints', function(){
    let root;
    let server;
    before(async function(){
        root = makeProject();
        server = await startServer(root, ['--dev']);
    });
    after(async function(){ await stopServer(server); removeDir(root); });

    it('other letter case or trailing slashes do not reach the internal endpoints with CORS headers', async function(){
        for(const route of ['/DX-client.js', '/dx-client.js/', '/Dx-Client.js', '/DX-update?dx-token=x&dx-ip=x', '/dx-start-update/']){
            const res = await request(server.port, { path: route, headers: evil });
            assert.equal(res.headers['access-control-allow-origin'], undefined, route);
            assert.doesNotMatch(res.body, /dxToken/, route);
        }
    });

    it('--dev only lets local origins read its responses, without credentials', async function(){
        const read = function(origin, method){ return request(server.port, { method: method, path: '/big.txt', headers: { Origin: origin, 'Access-Control-Request-Method': 'DELETE' } }); };

        for(const origin of ['http://localhost:3000', 'http://app.localhost', 'http://127.0.0.1:5173', 'http://[::1]:5173']){
            const res = await read(origin);
            assert.equal(res.headers['access-control-allow-origin'], origin, origin);
            assert.equal(res.headers['access-control-allow-credentials'], undefined, origin);
        }
        // "null" is the origin of sandboxed frames, which any site can create.
        for(const origin of ['http://other.example', 'http://localhost.evil.example', 'null']){
            for(const method of ['GET', 'OPTIONS']){
                const res = await read(origin, method);
                assert.equal(res.headers['access-control-allow-origin'], undefined, method + ' ' + origin);
                assert.match(res.headers.vary, /Origin/);
            }
        }
    });

    it('--prod reflects any origin without credentials', async function(){
        const prod = await startServer(root, ['--prod']);
        try {
            const res = await request(prod.port, { path: '/big.txt', headers: { Origin: 'http://other.example' } });
            assert.equal(res.headers['access-control-allow-origin'], 'http://other.example');
            assert.equal(res.headers['access-control-allow-credentials'], undefined);
        }
        finally {
            await stopServer(prod);
        }
    });

    it('"--cors *" never allows credentials, an explicit list does', async function(){
        const any = await startServer(root, ['--dev', '--cors', '*']);
        const list = await startServer(root, ['--dev', '--cors', 'http://allowed.example']);
        try {
            const anyRes = await request(any.port, { path: '/big.txt', headers: { Origin: 'http://other.example' } });
            assert.equal(anyRes.headers['access-control-allow-credentials'], undefined);
            const listRes = await request(list.port, { path: '/big.txt', headers: { Origin: 'http://allowed.example' } });
            assert.equal(listRes.headers['access-control-allow-origin'], 'http://allowed.example');
            assert.equal(listRes.headers['access-control-allow-credentials'], 'true');
        }
        finally {
            await stopServer(any);
            await stopServer(list);
        }
    });
});

describe('"Host" header (DNS rebinding)', function(){
    let root;
    before(function(){ root = makeProject(); });
    after(function(){ removeDir(root); });

    const get = function(server, host, route){ return request(server.port, { path: route || '/big.txt', headers: Object.assign({ Host: host }, browser) }); };

    it('--dev rejects names of other sites in every route', async function(){
        const server = await startServer(root, ['--dev']);
        try {
            for(const route of ['/', '/big.txt', '/dx-client.js', '/dx-update']){
                const res = await get(server, 'evil.example:' + server.port, route);
                assert.equal(res.status, 403, route);
                assert.doesNotMatch(res.body, /home|lorem|dxToken/, route);
            }
            for(const host of ['localhost', 'app.localhost:8080', '127.0.0.1:' + server.port, '[::1]', '192.168.1.20', os.hostname()]){
                assert.equal((await get(server, host)).status, 200, host);
            }
            assert.match(server.output(), /--allow-host evil\.example/);
        }
        finally {
            await stopServer(server);
        }
    });

    it('"--allow-host" accepts a name, or a domain and its subdomains', async function(){
        const server = await startServer(root, ['--dev', '--allow-host', 'web', '--allow-host', '.app.test']);
        try {
            for(const [host, status] of [['web:8080', 200], ['app.test', 200], ['a.b.app.test', 200], ['notapp.test', 403], ['web.evil.example', 403]]){
                assert.equal((await get(server, host)).status, status, host);
            }
        }
        finally {
            await stopServer(server);
        }
    });

    it('an "--allow-host" that is not a host name exits with 1', async function(){
        const result = await runSafe(root, ['--allow-host', 'http://app.test']);
        assert.equal(result.status, 1, result.stdout + result.stderr);
        assert.match(result.stderr, /Invalid "--allow-host"/);
    });

    it('--prod accepts any name', async function(){
        const server = await startServer(root, ['--prod']);
        try {
            assert.equal((await get(server, 'shop.example')).status, 200);
        }
        finally {
            await stopServer(server);
        }
    });
});

describe('entry point unavailable', function(){
    let root;
    before(function(){
        root = makeProject();
        fs.rmSync(path.join(root, 'www', 'index.html'));
    });
    after(function(){ removeDir(root); });

    it('--prod answers with the fallback: no paths, no token, no scripts', async function(){
        const server = await startServer(root, ['--prod']);
        try {
            const res = await request(server.port, { path: '/', headers: browser });
            assert.equal(res.status, 404);
            assert.ok(!res.body.includes(root), 'the server path is exposed');
            assert.doesNotMatch(res.body, /dxToken|<script/);
        }
        finally {
            await stopServer(server);
        }
    });

    it('--dev shows the connecting page only to the same origin and without absolute paths', async function(){
        const server = await startServer(root, ['--dev']);
        try {
            const res = await request(server.port, { path: '/', headers: Object.assign({}, browser, evil) });
            assert.equal(res.status, 404);
            assert.equal(res.headers['access-control-allow-origin'], undefined);
            assert.match(res.body, /dxToken/);
            assert.ok(!res.body.includes(root), 'the server path is exposed');
        }
        finally {
            await stopServer(server);
        }
    });
});

describe('/dx-lang', function(){
    let root;
    let server;
    before(async function(){
        root = makeProject();
        server = await startServer(root, ['--dev']);
    });
    after(async function(){ await stopServer(server); removeDir(root); });

    const post = function(port, body, options){
        return request(port, Object.assign({ method: 'POST', path: '/dx-lang', body: JSON.stringify(body) }, options, { headers: Object.assign({ 'Content-Type': 'application/json' }, (options || {}).headers) }));
    };

    it('rejects malformed IPv6 "Host" headers', async function(){
        for(const host of ['[127.0.0.12', '[::1].evil.example', '[::1]x', '::1']){
            const res = await post(server.port, { dir: 'en', code: 'nav', keys: { a: '1' } }, { headers: { Host: host } });
            assert.equal(res.status, 403, host);
        }
        const valid = await post(server.port, { dir: 'en', code: 'nav', keys: { a: '1' } }, { headers: { Host: '[::1]:' + server.port } });
        assert.equal(valid.status, 200);
    });

    it('keeps the formatting of the existing file', async function(){
        const file = path.join(root, 'lang', 'en', 'pretty.json');
        fs.writeFileSync(file, JSON.stringify({ a: '1' }, null, 4) + '\n');
        assert.equal((await post(server.port, { dir: 'en', code: 'pretty', keys: { a: '1', b: '2' } })).status, 200);
        assert.equal(fs.readFileSync(file, 'utf8'), JSON.stringify({ a: '1', b: '2' }, null, 4) + '\n');
    });

    it('never removes keys, at any depth', async function(){
        const file = path.join(root, 'lang', 'en', 'nested.json');
        const original = JSON.stringify({ home: { title: 'Hi', links: ['a', 'b'] }, bye: 'Bye' });
        fs.writeFileSync(file, original);

        for(const keys of [
            { home: {}, bye: 'Bye' },
            { home: 'Hi', bye: 'Bye' },
            { home: { title: 'Hi' }, bye: 'Bye' },
            { home: { title: 'Hi', links: ['a'] }, bye: 'Bye' },
            { home: { title: 'Hi', links: { 0: 'a', 1: 'b' } }, bye: 'Bye' }
        ]){
            const res = await post(server.port, { dir: 'en', code: 'nested', keys });
            assert.equal(res.status, 400, JSON.stringify(keys));
            assert.equal(fs.readFileSync(file, 'utf8'), original);
        }
        assert.match(server.output(), /Missing keys: 2 \(home\.title, home\.links\)/);

        // Editing and adding keys, also turning a text into a group of keys.
        const edited = { home: { title: 'Hello', links: ['a', 'b', 'c'], extra: 'x' }, bye: { short: 'Bye' } };
        assert.equal((await post(server.port, { dir: 'en', code: 'nested', keys: edited })).status, 200);
        assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), edited);
    });

    it('accepts a file that starts with a byte order mark, and keeps it', async function(){
        const file = path.join(root, 'lang', 'en', 'bom.json');
        fs.writeFileSync(file, '\uFEFF{\n  "a": "1"\n}\n');
        assert.equal((await post(server.port, { dir: 'en', code: 'bom', keys: { a: '1', b: '2' } })).status, 200);
        assert.equal(fs.readFileSync(file, 'utf8'), '\uFEFF{\n  "a": "1",\n  "b": "2"\n}\n');
    });

    it('rejects paths as "dir" or "code" instead of saving in another folder', async function(){
        for(const [dir, code] of [['es/admin', 'menu'], ['es\\admin', 'menu'], ['en', 'a/menu'], ['../en', 'menu']]){
            assert.equal((await post(server.port, { dir, code, keys: { a: '1' } })).status, 400, dir + ' ' + code);
        }
        for(const folder of ['admin', 'es', 'a']){ assert.equal(fs.existsSync(path.join(root, 'lang', folder)), false, folder); }
        assert.equal(fs.existsSync(path.join(root, 'lang', 'en', 'menu.json')), false);
    });

    it('new files are written with 2 spaces and a final new line', async function(){
        assert.equal((await post(server.port, { dir: 'fr', code: 'nav', keys: { a: '1' } })).status, 200);
        assert.equal(fs.readFileSync(path.join(root, 'lang', 'fr', 'nav.json'), 'utf8'), '{\n  "a": "1"\n}\n');
    });

    it('serializes concurrent saves of the same file from two instances', async function(){
        const first = await startServer(root, ['--dev']);
        const second = await startServer(root, ['--dev']);
        try {
            const [savedFirst, savedSecond] = await Promise.all([
                post(first.port, { dir: 'en', code: 'concurrent', keys: { a: '1' } }),
                post(second.port, { dir: 'en', code: 'concurrent', keys: { b: '2' } })
            ]);
            assert.deepEqual([savedFirst.status, savedSecond.status].sort(), [200, 400]);
            const saved = JSON.parse(fs.readFileSync(path.join(root, 'lang', 'en', 'concurrent.json'), 'utf8'));
            assert.deepEqual(Object.keys(saved), savedFirst.status === 200 ? ['a'] : ['b']);
            assert.equal(fs.readdirSync(path.join(root, 'lang', 'en')).some(function(name){ return name.endsWith('.lock'); }), false);
        }
        finally {
            await stopServer(first);
            await stopServer(second);
        }
    });

    it('rejects forwarded requests by default and keeps direct local writes available', async function(){
        const body = { dir: 'en', code: 'forwarding', keys: { a: '1' } };
        assert.equal((await post(server.port, body, { headers: { Forwarded: 'for=192.0.2.1' } })).status, 403);
        assert.equal((await post(server.port, body)).status, 200);
        assert.equal((await post(server.port, body, { headers: { Origin: 'https://127.0.0.1:' + server.port } })).status, 403);
    });

    for(const [options, localStatus, forwardedStatus] of [
        [['--lang-allow-from', '127.0.0.0/8'], 200, 200],
        [['--lang-allow-from', '192.0.2.0/24'], 403, 403],
        [['--lang-reject-proxy'], 200, 403],
        [['--no-lang'], 404, 404]
    ]){
        it(options.join(' ') + ' applies to the translation endpoint', async function(){
            const explicit = await startServer(root, ['--dev', '--network', '0.0.0.0'].concat(options));
            try {
                const body = { dir: 'en', code: 'lang-policy', keys: { a: '1' } };
                const Origin = 'http://127.0.0.1:' + explicit.port;
                assert.equal((await post(explicit.port, body, { headers: { Origin } })).status, localStatus);
                assert.equal((await post(explicit.port, body, { headers: { Origin, 'X-Forwarded-For': '192.0.2.1' } })).status, forwardedStatus);
            }
            finally {
                await stopServer(explicit);
            }
        });
    }

    const lan = lanIPv4();
    it('another machine of the network cannot reach --dev unless "--network" binds a network address', { skip: !lan && 'no IPv4 network address' }, async function(){
        const forged = function(port){ return { host: lan, headers: { Host: lan + ':' + port, Origin: 'http://' + lan + ':' + port } }; };
        const byDefault = await startServer(root, ['--dev'], { network: false });
        try {
            assert.equal(await canConnect(byDefault.port, lan), false, 'the default --dev binding is reachable from the network');
        }
        finally {
            await stopServer(byDefault);
        }

        const explicit = await startServer(root, ['--dev', '--network', lan]);
        try {
            const res = await post(explicit.port, { dir: 'en', code: 'lan', keys: { a: '1' } }, forged(explicit.port));
            assert.equal(res.status, 200);
        }
        finally {
            await stopServer(explicit);
        }
    });
});

describe('self signed certificates', function(){
    let root;
    before(function(){ root = makeProject(); });
    after(function(){ removeDir(root); });

    const certsFolder = function(){ return path.join(root, 'dx-server', 'self-signed-certificates'); };
    const read = function(name){ return fs.readFileSync(path.join(certsFolder(), name), 'utf8'); };

    it('private keys are only readable by the owner', { skip: isWindows && 'POSIX permissions' }, async function(){
        const server = await startServer(root, ['--dev', '--ssl']);
        await stopServer(server);
        for(const key of ['cert.key', 'ca.key']){
            assert.equal(fs.statSync(path.join(certsFolder(), key)).mode & 0o077, 0, key);
        }
    });

    it('renewing the server certificate keeps the local CA that the user trusted', async function(){
        let server = await startServer(root, ['--dev', '--ssl']);
        await stopServer(server);
        const ca = read('ca.crt');

        // A server certificate signed by the same CA that expires tomorrow: it must be renewed with the same CA.
        const mkcert = require('mkcert');
        const expiring = await mkcert.createCert({ domains: ['localhost', '127.0.0.1', '::1'], validity: 1, ca: { cert: ca, key: read('ca.key') } });
        fs.writeFileSync(path.join(certsFolder(), 'cert.crt'), expiring.cert);
        fs.writeFileSync(path.join(certsFolder(), 'cert.key'), expiring.key);

        server = await startServer(root, ['--dev', '--ssl']);
        await stopServer(server);

        assert.equal(read('ca.crt'), ca);
        const renewed = new crypto.X509Certificate(read('cert.crt'));
        assert.ok(renewed.checkIssued(new crypto.X509Certificate(ca)), 'not issued by the kept CA');
        assert.ok(renewed.verify(new crypto.X509Certificate(ca).publicKey), 'not signed by the kept CA');
        assert.ok(new Date(renewed.validTo).getTime() - Date.now() > 300 * 24 * 60 * 60 * 1000, 'not renewed');
    });

    const lan = lanIPv4();
    it('the certificate covers the network address when the server is reachable from the network', { skip: !lan && 'no IPv4 network address' }, async function(){
        const server = await startServer(root, ['--dev', '--ssl', '--network', lan]);
        await stopServer(server);
        assert.ok(new crypto.X509Certificate(read('cert.crt')).checkIP(lan), 'the certificate does not cover ' + lan);
    });
});
