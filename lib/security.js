'use strict';

const { endpoints } = require('./constants');
const { isInternalPath } = require('./request-trust');

// Security headers (helmet), compression ("--prod") and CORS. Registered first: before any handler ends the response.
function registerSecurity(app, ctx){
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
        // HSTS is remembered by the browser for the whole host ("localhost" on every port): only for real HTTPS deployments.
        strictTransportSecurity: (ctx.SSLModeON && ctx.prodModeON) ? {} : false
    }));

    // Compression must be registered before any handler that ends the response.
    if(ctx.prodModeON){
        const compression = require('compression');
        app.use(compression());
    }

    const cors = require('cors');
    // Credentials (cookies, HTTP authentication) are only allowed for an explicit list of origins, never for "any origin".
    const explicitCorsOrigins = ctx.corsOrigins.length > 0 && !ctx.corsOrigins.includes('*');
    const corsMiddleware = cors({ origin: explicitCorsOrigins ? ctx.corsOrigins : true, credentials: explicitCorsOrigins });
    app.use(function(req, res, next){
        // Internal endpoints are same-origin only: other sites must not read their responses (the client token).
        if(isInternalPath(req.path, endpoints.internal)){ return next(); }
        corsMiddleware(req, res, next);
    });
}

module.exports = {
    registerSecurity
};
