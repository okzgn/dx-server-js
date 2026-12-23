'use strict';

const { endpoints } = require('./constants');
const { isInternalPath, isTrustedHostHeader, isLocalOrigin, hostnameFromHostHeader } = require('./request-trust');

// "--dev" serves the sources: a page of another site must not reach it through its own DNS name pointing to this machine
// (DNS rebinding), which would make the server "same origin" for that page.
function rejectUntrustedHosts(ctx, Console){
    const reported = new Set();

    return function(req, res, next){
        const hostHeader = req.headers.host;
        // Browsers always send "Host": a request without it does not come from a web page.
        if(hostHeader === undefined || isTrustedHostHeader(hostHeader, ctx.allowedHosts)){ return next(); }

        // Each value is reported once, with a limit: they are sent by the client.
        if(reported.size < 100 && !reported.has(hostHeader)){
            reported.add(hostHeader);
            const name = hostnameFromHostHeader(hostHeader);
            const hint = /^[a-z0-9._-]+$/.test(name) ? ' If it is a name of yours, start DX Server with "--allow-host ' + name + '".' : '';
            Console.error('Request rejected, untrusted "Host" header: ' + JSON.stringify(hostHeader.slice(0, 200)) + '.' + hint);
        }
        return res.status(403).end();
    };
}

// Security headers (helmet), trusted "Host" ("--dev"), compression ("--prod") and CORS. Registered first: before any
// handler ends the response.
function registerSecurity(app, ctx, Console){
    const helmet = require('helmet');
    const cspDirectives = ctx.devModeON ? {
        'default-src': ['\'self\''],
        'script-src': ['\'self\'', '\'unsafe-inline\''],
        'style-src': ['\'self\'', '\'unsafe-inline\''],
        'img-src': ['\'self\'', 'data:', 'blob:'],
        'connect-src': ['\'self\'', '*']
    } : {};
    // Upgrading the requests to HTTPS breaks a server that only listens on HTTP (for example "--prod" on a LAN IP).
    if(!ctx.SSLModeON){ cspDirectives['upgrade-insecure-requests'] = null; }
    app.use(helmet({
        contentSecurityPolicy: ctx.noCSPModeON ? false : { directives: cspDirectives },
        // HSTS is remembered by the browser for the whole host ("localhost" on every port): only for real HTTPS deployments,
        // with their own certificate. After a self signed one, the browser would not let the user accept a certificate
        // error of that host during a year.
        strictTransportSecurity: (ctx.SSLModeON && ctx.prodModeON && ctx.serverSSLCert) ? {} : false
    }));

    if(ctx.devModeON){ app.use(rejectUntrustedHosts(ctx, Console)); }

    if(ctx.prodModeON){
        const compression = require('compression');
        app.use(compression());
    }

    const cors = require('cors');
    // Credentials (cookies, HTTP authentication) are only allowed for an explicit list of origins, never for "any origin".
    const explicitCorsOrigins = ctx.corsOrigins.length > 0 && !ctx.corsOrigins.includes('*');
    // Without "--cors", "--prod" reflects any origin. "--dev" only lets local pages read its responses.
    const localOriginsOnly = ctx.devModeON && !ctx.corsOrigins.length;
    const corsMiddleware = cors(function(req, callback){
        let origin = explicitCorsOrigins ? ctx.corsOrigins : true;
        if(localOriginsOnly){ origin = isLocalOrigin(req.headers.origin, req.headers.host); }
        // Preflights continue to the custom middleware, and "answerPreflights" ends the ones it does not answer.
        callback(null, { origin, credentials: explicitCorsOrigins, preflightContinue: true });
    });
    app.use(function(req, res, next){
        // Internal endpoints are same-origin only: other sites must not read their responses (the client token).
        if(isInternalPath(req.path, endpoints.internal)){ return next(); }
        if(localOriginsOnly){ res.vary('Origin'); }
        corsMiddleware(req, res, next);
    });
}

// Registered after the custom middleware: an "OPTIONS" request that has the CORS headers of a preflight, and that nothing
// answered, ends here.
function answerPreflights(app){
    app.use(function(req, res, next){
        if(req.method !== 'OPTIONS' || res.getHeader('Access-Control-Allow-Methods') === undefined){ return next(); }
        res.setHeader('Content-Length', '0');
        return res.status(204).end();
    });
}

module.exports = {
    registerSecurity,
    answerPreflights
};
