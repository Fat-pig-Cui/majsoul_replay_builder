// SPDX-License-Identifier: MIT
/**
 * 活动模式性质/模糊测试：固定种子生成合成手牌，覆盖活动开关组合的公共计算热点。
 * 这些用例验证不变量和确定性，不把随机手牌的结果当作规则裁定。
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import {clearProject, randomPaishan} from '../.generated/replay_editor/core/core.js';
import {setConfig} from '../.generated/replay_editor/core/short_function.js';
import {calcFan} from '../.generated/replay_editor/core/calc_fan.js';
import {calcTingpai} from '../.generated/replay_editor/core/exported_utils.js';
import {calcXiaKeShang, updateShoumoqie} from '../.generated/replay_editor/core/utils.js';
import {qiangduoSubmit, qiangduoTake} from '../.generated/replay_editor/core/activity_function.js';
import {is_baopaishuangren, is_qiangduozhizhan} from '../.generated/replay_editor/core/misc.js';
import * as data from '../.generated/replay_editor/core/data.js';

const HAND_SEED = 0x9e3779b9;
const tileKinds = [
    ...['m', 'p', 's'].flatMap(suit => Array.from({length: 9}, (_, index) => `${index + 1}${suit}`)),
    ...Array.from({length: 7}, (_, index) => `${index + 1}z`),
];

const activityCases = [
    ['龙之目玉', {muyu_mode: true}],
    ['xuezhandaodi', {xuezhandaodi: true}],
    ['wanxiangxiuluo', {wanxiangxiuluo_mode: true}],
    ['zhanxing', {zhanxing: true}],
    ['hunzhiyiji', {hunzhiyiji_mode: true}],
    ['yongchang', {yongchang_mode: true}],
    ['beishuizhizhan', {beishuizhizhan_mode: true}],
    ['tianming', {tianming_mode: true}],
    ['qingtianjing', {_qingtianjing: true}],
    ['field-spells', {field_spell_mode: 50505, amusement_switches: [18]}],
    ['qiangduozhizhan', {amusement_switches: [19]}],
    ['baopaishuangren', {baopaishuangren_mode: true}],
];

const silence = () => {
    const original = {log: console.log, warn: console.warn, error: console.error};
    console.log = console.warn = console.error = () => {};
    return () => Object.assign(console, original);
};

const nextRandom = state => {
    state.value = Math.imul(state.value ^ (state.value >>> 15), 1 | state.value);
    state.value ^= state.value + Math.imul(state.value ^ (state.value >>> 7), 61 | state.value);
    return (state.value ^ (state.value >>> 14)) >>> 0;
};

const makeHand = (state, size, wildcard = false) => {
    const hand = [];
    const counts = new Map();
    while (hand.length < size) {
        const tile = tileKinds[nextRandom(state) % tileKinds.length];
        const count = counts.get(tile) ?? 0;
        if (count < 4) {
            counts.set(tile, count + 1);
            hand.push(tile);
        }
    }
    if (wildcard)
        hand[0] = 'bd';
    return hand;
};

const setup = detailRule => {
    clearProject();
    setConfig({category: 1, meta: {mode_id: 0}, mode: {mode: 1, detail_rule: detailRule}});
    data.begin_tiles[0] = '1112345678999m5p';
    data.begin_tiles[1] = '1112345678999p';
    data.begin_tiles[2] = '1112345678999s';
    data.begin_tiles[3] = '1112223334445z';
    randomPaishan();
    data.fulu[0] = [];
    data.dora_indicator[0] = detailRule.baopaishuangren_mode ? ['2m', '3m', '4m'] : ['2m'];
    data.dora_indicator[1] = detailRule.baopaishuangren_mode ? ['2m', '3m', '4m'] : ['2m'];
    if (!detailRule.baopaishuangren_mode)
        data.dora_cnt.cnt = data.dora_cnt.li_cnt = 1;
};

const assertFanShape = result => {
    assert.ok(result && Array.isArray(result.fans));
    assert.equal(typeof result.yiman, 'boolean');
    assert.ok(Number.isFinite(result.fu));
    for (const fan of result.fans) {
        assert.ok(Number.isInteger(fan.id));
        assert.ok(Number.isFinite(fan.val));
    }
};

test('活动模式 calcFan/calcTingpai 模糊性质：确定、无 NaN、输入不变', () => {
    const restore = silence();
    try {
        for (const [name, detailRule] of activityCases) {
            for (let iteration = 0; iteration < 12; iteration++) {
                const state = {value: (HAND_SEED + iteration * 0x45d9f3b) >>> 0};
                setup({...detailRule});
                const hand14 = makeHand(state, 14, name === 'wanxiangxiuluo' && iteration % 3 === 0);
                const hand13 = hand14.slice(0, 13);
                data.player_tiles[0] = hand13.slice();
                const beforeTing = data.player_tiles[0].slice();
                const firstTing = calcTingpai(0);
                const secondTing = calcTingpai(0);
                assert.deepEqual(secondTing, firstTing, `${name} 听牌结果不确定`);
                assert.deepEqual(data.player_tiles[0], beforeTing, `${name} calcTingpai 修改手牌`);
                assert.equal(new Set(firstTing.map(item => item.tile)).size, firstTing.length);

                data.player_tiles[0] = hand14.slice();
                const beforeFan = data.player_tiles[0].slice();
                const firstFan = calcFan(0, true);
                const secondFan = calcFan(0, true);
                assertFanShape(firstFan);
                assert.deepEqual(secondFan, firstFan, `${name} 番数结果不确定`);
                assert.deepEqual(data.player_tiles[0], beforeFan, `${name} calcFan 修改手牌`);
            }
        }
    } finally {
        restore();
    }
});

test('宝牌双刃默认使用活动场50000起点', () => {
    clearProject();
    setConfig({category: 2, meta: {mode_id: 55}, mode: {mode: 1, detail_rule: {baopaishuangren_mode: true}}});
    assert.deepEqual(data.scores, [50000, 50000, 50000, 50000]);
});

test('活动模式辅助状态模糊性质：咏唱最长段和下克上倍率有界', () => {
    const restore = silence();
    try {
        for (let iteration = 0; iteration < 64; iteration++) {
            const state = {value: (HAND_SEED ^ iteration) >>> 0};
            setup({yongchang_mode: true, amusement_switches: [18]});
            const sequence = Array.from({length: nextRandom(state) % 28}, () => (nextRandom(state) & 1) === 1);
            data.shoumoqie[0] = sequence;
            updateShoumoqie(0);
            const info = data.yongchang_data[0];
            assert.ok(Number.isInteger(info.moqie_count) && info.moqie_count >= 0 && info.moqie_count <= sequence.length);
            assert.ok(Number.isInteger(info.shouqie_count) && info.shouqie_count >= 0 && info.shouqie_count <= sequence.length);
            assert.ok(Number.isInteger(info.moqie_bonus) && info.moqie_bonus >= 0);
            assert.ok(Number.isInteger(info.shouqie_bonus) && info.shouqie_bonus >= 0);

            data.scores[0] = nextRandom(state) % 50000;
            data.scores[1] = nextRandom(state) % 50000;
            data.scores[2] = nextRandom(state) % 50000;
            data.scores[3] = nextRandom(state) % 50000;
            const multipliers = calcXiaKeShang();
            assert.equal(multipliers.length, 4);
            assert.ok(multipliers.every(value => [1, 2, 3, 4].includes(value)));
        }
    } finally {
        restore();
    }
});

test('活动场规则开关与强夺之战牌谱动作', () => {
    const restore = silence();
    try {
        setup({amusement_switches: [19]});
        assert.equal(is_qiangduozhizhan(), true);
        assert.equal(is_baopaishuangren(), false);
        data.all_data.cur_actions.length = 0;
        qiangduoSubmit([{submit_seat: 1, groups: [{count: 3, tiles: ['1m', '2m', '3m']}]}]);
        qiangduoTake([{take_seat: 0, from_seat: 1, count: 1, tiles: ['2m']}]);
        assert.deepEqual(data.all_data.cur_actions.map(action => action.name), ['RecordSubmit', 'RecordTake']);
        assert.deepEqual(data.all_data.cur_actions[0].data.submits[0].groups[0].tiles, ['1m', '2m', '3m']);

        setup({baopaishuangren_mode: true});
        assert.equal(is_qiangduozhizhan(), false);
        assert.equal(is_baopaishuangren(), true);
        assert.equal(data.dora_cnt.cnt, 3);
        assert.equal(data.dora_cnt.li_cnt, 3);
    } finally {
        restore();
    }
});
