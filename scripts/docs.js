'use strict';

// Generates the documentation pages of the site ("www/docs/") from README.md: "npm run docs". Each "###" of the README is
// a page, grouped by its "##", and each "####" is a section of that page. The header and the footer are those of
// "www/index.html", so they are written once. Each page also has its Markdown ("index.md"), which its "Copy page" copies.
// README.es.md is the translation: it generates "www/es/docs/", with the header and the footer of "www/es/index.html".
// "www/sitemap.xml" has the URLs of all of them, for the search engines.

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const { version } = require('../package.json');

const repository = 'https://github.com/okzgn/dx-server-js';
// The main address of the site, for the search engines: the sitemap, and the "canonical" and "alternate" links of each page.
// The links between the pages are relative.
const siteURL = 'https://dx-server.okzgn.com/';
const optionsPage = 'command-line';
// "folder" is the one of the language in "www/". "notes" are the words that start a note, and its kind.
const languages = {
    en: {
        readme: 'README.md',
        folder: '',
        notes: { Warning: 'warning', Tip: 'tip' },
        skip: 'Skip to the content',
        menu: 'Menu',
        close: 'Close',
        documentation: 'Documentation',
        version: 'Version',
        topic: 'Topic',
        wrong: 'Is something wrong or missing?',
        edit: 'Edit this page',
        steps: 'Previous and next page',
        previous: 'Previous',
        next: 'Next',
        sections: 'On this page'
    },
    es: {
        readme: 'README.es.md',
        folder: 'es/',
        notes: { Advertencia: 'warning', Consejo: 'tip' },
        skip: 'Ir al contenido',
        menu: 'Menú',
        close: 'Cerrar',
        documentation: 'Documentación',
        version: 'Versión',
        topic: 'Tema',
        wrong: '¿Hay algo incorrecto o falta algo?',
        edit: 'Editar esta página',
        steps: 'Página anterior y siguiente',
        previous: 'Anterior',
        next: 'Siguiente',
        sections: 'En esta página'
    }
};
// The ids of the elements that "www/site.js" adds to the pages.
const scriptIds = ['search', 'search-results', 'filter'];
// The icons of the notes, drawn with a line in a square of 16.
const noteIcons = {
    warning: 'M8 2.5l6 10.5H2zM8 6.5v3M8 11.2v.1',
    tip: 'M6 13.5h4M6.2 11.2c0-1.7-2-2.4-2-4.9a3.8 3.8 0 0 1 7.6 0c0 2.5-2 3.2-2 4.9z'
};

