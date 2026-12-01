'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { isInside, isPortableFileName, hasDotSegment } = require('../../lib/paths');
const { escapeHTML, correctNumberValue, jsonFormatOf, formatJSON } = require('../../lib/utils');
const { isLoopbackAddress, hostnameFromHostHeader, isSameOriginRequest, peerAllowlist, requestAcceptsHTMLDocument, isInternalPath, isActiveInternalRoute } = require('../../lib/request-trust');
const { analyzeChunks } = require('../../lib/ingest');
const { endsWithWordCharacter } = require('../../lib/ingestion');
const { splitCommand } = require('../../lib/command');
const { compileKeyword, splitKeywords } = require('../../lib/keywords');
const { withFileLock } = require('../../lib/file-lock');
const { readBuildStatus, writeBuildStatus } = require('../../lib/build-state');
const { createFiles } = require('../../lib/files');
const { killProcessTree } = require('../../lib/watch-command');

describe('lib/command', function(){
    it('splitCommand keeps quoted parts anywhere in an argument', function(){
        assert.deepEqual(splitCommand('node build.js --name \'a b\''), ['node', 'build.js', '--name', 'a b']);
        assert.deepEqual(splitCommand('esbuild --define:ENV="production build" --out=\'my dir/app.js\''), ['esbuild', '--define:ENV=production build', '--out=my dir/app.js']);
        assert.deepEqual(splitCommand('node -e "console.log(\\"hi\\")"'), ['node', '-e', 'console.log("hi")']);
        assert.deepEqual(splitCommand('C:\\tools\\bin\\run.exe "C:\\Program Files\\x"'), ['C:\\tools\\bin\\run.exe', 'C:\\Program Files\\x']);
        assert.deepEqual(splitCommand('echo "" end'), ['echo', '', 'end']);
        assert.deepEqual(splitCommand('say "unclosed quote'), ['say', '"unclosed', 'quote']);
        assert.deepEqual(splitCommand('  '), []);
    });
});

describe('lib/keywords', function(){
    it('splitKeywords does not split commas inside {}, () or []', function(){
        assert.deepEqual(splitKeywords('ERROR, bundle generation failed'), ['ERROR', 'bundle generation failed']);
        assert.deepEqual(splitKeywords('\\d{2,4}, error.{1,30}fatal'), ['\\d{2,4}', 'error.{1,30}fatal']);
        assert.deepEqual(splitKeywords('(a|b,c), [,;]x, a\\,b'), ['(a|b,c)', '[,;]x', 'a,b']);
        assert.deepEqual(splitKeywords(' ,a,, b ,'), ['a', 'b']);
        assert.deepEqual(splitKeywords('(unbalanced, x'), ['(unbalanced', 'x']);
        assert.deepEqual(splitKeywords('/a,b/i, /[/,]x/u, /a\\/b,m/, boom'), ['/a,b/i', '/[/,]x/u', '/a\\/b,m/', 'boom']);
        assert.deepEqual(splitKeywords('(invalid, /a,b/i'), ['(invalid', '/a,b/i']);
        assert.deepEqual(splitKeywords('code.{2,4}done, (incomplete'), ['code.{2,4}done', '(incomplete']);
    });
});
const { addressConflicts, parseLsofOutput, parseWindowsNetstat, parseSSOutput } = require('../../lib/port');
const { clientKey } = require('../../lib/request-trust');
const { limitToBytes } = require('../../lib/ingestion');
const { certificateDomains } = require('../../lib/ssl');
const client = require('../../lib/client');

