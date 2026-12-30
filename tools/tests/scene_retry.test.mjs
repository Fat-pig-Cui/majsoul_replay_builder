// SPDX-License-Identifier: MIT
// 候选场景自动重试回归。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {retrySceneDirectory} from '../scene_retry.mjs';

test('scene retry selects the first successful candidate and preserves failures', t => {
    const directory = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'scene_retry_'));
    t.after(() => fs.rmSync(directory, {recursive: true, force: true}));
    fs.writeFileSync(path.join(directory, '01_bad.scene.json'), JSON.stringify({version: 1, players: 2}));
    fs.writeFileSync(path.join(directory, '02_ok.scene.json'), JSON.stringify({version: 1, actions: [{op: 'exhaustive'}]}));
    const result = retrySceneDirectory(directory);
    assert.equal(result.ok, true);
    assert.equal(path.basename(result.selected), '02_ok.scene.json');
    assert.equal(result.attempts[0].ok, false);
});
