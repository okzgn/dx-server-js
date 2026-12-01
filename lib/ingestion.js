'use strict';

const { DXServer, files: fileNames, limits, states } = require('./constants');
const { analyzeChunks, createAnsiFilter } = require('./ingest');
const { writeBuildStatus } = require('./build-state');

// A token can continue while the output ends with a letter, a digit or an underscore: a match that ends there is not
// complete yet ("Found 0 error" + "s."). Punctuation and white space close the token.
function endsWithWordCharacter(text){
    return /[\p{L}\p{N}_]$/u.test(text);
}

// Last "limit" bytes (UTF-8, like the file where it is written) of the text, never starting with half a character.
function limitToBytes(text, limit){
    // A UTF-16 code unit is at most 3 UTF-8 bytes: short texts are never measured.
    if((text.length * 3) <= limit || Buffer.byteLength(text) <= limit){ return text; }
    const bytes = Buffer.from(text);
    let start = bytes.length - limit;
    while((bytes[start] & 0xC0) === 0x80){ start++; }
    return bytes.subarray(start).toString('utf8');
}

// "--built": reads the output of another process piped to "stdin", detects the build state with the keywords and keeps
// it in the state files (read by the live-reload).
function createIngestion(ctx, Console, files){
    const ingest = {
        buffer: '',
        lastDataTime: 0,
        errorKeyword: false,
        errorDetail: '',
        lastState: '',
        pendingAnalysis: '',
        pendingMinEnd: 0,
        stdoutTimeout: undefined,
        writeQueue: Promise.resolve()
    };
    const ansi = createAnsiFilter();
    let started = false;

    function enqueue(asyncFn){
        ingest.writeQueue = ingest.writeQueue.then(asyncFn).catch(function(e){
            Console.error('Ingesting error:', e.message);
        });
        return ingest.writeQueue;
    }

    function applyAnalysis(analysis, report){
        const previousError = ingest.errorKeyword;

        if(analysis.confirm){
            ingest.errorKeyword = false;
            ingest.errorDetail = '';
        }
        else if(analysis.error){
            ingest.errorKeyword = analysis.error;
            // The output line ("ERROR in ./src/app.ts:3:1") tells more than the keyword that found it ("\bERROR\b").
            ingest.errorDetail = analysis.errorLine || analysis.error;
        }

        const state = ingest.errorKeyword ? states.error : states.built;
        const errorKeyword = ingest.errorKeyword;
        const errorDetail = ingest.errorDetail;
        const changed = state !== ingest.lastState || (analysis.error && analysis.error !== previousError);
        ingest.lastState = state;

        enqueue(async function(){
            // The snapshot of "writeBuildStatus" is atomic: a reader always sees a state with the detail of the same build.
            await writeBuildStatus(ctx, files, state, errorDetail);
        });

        if(changed || (report !== false && (analysis.error || analysis.confirm))){
            Console.warn(DXServer, 'Build result:', state);
            if(state === states.error){
                Console.warn('Error keyword detected:', errorKeyword);
            }
            else if(analysis.confirm){
                Console.warn('Confirm keyword detected:', analysis.confirm);
            }
            else {
                Console.warn('NOT DETECTED error keywords.');
            }
        }
    }

    // A match that ended exactly at the last chunk boundary was ignored until the chunk is complete.
    function finalizePendingAnalysis(){
        if(!ingest.pendingAnalysis){ return; }
        const text = ingest.pendingAnalysis;
        const minEnd = ingest.pendingMinEnd;
        ingest.pendingAnalysis = '';
        applyAnalysis(analyzeChunks(text, minEnd, ctx.builtIngestErrorKeywordsList, ctx.builtIngestConfirmKeywordsList, true), false);
    }

    function flushIngestedStdout(){
        clearTimeout(ingest.stdoutTimeout);
        ingest.stdoutTimeout = undefined;
        const snapshot = ingest.buffer;
        return enqueue(function(){ return files.writeFile(ctx.builtReferenceFilePath + fileNames.builtReferenceStdoutExt, snapshot); });
    }

    function ingestChunk(rawChunk){
        // Escape sequences (colors) are removed: the keywords are searched in the text, and the retained output is a plain
        // log. The terminal receives the original output. A chunk with only escape sequences ends the previous token.
        const chunk = ansi.push(rawChunk);
        const now = Date.now();

        // Output after a quiet period belongs to a new build cycle: an old error must not stick forever. A pending match
        // that ends in a word character can still receive the rest of its token, so it waits for the next data or the
        // end of the input instead of being accepted during the pause.
        if((now - ingest.lastDataTime) > limits.ingestQuietGapTime){
            if(!endsWithWordCharacter(ingest.pendingAnalysis)){ finalizePendingAnalysis(); }
            ingest.errorKeyword = false;
            ingest.errorDetail = '';
        }
        ingest.lastDataTime = now;

        // Only the new data is analyzed (plus a short tail, so keywords split between two chunks are found). The pending
        // match of the previous chunk ends one character before this limit: it is considered again with the new data.
        const tail = ingest.buffer.slice(-limits.ingestOverlapLength);
        ingest.buffer = limitToBytes(ingest.buffer + chunk, ctx.ingestChunksLimit);

        const analysisText = tail + chunk;
        ingest.pendingAnalysis = analysisText;
        ingest.pendingMinEnd = Math.max(0, tail.length - 1);
        // A token that ends with a delimiter cannot continue in the next chunk.
        const allowEnd = !endsWithWordCharacter(chunk);
        applyAnalysis(analyzeChunks(analysisText, ingest.pendingMinEnd, ctx.builtIngestErrorKeywordsList, ctx.builtIngestConfirmKeywordsList, allowEnd));

        clearTimeout(ingest.stdoutTimeout);
        ingest.stdoutTimeout = setTimeout(flushIngestedStdout, limits.ingestStdoutWriteDelay);
    }

    function onData(chunk){
        if(!ctx.silentModeON){ process.stdout.write(chunk); } // The piped process output is not swallowed.
        ingestChunk(chunk);
    }

    function onEnd(){
        Console.warn('Ingestion end: the piped process output ended (its process finished or stopped).');
        ansi.flush();
        finalizePendingAnalysis();
        flushIngestedStdout();
    }

    function onError(e){
        Console.error('Ingestion error (piped input):', e.message);
    }

    function start(){
        started = true;
        process.stdin.setEncoding('utf8');
        process.stdin.on('data', onData);
        process.stdin.on('end', onEnd);
        process.stdin.on('error', onError);
        process.stdin.resume();
    }

    // Stop accepting chunks before draining the queue, including a snapshot still waiting on the debounce.
    function stop(){
        if(started){
            started = false;
            process.stdin.pause();
            process.stdin.off('data', onData);
            process.stdin.off('end', onEnd);
            process.stdin.off('error', onError);
        }
        finalizePendingAnalysis();
        if(ingest.stdoutTimeout){ return flushIngestedStdout(); }
        return ingest.writeQueue;
    }

    return {
        start,
        ingestChunk,
        stop
    };
}

module.exports = {
    limitToBytes,
    endsWithWordCharacter,
    createIngestion
};