describe('lib/client', function(){
    it('jsLiteral escapes quotes, backslashes, new lines, line separators and "<"', function(){
        const value = 'a\'b\\c\nd<e>f' + String.fromCharCode(0x2028);
        const literal = client.jsLiteral(value);
        assert.doesNotMatch(literal.slice(1, -1), /['\n<>]/);
        assert.ok(!literal.includes(String.fromCharCode(0x2028)));
        assert.equal(new Function('return ' + literal)(), value);
        assert.equal(client.jsLiteral(30000), '30000');
    });

    it('injectClientScript puts the script in <head>, before the scripts of the page', function(){
        assert.match(client.injectClientScript('<!DOCTYPE html><html><HEAD lang="x"><script>a()</script></HEAD></html>'), /<HEAD lang="x">\n<!--DX Client Injected Script -->\n<script src="\/dx-client\.js"><\/script>\n<script>a\(\)/);
        assert.match(client.injectClientScript('<!DOCTYPE html><html><body>x</body></html>'), /^<!DOCTYPE html><html>\n<!--DX Client/);
        assert.match(client.injectClientScript('<!doctype html><p>x'), /^<!doctype html>\n<!--DX Client/);
        assert.match(client.injectClientScript('<p>x</p>'), /^\n<!--DX Client[\s\S]*<p>x<\/p>$/);
        assert.equal(client.identifyPositionToInjectClient('<header>x</header>'), -1);
        const commented = '<!doctype html><!-- old <head> marker --><html><head><title>x</title></head></html>';
        const injected = client.injectClientScript(commented);
        assert.ok(injected.indexOf('<html><head>') < injected.indexOf('DX Client Injected Script'));
        assert.ok(injected.indexOf('DX Client Injected Script') < injected.indexOf('<title>'));
    });

    it('the served scripts are valid JavaScript with every value replaced', function(){
        const ctx = { token: 'abcdef', frontendModeON: true, DXServerClientFetchTimeout: 1234 };
        const script = client.devModeScript(ctx, 'localhost');
        assert.doesNotThrow(function(){ new Function(script); });
        assert.doesNotMatch(script, /DX_[A-Z]/);
        assert.match(script, /var dxToken = '[^']+', dxIP = '[^']+';/);
        assert.match(script, /1234/);

        const page = client.connectingPage(ctx, 'localhost', 'waiting');
        const inline = /<script>([\s\S]*)<\/script>/.exec(page)[1];
        assert.doesNotThrow(function(){ new Function(inline); });
        assert.doesNotMatch(inline, /DX_[A-Z]/);
    });
});

describe('lib/request-trust clientKey', function(){
    it('the same client always gets the same key', function(){
        for(const ip of ['127.0.0.1', '::1', '::ffff:127.0.0.1', 'localhost', '', undefined]){ assert.equal(clientKey(ip), 'localhost', String(ip)); }
        assert.equal(clientKey('::ffff:192.168.1.5'), '192.168.1.5');
        assert.equal(clientKey('fe80::1'), 'fe80::1');
        assert.equal(clientKey('__proto__'), '__proto__');
    });
});

describe('lib/ingestion limitToBytes', function(){
    it('keeps the last bytes (UTF-8) without starting in half a character', function(){
        assert.equal(limitToBytes('abc', 10), 'abc');
        assert.equal(limitToBytes('abcdef', 3), 'def');
        const text = 'ñ'.repeat(10); // 2 bytes each.
        const limited = limitToBytes(text, 5);
        assert.ok(Buffer.byteLength(limited) <= 5);
        assert.equal(limited, 'ññ');
    });
});

describe('lib/ssl certificateDomains', function(){
    it('only loopback names when the server is not reachable from the network', function(){
        assert.deepEqual(certificateDomains('127.0.0.1'), ['localhost', '127.0.0.1', '::1']);
        assert.ok(certificateDomains('192.168.77.5').includes('192.168.77.5'));
    });
});
const { ClientRegistry } = require('../../lib/client-registry');

describe('lib/port', function(){
    it('parseWindowsNetstat only takes sockets listening on exactly the port (any language)', function(){
        const output = [
            '  Proto  Dirección local          Dirección remota        Estado           PID',
            '  TCP    0.0.0.0:80             0.0.0.0:0              ESCUCHANDO       100',
            '  TCP    [::]:80                [::]:0                 LISTENING        101',
            '  TCP    0.0.0.0:8080           0.0.0.0:0              LISTENING        200',
            '  TCP    127.0.0.1:8000         0.0.0.0:0              LISTENING        201',
            '  TCP    192.168.1.5:80         10.0.0.2:51000         ESTABLISHED      300',
            '  TCP    192.168.1.5:51000      10.0.0.2:80            TIME_WAIT        0',
            '  UDP    0.0.0.0:80             *:*                                     400'
        ].join('\r\n');
        assert.deepEqual(parseWindowsNetstat(output, 80), [100, 101]);
        assert.deepEqual(parseWindowsNetstat(output, 8080), [200]);
        assert.deepEqual(parseWindowsNetstat(output, 8), []);
        assert.deepEqual(parseWindowsNetstat(output, 80, '127.0.0.1'), [100, 101]);
        assert.deepEqual(parseWindowsNetstat(output, 80, '10.0.0.9'), [100, 101]);
    });

    it('parseSSOutput reads the PIDs of "ss -ltnp" and filters the bound address', function(){
        const output = 'LISTEN 0 511 *:3000 *:* users:(("node",pid=1234,fd=20),("node",pid=1235,fd=20))';
        assert.deepEqual(parseSSOutput(output), [1234, 1235]);
        assert.deepEqual(parseSSOutput(output, '192.0.2.10'), [1234, 1235]);
        const loopback = 'LISTEN 0 511 127.0.0.1:3000 0.0.0.0:* users:(("node",pid=42,fd=20))';
        assert.deepEqual(parseSSOutput(loopback, '127.0.0.1'), [42]);
        assert.deepEqual(parseSSOutput(loopback, '192.0.2.10'), []);
    });

    it('parseLsofOutput keeps only listeners on the requested address', function(){
        const output = ['p10', 'n127.0.0.1:3000', 'p11', 'n0.0.0.0:3000', 'p12', 'n192.0.2.5:3000'].join('\n');
        assert.deepEqual(parseLsofOutput(output, '127.0.0.1'), [10, 11]);
        assert.deepEqual(parseLsofOutput(output, '192.0.2.5'), [11, 12]);
        assert.deepEqual(parseLsofOutput(output, '10.0.0.1'), [11]);
        assert.equal(addressConflicts('[::]:3000', '127.0.0.1'), true);
        assert.equal(addressConflicts('127.0.0.1:3000', '192.0.2.5'), false);
        assert.equal(addressConflicts('0.0.0.0:3000', '192.0.2.5'), true);
        assert.equal(addressConflicts('0.0.0.0:3000', 'fe80::5'), false);
    });

    it('a loopback server conflicts with every listener that "localhost" reaches', function(){
        const { probedAddresses } = require('../../lib/port');
        for(const local of ['127.0.0.1:3000', '[::1]:3000', '0.0.0.0:3000', '[::]:3000', '*:3000']){
            assert.equal(addressConflicts(local, '127.0.0.1'), true, local + ' / 127.0.0.1');
            assert.equal(addressConflicts(local, '::1'), true, local + ' / ::1');
        }
        assert.equal(addressConflicts('192.0.2.5:3000', '127.0.0.1'), false);
        assert.equal(addressConflicts('127.0.0.5:3000', '127.0.0.1'), false);

        // The wildcards are probed where a specific address can be bound next to them (not on Linux).
        const loopbackProbes = probedAddresses('127.0.0.1');
        assert.deepEqual(loopbackProbes.slice(0, 2), ['127.0.0.1', '::1']);
        assert.equal(loopbackProbes.includes('::'), process.platform !== 'linux');
        assert.deepEqual(probedAddresses('::'), ['::', '0.0.0.0', '127.0.0.1']);
        assert.deepEqual(probedAddresses('192.0.2.5'), ['192.0.2.5']);
    });
});

describe('lib/client-registry', function(){
    it('never rejects a client: the least recently seen one is forgotten', function(){
        const registry = new ClientRegistry(3);
        for(const ip of ['a', 'b', 'c']){ assert.equal(registry.touch(ip), null); }
        registry.touch('a'); // "a" is seen again: "b" is now the oldest one.
        assert.equal(registry.touch('d'), 'b');
        assert.equal(registry.has('b'), false);
        assert.equal(registry.size, 3);
    });

    it('keeps the protected clients (open live-reload streams) while there are others', function(){
        const registry = new ClientRegistry(2, function(ip){ return ip === 'localhost'; });
        registry.touch('localhost');
        registry.touch('a');
        assert.equal(registry.touch('b'), 'a');
        assert.equal(registry.has('localhost'), true);
    });

    it('counts the attempts and accepts any key ("__proto__")', function(){
        const registry = new ClientRegistry(5);
        registry.touch('__proto__');
        registry.addAttempt('__proto__');
        assert.equal(registry.attempts('__proto__'), 1);
        assert.equal(Object.prototype.polluted, undefined);
        assert.equal(registry.attempts('unknown'), 0);
    });
});

describe('lib/paths', function(){
    it('isInside compares whole path segments', function(){
        const base = path.resolve('/srv/www');
        assert.equal(isInside(base, path.join(base, 'a', 'b.html')), true);
        assert.equal(isInside(base, base), true);
        assert.equal(isInside(base, path.resolve('/srv/www-secret/a.html')), false);
        assert.equal(isInside(base, path.resolve('/srv')), false);
    });

    it('isPortableFileName rejects names that are not valid on every OS', function(){
        for(const name of ['en', 'nav', 'pt-BR', 'a.b']){ assert.equal(isPortableFileName(name), true, name); }
        for(const name of ['', '.', '..', 'con', 'NUL.json', 'a|b', '<b>', 'nav.', 'nav ', 'a/b', 'a\\b', 'x'.repeat(201)]){ assert.equal(isPortableFileName(name), false, name); }
    });

    it('hasDotSegment detects dotfiles and dotfolders', function(){
        assert.equal(hasDotSegment('/.git/config'), true);
        assert.equal(hasDotSegment('/.cache/report.html'), true);
        assert.equal(hasDotSegment('/a/.env'), true);
        assert.equal(hasDotSegment('/about.html'), false);
        assert.equal(hasDotSegment('/../www-secret/a.html'), false);
    });
});

describe('lib/utils', function(){
    it('escapeHTML escapes the HTML special characters', function(){
        assert.equal(escapeHTML('<a href="x">\'&\'</a>'), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
    });

    it('correctNumberValue keeps values inside the range and uses the default otherwise', function(){
        assert.equal(correctNumberValue(10, 1, 100, 5), 10);
        assert.equal(correctNumberValue(0, 1, 100, 5), 5);
        assert.equal(correctNumberValue(NaN, 1, 100, 5), 5);
        assert.equal(correctNumberValue(101, 1, 100, 5), 5);
    });

    it('formatJSON keeps the indentation, line endings and final new line of the original text', function(){
        assert.equal(formatJSON({ a: 1 }, jsonFormatOf('{"a":0}')), '{"a":1}');
        assert.equal(formatJSON({ a: 1 }, jsonFormatOf('{\n    "a": 0\n}\n')), '{\n    "a": 1\n}\n');
        assert.equal(formatJSON({ a: 1 }, jsonFormatOf('{\r\n\t"a": 0\r\n}')), '{\r\n\t"a": 1\r\n}');
        assert.equal(formatJSON({ a: 1 }, jsonFormatOf('')), '{\n  "a": 1\n}\n');
    });
});

describe('lib/request-trust', function(){
    it('isLoopbackAddress accepts IPv4, IPv6 and IPv4-mapped loopback addresses', function(){
        for(const address of ['localhost', '::1', '127.0.0.1', '127.1.2.3', '::ffff:127.0.0.1']){ assert.equal(isLoopbackAddress(address), true, address); }
        for(const address of ['192.168.1.10', '::ffff:192.168.1.10', '::', '0.0.0.0', 'evil.localhost']){ assert.equal(isLoopbackAddress(address), false, address); }
    });

    it('isSameOriginRequest compares the Origin with the Host and honors Sec-Fetch-Site', function(){
        assert.equal(isSameOriginRequest({ headers: { host: 'localhost:8080' } }), true);
        assert.equal(isSameOriginRequest({ headers: { host: 'localhost:8080', origin: 'http://localhost:8080' } }), true);
        assert.equal(isSameOriginRequest({ headers: { host: 'localhost:8080', origin: 'http://evil.example' } }), false);
        assert.equal(isSameOriginRequest({ headers: { host: 'localhost:8080', 'sec-fetch-site': 'cross-site' } }), false);
        assert.equal(isSameOriginRequest({ headers: { host: 'localhost:8080', origin: 'not a url' } }), false);
    });

    it('checks IPv4 and IPv6 peer ranges, including IPv4-mapped sockets', function(){
        const allowed = peerAllowlist(['192.0.2.0/24', '2001:db8::/32']);
        assert.equal(allowed('::ffff:192.0.2.1'), true);
        assert.equal(allowed('2001:db8::123'), true);
        assert.equal(allowed('::1'), false);
        assert.throws(function(){ peerAllowlist(['192.0.2.0/33']); }, /--lang-allow-from/);
    });

    it('hostnameFromHostHeader only accepts well-formed "Host" headers', function(){
        assert.equal(hostnameFromHostHeader('LocalHost:8080'), 'localhost');
        assert.equal(hostnameFromHostHeader('127.0.0.1'), '127.0.0.1');
        assert.equal(hostnameFromHostHeader('[::1]:8080'), '::1');
        assert.equal(hostnameFromHostHeader('[::1]'), '::1');
        for(const host of ['[127.0.0.12', '[::1].evil.example', '[::1]x', '::1', '[evil.example]', 'a b', '', undefined]){
            assert.equal(hostnameFromHostHeader(host), '', String(host));
        }
    });

    it('isInternalPath matches the internal endpoints like the router (any letter case, trailing slashes)', function(){
        const endpoints = ['/dx-client.js', '/dx-update'];
        for(const route of ['/dx-client.js', '/DX-client.js', '/dx-client.js/', '/DX-UPDATE//']){ assert.equal(isInternalPath(route, endpoints), true, route); }
        for(const route of ['/dx-panel', '/dx-icon.svg', '/', '/app/dx-client.js']){ assert.equal(isInternalPath(route, endpoints), false, route); }
    });

    it('isActiveInternalRoute only skips the routes registered for the mode and method', function(){
        const dev = { devModeON: true, langEnabled: true };
        const devNoLang = { devModeON: true, langEnabled: false };
        const prod = { devModeON: false, langEnabled: false };
        for(const method of ['GET', 'HEAD']){
            assert.equal(isActiveInternalRoute(dev, method, '/dx-update'), true);
            assert.equal(isActiveInternalRoute(dev, method, '/dx-start-update'), true);
            assert.equal(isActiveInternalRoute(dev, method, '/dx-client.js'), true);
            assert.equal(isActiveInternalRoute(prod, method, '/dx-client.js'), true);
        }
        assert.equal(isActiveInternalRoute(dev, 'POST', '/dx-lang'), true);
        assert.equal(isActiveInternalRoute(dev, 'GET', '/dx-lang'), false);
        assert.equal(isActiveInternalRoute(devNoLang, 'POST', '/dx-lang'), false);
        assert.equal(isActiveInternalRoute(prod, 'GET', '/dx-update'), false);
        assert.equal(isActiveInternalRoute(prod, 'POST', '/dx-client.js'), false);
        // The router is case-sensitive and strict: these are not the internal routes.
        assert.equal(isActiveInternalRoute(dev, 'GET', '/DX-client.js'), false);
        assert.equal(isActiveInternalRoute(dev, 'GET', '/dx-client.js/'), false);
    });

    it('requestAcceptsHTMLDocument only accepts explicit HTML documents', function(){
        assert.equal(requestAcceptsHTMLDocument({ headers: { accept: 'text/html,*/*' } }), true);
        assert.equal(requestAcceptsHTMLDocument({ headers: { accept: '*/*' } }), false);
        assert.equal(requestAcceptsHTMLDocument({ headers: {} }), false);
        assert.equal(requestAcceptsHTMLDocument({ headers: { accept: 'text/html;q=0, application/json' } }), false);
        assert.equal(requestAcceptsHTMLDocument({ headers: { accept: 'text/html;q=0.5' } }), true);
    });
});

describe('lib/ingest', function(){
    it('analyzeChunks finds error and confirm keywords (case-insensitive)', function(){
        const errors = [compileKeyword('ERROR', 'build')];
        const confirmations = [compileKeyword('compiled successfully', 'build')];
        assert.deepEqual(analyzeChunks('ERROR in ./src/main.js', 0, errors, []), { error: 'ERROR', confirm: false, errorLine: 'ERROR in ./src/main.js' });
        assert.deepEqual(analyzeChunks('compiled successfully', 0, errors, confirmations), { error: false, confirm: 'compiled successfully', errorLine: '' });
    });

    it('analyzeChunks ignores matches that end inside the already analyzed tail', function(){
        assert.deepEqual(analyzeChunks('ERROR then fine', 6, [compileKeyword('ERROR', 'build')], []), { error: false, confirm: false, errorLine: '' });
    });

    it('invalid regular expressions are searched as literal text', function(){
        const { compileCliRules } = require('../../lib/build-rules');
        const warnings = [];
        const errors = compileCliRules('(x', 'build', function(keyword, message){ warnings.push([keyword, message]); });
        assert.equal(warnings.length, 1);
        assert.deepEqual(analyzeChunks('failed (x', 0, errors, []), { error: '(x', confirm: false, errorLine: 'failed (x' });
    });

    it('the error detail is its output line, cut around the match when it is very long', function(){
        const errors = [compileKeyword('\\bERROR\\b', 'build')];
        const output = 'Compiling...\r\n✘ [ERROR] Could not resolve "./missing"\r\n\tsrc/main.ts:1:7:\n';
        assert.equal(analyzeChunks(output, 0, errors, [], true).errorLine, '✘ [ERROR] Could not resolve "./missing"');
        assert.equal(analyzeChunks('Building 10%\rBuilding 90%\rERROR boom\n', 0, errors, [], true).errorLine, 'ERROR boom');

        const minified = 'x'.repeat(5000) + ' ERROR here ' + 'y'.repeat(5000);
        const line = analyzeChunks(minified, 0, errors, [], true).errorLine;
        assert.match(line, /^… x+ ERROR here y+ …$/);
        assert.ok(line.length <= 304, String(line.length));
    });

    it('stripAnsi and the stream filter remove escape sequences, also when a chunk splits them', function(){
        const { stripAnsi, createAnsiFilter } = require('../../lib/ingest');
        assert.equal(stripAnsi('\u001b[31m\u001b[1mERROR\u001b[22m\u001b[39m in \u001b]8;;https://x.test\u0007app.ts\u001b]8;;\u0007\u001b(B'), 'ERROR in app.ts');

        const filter = createAnsiFilter();
        assert.equal(filter.push('a \u001b[31mERROR\u001b[3'), 'a ERROR');
        assert.equal(filter.push('9m in x \u001b]8;;https://x.'), ' in x ');
        assert.equal(filter.push('test\u0007link\u001b]8;;\u0007 \u001b'), 'link ');
        assert.equal(filter.push('[0mdone'), 'done');
        assert.equal(filter.push('\u001b[3'), '');
        filter.flush();
        assert.equal(filter.push('plain'), 'plain');

        // "\bERROR\b" finds a colored ERROR once the sequences are removed.
        const errors = [compileKeyword('\\bERROR\\b', 'build')];
        assert.equal(analyzeChunks('\u001b[31mERROR\u001b[39m in x\n', 0, errors, []).error, false);
        assert.equal(analyzeChunks(stripAnsi('\u001b[31mERROR\u001b[39m in x\n'), 0, errors, []).errorLine, 'ERROR in x');
    });

    it('uses explicit flags and advances past empty Unicode matches', function(){
        const errors = [compileKeyword('/(?=.)|FAIL/u', 'build')];
        assert.equal(analyzeChunks('😀 fail', 0, errors, []).error, false);
        const exact = [compileKeyword('/FAIL/', 'build')];
        assert.equal(analyzeChunks('fail', 0, exact, []).error, false);
        for(let attempt = 0; attempt < 2; attempt++){
            assert.equal(analyzeChunks('FAIL', 0, exact, []).error, '/FAIL/');
        }
    });

    it('does not treat a match at a live chunk boundary as a complete token', function(){
        const errors = [compileKeyword('\\bERROR\\b', 'build')];
        assert.equal(analyzeChunks('Found 0 error', 0, errors, [], false).error, false);
        assert.equal(analyzeChunks('Found 0 errors.', 0, errors, [], true).error, false);
        assert.equal(analyzeChunks('ERROR', 0, errors, [], false).error, false);
        assert.equal(analyzeChunks('ERROR', 0, errors, [], true).error, '\\bERROR\\b');
    });

    it('endsWithWordCharacter keeps a token open only after a word character', function(){
        for(const text of ['error', 'ERROR', 'ñ', '1', '_', 'bundle generation failed']){ assert.equal(endsWithWordCharacter(text), true, text); }
        for(const text of ['', 'error.', 'error ', 'error\n', 'error)', 'error:', '¡']){ assert.equal(endsWithWordCharacter(text), false, text); }
    });
});

describe('lib/file-lock', function(){
    it('serializes the executions that share a lock and removes the lock file', async function(){
        const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'dx-server-lock-'));
        const lockPath = path.join(folder, 'shared.lock');
        let active = 0;
        let maximum = 0;
        const run = function(){
            return withFileLock(lockPath, { timeout: 2000, stale: 5000 }, async function(){
                active++;
                maximum = Math.max(maximum, active);
                await new Promise(function(resolve){ setTimeout(resolve, 40); });
                active--;
            });
        };
        try {
            await Promise.all([run(), run(), run()]);
            assert.equal(maximum, 1);
            assert.equal(fs.existsSync(lockPath), false);
        }
        finally {
            fs.rmSync(folder, { recursive: true, force: true });
        }
    });

    it('rejects when the lock is held and removes a lock left by a dead process', async function(){
        const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'dx-server-lock-'));
        const lockPath = path.join(folder, 'shared.lock');
        try {
            fs.writeFileSync(lockPath, 'alive');
            await assert.rejects(withFileLock(lockPath, { timeout: 100, stale: 5000 }, async function(){}), { code: 'ELOCKED' });
            assert.equal(fs.existsSync(lockPath), true);

            const old = new Date(Date.now() - 20000);
            fs.utimesSync(lockPath, old, old);
            assert.equal(await withFileLock(lockPath, { timeout: 500, stale: 1000 }, async function(){ return true; }), true);
            assert.equal(fs.existsSync(lockPath), false);
        }
        finally {
            fs.rmSync(folder, { recursive: true, force: true });
        }
    });
});

