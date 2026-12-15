// SPDX-License-Identifier: MIT
// fanSearch 热路径的纯函数回归：中间牌计算必须与输入顺序和红宝牌标记无关。
import test from 'node:test';
import assert from 'node:assert/strict';
import {shunziMidTile} from '../.generated/replay_editor/core/fan_search.js';

test('shunziMidTile returns the numeric middle tile for unsorted sequences', () => {
    assert.equal(shunziMidTile(['3m', '1m', '2m']), '2m');
    assert.equal(shunziMidTile(['9p', '7p', '8p']), '8p');
});

test('shunziMidTile normalizes red fives before comparing', () => {
    assert.equal(shunziMidTile(['6m', '0m', '4m']), '5m');
});