function escapeHTML(text){
    return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// The same anchor that GitHub gives to a heading.
function slugOf(heading){
    return heading.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().replace(/\s/g, '-');
}

function plainText(markdown){
    return markdown.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\*\*|`/g, '').replace(/\\\|/g, '|');
}

// The first cells of the tables of options: "`--port <number>`".
function optionOf(cell){
    const match = /^`--([a-z-]+)[^`]*`$/.exec(cell);
    return match ? match[1] : null;
}

// The longest word of code that is never split between two lines: it fits in the narrowest screens.
const longestWord = 30;

// The words of a command, each one in an element: the style sheet keeps them in one piece.
function codeWords(text, limit){
    return text.split(/(\s+)/).map(function(part){
        return part.trim() && !(part.length > limit) ? '<span>' + escapeHTML(part) + '</span>' : escapeHTML(part);
    }).join('');
}

// The commands. The style sheet writes the "$" before each one, so it is never copied.
function commandLines(text){
    return text.split(/(?<=\n)/).map(function(line){ return '<span class="run">' + codeWords(line) + '</span>'; }).join('');
}

// Code inside a text. "phrase" is the one that can continue in the next line: it has spaces, or a very long word.
function inlineCode(text){
    const isPhrase = text.includes(' ') || text.length > longestWord;
    return isPhrase ? '<code class="phrase">' + codeWords(text, longestWord) + '</code>' : '<code>' + escapeHTML(text) + '</code>';
}

function splitRow(line){
    return line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(function(cell){ return cell.trim(); });
}

// The README as pages: { title, slug, anchor, group, blocks, source }. A block is a heading, a paragraph, a list, a table, a
// quote or code. "source" is the Markdown of the page. "anchor" is the one of the heading in the README, and "slug" the one
// in the site.
function parse(markdown, readme){
    const pages = [];
    const lines = markdown.split(/\r?\n/);
    let group = '';
    // The introduction is only for the README: the site has its own home page.
    let index = lines.findIndex(function(line){ return line.startsWith('## '); });
    let start = index;

    const endPage = function(){
        const page = pages[pages.length - 1];
        // The last page of a group ends at the "##", not at the "###" that follows it.
        if(page && page.source === undefined){ page.source = lines.slice(start, index).join('\n').trim(); }
        start = index + 1;
    };

    const linesWhile = function(expression){
        const taken = [];
        while(index < lines.length && expression.test(lines[index])){ taken.push(lines[index++]); }
        return taken;
    };

    while(index < lines.length){
        const line = lines[index];
        const heading = /^(#{2,4}) (.+)$/.exec(line);
        const blocks = pages.length ? pages[pages.length - 1].blocks : [];

        if(heading){
            const text = heading[2];
            if(heading[1].length < 4){ endPage(); }
            if(heading[1].length === 2){ group = text; }
            else if(heading[1].length === 3){ pages.push({ title: plainText(text), slug: slugOf(text), anchor: slugOf(text), group, blocks: [] }); }
            else { blocks.push({ type: 'heading', text, slug: slugOf(text), anchor: slugOf(text) }); }
            index++;
        }
        else if(line.startsWith('```')){
            // "```json package.json": the language, and the name of the file.
            const [language, file] = line.slice(3).trim().split(' ');
            index++;
            const code = linesWhile(/^(?!```)/);
            index++;
            blocks.push({ type: 'code', language, file, text: code.join('\n') });
        }
        else if(line.startsWith('|')){
            const rows = linesWhile(/^\|/).map(splitRow);
            blocks.push({ type: 'table', head: rows[0], rows: rows.slice(2) });
        }
        else if(line.startsWith('* ')){
            blocks.push({ type: 'list', items: linesWhile(/^\* /).map(function(item){ return item.replace(/^\*\s+/, ''); }) });
        }
        else if(line.startsWith('> ')){
            blocks.push({ type: 'quote', text: linesWhile(/^> /).map(function(quote){ return quote.slice(2); }).join(' ') });
        }
        else if(line.trim()){
            const text = linesWhile(/^(?![#|>]|```|\* ).*\S/).join(' ');
            if(!text){ throw new Error(readme + ', line ' + (index + 1) + ': the documentation does not support this: ' + line); }
            blocks.push({ type: 'paragraph', text });
        }
        else { index++; }
    }
    endPage();
    return pages;
}

// A translation has the folders and the ids of the original: a page or a section has the same URL in every language, after
// the folder of the language. So both files need the same headings, tables, lists and notes, in the same order.
function followOriginal(pages, original, readme){
    const shapeOf = function(block){ return block.type + (block.rows || block.items ? ' of ' + (block.rows || block.items).length : ''); };
    const check = function(translated, expected, place){
        if(translated !== expected){ throw new Error(readme + ', ' + place + ': it has "' + translated + '" where README.md has "' + expected + '".'); }
    };
    check(pages.length + ' pages', original.length + ' pages', 'the whole file');
    pages.forEach(function(page, position){
        const source = original[position];
        const place = '"' + page.title + '" ("' + source.title + '")';
        check(page.blocks.map(shapeOf).join(', '), source.blocks.map(shapeOf).join(', '), place);
        page.slug = source.slug;
        page.blocks.forEach(function(block, index){ block.slug = source.blocks[index].slug; });
    });
    return pages;
}

// Where each anchor of the README is in the site: { page, id }.
function anchorsOf(pages, readme){
    const anchors = new Map();
    const add = function(slug, page, id){
        if(anchors.has(slug)){ throw new Error('Repeated heading in ' + readme + ': "' + slug + '".'); }
        anchors.set(slug, { page, id });
    };
    for(const page of pages){
        add(page.anchor, page, '');
        for(const block of page.blocks){
            if(block.type === 'heading'){ add(block.anchor, page, block.slug); }
        }
    }
    return anchors;
}

function folderOf(page, pages){
    return page === pages[0] ? '' : page.slug + '/';
}

// The whole URL of a folder of the site in a language.
function addressOf(code, folder){
    return siteURL + languages[code].folder + folder;
}

function createRenderer(pages, language){
    const anchors = anchorsOf(pages, language.readme);
    const options = new Set();
    for(const page of pages){
        if(page.slug !== optionsPage){ continue; }
        for(const block of page.blocks){
            for(const row of (block.rows || [])){
                const option = optionOf(row[0]);
                if(option){ options.add(option); }
            }
        }
    }

    // Relative URLs: the site works in any folder of any server.
    const urlBetween = function(from, to, id){
        if(from === to){ return id ? '#' + id : '#content'; }
        return (folderOf(from, pages) ? '../' : '') + (folderOf(to, pages) || (folderOf(from, pages) ? '' : './')) + (id ? '#' + id : '');
    };

    const urlOf = function(target, page){
        if(/^https?:/.test(target)){ return target; }
        if(!target.startsWith('#')){ return repository + '/blob/main/' + target; }
        const anchor = anchors.get(target.slice(1));
        if(!anchor){ throw new Error(language.readme + ' links to a heading that does not exist: "' + target + '".'); }
        return urlBetween(page, anchor.page, anchor.id);
    };

    // Bold, links and code. An option of the command line, in any page, links to its description.
    const inline = function(markdown, page, isLink){
        return markdown.split(/(`[^`]+`|\[[^\]]+\]\([^)]+\))/).map(function(part){
            if(part.startsWith('`')){
                const text = part.slice(1, -1).replace(/\\\|/g, '|');
                const code = inlineCode(text);
                const option = /^--([a-z-]+)(?![^ ])/.exec(text);
                if(isLink || !option || !options.has(option[1])){ return code; }
                const optionPage = pages.find(function(candidate){ return candidate.slug === optionsPage; });
                return '<a class="option" href="' + urlBetween(page, optionPage, option[1]) + '">' + code + '</a>';
            }
            const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
            if(link){ return '<a href="' + escapeHTML(urlOf(link[2], page)) + '">' + inline(link[1], page, true) + '</a>'; }
            return escapeHTML(part);
        }).join('').replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    };

    // Small screens show each row as a block. The roles keep the table a table for screen readers.
    const table = function(block, page){
        const isOptions = page.slug === optionsPage;
        const head = block.head.map(function(cell){ return '<th scope="col" role="columnheader">' + (cell ? inline(cell, page) : '<span class="hidden">' + language.topic + '</span>') + '</th>'; }).join('');
        const rows = block.rows.map(function(row){
            const option = isOptions ? optionOf(row[0]) : null;
            const cells = row.map(function(cell, position){
                if(position > 0){ return '<td role="cell" data-label="' + escapeHTML(plainText(block.head[position])) + '">' + inline(cell, page) + '</td>'; }
                const content = option ? '<a class="self" href="#' + option + '">' + inline(cell, page, true) + '</a>' : inline(cell, page);
                return '<th scope="row" role="rowheader">' + content + '</th>';
            }).join('');
            return '<tr role="row"' + (option ? ' id="' + option + '"' : '') + '>' + cells + '</tr>';
        }).join('\n');
        return '<table role="table"' + (isOptions && optionOf(block.rows[0][0]) ? ' class="options"' : '') + '>\n<thead role="rowgroup"><tr role="row">' + head + '</tr></thead>\n<tbody role="rowgroup">\n' + rows + '\n</tbody>\n</table>';
    };

    // "> ⚠️ **Warning:** text"
    const quote = function(block, page){
        const match = /^\S+ \*\*(\p{L}+):\*\* (.)(.*)$/u.exec(block.text);
        const kind = match && language.notes[match[1]];
        if(!kind){ throw new Error('Unknown kind of note in ' + language.readme + ': ' + block.text); }
        return '<aside class="note ' + kind + '"><svg class="icon" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="' + noteIcons[kind] + '"/></svg><strong>' + match[1] + '</strong><p>' + inline(match[2].toUpperCase() + match[3], page) + '</p></aside>';
    };

    const render = {
        heading: function(block, page){
            return '<h2 id="' + block.slug + '"><a class="self" href="#' + block.slug + '">' + inline(block.text, page, true) + '</a></h2>';
        },
        paragraph: function(block, page){ return '<p>' + inline(block.text, page) + '</p>'; },
        list: function(block, page){
            return '<ul>\n' + block.items.map(function(item){ return '<li>' + inline(item, page) + '</li>'; }).join('\n') + '\n</ul>';
        },
        table,
        quote,
        code: function(block){
            // A long command continues in the next line, as in a terminal. A file keeps its lines.
            const isTerminal = block.language === 'bash' || block.language === 'console';
            const code = block.language === 'bash' ? commandLines(block.text) : (isTerminal ? codeWords(block.text) : highlight(block.text, block.language));
            const pre = '<pre class="' + (isTerminal ? 'terminal' : 'file') + '" tabindex="0"><code>' + code + '</code></pre>';
            return block.file ? '<figure class="code"><figcaption>' + escapeHTML(block.file) + '</figcaption>' + pre + '</figure>' : pre;
        }
    };

    return {
        urlBetween,
        inline,
        page: function(page){
            return page.blocks.map(function(block){ return render[block.type](block, page); }).join('\n');
        }
    };
}

// Comments, strings and keywords, by weight and tone: the site has no colors.
function highlight(code, language){
    if(!['javascript', 'json', 'html'].includes(language)){ return escapeHTML(code); }
    const tokens = /(\/\/[^\n]*)|('[^'\n]*'|"(?:\\.|[^"\\\n])*")|\b(const|function|return|if|export|default|module)\b/g;
    let html = '';
    let last = 0;
    for(const match of code.matchAll(tokens)){
        const tag = match[1] ? 'i' : (match[2] ? 'span' : 'b');
        if(tag === 'b' && language !== 'javascript'){ continue; }
        html += escapeHTML(code.slice(last, match.index)) + '<' + tag + '>' + escapeHTML(match[0]) + '</' + tag + '>';
        last = match.index + match[0].length;
    }
    return html + escapeHTML(code.slice(last));
}

// The header or the footer of the home page, with its relative URLs seen from another folder.
function sharedPart(home, tag, toRoot){
    const match = new RegExp('<' + tag + '[\\s\\S]*?</' + tag + '>').exec(home);
    return match[0].replace(/(href|data-root)="(?!https?:|#)([^"]*)"/g, function(attribute, name, url){ return name + '="' + toRoot + url.replace(/^\.\//, '') + '"'; });
}

