// SPDX-License-Identifier: MIT
// P0 补齐：声明式特殊规则、混合构造、实体牌身份与继续编译、合法动作查询和失败状态快照。
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {continueScene, legalActions, planScene, rollbackScene, snapshotScene, trySceneActions} from '../lib/scene_authoring.mjs';
import {compilePlan, compileScene} from '../lib/scene_compiler.mjs';
import {buildRuntime, runtimeRoot} from '../build_replay_runtime.mjs';
import {pathToFileURL} from 'node:url';

const cli = fileURLToPath(new URL('../compile_scene.mjs', import.meta.url));
const queryCli = fileURLToPath(new URL('../query_scene.mjs', import.meta.url));

function compile(t, scene) {
    const directory = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'scene_p0_'));
    t.after(() => fs.rmSync(directory, {recursive: true, force: true}));
    const input = path.join(directory, 'scene.json');
    const output = path.join(directory, 'scene.paipu.json');
    fs.writeFileSync(input, JSON.stringify(scene));
    const result = spawnSync(process.execPath, [cli, input, '-o', output], {encoding: 'utf8'});
    return {result, replay: fs.existsSync(output) ? JSON.parse(fs.readFileSync(output)) : null};
}

let calcHupaiPromise;
async function loadHupai() {
    if (!calcHupaiPromise) {
        buildRuntime();
        calcHupaiPromise = import(pathToFileURL(path.join(runtimeRoot, 'core', 'exported_utils.js')).href)
            .then(module => module.calcHupai);
    }
    return calcHupaiPromise;
}

const threePlayerHands = ['3m 123p 456p 789s 11z 55z', '24m 345p 678p 345s 66s', '45m 234p 567p 234s 88s', '24m 234p 678p 678s 55s'];
const ronHands = ['3m 123p 456p 789s 11z 55z', '24m 345p 678p 345s 66s', '45m 234p 567p 234s 88s', '24m 234p 678p 678s 55s'];

test('multi-ron settles every winner on one discard', t => {
    const scene = {version: 1, seed: 3, hands: ronHands, actions: [{op: 'discard', tile: '3m'}, {op: 'win', seats: [1, 2]}]};
    const {result, replay} = compile(t, scene);
    assert.equal(result.status, 0, result.stderr);
    const plan = planScene(scene);
    assert.deepEqual(plan.terminal.winners, [1, 2]);
    assert.equal(plan.terminal.winner, 1);
    assert.equal(plan.terminal.zimo, false);
    const hules = replay.data.data.actions.at(-1).result.data.hules.map(hule => hule.seat);
    assert.deepEqual(hules, [1, 2]);
    assert.throws(() => planScene({...scene, actions: [{op: 'discard', tile: '3m'}, {op: 'win', seats: [0, 1]}]}),
        error => error.code === 'state' && error.state !== undefined);
    assert.throws(() => planScene({...scene, rules: {have_toutiao: true}}),
        error => error.code === 'state' && error.source === '$.rules');
});

test('triple ron is a win by default and an abortive draw under have_sanjiahele', t => {
    const scene = {version: 1, seed: 3, hands: ronHands, actions: [{op: 'discard', tile: '3m'}, {op: 'win', seats: [1, 2, 3]}]};
    const {result, replay} = compile(t, scene);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(replay.data.data.actions.at(-1).result.data.hules.length, 3);
    assert.throws(() => planScene({...scene, rules: {have_sanjiahele: true}}),
        error => error.code === 'state' && error.hints.some(hint => hint.includes('triple_ron')));
    const abortScene = {...scene, rules: {have_sanjiahele: true}, actions: [{op: 'discard', tile: '3m'}, {op: 'abort', type: 'triple_ron', seats: [1, 2, 3]}]};
    const compiled = compile(t, abortScene);
    assert.equal(compiled.result.status, 0, compiled.result.stderr);
    const last = compiled.replay.data.data.actions.at(-1).result;
    assert.equal(last.name, '.lq.RecordLiuJu');
    assert.equal(last.data.type, 5);
});

