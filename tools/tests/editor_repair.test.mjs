// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import {createEditorServer, renderEditor} from '../editor_server.mjs';
import {repairScene} from '../scene_repair.mjs';

test('editor renders a local self-contained UI', () => {
    const html = renderEditor();
    assert.match(html, /声明式牌谱场景编辑器/);
    assert.match(html, /api\/compile/);
});

test('repair loop appends a terminal and rechecks the compiled scene', () => {
    const result = repairScene({version: 1, actions: [{op: 'discard'}]});
    assert.equal(result.ok, true);
    assert.equal(result.repaired, true);
    assert.equal(result.scene.actions.at(-1).op, 'exhaustive');
});

test('editor server exposes a local HTTP endpoint', async t => {
    const editor = createEditorServer({port: 0});
    const address = await editor.listen();
    t.after(() => editor.server.close());
    const response = await fetch(`http://127.0.0.1:${address.port}/`);
    assert.equal(response.status, 200);
    assert.match(await response.text(), /场景编辑器/);
});