describe('lib/build-state', function(){
    const ctx = {
        buildStatusFilePath: 'status',
        builtReferenceFilePath: 'built',
        errorReferenceFilePath: 'error'
    };

    function memoryFiles(){
        const contents = new Map();
        return {
            contents,
            readFile: async function(file){ return contents.get(file) || ''; },
            writeFile: async function(file, content){ contents.set(file, content); },
            writeFileAtomic: async function(file, content){ contents.set(file, content); }
        };
    }

    it('reads the atomic snapshot, which keeps the state and its detail from the same build', async function(){
        const files = memoryFiles();
        await writeBuildStatus(ctx, files, 'error', 'ERROR in ./src/main.js');
        assert.deepEqual(await readBuildStatus(ctx, files), { state: 'error', error: 'ERROR in ./src/main.js' });

        // The legacy files are contradictory: the complete snapshot is the one that belongs to one build.
        files.contents.set('built', 'built');
        files.contents.set('error', '');
        assert.deepEqual(await readBuildStatus(ctx, files), { state: 'error', error: 'ERROR in ./src/main.js' });
    });

    it('falls back to the legacy pair when there is no snapshot', async function(){
        const files = memoryFiles();
        files.contents.set('built', 'error');
        files.contents.set('error', 'bundle generation failed');
        assert.deepEqual(await readBuildStatus(ctx, files), { state: 'error', error: 'bundle generation failed' });

        files.contents.set('error', '');
        assert.deepEqual(await readBuildStatus(ctx, files), { state: 'error', error: 'Build error.' });

        files.contents.set('built', 'built');
        assert.deepEqual(await readBuildStatus(ctx, files), { state: 'built', error: '' });
    });
});

