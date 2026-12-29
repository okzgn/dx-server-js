/*
DX Server documentation: theme, search, copy buttons, and the marks of the current section. The pages can be read without
it. It is loaded in the <head>, so the theme is set before the first paint.
*/
'use strict';

(function(){
    // What the scripts write, in the language of the page.
    const texts = {
        en: {
            themes: { light: 'Light', dark: 'Dark', system: 'System' },
            theme: 'Theme',
            changeTheme: { light: 'Light theme', dark: 'Dark theme' },
            copy: 'Copy',
            copied: 'Copied',
            press: 'Press ',
            copyPage: 'Copy page',
            search: 'Search',
            searchAll: 'Search the documentation',
            move: 'Move',
            open: 'Open',
            close: 'Close',
            results: 'Results',
            loading: 'Loading…',
            notLoaded: function(reason){ return 'The search could not be loaded (' + reason + ').'; },
            notFound: function(search){ return 'Nothing found for “' + search + '”.'; },
            pages: function(count){ return count + ' pages. Type an option, a file or a message of the terminal.'; },
            found: function(count){ return count === 1 ? '1 result' : count + ' results'; },
            filter: 'Filter the options',
            filterExample: 'port, certificate, watch…',
            options: function(count){ return count === 1 ? '1 option' : (count || 'No') + ' options'; }
        },
        es: {
            themes: { light: 'Claro', dark: 'Oscuro', system: 'Sistema' },
            theme: 'Tema',
            changeTheme: { light: 'Tema claro', dark: 'Tema oscuro' },
            copy: 'Copiar',
            copied: 'Copiado',
            press: 'Pulse ',
            copyPage: 'Copiar página',
            search: 'Buscar',
            searchAll: 'Buscar en la documentación',
            move: 'Mover',
            open: 'Abrir',
            close: 'Cerrar',
            results: 'Resultados',
            loading: 'Cargando…',
            notLoaded: function(reason){ return 'No se pudo cargar la búsqueda (' + reason + ').'; },
            notFound: function(search){ return 'No se encontró nada para «' + search + '».'; },
            pages: function(count){ return count + ' páginas. Escriba una opción, un archivo o un mensaje de la terminal.'; },
            found: function(count){ return count === 1 ? '1 resultado' : count + ' resultados'; },
            filter: 'Filtrar las opciones',
            filterExample: 'puerto, certificado, vigilar…',
            options: function(count){ return count === 1 ? '1 opción' : (count || 'Ninguna') + (count ? ' opciones' : ' opción'); }
        }
    }[document.documentElement.lang];
    const themeKey = 'dx-server-theme';
    const themes = texts.themes;
    // The color that phones give to their own bars: the one of the page.
    const pageColors = { light: '#ffffff', dark: '#212121' };
    const systemIsDark = matchMedia('(prefers-color-scheme: dark)');
    const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
    // Without "light-dark()" the style sheet only has the light theme.
    const hasThemes = typeof CSS !== 'undefined' && CSS.supports('color', 'light-dark(#000, #fff)');
    // Drawn with a line, in a square of 16.
    const drawings = {
        light: 'M8 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM8 1v1.5M8 13.5V15M1 8h1.5M13.5 8H15M3 3l1.1 1.1M11.9 11.9L13 13M13 3l-1.1 1.1M4.1 11.9L3 13',
        dark: 'M13.5 9.6A5.8 5.8 0 0 1 6.4 2.5a5.8 5.8 0 1 0 7.1 7.1z',
        system: 'M2.5 3h11a1 1 0 0 1 1 1v6.5a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM5.5 14h5M8 11.5V14',
        search: 'M7 2.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9zM10.3 10.3L14 14',
        copy: 'M6.5 5.5h6a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-6a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1zM10.5 5.5v-2a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2',
        done: 'M3 8.5l3.2 3.2L13 4.8'
    };

    // The storage can be blocked by the browser: the theme is just not remembered.
    function storedTheme(){
        try { return themes[localStorage.getItem(themeKey)] ? localStorage.getItem(themeKey) : 'light'; }
        catch(e){ return 'light'; }
    }

    let theme = hasThemes ? storedTheme() : 'light';

    // What is seen: "system" is one of the other two.
    function seenTheme(){ return theme !== 'system' ? theme : (systemIsDark.matches ? 'dark' : 'light'); }

    function applyTheme(){
        document.documentElement.dataset.theme = theme;
        document.querySelector('meta[name="color-scheme"]').content = theme === 'system' ? 'light dark' : theme;
        document.querySelector('meta[name="theme-color"]').content = pageColors[seenTheme()];
    }

    applyTheme();

    function create(tag, properties, children){
        const element = Object.assign(document.createElement(tag), properties);
        element.append(...(children || []));
        return element;
    }

    function icon(name){
        const template = document.createElement('template');
        template.innerHTML = '<svg class="icon" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="' + drawings[name] + '"/></svg>';
        return template.content.firstChild;
    }

    // The button of the header goes from light to dark and back. The footer has the three options.
    function addThemes(header, footer){
        if(!hasThemes){ return; }
        const button = create('button', { type: 'button', className: 'tool' });
        const choices = Object.keys(themes).map(function(name){ return create('input', { type: 'radio', name: 'theme', value: name, title: themes[name], ariaLabel: themes[name] }); });
        const legend = create('legend', { className: 'hidden', textContent: texts.theme });
        footer.append(create('fieldset', { className: 'themes' }, [legend].concat(choices.map(function(choice){ return create('label', {}, [icon(choice.value), choice]); }))));
        header.append(button);

        const show = function(){
            const other = seenTheme() === 'dark' ? 'light' : 'dark';
            // Every color changes at once: nothing fades.
            document.documentElement.classList.add('switching');
            applyTheme();
            button.replaceChildren(icon(other));
            button.title = texts.changeTheme[other];
            button.setAttribute('aria-label', button.title);
            for(const choice of choices){ choice.checked = choice.value === theme; }
            setTimeout(function(){ document.documentElement.classList.remove('switching'); }, 100);
        };
        const choose = function(next){
            theme = next;
            show();
            try { localStorage.setItem(themeKey, theme); }
            catch(e){ /* It lasts until the page is closed. */ }
        };
        button.addEventListener('click', function(){ choose(seenTheme() === 'dark' ? 'light' : 'dark'); });
        for(const choice of choices){ choice.addEventListener('change', function(){ choose(choice.value); }); }
        systemIsDark.addEventListener('change', show);
        // The other open tabs of the site follow.
        addEventListener('storage', function(event){
            if(event.key === themeKey || event.key === null){ theme = storedTheme(); show(); }
        });
        show();
    }

    // "copy" does the work of the button. What happened is seen in the button, and read aloud.
    function onCopy(button, status, copy){
        const content = Array.from(button.childNodes);
        const label = button.getAttribute('aria-label');
        let timeout;
        button.addEventListener('click', async function(){
            const isCopied = await copy();
            const message = isCopied ? texts.copied : texts.press + (isMac ? '⌘C' : 'Ctrl+C');
            button.replaceChildren(...(isCopied ? [icon('done')].concat(label ? [] : [message]) : [message]));
            if(label){ button.setAttribute('aria-label', message); }
            status.textContent = message;
            clearTimeout(timeout);
            timeout = setTimeout(function(){
                button.replaceChildren(...content);
                if(label){ button.setAttribute('aria-label', label); }
                status.textContent = '';
            }, 2000);
        });
    }

    // Each command or file gets a button to copy it. The text is read when it is pressed: some commands change.
    function addCopyButtons(status){
        for(const pre of document.querySelectorAll('pre')){
            const button = create('button', { type: 'button', className: 'copy', title: texts.copy, ariaLabel: texts.copy }, [icon('copy')]);
            const caption = pre.previousElementSibling;
            if(caption && caption.tagName === 'FIGCAPTION'){ caption.append(button); }
            else {
                const sample = create('div', { className: 'sample' });
                pre.replaceWith(sample);
                sample.append(pre, button);
            }
            onCopy(button, status, async function(){
                try { await navigator.clipboard.writeText(pre.textContent); }
                catch(e){
                    // Without permission (or without HTTPS), the text is left selected to copy it with the keyboard.
                    getSelection().selectAllChildren(pre);
                    return false;
                }
                return true;
            });
        }
    }

    // The whole page as Markdown, to give it to an assistant or to keep it in your notes. It is a file next to the page.
    function addCopyPage(status){
        const head = document.querySelector('.head p');
        if(!head){ return; }
        const button = create('button', { type: 'button', className: 'copy-page' }, [icon('copy'), texts.copyPage]);
        head.after(button);
        onCopy(button, status, async function(){
            const text = fetch('index.md').then(function(response){
                if(!response.ok){ throw new Error('status ' + response.status); }
                return response.text();
            });
            // Safari only lets a click copy: it gets the promise of the text, not the text.
            try { await navigator.clipboard.write([new ClipboardItem({ 'text/plain': text.then(function(content){ return new Blob([content], { type: 'text/plain' }); }) })]); }
            catch(e){ location.href = 'index.md'; }
            return true;
        });
    }

    // Without capital letters nor accents: "compilacion" finds "compilación". It keeps the length of the text.
    function plain(text){ return text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }

    // "--watch-command" and "watch command" are the same search.
    function normalized(text){ return plain(text).replace(/-+/g, ' ').trim(); }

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
        const lower = plain(text);
        const found = words.map(function(word){ return lower.indexOf(word); }).filter(function(position){ return position !== -1; });
        const start = found.length && Math.min(...found) > 40 ? text.lastIndexOf(' ', Math.min(...found) - 20) + 1 : 0;
        return (start ? '… ' : '') + text.slice(start, start + 160);
    }

    // The text with the words of the search marked.
    function marked(text, words){
        if(!words.length){ return [text]; }
        const escaped = words.map(function(word){ return word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); });
        let start = 0;
        return plain(text).split(new RegExp('(' + escaped.join('|') + ')')).map(function(part, position){
            const original = text.slice(start, start += part.length);
            return position % 2 ? create('mark', { textContent: original }) : original;
        });
    }

    function addSearch(header, docsURL){
        const input = create('input', { type: 'search', id: 'search', placeholder: texts.searchAll, autocomplete: 'off', spellcheck: false });
        const list = create('ul', { id: 'search-results' });
        const message = create('p', { className: 'message' });
        const key = function(name){ return create('kbd', { textContent: name }); };
        const keys = create('p', { className: 'keys' }, [
            create('span', {}, [key('↑'), key('↓'), texts.move]),
            create('span', {}, [key('Enter'), texts.open]),
            create('span', {}, [key('Esc'), texts.close])
        ]);
        const dialog = create('dialog', { className: 'search' }, [input, message, list, keys]);
        const button = create('button', { type: 'button', className: 'tool finder' }, [
            icon('search'),
            create('span', { textContent: texts.search }),
            create('kbd', { textContent: isMac ? '⌘K' : 'Ctrl K' })
        ]);
        let entries;
        let selected = 0;

        dialog.setAttribute('aria-label', texts.searchAll);
        button.setAttribute('aria-label', texts.searchAll);
        button.setAttribute('aria-keyshortcuts', isMac ? 'Meta+K' : 'Control+K');
        keys.setAttribute('aria-hidden', 'true');
        message.setAttribute('role', 'status');
        list.setAttribute('role', 'listbox');
        list.setAttribute('aria-label', texts.results);
        for(const [name, value] of Object.entries({ role: 'combobox', 'aria-expanded': 'true', 'aria-controls': list.id, 'aria-autocomplete': 'list', 'aria-label': texts.searchAll })){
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

            if(!results.length){ say(texts.notFound(input.value.trim()), true); }
            else if(!words.length){ say(texts.pages(results.length), false); }
            else { say(texts.found(results.length), false); }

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
                say(texts.loading, true);
                try {
                    const response = await fetch(docsURL + 'search.json');
                    if(!response.ok){ throw new Error('status ' + response.status); }
                    entries = await response.json();
                }
                catch(e){
                    say(texts.notLoaded(e.message), true);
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
        header.querySelector('nav').after(button);
        document.body.append(dialog);
    }

    // The command line page: only the options that contain the text.
    function addOptionsFilter(){
        const tables = Array.from(document.querySelectorAll('table.options'));
        if(!tables.length){ return; }

        const input = create('input', { type: 'search', id: 'filter', placeholder: texts.filterExample, autocomplete: 'off', spellcheck: false });
        const message = create('p', { hidden: true });
        message.setAttribute('role', 'status');
        const article = document.querySelector('article');
        const first = tables[0].previousElementSibling;
        article.insertBefore(create('div', { className: 'filter' }, [create('label', {}, [texts.filter, input]), message]), first);

        // What is after a heading, until the next one, belongs to it.
        const sections = [];
        for(let element = first; element; element = element.nextElementSibling){
            if(element.tagName === 'H2'){ sections.push([]); }
            sections[sections.length - 1].push(element);
        }

        input.addEventListener('input', function(){
            const words = plain(input.value).split(/\s+/).filter(Boolean);
            let count = 0;
            for(const section of sections){
                const rows = section.flatMap(function(element){ return Array.from(element.querySelectorAll('tr[id]')); });
                for(const row of rows){
                    const text = plain(row.textContent);
                    row.hidden = !words.every(function(word){ return text.includes(word); });
                    if(!row.hidden){ count++; }
                }
                const isEmpty = words.length > 0 && !rows.some(function(row){ return !row.hidden; });
                for(const element of section){ element.hidden = isEmpty; }
            }
            message.hidden = !words.length;
            message.textContent = texts.options(count);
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

    // The sections have the same ids in every language: the link to the other one leads to the same section.
    function addLanguage(link){
        const update = function(){ link.hash = location.hash; };
        addEventListener('hashchange', update);
        update();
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
        const status = create('p', { className: 'hidden' });
        status.setAttribute('role', 'status');
        document.body.append(status);

        addSearch(header, header.dataset.root + 'docs/');
        addLanguage(header.querySelector('.lang'));
        addThemes(header, document.querySelector('.bottom'));
        addCopyButtons(status);
        addCopyPage(status);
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
