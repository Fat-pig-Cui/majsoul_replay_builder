// SPDX-License-Identifier: MIT
// 合成边界回归：牌山人数、舍张振听与立直振听的状态转移。
import test from 'node:test';
import assert from 'node:assert/strict';
import {clearProject, gameBegin} from '../../.generated/replay_editor/core/core.js';
import * as state from '../../.generated/replay_editor/core/data.js';
import {separate} from '../../.generated/replay_editor/core/exported_utils.js';
import {prejudgeZhenting, judgeShezhangzt, updateZhenting} from '../../.generated/replay_editor/core/utils.js';
import {setConfig} from '../../.generated/replay_editor/core/short_function.js';
import {resetRoundState} from '../../.generated/replay_editor/core/state.js';

function reset(detailRule = {}, mode = 1) {
    clearProject();
    setConfig({category: 1, meta: {mode_id: 0}, mode: {mode, detail_rule: detailRule}});
    gameBegin();
    resetRoundState();
}

test('三麻牌张预算固定为 108 张并移除二万牌种', () => {
    reset({}, 11);
    assert.equal(state.base_info.player_cnt, 3);
    assert.equal(Object.values(state.base_info.all_tile_nums).reduce((sum, count) => sum + count, 0), 108);
    assert.equal(state.base_info.all_tile_nums['1m'], 4);
    assert.equal(state.base_info.all_tile_nums['2m'], 0);
});

test('舍张振听、同巡振听和立直振听分别更新最终状态', () => {
    reset();
    state.player_tiles[1] = separate('123m456p789s11z55z');
    state.paihe[1].tiles = ['5z'];
    judgeShezhangzt(1);
    assert.equal(state.zhenting.shezhang[1], true);
    assert.equal(state.zhenting.result[1], true);

    reset();
    state.player_tiles[1] = separate('123m456p789s11z55z');
    state.liqi_info[1].liqi = 1;
    prejudgeZhenting(0, '5z');
    assert.equal(state.zhenting.liqi[0][1], true);
    state.zhenting.liqi[1][1] = true;
    updateZhenting();
    assert.equal(state.zhenting.result[1], true);
});
