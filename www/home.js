/*
DX Server documentation, home page: the example of a build, and the form that writes a command.
*/
'use strict';

// What the scripts write, in the language of the page. What DX Server and the bundler print is not translated.
const homeTexts = {
    en: {
        building: 'The bundler is working. DX Server waits: nobody sees half of a build.',
        built: 'The build finished without errors, so the page reloaded.',
        noPage: 'There is no page to show, so the browser shows the line of the error. It reloads when you fix it.',
        failed: 'The build failed. The browser keeps the last good version while you fix it.',
        stopped: 'The server is stopped with Ctrl+C. The open tab waits for it.',
        restarted: 'The same tab reloaded by itself. No other tab was opened.',
        stoppedState: 'stopped',
        fix: 'Fix the build',
        break: 'Break the build',
        prod: 'Compression, caching and strict headers. Build your project before.',
        pipe: 'Reads the output of your bundler, and reloads when the build finishes. Change “build:watch” for your script.',
        noBundler: 'Reloads the page when any file changes.',
        watch: 'The folder of your sources.',
        watchCommand: 'Runs at the start and after each change. Change it for your command.',
        folder: 'The folder to serve. It must exist.',
        sslDev: 'Generates a certificate. Trust it once to remove the warning of the browser.',
        sslProd: 'Generates a certificate. For a public site, add yours with --cert and --key.',
        port: 'Without it, the port is ',
        networkAll: 'Opens it to your network. Everyone in it can read your sources.',
        networkMachine: 'Only this machine, for example behind a reverse proxy.',
        noCSP: 'Removes the policy that blocks the scripts of other sites.',
        wrongPort: 'The port is a number from 1 to 65535.'
    },
    es: {
        building: 'El empaquetador está trabajando. DX Server espera: nadie ve una compilación a medias.',
        built: 'La compilación terminó sin errores, así que la página se recargó.',
        noPage: 'No hay página que mostrar, así que el navegador muestra la línea del error. Se recarga cuando usted lo corrige.',
        failed: 'La compilación falló. El navegador conserva la última versión correcta mientras usted la corrige.',
        stopped: 'El servidor se detuvo con Ctrl+C. La pestaña abierta lo espera.',
        restarted: 'La misma pestaña se recargó sola. No se abrió ninguna otra.',
        stoppedState: 'detenido',
        fix: 'Corregir la compilación',
        break: 'Romper la compilación',
        prod: 'Compresión, caché y cabeceras estrictas. Compile antes su proyecto.',
        pipe: 'Lee la salida de su empaquetador y recarga cuando termina la compilación. Cambie «build:watch» por su script.',
        noBundler: 'Recarga la página cuando cambia cualquier archivo.',
        watch: 'La carpeta de su código fuente.',
        watchCommand: 'Se ejecuta al inicio y después de cada cambio. Cámbielo por su comando.',
        folder: 'La carpeta que se sirve. Debe existir.',
        sslDev: 'Genera un certificado. Confíe en él una vez para quitar la advertencia del navegador.',
        sslProd: 'Genera un certificado. Para un sitio público, agregue el suyo con --cert y --key.',
        port: 'Sin esta opción, el puerto es ',
        networkAll: 'Lo abre a su red. Cualquiera en ella puede leer su código fuente.',
        networkMachine: 'Solo este equipo, por ejemplo detrás de un proxy inverso.',
        noCSP: 'Quita la política que bloquea los scripts de otros sitios.',
        wrongPort: 'El puerto es un número de 1 a 65535.'
    }
}[document.documentElement.lang];

