'use strict';

// A slash-delimited expression may contain escaped slashes and unescaped slashes in character classes.
function readRegexLiteral(text, start){
    if(text.charAt(start) !== '/'){ return null; }
    let inClass = false;
    for(let index = start + 1; index < text.length; index++){
        const character = text.charAt(index);
        if(character === '\\'){
            index++;
        }
        else if(character === '['){ inClass = true; }
        else if(character === ']'){ inClass = false; }
        else if(character === '/' && !inClass){
            const suffix = /^[a-z]*(?=\s*(?:,|$))/i.exec(text.slice(index + 1));
            if(!suffix){ return null; }
            return { pattern: text.slice(start + 1, index), flags: suffix[0], end: index + 1 + suffix[0].length };
        }
    }
    return null;
}

// Ranges whose commas belong to the expression: slash-delimited literals and balanced bracket groups. An unmatched
// opening bracket is not a range, so a malformed entry cannot hide the separators of the entries after it.
function protectedRanges(text){
    const ranges = [];
    const inside = function(index){
        return ranges.some(function(range){ return index >= range[0] && index < range[1]; });
    };

    for(let index = 0; index < text.length; index++){
        if(text.charAt(index) === '\\'){ index++; continue; }
        if(text.charAt(index) !== '/'){ continue; }
        const literal = readRegexLiteral(text, index);
        if(literal){ ranges.push([index, literal.end]); index = literal.end - 1; }
    }

    const stack = [];
    for(let index = 0; index < text.length; index++){
        if(inside(index)){ continue; }
        const character = text.charAt(index);
        if(character === '\\'){ index++; continue; }

        if(character === '(' || character === '{' || character === '['){
            stack.push({ character, index });
        }
        else if(character === ')' || character === '}' || character === ']'){
            const expected = character === ')' ? '(' : (character === '}' ? '{' : '[');
            if(stack.length && stack[stack.length - 1].character === expected){
                ranges.push([stack.pop().index, index + 1]);
            }
        }
    }

    return ranges;
}

// Commas inside a regex literal, quantifier, group or class belong to the expression. An escaped comma is literal.
function splitKeywords(text){
    const source = String(text || '');
    const ranges = protectedRanges(source);
    const isProtected = function(index){
        return ranges.some(function(range){ return index >= range[0] && index < range[1]; });
    };
    const parts = [];
    let current = '';

    for(let index = 0; index < source.length; index++){
        const character = source.charAt(index);

        if(character === '\\' && index + 1 < source.length){
            const next = source.charAt(index + 1);
            current += (next === ',') ? ',' : character + next;
            index++;
            continue;
        }

        if(character === ',' && !isProtected(index)){
            parts.push(current);
            current = '';
            continue;
        }

        current += character;
    }
    parts.push(current);
    return clean(parts);
}

function clean(parts){
    return parts.map(function(part){ return part.trim(); }).filter(Boolean);
}

function escapePattern(text){
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function compileKeyword(entry, mode, warn){
    const isWatch = mode === 'watch';
    const isObject = typeof entry === 'object' && entry !== null && !Array.isArray(entry);
    const parsed = typeof entry === 'string' && readRegexLiteral(entry, 0);
    const label = isObject ? entry.pattern : entry;
    const pattern = isObject ? entry.pattern : (parsed ? parsed.pattern : entry);
    const explicitFlags = isObject ? entry.flags : (parsed ? parsed.flags : undefined);
    const originalFlags = explicitFlags === undefined ? (isWatch ? '' : 'i') : explicitFlags;

    if(typeof pattern !== 'string' || !pattern || (isObject && (Object.keys(entry).some(function(key){
        return !['pattern', 'flags', 'literal'].includes(key);
    }) || (Object.hasOwn(entry, 'flags') && typeof entry.flags !== 'string') ||
        (Object.hasOwn(entry, 'literal') && typeof entry.literal !== 'boolean')))){
        throw new Error('expected a non-empty string or { pattern, flags?, literal? }');
    }
    if(typeof entry === 'string' && entry.startsWith('/') && (!parsed || parsed.end !== entry.length)){
        throw new Error('expected a closing slash followed by flags');
    }
    if(/[^dgimsuy]/.test(originalFlags) || new Set(originalFlags).size !== originalFlags.length){
        throw new Error('invalid regular expression flags: ' + originalFlags);
    }
    if(!isWatch && originalFlags.includes('y')){
        throw new Error('sticky flag "y" is not supported for build ingestion');
    }
    if(isWatch && /[gy]/.test(originalFlags)){
        warn('flags "g" and "y" are ignored for path matching');
    }
    const flags = originalFlags.replace(/[gy]/g, '') + (isWatch ? '' : 'g');
    const expression = new RegExp(isObject && entry.literal ? escapePattern(pattern) : pattern, flags);
    return isWatch ? expression : { label, expression };
}

module.exports = {
    splitKeywords,
    compileKeyword
};
