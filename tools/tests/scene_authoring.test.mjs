// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {legalActions, planScene, rollbackScene, snapshotScene} from '../lib/scene_authoring.mjs';

const cli = fileURLToPath(new URL('../compile_scene.mjs', import.meta.url));
const example = JSON.parse(fs.readFileSync(new URL('../../tests/fixtures/synthetic_nine_gates_scene.json', import.meta.url)));

function compile(t, scene) {
    const directory = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'scene_test_'));
    t.after(() => fs.rmSync(directory, {recursive: true, force: true}));
    const input = path.join(directory, 'scene.json');
    const output = path.join(directory, 'scene.paipu.json');
    fs.writeFileSync(input, JSON.stringify(scene));
    const result = spawnSync(process.execPath, [cli, input, '-o', output], {encoding: 'utf8'});
    return {result, output, replay: fs.existsSync(output) ? JSON.parse(fs.readFileSync(output)) : null};
}

test('declarative East 1 South-seat pure nine gates', t => {
    const plan = planScene(example);
    assert.equal(plan.terminal.ippatsu, true);
    assert.equal(plan.state.history.filter(action => action.seat === 1 && action.riichi).at(0).turn, 6);
    const {result, replay} = compile(t, example);
    assert.equal(result.status, 0, result.stderr);
    const actions = replay.data.data.actions.map(action => action.result);
    assert.equal(actions.at(0).data.chang, 0);
    assert.equal(actions.at(0).data.ju, 0);
    assert.equal(actions.filter(action => action.name === '.lq.RecordDealTile' && action.data.seat === 1).length, 7);
    assert.equal(actions.at(-2).data.tile, '5m');
    const [win] = actions.at(-1).data.hules;
    assert.deepEqual(win.fans, [{id: 47, val: 2}]);
    assert.equal(win.zimo, true);
    assert.equal(win.seat, 1);
    assert.deepEqual(compile(t, example).replay, replay);
});

test('plan rejects physical excess, incorrect turn and failed output assertions', t => {
    assert.throws(() => planScene({version: 1, hands: ['05555m', '', '', '']}), {code: 'tile_budget'});
    assert.throws(() => planScene({version: 1, actions: [{op: 'draw'}]}), {code: 'state'});
    const {result, output} = compile(t, {...example, assertions: {fan_ids: [9999]}});
    assert.equal(result.status, 1);
    assert.equal(JSON.parse(result.stderr).code, 'assertion');
    assert.equal(fs.existsSync(output), false);
});

test('calls, replacement draw and exhaustive fill conserve the wall', t => {
    const scene = {version: 1, seed: 14, hands: ['1111m 5z', '55z', '', ''], wall: {tail: '2p'},
        actions: [
            {op: 'closed_kan', tile: '1m'}, {op: 'draw', tile: '2p'},
            {op: 'discard', tile: '5z'}, {op: 'pon', seat: 1, tiles: '55z'},
            {op: 'discard'}, {op: 'fill', count: 2}, {op: 'exhaustive'},
        ]};
    const {result, replay} = compile(t, scene);
    assert.equal(result.status, 0, result.stderr);
    const actions = replay.data.data.actions.map(action => action.result);
    assert.equal(actions[1].name, '.lq.RecordAnGangAddGang');
    assert.equal(actions[2].data.tile, '2p');
    assert.equal(actions[4].name, '.lq.RecordChiPengGang');
    assert.equal(actions.at(-1).name, '.lq.RecordNoTile');
});

test('advance is an explicit process constraint equivalent to repeated fill', t => {
    const scene = {version: 1, hands: ['', '123m 456p 789s 11z', '', ''],
        actions: [{op: 'discard'}, {op: 'advance', count: 2}, {op: 'exhaustive'}]};
    const {result, replay} = compile(t, scene);
    assert.equal(result.status, 0, result.stderr);
    const actions = replay.data.data.actions.map(action => action.result);
    assert.equal(actions.filter(action => action.name === '.lq.RecordDealTile').length > 2, true);
});

test('custom concealed target merges partial hand and can win after ippatsu', t => {
    const scene = {version: 1, hands: ['', '12m', '', ''], target: {
        seat: 1, concealed_before_win: '1122445566889m', riichi_turn: 5, win_turn: 7, winning_tile: '9m',
    }, assertions: {winner: 1, ippatsu: false, fan_ids: [25]}};
    const {result, replay} = compile(t, scene);
    assert.equal(result.status, 0, result.stderr);
    assert.ok(replay.data.data.actions.at(-1).result.data.hules[0].fans.some(fan => fan.id === 25));
});

test('target search tries later candidates when a shared wall constraint conflicts', t => {
    const {target, ...common} = example;
    const scene = {...common, hands: ['555m', '', '', ''],
        target_candidates: [target, {...target, suit: 'p', winning_tile: '5p'}]};
    const {result, replay} = compile(t, scene);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(replay.data.data.actions.at(-1).result.data.hules[0].hu_tile, '5p');
});

