'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const express = require('express');

const { endpoints, limits } = require('./constants');
const { isInside, isPortableFileName } = require('./paths');
const { jsonFormatOf, formatJSON } = require('./utils');
const { withFileLock } = require('./file-lock');
const { hasForwardingHeaders, isLoopbackAddress, isTrustedHostHeader, isSameOriginRequest } = require('./request-trust');

// "POST /dx-lang" ("--dev"): saves a translation file ("<lang folder>/<dir>/<code>.json").
function registerLangEndpoint(app, ctx, Console, files){
    // This endpoint writes to disk: only same-origin requests addressed to a trusted host name are accepted, and only
    // from this machine. Other machines of the network ("Origin" and "Host" can be forged by any non-browser client)
    // are accepted only when the server was explicitly bound to a network address with "--network".
    // It runs before the body is parsed: rejected requests are never read.
    const rejectUntrustedLangRequests = function(req, res, next){
        const peer = req.socket.remoteAddress;
        if((ctx.langRejectProxy || !ctx.langFromNetworkAllowed) && hasForwardingHeaders(req.headers)){
            Console.error(endpoints.lang, 'Request with proxy forwarding headers rejected.');
            return res.status(403).end();
        }
        if(ctx.langAllowedPeers && !ctx.langAllowedPeers(peer)){
            Console.error(endpoints.lang, 'Direct peer not allowed.');
            return res.status(403).end();
        }

        const fromThisMachine = isLoopbackAddress(peer);
        const fromAllowedNetworkBrowser = ctx.langFromNetworkAllowed && !!req.headers.origin;
        if(!fromThisMachine && !fromAllowedNetworkBrowser){
            Console.error(endpoints.lang, 'Request from another machine rejected (use "--network <ip>" to allow it from your local network).');
            return res.status(403).end();
        }
        if(!isSameOriginRequest(req) || !isTrustedHostHeader(req.headers.host)){
            Console.error(endpoints.lang, 'Cross-origin request or untrusted host rejected.');
            return res.status(403).end();
        }
        next();
    };

    // The JSON body parser is only used by this endpoint: other requests (and the custom middleware) get the raw body.
    app.post(endpoints.lang, rejectUntrustedLangRequests, express.json({ limit: ctx.langJSONLimit }), async function(req, res){
        const body = req.body;
        if(!body || typeof body !== 'object' || typeof body.dir !== 'string' || typeof body.code !== 'string' || !body.keys || typeof body.keys !== 'object' || Array.isArray(body.keys)){
            Console.error(endpoints.lang, 'Body required: { dir: string, code: string, keys: object }.');
            return res.status(400).end();
        }

        const dirName = path.basename(path.normalize(body.dir));
        const codeName = path.basename(path.normalize(body.code));
        if(!isPortableFileName(dirName) || !isPortableFileName(codeName)){
            Console.error(endpoints.lang, 'Invalid "dir" or "code".');
            return res.status(400).end();
        }

        const folderToSave = path.join(ctx.langFolder, dirName);
        const fileToSave = path.join(folderToSave, codeName + '.json');

        if(!isInside(ctx.langFolder, fileToSave)){
            Console.error(endpoints.lang, 'Path outside of the lang folder rejected.');
            return res.status(403).end();
        }

        Console.log(endpoints.lang, body.dir, body.code);

        try {
            if(!await files.folderExists(ctx.langFolder)){
                await files.createFolder(ctx.langFolder, { recursive: true });
            }

            // Two DX Server instances can save the same file: the lock serializes the read-modify-write between them, and
            // the temporary name includes the process id, so one instance never writes into the temporary file of another.
            const lockName = '.dx-lang-' + crypto.createHash('sha256').update(path.relative(ctx.langFolder, fileToSave)).digest('hex').slice(0, 16) + '.lock';
            const lockPath = path.join(ctx.langFolder, lockName);

            const result = await files.executionLocked(function(){
                return withFileLock(lockPath, { timeout: limits.langFileLockTimeout, stale: limits.langFileLockStale }, async function(){
                    let previousKeys = {};
                    let previousFormat = jsonFormatOf('');

                    if(await files.fileExists(fileToSave)){
                        try {
                            const previousText = (await files.readFile(fileToSave)).toString();
                            previousKeys = JSON.parse(previousText || '{}');
                            previousFormat = jsonFormatOf(previousText);
                        }
                        catch(e){
                            return { status: 409, message: 'The existing file is not a valid JSON: ' + e.message };
                        }

                        if(!previousKeys || typeof previousKeys !== 'object' || Array.isArray(previousKeys)){
                            return { status: 409, message: 'The existing file is not a JSON object.' };
                        }
                    }

                    // Existing keys can be edited or kept, but never removed.
                    const missingKeys = Object.keys(previousKeys).filter(function(key){ return !Object.hasOwn(body.keys, key); });
                    if(missingKeys.length){
                        return { status: 400, message: 'Trying to save less keys than the original file. Missing keys: ' + missingKeys.length + '. Current total keys: ' + Object.keys(previousKeys).length + '.' };
                    }

                    if(!await files.folderExists(folderToSave)){
                        await files.createFolder(folderToSave, { recursive: true });
                    }

                    // Write to a temporary file and rename it: the target file is never left half written. The formatting of
                    // the existing file is kept, so only the changed lines differ.
                    const temporaryFile = fileToSave + '.' + process.pid + '.' + crypto.randomBytes(6).toString('hex') + '.tmp';
                    try {
                        await files.writeFile(temporaryFile, formatJSON(body.keys, previousFormat));
                        await fs.promises.rename(temporaryFile, fileToSave);
                    }
                    catch(e){
                        await files.deleteFile(temporaryFile, true);
                        throw e;
                    }

                    return { status: 200, total: Object.keys(body.keys).length };
                });
            });

            if(result.status !== 200){
                Console.error(endpoints.lang, result.message);
                return res.status(result.status).end();
            }

            Console.info(endpoints.lang, 'Saved keys:', result.total);
            return res.status(200).end();
        }
        catch(e){
            if(e.code === 'ELOCKED'){
                Console.error(endpoints.lang, 'Another instance is saving this file. Try again.');
                return res.status(503).end();
            }
            Console.error(endpoints.lang, 'Error:', e.message);
            return res.status(500).end();
        }
    });
}

module.exports = {
    registerLangEndpoint
};
