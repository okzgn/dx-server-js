'use strict';

const fs = require('fs');

function sleep(ms){
    return new Promise(function(resolve){ setTimeout(resolve, ms); });
}

// Cross-process lock based on an exclusive file ("wx"). A read-modify-write of a file shared by several DX Server
// instances (for example the same translation file) is serialized, so the last writer never overwrites a change it did
// not read. A lock left by a dead process is removed when it is older than "options.stale".
async function withFileLock(lockPath, options, asyncFn){
    const timeout = options.timeout;
    const stale = options.stale || 0;
    const startedAt = Date.now();
    let handle;

    while(!handle){
        try {
            handle = await fs.promises.open(lockPath, 'wx');
        }
        catch(e){
            if(e.code !== 'EEXIST'){ throw e; }

            let lockStat;
            try {
                lockStat = await fs.promises.stat(lockPath);
            }
            catch(statError){
                if(statError.code === 'ENOENT'){ continue; } // Released between "open" and "stat".
                throw statError;
            }

            if(stale > 0 && (Date.now() - lockStat.mtimeMs) > stale){
                // A process that died without releasing the lock. Another waiter may remove it too: "unlink" of a
                // missing file is ignored and the next "open" decides who gets the lock.
                await fs.promises.unlink(lockPath).catch(function(){});
                continue;
            }

            if((Date.now() - startedAt) >= timeout){
                const error = new Error('Timed out waiting for the file lock: ' + lockPath);
                error.code = 'ELOCKED';
                throw error;
            }

            await sleep(20 + Math.floor(Math.random() * 30));
        }
    }

    try {
        await handle.writeFile(process.pid + ' ' + Date.now(), 'utf8');
        return await asyncFn();
    }
    finally {
        await handle.close().catch(function(){});
        await fs.promises.unlink(lockPath).catch(function(){});
    }
}

module.exports = {
    withFileLock
};
