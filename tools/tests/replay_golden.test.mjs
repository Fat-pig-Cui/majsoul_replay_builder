// SPDX-License-Identifier: MIT
// 重构基线：固定种子运行合成场景，逐字段比较 all_data 与核心诊断。
// 有意改变输出时运行 UPDATE_REPLAY_GOLDEN=1 npm test，并在提交说明中列出变化的字段。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {repositoryRoot, runtimeRoot} from '../build_replay_runtime.mjs';

const SEED = '1831565813'; // 与 convert_paipu.mjs 的默认种子 0x6d2b79f5 相同。
const goldenRoot = path.join(repositoryRoot, 'tests', 'fixtures', 'replay_golden');
const worker = path.join(repositoryRoot, 'tools', 'lib', 'replay_worker.mjs');
const update = process.env.UPDATE_REPLAY_GOLDEN === '1';

const runScenario = script => {
    let stdout;
    try {
        stdout = execFileSync(process.execPath, [worker, script, path.join(runtimeRoot, 'offline.js'), SEED],
            {maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe']});
    } catch (error) {
        stdout = error.stdout;
    }
    return JSON.parse(stdout.toString('utf8'));
};

// 每个动作占一行，便于在提交差异里定位变化的小局和字段。
const format = ({all_data: {all_actions, ...rest}, diagnostics}) => [
    '{',
    `"diagnostics": ${JSON.stringify(diagnostics)},`,
    `"all_data": ${JSON.stringify(rest).slice(0, -1)}, "all_actions": [`,
    all_actions.map(round => '[\n' + round.map(action => JSON.stringify(action)).join(',\n') + '\n]').join(',\n'),
    ']}',
    '}',
    '',
].join('\n');

const scenarios = fs.readdirSync(goldenRoot).filter(name => name.endsWith('.js')).sort();

test('黄金输出场景目录非空', () => {
    assert.ok(scenarios.length >= 8);
});

for (const name of scenarios) {
    test(`黄金输出: ${name}`, () => {
        const payload = runScenario(path.join(goldenRoot, name));
        assert.equal(payload.ok, true, `场景执行失败: ${JSON.stringify(payload.error)}`);
        const expectedPath = path.join(goldenRoot, name.replace(/\.js$/, '.json'));
        const actual = format(payload);
        if (update) {
            fs.writeFileSync(expectedPath, actual);
            return;
        }
        assert.ok(fs.existsSync(expectedPath), `缺少基线 ${path.basename(expectedPath)}；运行 UPDATE_REPLAY_GOLDEN=1 生成`);
        const expected = JSON.parse(fs.readFileSync(expectedPath, 'utf8'));
        assert.deepEqual(JSON.parse(actual), expected);
    });
}
