// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import {clearProject, randomPaishan, qiepai} from '../.generated/replay_editor/core/core.js';
import {setConfig} from '../.generated/replay_editor/core/short_function.js';
import {separate} from '../.generated/replay_editor/core/exported_utils.js';
import {calcFan} from '../.generated/replay_editor/core/calc_fan.js';
import {calcFanCount, calcSudian} from '../.generated/replay_editor/core/utils.js';
import {huleOnePlayer} from '../.generated/replay_editor/core/hule_one_player.js';
import * as data from '../.generated/replay_editor/core/data.js';

const setup = (hand, {activity = true, riichi = false, indicators = ['1m', '4m', '7z'],
    ura = ['2m', '4z', '5z']} = {}) => {
    clearProject();
    setConfig({category: 1, meta: {mode_id: 0}, mode: {mode: 1,
        detail_rule: {baopaishuangren_mode: activity}}});
    const originalLog = console.log;
    console.log = () => {};
    try { randomPaishan(); } finally { console.log = originalLog; }
    data.player_tiles[1] = separate(hand);
    data.fulu[1] = [];
    data.liqi_info[1] = {liqi: riichi ? 1 : 0, yifa: 0, kai: false};
    data.dora_indicator[0] = indicators;
    data.dora_indicator[1] = ura;
    data.dora_cnt.cnt = indicators.length;
    data.dora_cnt.li_cnt = ura.length;
};
const bonuses = ret => ret.fans.filter(fan => [31, 32, 33, 34, 810].includes(fan.id))
    .sort((a, b) => a.id - b.id);

test('普通形：宝牌与影牌分别输出官方 id，非立直不计里影牌', () => {
    setup('123456m789p34s22s5s');
    const result = calcFan(1, false, 0);
    assert.deepEqual(bonuses(result), [{id: 31, val: 4}, {id: 810, val: 2}]);
    assert.equal(calcFanCount(result), 3); // 平和1 + 宝牌4 - 影牌2
    assert.equal(calcSudian(result), 960);
});

test('立直：里宝牌仍为 id33，表里影牌合计记在 id810', () => {
    setup('123456m789p34s22s5s', {riichi: true});
    const result = calcFan(1, false, 0);
    assert.deepEqual(bonuses(result), [{id: 31, val: 4}, {id: 33, val: 2}, {id: 810, val: 3}]);
    assert.equal(calcFanCount(result), 5); // 立直平和2 + 4 + 2 - 3
});

test('赤宝牌只加一番，影牌按普通五与赤五的合计张数扣减', () => {
    setup('123406m789p34s22s5s', {indicators: ['1m', '5m', '7z']});
    const result = calcFan(1, false, 0);
    assert.deepEqual(bonuses(result), [{id: 31, val: 4}, {id: 32, val: 1}, {id: 810, val: 2}]);
    assert.equal(calcFanCount(result), 4);
});

test('七对子：扣到零番时 count 为一，明细不伪造宝牌', () => {
    setup('11m22m33p44p55s66s77z', {indicators: ['7z', '4z', '5z']});
    const result = calcFan(1, false, 0);
    assert.deepEqual(result.fans, [{id: 25, val: 2}, {id: 810, val: 2}]);
    assert.equal(calcFanCount(result), 1);
    assert.equal(calcSudian(result), 200);
});

test('普通形最低一番与一番缚分开，无役不能靠宝牌或最低一番和牌', () => {
    setup('123456m789p34s88s5s', {indicators: ['8s', '8s', '8s']});
    const result = calcFan(1, false, 0);
    assert.deepEqual(bonuses(result), [{id: 810, val: 6}]);
    assert.equal(calcFanCount(result), 1);
    assert.equal(calcSudian(result), 240);
    setup('123456m789p345s22s'); // 单骑，无其他役
    assert.equal(calcSudian(calcFan(1, false, 0)), -2000);
    assert.equal(calcFanCount({yiman: false, fu: 30, fans: [{id: 31, val: 6}, {id: 810, val: 1}]}), 0);
});

test('影牌为零时省略；正常模式保留原宝牌番数；役满不扣影牌', () => {
    setup('123456m789p34s22s5s', {indicators: ['4z', '5z', '6z']});
    assert.deepEqual(bonuses(calcFan(1, false, 0)), []);
    setup('123456m789p34s22s5s', {activity: false});
    assert.deepEqual(bonuses(calcFan(1, false, 0)), [{id: 31, val: 2}]);
    setup('119m19p19s123456z7z');
    const yakuman = calcFan(1, false, 0);
    assert.equal(yakuman.yiman, true);
    assert.deepEqual(bonuses(yakuman), []);
    assert.equal(calcSudian(yakuman), 8000);
});

test('七对子立直同样分别记录表宝、里宝与正数影牌', () => {
    setup('11m22m33p44p55s66s77z', {riichi: true, indicators: ['1m', '4z', '5z'], ura: ['3p', '4z', '5z']});
    const result = calcFan(1, false, 0);
    assert.deepEqual(bonuses(result), [{id: 31, val: 4}, {id: 33, val: 4}, {id: 810, val: 4}]);
    assert.equal(calcFanCount(result), 7);
});

for (const [seat, total, deltas] of [
    [0, 1200, [1200, -400, -400, -400]],
    [1, 800, [-400, 800, -200, -200]],
]) {
    test(`一番20符自摸总计等于各家取整后付款之和，seat=${seat}`, () => {
        setup('123456m789p34s55s2s', {indicators: ['9p', '3z', '5z']});
        data.player_tiles[seat] = separate('123456m789p34s55s2s');
        data.liqi_info[seat] = {liqi: 0, yifa: 0, kai: false};
        data.all_data.cur_actions.push({name: 'RecordDealTile', data: {seat, tile: '2s'}});
        const hule = huleOnePlayer(seat);
        assert.equal(hule.count, 1);
        assert.equal(hule.fu, 20);
        assert.equal(hule.point_sum, total);
        assert.deepEqual(data.delta_scores, deltas);
    });
}

test('结算：一番25符800点，影牌 id810/val2 不变', () => {
    setup('11m22m33p44p55s66s7z', {indicators: ['7z', '4z', '5z']});
    data.player_tiles[0] = separate('123456789m123p7z7z');
    qiepai(0, '7z');
    const hule = huleOnePlayer(1);
    assert.equal(hule.count, 1);
    assert.equal(hule.fu, 25);
    assert.equal(hule.point_rong, 800);
    assert.deepEqual(data.delta_scores, [-800, 800, 0, 0]);
    assert.equal(hule.fans.find(fan => fan.id === 810).val, 2);
});