test('explicit discard can be won by ron by a different seat', t => {
    const scene = {version: 1, hands: ['9m', '1122445566889m', '', ''],
        actions: [{op: 'discard', seat: 0, tile: '9m'}, {op: 'win', seat: 1}],
        assertions: {winner: 1, zimo: false, fan_ids: [25]}};
    const {result, replay} = compile(t, scene);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(replay.data.data.actions.at(-1).result.data.hules[0].zimo, false);
});

test('chombo, an incorrect winning tile and score assertions after a draw are rejected', t => {
    const {result, output} = compile(t, {version: 1, actions: [{op: 'win'}]});
    assert.equal(result.status, 1);
    assert.equal(JSON.parse(result.stderr).code, 'invalid_win');
    assert.equal(fs.existsSync(output), false);
    assert.throws(() => planScene({...example, assertions: {winning_tile: '0m'}}), {code: 'target'});
    assert.throws(() => planScene({version: 1, actions: [{op: 'exhaustive'}],
        assertions: {fan_ids: [47]}}), {code: 'assertion'});
});

test('shape strategy keeps a connected drawn tile and discards an isolated honor', () => {
    const base = {version: 1, hands: ['', '123m 345p 55667s 17z', '', ''],
        actions: [{op: 'discard'}, {op: 'draw', tile: '4m'}, {op: 'discard'}, {op: 'exhaustive'}]};
    assert.equal(planScene(base).state.history[2].tile, '4m');
    const shape = planScene({...base, strategy: 'shape'});
    assert.match(shape.state.history[2].tile, /^[17]z$/);
    assert.ok(shape.naturalness.hand_discards > 0);
});

test('reverse allocation builds tenpai from two off-target hand tiles before riichi', t => {
    const scene = {...example, hands: ['', '1112345699m 12z', '', ''], wall: {head: '7m'}};
    const plan = planScene(scene);
    const south = plan.state.history.filter(step => step.seat === 1);
    assert.deepEqual(south.slice(0, 4).map(step => step.tile), ['7m', '1z', '8m', '2z']);
    const {result, replay} = compile(t, scene);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(replay.data.data.actions.at(-1).result.data.hules[0].fans, [{id: 47, val: 2}]);
});

test('per-seat defense prefers a tile publicly discarded by the riichi player', t => {
    const base = {version: 1, hands: ['1122445566889m 4p', '4p 567m 123p 345s 555z', '', ''],
        actions: [{op: 'discard', tile: '4p', riichi: true}, {op: 'draw', tile: '7z'},
            {op: 'discard'}, {op: 'exhaustive'}]};
    assert.equal(planScene({...base, strategy: 'shape'}).state.history[2].tile, '7z');
    const scene = {...base, strategy: ['tsumogiri', 'defense', 'shape', 'tsumogiri']};
    assert.equal(planScene(scene).state.history[2].tile, '4p');
    const {result, replay} = compile(t, scene);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(replay.data.data.actions[3].result.data.tile, '4p');
});

test('partial scene exposes resumable legal actions', () => {
    const plan = planScene({version: 1, allow_partial: true,
        hands: ['', '123m 456p 789s 11z', '', ''],
        actions: [{op: 'discard'}]});
    assert.equal(plan.terminal, undefined);
    assert.equal(plan.state.phase, 'draw');
    assert.deepEqual(legalActions(plan), [{op: 'draw', seat: plan.state.seat}]);
    const snapshot = snapshotScene(plan);
    plan.state.phase = 'finished';
    rollbackScene(plan, snapshot);
    assert.deepEqual(legalActions(plan), [{op: 'draw', seat: plan.state.seat}]);
    assert.deepEqual(plan.state.history[0].op, 'discard');
});

test('thirteen orphans target generates a kokushi hand', t => {
    const scene = {version: 1, hands: ['', '', '', ''], target: {
        shape: 'thirteen_orphans', seat: 1, riichi_turn: 5, win_turn: 7, winning_tile: '1m',
    }, assertions: {winner: 1, zimo: true, fan_ids: [49]}};
    const {result, replay} = compile(t, scene);
    assert.equal(result.status, 0, result.stderr);
    const win = replay.data.data.actions.at(-1).result.data.hules.find(item => item.seat === 1);
    assert.equal(win.hu_tile, '1m');
    assert.ok(win.fans.some(fan => fan.id === 49));
});

test('rule metadata is propagated to generated offline scene', () => {
    const scene = {version: 1, rules: {_no_shiduan: true}, actions: [{op: 'exhaustive'}]};
    const plan = planScene(scene);
    assert.deepEqual(plan.rules, {_no_shiduan: true});
    assert.match(plan.source, /_no_shiduan/);
});

test('unsupported player count is rejected explicitly', () => {
    assert.throws(() => planScene({version: 1, players: 3, actions: [{op: 'exhaustive'}]}), {code: 'schema'});
});
