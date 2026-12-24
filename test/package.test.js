'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { patience } = require('./helpers');

const repo = path.join(__dirname, '..');
const isWindows = process.platform === 'win32';
const quote = function(value){ return isWindows ? '"' + value + '"' : value; };

// "npm" is a ".cmd" script on Windows: it can only be started through the shell.
function npm(args, cwd){
    const options = { cwd: cwd || repo, encoding: 'utf8', shell: isWindows, timeout: patience * 2 };
    return isWindows ? spawnSync(['npm.cmd'].concat(args).join(' '), options) : spawnSync('npm', args, options);
}

function listFiles(dir, base){
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap(function(entry){
        const relative = path.posix.join(base, entry.name);
        return entry.isDirectory() ? listFiles(path.join(dir, entry.name), relative) : [relative];
    });
}

describe('published package', function(){
    let packed;
    let tmp;

    before(function(){
        tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dx-server-pack-'));
        const result = npm(['pack', '--json', '--ignore-scripts', '--pack-destination', quote(tmp)]);
        assert.equal(result.status, 0, result.stderr);
        packed = JSON.parse(result.stdout.slice(result.stdout.indexOf('[')))[0];

        const extracted = spawnSync('tar', ['-xzf', packed.filename], { cwd: tmp, encoding: 'utf8' });
        assert.equal(extracted.status, 0, extracted.stderr);
    });
    after(function(){ fs.rmSync(tmp, { recursive: true, force: true }); });

    it('contains every runtime file and every document linked from the README', function(){
        const files = packed.files.map(function(file){ return file.path; });
        for(const required of ['bin/index.js', 'package.json', 'README.md', 'LICENSE'].concat(listFiles(path.join(repo, 'lib'), 'lib'))){
            assert.ok(files.includes(required), required + ' is not published');
        }
        assert.deepEqual(files.filter(function(file){ return file.startsWith('bin/'); }), ['bin/index.js']);

        const readme = fs.readFileSync(path.join(repo, 'README.md'), 'utf8');
        const relativeLinks = Array.from(readme.matchAll(/\]\(([^)#:\s]+)\)/g), function(match){ return match[1]; });
        for(const link of relativeLinks){
            assert.ok(files.includes(link), 'README links to "' + link + '", which is not published');
        }
    });

    // npm corrects that line when it installs the package, but not every tool does.
    it('Linux and macOS can start the program: its first line does not end like on Windows', function(){
        const program = fs.readFileSync(path.join(tmp, 'package', 'bin', 'index.js'), 'utf8');
        assert.equal(program.split('\n')[0], '#!/usr/bin/env node', 'bin/index.js has Windows line endings: delete it and run "git checkout -- bin/index.js"');
    });

    it('the extracted package starts (all its own modules are packed)', function(){
        // The dependencies are taken from this repository, only the package's own files come from the tarball.
        const env = Object.assign({}, process.env, { NODE_PATH: path.join(repo, 'node_modules') });
        const result = spawnSync(process.execPath, [path.join(tmp, 'package', 'bin', 'index.js'), '--version'], { cwd: tmp, encoding: 'utf8', env, timeout: patience });
        assert.equal(result.status, 0, result.stderr);
        assert.equal(result.stdout.trim(), require('../package.json').version);
    });

    it('requiring the package has no side effects', function(){
        const script = 'require(' + JSON.stringify(path.join(repo, 'bin', 'index.js')) + '); setTimeout(function(){ console.log("still alive"); }, 300);';
        const result = spawnSync(process.execPath, ['-e', script], { cwd: tmp, encoding: 'utf8', timeout: patience });
        assert.equal(result.status, 0, result.stderr);
        assert.equal(result.stdout.trim(), 'still alive');
        assert.equal(fs.existsSync(path.join(tmp, 'dx-server')), false);
    });
});
