'use strict';

const net = require('net');
const { spawn } = require('child_process');

const { sleep } = require('./utils');
const { isLoopbackAddress } = require('./request-trust');

// The addresses that "localhost" reaches.
const localhostAddresses = ['127.0.0.1', '::1'];

function isPortInUseOn(port, host){
    return new Promise(function(resolve){
        const probe = net.createServer();
        probe.unref();
        probe.once('error', function(e){ resolve(e.code === 'EADDRINUSE'); });
        probe.listen({ port: port, host: host, exclusive: true }, function(){
            probe.close(function(){ resolve(false); });
        });
    });
}

// The addresses probed to know whether another process takes connections of a server that binds "host".
// - Some systems (Windows) allow binding "::" while another process listens on "127.0.0.1" with the same port, and then
//   "localhost" still reaches the other process: a wildcard address is also checked on the IPv4 addresses.
// - A loopback server is opened as "localhost", which reaches "127.0.0.1" and "::1": a listener on any of them, or on a
//   wildcard address, takes part of its connections. Windows and macOS let a process bind a specific address next to the
//   wildcard address of another one (with the same port), so the wildcards are probed there too. Linux refuses those
//   binds, and a wildcard probe would also fail there because of a listener of another interface.
function probedAddresses(host){
    if(host === '::' || host === '0.0.0.0'){
        return Array.from(new Set([host, '0.0.0.0', '127.0.0.1']));
    }
    if(isLoopbackAddress(host)){
        return Array.from(new Set([host].concat(localhostAddresses, process.platform === 'linux' ? [] : ['0.0.0.0', '::'])));
    }
    return [host];
}

// True when another process is listening on the port (only "EADDRINUSE": a port that needs privileges is not "in use").
async function isPortInUse(port, host){
    for(const address of probedAddresses(host)){
        if(await isPortInUseOn(port, address)){ return true; }
    }
    return false;
}

