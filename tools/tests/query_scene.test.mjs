// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';

const cli = fileURLToPath(new URL('../query_scene.mjs', import.meta.url));
const fixture = name => fileURLToPath(new URL('../../tests/fixtures/' + name, import.meta.url));

function query(...args) {
    const result = spawnSync(process.execPath, [cli, ...args], {encoding: 'utf8'});
    return {status: result.status, json: JSON.parse(result.status === 0 ? result.stdout : result.stderr)};
}

function sceneFile(t, scene) {
    const directory = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'query_test_'));
    t.after(() => fs.rmSync(directory, {recursive: true, force: true}));
    const file = path.join(directory, 'scene.json');
    fs.writeFileSync(file, JSON.stringify(scene));
    return file;
}

test('waits uses the core winning-shape check and excludes the fifth copy', () => {
    assert.deepEqual(query('waits', '--hand', '1112345678999m').json.waits,
        ['1m', '2m', '3m', '4m', '5m', '6m', '7m', '8m', '9m']);
    assert.deepEqual(query('waits', '--hand', '1122334455667z').json.waits, ['7z']);
    assert.equal(query('waits', '--hand', '1111m 234p 567p 99s 2m').json.waits.includes('1m'), false);
    const fourteen = query('waits', '--hand', '123m 456p 789s 11z 55z 7z').json;
    assert.equal(fourteen.complete, false);
    assert.deepEqual(fourteen.discards, [{discard: '7z', waits: ['1z', '5z']}]);
});

test('shanten reports complete, tenpai, one-away and deeper hands', () => {
    assert.equal(query('shanten', '--hand', '123m 456p 789s 11z 555z').json.shanten, -1);
    assert.equal(query('shanten', '--hand', '123m 456p 789s 11z 55z').json.shanten, 0);
    const one = query('shanten', '--hand', '123m 456p 789s 12z 33z').json;
    assert.equal(one.shanten, 1);
    assert.ok(one.improving_tiles.includes('1z'));
    assert.equal(query('shanten', '--hand', '159m 159p 159s 1234z').json.shanten, 6);
    assert.equal(query('shanten', '--hand', '1122334455667m').json.shanten, 0);
    assert.equal(query('shanten', '--hand', '19m19p19s1234567z').json.shanten, 0);
    assert.equal(query('shanten', '--hand', '19m19p19s1234567z1m').json.shanten, -1);
    const bad = query('shanten', '--hand', '123m');
    assert.equal(bad.status, 1);
    assert.equal(bad.json.code, 'schema');
    assert.ok(bad.json.hints.length > 0);
    assert.equal(query('waits', '--hand', '11111m').json.code, 'tile_budget');
});

test('legal_actions lists discards and a core-checked tsumo shape for partial scenes', t => {
    const file = sceneFile(t, {version: 1, hands: ['', '123m 456p 789s 1z 555z', '', ''],
        actions: [{op: 'discard'}, {op: 'draw', tile: '1z'}]});
    const {status, json} = query('legal_actions', file);
    assert.equal(status, 0);
    assert.equal(json.seat, 1);
    assert.equal(json.phase, 'discard');
    assert.ok(json.actions.some(action => action.op === 'discard' && action.tile === '1z'));
    assert.ok(json.actions.some(action => action.op === 'win' && action.seat === 1));
    const waiting = sceneFile(t, {version: 1, actions: [{op: 'discard'}]});
    assert.deepEqual(query('legal_actions', waiting).json.actions, [{op: 'draw', seat: 1}]);
});

test('score and inspect return core settlement and planned state as JSON', () => {
    const score = query('score', fixture('synthetic_mixed_target_scene.json'));
    assert.equal(score.status, 0, JSON.stringify(score.json));
    assert.deepEqual(score.json.hules[0].fans, [{val: 2, id: 47}]);
    assert.equal(score.json.hules[0].point_sum, 64000);
    assert.equal(score.json.delta_scores.reduce((sum, value) => sum + value, 0) >= 0, true);
    const inspect = query('inspect', fixture('synthetic_nine_gates_scene.json'));
    assert.equal(inspect.json.terminal.winner, 1);
    assert.equal(inspect.json.state.phase, 'finished');
    assert.equal(query('unknown_command', 'x').json.code, 'arguments');
});

test('legal_actions filters no-yaku ron and kuikae discards via core and rule checks', t => {
    const noYaku = sceneFile(t, {version: 1, allow_partial: true,
        hands: ['1m 11z 234s 567s 789s 5z 6z', '23m 456p 789s 234s 55z', '', ''],
        actions: [{op: 'discard', tile: '1m'}]});
    const yaku = query('legal_actions', noYaku).json;
    assert.equal(yaku.actions.some(action => action.op === 'win' && action.seat === 1), false);

    const kuikae = sceneFile(t, {version: 1, allow_partial: true,
        hands: ['3m 234p 567p 678s 99s', '456m 678m 234p 567s 1z', '', ''],
        actions: [{op: 'discard', tile: '3m'}, {op: 'chi', seat: 1, tiles: '45m'}]});
    const discards = query('legal_actions', kuikae).json.actions
        .filter(action => action.op === 'discard').map(action => action.tile);
    assert.equal(discards.includes('3m'), false);
    assert.equal(discards.includes('6m'), false);
    assert.ok(discards.includes('7m'));
});
