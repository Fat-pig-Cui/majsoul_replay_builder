// SPDX-License-Identifier: MIT
// P1：过程约束、advance.until、多局场景与继承、核心结果断言、独立结算账本。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {planScene, SceneError} from '../lib/scene_authoring.mjs';
import {compileScene} from '../lib/scene_compiler.mjs';

const fixture = name => JSON.parse(fs.readFileSync(fileURLToPath(new URL(`../../tests/fixtures/${name}`, import.meta.url)), 'utf8'));
const nineGates = () => fixture('synthetic_nine_gates_scene.json');

const ronHands = ['3m 123p 456p 789s 11z 55z', '24m 345p 678p 345s 66s', '45m 234p 567p 234s 88s', '24m 234p 678p 678s 55s'];

test('process constraints are composable and report source and state on violation', () => {
    const base = nineGates();
    const plan = planScene({...base, constraints: [
        {type: 'riichi_before', seat: 1, turn: 6},
        {type: 'no_win_before', turn: 7},
        {type: 'river_never', seat: 1, tiles: '1m'},
        {type: 'hand_never', seat: 1, tiles: '9p'},
        {type: 'all', constraints: [{type: 'draw_by', seat: 1, tile: '5m', turn: 7}, {type: 'not', constraint: {type: 'draw_never', tiles: '5m'}}].slice(0, 1)},
    ]});
    assert.equal(plan.constraints.length, 5);

    const failures = [
        [{type: 'riichi_before', seat: 1, turn: 5}, /未在第 5 巡前立直/],
        [{type: 'no_win_before', turn: 8}, /早于第 8 巡/],
        [{type: 'river_never', seat: 1, tiles: '6s'}, /牌河出现禁止的/],
        [{type: 'hand_never', seat: 1, tiles: '9m'}, /手牌出现禁止的/],
        [{type: 'draw_never', seat: 1, tiles: '5m'}, /摸到禁止的/],
        [{type: 'not', constraint: {type: 'riichi_before', seat: 1, turn: 6}}, /取反约束被满足/],
        [{type: 'all', constraints: [{type: 'no_win_before', turn: 7}, {type: 'riichi_before', seat: 1, turn: 5}]}, /未在第 5 巡前立直/],
    ];
    for (const [constraint, pattern] of failures) {
        assert.throws(() => planScene({...base, constraints: [constraint]}), error => {
            assert.ok(error instanceof SceneError);
            assert.equal(error.code, 'constraint');
            assert.equal(error.path, '$.constraints[0]');
            assert.match(error.message, pattern);
            assert.ok(error.source && error.source.startsWith('$'));
            assert.ok(error.state && Array.isArray(error.state.hand));
            return true;
        });
    }
    // any 在存在满足分支时通过。
    assert.doesNotThrow(() => planScene({...base, constraints: [{type: 'any', constraints: [
        {type: 'riichi_before', seat: 1, turn: 3}, {type: 'no_win_before', turn: 4}]}]}));
    assert.throws(() => planScene({...base, constraints: [{type: 'any', constraints: [
        {type: 'riichi_before', seat: 1, turn: 3}, {type: 'riichi_before', seat: 1, turn: 4}, {type: 'no_win_before', turn: 8}]}]}),
    error => error.code === 'constraint');

    // 纯 actions 场景的 source 指向具体动作路径；初始手牌违反指向 $.hands[seat]。
    const pure = {version: 1, seed: 2, hands: ['1z 123m 456m 789m 123p 5p', '', '', ''],
        actions: [{op: 'discard', tile: '1z'}, {op: 'exhaustive'}]};
    assert.throws(() => planScene({...pure, constraints: [{type: 'river_never', tiles: '1z'}]}),
        error => error.code === 'constraint' && error.source === '$.actions[0]');
    assert.throws(() => planScene({...pure, constraints: [{type: 'hand_never', seat: 0, tiles: '1z'}]}),
        error => error.code === 'constraint' && error.source === '$.hands[0]');
    // schema 拒绝未知约束类型与多余字段。
    assert.throws(() => planScene({...base, constraints: [{type: 'unknown'}]}), error => error.code === 'schema');
    assert.throws(() => planScene({...base, constraints: [{type: 'riichi_before', seat: 1, turn: 6, extra: 1}]}),
        error => error.code === 'schema');
});

