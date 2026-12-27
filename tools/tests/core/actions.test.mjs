// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import {beforeEach, test} from 'node:test';
import {kaipai, kaipaiLock, setMuyuSeats} from '../../.generated/replay_editor/core/activity_function.js';
import {clearProject, huangpai, hupai, liuju, mingpai, mopai, qiepai, randomPaishan, roundEnd, zimingpai} from '../../.generated/replay_editor/core/core.js';
import * as state from '../../.generated/replay_editor/core/data.js';
import {getLstAction} from '../../.generated/replay_editor/core/exported_utils.js';
import {seedRng} from '../../.generated/replay_editor/core/rng.js';
import {setConfig, setDiscardTiles} from '../../.generated/replay_editor/core/short_function.js';

beforeEach(() => {
    clearProject();
    seedRng(42);
});

function startRound(dealerHand, nextHand = '456789m123p6789s', rules = {}) {
    setConfig({category: 1, meta: {mode_id: 0}, mode: {mode: 1, detail_rule: rules}});
    state.begin_tiles.splice(0, 4, dealerHand, nextHand, '123456789p1234s', '123456789s4567z');
    randomPaishan();
}

function snapshot() {
    return structuredClone({
        hands: state.player_tiles,
        wall: state.paishan,
        rivers: state.paihe,
        melds: state.fulu,
        scores: state.scores,
        round: state.base_info,
        actions: state.all_data.cur_actions,
        discardQueue: state.discard_tiles,
    });
}

test('未持有的指定切牌和预设切牌均拒绝，保留状态与队列', () => {
    startRound('123456789m123p11z');
    setDiscardTiles(['7z', '', '', '']);
    const before = snapshot();
    assert.throws(() => qiepai('7z'), /手牌不存在/);
    assert.throws(() => qiepai(), /手牌不存在/);
    assert.deepEqual(snapshot(), before);
    qiepai('1z');
    assert.equal(getLstAction().name, 'RecordDiscardTile');
    assert.equal(getLstAction().data.tile, '1z');
    assert.equal(state.player_tiles[0].length, 13);
    assert.deepEqual(state.paihe[0].tiles, ['1z']);
});

test('切牌后由下家摸牌，牌山和手牌各变化一张', () => {
    startRound('123456789m123p11z');
    qiepai('1z');
    const [nextTile, ...remaining] = state.paishan;
    const before = state.player_tiles[1].slice();
    mopai();
    const action = getLstAction();
    assert.equal(action.name, 'RecordDealTile');
    assert.equal(action.data.seat, 1);
    assert.equal(action.data.tile, nextTile);
    assert.deepEqual(state.player_tiles[1], [...before, nextTile]);
    assert.deepEqual(state.paishan, remaining);
});

test('碰牌消费两张手牌并记录三张牌来源', () => {
    startRound('123456789m123p11z', '456789m123p67s11z');
    qiepai('1z');
    mingpai(1, '11z');
    const action = getLstAction();
    assert.equal(action.name, 'RecordChiPengGang');
    assert.equal(action.data.type, 1);
    assert.equal(action.data.seat, 1);
    assert.deepEqual(action.data.tiles, ['1z', '1z', '1z']);
    assert.deepEqual(action.data.froms, [1, 1, 0]);
    assert.equal(state.player_tiles[1].length, 11);
    assert.ok(!state.player_tiles[1].includes('1z'));
});

test('暗杠从手牌移除四张，补摸前拒绝切牌，补摸后可以继续', () => {
    startRound('1111z123m456p789s2z');
    zimingpai('1z', 'angang');
    assert.equal(getLstAction().name, 'RecordAnGangAddGang');
    assert.equal(getLstAction().data.type, 3);
    assert.equal(state.player_tiles[0].length, 10);
    const before = snapshot();
    assert.throws(() => qiepai('2z'), /须先补摸/);
    assert.deepEqual(snapshot(), before);
    mopai();
    assert.equal(getLstAction().data.seat, 0);
    assert.equal(state.player_tiles[0].length, 11);
    qiepai('2z');
    assert.equal(state.player_tiles[0].length, 10);
    assert.equal(getLstAction().name, 'RecordDiscardTile');
});

