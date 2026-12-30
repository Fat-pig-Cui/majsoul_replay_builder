// SPDX-License-Identifier: MIT
// 增量场景会话：继续、回滚、分支与失败原子性。
import test from 'node:test';
import assert from 'node:assert/strict';
import {compareNaturalness, createSceneSession, rankScenePlans} from '../lib/scene_authoring.mjs';

const partialScene = () => ({version: 1, allow_partial: true,
    hands: ['', '123m 456p 789s 11z', '', ''], actions: [{op: 'discard'}]});

test('增量会话可以继续并恢复到快照', () => {
    const session = createSceneSession(partialScene());
    assert.equal(session.inspect().state.phase, 'draw');
    const snapshot = session.snapshot();

    session.apply([{op: 'draw'}]);
    assert.equal(session.inspect().state.phase, 'discard');
    session.apply([{op: 'discard'}]);
    assert.equal(session.inspect().state.phase, 'draw');

    session.restore(snapshot);
    assert.equal(session.inspect().state.phase, 'draw');
    assert.equal(session.inspect().state.history.length, 1);
});

test('分支会话互不影响父会话', () => {
    const session = createSceneSession(partialScene());
    const branches = session.branch([[{op: 'draw'}], [{op: 'draw'}]]);
    assert.equal(branches.length, 2);
    assert.ok(branches.every(branch => branch.ok));
    assert.ok(branches.every(branch => branch.state.state.phase === 'discard'));
    assert.equal(session.inspect().state.history.length, 1);
});

test('会话动作失败时保留原状态，并可从 fork 独立继续', () => {
    const session = createSceneSession(partialScene());
    const before = session.inspect();
    assert.throws(() => session.apply([{op: 'discard'}]), error => error.code === 'state');
    assert.deepEqual(session.inspect().state, before.state);

    const fork = session.fork();
    fork.apply([{op: 'draw'}]);
    assert.equal(fork.inspect().state.phase, 'discard');
    assert.equal(session.inspect().state.phase, 'draw');
});

test('naturalness exposes a deterministic score and ranking helper', () => {
    const session = createSceneSession(partialScene());
    const branches = session.branch([[{op: 'draw'}], [{op: 'draw'}]])
        .filter(branch => branch.ok).map(branch => branch.session.inspect());
    assert.equal(typeof branches[0].naturalness.score, 'number');
    assert.equal(compareNaturalness(branches[0].naturalness, branches[1].naturalness), 0);
    assert.equal(rankScenePlans(branches).length, 2);
});
