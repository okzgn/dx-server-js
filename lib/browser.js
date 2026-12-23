'use strict';

const { host } = require('./constants');

function createBrowser(ctx, Console, files){
    // "http://localhost[:port]": the port is omitted only when it is the default one of the protocol.
    function localhostURL(){
        const defaultPort = ctx.SSLModeON ? 443 : 80;
        return ctx.protocol + host.localhost + (ctx.port === defaultPort ? '' : ':' + ctx.port);
    }

    // "bypass": open it even when a tab was connected recently.
    async function openBrowser(url, bypass){
        if(ctx.noOpenModeON){ return; }

        try {
            // The reference file only exists while a tab is (recently) connected: old ones are deleted at startup.
            if(bypass || !await files.fileExists(ctx.browserOpenReferenceFilePath)){
                Console.info('Opening:', url);
                // Loaded only when it is used. ES module loaded with "require": its default export.
                await require('open').default(url);
            }
        }
        catch(e){
            Console.error('Browser opening error:', e.message);
        }
    }

    return {
        localhostURL,
        openBrowser
    };
}

module.exports = {
    createBrowser
};
