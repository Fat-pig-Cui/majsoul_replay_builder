#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// 候选场景自动重试器：按确定顺序编译，返回首个成功候选和全部失败诊断。
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {sceneFiles, evaluateScenes} from './scene_eval.mjs';

export function retryScenes(files) {
    const attempts = evaluateScenes(files);
    const success = attempts.find(result => result.ok);
    return {ok: Boolean(success), selected: success?.file ?? null, attempts};
}

export function retrySceneDirectory(input) {
    return retryScenes(sceneFiles(input));
}

function main(args) {
    if (!args.length || args.includes('--help')) {
        console.log('node tools/scene_retry.mjs <scene.json | directory> [--json]');
        return;
    }
    const json = args.includes('--json');
    const input = args.find(arg => arg !== '--json');
    const result = retrySceneDirectory(input);
    if (json) console.log(JSON.stringify(result, null, 2));
    else {
        console.log(result.ok ? `selected ${path.relative(process.cwd(), result.selected) || result.selected}` : 'no candidate succeeded');
        for (const attempt of result.attempts)
            if (!attempt.ok) console.log(`FAIL ${path.relative(process.cwd(), attempt.file) || attempt.file} ${attempt.error.code} ${attempt.error.path}`);
    }
    if (!result.ok) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
