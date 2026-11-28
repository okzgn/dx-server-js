'use strict';

const chalk = require('chalk').default; // ES module loaded with "require": its default export.

function paintArguments(args, color){
    const argsArray = Array.from(args);
    if(!chalk[color]){ return argsArray; }

    return argsArray.map(function(arg){
        return (typeof arg === 'string') ? chalk[color](arg) : arg;
    });
}

// Terminal output. With "--silent" (ctx.silentModeON) only errors are printed.
function createConsole(ctx){
    const isSilent = function(){ return !!(ctx && ctx.silentModeON); };

    return {
        log: function(){
            if(!isSilent()){ console.log(...paintArguments(arguments, 'white')); }
        },
        info: function(){
            if(!isSilent()){ console.info(...paintArguments(arguments, 'cyan')); }
        },
        warn: function(){
            if(!isSilent()){ console.warn(...paintArguments(arguments, 'yellow')); }
        },
        error: function(){
            console.error(...paintArguments(arguments, 'red'));
        },
        green: function(){
            if(!isSilent()){ console.log(...paintArguments(arguments, 'green')); }
        },
        blue: function(message){
            if(!isSilent()){ console.info(chalk.bold.rgb(0, 78, 155)(message)); }
        }
    };
}

module.exports = {
    chalk,
    createConsole
};