for (const [lastWind, expected] of [['1z', 2], ['2z', null]]) {
    test(`首巡四家同风才成立四风连打，末家切 ${lastWind}`, () => {
        startRound('123456789m123p11z', '456789m123p67s1z2z');
        // 只构造末家首巡切牌前的局面，避免依赖完整牌谱。
        state.paihe[0].tiles.push('1z');
        state.paihe[1].tiles.push('1z');
        state.paihe[2].tiles.push('1z');
        state.player_tiles[3].push(lastWind);
        qiepai(3, lastWind);
        if (expected === null) {
            assert.throws(() => liuju(), /不符合任何途中流局条件/);
            assert.deepEqual(state.all_data.all_actions, []);
            assert.equal(getLstAction().name, 'RecordDiscardTile');
            return;
        }
        const before = state.scores.slice();
        liuju();
        const action = state.all_data.all_actions[0].at(-1);
        assert.equal(action.name, 'RecordLiuJu');
        assert.equal(action.data.type, expected);
        assert.deepEqual(state.scores, before);
        assert.equal(state.base_info.ju, 0);
        assert.equal(state.base_info.ben, 1);
        assert.deepEqual(state.all_data.cur_actions, []);
    });
}

test('庄家和牌后将结算写入已完成小局，下一局沿用各家点数', () => {
    startRound('123456m234p678s22z');
    hupai();
    const win = state.all_data.all_actions[0].at(-1);
    assert.equal(win.name, 'RecordHule');
    assert.equal(win.data.hules[0].seat, 0);
    assert.ok(win.data.delta_scores[0] > 0);
    assert.equal(win.data.delta_scores.reduce((sum, delta) => sum + delta, 0), 0);
    assert.deepEqual(win.data.scores, win.data.old_scores.map((score, seat) => score + win.data.delta_scores[seat]));
    assert.deepEqual(state.all_data.cur_actions, []);
    startRound('123456m234p678s22z');
    assert.equal(getLstAction().name, 'RecordNewRound');
    assert.deepEqual(getLstAction().data.scores, win.data.scores);
    assert.equal(getLstAction().data.ju, 0);
    assert.equal(getLstAction().data.ben, 1);
});

test('吃牌按张记录下家与上家的来源，吃后由鸣牌者切牌', () => {
    startRound('123456789m123p11z', '23456789p123s22z');
    qiepai('1p');
    mingpai(1, '23p');
    const action = getLstAction();
    assert.equal(action.name, 'RecordChiPengGang');
    assert.equal(action.data.type, 0);
    assert.deepEqual(action.data.tiles, ['2p', '3p', '1p']);
    assert.deepEqual(action.data.froms, [1, 1, 0]);
    qiepai('2z');
    assert.equal(getLstAction().data.seat, 1);
    assert.deepEqual(state.paihe[1].tiles, ['2z']);
});

test('明杠使用三张手牌和一张他家切牌，补摸由鸣牌者执行', () => {
    startRound('123456789m123p12z', '456789m123p7s111z');
    qiepai('1z');
    mingpai(1, '111z');
    const action = getLstAction();
    assert.equal(action.data.type, 2);
    assert.deepEqual(action.data.tiles, ['1z', '1z', '1z', '1z']);
    assert.deepEqual(action.data.froms, [1, 1, 1, 0]);
    assert.throws(() => qiepai('7s'), /须先补摸/);
    mopai();
    assert.equal(getLstAction().data.seat, 1);
    assert.equal(state.player_tiles[1].length, 11);
});

test('摸到碰过的第四张牌可以加杠，保留副露来源', () => {
    startRound('123456789m123p12z', '456789m123p67s11z');
    qiepai('1z');
    mingpai(1, '11z');
    qiepai('7s');
    mopai(1, '1z');
    zimingpai('1z', 'jiagang');
    assert.equal(getLstAction().name, 'RecordAnGangAddGang');
    assert.equal(getLstAction().data.type, 2);
    assert.deepEqual(state.fulu[1][0].tile, ['1z', '1z', '1z', '1z']);
    assert.equal(state.fulu[1][0].from, 0);
});

