// SPDX-License-Identifier: MIT
// JS-11：百搭代表牌选择应排除里宝评分，同分候选顺序随机；只测试无副作用的纯函数。
import test from 'node:test';
import assert from 'node:assert/strict';

import {candidateTiles, isBetterCandidate, selectionSudian} from '../.generated/replay_editor/core/wildcard.js';
import {seedRng} from '../.generated/replay_editor/core/rng.js';
import {Constants} from '../.generated/replay_editor/core/constants.js';

const ret = (fans, fu = 30, yiman = false) => ({yiman, fans, fu});

test('候选评分排除里宝 id33', () => {
    const withUra = ret([{id: 2, val: 1}, {id: 33, val: 5}]);
    const withoutUra = ret([{id: 2, val: 1}]);
    assert.equal(selectionSudian(withUra), selectionSudian(withoutUra));
    assert.equal(isBetterCandidate(withUra, withoutUra), false);
    assert.equal(isBetterCandidate(withoutUra, withUra), false);
});

test('候选比较使用排除里宝后的番数', () => {
    const low = ret([{id: 2, val: 1}]);
    const high = ret([{id: 2, val: 1}, {id: 3, val: 2}]);
    assert.equal(isBetterCandidate(low, high), true);
    assert.equal(isBetterCandidate(high, low), false);
});

test('候选牌顺序由种子随机化且覆盖全部牌种', () => {
    seedRng(1);
    const first = candidateTiles();
    seedRng(1);
    const repeat = candidateTiles();
    assert.deepEqual(first, repeat);

    seedRng(2);
    const second = candidateTiles();
    assert.notDeepEqual(first, second);
    assert.deepEqual([...first].sort(), [...Constants.TILE_NO_AKA].sort());
});
