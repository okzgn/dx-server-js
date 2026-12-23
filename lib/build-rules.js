'use strict';

const path = require('path');
const fs = require('fs/promises');
const { builtIngestErrorKeywordsDefaultList, builtIngestConfirmKeywordsDefaultList } = require('./constants');
const { compileKeyword, splitKeywords } = require('./keywords');

function compileCliRules(text, mode, warn){
    return splitKeywords(text).map(function(keyword){
        try {
            return compileKeyword(keyword, mode, function(message){ warn(keyword, message); });
        }
        catch(e){
            const isWatch = mode === 'watch';
            warn(keyword, e.message + '; using it as ' + (isWatch ? 'a path segment' : 'literal text'));
            return isWatch ? keyword : compileKeyword({ pattern: keyword, literal: true }, mode, warn);
        }
    });
}

async function loadBuildRules(args, Console){
    const sections = ['error', 'confirm'];
    const configured = {};
    for(const file of args['built-config'] || []){
        const filename = path.resolve(file);
        try {
            const data = JSON.parse((await fs.readFile(filename, 'utf8')).replace(/^\uFEFF/, ''));
            if(!data || typeof data !== 'object' || Array.isArray(data) ||
                Object.keys(data).some(function(key){ return !sections.includes(key); })){
                throw new Error('expected a JSON object containing only "error" and "confirm" lists');
            }

            for(const section of sections){
                if(!Object.hasOwn(data, section)){ continue; }
                if(!Array.isArray(data[section])){ throw new Error('"' + section + '" must be an array'); }
                configured[section] = (configured[section] || []).concat(data[section].map(function(entry, index){
                    try {
                        return compileKeyword(entry, 'build');
                    }
                    catch(e){
                        throw new Error(section + '[' + index + ']: ' + e.message);
                    }
                }));
            }
        }
        catch(e){
            throw new Error('Cannot load "--built-config" ' + filename + ': ' + e.message);
        }
    }

    const defaults = { error: builtIngestErrorKeywordsDefaultList, confirm: builtIngestConfirmKeywordsDefaultList };
    for(const section of sections){
        const option = 'built-' + section + '-keywords';
        if(Object.hasOwn(args, option)){
            configured[section] = compileCliRules(args[option], 'build', function(keyword, message){
                Console.warn('"--' + option + '": "' + keyword + '": ' + message);
            });
        }
        else if(!Object.hasOwn(configured, section)){
            configured[section] = defaults[section].map(function(entry){
                const rule = compileKeyword(entry.pattern || entry, 'build');
                // The terminal shows a short name of the rule instead of its whole expression.
                if(entry.label){ rule.label = entry.label; }
                return rule;
            });
        }
    }
    return configured;
}

module.exports = { compileCliRules, loadBuildRules };