test('abortive draws nine_terminals, four_winds, four_kans and four_riichi compile with matching core types', t => {
    const cases = [
        {type: 'nine_terminals', expected: 1, scene: {version: 1, hands: ['19m19p19s1234567z1m', '', '', ''], actions: [{op: 'abort', type: 'nine_terminals'}]}},
        {type: 'four_winds', expected: 2, scene: {version: 1,
            hands: ['1z 123m 456p 789s 55z 23z', '1z 123p 456s 789m 66z 2z', '1z 234m 567p 789s 77z 2z', '1z 234m 567p 789s 77z 3z'],
            actions: [{op: 'discard', tile: '1z'}, {op: 'draw'}, {op: 'discard', tile: '1z'}, {op: 'draw'},
                {op: 'discard', tile: '1z'}, {op: 'draw'}, {op: 'discard', tile: '1z'}, {op: 'abort', type: 'four_winds'}]}},
        {type: 'four_kans', expected: 3, scene: {version: 1,
            hands: ['1111m 2222m 789p 789s', '3333p 4444p 789s 1z 2z', '2222s 3333s 789m 1z 2z', '6666z 7777z 8p 9p 8s 9s 1z'],
            actions: [{op: 'closed_kan', tile: '1m'}, {op: 'draw'}, {op: 'discard'}, {op: 'draw'},
                {op: 'closed_kan', tile: '3p'}, {op: 'draw'}, {op: 'discard'}, {op: 'draw'},
                {op: 'closed_kan', tile: '3s'}, {op: 'draw'}, {op: 'discard'}, {op: 'draw'},
                {op: 'closed_kan', tile: '7z'}, {op: 'draw'}, {op: 'abort', type: 'four_kans'}]}},
        {type: 'four_riichi', expected: 4, scene: {version: 1, seed: 7,
            hands: ['123m 456p 789s 11z 55z 9p', '123p 456s 789m 22z 66z', '234m 567p 234s 33z 77z', '345p 678s 345m 777m 5z'],
            actions: [{op: 'discard', tile: '9p', riichi: true}, {op: 'draw'}, {op: 'discard', riichi: true},
                {op: 'draw'}, {op: 'discard', riichi: true}, {op: 'draw'}, {op: 'discard', riichi: true}, {op: 'abort', type: 'four_riichi'}]}},
    ];
    for (const {type, expected, scene} of cases) {
        const {result, replay} = compile(t, scene);
        assert.equal(result.status, 0, type + ': ' + result.stderr);
        const last = replay.data.data.actions.at(-1).result;
        assert.equal(last.name, '.lq.RecordLiuJu', type);
        assert.equal(last.data.type, expected, type);
    }
});

test('abortive draw preconditions are checked with state snapshots', () => {
    const badNine = {version: 1, hands: ['19m19p19s1234567z1m', '', '', ''],
        actions: [{op: 'discard', tile: '1m'}, {op: 'draw'}, {op: 'discard'}, {op: 'abort', type: 'nine_terminals'}]};
    assert.throws(() => planScene(badNine), error => error.code === 'state' && error.state?.phase === 'draw'
        && Array.isArray(error.state.hand) && error.state.rivers.length === 4);
    const badKans = {version: 1, hands: ['1111m 2222m 789p 789s', '', '', ''], actions: [{op: 'closed_kan', tile: '1m'}, {op: 'draw'}, {op: 'abort', type: 'four_kans'}]};
    assert.throws(() => planScene(badKans), error => error.code === 'state' && error.state !== undefined && error.source === '$.actions[1]');
    const badWinds = {version: 1, players: 3, hands: ['', '', ''], actions: [{op: 'discard'}, {op: 'abort', type: 'four_winds'}]};
    assert.throws(() => planScene(badWinds), error => error.code === 'state' && error.source === '$.players');
});

