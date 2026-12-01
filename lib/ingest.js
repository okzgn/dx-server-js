'use strict';

const { limits } = require('./constants');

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

// The first match of the expression that ends after "minEnd" (matches that end inside the already analyzed tail were
// detected before), or null.
function searchInChunks(text, expression, minEnd, allowEnd){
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
        if(end > (minEnd || 0)){ return match; }
    }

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

// The first error rule and the first confirm rule that match (their labels, or false), and the output line of the error.
function analyzeChunks(text, analyzedLength, errorKeywords, confirmKeywords, allowEnd){
    let error = false;
    let errorLine = '';
    for(const rule of errorKeywords){
        const match = searchInChunks(text, rule.expression, analyzedLength, allowEnd);
        if(match){
            error = rule.label;
            errorLine = lineOf(text, match.index, match.index + match[0].length);
            break;
        }
    }

    let confirm = false;
    for(const rule of confirmKeywords){
        if(searchInChunks(text, rule.expression, analyzedLength, allowEnd)){
            confirm = rule.label;
            break;
        }
    }

    return { error, confirm, errorLine };
}

module.exports = {
    stripAnsi,
    createAnsiFilter,
    searchInChunks,
    lineOf,
    analyzeChunks
};
