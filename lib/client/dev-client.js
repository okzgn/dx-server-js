/*
DX Client DEV mode: live-reload of the page (Server-Sent Events).
*/
/* global DX_CLIENT, DX_TOKEN, DX_IP, DX_TOKEN_NAME, DX_IP_NAME, DX_START_UPDATE_ENDPOINT, DX_UPDATE_ENDPOINT, DX_RELOAD_DELAY */
// Browser code (ES5, no build step): the "DX_*" names are replaced by their values when it is served.

(function DXClient(){

    if(typeof window !== 'object' || !window){ return; }

    if(typeof window['DXClient'] === 'function' && String(window['DXClient']) === String(DXClient)){
        console.error(DX_CLIENT, 'Already another instance running.');
        return;
    }

    try {
        window['DXClient'] = DXClient;
    }
    catch(e){
        console.warn(DX_CLIENT, 'Cannot set instance.');
    }

    var beforeReloadFunctions = [];

    /* DX_FRONTEND_PATCHES */

    var dxToken = DX_TOKEN, dxIP = DX_IP;
    var credentials = '?' + DX_TOKEN_NAME + '=' + encodeURIComponent(dxToken) + '&' + DX_IP_NAME + '=' + encodeURIComponent(dxIP);
    fetch(DX_START_UPDATE_ENDPOINT + credentials, { method: 'HEAD', mode: 'same-origin', cache: 'no-store' });

    var updateTimeout;
    var updateStatus = new EventSource(DX_UPDATE_ENDPOINT + credentials);
    updateStatus.onmessage = function(event){
        // Numbers are heartbeats; any other message ("update", or a build state while the entry point is unavailable)
        // reloads the page.
        var isNotNumeric = isNaN(Number(event.data));
        if(isNotNumeric){
            console.info(DX_CLIENT, 'Received:', event.data);
            clearTimeout(updateTimeout);
            updateTimeout = setTimeout(function(){
                var fn = beforeReloadFunctions.length;
                while(fn--){
                    if(typeof beforeReloadFunctions[fn] === 'function'){
                        beforeReloadFunctions[fn](event.data);
                    }
                }
                console.info(DX_CLIENT, 'Reloading...');
                window.location.reload();
            }, DX_RELOAD_DELAY);
            return;
        }
        console.log(DX_CLIENT, 'Heartbeat:', event.data);
    };

})();