// The header, with the mark of the link that leads to this page or to its group of pages. The link to the other language
// leads to the same page.
function headerOf(home, toRoot, page, pages){
    const isOptions = page.slug === optionsPage;
    const link = 'href="' + toRoot + 'docs/' + (isOptions ? optionsPage + '/' : '') + '"';
    const translation = /(<a class="tool lang" href="[^"]*)"/;
    const header = sharedPart(home, 'header', toRoot).replace(translation, function(match, start){ return start + 'docs/' + folderOf(page, pages) + '"'; });
    if(!header.includes(link) || !translation.test(header)){ throw new Error('The header of the home page has no link with ' + link + ', or no link to the other language.'); }
    return header.replace(link, function(){ return link + ' aria-current="' + (isOptions || page === pages[0] ? 'page' : 'true') + '"'; });
}

// The Markdown of a page, to use it outside of the site: its links have the whole URL.
function markdownOf(page, language){
    const source = page.source.replace(/^####/gm, '##').replace(/\]\((?!https?:)([^)]+)\)/g, function(match, target){
        // GitHub shows README.md in the page of the repository, and only that one.
        const file = target.startsWith('#') && language.readme !== 'README.md' ? language.readme : '';
        return '](' + repository + (target.startsWith('#') && !file ? '' : '/blob/main/' + file) + target + ')';
    });
    return '# DX Server ' + version + ': ' + page.title + '\n\n' + source + '\n';
}