test('closed kan after riichi is allowed only when the waits stay unchanged', t => {
    const legal = {version: 1, seed: 11, hands: ['234m 678m 789m 123p 45p', '0m55m 234p 567p 789s 9s', '', ''],
        wall: {head: '1z 1z 1z 1z 5m', tail: '2z'},
        actions: [{op: 'discard'}, {op: 'draw'}, {op: 'discard', riichi: true}, {op: 'draw'}, {op: 'discard'},
            {op: 'draw'}, {op: 'discard'}, {op: 'draw'}, {op: 'discard'}, {op: 'draw', tile: '5m'},
            {op: 'closed_kan', tile: '5m'}, {op: 'draw', tile: '2z'}, {op: 'discard'}, {op: 'exhaustive'}]};
    const {result, replay} = compile(t, legal);
    assert.equal(result.status, 0, result.stderr);
    assert.ok(replay.data.data.actions.some(action => (action.result ?? action).name === '.lq.RecordAnGangAddGang'));
    const illegal = {version: 1, seed: 11, hands: ['234m 678m 789m 123p 45p', '111m 23m 456p 789s 99s', '', ''],
        wall: {head: '1z 1z 1z 1z 1m', tail: '2z'},
        actions: [{op: 'discard'}, {op: 'draw'}, {op: 'discard', riichi: true}, {op: 'draw'}, {op: 'discard'},
            {op: 'draw'}, {op: 'discard'}, {op: 'draw'}, {op: 'discard'}, {op: 'draw', tile: '1m'},
            {op: 'closed_kan', tile: '1m'}, {op: 'draw'}, {op: 'discard'}, {op: 'exhaustive'}]};
    const failed = compile(t, illegal);
    assert.equal(failed.result.status, 1);
    const error = JSON.parse(failed.result.stderr);
    assert.equal(error.code, 'core');
    assert.match(error.message, /立直后暗杠改变了听牌/);
    assert.ok(error.state && error.state.hand);
    assert.throws(() => planScene({version: 1, hands: ['1m 234p 567p 678s 9s', '', '', ''], actions: [{op: 'closed_kan', tile: '1m'}]}),
        error => error.code === 'state' && error.source === '$.hands[0]' && error.state !== undefined);
});

test('three-player mode supports kita and rejects chi', t => {
    const scene = {version: 1, players: 3, hands: ['4z 123p 123s 111z 55z 19m', '', ''], actions: [{op: 'kita'}, {op: 'draw'}, {op: 'discard'}, {op: 'exhaustive'}]};
    const plan = planScene(scene);
    assert.equal(plan.players, 3);
    assert.equal(plan.state.kita[0][0], '4z');
    assert.equal(plan.state.replacement_draws, 1);
    const {result, replay} = compile(t, scene);
    assert.equal(result.status, 0, result.stderr);
    const actions = replay.data.data.actions.map(action => action.result ?? action);
    assert.equal(actions[1].name, '.lq.RecordBaBei');
    const chi = {version: 1, players: 3, hands: ['123p 456p 789s 11z 55z 9m', '23p 456s 789p 22z 66z', ''],
        actions: [{op: 'discard', tile: '1p'}, {op: 'chi', seat: 1, tiles: '23p'}, {op: 'exhaustive'}]};
    assert.throws(() => planScene(chi), error => error.code === 'state' && error.source === '$.players' && error.state !== undefined);
});

test('activity actions anpai/unveil, huanpai and dingque compile', t => {
    const anye = {version: 1, seed: 2, rules: {reveal_discard: true},
        hands: ['1112345678999m 7z', '123p 456s 789m 22z 66z', '123456p789s333z5z', ''], wall: {head: '5z'},
        actions: [{op: 'discard', tile: '7z', anpai: true}, {op: 'unveil', seat: 1}, {op: 'draw'}, {op: 'discard'}, {op: 'exhaustive'}]};
    const {result, replay} = compile(t, anye);
    assert.equal(result.status, 0, result.stderr);
    const names = replay.data.data.actions.map(action => (action.result ?? action).name);
    assert.ok(names.includes('.lq.RecordRevealTile'));
    assert.ok(names.includes('.lq.RecordUnveilTile'));
    assert.equal(planScene(anye).state.scores[1], 23000);
    assert.throws(() => planScene({...anye, rules: {}}), error => error.code === 'state' && error.source === '$.rules');
    const swap = {version: 1, hands: ['123m 456p 789s 11z 5z', '234m 567p 789s 22z 6z', '345m 678p 123s 33z 7z', '456m 123p 456s 44z 1z'],
        actions: [{op: 'huanpai', type: 0, tiles: ['123m', '234m', '345m', '456m']}, {op: 'dingque', gaps: 'mpsm'},
            {op: 'discard'}, {op: 'exhaustive'}]};
    const compiled = compile(t, swap);
    assert.equal(compiled.result.status, 0, compiled.result.stderr);
    assert.deepEqual(compiled.replay.data.data.actions.slice(1, 3).map(action => (action.result ?? action).name),
        ['.lq.RecordChangeTile', '.lq.RecordSelectGap']);
    assert.throws(() => planScene({...swap, actions: [{op: 'discard'}, {op: 'huanpai', type: 0, tiles: ['123m', '234m', '345m', '456m']}]}),
        error => error.code === 'state' && error.state !== undefined);
});

