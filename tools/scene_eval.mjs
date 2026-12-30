#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// 声明式场景评测器：批量编译候选场景并保留结构化失败诊断。
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {SceneError} from './lib/scene_authoring.mjs';
import {compileScene} from './lib/scene_compiler.mjs';

export function sceneFiles(input) {
    const absolute = path.resolve(input);
    const stat = fs.statSync(absolute);
    if (stat.isFile()) return [absolute];
    return fs.readdirSync(absolute).filter(name => name.endsWith('.scene.json'))
        .sort().map(name => path.join(absolute, name));
}

export function evaluateScenes(files) {
    return files.map(file => {
        try {
            const scene = JSON.parse(fs.readFileSync(file, 'utf8'));
            const compiled = compileScene(scene);
            return {file, ok: true, terminal: compiled.plan.terminal?.op ?? null,
                naturalness: compiled.plan.naturalness};
        } catch (error) {
            const detail = error instanceof SceneError ? error.toJSON() : {code: 'io', path: '$', message: error.message};
            return {file, ok: false, error: detail};
        }
    });
}

function usage() {
    console.log('node tools/scene_eval.mjs <scene.json | directory> [--json]');
}

function main(args) {
    if (!args.length || args.includes('--help')) return usage();
    const json = args.includes('--json');
    const inputs = args.filter(arg => arg !== '--json');
    if (inputs.length !== 1) throw new SceneError('arguments', '$', '需要一个场景文件或目录');
    const results = evaluateScenes(sceneFiles(inputs[0]));
    if (json) console.log(JSON.stringify({total: results.length, passed: results.filter(item => item.ok).length, results}, null, 2));
    else for (const result of results)
        console.log(`${result.ok ? 'ok' : 'FAIL'} ${path.relative(process.cwd(), result.file) || result.file}`
            + (result.ok ? ` (${result.terminal ?? 'partial'})` : ` ${result.error.code} ${result.error.path}: ${result.error.message}`));
    if (results.some(item => !item.ok)) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    try { main(process.argv.slice(2)); }
    catch (error) {
        console.error(JSON.stringify(error instanceof SceneError ? error.toJSON() : {code: 'io', path: '$', message: error.message}));
        process.exitCode = 1;
    }
}