describe('lib/files writeFileAtomic', function(){
    it('replaces the file without leaving a temporary one', async function(){
        const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'dx-server-atomic-'));
        const file = path.join(folder, 'state.json');
        const files = createFiles({ error: function(){}, warn: function(){}, info: function(){}, log: function(){} });
        try {
            fs.writeFileSync(file, 'old');
            await files.writeFileAtomic(file, 'new');
            assert.equal(fs.readFileSync(file, 'utf8'), 'new');
            assert.deepEqual(fs.readdirSync(folder), ['state.json']);
        }
        finally {
            fs.rmSync(folder, { recursive: true, force: true });
        }
    });
});

describe('lib/config defaults', function(){
    const { createContext } = require('../../lib/context');
    const { parseConfig } = require('../../lib/config');
    const quiet = { log(){}, info(){}, warn(){}, error(){}, green(){}, blue(){} };
    const configFor = async function(argv){
        const ctx = createContext();
        await parseConfig(ctx, quiet, createFiles(quiet), argv);
        return ctx;
    };

    it('--dev only listens on this machine unless --network says otherwise; --prod listens on every interface', async function(){
        assert.equal((await configFor([])).networkExposedTo, '127.0.0.1');
        assert.equal((await configFor(['--dev'])).networkExposedTo, '127.0.0.1');
        assert.equal((await configFor(['--dev'])).langFromNetworkAllowed, false);
        assert.equal((await configFor(['--prod'])).networkExposedTo, '::');

        const lan = await configFor(['--dev', '--network', '0.0.0.0']);
        assert.equal(lan.networkExposedTo, '0.0.0.0');
        assert.equal(lan.langFromNetworkAllowed, true);
    });

    it('the port is freed by default in --dev, and in --prod only with --kill', async function(){
        assert.equal((await configFor(['--dev'])).killModeOFF, false);
        assert.equal((await configFor(['--dev', '--no-kill'])).killModeOFF, true);
        assert.equal((await configFor(['--prod'])).killModeOFF, true);
        assert.equal((await configFor(['--prod', '--kill'])).killModeOFF, false);
    });
});

