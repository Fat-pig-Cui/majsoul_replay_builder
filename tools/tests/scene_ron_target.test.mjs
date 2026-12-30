// SPDX-License-Identifier: MIT
// 逆向目标的荣和分支。
import test from 'node:test';
import assert from 'node:assert/strict';
import {planScene} from '../lib/scene_authoring.mjs';
import {compileScene} from '../lib/scene_compiler.mjs';

test('target can generate a ron from a declared source seat', () => {
    const scene = {
        version: 1,
        seed: 13,
        hands: ['', '', '', ''],
        target: {
            concealed_before_win: '123m 456p 789s 234m 1z',
            seat: 1,
            source_seat: 0,
            zimo: false,
            dora: 1,
            ura_dora: 1,
            riichi_turn: 2,
            win_turn: 3,
            winning_tile: '1z',
        },
        assertions: {winner: 1, zimo: false, winning_tile: '1z'},
    };
    const plan = planScene(scene);
    assert.equal(plan.terminal.zimo, false);
    assert.equal(plan.terminal.winner, 1);
    const compiled = compileScene(scene);
    const terminal = compiled.replay.data.data.actions.at(-1).result;
    assert.equal(terminal.name, '.lq.RecordHule');
    const hule = terminal.data.hules.find(item => item.seat === 1);
    assert.equal(hule.zimo, false);
    assert.equal(hule.hu_tile, '1z');
    assert.equal(hule.fans.find(fan => fan.id === 31)?.val, 1);
    assert.equal(hule.fans.find(fan => fan.id === 33)?.val, 1);
});

test('ron target requires a distinct source seat', () => {
    assert.throws(() => planScene({version: 1, target: {
        concealed_before_win: '123m456p789s234m1z', seat: 1, zimo: false,
        riichi_turn: 2, win_turn: 3, winning_tile: '1z',
    }}), error => error.code === 'target' && error.path === '$.target.source_seat');
});

test('target can arrange red fives in a generic concealed hand', () => {
    const scene = {
        version: 1,
        hands: ['', '', '', ''],
        target: {
            concealed_before_win: '123m 456p 789s 55m 11z',
            seat: 1,
            zimo: true,
            aka_dora: 1,
            riichi_turn: 2,
            win_turn: 3,
            winning_tile: '5m',
        },
    };
    const plan = planScene(scene);
    assert.equal(plan.assertions.aka_dora, 1);
    assert.ok(plan.state.hand[1].some(tile => tile.startsWith('0')));
    const compiled = compileScene(scene);
    const hule = compiled.replay.data.data.actions.at(-1).result.data.hules[0];
    assert.equal(hule.fans.find(fan => fan.id === 32)?.val, 1);
});
