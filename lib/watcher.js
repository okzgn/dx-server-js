'use strict';

const { times } = require('./constants');

let chokidar;

function createWatcher(ctx, Console){
    const watcherClosers = new Map();

    function ignoredOnWatching(_path){
        if(_path === ctx.browserOpenReferenceFilePath){ return true; }

        const segments = String(_path).split(/[\\/]+/);
        for(const rule of ctx.customIgnoredOnWatching){
            if(rule instanceof RegExp){
                if(rule.test(_path)){ return true; }
            }
            else if(segments.includes(rule)){
                return true;
            }
        }

        return false;
    }

    // "fn" receives the last event of each burst (100 ms). "hooks.onEvent" receives every event at once (it is never
    // lost in a burst of other files), and "hooks.onReady" runs when the initial scan ends. The files that already
    // exist when it starts do not produce events.
    function startWatching(targets, fn, hooks, error){
        let debounce;
        let burst = [];
        const watcher = chokidar.watch(targets, { depth: ctx.fileWatchingSubFoldersDepth, persistent: true, ignoreInitial: true, ignored: ignoredOnWatching });
        const close = function(){
            clearTimeout(debounce);
            return watcher.close();
        };
        watcherClosers.set(watcher, close);
        watcher.on('all', function(event, _path){
            if(ctx.shuttingDown || !watcherClosers.has(watcher)){ return; }
            if(typeof hooks.onEvent === 'function'){ hooks.onEvent(event, _path); }
            if(typeof fn !== 'function'){ return; }
            burst.push({ event, path: _path });
            clearTimeout(debounce);
            debounce = setTimeout(function(){
                const events = burst;
                burst = [];
                if(!ctx.shuttingDown && events.length){ fn(events[events.length - 1].event, events[events.length - 1].path, events); }
            }, times.watcherDebounce);
        });
        if(typeof hooks.onReady === 'function'){
            watcher.once('ready', hooks.onReady);
        }
        if(typeof error === 'function'){
            watcher.on('error', function(){
                if(!watcherClosers.delete(watcher)){ return; }
                close().catch(function(){});
                if(!ctx.shuttingDown){ error(watcher); }
            });
        }
    }

    function filesWatching(targets, fn, hooks){
        if(!chokidar){ chokidar = require('chokidar'); }
        hooks = hooks || {};
        startWatching(targets, fn, hooks, function(){
            Console.error('Default watcher failed. Retrying...');
            startWatching(targets, fn, hooks, function(){
                Console.error('Using polling instead (only the entry point is checked). NOT AVAILABLE: "--watch", "--watch-command" and the reload on any file of "--no-bundler".');
                clearInterval(ctx.watcherInterval);
                if(typeof fn === 'function'){
                    ctx.watcherInterval = setInterval(function(){ fn(null, null); }, times.polling);
                }
            });
        });
    }

    function closeWatchers(){
        clearInterval(ctx.watcherInterval);
        const closeAll = Array.from(watcherClosers.values());
        watcherClosers.clear();
        return Promise.all(closeAll.map(function(close){ return close().catch(function(){}); }));
    }

    return {
        ignoredOnWatching,
        filesWatching,
        closeWatchers
    };
}

module.exports = {
    createWatcher
};
