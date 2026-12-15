// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import {beforeEach, test} from 'node:test';
import {calcFlowerPigDeltas} from '../../.generated/replay_editor/core/chuanma_settlement.js';
import {clearProject, gameBegin} from '../../.generated/replay_editor/core/core.js';
import * as state from '../../.generated/replay_editor/core/data.js';
import {recordAward, recordTransfer, recordTransferTo, settlementLedger, transferNet, awardTotal, truncateSettlementLedger} from '../../.generated/replay_editor/core/settlement.js';
import {setConfig} from '../../.generated/replay_editor/core/short_function.js';
import {resetRoundState} from '../../.generated/replay_editor/core/state.js';
import {calcSudianChuanma, calcSudianGuobiao, calcXiaKeShang} from '../../.generated/replay_editor/core/utils.js';
import {candidateTiles, isBetterCandidate, selectionSudian} from '../../.generated/replay_editor/core/wildcard.js';
import {seedRng} from '../../.generated/replay_editor/core/rng.js';

beforeEach(() => {
    clearProject();
    gameBegin();
    resetRoundState();
});

test('花猪支付按收款者查大叫计价，并排除花猪和已和牌者', () => {
    const matrix = calcFlowerPigDeltas([true, true, false, false], [false, false, true, false], [0, 0, 24000, 12000]);
    assert.deepEqual(matrix, [
        [0, 0, 0, -12000], [0, 0, 0, -12000], [0, 0, 0, 0], [12000, 12000, 0, 0],
    ]);
    const minimum = calcFlowerPigDeltas([true, false], [false, false], [0, 4000]);
    assert.deepEqual(minimum, [[0, -8000], [8000, 0]]);
    assert.throws(() => calcFlowerPigDeltas([true], [], [0]), /equal length/);
});

test('玩家转账和牌桌供托分别入账，拒绝非有限金额', () => {
    const temporary = [0, 0, 0, 0];
    recordTransferTo(temporary, 2000, 0, 1, 'gang');
    assert.deepEqual(temporary, [-2000, 2000, 0, 0]);
    recordTransfer(1000, 2, 1, 'ron');
    recordAward(2000, 1);
    recordAward(0, 0);
    recordTransfer(0, 0, 1);
    assert.deepEqual(state.delta_scores, [0, 3000, -1000, 0]);
    assert.equal(settlementLedger.length, 3);
    assert.equal(transferNet(), 0);
    assert.equal(awardTotal(), 2000);
    assert.throws(() => recordTransfer(Infinity, 0, 1), /有限数/);
    assert.throws(() => recordAward(NaN, 1), /有限数/);
    assert.equal(settlementLedger.length, 3);
    truncateSettlementLedger(2);
    assert.equal(awardTotal(), 0);
});

test('下克上以一万、两万、三万为分段边界', () => {
    setConfig({mode: {mode: 1, detail_rule: {amusement_switches: [18]}}});
    state.scores.splice(0, 4, 9999, 10000, 20000, 30000);
    assert.deepEqual(calcXiaKeShang(), [4, 3, 2, 1]);
    state.scores.splice(0, 4, 10000, 19999, 29999, 30001);
    assert.deepEqual(calcXiaKeShang(), [3, 3, 2, 1]);
});

test('川麻分数按番翻倍并封顶，国标花牌可以从起和点数排除', () => {
    const point = val => ({fans: val === 0 ? [] : [{id: 1006, val}], fu: 0});
    for (const [fan, total] of [[0, 0], [1, 1000], [3, 4000], [6, 32000], [7, 32000]])
        assert.equal(calcSudianChuanma(point(fan)), total);
    const withFlowers = {fans: [{id: 8040, val: 8}, {id: 8092, val: 2}], fu: 0};
    assert.equal(calcSudianGuobiao(withFlowers), 1000);
    assert.equal(calcSudianGuobiao(withFlowers, true), 800);
});

test('百搭选牌只比较有效分，里宝不改变等分候选顺序', () => {
    const base = {fans: [{id: 2, val: 1}], fu: 30};
    const withHidden = {...base, fans: [...base.fans, {id: 33, val: 4}]};
    const withVisible = {...base, fans: [...base.fans, {id: 31, val: 1}]};
    assert.equal(selectionSudian(base), selectionSudian(withHidden));
    assert.equal(isBetterCandidate(base, withHidden), false);
    assert.equal(isBetterCandidate(base, withVisible), true);
    seedRng(123);
    const first = candidateTiles();
    seedRng(123);
    assert.deepEqual(candidateTiles(), first);
    assert.equal(new Set(first).size, 34);
    assert.ok(!first.includes('0m'));
});
