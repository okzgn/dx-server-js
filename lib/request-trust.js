'use strict';

const os = require('os');
const net = require('net');

const { endpoints, host } = require('./constants');

const { localhost } = host;
const loopbackAddresses = new net.BlockList();
loopbackAddresses.addSubnet('127.0.0.0', 8, 'ipv4');
loopbackAddresses.addAddress(host.localhostIPv6, 'ipv6');

function matchesPeer(list, address){
    const version = net.isIP(address);
    return !!version && list.check(address, version === 4 ? 'ipv4' : 'ipv6');
}

function isLoopbackAddress(address){
    return address === localhost || matchesPeer(loopbackAddresses, address);
}

// Host name of a "Host" header ("name", "name:port", "[ipv6]" or "[ipv6]:port"), or "" when it is malformed.
function hostnameFromHostHeader(hostHeader){
    if(typeof hostHeader !== 'string'){ return ''; }

    if(hostHeader.charAt(0) === '['){
        const bracketed = /^\[([^\]]+)\](?::\d+)?$/.exec(hostHeader);
        return (bracketed && net.isIPv6(bracketed[1])) ? bracketed[1].toLowerCase() : '';
    }

    // Without brackets there is at most one ":" (the port): a bare IPv6 address is not a valid "Host".
    const plain = /^([^:[\]\s]+)(?::\d+)?$/.exec(hostHeader);
    return plain ? plain[1].toLowerCase() : '';
}

function isLocalhostName(hostname){
    return hostname === localhost || hostname.endsWith('.' + localhost);
}

// "localhost", any IP address, the name of this machine (complete or its first part) and the ones of "--allow-host"
// (".example.com" also accepts its subdomains). A DNS name of someone else pointing to this machine (DNS rebinding) is
// none of them.
function isTrustedHostHeader(hostHeader, allowedHosts){
    const hostname = hostnameFromHostHeader(hostHeader);
    if(!hostname){ return false; }

    const machineName = os.hostname().toLowerCase();
    const machineNames = [machineName, machineName + '.local'];
    // "mac.local" and "pc.corp.example" are also reached as "mac" and "pc".
    const shortName = machineName.split('.')[0];
    if(shortName){ machineNames.push(shortName, shortName + '.local'); }

    const isAllowed = (allowedHosts || []).some(function(allowed){
        return allowed.charAt(0) === '.' ? (hostname === allowed.slice(1) || hostname.endsWith(allowed)) : hostname === allowed;
    });

    return net.isIP(hostname) !== 0 || isLocalhostName(hostname) || machineNames.includes(hostname) || isAllowed;
}

// Origins that can read the responses of "--dev" without "--cors": pages of this machine ("localhost" and loopback
// addresses, any port) and pages of the host name the request is addressed to (served by another port). "null"
// (sandboxed frames of any site, "file://") is not one of them.
function isLocalOrigin(origin, hostHeader){
    let url;
    try {
        url = new URL(origin);
    }
    catch(e){
        return false;
    }
    if(url.protocol !== 'http:' && url.protocol !== 'https:'){ return false; }

    const hostname = url.hostname.replace(/^\[|\]$/g, '');
    return isLocalhostName(hostname) || isLoopbackAddress(hostname) || hostname === hostnameFromHostHeader(hostHeader);
}

function isSameOriginRequest(req){
    if(req.headers['sec-fetch-site'] === 'cross-site'){ return false; }

    const origin = req.headers.origin;
    if(!origin){ return true; }

    try {
        const protocol = req.socket && req.socket.encrypted ? 'https://' : 'http://';
        return origin === new URL(protocol + req.headers.host).origin;
    }
    catch(e){
        return false;
    }
}

const forwardingHeaders = ['forwarded', 'via', 'x-real-ip', 'cf-connecting-ip', 'true-client-ip'];

function hasForwardingHeaders(headers){
    return Object.keys(headers).some(function(name){
        return forwardingHeaders.includes(name) || name.startsWith('x-forwarded-');
    });
}

// Allowlist of immediate socket peers. Node also matches IPv4-mapped IPv6 peers against IPv4 entries.
function peerAllowlist(entries){
    const list = new net.BlockList();
    for(const entry of entries){
        const [address, prefix, ...extra] = entry.trim().split('/');
        const version = net.isIP(address);
        const max = version === 4 ? 32 : 128;
        if(!version || extra.length || (prefix !== undefined && (!/^\d+$/.test(prefix) || Number(prefix) > max))){
            throw new Error('Invalid "--lang-allow-from" value "' + entry + '": expected an IP address or CIDR.');
        }
        const family = version === 4 ? 'ipv4' : 'ipv6';
        if(prefix === undefined){ list.addAddress(address, family); }
        else { list.addSubnet(address, Number(prefix), family); }
    }
    return function(address){ return matchesPeer(list, address); };
}

function requestAcceptsHTMLDocument(req){
    const accept = String(req.headers.accept || '').toLowerCase();
    return accept.split(',').some(function(part){
        const [media, ...parameters] = part.trim().split(';');
        const quality = parameters.map(function(parameter){ return parameter.trim().toLowerCase(); })
            .filter(function(parameter){ return parameter.startsWith('q='); })
            .map(function(parameter){ return Number(parameter.slice(2)); })[0];
        if(quality === 0){ return false; }
        return media.trim() === 'text/html' || media.trim() === 'application/xhtml+xml';
    });
}

// Key of a client IP. The same client must always get the same key: "::ffff:127.0.0.1" (IPv4 on a dual-stack socket),
// "127.0.0.1" and "::1" are all "localhost", and "::ffff:192.168.1.5" is "192.168.1.5". Only the first 128 characters of
// a value sent by the client are used.
function clientKey(ip){
    const address = String(ip || '').slice(0, 128).replace(/'/g, '').replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/i, '');
    return (!address || isLoopbackAddress(address)) ? localhost : address;
}

// One of the internal endpoints, also written with other letter case or trailing slashes ("/DX-client.js", "/dx-client.js/").
function isInternalPath(pathname, endpoints){
    const normalized = String(pathname || '').toLowerCase().replace(/\/+$/, '');
    return endpoints.includes(normalized);
}

// Internal endpoints that are really registered for this mode and method. Other requests (a POST to "/dx-lang" with
// "--no-lang", "/dx-update" in "--prod", a GET to the POST-only "/dx-lang"...) are not internal endpoints and can be
// handled by the custom middleware. The comparison is exact, like the router: "/DX-client.js" is not the internal route.
function isActiveInternalRoute(ctx, method, pathname){
    const verb = String(method || '').toUpperCase();
    const isGet = verb === 'GET' || verb === 'HEAD';

    if(pathname === endpoints.client && isGet){ return true; }
    if(!ctx.devModeON){ return false; }
    if((pathname === endpoints.update || pathname === endpoints.startUpdate) && isGet){ return true; }
    return pathname === endpoints.lang && !!ctx.langEnabled && verb === 'POST';
}

module.exports = {
    isLoopbackAddress,
    hostnameFromHostHeader,
    isTrustedHostHeader,
    isLocalOrigin,
    isSameOriginRequest,
    hasForwardingHeaders,
    peerAllowlist,
    requestAcceptsHTMLDocument,
    clientKey,
    isInternalPath,
    isActiveInternalRoute
};