test('declarative 龙之目玉 action is emitted through the canonical activity API', () => {
    const scene = {
        version: 1, seed: 17, hands: ['', '', '', ''],
        actions: [{op: 'muyu', muyu_seats: '12'}, {op: 'discard'}, {op: 'exhaustive'}],
    };
    const plan = planScene(scene);
    assert.equal(plan.state.muyu_seats, '12');
    assert.match(plan.source, /setMuyuSeats\("12"\)/);
});

test('mixed prefix accepts calls and kans before a reverse target', t => {
    const called = {version: 1, seed: 45, strategy: 'shape', hands: ['1z 234p 567p 789s 55z 66z', '11z 234s 567s 789m 5z 6z', '', ''],
        actions: [{op: 'discard', seat: 0, tile: '1z'}, {op: 'pon', seat: 1, tiles: '11z'}],
        target: {shape: 'pure_nine_gates', suit: 'm', seat: 2, riichi_turn: 6, win_turn: 7, winning_tile: '5m'},
        assertions: {winner: 2, zimo: true, fan_ids: [47]}};
    const {result, replay} = compile(t, called);
    assert.equal(result.status, 0, result.stderr);
    const actions = replay.data.data.actions.map(action => action.result ?? action);
    assert.equal(actions[2].name, '.lq.RecordChiPengGang');
    assert.equal(actions.at(-1).data.hules[0].seat, 2);
    const kanned = {version: 1, seed: 21, hands: ['1111m 234p 567p 678s 9s', '', '', ''], wall: {tail: '2z'},
        actions: [{op: 'closed_kan', tile: '1m'}, {op: 'draw'}, {op: 'discard'}],
        target: {shape: 'pure_nine_gates', suit: 's', seat: 1, riichi_turn: 5, win_turn: 6, winning_tile: '5s'},
        assertions: {winner: 1, zimo: true, fan_ids: [47]}};
    const compiled = compile(t, kanned);
    assert.equal(compiled.result.status, 0, compiled.result.stderr);
    assert.equal(compiled.replay.data.data.actions[1].result.name, '.lq.RecordAnGangAddGang');
});

test('after_target replaces the automatic win and requires explicit terminal actions', t => {
    const scene = {version: 1, seed: 9, hands: ['7z', '1112345678999m', '', ''], actions: [{op: 'discard', seat: 0, tile: '7z'}],
        target: {shape: 'pure_nine_gates', suit: 'm', seat: 1, riichi_turn: 3},
        after_target: [{op: 'draw'}, {op: 'discard'}, {op: 'draw'}, {op: 'discard'}, {op: 'exhaustive'}]};
    const {result, replay} = compile(t, scene);
    assert.equal(result.status, 0, result.stderr);
    const last = replay.data.data.actions.at(-1).result;
    assert.equal(last.name, '.lq.RecordNoTile');
    const plan = planScene(scene);
    assert.equal(plan.state.history.filter(step => step.riichi).length, 1);
    assert.throws(() => planScene({...scene, after_target: [{op: 'draw'}]}), error => error.code === 'state' && error.state !== undefined);
    assert.throws(() => planScene({...scene, target: {...scene.target, win_turn: 5, winning_tile: '5m'}}),
        error => error.code === 'target' && error.path === '$.target.win_turn');
    assert.throws(() => planScene({version: 1, target: {shape: 'pure_nine_gates', suit: 'm', seat: 1, riichi_turn: 3}}),
        error => error.code === 'target' && error.path === '$.target.winning_tile');
});

