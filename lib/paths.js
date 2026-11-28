'use strict';

const path = require('path');
const fs = require('fs');

// Resolves symlinks (e.g. "/var" -> "/private/var" on macOS) of the longest existing part of the path, so paths
// written differently but pointing to the same place can be compared.
function resolveRealPath(target){
    let current = path.resolve(target);
    const missing = [];

    while(true){
        try {
            return path.join.apply(path, [fs.realpathSync.native(current)].concat(missing));
        }
        catch(e){
            const parent = path.dirname(current);
            if(parent === current){ return path.resolve(target); }
            missing.unshift(path.basename(current));
            current = parent;
        }
    }
}

// Purely lexical comparison of two absolute (already resolved) paths.
function isInsideResolved(parent, child){
    const relative = path.relative(parent, child);
    return relative === '' || (relative.split(path.sep)[0] !== '..' && !path.isAbsolute(relative));
}

function isInside(parent, child){
    return isInsideResolved(resolveRealPath(parent), resolveRealPath(child));
}

const invalidFileNameCharacters = /[<>:"/\\|?*\u0000-\u001F]/;
const reservedFileNames = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i;

// Names valid on every OS (Windows is the strictest), so the lang folder can be shared between platforms.
function isPortableFileName(name){
    return typeof name === 'string' && name.length > 0 && name.length <= 200 && name !== '.' && name !== '..' &&
        !invalidFileNameCharacters.test(name) && !/[. ]$/.test(name) && !reservedFileNames.test(name);
}

// True when any segment of a URL path is a dotfile or dotfolder (".git", ".cache"...), like "express.static" ignores them.
function hasDotSegment(urlPath){
    return String(urlPath).split(/[\\/]+/).some(function(segment){ return segment.length > 1 && segment.charAt(0) === '.' && segment !== '..'; });
}

module.exports = {
    resolveRealPath,
    isInside,
    isInsideResolved,
    isPortableFileName,
    hasDotSegment
};