describe('lib/watch-command', function(){
    it('suggests "--shell" when Windows refuses a ".cmd" command', { skip: process.platform !== 'win32' && 'Windows only' }, async function(){
        const { createWatchCommand } = require('../../lib/watch-command');
        const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'dx-server-cmd-'));
        const messages = [];
        const record = function(){ messages.push(Array.from(arguments).join(' ')); };
        const Console = { log: record, info: record, warn: record, error: record };
        const ctx = { watchCommandModeON: true, shellModeON: false, shuttingDown: false, watchFolder: folder, mainFolder: folder, watchCommand: 'tool.cmd --flag', watchCommandTimeoutTime: 10 };
        const watchCommand = createWatchCommand(ctx, Console, createFiles(Console));
        try {
            watchCommand.onEvent('change', path.join(folder, 'file.js'));
            const hint = await new Promise(function(resolve){
                const check = setInterval(function(){
                    if(messages.some(function(message){ return message.includes('"--shell"'); })){ clearInterval(check); resolve(true); }
                }, 20);
                setTimeout(function(){ clearInterval(check); resolve(false); }, 3000);
            });
            assert.ok(hint, messages.join('\n'));
            assert.ok(messages.some(function(message){ return /EINVAL/.test(message); }), messages.join('\n'));
        }
        finally {
            await watchCommand.stop();
            fs.rmSync(folder, { recursive: true, force: true });
        }
    });

    it('stops the process group even when the leader already finished', { skip: process.platform === 'win32' && 'POSIX process groups' }, async function(){
        const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'dx-server-group-'));
        const pidFile = path.join(folder, 'child.pid');
        const script = path.join(folder, 'leader.js');
        fs.writeFileSync(script, 'const { spawn } = require("child_process"); const fs = require("fs"); const child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" }); fs.writeFileSync(process.argv[2], String(child.pid));');
        const leader = spawn(process.execPath, [script, pidFile], { detached: true, stdio: 'ignore' });
        try {
            await new Promise(function(resolve, reject){
                leader.once('exit', resolve);
                leader.once('error', reject);
            });
            const grandchild = Number(fs.readFileSync(pidFile, 'utf8'));
            assert.equal(await killProcessTree(leader), true);
            assert.throws(function(){ process.kill(grandchild, 0); }, /ESRCH/);
        }
        finally {
            fs.rmSync(folder, { recursive: true, force: true });
        }
    });
});
