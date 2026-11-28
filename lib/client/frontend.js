/*
DX Client "--frontend": polyfills, "fetch" timeouts and aborts, and readable "console.error" objects.
It runs inside the DEV client (before the scripts of the page): "beforeReloadFunctions" is defined there.
*/
/* global beforeReloadFunctions, DX_CLIENT, DX_FETCH_TIMEOUT */
// Browser code (ES5, no build step): the "DX_*" names are replaced by their values when it is served.

// Object.hasOwn polyfill
if(!Object.hasOwn){
    Object.hasOwn = function(obj, prop){
        return Object.prototype.hasOwnProperty.call(obj, prop);
    };
}

// Promise.prototype.finally polyfill
if(typeof Promise !== 'undefined' && !Promise.prototype.finally){
    Promise.prototype.finally = function(callback){
        var P = this.constructor;
        return this.then(
            function(value){ return P.resolve(callback()).then(function(){ return value; }); },
            function(reason){ return P.resolve(callback()).then(function(){ throw reason; }); }
        );
    };
}

// AbortController fallback (a no-op controller when AbortController is not available)
var abortControllerId = 0;
var abortControllers = {};
function createSafeAbortController(){
    var id = ++abortControllerId;
    if(typeof AbortController !== 'undefined'){
        var controller = new AbortController();
        abortControllers[id] = controller;
        return { controller: controller, id: id };
    }
    return { controller: { signal: undefined, abort: function(){} }, id: id };
}

console.info(DX_CLIENT, 'Console errors interceptor/wrapper.');

var originalError = console.error;
console.error = function(){
    var args = Array.prototype.slice.call(arguments);
    var firstArg = args[0];

    originalError.apply(console, args);

    if(firstArg && typeof firstArg === 'object'){
        var haveSomething = firstArg.name || firstArg.message || firstArg.code || firstArg.stack || null;
        if(haveSomething){
            var details = {
                name: firstArg.name || 'unknown',
                message: firstArg.message || 'no message',
                code: firstArg.code || 'no code',
                stack: firstArg.stack || 'no stack'
            };
            originalError.apply(console, [DX_CLIENT, 'Interception details:', JSON.stringify(details)]);
        }
    }
};

console.info(DX_CLIENT, 'Fetch interceptor/wrapper: fetches waiting more than ' + DX_FETCH_TIMEOUT + 'ms for the response are aborted when AbortController is available (a custom "signal" overrides it).');

var originalFetch = window.fetch;
if(typeof originalFetch === 'function'){
    window.fetch = function(resource, options){
        // Requests that already have a signal (own options, or a Request object) keep their own cancellation.
        if((typeof Request !== 'undefined' && resource instanceof Request) || (options && typeof options.signal !== 'undefined')){
            return originalFetch(resource, options);
        }

        var init = {};
        if(options){ for(var key in options){ if(Object.hasOwn(options, key)){ init[key] = options[key]; } } }

        var safe = createSafeAbortController();
        if(safe.controller.signal){ init.signal = safe.controller.signal; }

        var timeoutId;
        if(safe.controller.signal){
            timeoutId = setTimeout(function(){
                console.warn(DX_CLIENT, 'DEV mode: fetch aborted after ' + DX_FETCH_TIMEOUT + 'ms without response. Use a custom fetch signal to override this timeout.', resource);
                safe.controller.abort();
            }, DX_FETCH_TIMEOUT);
        }
        // The timeout covers the wait for the response (headers): streamed or slow bodies are not aborted.
        var clearAbortAndTimeout = function(){
            if(timeoutId){ clearTimeout(timeoutId); }
            delete abortControllers[safe.id];
        };

        var fetchPromise = originalFetch(resource, init);
        // Both handlers are given: the derived promise never rejects, so no extra "unhandledrejection" is produced.
        fetchPromise.then(clearAbortAndTimeout, clearAbortAndTimeout);

        return fetchPromise;
    };
}

beforeReloadFunctions.push(function(){
    console.info(DX_CLIENT, 'Aborting fetch requests...');
    for(var id in abortControllers){ if(Object.hasOwn(abortControllers, id)){ abortControllers[id].abort(); } }
    abortControllers = {};
});
