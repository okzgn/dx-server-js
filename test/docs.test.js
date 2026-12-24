'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const { build, docsFolder } = require('../scripts/docs');
const { defaultPorts, limits } = require('../lib/constants');
const { patience } = require('./helpers');

const repo = path.join(__dirname, '..');
const site = path.join(repo, 'www');
// Git can check out the files with the line endings of Windows.
const read = function(file){ return fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n'); };
const filesOf = function(folder, extension){
    return fs.readdirSync(folder, { recursive: true }).map(function(name){ return path.join(folder, name); })
        .filter(function(file){ return file.endsWith(extension) && fs.statSync(file).isFile(); });
};

describe('documentation', function(){
    it('the pages of the site are the ones that README.md generates', function(){
        const files = build();
        const names = fs.readdirSync(docsFolder, { recursive: true }).map(function(name){ return name.replace(/\\/g, '/'); })
            .filter(function(name){ return /\.\w+$/.test(name); });
        assert.deepEqual(names.sort(), Object.keys(files).sort(), 'run "npm run docs"');
        for(const name of names){
            assert.ok(read(path.join(docsFolder, name)) === files[name], 'www/docs/' + name + ' is not up to date: run "npm run docs"');
        }
    });

    it('README.md describes every option of the command line, with its default value', function(){
        const help = spawnSync(process.execPath, [path.join(repo, 'bin', 'index.js'), '--help'], { encoding: 'utf8', timeout: patience });
        const options = Array.from(help.stdout.matchAll(/^ {2}(--[a-z-]+)/gm), function(match){ return match[1]; });
        const documented = new Map(Array.from(read(path.join(repo, 'README.md')).matchAll(/^\| `(--[a-z-]+)[^`]*` \| (.+?) \| /gm), function(match){ return [match[1], match[2]]; }));
        assert.ok(options.length > 30);
        assert.deepEqual(Array.from(documented.keys()).sort(), options.sort());

        for(const [option, value] of [
            ['--port', defaultPorts.dev.http], ['--port', defaultPorts.prod.http], ['--cache', limits.defaultMaxAgeCache],
            ['--watch-command-timeout', limits.defaultWatchCommandTimeout], ['--watch-depth', limits.defaultWatchDepth],
            ['--ingest-limit', limits.defaultIngestChunks], ['--frontend-fetch-timeout', limits.defaultFetchTimeout]
        ]){
            assert.ok(documented.get(option).includes('`' + value + '`'), option + ' does not say its default value: ' + value);
        }
    });

    it('the home page and README.md say the version of Node.js that package.json requires', function(){
        const minimum = /\d+\.\d+\.\d+/.exec(require('../package.json').engines.node)[0];
        for(const file of [path.join(site, 'index.html'), path.join(repo, 'README.md')]){
            assert.ok(read(file).includes('Node.js ' + minimum + ' or higher'), path.relative(repo, file) + ' does not say "Node.js ' + minimum + ' or higher"');
        }
    });

    // The Content-Security-Policy of "--prod" blocks inline scripts and other sites.
    it('the site only uses its own files, that exist, without inline scripts', function(){
        for(const file of filesOf(site, '.html')){
            const html = read(file);
            const name = path.relative(repo, file);
            assert.doesNotMatch(html, /<script(?![^>]*\ssrc=)|\son\w+="|\sstyle="/i, name);
            for(const [, url] of html.matchAll(/<(?:script|link|img)\b[^>]*\s(?:src|href)="([^"]+)"/g)){
                assert.doesNotMatch(url, /^(?:https?:)?\/\//, name);
                assert.ok(fs.existsSync(path.join(path.dirname(file), url)), name + ' uses "' + url + '", which does not exist');
            }
            for(const [, url, id] of html.matchAll(/<a\b[^>]*\shref="([^"#]*)#?([^"]*)"/g)){
                if(/^https?:/.test(url)){ continue; }
                const target = url ? path.join(path.dirname(file), url, 'index.html') : file;
                assert.ok(fs.existsSync(target), name + ' links to "' + url + '", which does not exist');
                assert.ok(!id || read(target).includes(' id="' + id + '"'), name + ' links to "' + url + '#' + id + '", which does not exist');
            }
        }
        for(const file of filesOf(site, '.css')){
            const css = read(file);
            assert.doesNotMatch(css, /@import/, path.relative(repo, file));
            for(const [, url] of css.matchAll(/url\("?([^")]+)"?\)/g)){
                assert.ok(fs.existsSync(path.join(path.dirname(file), url)), path.relative(repo, file) + ' uses "' + url + '", which is not a file of the site');
            }
        }
    });

    it('each typeface of the site is used, loads before the text, and has its license', function(){
        const fonts = filesOf(site, '.woff2').map(function(file){ return path.basename(file, '.woff2'); });
        assert.ok(fonts.length > 0);
        for(const name of fonts){
            assert.ok(read(path.join(site, 'site.css')).includes('url("fonts/' + name + '.woff2")'), name + ' is not in site.css');
            assert.match(read(path.join(site, 'fonts', 'OFL-' + name + '.txt')), /^Copyright .+[^]+SIL OPEN FONT LICENSE Version 1\.1/);
            for(const file of filesOf(site, '.html')){
                assert.match(read(file), new RegExp('<link rel="preload" href="[./]*fonts/' + name + '\\.woff2" as="font" type="font/woff2" crossorigin>'), path.relative(repo, file));
            }
        }
    });

    it('the Markdown of each page can be used outside of the site', function(){
        const pages = filesOf(docsFolder, '.html');
        for(const page of pages){
            const markdown = read(path.join(path.dirname(page), 'index.md'));
            const title = /<h1>(.+?)<\/h1>/.exec(read(page))[1];
            assert.ok(markdown.startsWith('# DX Server ' + require('../package.json').version + ': ' + title + '\n\n'), path.relative(repo, page));
            for(const [, url] of markdown.matchAll(/\]\(([^)]+)\)/g)){ assert.match(url, /^https:\/\//, path.relative(repo, page)); }
        }
        assert.equal(filesOf(docsFolder, '.md').length, pages.length);
    });

    it('the form of the home page only writes options that the documentation describes', function(){
        const options = Array.from(read(path.join(site, 'home.js')).matchAll(/\badd\('([a-z-]+)',/g), function(match){ return match[1]; });
        const described = read(path.join(docsFolder, 'command-line', 'index.html'));
        assert.ok(options.length >= 10);
        for(const option of options){ assert.ok(described.includes(' id="' + option + '"'), '--' + option); }
    });
});
