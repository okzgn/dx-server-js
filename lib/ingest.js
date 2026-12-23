'use strict';

const { limits, builtIngestProgressLine } = require('./constants');

// Escape sequences of terminals (colors, cursor movements, hyperlinks). Bundlers print them even when their output is
// piped (some color libraries always do on Windows), and they hide the start of a word: "\bERROR\b" does not match a
// colored "ESC[31mERROR".
const ansiSequence = /\u001b(?:\[[0-?]*[ -/]*[@-~]|\][^\u0007\u001b]*(?:\u0007|\u001b\\)|[()#][0-9A-Za-z]|[@-Z\\-_])/g;
// The beginning of a sequence that the next chunk completes: a lone ESC, a CSI without its final byte, an OSC without its
// terminator, or a character set designation without its character.
const incompleteAnsiSequence = /\u001b(?:\[[0-?]*[ -/]*|\][^\u0007\u001b]*\u001b?|[()#])?$/;

function stripAnsi(text){
    return String(text).replace(ansiSequence, '');
}

// Removes the escape sequences of a stream of chunks, also a sequence split between two chunks: its beginning waits for
// the next chunk.
function createAnsiFilter(){
    let pending = '';
    return {
        push: function(chunk){
            let text = pending + chunk;
            pending = '';
            const incomplete = incompleteAnsiSequence.exec(text.slice(-limits.ansiSequenceLength));
            if(incomplete){
                pending = incomplete[0];
                text = text.slice(0, text.length - pending.length);
            }
            return stripAnsi(text);
        },
        // The input ended: an incomplete sequence is dropped.
        flush: function(){ pending = ''; }
    };
}

// The matches of the expression that end after "minEnd" (matches that end inside the already analyzed tail were
// detected before).
function* matchesInChunks(text, expression, minEnd, allowEnd){
    expression.lastIndex = 0;

    let match;
    while((match = expression.exec(text)) !== null){
        if(match[0] === ''){
            const index = expression.lastIndex;
            // In Unicode mode a surrogate pair must be skipped as a whole, or exec can revisit the same position.
            expression.lastIndex += expression.unicode && text.codePointAt(index) > 0xFFFF ? 2 : 1;
            continue;
        }
        const end = match.index + match[0].length;
        // A match that ends at the end of a live chunk may be a token split by the chunk boundary ("error" + "s").
        // It is considered again when the chunk is complete (end of input, quiet period or shutdown).
        if(end === text.length && allowEnd === false){ continue; }
        if(end > (minEnd || 0)){ yield match; }
    }
}

// The first of them, or null.
function searchInChunks(text, expression, minEnd, allowEnd){
    for(const match of matchesInChunks(text, expression, minEnd, allowEnd)){ return match; }
    return null;
}

function isLineBreak(character){
    return character === '\n' || character === '\r';
}

// The output line that contains the text between "start" and "end" (a progress line rewritten with "\r" is a line too),
// with its control characters as spaces. A very long line (minified code) is cut around the match.
function lineOf(text, start, end){
    const length = limits.buildErrorLength;
    let lineStart = start;
    while(lineStart > 0 && !isLineBreak(text.charAt(lineStart - 1))){ lineStart--; }
    let lineEnd = end;
    while(lineEnd < text.length && !isLineBreak(text.charAt(lineEnd))){ lineEnd++; }

    let prefix = '';
    let suffix = '';
    if(lineEnd - lineStart > length){
        const from = Math.max(lineStart, start - Math.floor(length / 4));
        if(from > lineStart){ prefix = '… '; lineStart = from; }
        if(lineEnd - lineStart > length){ suffix = ' …'; lineEnd = lineStart + length; }
    }
    return prefix + text.slice(lineStart, lineEnd).replace(/[\u0000-\u001f\u007f]+/g, ' ').trim() + suffix;
}

// The last match that ends after "minEnd", or null.
function lastMatch(text, expression, minEnd, allowEnd){
    let last = null;
    for(const match of matchesInChunks(text, expression, minEnd, allowEnd)){ last = match; }
    return last;
}

function endOf(match){
    return match ? match.index + match[0].length : -1;
}

// The end of the line that contains the position.
function lineEndFrom(text, position){
    const lineBreak = text.slice(position).search(/[\r\n]/);
    return lineBreak === -1 ? text.length : position + lineBreak;
}

// True when the line has an error before the position (it may have been found with the previous chunk).
function isErrorLine(text, position, errorKeywords){
    const line = text.slice(Math.max(text.lastIndexOf('\n', position - 1), text.lastIndexOf('\r', position - 1)) + 1, position);
    return !!line && errorKeywords.some(function(rule){ return searchInChunks(line, rule.expression, 0, true); });
}

// What the new part of the output says, as the labels of the rules that match (or false): "error" with its output line,
// or "confirm". When both appear, the output is read in order: an error only wins when it is on a later line than the
// last confirmation. "progress" is added when a build starts on a later line than all of them ("Error building ./x..." is
// an error), and "building" tells whether it goes on: without confirm keywords, any output after the announcement means
// that it has ended.
function analyzeChunks(text, analyzedLength, errorKeywords, confirmKeywords, allowEnd){
    let confirm = false;
    let confirmEnd = -1;
    for(const rule of confirmKeywords){
        const end = endOf(lastMatch(text, rule.expression, analyzedLength, allowEnd));
        if(end === -1){ continue; }
        confirm = confirm || rule.label;
        confirmEnd = Math.max(confirmEnd, end);
    }

    const errorsFrom = confirm ? lineEndFrom(text, confirmEnd) : analyzedLength;

    let error = false;
    let errorLine = '';
    let errorEnd = -1;
    for(const rule of errorKeywords){
        const match = searchInChunks(text, rule.expression, errorsFrom, allowEnd);
        if(!match){ continue; }
        if(!error){
            error = rule.label;
            errorLine = lineOf(text, match.index, match.index + match[0].length);
        }
        errorEnd = Math.max(errorEnd, endOf(lastMatch(text, rule.expression, errorsFrom, allowEnd)));
    }

    const lastResult = Math.max(confirmEnd, errorEnd);
    const progress = lastMatch(text, builtIngestProgressLine, lastResult === -1 ? analyzedLength : Math.max(analyzedLength, lineEndFrom(text, lastResult)), allowEnd);
    if(progress && !isErrorLine(text, progress.index, errorKeywords)){
        const progressEnd = endOf(progress);
        return { error: false, confirm: false, errorLine: '', progress: true, building: confirmKeywords.length > 0 || !text.slice(progressEnd).trim() };
    }
    return { error, confirm: error ? false : confirm, errorLine };
}

module.exports = {
    stripAnsi,
    createAnsiFilter,
    analyzeChunks
};
