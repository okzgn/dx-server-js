'use strict';

// The browser code of DX Server lives in real files of this folder (ES5, linted as browser code). Their "DX_*" names
// are replaced by JavaScript literals when they are served, and "/* DX_* */" markers by blocks of code.

const fs = require('fs');
const path = require('path');

const { DXServer, DXClient, endpoints, query, times } = require('../constants');
const { encodeB64 } = require('../utils');

const sources = Object.create(null);

function source(name){
    if(!sources[name]){
        sources[name] = fs.readFileSync(path.join(__dirname, name), 'utf8')
            .replace(/^\/\* global [^*]*\*\/\r?\n/m, '') // Only for the linter.
            .replace(/^\/\/ Browser code [^\n]*\r?\n/m, '');
    }
    return sources[name];
}

// Characters escaped in the literals: backslash, quote, new lines, the line separators U+2028 and U+2029 (they end a
// line in old JavaScript engines) and "<" ">" ("</script>").
const unsafeCharacters = new RegExp('[\\\\\'\\r\\n<>' + String.fromCharCode(0x2028, 0x2029) + ']', 'g');

// Single quoted literal (numbers as they are), safe inside a script file and inside an inline "<script>".
function jsLiteral(value){
    if(typeof value === 'number'){ return String(value); }
    return '\'' + String(value).replace(unsafeCharacters, function(character){
        return '\\u' + character.charCodeAt(0).toString(16).padStart(4, '0');
    }) + '\'';
}

function render(name, values, blocks){
    return source(name)
        .replace(/\/\* (DX_[A-Z_]+) \*\//g, function(marker, key){ return (blocks && Object.hasOwn(blocks, key)) ? blocks[key] : ''; })
        .replace(/\bDX_[A-Z_]+\b/g, function(key){
            if(!Object.hasOwn(values, key)){ throw new Error('Missing value of the client script: ' + key); }
            return jsLiteral(values[key]);
        });
}

function connectionValues(ctx, ip){
    return {
        DX_CLIENT: DXClient,
        DX_TOKEN: encodeB64(ctx.token),
        DX_IP: encodeB64(ip),
        DX_TOKEN_NAME: query.token,
        DX_IP_NAME: query.ip,
        DX_START_UPDATE_ENDPOINT: endpoints.startUpdate
    };
}

// "/dx-client.js" on DEV mode: live-reload, and the "--frontend" patches.
function devModeScript(ctx, ip){
    const values = Object.assign(connectionValues(ctx, ip), {
        DX_UPDATE_ENDPOINT: endpoints.update,
        DX_RELOAD_DELAY: times.entryPointStateToUpdate,
        DX_FETCH_TIMEOUT: ctx.DXServerClientFetchTimeout
    });
    return render('dev-client.js', values, { DX_FRONTEND_PATCHES: ctx.frontendModeON ? source('frontend.js') : '' });
}

// "/dx-client.js" on PROD mode (the script is never injected in PROD).
function prodModeScript(){
    return '/*\n' + DXClient + ' PROD mode.\n*/';
}

// Page shown while the entry point is unavailable ("--dev"): it reloads itself until the entry point is available.
// "messageHTML" must be already escaped.
function connectingPage(ctx, ip, messageHTML){
    const script = render('connecting-page.js', Object.assign(connectionValues(ctx, ip), { DX_RELOAD_INTERVAL: times.entryPointConnectReload }));
    return [
        '<!DOCTYPE html>',
        '<html>',
        '<head>',
        '<meta http-equiv="refresh" content="' + (Math.ceil(times.entryPointConnectReload / 1000) * 2) + '">',
        '<style>',
        '* { margin: 0; padding: 0; box-sizing: border-box; font-family: "Courier New", Courier, monospace; font-size: 0.9rem; font-weight: normal; }',
        'html, body { height: 100%; width: 100%; }',
        'body { display: flex; flex-direction: column; justify-content: center; align-items: center; padding: 1rem; }',
        '</style>',
        '<script>',
        script,
        '</script>',
        '</head>',
        '<body>' + DXServer + '<br>' + messageHTML + '</body>',
        '</html>',
        ''
    ].join('\n');
}

// Position right after the opening "<head>" (or "<html>", or the doctype) tag: the client script runs before the scripts
// of the page, so the "--frontend" patches (polyfills, fetch, console.error) are ready for them. -1 when there is none.
function identifyPositionToInjectClient(html){
    // Comments, scripts and styles can contain "<head>" or "<html>" as text: mask them without changing offsets.
    const searchable = html
        .replace(/<!--[\s\S]*?-->/g, function(match){ return ' '.repeat(match.length); })
        .replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, function(match){ return ' '.repeat(match.length); })
        .replace(/<script\b[\s\S]*?<\/script\s*>/gi, function(match){ return ' '.repeat(match.length); })
        .replace(/<style\b[\s\S]*?<\/style\s*>/gi, function(match){ return ' '.repeat(match.length); });

    for(const expression of [/<head(\s[^>]*)?>/i, /<html(\s[^>]*)?>/i, /<!doctype[^>]*>/i]){
        const match = expression.exec(searchable);
        if(match){ return match.index + match[0].length; }
    }
    return -1;
}

function injectClientScript(html){
    const clientScript = '\n<!--' + DXClient + ' Injected Script -->\n<script src="' + endpoints.client + '"></script>\n';
    const position = identifyPositionToInjectClient(html);
    return (position === -1) ? (clientScript + html) : (html.slice(0, position) + clientScript + html.slice(position));
}

module.exports = {
    jsLiteral,
    devModeScript,
    prodModeScript,
    connectingPage,
    identifyPositionToInjectClient,
    injectClientScript
};