test('三麻拔北进入拔牌副露，补牌仍归拔北者', () => {
    setConfig({category: 1, meta: {mode_id: 0}, mode: {mode: 11, detail_rule: {}}});
    state.begin_tiles.splice(0, 3, '123456789p123s44z', '123456789s123p1z', '1112345678999s');
    randomPaishan();
    assert.equal(state.player_datas.length, 3);
    assert.deepEqual(state.scores.slice(0, 3), [35000, 35000, 35000]);
    zimingpai('4z', 'babei');
    assert.equal(getLstAction().name, 'RecordBaBei');
    assert.equal(getLstAction().data.tile, '4z');
    assert.deepEqual(state.fulu[0][0].tile, ['4z']);
    mopai();
    assert.equal(getLstAction().data.seat, 0);
    assert.equal(state.player_tiles[0].length, 14);
});

test('九种九牌首巡流局提交手牌，庄家和点数保持', () => {
    startRound('1199m19p19s123456z');
    const before = state.scores.slice();
    liuju();
    const action = state.all_data.all_actions[0].at(-1);
    assert.equal(action.name, 'RecordLiuJu');
    assert.equal(action.data.type, 1);
    assert.equal(action.data.seat, 0);
    assert.equal(action.data.tiles.length, 14);
    assert.deepEqual(state.scores, before);
    assert.equal(state.base_info.ben, 1);
});

test('荒牌流局只有庄家听牌时，三家各付一千并连庄', () => {
    startRound('123456789m123p5s1z');
    qiepai('5s');
    for (let seat = 1; seat < 4; seat++) {
        state.player_tiles[seat] = ['1m', '3m', '5m', '7m', '9m', '1p', '4p', '7p', '1s', '4s', '7s', '1z', '2z'];
        state.paihe[seat] = {liujumanguan: false, tiles: ['4s']};
    }
    const before = state.scores.slice();
    huangpai();
    const action = state.all_data.all_actions[0].at(-1);
    assert.equal(action.name, 'RecordNoTile');
    assert.deepEqual(action.data.scores[0].delta_scores, [3000, -1000, -1000, -1000]);
    assert.deepEqual(state.scores, [before[0] + 3000, ...before.slice(1).map(score => score - 1000)]);
    assert.equal(state.base_info.ju, 0);
    assert.equal(state.base_info.ben, 1);
});

test('暗夜开牌与锁定分别收取点数，并记录支付后的供托', () => {
    startRound('123456789m123p11z', undefined, {reveal_discard: true});
    qiepai('1z', 'anpai');
    assert.equal(getLstAction().name, 'RecordRevealTile');
    const before = state.scores.slice();
    kaipaiLock(1);
    const [unveil, lock] = state.all_data.cur_actions.slice(-2);
    assert.equal(unveil.name, 'RecordUnveilTile');
    assert.equal(unveil.data.scores[1], before[1] - 2000);
    assert.equal(lock.name, 'RecordLockTile');
    assert.equal(lock.data.seat, 0);
    assert.equal(lock.data.lock_state, 1);
    assert.deepEqual(lock.data.scores, [before[0] - 4000, before[1] - 2000, ...before.slice(2)]);
    assert.equal(lock.data.liqibang, 7);
});

test('暗夜开牌公开所弃牌，开牌者支付两千', () => {
    startRound('123456789m123p11z', undefined, {reveal_discard: true});
    assert.throws(() => kaipai(1), /前提是有人刚暗牌/);
    qiepai('1z', 'anpai');
    const before = state.scores.slice();
    kaipai(1);
    const lock = getLstAction();
    assert.equal(lock.name, 'RecordLockTile');
    assert.equal(lock.data.tile, '1z');
    assert.equal(lock.data.lock_state, 0);
    assert.deepEqual(state.scores, [before[0], before[1] - 2000, ...before.slice(2)]);
});

