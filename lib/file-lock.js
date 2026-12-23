'use strict';

const fs = require('fs');

const { sleep } = require('./utils');

async function isOlderThan(file, age){
    try {
        return (Date.now() - (await fs.promises.stat(file)).mtimeMs) > age;
    }
    catch(e){
        return false;
    }
}

// Removes a lock left by a dead process. Several waiters can find it at the same time, and one of them may already hold a
// new lock at the same path: only the owner of a second file (the guard) removes, after checking the age again. A new lock
// cannot take the place of the old one in between, because "wx" fails while the old one exists. True when it was removed.
async function removeStaleLock(lockPath, stale){
    const guardPath = lockPath + '.stale';
    let guard;
    try {
        guard = await fs.promises.open(guardPath, 'wx');
    }
    catch(e){
        // Another waiter is removing it. A guard as old as "stale" belongs to a process that died while doing it.
        if(await isOlderThan(guardPath, stale)){ await fs.promises.unlink(guardPath).catch(function(){}); }
        return false;
    }

    try {
        if(!await isOlderThan(lockPath, stale)){ return false; }
        return await fs.promises.unlink(lockPath).then(function(){ return true; }, function(){ return false; });
    }
    finally {
        await guard.close().catch(function(){});
        await fs.promises.unlink(guardPath).catch(function(){});
    }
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
            // Windows answers "EPERM" (or "EACCES") while a lock that was just released is still being deleted: it is
            // waited for like a held lock. A folder that really cannot be written fails with the same error at the end.
            const maybeDeleting = process.platform === 'win32' && (e.code === 'EPERM' || e.code === 'EACCES');
            if(e.code !== 'EEXIST' && !maybeDeleting){ throw e; }

            let lockStat;
            try {
                lockStat = await fs.promises.stat(lockPath);
            }
            catch(statError){
                // Missing: released between "open" and "stat" (or a broken link, that is waited for until the timeout).
                if(!maybeDeleting && statError.code !== 'ENOENT'){ throw statError; }
            }

            // Once it is removed, the next "open" decides who gets the lock.
            if(lockStat && stale > 0 && (Date.now() - lockStat.mtimeMs) > stale && await removeStaleLock(lockPath, stale)){ continue; }

            if((Date.now() - startedAt) >= timeout){
                if(maybeDeleting){ throw e; }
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