test('advance supports until (draw/discard/turn) and turns', () => {
    const head = {version: 1, seed: 5, hands: ['', '', '', ''], wall: {head: '9p 1z 2z 3z 4z'}};
    const partial = actions => planScene({...head, allow_partial: true, actions: [{op: 'discard'}, ...actions]});

    const draw = partial([{op: 'advance', until: {seat: 2, draw: '1z'}}]);
    assert.equal(draw.state.phase, 'discard');
    assert.equal(draw.state.seat, 2);
    assert.equal(draw.state.history.at(-1).op, 'draw');
    assert.equal(draw.state.history.at(-1).tile, '1z');
    assert.ok(draw.state.hand[2].includes('1z'));

    const discard = partial([{op: 'advance', until: {seat: 1, discard: '9p'}}]);
    assert.equal(discard.state.phase, 'draw');
    assert.equal(discard.state.seat, 2);
    assert.equal(discard.state.history.at(-1).op, 'discard');
    assert.equal(discard.state.history.at(-1).seat, 1);

    const turn = partial([{op: 'advance', until: {seat: 1, turn: 2}}]);
    assert.equal(turn.state.phase, 'draw');
    assert.equal(turn.state.seat, 1);
    assert.equal(turn.state.history.filter(step => step.op === 'draw' && step.seat === 1).length, 1);

    const turns = partial([{op: 'advance', turns: 2}]);
    assert.equal(turns.state.history.filter(step => step.op === 'draw').length, 8);
    assert.equal(turns.state.history.length, 1 + 8 * 2);

    assert.throws(() => partial([{op: 'advance', until: {seat: 3, draw: '7z'}}]),
        error => error.code === 'state' && error.path === '$.actions[1].until' && error.state !== undefined);
    assert.throws(() => planScene({...head, allow_partial: true, actions: [{op: 'discard'}, {op: 'advance', count: 1, turns: 1}]}),
        error => error.code === 'schema');
    assert.throws(() => planScene({...head, allow_partial: true, actions: [{op: 'discard'}, {op: 'advance', until: {}}]}),
        error => error.code === 'schema');
    // 与 target 混合时 until 明确报错。
    const mixed = {...nineGates(), actions: [{op: 'discard'}, {op: 'advance', until: {seat: 1, draw: '5m'}}]};
    assert.throws(() => planScene(mixed), error => error.code === 'target' && error.path.includes('.until'));

    const full = planScene({...head, actions: [{op: 'discard'}, {op: 'advance', until: {seat: 2, draw: '1z'}}, {op: 'exhaustive'}]});
    assert.equal(full.terminal.op, 'exhaustive');
});

test('multi-round scenes inherit scores, dealer, honba and riichi sticks from core', () => {
    const scene = {
        version: 1, seed: 3,
        initial: {chang: 0, ju: 0, ben: 2, riichi_sticks: 1, scores: [25000, 25000, 25000, 25000]},
        rounds: [
            {hands: ronHands, actions: [{op: 'discard', tile: '3m'}, {op: 'win', seat: 1}]},
            {hands: ['', '', '', ''], actions: [{op: 'discard'}, {op: 'exhaustive'}],
                expect: {chang: 0, ju: 1, ben: 0, riichi_sticks: 0}},
        ],
        final: {ranking: [1, 2, 3, 0]},
    };
    const compiled = compileScene(scene);
    const headers = compiled.replay.data.data.actions.map(action => action.result ?? action)
        .filter(record => record.name === '.lq.RecordNewRound').map(record => record.data);
    assert.equal(headers.length, 2);
    assert.deepEqual([headers[0].chang, headers[0].ju, headers[0].ben, headers[0].liqibang], [0, 0, 2, 1]);
    assert.deepEqual([headers[1].chang, headers[1].ju, headers[1].ben, headers[1].liqibang], [0, 1, 0, 0]);
    assert.equal(compiled.plan.rounds.length, 2);
    assert.equal(compiled.plan.rounds[1].round.ju, 1);
    assert.equal(compiled.ledger.length, 2);
    assert.equal(compiled.ledger[0].ben, 2);
    assert.ok(compiled.ledger[0].entries.some(entry => entry.reason === 'honba' && entry.amount === 600));
    assert.ok(compiled.ledger[0].entries.some(entry => entry.reason === 'kyotaku' && entry.amount === 1000));
    assert.equal(compiled.ledger[1].start_scores[1], compiled.ledger[0].end_scores[1]);
    assert.deepEqual(compiled.final.ranking, [1, 2, 3, 0]);
    assert.deepEqual(compiled.final.scores, compiled.ledger[1].end_scores);
    assert.equal(compiled.final.points.length, 4);

    // 显式断言与核心推导不一致。
    assert.throws(() => compileScene({...scene, rounds: [scene.rounds[0], {...scene.rounds[1], expect: {ju: 0}}]}),
        error => error.code === 'assertion' && error.path === '$.rounds[1].expect.ju'
            && error.hints.some(hint => hint.includes('核心推导值')));
    // 局内断言失败带 rounds 前缀。
    assert.throws(() => compileScene({...scene, rounds: [{...scene.rounds[0], assertions: {winner: 2}}, scene.rounds[1]]}),
        error => error.code === 'assertion' && error.path.startsWith('$.rounds[0].assertions'));
    // 多局字段与单局字段互斥；planScene 提供逐局声明式规划，compileScene 负责跨局回读。
    assert.throws(() => compileScene({...scene, hands: ['', '', '', '']}),
        error => error.code === 'schema' && error.path === '$.hands');
    const plannedMatch = planScene(scene);
    assert.equal(plannedMatch.multi_round, true);
    assert.equal(plannedMatch.rounds.length, 2);
    assert.equal(plannedMatch.rounds[0].round.ben, 2);
    assert.throws(() => compileScene({...scene, final: {ranking: [0, 1, 2, 3]}}),
        error => error.code === 'assertion' && error.path === '$.final.ranking');

    // 首局最终顺位也可在单局场景中声明。
    const single = compileScene({...scene.rounds[0], version: 1, seed: 3, final: {ranking: [1, 2, 3, 0]}});
    assert.deepEqual(single.final.ranking, [1, 2, 3, 0]);
});