// The example. The lines of the terminal are the ones that DX Server prints.
(function(){
    const bench = document.getElementById('bench');
    const part = function(name){ return document.getElementById('bench-' + name); };
    const terminal = part('terminal');
    const page = part('page');
    const app = page.querySelector('.app');
    const waiting = page.querySelector('.waiting');
    const controls = part('controls');
    const breakButton = controls.querySelector('[data-play="break"]');
    const command = 'npm run build:watch | npx dx-server-js --built';
    const failure = 'ERROR in ./src/app.js:3:1';
    let version = 12;
    let isBroken = false;

    const wait = function(time){ return new Promise(function(resolve){ setTimeout(resolve, time); }); };

    function print(text, className){
        const line = document.createElement('p');
        line.textContent = text;
        line.className = className || '';
        terminal.append(line);
        while(terminal.children.length > 60){ terminal.firstChild.remove(); }
        terminal.scrollTop = terminal.scrollHeight;
    }

    // The state is in the browser and in the line that joins it with the terminal. "stopped" is not a state of DX Server.
    function setState(state){
        part('state').textContent = state === 'stopped' ? homeTexts.stoppedState : state;
        part('state').dataset.state = state;
        bench.dataset.state = state;
    }

    // Takes the class out and puts it again, which starts its animation.
    function animate(element, className){
        element.classList.remove(className);
        void element.offsetWidth;
        element.classList.add(className);
    }

    function explain(text){ part('caption').textContent = text; }

    // The page of DX Server while there is no "index.html".
    function showWaiting(reason){
        app.hidden = true;
        waiting.hidden = false;
        part('reason').textContent = reason;
    }

    function showApp(){
        part('version').textContent = version;
        waiting.hidden = true;
        app.hidden = false;
        animate(app, 'fresh');
    }

    async function startBuild(){
        print('Compiling...');
        print('DX Server Build result: compilation', 'server');
        setState('compilation');
        if(part('empties').checked){ showWaiting('Trying to connect entry point (1) ...'); }
        await wait(1100);
    }

    async function build(){
        await startBuild();
        version++;
        isBroken = false;
        print('compiled successfully in ' + (200 + version) + ' ms');
        print('DX Server Build result: built', 'server');
        setState('built');
        animate(bench, 'signal');
        await wait(500);
        showApp();
    }

    const plays = {
        save: async function(){
            explain(homeTexts.building);
            await build();
            print('/dx-update Frontend reloaded.', 'server');
            explain(homeTexts.built);
        },
        break: async function(){
            explain(homeTexts.building);
            await startBuild();
            isBroken = true;
            print(failure, 'problem');
            print('DX Server Build result: error', 'server');
            setState('error');
            if(part('empties').checked || app.hidden){
                showWaiting('Build error: ' + failure);
                explain(homeTexts.noPage);
            }
            else { explain(homeTexts.failed); }
        },
        restart: async function(){
            explain(homeTexts.stopped);
            print('Shutting down...', 'server');
            print('DX Server END SIGINT', 'server');
            setState('stopped');
            await wait(1100);
            print(command, 'typed');
            print('LISTENING on port: 8080 exposed to the network: "127.0.0.1"');
            await build();
            explain(homeTexts.restarted);
        }
    };

    controls.addEventListener('click', async function(event){
        const button = event.target.closest('[data-play]');
        if(!button){ return; }
        const buttons = controls.querySelectorAll('button');
        for(const other of buttons){ other.disabled = true; }
        await plays[button.dataset.play === 'break' && isBroken ? 'save' : button.dataset.play]();
        breakButton.textContent = isBroken ? homeTexts.fix : homeTexts.break;
        for(const other of buttons){ other.disabled = false; }
        button.focus({ preventScroll: true });
    });
    controls.hidden = false;
    terminal.scrollTop = terminal.scrollHeight;
})();

