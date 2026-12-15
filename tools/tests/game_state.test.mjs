// SPDX-License-Identifier: MIT
// 阶段二兼容层测试：GameState 视图、整份牌谱/小局重置边界，以及 setConfig 的引用隔离。
// 只使用合成内存状态，不读写真实牌谱；需要先构建 tools/.generated（npm test 会执行）。
import test from 'node:test';
import assert from 'node:assert/strict';

import {clearProject} from '../.generated/replay_editor/core/core.js';
import {initializeReplayState, resetRoundState} from '../.generated/replay_editor/core/state.js';
import {advanceRoundNumber} from '../.generated/replay_editor/core/round.js';
import {setConfig} from '../.generated/replay_editor/core/short_function.js';
import * as data from '../.generated/replay_editor/core/data.js';

const config = (detailRule = {}) => ({
    category: 1,
    meta: {mode_id: 0},
    mode: {mode: 1, detail_rule: detailRule},
});

test('gameState 与模块导出别名指向同一批对象', () => {
    assert.equal(data.gameState.player_tiles, data.player_tiles);
    assert.equal(data.gameState.all_data, data.all_data);
    assert.equal(data.gameState.config, data.config);
    assert.equal(data.gameState.paishan, data.paishan);
    assert.equal(data.gameState.base_info, data.base_info);
    assert.equal(data.gameState.fulu, data.fulu);
});

test('clearProject 在保持数组引用的情况下清空牌谱级状态', () => {
    clearProject();
    data.all_data.all_actions.push([{name: 'RecordTest', data: {}}]);
    data.all_data.cur_actions.push({name: 'RecordTest', data: {}});
    data.all_data.xun.push([[1]]);
    const actionsRef = data.all_data.all_actions;
    const curRef = data.all_data.cur_actions;
    const xunRef = data.all_data.xun;

    clearProject();

    assert.equal(data.all_data.all_actions, actionsRef);
    assert.equal(data.all_data.cur_actions, curRef);
    assert.equal(data.all_data.xun, xunRef);
    assert.equal(data.all_data.all_actions.length, 0);
    assert.equal(data.all_data.cur_actions.length, 0);
    assert.equal(data.all_data.xun.length, 0);
    assert.equal(data.all_data.config, data.config);
    assert.equal(data.all_data.player_datas, data.player_datas);
});

test('clearProject 恢复到默认配置和四人初始资料', () => {
    clearProject();
    setConfig(config({chuanma: true}));
    data.player_tiles[0].push('1m');

    clearProject();

    assert.equal(data.config.category, 1);
    assert.equal(data.config.mode.mode, 1);
    assert.deepEqual(data.config.mode.detail_rule, {});
    assert.equal(data.player_datas.length, 4);
    assert.equal(data.player_datas[0].avatar_id, 400101);
    assert.equal(data.config.mode.detail_rule.chuanma, undefined);
});

test('setConfig 复制 meta 和 mode，不保留调用者引用', () => {
    clearProject();
    const input = config({chuanma: true});
    input.meta.mode_id = 7;
    setConfig(input);

    input.category = 99;
    input.meta.mode_id = 42;
    input.mode.detail_rule.chuanma = false;

    assert.equal(data.config.category, 1);
    assert.equal(data.config.meta.mode_id, 7);
    assert.equal(data.config.mode.detail_rule.chuanma, true);
    assert.equal(data.all_data.config, data.config);
});

test('resetRoundState 清空单局状态并保留配置', () => {
    clearProject();
    setConfig(config());
    data.base_info.player_cnt = 4;
    data.fulu[0].push({type: 1, tile: ['1m', '1m', '1m']});
    data.huled[0] = true;
    data.delta_scores[0] = 123;
    data.paihe[0].liujumanguan = false;
    data.dora_cnt.cnt = 5;
    data.hules_history.push({seat: 0});

    resetRoundState();

    assert.equal(data.fulu[0].length, 0);
    assert.equal(data.huled[0], false);
    assert.equal(data.delta_scores[0], 0);
    assert.equal(data.paihe[0].liujumanguan, true);
    assert.equal(data.dora_cnt.cnt, 1);
    assert.equal(data.hules_history.length, 0);
    assert.equal(data.config.mode.mode, 1);
});

test('initializeReplayState 按模式确定玩家数和初始点数', () => {
    clearProject();
    setConfig(config());
    initializeReplayState();
    assert.equal(data.base_info.player_cnt, 4);
    assert.equal(data.scores.length, 4);
    assert.equal(data.scores[0], 25000);

    clearProject();
    setConfig({category: 1, meta: {mode_id: 0}, mode: {mode: 11, detail_rule: {}}});
    initializeReplayState();
    assert.equal(data.base_info.player_cnt, 3);
    assert.equal(data.scores.length, 3);
    assert.equal(data.scores[0], 35000);
});

test('advanceRoundNumber 推进局数并回绕场次', () => {
    clearProject();
    setConfig(config());
    initializeReplayState();
    data.base_info.ju = data.base_info.player_cnt;
    data.base_info.chang = 0;
    advanceRoundNumber();
    assert.equal(data.base_info.ju, 0);
    assert.equal(data.base_info.chang, 1);
});
