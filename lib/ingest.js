'use strict';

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
        // Matches that end inside the already analyzed tail were detected before.
        if(end > (minEnd || 0)){ return true; }
    }

    return false;
}

function analyzeChunks(text, analyzedLength, errorKeywords, confirmKeywords, allowEnd){
    let error = false;
    for(const rule of errorKeywords){
        if(searchInChunks(text, rule.expression, analyzedLength, allowEnd)){
            error = rule.label;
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

    return { error, confirm };
}

module.exports = {
    searchInChunks,
    analyzeChunks
};
