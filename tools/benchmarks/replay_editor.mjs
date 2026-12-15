#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// 只使用仓库内合成牌谱脚本；不读取真实牌谱，也不写入输出文件。

import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {buildRuntime, repositoryRoot, runtimeRoot} from '../build_replay_runtime.mjs';

const worker = path.join(repositoryRoot, 'tools', 'lib', 'replay_worker.mjs');
const scenario = path.join(repositoryRoot, 'products', 'examples', '1.js');
const seed = '1831565813';
const repeat = 5;

const measure = (fn, count = repeat) => {
    const samples = [];
    for (let index = 0; index < count; index++) {
        const start = process.hrtime.bigint();
        fn();
        samples.push(Number(process.hrtime.bigint() - start) / 1e6);
    }
    const sorted = samples.slice().sort((a, b) => a - b);
    return {
        samples_ms: samples.map(value => Number(value.toFixed(3))),
        median_ms: Number(sorted[Math.floor(sorted.length / 2)].toFixed(3)),
    };
};

buildRuntime();
const result = {
    node: process.version,
    source: path.relative(repositoryRoot, scenario),
    repeat,
    runtime_build_warm: measure(() => buildRuntime()),
    replay_worker: measure(() => execFileSync(process.execPath, [worker, scenario, path.join(runtimeRoot, 'offline.js'), seed], {
        stdio: ['ignore', 'ignore', 'ignore'],
        maxBuffer: 64 * 1024 * 1024,
    })),
};
process.stdout.write(JSON.stringify(result, null, 2) + '\n');