test('宣布立直在下家摸牌时扣除供托，动作中记录付款人和新点数', () => {
    startRound('123456m234p33z67s1z');
    const before = state.scores[0];
    qiepai('1z', true);
    assert.equal(state.scores[0], before);
    mopai();
    const draw = getLstAction();
    assert.equal(draw.data.seat, 1);
    assert.equal(draw.data.liqi.seat, 0);
    assert.equal(draw.data.liqi.score, before - 1000);
    assert.equal(draw.data.liqi.liqibang, 1);
    assert.equal(state.liqi_info[0].liqi, 2);
});

test('一炮两响按相对放铳者的座次排序，两笔点数均由放铳者支付', () => {
    startRound('123456789m123p68s');
    state.player_tiles[1] = getWaitingHand('3z');
    state.player_tiles[2] = getWaitingHand('4z');
    qiepai('8s');
    hupai([2, 1]);
    const win = state.all_data.all_actions[0].at(-1);
    assert.equal(win.name, 'RecordHule');
    assert.deepEqual(win.data.hules.map(({seat, point_rong}) => [seat, point_rong]), [[1, 1000], [2, 1000]]);
    assert.deepEqual(win.data.delta_scores, [-2000, 1000, 1000, 0]);
});

test('占星从三张候选牌选择指定索引，保留未选牌', () => {
    startRound('123456789m123p11z', undefined, {zhanxing: true});
    qiepai('1z');
    const first = state.paishan.slice(0, 3);
    mopai([1]);
    const [fill, draw] = state.all_data.cur_actions.slice(-2);
    assert.equal(fill.name, 'RecordFillAwaitingTiles');
    assert.deepEqual(fill.data.awaiting_tiles, first);
    assert.equal(draw.name, 'RecordDealTile');
    assert.equal(draw.data.tile_index, 1);
    assert.equal(draw.data.tile, first[1]);
    assert.deepEqual(state.awaiting_tiles, [first[0], first[2]]);
});

test('四杠由不同家完成时触发途中流局', () => {
    startRound('123456789m123p11z');
    state.dora_cnt.cnt = 5;
    state.fulu[1] = [
        {type: 3, tile: Array(4).fill('3z')}, {type: 3, tile: Array(4).fill('4z')},
    ];
    state.fulu[2] = [
        {type: 3, tile: Array(4).fill('5z')}, {type: 3, tile: Array(4).fill('6z')},
    ];
    liuju();
    assert.equal(state.all_data.all_actions[0].at(-1).data.type, 3);
    assert.equal(state.base_info.ben, 1);
});

test('三家已立直且末家宣言时触发四家立直流局', () => {
    startRound('123456m234p33z67s1z');
    for (const seat of [1, 2, 3])
        state.liqi_info[seat].liqi = 1;
    qiepai('1z', true);
    liuju();
    const action = state.all_data.all_actions[0].at(-1);
    assert.equal(action.data.type, 4);
    assert.equal(action.data.liqi.seat, 0);
    assert.equal(action.data.allplayertiles.length, 4);
});

for (const [rules, middle, end, markWinner] of [
    [{xuezhandaodi: true}, 'RecordHuleXueZhanMid', 'RecordHuleXueZhanEnd', true],
    [{_xueliu: true}, 'RecordHuleXueLiuMid', 'RecordHuleXueLiuEnd', false],
]) {
    test(`${middle}提交中途点差并继续摸牌，${end}才结束小局`, () => {
        startRound('123456789m123p68s', undefined, rules);
        state.dora_indicator[0] = ['4z'];
        state.dora_indicator[1] = ['4z'];
        state.player_tiles[1] = getWaitingHand('3z');
        qiepai('8s');
        const before = state.scores.slice();
        hupai(1);
        assert.equal(getLstAction().name, middle);
        assert.deepEqual(getLstAction().data.delta_scores, [-1000, 1000, 0, 0]);
        assert.deepEqual(state.scores, [before[0] - 1000, before[1] + 1000, ...before.slice(2)]);
        assert.equal(state.huled[1], markWinner);
        assert.equal(state.all_data.all_actions.length, 0);

        const seat = markWinner ? 2 : 1;
        state.player_tiles[seat] = getWaitingHand('3z');
        mopai();
        assert.equal(getLstAction().data.seat, seat);
        qiepai();
        state.player_tiles[3] = getWaitingHand('4z');
        mopai(3, '8s');
        hupai(3, true);
        assert.equal(state.all_data.all_actions[0].at(-1).name, end);
        assert.equal(state.all_data.cur_actions.length, 0);
    });
}

