// SPDX-License-Identifier: MIT
// 活动场规则在声明式场景中的透传回归。
import test from 'node:test';
import assert from 'node:assert/strict';
import {planScene} from '../lib/scene_authoring.mjs';
import {compileScene} from '../lib/scene_compiler.mjs';

test('咏唱之战规则可由场景声明并由离线核心执行', () => {
    const scene = {version: 1, rules: {yongchang_mode: true}, actions: [{op: 'exhaustive'}]};
    const plan = planScene(scene);
    assert.equal(plan.rules.yongchang_mode, true);
    const compiled = compileScene(scene);
    assert.equal(compiled.replay.data.data.actions.at(-1).result.name, '.lq.RecordNoTile');
});

test('auto_call chooses a deterministic open call from the current hand', () => {
    const scene = {version: 1, hands: ['5m', '55m', '', ''], actions: [
        {op: 'discard', tile: '5m'}, {op: 'auto_call', seat: 1}, {op: 'exhaustive'},
    ]};
    const plan = planScene(scene);
    assert.equal(plan.state.melds[1][0].op, 'pon');
});

test('auto_riichi selects a shape discard and lets the core verify tenpai', () => {
    const scene = {version: 1, wall: {head: '1z'}, hands: ['', '123m 456p 789s 234m 9p', '', ''], actions: [
        {op: 'discard'}, {op: 'draw'}, {op: 'auto_riichi', seat: 1}, {op: 'exhaustive'},
    ]};
    const plan = planScene(scene);
    assert.equal(plan.state.history.at(-1).op, 'exhaustive');
    assert.ok(plan.engine.declarations[1]);
});

test('auto_kan selects a closed kan and enters replacement draw state', () => {
    const scene = {version: 1, hands: ['1111m 234p 567s 11z', '', '', ''], actions: [
        {op: 'auto_kan', seat: 0}, {op: 'draw'}, {op: 'discard'}, {op: 'exhaustive'},
    ]};
    const plan = planScene(scene);
    assert.equal(plan.state.melds[0][0].op, 'closed_kan');
    assert.equal(plan.state.melds[0][0].tiles.length, 4);
});

test('auto_added_kan selects the fourth tile of a pon', () => {
    const scene = {version: 1, hands: ['5m', '5m 5m 0m', '', ''], actions: [
        {op: 'discard', tile: '5m'}, {op: 'pon', seat: 1, tiles: '5m5m'},
        {op: 'auto_added_kan', seat: 1}, {op: 'draw'}, {op: 'discard'}, {op: 'exhaustive'},
    ]};
    const plan = planScene(scene);
    assert.equal(plan.state.melds[1][0].op, 'added_kan');
});

test('auto_pass records a safe declarative decline without changing core history', () => {
    const plan = planScene({version: 1, allow_partial: true, actions: [{op: 'auto_pass', seat: 0}]});
    assert.equal(plan.state.history.length, 0);
});

test('auto_rank derives a deterministic ranking from current scores', () => {
    const plan = planScene({version: 1, allow_partial: true, scores: [25000, 30000, 20000, 25000], actions: [{op: 'auto_rank'}]});
    assert.deepEqual(plan.final.ranking, [1, 0, 3, 2]);
});

test('auto_mute and auto_point_diff expose deterministic strategy state', () => {
    const plan = planScene({version: 1, allow_partial: true, scores: [25000, 30000, 20000, 25000], actions: [
        {op: 'auto_mute', seat: 1}, {op: 'auto_point_diff'},
    ]});
    assert.deepEqual(plan.final.points, [25000, 30000, 20000, 25000]);
});
