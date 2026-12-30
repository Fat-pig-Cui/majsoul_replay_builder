// SPDX-License-Identifier: MIT
// 批量场景评测器回归。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {evaluateScenes, sceneFiles} from '../scene_eval.mjs';

test('scene evaluator returns structured pass and failure results', t => {
    const directory = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'scene_eval_'));
    t.after(() => fs.rmSync(directory, {recursive: true, force: true}));
    fs.writeFileSync(path.join(directory, 'ok.scene.json'), JSON.stringify({version: 1, actions: [{op: 'exhaustive'}]}));
    fs.writeFileSync(path.join(directory, 'bad.scene.json'), JSON.stringify({version: 1, players: 2, actions: [{op: 'exhaustive'}]}));
    const results = evaluateScenes(sceneFiles(directory));
    assert.deepEqual(results.map(result => result.ok), [false, true]);
    assert.equal(results[0].error.code, 'schema');
    assert.equal(results[1].terminal, 'exhaustive');
});