function getWaitingHand(pair) {
    return ['1p', '2p', '3p', '4m', '5m', '6m', '1s', '2s', '3s', '6s', '7s', pair, pair];
}

test('魂之一击先给立直者连续摸牌，次数耗尽后过载并转下家', () => {
    startRound('123456m234p33z67s1z', undefined, {hunzhiyiji_mode: true});
    qiepai('1z', true);
    assert.equal(getLstAction().data.hun_zhi_yi_ji_info.continue_deal_count, 6);
    for (let remaining = 5; remaining >= 0; remaining--) {
        mopai();
        const draw = getLstAction();
        assert.equal(draw.data.seat, 0);
        assert.equal(draw.data.hun_zhi_yi_ji_info.continue_deal_count, remaining);
        assert.equal(draw.data.hun_zhi_yi_ji_info.overload, false);
        qiepai();
    }
    mopai();
    assert.equal(getLstAction().data.seat, 1);
    assert.equal(getLstAction().data.hun_zhi_yi_ji_info.overload, true);
});

test('龙之目玉按预设座次生成，只有持有者切牌减少计数', () => {
    setMuyuSeats('10');
    startRound('123456789m123p11z', undefined, {muyu_mode: true});
    const first = getLstAction().data.muyu;
    assert.equal(first.seat, 1);
    assert.equal(first.count, 5);
    qiepai('1z');
    assert.equal(getLstAction().data.muyu.count, 5);
    mopai();
    qiepai();
    assert.equal(getLstAction().data.muyu.seat, 1);
    assert.equal(getLstAction().data.muyu.count, 4);
});

test('无人开暗牌时正常推进到下家，并记录锁定状态', () => {
    startRound('123456789m123p11z', undefined, {reveal_discard: true});
    qiepai('1z', 'anpai_ignore_1000');
    const before = state.scores.slice();
    mopai();
    const [lock, draw] = state.all_data.cur_actions.slice(-2);
    assert.equal(lock.name, 'RecordLockTile');
    assert.equal(lock.data.lock_state, 2);
    assert.deepEqual(state.scores, before);
    assert.equal(draw.data.seat, 1);
});

test('三家和了规则将途中流局记为类型五', () => {
    startRound('123456789m123p11z', undefined, {have_sanjiahele: true});
    qiepai('1z');
    liuju(5);
    const action = state.all_data.all_actions[0].at(-1);
    assert.equal(action.name, 'RecordLiuJu');
    assert.equal(action.data.type, 5);
    assert.equal(action.data.seat, 0);
    assert.equal(action.data.allplayertiles.length, 4);
});

test('自动鸣牌优先明杠并以实际持牌确定下家', () => {
    startRound('123456789m123p12z', '456789m123p7s111z');
    qiepai('1z');
    mingpai();
    const action = getLstAction();
    assert.equal(action.data.type, 2);
    assert.equal(action.data.seat, 1);
    assert.equal(state.player_tiles[1].length, 10);
});

test('自动鸣牌无碰杠时寻找下家的吃牌组合', () => {
    startRound('123456789m123p11z', '23456789p123s22z');
    qiepai('1p');
    mingpai();
    assert.equal(getLstAction().data.type, 0);
    assert.deepEqual(getLstAction().data.tiles, ['2p', '3p', '1p']);
});

test('自动自家鸣牌从四张相同牌构成暗杠，缺少第四张时拒绝', () => {
    startRound('1111z123m456p789s2z');
    zimingpai();
    assert.equal(getLstAction().data.type, 3);
    assert.deepEqual(state.fulu[0][0].tile, Array(4).fill('1z'));
    mopai();
    assert.throws(() => zimingpai(), /无法 zimingpai/);
});