function descriptionOf(page){
    const paragraph = page.blocks.find(function(block){ return block.type === 'paragraph'; });
    return plainText(paragraph.text).replace(/:$/, '.');
}

// The sections of the current page are also in the list of pages, for the screens without room for "On this page".
function navigation(page, pages, renderer, sectionLinks){
    const groups = Array.from(new Set(pages.map(function(entry){ return entry.group; })));
    return groups.map(function(group){
        const links = pages.filter(function(entry){ return entry.group === group; }).map(function(entry){
            const isCurrent = entry === page;
            const link = '<a href="' + (isCurrent ? '#content" aria-current="page' : renderer.urlBetween(page, entry, '')) + '">' + escapeHTML(entry.title) + '</a>';
            return '<li>' + link + (isCurrent && sectionLinks ? '<ul class="here">\n' + sectionLinks + '\n</ul>' : '') + '</li>';
        }).join('\n');
        return '<p>' + escapeHTML(group) + '</p>\n<ul>\n' + links + '\n</ul>';
    }).join('\n');
}

function pageHTML(page, pages, renderer, home, code){
    const language = languages[code];
    // The folder of the language, and the one of the whole site, which has the styles and the scripts.
    const toRoot = folderOf(page, pages) ? '../../' : '../';
    const toSite = toRoot + (language.folder ? '../' : '');
    const folder = 'docs/' + folderOf(page, pages);
    const alternates = Object.keys(languages).map(function(name){
        return '<link rel="alternate" hreflang="' + name + '" href="' + addressOf(name, folder) + '">';
    }).join('\n');
    const position = pages.indexOf(page);
    const sectionLinks = page.blocks.filter(function(block){ return block.type === 'heading'; }).map(function(section){
        return '<li><a href="#' + section.slug + '">' + renderer.inline(section.text, page, true) + '</a></li>';
    }).join('\n');
    const step = function(entry, className, label){
        return entry ? '<a class="' + className + '" href="' + renderer.urlBetween(page, entry, '') + '"><span>' + label + '</span>' + escapeHTML(entry.title) + '</a>' : '';
    };

    const html = `<!DOCTYPE html>
<!-- Generated from ${language.readme}: edit that file and run "npm run docs". -->
<html lang="${code}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHTML(page.title)} · DX Server</title>
<meta name="description" content="${escapeHTML(descriptionOf(page))}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="DX Server">
<meta property="og:title" content="${escapeHTML(page.title)} · DX Server">
<meta property="og:description" content="${escapeHTML(descriptionOf(page))}">
<meta name="color-scheme" content="light">
<meta name="theme-color" content="#ffffff">
<link rel="icon" href="${toSite}favicon.svg" type="image/svg+xml">
<link rel="canonical" href="${addressOf(code, folder)}">
${alternates}
<link rel="alternate" href="index.md" type="text/markdown">
<link rel="preload" href="${toSite}fonts/funnel-sans.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="${toSite}fonts/jetbrains-mono.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${toSite}site.css">
<script src="${toSite}site.js"></script>
</head>
<body class="docs">
<a class="skip" href="#content">${language.skip}</a>
${headerOf(home, toRoot, page, pages)}
<div class="bar"><button type="button" popovertarget="pages">${language.menu}</button><span>${escapeHTML(page.group)}</span></div>
<div class="columns">
<nav id="pages" class="pages" aria-label="${language.documentation}" popover>
<button type="button" class="close" popovertarget="pages" popovertargetaction="hide">${language.close}</button>
${navigation(page, pages, renderer, sectionLinks)}
<p class="version">${language.version} ${version}</p>
</nav>
<main id="content" tabindex="-1">
<article>
<div class="head">
<p>${escapeHTML(page.group)}</p>
<h1>${escapeHTML(page.title)}</h1>
</div>
${renderer.page(page)}
</article>
<p class="edit">${language.wrong} <a href="${repository}/edit/main/${language.readme}">${language.edit}</a></p>
<nav class="steps" aria-label="${language.steps}">
${[step(pages[position - 1], 'previous', language.previous), step(pages[position + 1], 'next', language.next)].filter(Boolean).join('\n')}
</nav>
</main>
<div class="sections">
${sectionLinks ? '<nav aria-label="' + language.sections + '">\n<p>' + language.sections + '</p>\n<ul>\n' + sectionLinks + '\n</ul>\n</nav>' : ''}
</div>
</div>
${sharedPart(home, 'footer', toRoot)}
</body>
</html>
`;

    // A heading with the name of an option, or of an element that the scripts of the site add, would break their links.
    const ids = Array.from(html.matchAll(/\sid="([^"]+)"/g), function(match){ return match[1]; }).concat(scriptIds);
    const repeated = ids.find(function(id, position){ return ids.indexOf(id) !== position; });
    if(repeated){ throw new Error(language.readme + ', "' + page.title + '": two elements of its page would have the id "' + repeated + '". Rename the heading.'); }
    return html;
}

