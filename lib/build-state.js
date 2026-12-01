'use strict';

const { files: fileNames, states, times } = require('./constants');

// Build state of a producer ("--built"). This version publishes a single atomic snapshot ("_buildStatus.tmp") so the
// state and its detail always belong to the same build. The old pair of files is still written and still read as a
// fallback, so a build state created by a previous version (or by another process of this version) is not lost.
async function readBuildStatus(ctx, files){
    const snapshot = (await files.readFile(ctx.buildStatusFilePath, true)).trim();
    if(snapshot){
        try {
            const status = JSON.parse(snapshot);
            if(status && typeof status.state === 'string'){
                const error = typeof status.error === 'string' ? status.error : '';
                if(status.state === states.built || status.state === states.compilation){ return { state: status.state, error: '' }; }
                if(status.state === states.error && !error){ return { state: states.error, error: 'Build error.' }; }
                return { state: status.state, error };
            }
        }
        catch(e){
            // A partial file cannot be published by "writeFileAtomic": read the two legacy files instead.
        }
    }

    // Previous versions (and the start of a build) use "_error.tmp" and then "_built.tmp". The second read of the state
    // lets us discard a value that changed between both files.
    let state = (await files.readFile(ctx.builtReferenceFilePath, true)).trim();
    let detail = '';
    for(let attempt = 0; attempt < 2; attempt++){
        detail = await files.readFile(ctx.errorReferenceFilePath, true);
        const nextState = (await files.readFile(ctx.builtReferenceFilePath, true)).trim();
        if(nextState === state){ break; }
        state = nextState;
    }

    if(state === states.built || state === states.compilation){ return { state, error: '' }; }
    return state || detail ? { state: states.error, error: detail || 'Build error.' } : { state: undefined, error: '' };
}

// Writes the two legacy files (for previous versions and external watchers) and then the atomic snapshot (for this
// version). The snapshot is published last: when it exists, it is complete and belongs to one build.
async function writeBuildStatus(ctx, files, state, error){
    const detail = error || '';

    if(state === states.built || state === states.compilation){
        await files.writeFile(ctx.builtReferenceFilePath, state);
        await files.writeFile(ctx.errorReferenceFilePath, '');
    }
    else {
        await files.writeFile(ctx.errorReferenceFilePath, detail);
        await files.writeFile(ctx.builtReferenceFilePath, state);
    }

    await files.writeFileAtomic(ctx.buildStatusFilePath, JSON.stringify({ state, error: detail, time: Date.now() }));
}

// Files of the "dx-server" folder that keep the build state: "_buildStatus.tmp" (atomic snapshot), "_built.tmp" and
// "_error.tmp" (legacy pair), "_built.tmp.stdout" (latest retained output) and "_browserOpen.tmp" (a tab connected).
function createBuildState(ctx, files){
    async function createMainFolders(){
        if(!await files.folderExists(ctx.coreFolder)){
            await files.createFolder(ctx.coreFolder);
        }
    }

    // The retained output ("_built.tmp.stdout") is kept for diagnosis after shutdown.
    async function cleanBuiltStateFiles(){
        await files.deleteFile(ctx.buildStatusFilePath, true);
        await files.deleteFile(ctx.builtReferenceFilePath, true);
        await files.deleteFile(ctx.errorReferenceFilePath, true);
    }

    async function deleteOldStateFiles(){
        if(!await files.isRecentFile(ctx.builtReferenceFilePath, times.recentReference)){
            await files.deleteFile(ctx.builtReferenceFilePath + fileNames.builtReferenceStdoutExt, true);
            await files.deleteFile(ctx.builtReferenceFilePath, true);
        }

        if(!await files.isRecentFile(ctx.errorReferenceFilePath, times.recentReference)){
            await files.deleteFile(ctx.errorReferenceFilePath, true);
        }

        if(!await files.isRecentFile(ctx.buildStatusFilePath, times.recentReference)){
            await files.deleteFile(ctx.buildStatusFilePath, true);
        }
    }

    // "_browserOpen.tmp" keeps the time when a tab was known to be open: while it exists, starting the server does not open
    // another tab.
    async function deleteOldBrowserOpenReference(maxAge){
        if(!await files.dateInsideFileIsRecent(ctx.browserOpenReferenceFilePath, maxAge || times.recentReference)){
            await files.deleteFile(ctx.browserOpenReferenceFilePath, true);
        }
    }

    function deleteBrowserOpenReference(){
        return files.deleteFile(ctx.browserOpenReferenceFilePath, true);
    }

    function markBrowserOpen(){
        return files.writeFile(ctx.browserOpenReferenceFilePath, Date.now() + '', true);
    }

    return {
        createMainFolders,
        cleanBuiltStateFiles,
        deleteOldStateFiles,
        deleteOldBrowserOpenReference,
        deleteBrowserOpenReference,
        markBrowserOpen,
        writeStatus: function(state, error){ return writeBuildStatus(ctx, files, state, error); }
    };
}

module.exports = {
    createBuildState,
    readBuildStatus,
    writeBuildStatus
};
