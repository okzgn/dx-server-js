/*
DX Client: script of the connecting page (shown while the entry point is unavailable).
*/
/* global DX_TOKEN, DX_IP, DX_TOKEN_NAME, DX_IP_NAME, DX_START_UPDATE_ENDPOINT, DX_RELOAD_INTERVAL */
// Browser code (ES5, no build step): the "DX_*" names are replaced by their values when it is served.

var dxToken = DX_TOKEN, dxIP = DX_IP;
fetch(DX_START_UPDATE_ENDPOINT + '?' + DX_TOKEN_NAME + '=' + encodeURIComponent(dxToken) + '&' + DX_IP_NAME + '=' + encodeURIComponent(dxIP), { method: 'HEAD', mode: 'same-origin', cache: 'no-store' });

var reloadTimeout;
var reload = function(){ reloadTimeout = setTimeout(function(){ location.reload(); }, DX_RELOAD_INTERVAL); };
window.addEventListener('online', reload);
window.addEventListener('offline', function(){ clearTimeout(reloadTimeout); });
reload();
