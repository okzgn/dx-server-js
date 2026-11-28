'use strict';

// Splits a command line into arguments, like a shell does (without running a shell):
// - Spaces separate arguments, except inside quotes. Quotes can be anywhere in an argument: --name="a b" is one argument.
// - Inside double quotes, \" and \\ are escapes. Outside quotes a backslash is a normal character (Windows paths).
// - A quote that is never closed is a normal character.
function splitCommand(command){
    const text = String(command || '');
    const parts = [];
    let current = '';
    let hasArgument = false;
    let index = 0;

    while(index < text.length){
        const character = text.charAt(index);

        if(/\s/.test(character)){
            if(hasArgument){ parts.push(current); }
            current = '';
            hasArgument = false;
            index++;
            continue;
        }

        if(character === '"' || character === '\''){
            const closing = findClosingQuote(text, index + 1, character);
            if(closing !== -1){
                const quoted = text.slice(index + 1, closing);
                current += (character === '"') ? quoted.replace(/\\(["\\])/g, '$1') : quoted;
                hasArgument = true;
                index = closing + 1;
                continue;
            }
        }

        current += character;
        hasArgument = true;
        index++;
    }

    if(hasArgument){ parts.push(current); }
    return parts;
}

function findClosingQuote(text, from, quote){
    for(let index = from; index < text.length; index++){
        const character = text.charAt(index);
        if(quote === '"' && character === '\\'){
            index++;
            continue;
        }
        if(character === quote){ return index; }
    }
    return -1;
}

module.exports = {
    splitCommand
};