test('result assertions check fans, han/fu, dora, points, hand, waits, furiten and settlement against core', () => {
    const base = nineGates();
    const good = {
        winner: 1, zimo: true, fans: [{name: '纯正九莲宝灯', val: 2}], fans_exact: true,
        han: 2, fu: 0, yakuman: true, dora: 0, ura_dora: 0, aka_dora: 0, kita_dora: 0,
        point_sum: 64000, point_rong: 64000, point_zimo_qin: 32000, point_zimo_xian: 16000,
        hand: '1112345678999m 5m', waits: '123456789m', tenpai: [1], furiten: [], pao_seats: [],
        delta_scores: [-32000, 65000, -16000, -16000], scores: [-7000, 89000, 9000, 9000],
        old_scores: [25000, 24000, 25000, 25000],
    };
    assert.doesNotThrow(() => compileScene({...base, assertions: good}));
    const {fans_exact: _, ...withoutExact} = good;
    assert.doesNotThrow(() => compileScene({...base, assertions: {...withoutExact, fans: [{id: 47}], hand: '1m1m1m2m3m4m5m6m7m8m9m9m9m 5m'}}));

    const cases = [
        [{han: 3}, '$.assertions.han'],
        [{fu: 10}, '$.assertions.fu'],
        [{fans: [{name: '立直'}]}, '$.assertions.fans[0]'],
        [{dora: 1}, '$.assertions.dora'],
        [{point_sum: 63000}, '$.assertions.point_sum'],
        [{hand: '1112345678999m'}, '$.assertions.hand'],
        [{waits: '18m'}, '$.assertions.waits'],
        [{tenpai: [1, 2]}, '$.assertions.tenpai'],
        [{furiten: [1]}, '$.assertions.furiten'],
        [{delta_scores: [-32000, 64000, -16000, -16000]}, '$.assertions.delta_scores'],
        [{melds: [{op: 'pon', tiles: '111m'}]}, '$.assertions.melds[0]'],
    ];
    for (const [patch, expectedPath] of cases) {
        assert.throws(() => compileScene({...base, assertions: {...good, ...patch}}), error => {
            assert.equal(error.code, 'assertion', expectedPath);
            assert.equal(error.path, expectedPath);
            return true;
        });
    }
    // 未知番种名称和未知断言字段在结构校验阶段报错。
    assert.throws(() => compileScene({...base, assertions: {fans: [{name: '不存在的番种'}]}}),
        error => error.code === 'schema' && error.path === '$.assertions.fans[0].name');
    assert.throws(() => planScene({...base, assertions: {unknown: 1}}), error => error.code === 'schema');
    assert.throws(() => planScene({...base, assertions: {fans: [{name: '立直', id: 1}]}}), error => error.code === 'schema');

    // 振听：先打出听牌张再自摸，核心 zhenting.result 为真。
    const furitenScene = {
        version: 1, seed: 5, hands: ['', '123m 456p 789s 11z 55z', '', ''], wall: {head: '5z 9p 9p 9p 5z'},
        actions: [{op: 'discard'}, {op: 'draw'}, {op: 'discard', tile: '5z'}, {op: 'draw'}, {op: 'discard'},
            {op: 'draw'}, {op: 'discard'}, {op: 'draw'}, {op: 'discard'}, {op: 'draw'}, {op: 'win', seat: 1}],
        assertions: {winner: 1, zimo: true, furiten: [1], waits: '15z'},
    };
    assert.doesNotThrow(() => compileScene(furitenScene));
    assert.throws(() => compileScene({...furitenScene, assertions: {...furitenScene.assertions, furiten: []}}),
        error => error.code === 'assertion' && error.path === '$.assertions.furiten');
});

