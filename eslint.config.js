'use strict';

const js = require('@eslint/js');
const globals = require('globals');

const rules = {
    'no-unused-vars': ['error', { args: 'after-used', caughtErrors: 'none' }],
    'no-control-regex': 'off',
    'indent': ['error', 4, { SwitchCase: 1 }],
    'semi': ['error', 'always'],
    'eqeqeq': ['error', 'smart']
};

const browserCode = ['lib/client/**/*.js'];
const siteCode = ['www/*.js'];

module.exports = [
    js.configs.recommended,
    {
        // Node.js code: the server, the command line and the tests.
        files: ['**/*.js'],
        ignores: browserCode.concat(siteCode),
        languageOptions: {
            ecmaVersion: 2023,
            sourceType: 'commonjs',
            globals: globals.node
        },
        rules: rules
    },
    {
        // Code that runs in the browser (injected in the pages): ES5, so it works in old browsers and WebViews too.
        // The DX_* names are replaced by the server when the script is served (declared in each file).
        files: browserCode,
        ignores: ['lib/client/index.js'],
        languageOptions: {
            ecmaVersion: 5,
            sourceType: 'script',
            globals: Object.assign({}, globals.browser, { Promise: 'readonly' })
        },
        rules: rules
    },
    {
        // The documentation site: current browsers.
        files: siteCode,
        languageOptions: {
            ecmaVersion: 2023,
            sourceType: 'script',
            globals: globals.browser
        },
        rules: rules
    },
    {
        // The renderer of the browser code runs in Node.js.
        files: ['lib/client/index.js'],
        languageOptions: {
            ecmaVersion: 2023,
            sourceType: 'commonjs',
            globals: globals.node
        },
        rules: rules
    }
];
