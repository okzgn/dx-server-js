'use strict';

const { spawn } = require('child_process');

const { limits, times } = require('./constants');
const { isInside } = require('./paths');
const { splitCommand } = require('./command');

function processGroupAlive(pid){
    try { process.kill(-pid, 0); return true; }
    catch(e){ return e.code !== 'ESRCH'; }
}

function waitForProcessGroup(pid, timeout){
    return new Promise(function(resolve){
        const limit = Date.now() + timeout;
        const check = function(){
            if(!processGroupAlive(pid) || Date.now() >= limit){ return resolve(!processGroupAlive(pid)); }
            setTimeout(check, 50);
        };
        check();
    });
}

// Stops the command with all its child processes and resolves "true" when the group has finished. The next execution
// never starts at the same time as the previous one. "false" means that a process survived the time limit (for example
// a child that created its own session, outside the process group).
function killProcessTree(child){
    if(!child || !child.pid){ return Promise.resolve(true); }

    return new Promise(function(resolve){
        let finished = false;
        let forceTimeout;
        const finish = function(stopped){
            if(finished){ return; }
            finished = true;
            if(forceTimeout){ clearTimeout(forceTimeout); }
            resolve(stopped);
        };

        if(process.platform === 'win32'){
            if(child.exitCode !== null || child.signalCode !== null){ return finish(true); }

            forceTimeout = setTimeout(function(){
                try { child.kill(); }
                catch(e){ /* Already finished. */ }
                finish(false);
            }, times.killProcessTree);

            const childExit = new Promise(function(done){
                child.once('exit', done);
            });
            let killer;
            try {
                killer = spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
            }
            catch(e){
                child.kill();
                return finish(true);
            }
            const killerExit = new Promise(function(done){
                killer.once('error', function(){ child.kill(); done(); });
                killer.once('close', done);
            });
            Promise.all([childExit, killerExit]).then(function(){ finish(true); });
            return;
        }

        // The command is the leader of its own process group: signal the whole group, then wait for it. The leader may
        // have finished while a child is still alive, so the group is checked instead of "child.exitCode".
        if(!processGroupAlive(child.pid)){ return finish(true); }
        (async function(){
            const startedAt = Date.now();
            try { process.kill(-child.pid, 'SIGTERM'); }
            catch(e){ return finish(!processGroupAlive(child.pid)); }

            if(await waitForProcessGroup(child.pid, 1000)){ return finish(true); }

            try { process.kill(-child.pid, 'SIGKILL'); }
            catch(e){ /* Already finished. */ }
            const remaining = Math.max(0, times.killProcessTree - (Date.now() - startedAt));
            finish(await waitForProcessGroup(child.pid, remaining));
        })();
    });
}

const shellHint = 'Use "--shell" for shell commands, pipelines, or scripts like "npm" on Windows.';

// Output of the command, complete (only very long chunks are cut).
function watchCommandOutput(chunk){
    const text = String(chunk).trimEnd();
    return text.length > limits.watchCommandOutput ? text.slice(0, limits.watchCommandOutput) + ' [truncated]' : text;
}

// "--watch-command": runs the command when the "--watch" folder changes (debounced), one execution at a time.
function createWatchCommand(ctx, Console, files){
    let watchCommandTimeout;
    let watchCommandReference;
    let watchCommandQueue = Promise.resolve();

    async function stopChild(){
        const child = watchCommandReference;
        if(!child){ return; }
        watchCommandReference = undefined;
        if(child.exitCode === null && child.signalCode === null){ child.stoppedByServer = true; }

        try {
            Console.info('Stopping watch command execution...');
            const stopped = await killProcessTree(child);
            if(!stopped){
                Console.warn('The watch command may still be running: a process escaped its group or ignored the stop signals.');
            }
        }
        catch(e){
            Console.error('Stopping watch command execution error:', e.message);
        }
    }

    async function start(){
        if(ctx.shuttingDown){ return; }
        await stopChild();
        if(ctx.shuttingDown){ return; }
        const command = ctx.watchCommand;
        Console.info('Watch command execution START:', command);

        // In shell mode the shell parses the command: it is only checked that it is not empty.
        const commandArgs = splitCommand(command);
        if(!commandArgs[0] || (!ctx.shellModeON && commandArgs[0].length > limits.watchCommandLength)){
            throw new Error('Invalid resulting watch command: "' + (commandArgs[0] || '') + '".');
        }

        // Detached (POSIX) makes the command the leader of its own process group, so it can be stopped with all its
        // children. It runs in the project root ("--root"), like the paths of the project.
        const spawnOptions = { cwd: ctx.mainFolder, detached: process.platform !== 'win32', windowsHide: true };
        let child;
        try {
            child = ctx.shellModeON ?
                spawn(command, Object.assign({ shell: true }, spawnOptions)) :
                spawn(commandArgs[0], commandArgs.slice(1), Object.assign({ shell: false }, spawnOptions));
        }
        catch(e){
            // Node.js refuses ".cmd" and ".bat" files without a shell on Windows ("spawn EINVAL").
            Console.error('Watch command execution ERROR:', command, '>', e.message);
            if(!ctx.shellModeON){ Console.warn(shellHint); }
            return;
        }
        watchCommandReference = child;

        child.on('error', function(e){
            Console.error('Watch command execution ERROR:', command, '>', e.message);
            if(!ctx.shellModeON){ Console.warn(shellHint); }
        });

        child.stderr.setEncoding('utf8');
        child.stderr.on('data', function(stderr){
            Console.warn('Watch command stderr:', command, '>', watchCommandOutput(stderr));
        });

        child.stdout.setEncoding('utf8');
        child.stdout.on('data', function(stdout){
            Console.info('Watch command stdout:', command, '>', watchCommandOutput(stdout));
        });

        // A failure that prints nothing must not look like a success. A command stopped by the server (a new execution or
        // the shutdown) did not fail, and one that could not start was already reported.
        child.on('close', function(code, signal){
            if(code !== 0 && child.pid && !child.stoppedByServer){
                Console.error('Watch command execution FAILED:', command, '>', signal ? 'signal ' + signal : 'exit code ' + code);
                return;
            }
            Console.warn('Watch command execution END:', command);
        });
    }

    // Watcher event: only changes of the "--watch" folder run the command.
    function onEvent(event, _path){
        if(ctx.shuttingDown || !ctx.watchCommandModeON || !event || !_path){ return; }
        if(!isInside(ctx.watchFolder, _path)){ return; }

        clearTimeout(watchCommandTimeout);
        watchCommandTimeout = setTimeout(function(){
            // One execution at a time: the previous one is completely stopped before the next one starts.
            watchCommandQueue = watchCommandQueue.then(start).catch(function(e){
                Console.error('Watch command execution ERROR:', ctx.watchCommand, '>', e.message);
            });
        }, ctx.watchCommandTimeoutTime);
    }

    // The command runs once when the watcher is ready (if the watched folder exists), and then on every change.
    async function onReady(){
        if(ctx.watchCommandModeON && await files.folderExists(ctx.watchFolder)){
            onEvent('ready', ctx.watchFolder);
        }
    }

    async function stop(){
        clearTimeout(watchCommandTimeout);
        await watchCommandQueue;
        await stopChild();
    }

    return {
        onEvent,
        onReady,
        stop
    };
}

module.exports = {
    killProcessTree,
    createWatchCommand
};
