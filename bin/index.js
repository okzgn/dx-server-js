#!/usr/bin/env node

/*
    DX Server
    A development server and build tool for frontend applications with hot-reloading and SPA support.

    License: MIT
    Copyright (c) 2026 OKZGN
*/

'use strict';

const DXServer = 'DX Server';
const isCLI = (require.main === module);

const [major, minor] = String((process.versions && process.versions.node) || '0.0').split('.').map(Number);
// Checked before loading the dependencies: chalk and chokidar are ES modules that require Node.js 22.22 or higher.
if((major < 22) || (major === 22 && minor < 22)){
    const unsupported = 'Not supported environment: Node.js 22.22.0 or higher is required (current: ' + ((process.versions && process.versions.node) || 'unknown') + ').';
    if(!isCLI){ throw new Error(DXServer + ': ' + unsupported); }
    console.error(DXServer, unsupported);
    process.exit(1);
}

// Only the command line runs the server: requiring this file ("main" of the package) has no side effects.
if(isCLI){
    require('../lib/server').main(process.argv.slice(2));
}
