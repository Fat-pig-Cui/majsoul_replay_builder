// SPDX-License-Identifier: MIT
// 上游示例门禁：固定种子执行 products/ 的合成脚本，
// 检查成功、预期小局数、无 error 诊断，并确认重复执行逐字节一致。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {repositoryRoot, runtimeRoot} from '../build_replay_runtime.mjs';

const productsRoot = path.join(repositoryRoot, 'products');
const manifest = JSON.parse(fs.readFileSync(path.join(productsRoot, 'manifest.json'), 'utf8'));
const worker = path.join(repositoryRoot, 'tools', 'lib', 'replay_worker.mjs');
const runtime = path.join(runtimeRoot, 'offline.js');

const runExample = file => {
    const stdout = execFileSync(
        process.execPath,
        [worker, path.join(productsRoot, file), runtime, manifest.seed],
        {maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe']},
    );
    return JSON.parse(stdout.toString('utf8'));
};

test('示例目录与清单逐项一致', () => {
    function scripts(directory, prefix = '') {
        return fs.readdirSync(directory, {withFileTypes: true}).flatMap(entry => {
            const relative = prefix + entry.name;
            if (entry.isDirectory()) return scripts(path.join(directory, entry.name), relative + '/');
            return entry.isFile() && entry.name.endsWith('.js') ? [relative.normalize('NFC')] : [];
        });
    }
    assert.deepEqual(scripts(productsRoot).sort(), Object.keys(manifest.scenarios).map(name => name.normalize('NFC')).sort());
});

for (const [file, expected] of Object.entries(manifest.scenarios)) {
    test(`上游示例门禁: ${file}`, () => {
        const first = runExample(file);
        assert.equal(first.ok, true, `执行失败: ${JSON.stringify(first.error)}`);
        assert.equal(first.all_data.all_actions.length, expected.rounds, '小局数变化');
        assert.equal(
            first.diagnostics.filter(item => item.level === 'error').length,
            0,
            `出现 error 诊断: ${JSON.stringify(first.diagnostics.filter(item => item.level === 'error'))}`,
        );

        if (expected.yakumanMultiplier !== undefined) {
            for (const actions of first.all_data.all_actions) {
                const win = actions.at(-1);
                assert.equal(win.name, 'RecordHule');
                assert.equal(win.data.hules.length, 1);
                assert.equal(win.data.hules[0].yiman, true);
                assert.equal(win.data.hules[0].count, expected.yakumanMultiplier);
                assert.deepEqual(win.data.scores, win.data.old_scores.map((score, seat) => score + win.data.delta_scores[seat]));
            }
        }

        const second = runExample(file);
        assert.deepEqual(second, first, '相同种子输出不一致');
    });
}
