'use strict';

const { DXServer, files: fileNames, limits, states, times, builtIngestIdleLine } = require('./constants');
const { analyzeChunks, createAnsiFilter } = require('./ingest');
const { writeBuildStatus } = require('./build-state');
const { sleep } = require('./utils');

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
        building: false,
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

    let savedStatus = '';
    let savedTime = 0;
    let pendingStatus = null;

    // The state files are not rewritten with each piece of output: only when the state or its detail change, and often
    // enough for their time to stay recent (it tells that the producer is running). Only the latest state is written.
    function saveStatus(state, errorDetail){
        const status = state + '\n' + errorDetail;
        const now = Date.now();
        if(status === savedStatus && (now - savedTime) < times.buildStatusRefresh){ return; }
        savedStatus = status;
        savedTime = now;

        const queued = !!pendingStatus;
        pendingStatus = { state, errorDetail };
        if(queued){ return; }

        enqueue(async function(){
            const next = pendingStatus;
            pendingStatus = null;
            for(let attempt = 1; ; attempt++){
                try {
                    // The snapshot of "writeBuildStatus" is atomic: a reader always sees a state with the detail of the same build.
                    return await writeBuildStatus(ctx, files, next.state, next.errorDetail);
                }
                catch(e){
                    // Another program can keep a file open for a moment (Windows). A newer state is written next.
                    if(attempt === 5 || pendingStatus){
                        savedStatus = '';
                        throw e;
                    }
                    await sleep(100 * attempt);
                }
            }
        });
    }

    function applyAnalysis(analysis, report){
        const previousError = ingest.errorKeyword;

        if(analysis.confirm || analysis.progress){
            ingest.errorKeyword = false;
            ingest.errorDetail = '';
            ingest.building = !!analysis.building;
        }
        else if(analysis.error){
            ingest.errorKeyword = analysis.error;
            // The output line ("ERROR in ./src/app.ts:3:1") tells more than the keyword that found it ("\bERROR\b").
            ingest.errorDetail = analysis.errorLine || analysis.error;
            ingest.building = false;
        }

        const state = ingest.errorKeyword ? states.error : (ingest.building ? states.compilation : states.built);
        const errorKeyword = ingest.errorKeyword;
        const errorDetail = ingest.errorDetail;
        const changed = state !== ingest.lastState || (analysis.error && analysis.error !== previousError);
        ingest.lastState = state;

        saveStatus(state, errorDetail);

        if(changed || (report !== false && (analysis.error || analysis.confirm))){
            Console.warn(DXServer, 'Build result:', state);
            if(state === states.error){
                Console.warn('Error keyword detected:', errorKeyword);
            }
            else if(analysis.confirm){
                Console.warn('Confirm keyword detected:', analysis.confirm);
            }
            else if(state === states.built){
                Console.warn('NOT DETECTED error keywords.');
            }
        }
    }

    function hasConfirmKeywords(){ return ctx.builtIngestConfirmKeywordsList.length > 0; }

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

        // Without confirm keywords, output after a quiet period belongs to a new build cycle: an old error must not stick
        // forever (lines of a process that only waits do not count). With them, only a confirmation or a build that starts
        // ends an error. A pending match that ends in a word character can still receive the rest of its token, so it
        // waits for the next data or the end of the input instead of being accepted during the pause.
        const knowsSuccess = hasConfirmKeywords();
        const lines = chunk.split(/[\r\n]+/).filter(function(line){ return line.trim(); });
        if((now - ingest.lastDataTime) > limits.ingestQuietGapTime){
            if(!endsWithWordCharacter(ingest.pendingAnalysis)){ finalizePendingAnalysis(); }
            if(!knowsSuccess && !lines.every(function(line){ return builtIngestIdleLine.test(line); })){
                ingest.errorKeyword = false;
                ingest.errorDetail = '';
            }
        }
        ingest.lastDataTime = now;
        // Without confirm keywords any later output also means that the build announced before has ended.
        if(!knowsSuccess && lines.length){ ingest.building = false; }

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
        // Without confirm keywords, a process that finishes without errors has ended the build that it announced.
        if(ingest.building && !hasConfirmKeywords()){
            ingest.building = false;
            applyAnalysis({ error: false, confirm: false });
        }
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
