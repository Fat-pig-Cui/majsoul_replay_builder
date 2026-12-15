// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import {calcFlowerPigDeltas} from '../.generated/replay_editor/core/chuanma_settlement.js';
import {clearProject, huangpai, randomPaishan} from '../.generated/replay_editor/core/core.js';
import {setConfig} from '../.generated/replay_editor/core/short_function.js';
import * as data from '../.generated/replay_editor/core/data.js';
import {separate} from '../.generated/replay_editor/core/exported_utils.js';

const net = (matrix) => matrix.map(row => row.reduce((total, value) => total + value, 0));

test('赤羽全员未听时仍结算花猪，收支守恒', () => {
    const result = calcFlowerPigDeltas([true, false, false, false], [false, false, false, false], [0, 0, 0, 0]);
    assert.deepEqual(net(result), [-24000, 8000, 8000, 8000]);
    assert.equal(net(result).reduce((a, b) => a + b, 0), 0);
});

test('赤羽多名花猪互不支付，已和牌玩家不参与', () => {
    const result = calcFlowerPigDeltas([true, true, false, false], [false, false, true, false], [0, 0, 16000, 8000]);
    assert.deepEqual(net(result), [-8000, -8000, 0, 16000]);
});

test('花猪支付取 max(8000, 查大叫点数)', () => {
    // 2026-11-04 规则裁定：收款方查大叫点数高于 8000 时按实际点数支付。
    const result = calcFlowerPigDeltas([true, false, false, false], [false, false, false, false], [0, 0, 16000, 8000]);
    assert.deepEqual(net(result), [-32000, 8000, 16000, 8000]);
    assert.equal(net(result).reduce((a, b) => a + b, 0), 0);
});

test('多人听牌荒牌流局按逐家查大叫结算', () => {
    clearProject();
    setConfig({category: 1, meta: {mode_id: 0}, mode: {mode: 1, detail_rule: {chuanma: true}}});
    randomPaishan();
    const hands = ['1112223334445p', '2223334445556p', '123456789p147s9p', '123456789s147p9s'];
    for (let seat = 0; seat < 4; seat++) {
        data.player_tiles[seat] = separate(hands[seat]);
        data.gaps[seat] = 1;
        data.paihe[seat] = {liujumanguan: false, tiles: []};
    }
    huangpai();
    const score = data.all_data.all_actions.at(-1).at(-1).data.scores[0];
    assert.deepEqual(score.delta_scores, [16000, 16000, -16000, -16000]);
    assert.deepEqual(score.taxes, [0, 0, 0, 0]);
});

test('听牌者与花猪并存时先结算查大叫再过滤花猪付款对象', () => {
    clearProject();
    setConfig({category: 1, meta: {mode_id: 0}, mode: {mode: 1, detail_rule: {chuanma: true}}});
    randomPaishan();
    const hands = ['1112223334445p', '123456789p147s9p', '123456789m147p9m', '123456789s147p9s'];
    for (let seat = 0; seat < 4; seat++) {
        data.player_tiles[seat] = separate(hands[seat]);
        data.gaps[seat] = 1;
        data.paihe[seat] = {liujumanguan: false, tiles: []};
    }
    huangpai();
    const score = data.all_data.all_actions.at(-1).at(-1).data.scores[0];
    assert.deepEqual(score.delta_scores, [24000, 0, -24000, 0]);
    assert.deepEqual(score.taxes, [0, 0, 0, 0]);
});
