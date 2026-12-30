// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import {planScene} from '../lib/scene_authoring.mjs';
import {solvePlan} from '../lib/action_solver.mjs';

test('generic action solver finds a legal pon branch', () => {
    const plan = planScene({version: 1, allow_partial: true,
        hands: ['5m', '55m', '', ''], actions: [{op: 'discard', tile: '5m'}]});
    const result = solvePlan(plan, {contains_ops: ['pon']}, {maxDepth: 2});
    assert.equal(result.ok, true);
    assert.equal(result.actions[0].op, 'pon');
});

test('generic action solver reports bounded unsatisfied searches', () => {
    const plan = planScene({version: 1, allow_partial: true, actions: [{op: 'discard'}]});
    const result = solvePlan(plan, {terminal: 'win'}, {maxNodes: 2, maxDepth: 1});
    assert.equal(result.ok, false);
    assert.equal(result.error.code, 'unsatisfied');
});

test('generic action solver includes automatic kan actions', () => {
    const plan = planScene({version: 1, allow_partial: true,
        hands: ['1111m 234p 567s 11z', '', '', ''], actions: []});
    const result = solvePlan(plan, {contains_actions: ['auto_kan']}, {maxDepth: 1});
    assert.equal(result.ok, true);
    assert.equal(result.actions[0].op, 'auto_kan');
});

test('generic action solver matches state and history suffix goals', () => {
    const plan = planScene({version: 1, allow_partial: true,
        hands: ['5m', '55m', '', ''], actions: [{op: 'discard', tile: '5m'}]});
    const result = solvePlan(plan, {history_suffix: ['discard', 'pon'], phase: 'discard', seat: 1}, {maxDepth: 1});
    assert.equal(result.ok, true);
    assert.equal(result.actions[0].op, 'pon');
});

test('generic action solver can compose declarative strategy actions', () => {
    const plan = planScene({version: 1, allow_partial: true, actions: []});
    const result = solvePlan(plan, {contains_actions: ['auto_rank', 'auto_point_diff']}, {maxDepth: 2});
    assert.equal(result.ok, true);
    assert.deepEqual(result.actions.map(action => action.op), ['auto_rank', 'auto_point_diff']);
});
