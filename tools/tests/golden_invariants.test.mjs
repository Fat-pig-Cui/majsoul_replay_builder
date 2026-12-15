// SPDX-License-Identifier: MIT
// 对 golden 语料做结算字段不变量检查：金额为整数、old_scores+delta_scores=scores。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {repositoryRoot} from '../build_replay_runtime.mjs';

const goldenRoot = path.join(repositoryRoot, 'tests', 'fixtures', 'replay_golden');
const scenarios = fs.readdirSync(goldenRoot).filter(name => name.endsWith('.json')).sort();

const INTEGER_KEYS = new Set([
    'point_rong', 'point_sum', 'point_zimo_qin', 'point_zimo_xian', 'dadian',
    'score', 'total_point', 'part_point_1', 'part_point_2', 'gold', 'grading_score',
]);

const checkIntegerArray = (value, label) => {
    assert.ok(Array.isArray(value), `${label} 必须是数组`);
    for (const item of value) {
        assert.equal(typeof item, 'number', `${label} 必须是数字数组`);
        assert.ok(Number.isInteger(item), `${label} 含非整数: ${item}`);
    }
};

const walk = (value, file, location) => {
    if (Array.isArray(value)) {
        value.forEach((item, index) => walk(item, file, `${location}[${index}]`));
        return;
    }
    if (!value || typeof value !== 'object')
        return;

    const hasOld = Array.isArray(value.old_scores);
    const hasDelta = Array.isArray(value.delta_scores);
    const hasScores = Array.isArray(value.scores)
        && value.scores.every(item => typeof item === 'number');
    if (hasOld && hasDelta) {
        checkIntegerArray(value.old_scores, `${file}${location}.old_scores`);
        checkIntegerArray(value.delta_scores, `${file}${location}.delta_scores`);
        if (hasScores) {
            checkIntegerArray(value.scores, `${file}${location}.scores`);
            assert.equal(value.old_scores.length, value.delta_scores.length, `${file}${location} 长度不一致`);
            assert.equal(value.scores.length, value.old_scores.length, `${file}${location} 长度不一致`);
            for (let i = 0; i < value.scores.length; i++)
                assert.equal(
                    value.scores[i], value.old_scores[i] + value.delta_scores[i],
                    `${file}${location}: seat ${i} 的 scores != old_scores + delta_scores`,
                );
        }
    }

    for (const [key, child] of Object.entries(value)) {
        if (INTEGER_KEYS.has(key) && typeof child === 'number')
            assert.ok(Number.isInteger(child), `${file}${location}.${key} 不是整数: ${child}`);
        walk(child, file, `${location}.${key}`);
    }
};

test('golden 语料非空', () => assert.ok(scenarios.length >= 10));

for (const name of scenarios) {
    test(`golden 不变量: ${name}`, () => {
        const payload = JSON.parse(fs.readFileSync(path.join(goldenRoot, name), 'utf8'));
        walk(payload, name, '');
    });
}
