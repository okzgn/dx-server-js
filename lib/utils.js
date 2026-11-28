'use strict';

function escapeHTML(value){
    return String(value).replace(/[&<>"']/g, function(character){
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }[character];
    });
}

function isValidNumber(number, min, max){
    return !isNaN(number) && number >= (min || 0) && number <= (max || 104857601);
}

function correctNumberValue(number, min, max, defaultNumber){
    return isValidNumber(number, min, max) ? number : (defaultNumber || 0);
}

function sleep(ms){
    return new Promise(function(resolve){ setTimeout(resolve, ms); });
}

// Formatting of an existing JSON text (indentation, line endings and final new line), so rewriting it only changes the
// lines with new values. New files use 2 spaces and a final new line.
function jsonFormatOf(text){
    if(typeof text !== 'string' || !text.trim()){ return { indent: 2, eol: '\n', finalNewLine: true }; }

    const indentation = /^\s*[{[]\r?\n([ \t]+)\S/.exec(text);
    return {
        indent: indentation ? indentation[1] : 0,
        eol: text.includes('\r\n') ? '\r\n' : '\n',
        finalNewLine: /\n$/.test(text)
    };
}

function formatJSON(value, format){
    format = format || jsonFormatOf('');
    let json = JSON.stringify(value, null, format.indent);
    if(format.eol === '\r\n'){ json = json.replace(/\n/g, '\r\n'); }
    return json + (format.finalNewLine ? format.eol : '');
}

function decodeB64(string){
    if(typeof string !== 'string'){ return ''; }
    return Buffer.from(string, 'base64').toString('utf8');
}

function encodeB64(string){
    return Buffer.from(String(string), 'utf8').toString('base64');
}

module.exports = {
    decodeB64,
    encodeB64,
    escapeHTML,
    isValidNumber,
    correctNumberValue,
    sleep,
    jsonFormatOf,
    formatJSON
};