test('川麻暗杠在补摸时结算，三家各付两千', () => {
    startRound('1111p234p567789s5p', '456789m123p6789s', {chuanma: true});
    zimingpai('1p', 'angang');
    assert.equal(state.chuanma_gangs.not_over.length, 3);
    const before = state.scores.slice();
    mopai();
    const action = state.all_data.cur_actions.find(({name}) => name === 'RecordGangResult');
    assert.deepEqual(action.data.gang_infos.delta_scores, [6000, -2000, -2000, -2000]);
    assert.deepEqual(state.scores, before.map((point, seat) => point + (seat === 0 ? 6000 : -2000)));
    assert.deepEqual(state.chuanma_gangs.not_over, []);
});

test('川麻明杠在局末结算时只由供牌方支付两千', () => {
    startRound('123456789m123p12z', '456789m123p7s111z', {chuanma: true});
    // 川麻牌种无字牌，用完整的筒子杠替换手牌快照。
    state.player_tiles[0] = ['1p'];
    state.player_tiles[1] = ['1p', '1p', '1p', '7s'];
    qiepai('1p');
    mingpai(1, '111p');
    const before = state.scores.slice();
    roundEnd();
    const action = state.all_data.all_actions[0].at(-1);
    assert.equal(action.name, 'RecordGangResultEnd');
    assert.deepEqual(action.data.gang_infos.delta_scores, [-2000, 2000, 0, 0]);
    assert.deepEqual(state.scores, [before[0] - 2000, before[1] + 2000, ...before.slice(2)]);
});

test('国标错和陪打记录赔付并保留小局供其他座位继续', t => {
    t.mock.method(console, 'log', () => {});
    startRound('123456789m123p68s', undefined, {_guobiao: true, _cuohupeida: true});
    state.player_tiles[1] = ['1m', '3m', '5m', '7m', '9m', '1p', '4p', '7p', '1s', '4s', '7s', '1z', '2z'];
    qiepai('8s');
    hupai(1);
    const action = getLstAction();
    assert.equal(action.name, 'RecordCuohu');
    assert.equal(action.data.cuohu_info.seat, 1);
    assert.equal(action.data.cuohu_info.zimo, false);
    assert.deepEqual(action.data.cuohu_info.scores, state.scores);
    assert.equal(state.cuohu[1], true);
    assert.deepEqual(state.all_data.all_actions, []);
    mopai();
    assert.equal(getLstAction().data.seat, 1);
});

test('通过切牌形成舍张振听，自动荣和跳过该座位', () => {
    startRound('123456789m123p68s');
    state.player_tiles[1] = [...getWaitingHand('3z'), '8s'];
    qiepai(1, '8s');
    assert.equal(state.zhenting.shezhang[1], true);
    qiepai(0, '8s');
    assert.throws(() => hupai(), /无人能正常和牌/);
    assert.equal(state.all_data.all_actions.length, 0);
});

test('占星牌山剩余三张及以下拒绝明杠、暗杠和加杠', () => {
    startRound('123456789m123p12z', '456789m123p7s111z', {zhanxing: true});
    qiepai('1z');
    // 占星候选池会使实际剩余张数不等于 paishan.length - 14；直接检查核心按 getLeftTileCnt 判定。
    const zhanxingState = state;
    const originalLeft = zhanxingState.paishan.length;
    zhanxingState.paishan.splice(0, Math.max(0, originalLeft - 14 - 2));
    assert.throws(() => mingpai(1, '111z'), /牌山剩余三张及以下不能开杠/);
});

test('占星剩余三张以上时仍允许明杠', () => {
    startRound('123456789m123p12z', '456789m123p7s111z', {zhanxing: true});
    qiepai('1z');
    state.paishan.splice(0, Math.max(0, state.paishan.length - 14 - 4));
    assert.doesNotThrow(() => mingpai(1, '111z'));
});