test('pao, melds and independent ledger are verified item by item', () => {
    const hands = ['5z 123m 456m 789m 123p 4p', '55z 66z 77z 234p 9p 234s', '6z 9p 111m 222m 333m 4m 5m', '7z 123s 456s 789s 11p 2p'];
    const scene = {
        version: 1, seed: 9, hands,
        actions: [
            {op: 'discard', tile: '5z'}, {op: 'pon', seat: 1, tiles: '55z'}, {op: 'discard', seat: 1, tile: '2s'},
            {op: 'draw'}, {op: 'discard', tile: '6z'}, {op: 'pon', seat: 1, tiles: '66z'}, {op: 'discard', seat: 1, tile: '3s'},
            {op: 'draw'}, {op: 'discard', tile: '4m'}, {op: 'draw'}, {op: 'discard', tile: '7z'},
            {op: 'pon', seat: 1, tiles: '77z'}, {op: 'discard', seat: 1, tile: '4s'},
            {op: 'draw'}, {op: 'discard', tile: '9p'}, {op: 'win', seat: 1},
        ],
        assertions: {
            winner: 1, zimo: false, pao_seats: [3], fans: [{name: '大三元'}], point_rong: 32000,
            melds: [{op: 'pon', tiles: '555z'}, {op: 'pon', tiles: '666z'}, {op: 'pon', tiles: '777z'}],
            hand: '234p 9p 9p',
        },
    };
    const compiled = compileScene(scene);
    const entries = compiled.ledger.entries;
    assert.deepEqual(entries, [
        {from: 3, to: 1, reason: 'bao', amount: 16000},
        {from: 2, to: 1, reason: 'ron', amount: 16000},
    ]);
    assert.equal(compiled.ledger.conserved, true);
    assert.equal(compiled.ledger.total, 100000);
    assert.throws(() => compileScene({...scene, assertions: {...scene.assertions, pao_seats: [2]}}),
        error => error.code === 'assertion' && error.path === '$.assertions.pao_seats');
});

test('ledger records riichi, tsumo, kyotaku, noten and deposits and checks conservation', () => {
    const nine = compileScene(nineGates());
    assert.deepEqual(nine.ledger.entries, [
        {from: 1, to: -1, reason: 'riichi', amount: 1000},
        {from: 0, to: 1, reason: 'tsumo', amount: 32000},
        {from: 2, to: 1, reason: 'tsumo', amount: 16000},
        {from: 3, to: 1, reason: 'tsumo', amount: 16000},
        {from: -1, to: 1, reason: 'kyotaku', amount: 1000},
    ]);
    assert.equal(nine.ledger.total, 100000);
    assert.equal(nine.ledger.end_sticks, 0);

    // 荒牌流局罚符：按核心听牌判定与 noting_fafu 规则逐对生成。
    const draw = compileScene({
        version: 1, seed: 9,
        hands: ['123m 456m 789m 11z 55z 3z', '123m 456p 789s 11z 56z', '123p 456p 789p 22z 66z', '123s 456s 789s 33z 77z'],
        actions: [{op: 'discard'}, {op: 'exhaustive'}],
    });
    assert.ok(draw.ledger.entries.length > 0);
    assert.ok(draw.ledger.entries.every(entry => entry.reason === 'noten' && entry.amount === 750));
    assert.equal(draw.ledger.conserved, true);
    assert.equal(draw.ledger.total, 100000);

    // 暗牌与开牌费用进入供托池，账本与核心结算一致。
    const anye = compileScene({
        version: 1, seed: 2, rules: {reveal_discard: true},
        hands: ['1112345678999m 7z', '123p 456s 789m 22z 66z', '123456p789s333z5z', ''], wall: {head: '5z'},
        actions: [{op: 'discard', tile: '7z', anpai: true}, {op: 'unveil', seat: 1}, {op: 'draw'}, {op: 'discard'}, {op: 'exhaustive'}],
    });
    assert.deepEqual(anye.ledger.entries.slice(0, 2), [
        {from: 0, to: -1, reason: 'anpai', amount: 1000},
        {from: 1, to: -1, reason: 'unveil', amount: 2000},
    ]);
    assert.equal(anye.ledger.end_sticks, 3);
    assert.equal(anye.ledger.conserved, true);
});

