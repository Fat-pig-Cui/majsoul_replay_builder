// SPDX-License-Identifier: MIT
// 阶段三结算台账测试：逐笔记录、整数金额、玩家间转账守恒、牌桌奖励与 delta_scores 一致。
// 只使用合成状态；需要先构建 tools/.generated（npm test 会执行）。
import test from 'node:test';
import assert from 'node:assert/strict';

import {clearProject, huangpai, mopai, randomPaishan, zimingpai} from '../.generated/replay_editor/core/core.js';
import {dingque} from '../.generated/replay_editor/core/activity_function.js';
import {setConfig} from '../.generated/replay_editor/core/short_function.js';
import {
    awardTotal, clearSettlementLedger, settlementLedger, transferNet,
} from '../.generated/replay_editor/core/settlement.js';
import {huleOnePlayer} from '../.generated/replay_editor/core/hule_one_player.js';
import * as data from '../.generated/replay_editor/core/data.js';
import {separate} from '../.generated/replay_editor/core/exported_utils.js';

const tiles = text => separate(text);

const config = (detailRule = {}, mode = 1) => ({
    category: 1, meta: {mode_id: 0}, mode: {mode, detail_rule: detailRule},
});

const reset = (detailRule = {}, mode = 1) => {
    clearProject();
    clearSettlementLedger();
    setConfig(config(detailRule, mode));
    randomPaishan();
    data.all_data.cur_actions.length = 0;
    data.delta_scores.fill(0);
};

const allAmountsIntegral = () => settlementLedger.every(entry => Number.isInteger(entry.amount));
const deltaSum = () => data.delta_scores.reduce((sum, value) => sum + value, 0);

test('结算台账记录三麻自摸转账，玩家间净额为 0', () => {
    reset({_no_zimosun: true}, 11);
    data.player_tiles[0] = tiles('112233p456789s5z5z');
    data.base_info.ju = 0;
    data.liqi_info[0] = {liqi: 1, yifa: 1, kai: false};
    data.dora_indicator[0] = data.dora_indicator[1] = [];
    data.dora_cnt.cnt = data.dora_cnt.li_cnt = 0;
    data.all_data.cur_actions.push({name: 'RecordDealTile', data: {seat: 0, tile: '5z'}});
    const info = huleOnePlayer(0);

    assert.equal(info.count, 4);
    assert.deepEqual(data.delta_scores.slice(0, 3), [11800, -5900, -5900]);
    assert.ok(allAmountsIntegral(), JSON.stringify(settlementLedger));
    assert.equal(transferNet(), 0);
    assert.equal(awardTotal(), 0);
    assert.equal(awardTotal(), deltaSum());
    assert.equal(settlementLedger.filter(entry => entry.reason === 'tsumo').length, 2);
});

test('川麻暗杠补摸记录牌谱点差与三笔付款（JS-04）', () => {
    clearProject();
    setConfig(config({chuanma: true}));
    data.begin_tiles[0] = '1111p234p567789s5p';
    randomPaishan();
    data.dora_indicator[0] = data.dora_indicator[1] = tiles('2m');
    dingque('mmmm');
    zimingpai('1p', 'angang');
    mopai();

    const action = data.all_data.cur_actions.find(({name}) => name === 'RecordGangResult');
    assert.ok(action, '暗杠后应有 RecordGangResult');
    assert.deepEqual(action.data.gang_infos.delta_scores, [6000, -2000, -2000, -2000]);
    assert.deepEqual(data.chuanma_gangs.over, [
        {from: 1, to: 0, val: 2000},
        {from: 2, to: 0, val: 2000},
        {from: 3, to: 0, val: 2000},
    ]);

    assert.equal(settlementLedger.filter(entry => entry.reason === 'gang').length, 3);
    assert.ok(allAmountsIntegral());
    assert.equal(transferNet(), 0);
});

test('荒牌罚符逐笔可加总且默认配置为整数（JS-10）', () => {
    reset();
    data.player_tiles[0] = tiles('123456789m123p1s');
    data.player_tiles[1] = tiles('123456789m456p2s');
    data.player_tiles[2] = tiles('123456789m789p3s');
    data.player_tiles[3] = tiles('123456789m147p9s');
    for (let seat = 0; seat < 4; seat++)
        data.paihe[seat] = {liujumanguan: false, tiles: []};
    data.base_info.ju = 0;
    huangpai();

    const action = data.all_data.all_actions.at(-1).at(-1);
    assert.equal(action.name, 'RecordNoTile');
    const deltas = action.data.scores[0].delta_scores;
    assert.deepEqual(deltas, [1000, 1000, 1000, -3000]);
    assert.ok(allAmountsIntegral(), JSON.stringify(settlementLedger));
    assert.equal(transferNet(), 0);
    assert.equal(settlementLedger.filter(entry => entry.reason === 'noten').length, 3);
});