test('physical tile ids are stable and flow records follow every move', () => {
    const scene = {version: 1, seed: 45, hands: ['1z 234p 567p 789s 55z 66z', '11z 234s 567s 789m 5z 6z', '', ''],
        actions: [{op: 'discard', seat: 0, tile: '1z'}, {op: 'pon', seat: 1, tiles: '11z'}, {op: 'discard'}, {op: 'exhaustive'}]};
    const first = planScene(scene);
    const second = planScene(scene);
    const ids = [
        ...first.state.hand_ids.flat(),
        ...first.state.melds.flat().flatMap(meld => meld.tile_ids),
        ...first.state.rivers.flat().filter(entry => !entry.called).map(entry => entry.tile_id),
        ...first.state.kita_ids.flat(),
        ...first.state.wall_remaining_ids,
    ];
    assert.equal(new Set(ids).size, ids.length);
    assert.equal(ids.length, 136);
    assert.deepEqual(first.state.hand_ids, second.state.hand_ids);
    assert.deepEqual(first.state.flow, second.state.flow);
    const called = first.state.melds[1][0];
    assert.equal(called.tile_ids.length, 3);
    assert.ok(first.state.flow.some(entry => entry.op === 'pon' && entry.to.zone === 'meld'));
    assert.ok(first.state.flow.some(entry => entry.op === 'pon' && entry.from.zone === 'river'));
    const aka = first.state.hand_ids.flat().find(id => id.startsWith('0'));
    if (aka) assert.match(aka, /^0[mps]#\d+$/);
});

test('snapshot can continue compiling and try alternative branches without touching the original', t => {
    const base = planScene({version: 1, allow_partial: true, hands: ['1z 234p 567p 789s 55z 66z', '11z 234s 567s 789m 5z 6z', '', ''],
        actions: [{op: 'discard', seat: 0, tile: '1z'}]});
    const branches = trySceneActions(base, [
        [{op: 'pon', seat: 1, tiles: '11z'}, {op: 'discard'}, {op: 'exhaustive'}],
        [{op: 'draw'}, {op: 'exhaustive'}],
        [{op: 'pon', seat: 2, tiles: '11z'}],
    ]);
    assert.deepEqual(branches.map(branch => branch.ok), [true, true, false]);
    assert.equal(branches[2].error.code, 'state');
    assert.ok(branches[2].error.state.hand);
    assert.equal(base.state.history.length, 1);
    assert.equal(base.terminal, undefined);
    const continued = continueScene(base, [{op: 'pon', seat: 1, tiles: '11z'}, {op: 'discard'}, {op: 'exhaustive'}]);
    assert.equal(continued.terminal.op, 'exhaustive');
    const {replay} = compilePlan(continued);
    assert.equal(replay.data.data.actions.at(-1).result.name, '.lq.RecordNoTile');
    const snapshot = snapshotScene(base);
    const advanced = continueScene(base, [{op: 'draw'}]);
    assert.equal(advanced.state.history.length, 2);
    rollbackScene(base, snapshot);
    assert.equal(base.state.history.length, 1);
    assert.deepEqual(legalActions(base).map(action => action.op).sort(), ['draw', 'pon']);
    assert.throws(() => continueScene(base, [{op: 'draw'}, {op: 'discard'}, {op: 'pon', seat: 1, tiles: '11z'}]),
        error => error.code === 'state' && error.state !== undefined);
});

test('legal actions list calls, kans, riichi, wins, kita and nine terminals', async t => {
    const calcHupai = await loadHupai();
    const afterDiscard = planScene({version: 1, allow_partial: true,
        hands: ['3m 456p 789s 11z 55z 66z 7z', '24m 345p 678p 345s 66s', '55m 123p 456p 789s 11z', ''],
        actions: [{op: 'discard', tile: '3m'}]});
    const calls = legalActions(afterDiscard, {calcHupai});
    assert.ok(calls.some(action => action.op === 'chi' && action.seat === 1 && action.tiles === '2m4m'));
    assert.ok(calls.some(action => action.op === 'win' && action.seat === 1 && action.zimo === false));
    assert.ok(calls.some(action => action.op === 'draw' && action.seat === 1));
    const ponBase = planScene({version: 1, allow_partial: true, hands: ['1z 234p 567p 789s 55z 66z', '111z 234s 567s 789m 5z', '', ''],
        actions: [{op: 'discard', tile: '1z'}]});
    assert.ok(legalActions(ponBase, {calcHupai}).some(action => action.op === 'pon' && action.seat === 1));
    const openKanBase = planScene({version: 1, allow_partial: true, hands: ['3m 456p 789s 11z 55z 66z 7z', '333m 24m 456p 789s 5z 6z', '', ''],
        actions: [{op: 'discard', tile: '3m'}]});
    assert.ok(legalActions(openKanBase, {calcHupai}).some(action => action.op === 'open_kan' && action.seat === 1));
    const addedKan = planScene({version: 1, allow_partial: true, hands: ['1z 234p 567p 789s 55z 66z', '111z 234s 567s 789m 5z', '', ''],
        actions: [{op: 'discard', tile: '1z'}, {op: 'pon', seat: 1, tiles: '11z'}]});
    assert.ok(legalActions(addedKan, {calcHupai}).some(action => action.op === 'added_kan' && action.seat === 1 && action.tile === '1z'));
    const closedKan = planScene({version: 1, allow_partial: true, hands: ['1111m 234p 567p 678s 9s', '', '', ''], actions: []});
    assert.ok(legalActions(closedKan, {calcHupai}).some(action => action.op === 'closed_kan' && action.tile === '1m'));
    const riichi = planScene({version: 1, allow_partial: true, hands: ['123m 456p 789s 11z 55z 9p', '', '', ''], actions: []});
    assert.ok(legalActions(riichi, {calcHupai}).some(action => action.op === 'discard' && action.riichi && action.tile === '9p'));
    const tsumo = planScene({version: 1, allow_partial: true, hands: ['123m 456p 789s 11z 555z', '', '', ''], actions: []});
    assert.ok(legalActions(tsumo, {calcHupai}).some(action => action.op === 'win' && action.seat === 0 && action.zimo === true));
    const nine = planScene({version: 1, allow_partial: true, hands: ['19m19p19s1234567z1m', '', '', ''], actions: []});
    assert.ok(legalActions(nine).some(action => action.op === 'abort' && action.type === 'nine_terminals'));
    const sanma = planScene({version: 1, players: 3, allow_partial: true, hands: ['4z 123p 123s 111z 55z 19m', '', ''], actions: []});
    assert.ok(legalActions(sanma, {calcHupai}).some(action => action.op === 'kita' && action.seat === 0));
    const directory = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'scene_query_'));
    t.after(() => fs.rmSync(directory, {recursive: true, force: true}));
    const file = path.join(directory, 'scene.json');
    fs.writeFileSync(file, JSON.stringify({version: 1, allow_partial: true,
        hands: ['3m 456p 789s 11z 55z 66z 7z', '24m 345p 678p 345s 66s', '33m 123p 456p 789s 1z 2z', ''],
        actions: [{op: 'discard', tile: '3m'}]}));
    const result = spawnSync(process.execPath, [queryCli, 'legal_actions', file], {encoding: 'utf8'});
    assert.equal(result.status, 0, result.stderr);
    const json = JSON.parse(result.stdout);
    assert.ok(json.actions.some(action => action.op === 'chi'));
    assert.ok(json.actions.some(action => action.op === 'win' && action.seat === 1));
    assert.ok(json.actions.some(action => action.op === 'pon'));
});