test('multi-round candidates fall back when later verification fails', () => {
    const targetM = {shape: 'pure_nine_gates', suit: 'm', seat: 1, riichi_turn: 6, win_turn: 7, winning_tile: '5m'};
    const targetP = {shape: 'pure_nine_gates', suit: 'p', seat: 1, riichi_turn: 6, win_turn: 7, winning_tile: '5p'};
    const scene = {
        version: 1, seed: 45, strategy: 'shape',
        initial: {chang: 0, ju: 0, ben: 0, riichi_sticks: 0, scores: Array(4).fill(25000)},
        rounds: [{hands: ['', '', '', ''], target_candidates: [targetM, targetP],
            assertions: {winner: 1, zimo: true, fans: [{name: '纯正九莲宝灯'}], winning_tile: '5p'}}],
    };
    const compiled = compileScene(scene);
    const win = compiled.replay.data.data.actions.at(-1).result.data.hules[0];
    assert.equal(win.hu_tile, '5p');
    assert.equal(compiled.plan.rounds[0].terminal.winning_tile, '5p');
    assert.throws(() => compileScene({...scene, rounds: [{...scene.rounds[0], target_candidates: [
        targetM, {...targetM, suit: 's', winning_tile: '5s'}]}]}),
    error => error.code === 'unsatisfied' && error.path === '$.rounds[0].target_candidates');
});

test('target candidates prefer the higher naturalness score before core fallback', () => {
    const scene = {
        version: 1, seed: 45,
        target_candidates: [
            {shape: 'pure_nine_gates', suit: 'm', seat: 1, riichi_turn: 2, win_turn: 9, winning_tile: '5m'},
            {shape: 'pure_nine_gates', suit: 'm', seat: 1, riichi_turn: 2, win_turn: 7, winning_tile: '5m'},
        ],
    };
    const compiled = compileScene(scene);
    assert.equal(compiled.plan.terminal.win_turn, 7);
});

test('target fan search generates a standard hand and verifies it with the core', () => {
    const compiled = compileScene({version: 1, seed: 17, target: {
        fans: [{id: 12}], seat: 1, riichi_turn: 2, win_turn: 7, winning_tile: '5m',
    }});
    const hule = compiled.replay.data.data.actions.at(-1).result.data.hules[0];
    assert.ok(hule.fans.some(fan => fan.id === 12));
});


test('strict mode metadata and display fields are gated by mode capabilities', () => {
    const base = nineGates();
    assert.throws(() => planScene({...base, intent: '测试'}), error => error.code === 'schema' && error.path === '$.intent');
    assert.equal(planScene({...base, mode: 'synthetic', intent: '测试', title: '标题'}).state.phase, 'finished');
    assert.throws(() => planScene({...base, mode: 'synthetic', display: {}}), error => error.code === 'schema' && error.path === '$.display');
    assert.doesNotThrow(() => planScene({...base, mode: 'display', intent: '测试', display: {scale: 1}}));
    assert.throws(() => planScene({...base, mode: 'unknown'}), error => error.code === 'schema' && error.path === '$.mode');
});

test('result assertions select the hule matching winner in multi-ron scenes', () => {
    const hands = ['3m 123p 456p 789s 11z 55z', '24m 345p 678p 345s 66s', '45m 234p 567p 234s 88s', '24m 234p 678p 678s 55s'];
    const scene = {
        version: 1, seed: 3, hands,
        actions: [{op: 'discard', tile: '3m'}, {op: 'win', seats: [1, 2]}],
        assertions: {winner: 1, zimo: false, han: 1, fu: 40},
    };
    assert.doesNotThrow(() => compileScene(scene));
    assert.throws(() => compileScene({...scene, assertions: {winner: 3, zimo: false, han: 1}}),
        error => error.code === 'assertion' && error.path === '$.assertions.winner');
});