// The form. "commandFor" turns the answers into { command, reasons: [option, reason] }.
(function(){
    const form = document.getElementById('builder');
    const port = document.getElementById('builder-port');

    // In a terminal, a value with spaces or symbols needs quotes.
    const quoted = function(value){ return /^[\w./:\\-]+$/.test(value) ? value : '"' + value.replace(/["`$]/g, '') + '"'; };

    function commandFor(answers){
        const isDev = answers.mode === 'dev';
        const options = [];
        const reasons = [];
        let before = '';
        const add = function(option, value, reason){
            options.push('--' + option + (value ? ' ' + value : ''));
            reasons.push([option, reason]);
        };

        if(!isDev){ add('prod', '', homeTexts.prod); }
        else if(answers.build === 'pipe'){
            before = 'npm run build:watch | ';
            add('built', '', homeTexts.pipe);
        }
        else {
            add('no-bundler', '', homeTexts.noBundler);
            if(answers.build === 'command'){
                add('watch', './src', homeTexts.watch);
                add('watch-command', '"node build.js"', homeTexts.watchCommand);
            }
        }

        if(answers.folder && answers.folder !== 'www'){ add('public', quoted(answers.folder), homeTexts.folder); }
        if(answers.ssl){ add('ssl', '', isDev ? homeTexts.sslDev : homeTexts.sslProd); }

        const usual = { dev: ['8080', '8443'], prod: ['80', '443'] }[answers.mode][answers.ssl ? 1 : 0];
        if(answers.port && answers.port !== usual){ add('port', answers.port, homeTexts.port + usual + '.'); }

        if(isDev && answers.network === 'all'){ add('network', '0.0.0.0', homeTexts.networkAll); }
        if(!isDev && answers.network === 'machine'){ add('network', '127.0.0.1', homeTexts.networkMachine); }
        if(answers.scripts){ add('no-csp', '', homeTexts.noCSP); }

        return { command: before + ['npx dx-server-js'].concat(options).join(' '), reasons, usual };
    }

    function update(){
        const portValue = port.value.trim();
        const isValidPort = !portValue || (/^\d+$/.test(portValue) && Number(portValue) >= 1 && Number(portValue) <= 65535);
        const answers = {
            mode: form.elements.mode.value,
            build: form.elements.build.value,
            network: form.elements.network.value,
            folder: document.getElementById('builder-public').value.trim(),
            port: isValidPort ? portValue && String(Number(portValue)) : '',
            ssl: document.getElementById('builder-ssl').checked,
            scripts: document.getElementById('builder-csp').checked
        };
        const result = commandFor(answers);

        document.getElementById('builder-build').disabled = answers.mode === 'prod';
        port.placeholder = result.usual;
        port.setAttribute('aria-invalid', String(!isValidPort));
        document.getElementById('builder-port-error').textContent = isValidPort ? '' : homeTexts.wrongPort;
        document.getElementById('builder-command').replaceChildren(...wordsOf(result.command));
        // In a script of "package.json", npm finds the command by itself.
        const script = answers.mode === 'dev' ? 'dev' : 'start';
        document.getElementById('builder-run').textContent = script === 'dev' ? 'npm run dev' : 'npm start';
        document.querySelector('#builder-script .long').replaceChildren('  "' + script + '": ', ...wordsOf(JSON.stringify(result.command.replace('npx ', ''))), '\n');
        document.getElementById('builder-reasons').replaceChildren(...result.reasons.map(function(reason){
            const row = document.createElement('div');
            const link = document.createElement('a');
            const name = document.createElement('dt');
            const text = document.createElement('dd');
            link.href = 'docs/command-line/#' + reason[0];
            link.textContent = '--' + reason[0];
            text.textContent = reason[1];
            name.append(link);
            row.append(name, text);
            return row;
        }));
    }

    // A long command continues in the next line. An option stays with its value, and no word is split.
    function wordsOf(command){
        const pieces = command.split(/ (?=--)/);
        return pieces[0].split(' ').concat(pieces.slice(1)).flatMap(function(piece, index){
            const word = document.createElement('span');
            word.textContent = piece;
            return index ? [' ', word] : [word];
        });
    }

    form.hidden = false;
    form.addEventListener('input', update);
    form.addEventListener('submit', function(event){ event.preventDefault(); });
    update();
})();