test('failure diagnostics carry a state snapshot and a source for state errors', () => {
    let caught;
    try {
        planScene({version: 1, hands: ['', '', '', ''], actions: [{op: 'discard'}, {op: 'discard'}]});
    } catch (error) {
        caught = error;
    }
    assert.equal(caught.code, 'state');
    assert.equal(caught.path, '$.actions[1]');
    assert.equal(caught.source, '$.actions[0]');
    const state = caught.toJSON().state;
    assert.equal(state.seat, 1);
    assert.equal(state.phase, 'draw');
    assert.equal(state.hand.length, 4);
    assert.equal(state.rivers.length, 4);
    assert.equal(state.rivers[0].length, 1);
    assert.equal(state.melds.length, 4);
    assert.ok(Array.isArray(state.wall_remaining));
    assert.equal(state.scores.length, 4);
    assert.throws(() => planScene({version: 1, hands: ['1m 2m 3m 4m 5m 6m 7m 8m 9m 1p 2p 3p 4p 1s', '', '', ''],
        actions: [{op: 'discard', tile: '7z'}]}),
        error => error.code === 'state' && error.source === '$.hands[0]' && error.state.hand[0].length === 14);
    const scene = {version: 1, allow_partial: true, hands: ['1z 234p 567p 789s 55z 66z', '11z 234s 567s 789m 5z 6z', '', ''],
        actions: [{op: 'discard', seat: 0, tile: '1z'}]};
    const plan = planScene(scene);
    let continued;
    try {
        continueScene(plan, [{op: 'draw'}, {op: 'discard'}, {op: 'pon', seat: 1, tiles: '11z'}]);
    } catch (error) {
        continued = error;
    }
    assert.equal(continued.code, 'state');
    assert.equal(continued.state.hand.length, 4);
    assert.ok(continued.state.rivers[0].length >= 1);
});
