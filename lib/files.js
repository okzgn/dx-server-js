'use strict';

const crypto = require('crypto');
const fs = require('fs');

function sleep(ms){
    return new Promise(function(resolve){ setTimeout(resolve, ms); });
}

// File system helpers. "silence": errors are not reported nor thrown (the result tells it: false, '' ...).
function createFiles(Console){
    async function stat(_path){
        try {
            return await fs.promises.stat(_path);
        }
        catch(e){
            return false;
        }
    }

    async function folderExists(_path){
        const _stat = await stat(_path);
        return _stat ? _stat.isDirectory() : false;
    }

    async function fileExists(_path){
        try {
            await fs.promises.access(_path, fs.constants.F_OK);
            return true;
        }
        catch(e){
            return false;
        }
    }

    async function createFolder(_path, options){
        try {
            await fs.promises.mkdir(_path, options);
        }
        catch(e){
            Console.error('Cannot create directory:', _path);
            throw e;
        }
    }

    async function deleteFile(_path, silence){
        try {
            await fs.promises.unlink(_path);
        }
        catch(e){
            if(!silence){
                Console.error('Cannot delete file:', _path);
                throw e;
            }
        }
    }

    async function writeFile(_path, content, silence, options){
        try {
            await fs.promises.writeFile(_path, content, options);
            // "mode" only applies when the file is created: an existing private key keeps being private.
            if(options && options.mode){ await fs.promises.chmod(_path, options.mode).catch(function(){}); }
        }
        catch(e){
            if(!silence){
                Console.error('Cannot write file:', _path);
                throw e;
            }
        }
    }

    // Writes through a unique temporary file and renames it: readers never see a partial file. The rename retries a few
    // times on Windows, where a reader can briefly block the replacement.
    async function writeFileAtomic(_path, content){
        const temporaryFile = _path + '.' + process.pid + '.' + crypto.randomBytes(6).toString('hex') + '.tmp';
        try {
            await fs.promises.writeFile(temporaryFile, content);
            for(let attempt = 0; ; attempt++){
                try {
                    await fs.promises.rename(temporaryFile, _path);
                    return;
                }
                catch(e){
                    if(attempt >= 2 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)){ throw e; }
                    await sleep(20);
                }
            }
        }
        catch(e){
            await fs.promises.unlink(temporaryFile).catch(function(){});
            throw e;
        }
    }

    async function readFile(_path, silence){
        try {
            return await fs.promises.readFile(_path, 'utf8');
        }
        catch(e){
            if(!silence){
                Console.error('Cannot read file:', _path);
                throw e;
            }
        }
        return '';
    }

    // True when the file contains a timestamp (ms) more recent than "time".
    async function dateInsideFileIsRecent(file, time){
        const fileDateReference = Number((await readFile(file, true)).toString());
        return !isNaN(fileDateReference) && fileDateReference > 0 && (Date.now() - fileDateReference) < time;
    }

    // True when the file was modified less than "time" ago.
    async function isRecentFile(file, time){
        const fileDateReference = await stat(file);
        return !!fileDateReference && (Date.now() - fileDateReference.mtimeMs) < time;
    }

    // Runs the functions one at a time. A failed execution reaches its own caller but never breaks the queue.
    let executionLock = Promise.resolve();
    function executionLocked(asyncFn){
        const run = executionLock.then(asyncFn);
        executionLock = run.catch(function(e){
            Console.error('Execution locked error:', e.message);
        });
        return run;
    }

    return {
        stat,
        folderExists,
        fileExists,
        createFolder,
        deleteFile,
        writeFile,
        writeFileAtomic,
        readFile,
        dateInsideFileIsRecent,
        isRecentFile,
        executionLocked
    };
}

module.exports = {
    createFiles
};