function runCommand(command, commandArgs){
    return new Promise(function(resolve){
        let output = '';
        let child;
        try {
            child = spawn(command, commandArgs, { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
        }
        catch(e){
            return resolve({ missing: true, output: '' });
        }
        child.stdout.setEncoding('utf8');
        child.stdout.on('data', function(data){ output += data; });
        child.on('error', function(e){ resolve({ missing: e.code === 'ENOENT', output: '' }); });
        child.on('close', function(code){ resolve({ missing: false, code: code, output: output }); });
    });
}

function comparableAddress(address){
    let value = String(address || '').trim();
    if(value.charAt(0) === '['){
        const close = value.indexOf(']');
        value = close === -1 ? value.slice(1) : value.slice(1, close);
    }
    else {
        const lastColon = value.lastIndexOf(':');
        if(lastColon !== -1 && value.indexOf(':') === lastColon && /^\d+$/.test(value.slice(lastColon + 1))){
            value = value.slice(0, lastColon);
        }
    }
    value = value.replace(/%.*$/, '');
    if(/^::ffff:/i.test(value) && net.isIP(value.slice(7)) === 4){ value = value.slice(7); }
    return value.toLowerCase();
}

function familyOf(address){
    const value = comparableAddress(address);
    return value === '*' ? 0 : net.isIP(value);
}

// Whether a socket listening on "local" conflicts with a server that binds "host".
function addressConflicts(local, host){
    const localAddress = comparableAddress(local);
    const hostAddress = comparableAddress(host === 'localhost' ? '127.0.0.1' : host);
    if(!localAddress || !hostAddress){ return true; }
    if(localAddress === '*' || hostAddress === '*'){ return true; }

    // "::" is dual-stack on the platforms where Node uses it by default: it conflicts with both families.
    if(localAddress === '::' || hostAddress === '::'){ return true; }
    // A loopback server is opened as "localhost": every listener that "localhost" reaches takes part of its connections.
    if(isLoopbackAddress(hostAddress) && (localAddress === '0.0.0.0' || localhostAddresses.includes(localAddress))){ return true; }
    if(localAddress === '0.0.0.0'){ return familyOf(hostAddress) === 4; }
    if(hostAddress === '0.0.0.0'){ return familyOf(localAddress) === 4; }
    return localAddress === hostAddress;
}

// "netstat -ano" lines of TCP sockets listening on exactly this port. The state name is translated on some Windows
// languages, so a listening socket is recognized by its foreign address ("0.0.0.0:0" or "[::]:0").
function parseWindowsNetstat(output, port, host){
    const pids = [];
    for(const line of String(output).split(/\r?\n/)){
        const columns = line.trim().split(/\s+/);
        if(columns.length < 5 || columns[0].toUpperCase() !== 'TCP'){ continue; }

        const localPort = Number(columns[1].slice(columns[1].lastIndexOf(':') + 1));
        const localAddress = columns[1].slice(0, columns[1].lastIndexOf(':'));
        const listening = /^(0\.0\.0\.0|\[::\]|\*):0$/.test(columns[2]) || /^\*:\*$/.test(columns[2]);
        const pid = Number(columns[columns.length - 1]);
        if(localPort === port && listening && Number.isInteger(pid) && (!host || addressConflicts(localAddress, host))){ pids.push(pid); }
    }
    return pids;
}

function parseLsofOutput(output, host){
    const pids = [];
    const addresses = new Map();
    let current;
    for(const line of String(output).split(/\r?\n/)){
        if(line.charAt(0) === 'p'){ current = Number(line.slice(1)); addresses.set(current, []); }
        else if(line.charAt(0) === 'n' && current){ addresses.get(current).push(line.slice(1)); }
    }
    for(const [pid, names] of addresses){
        if(!names.length || names.some(function(name){ return !host || addressConflicts(name, host); })){ pids.push(pid); }
    }
    return pids;
}

function parseSSOutput(output, host){
    const pids = [];
    for(const line of String(output).split(/\r?\n/)){
        const match = /^\S+\s+\d+\s+\d+\s+(\S+)\s+\S+\s+.*?pid=(\d+)/.exec(line);
        if(match && (!host || addressConflicts(match[1], host))){
            pids.push(...Array.from(line.matchAll(/pid=(\d+)/g), function(item){ return Number(item[1]); }));
        }
        else if(!match && !host){ pids.push(...Array.from(line.matchAll(/pid=(\d+)/g), function(item){ return Number(item[1]); })); }
    }
    return pids;
}

// PIDs of the processes listening on the port (TCP), or null when no tool is available to find them.
async function findListeningPids(port, host){
    let pids;

    if(process.platform === 'win32'){
        const result = await runCommand('netstat', ['-ano']);
        if(result.missing){ return null; }
        pids = parseWindowsNetstat(result.output, port, host);
    }
    else {
        // "-F pcn" keeps the PID and the local address, so a listener of another interface is not stopped.
        const lsof = await runCommand('lsof', ['-nP', '-iTCP:' + port, '-sTCP:LISTEN', '-F', 'pcn']);
        if(!lsof.missing){
            pids = parseLsofOutput(lsof.output, host);
        }
        else {
            const ss = await runCommand('ss', ['-Hltnp', 'sport = :' + port]);
            if(ss.missing){ return null; }
            pids = parseSSOutput(ss.output, host);
        }
    }

    // Never this process, its parent, nor the system processes of Windows.
    const excluded = [0, 4, process.pid, process.ppid];
    return Array.from(new Set(pids)).filter(function(pid){ return Number.isInteger(pid) && pid > 0 && !excluded.includes(pid); });
}

async function killPid(pid, force){
    if(process.platform === 'win32'){
        await runCommand('taskkill', ['/F', '/T', '/PID', String(pid)]);
        return;
    }
    try {
        process.kill(pid, force ? 'SIGKILL' : 'SIGTERM');
    }
    catch(e){
        // Already finished, or not allowed (another user): the port check below tells the result.
    }
}

async function waitForFreePort(port, host, timeout){
    const limit = Date.now() + timeout;
    while(Date.now() < limit){
        if(!await isPortInUse(port, host)){ return true; }
        await sleep(100);
    }
    return !await isPortInUse(port, host);
}

// Frees the port: only the processes listening on exactly this port are stopped (SIGTERM, then SIGKILL), and nothing is
// done (no delay) when the port is already free. Returns { inUse, pids, freed }.
async function freePortFromOtherProcesses(port, host, logger){
    if(!await isPortInUse(port, host)){
        return { inUse: false, pids: [], freed: true };
    }

    const pids = await findListeningPids(port, host);
    if(pids === null){
        if(logger){ logger.warn('The port is in use, but no tool was found to know which process uses it ("lsof", "ss" or "netstat").'); }
        return { inUse: true, pids: [], freed: false };
    }

    if(pids.length && logger){ logger.green('Ending process on port:', port, '(PID ' + pids.join(', ') + ')'); }

    for(const pid of pids){ await killPid(pid, false); }
    let freed = await waitForFreePort(port, host, 2000);

    if(!freed && process.platform !== 'win32'){
        const stillListening = await findListeningPids(port, host);
        for(const pid of pids.filter(function(pid){ return stillListening && stillListening.includes(pid); })){
            await killPid(pid, true);
        }
        freed = await waitForFreePort(port, host, 1000);
    }

    return { inUse: true, pids: pids, freed: freed };
}

module.exports = {
    addressConflicts,
    probedAddresses,
    isPortInUse,
    parseLsofOutput,
    parseWindowsNetstat,
    parseSSOutput,
    findListeningPids,
    freePortFromOtherProcesses
};