// What the search box reads: one entry for each page, section and option.
function searchIndex(pages){
    const entries = [];
    for(const page of pages){
        const url = folderOf(page, pages);
        let entry = { page: page.title, title: '', url, text: '' };
        entries.push(entry);
        for(const block of page.blocks){
            if(block.type === 'heading'){
                entry = { page: page.title, title: plainText(block.text), url: url + '#' + block.slug, text: '' };
                entries.push(entry);
                continue;
            }
            for(const row of (block.rows || [])){
                const option = page.slug === optionsPage && optionOf(row[0]);
                if(option){ entries.push({ page: page.title, title: plainText(row[0]), url: url + '#' + option, text: plainText(row[2]) }); }
                else { entry.text += ' ' + plainText(row.join(' ')); }
            }
            // A note without its emoji.
            const text = block.type === 'quote' ? block.text.replace(/^\S+ /, '') : block.text;
            entry.text += ' ' + plainText(text || (block.items || []).join(' '));
        }
    }
    return '[\n' + entries.map(function(entry){
        entry.text = entry.text.replace(/\s+/g, ' ').trim();
        return JSON.stringify(entry);
    }).join(',\n') + '\n]\n';
}

function docsFolderOf(code){ return path.join(root, 'www', languages[code].folder, 'docs'); }

