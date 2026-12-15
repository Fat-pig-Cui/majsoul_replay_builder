import test from 'node:test';
import assert from 'node:assert/strict';
import {countTileVector, tileIndex} from '../.generated/replay_editor/core/tile_vector.js';

test('34 格牌面向量统一红宝牌索引', () => {
    assert.equal(tileIndex('0m'), tileIndex('5m'));
    const counts = countTileVector(['0m', '5m', '1z', 'bd']);
    assert.equal(counts[tileIndex('5m')], 2);
    assert.equal(counts[tileIndex('1z')], 1);
    assert.equal(counts.reduce((sum, value) => sum + value, 0), 3);
});
