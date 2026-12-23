/*
DX Server documentation: theme, search, copy buttons, and the marks of the current section. The pages can be read without
it. It is loaded in the <head>, so the theme is set before the first paint.
*/
'use strict';

(function(){
    const themeKey = 'dx-server-docs-theme';
    const themes = ['system', 'light', 'dark'];
    const grounds = { light: '#ebebeb', dark: '#0b0b0b' };
    const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
    // Without "light-dark()" the style sheet only has the light theme.
    const hasThemes = typeof CSS !== 'undefined' && CSS.supports('color', 'light-dark(#000, #fff)');

    // The storage can be blocked by the browser: the theme is just not remembered.
    function storedTheme(){
        try { return themes.includes(localStorage.getItem(themeKey)) ? localStorage.getItem(themeKey) : 'system'; }
        catch(e){ return 'system'; }
    }

    let theme = hasThemes ? storedTheme() : 'system';

    function applyTheme(){
        if(theme === 'system'){ delete document.documentElement.dataset.theme; }
        else { document.documentElement.dataset.theme = theme; }
        // The color that phones give to their own bars.
        for(const meta of document.querySelectorAll('meta[name="theme-color"]')){
            meta.content = grounds[theme] || grounds[/dark/.test(meta.getAttribute('media')) ? 'dark' : 'light'];
        }
    }

    applyTheme();

    function create(tag, properties, children){
        const element = Object.assign(document.createElement(tag), properties);
        element.append(...(children || []));
        return element;
    }

    function icon(path){
        const template = document.createElement('template');
        template.innerHTML = '<svg viewBox="0 0 18 18" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" d="' + path + '"/></svg>';
        return template.content.firstChild;
    }

    function addThemeButton(header){
        if(!hasThemes){ return; }
        const button = create('button', { type: 'button', className: 'tool theme' });
        const paths = { system: 'M2 3h14v9H2zM6 16h6', light: 'M9 6a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM9 0v3M9 15v3M0 9h3M15 9h3', dark: 'M15 11A7 7 0 0 1 7 3a7 7 0 1 0 8 8z' };
        const change = function(next){
            theme = next;
            // Every color changes at once: nothing fades.
            document.documentElement.classList.add('switching');
            applyTheme();
            button.replaceChildren(icon(paths[theme]));
            button.title = 'Theme: ' + theme;
            button.setAttribute('aria-label', 'Theme: ' + theme + '. Change it');
            setTimeout(function(){ document.documentElement.classList.remove('switching'); }, 100);
        };
        button.addEventListener('click', function(){
            change(themes[(themes.indexOf(theme) + 1) % themes.length]);
            try { localStorage.setItem(themeKey, theme); }
            catch(e){ /* It lasts until the page is closed. */ }
        });
        // The other open tabs of the site follow.
        addEventListener('storage', function(event){
            if(event.key === themeKey || event.key === null){ change(storedTheme()); }
        });
        change(theme);
        header.append(button);
    }

    // Each command or file gets a button to copy it. The text is read when it is pressed: some commands change.
    function addCopyButtons(){
        const status = create('p', { className: 'hidden' });
        status.setAttribute('role', 'status');
        document.body.append(status);

        for(const pre of document.querySelectorAll('pre')){
            const button = create('button', { type: 'button', className: 'copy', textContent: 'Copy' });
            const sample = create('div', { className: 'sample' });
            pre.replaceWith(sample);
            sample.append(pre, button);
            let timeout;
            button.addEventListener('click', async function(){
                let copied = true;
                try { await navigator.clipboard.writeText(pre.textContent); }
                catch(e){
                    // Without permission (or without HTTPS), the text is left selected to copy it with the keyboard.
                    copied = false;
                    getSelection().selectAllChildren(pre);
                }
                button.textContent = copied ? 'Copied' : 'Press ' + (isMac ? '⌘C' : 'Ctrl+C');
                status.textContent = button.textContent;
                clearTimeout(timeout);
                timeout = setTimeout(function(){
                    button.textContent = 'Copy';
                    status.textContent = '';
                }, 2000);
            });
        }
    }

    // "--watch-command" and "watch command" are the same search.
    function normalized(text){ return text.toLowerCase().replace(/-+/g, ' ').trim(); }

    // Points of an entry for the words of a search: every word has to be in it. 0 when one is missing.
    function points(entry, words){
        const title = normalized(entry.title || entry.page);
        const page = normalized(entry.page);
        const text = normalized(entry.text);
        let total = title.replace(/ <.*/, '') === words.join(' ') ? 20 : 0;
        for(const word of words){
            if(title.startsWith(word)){ total += entry.title ? 12 : 16; }
            else if(title.includes(word)){ total += 8; }
            else if(page.includes(word)){ total += 3; }
            else if(text.includes(word)){ total += 1; }
            else { return 0; }
        }
        return total;
    }

    // The text around the first word that was found.
    function excerpt(text, words){
        const lower = text.toLowerCase();
        const found = words.map(function(word){ return lower.indexOf(word); }).filter(function(position){ return position !== -1; });
        const start = found.length && Math.min(...found) > 40 ? text.lastIndexOf(' ', Math.min(...found) - 20) + 1 : 0;
        return (start ? '… ' : '') + text.slice(start, start + 160);
    }

    // The text with the words of the search marked.
    function marked(text, words){
        if(!words.length){ return [text]; }
        const escaped = words.map(function(word){ return word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); });
        return text.split(new RegExp('(' + escaped.join('|') + ')', 'i')).map(function(part, position){
            return position % 2 ? create('mark', { textContent: part }) : part;
        });
    }

    function addSearch(header, docsURL){
        const input = create('input', { type: 'search', id: 'search', placeholder: 'Search the documentation', autocomplete: 'off', spellcheck: false });
        const list = create('ul', { id: 'search-results' });
        const message = create('p', { className: 'message' });
        const key = function(name){ return create('kbd', { textContent: name }); };
        const keys = create('p', { className: 'keys' }, [
            create('span', {}, [key('↑'), key('↓'), 'Move']),
            create('span', {}, [key('Enter'), 'Open']),
            create('span', {}, [key('Esc'), 'Close'])
        ]);
        const dialog = create('dialog', { className: 'search' }, [input, message, list, keys]);
        const button = create('button', { type: 'button', className: 'tool' }, [
            icon('M7.5 2a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11zM11.5 11.5L17 17'),
            create('span', { textContent: 'Search' }),
            create('kbd', { textContent: isMac ? '⌘K' : 'Ctrl K' })
        ]);
        let entries;
        let selected = 0;

        dialog.setAttribute('aria-label', 'Search the documentation');
        button.setAttribute('aria-label', 'Search the documentation');
        button.setAttribute('aria-keyshortcuts', isMac ? 'Meta+K' : 'Control+K');
        keys.setAttribute('aria-hidden', 'true');
        message.setAttribute('role', 'status');
        list.setAttribute('role', 'listbox');
        list.setAttribute('aria-label', 'Results');
        for(const [name, value] of Object.entries({ role: 'combobox', 'aria-expanded': 'true', 'aria-controls': list.id, 'aria-autocomplete': 'list', 'aria-label': 'Search the documentation' })){
            input.setAttribute(name, value);
        }

        // The message is always read by screen readers. It is only seen when there is no list.
        function say(text, isSeen){
            message.textContent = text;
            message.classList.toggle('hidden', !isSeen);
        }

        function select(position){
            const results = list.children;
            if(!results.length){ return input.removeAttribute('aria-activedescendant'); }
            selected = (position + results.length) % results.length;
            Array.from(results).forEach(function(result, index){ result.setAttribute('aria-selected', String(index === selected)); });
            results[selected].scrollIntoView({ block: 'nearest' });
            input.setAttribute('aria-activedescendant', results[selected].id);
        }

        function search(){
            if(!entries){ return; }
            const words = normalized(input.value).split(/\s+/).filter(Boolean);
            // Without a search, the list is the pages: the box is also a way to go to any of them.
            const results = !words.length ? entries.filter(function(entry){ return !entry.title; }) :
                entries.map(function(entry){ return { entry, points: points(entry, words) }; })
                    .filter(function(result){ return result.points > 0; })
                    .sort(function(a, b){ return b.points - a.points; }).slice(0, 12)
                    .map(function(result){ return result.entry; });

            if(!results.length){ say('Nothing found for “' + input.value.trim() + '”.', true); }
            else if(!words.length){ say(results.length + ' pages. Type an option, a file or a message of the terminal.', false); }
            else { say(results.length === 1 ? '1 result' : results.length + ' results', false); }

            list.replaceChildren(...results.map(function(entry, index){
                const link = create('a', { href: docsURL + entry.url, tabIndex: -1 }, [
                    create('strong', {}, marked(entry.title || entry.page, words))
                ]);
                if(entry.title){ link.append(create('small', { textContent: entry.page })); }
                link.append(create('span', {}, marked(excerpt(entry.text, words), words)));
                link.addEventListener('click', function(){ dialog.close(); });
                const item = create('li', { id: 'search-result-' + index }, [link]);
                item.setAttribute('role', 'option');
                item.addEventListener('mousemove', function(){ if(selected !== index){ select(index); } });
                return item;
            }));
            list.scrollTop = 0;
            select(0);
        }

        async function open(){
            if(dialog.open){ return; }
            dialog.showModal();
            input.select();
            if(!entries){
                say('Loading…', true);
                try {
                    const response = await fetch(docsURL + 'search.json');
                    if(!response.ok){ throw new Error('status ' + response.status); }
                    entries = await response.json();
                }
                catch(e){
                    say('The search could not be loaded (' + e.message + ').', true);
                    return;
                }
            }
            search();
        }

        input.addEventListener('input', search);
        input.addEventListener('keydown', function(event){
            if(event.key === 'ArrowDown'){ event.preventDefault(); select(selected + 1); }
            else if(event.key === 'ArrowUp'){ event.preventDefault(); select(selected - 1); }
            // The first "Escape" only empties a search field.
            else if(event.key === 'Escape'){ event.preventDefault(); dialog.close(); }
            else if(event.key === 'Enter' && list.children[selected]){ event.preventDefault(); list.children[selected].firstChild.click(); }
        });
        // A click outside of the box is a click on the dialog itself.
        dialog.addEventListener('click', function(event){ if(event.target === dialog){ dialog.close(); } });
        button.addEventListener('click', open);
        document.addEventListener('keydown', function(event){
            const isTyping = /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName) || event.target.isContentEditable;
            if((event.key.toLowerCase() === 'k' && (event.ctrlKey || event.metaKey) && !event.altKey) || (event.key === '/' && !isTyping && !event.ctrlKey && !event.metaKey && !event.altKey)){
                event.preventDefault();
                open();
            }
        });
        header.append(button);
        document.body.append(dialog);
    }

    // The command line page: only the options that contain the text.
    function addOptionsFilter(){
        const tables = Array.from(document.querySelectorAll('table.options'));
        if(!tables.length){ return; }

        const input = create('input', { type: 'search', id: 'filter', placeholder: 'port, certificate, watch…', autocomplete: 'off', spellcheck: false });
        const message = create('p', { hidden: true });
        message.setAttribute('role', 'status');
        const article = document.querySelector('article');
        const first = tables[0].previousElementSibling;
        article.insertBefore(create('div', { className: 'filter' }, [create('label', {}, ['Filter the options', input]), message]), first);

        // What is after a heading, until the next one, belongs to it.
        const sections = [];
        for(let element = first; element; element = element.nextElementSibling){
            if(element.tagName === 'H2'){ sections.push([]); }
            sections[sections.length - 1].push(element);
        }

        input.addEventListener('input', function(){
            const words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
            let count = 0;
            for(const section of sections){
                const rows = section.flatMap(function(element){ return Array.from(element.querySelectorAll('tr[id]')); });
                for(const row of rows){
                    const text = row.textContent.toLowerCase();
                    row.hidden = !words.every(function(word){ return text.includes(word); });
                    if(!row.hidden){ count++; }
                }
                const isEmpty = words.length > 0 && !rows.some(function(row){ return !row.hidden; });
                for(const element of section){ element.hidden = isEmpty; }
            }
            message.hidden = !words.length;
            message.textContent = count === 1 ? '1 option' : (count || 'No') + ' options';
        });
        input.addEventListener('keydown', function(event){
            if(event.key === 'Escape' && input.value){
                input.value = '';
                input.dispatchEvent(new Event('input'));
            }
        });

        // A link to an option that the filter hides shows every option again.
        addEventListener('hashchange', function(){
            const target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
            if(target && target.closest('[hidden]')){
                input.value = '';
                input.dispatchEvent(new Event('input'));
                target.scrollIntoView();
            }
        });
    }

    // Marks the section that is being read, in "On this page" and in the list of pages of the screens without room for it.
    function markCurrentSection(){
        const lists = Array.from(document.querySelectorAll('.sections ul, .pages .here'), function(list){ return Array.from(list.querySelectorAll('a')); });
        const headings = (lists[0] || []).map(function(link){ return document.getElementById(decodeURIComponent(link.hash.slice(1))); });
        if(!headings.length){ return; }

        let isWaiting = false;
        const update = function(){
            isWaiting = false;
            const isAtEnd = innerHeight + scrollY >= document.documentElement.scrollHeight - 4;
            let current = isAtEnd && scrollY > 0 ? headings.length - 1 : -1;
            if(current === -1){
                headings.forEach(function(heading, index){ if(heading.getBoundingClientRect().top < innerHeight * 0.3){ current = index; } });
            }
            for(const links of lists){
                links.forEach(function(link, index){
                    if(index === current){ link.setAttribute('aria-current', 'location'); }
                    else { link.removeAttribute('aria-current'); }
                });
            }
        };
        addEventListener('scroll', function(){
            if(!isWaiting){ isWaiting = true; requestAnimationFrame(update); }
        }, { passive: true });
        addEventListener('resize', update);
        update();
    }

    document.addEventListener('DOMContentLoaded', function(){
        const header = document.querySelector('.top');
        addSearch(header, header.dataset.root + 'docs/');
        addThemeButton(header);
        addCopyButtons();
        addOptionsFilter();
        markCurrentSection();

        const pages = document.getElementById('pages');
        if(!pages){ return; }
        // The list of pages keeps the current one in sight, and the menu of small screens closes with a link of the same page.
        const current = pages.querySelector('[aria-current="page"]');
        const center = function(){ pages.scrollTop = current.offsetTop - pages.clientHeight / 2; };
        center();
        pages.addEventListener('toggle', center);
        pages.addEventListener('click', function(event){
            if(event.target.closest('a') && pages.hidePopover && pages.matches(':popover-open')){ pages.hidePopover(); }
        });
    });
})();