// Every file of the documentation in a language: { "build-ingestion/index.html": "<!DOCTYPE html>..." }
function build(code){
    const language = languages[code];
    const pagesOf = function(readme){ return parse(fs.readFileSync(path.join(root, readme), 'utf8'), readme); };
    const original = pagesOf(languages.en.readme);
    const pages = code === 'en' ? original : followOriginal(pagesOf(language.readme), original, language.readme);
    const home = fs.readFileSync(path.join(root, 'www', language.folder, 'index.html'), 'utf8').replace(/\r\n/g, '\n');
    const renderer = createRenderer(pages, language);
    const files = { 'search.json': searchIndex(pages) };
    for(const page of pages){
        files[folderOf(page, pages) + 'index.html'] = pageHTML(page, pages, renderer, home, code);
        files[folderOf(page, pages) + 'index.md'] = markdownOf(page, language);
    }
    return files;
}

// The home page and the pages of the documentation, each one with its translations: they have the same folders in every
// language.
function sitemap(){
    const readme = languages.en.readme;
    const pages = parse(fs.readFileSync(path.join(root, readme), 'utf8'), readme);
    const folders = [''].concat(pages.map(function(page){ return 'docs/' + folderOf(page, pages); }));
    const entries = Object.keys(languages).flatMap(function(code){
        return folders.map(function(folder){
            const alternates = Object.keys(languages).map(function(name){
                return '    <xhtml:link rel="alternate" hreflang="' + name + '" href="' + addressOf(name, folder) + '"/>\n';
            }).join('');
            return '  <url>\n    <loc>' + addressOf(code, folder) + '</loc>\n' + alternates + '  </url>\n';
        });
    });
    return '<?xml version="1.0" encoding="UTF-8"?>\n<!-- Generated by "npm run docs". -->\n'
        + '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n' + entries.join('') + '</urlset>\n';
}

if(require.main === module){
    // Nothing is written if a language has an error.
    const results = Object.keys(languages).map(function(code){ return { folder: docsFolderOf(code), files: build(code) }; });
    for(const { folder, files } of results){
        // Pages whose heading was renamed or removed must not stay.
        fs.rmSync(folder, { recursive: true, force: true });
        for(const name of Object.keys(files)){
            const file = path.join(folder, name);
            fs.mkdirSync(path.dirname(file), { recursive: true });
            fs.writeFileSync(file, files[name]);
        }
        console.log('Generated: ' + Object.keys(files).length + ' files in ' + path.relative(process.cwd(), folder) + '.');
    }
    fs.writeFileSync(path.join(root, 'www', 'sitemap.xml'), sitemap());
}

module.exports = {
    build,
    docsFolderOf,
    languages: Object.keys(languages),
    sitemap,
    siteURL
};
