// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {calcFan, calcFanChuanma, calcFanGuobiao} from '../../.generated/replay_editor/core/calc_fan.js';
import {clearProject, gameBegin} from '../../.generated/replay_editor/core/core.js';
import * as state from '../../.generated/replay_editor/core/data.js';
import {separate} from '../../.generated/replay_editor/core/exported_utils.js';
import {huleOnePlayer, huleOnePlayerChuanma, huleOnePlayerGuobiao} from '../../.generated/replay_editor/core/hule_one_player.js';
import {setConfig} from '../../.generated/replay_editor/core/short_function.js';
import {resetRoundState} from '../../.generated/replay_editor/core/state.js';
import {calcSudian, calcSudianChuanma, updateShoumoqie} from '../../.generated/replay_editor/core/utils.js';

function scoresAt({rules = {}, mode = 1, hand, seat = 1, winningTile, selfDraw = false}) {
    clearProject();
    setConfig({category: 1, meta: {mode_id: 0}, mode: {mode, detail_rule: rules}});
    gameBegin();
    resetRoundState();
    state.player_tiles[seat] = separate(hand);
    state.paishan.splice(0, 0, ...separate('123456789m123456789p12s'));
    for (const info of state.liqi_info)
        info.yifa = 0;
    state.dora_indicator[0] = ['4z'];
    state.dora_indicator[1] = ['4z'];
    state.all_data.cur_actions.push({
        name: selfDraw ? 'RecordDealTile' : 'RecordDiscardTile',
        data: {seat: selfDraw ? seat : 0, tile: winningTile ?? state.player_tiles[seat].at(-1)},
    });
}

const fans = points => Object.fromEntries(points.fans.filter(({val}) => val !== 0).map(({id, val}) => [id, val]));

for (const [selfDraw, expectedFan, fu] of [[false, {14: 1}, 30], [true, {1: 1, 14: 1}, 20]]) {
    test(`平和${selfDraw ? '自摸' : '荣和'}的役和符分开计算`, () => {
        scoresAt({hand: '123456m234p33z678s', selfDraw});
        const points = calcFan(1, selfDraw, 0);
        assert.deepEqual(fans(points), expectedFan);
        assert.equal(points.fu, fu);
    });
}

test('七对子配立直为三番二十五符，普通宝牌依指示牌另计', () => {
    scoresAt({hand: '1122m4466p7788s33z'});
    state.liqi_info[1].liqi = 1;
    state.dora_indicator[0] = ['3p'];
    const points = calcFan(1, false, 0);
    assert.deepEqual(fans(points), {2: 1, 25: 2, 31: 2});
    assert.equal(points.fu, 25);
});

test('普通一番三十符子家荣和由放铳者单独付一千点', () => {
    scoresAt({hand: '123456m234p33z67s', winningTile: '8s'});
    const win = huleOnePlayer(1);
    assert.equal(win.point_rong, 1000);
    assert.equal(win.fu, 30);
    assert.deepEqual(state.delta_scores, [-1000, 1000, 0, 0]);
});

test('二番二十符子家自摸从庄家收七百并从两家各收四百', () => {
    scoresAt({hand: '123456m234p33z678s', selfDraw: true});
    const win = huleOnePlayer(1);
    assert.equal(win.point_sum, 1500);
    assert.equal(win.point_zimo_qin, 700);
    assert.equal(win.point_zimo_xian, 400);
    assert.deepEqual(state.delta_scores, [-700, 1500, -400, -400]);
});

test('四麻子家自摸大三元时责任者承担整笔役满点数', () => {
    scoresAt({hand: '789p44s', selfDraw: true});
    state.fulu[1] = [
        {type: 1, tile: ['5z', '5z', '5z'], from: 0},
        {type: 1, tile: ['6z', '6z', '6z'], from: 3},
        {type: 1, tile: ['7z', '7z', '7z'], from: 2},
    ];
    const win = huleOnePlayer(1);
    assert.deepEqual(fans(win), {37: 1});
    assert.deepEqual(win.baopai_seats, [2]);
    assert.deepEqual(state.delta_scores, [0, 32000, -32000, 0]);
});

const guobiaoHands = [
    {name: '大四喜排除三风刻和碰碰和', hand: '111222333444z55m', id: 8000, value: 88, excluded: [8037, 8047]},
    {name: '大三元排除双箭刻', hand: '555666777z123m44p', id: 8001, value: 88, excluded: [8053]},
    {name: '绿一色', hand: '222333444666s66z', id: 8002, value: 88},
    {name: '九莲宝灯排除清一色', hand: '11123456789995p', id: 8003, value: 88, excluded: [8021]},
    {name: '连七对排除七对和清一色', hand: '11223344556677m', id: 8005, value: 88, excluded: [8018, 8021]},
    {name: '清幺九', hand: '111999m111999p11s', id: 8007, value: 64},
    {name: '小四喜', hand: '11122233344z567p', id: 8008, value: 64},
    {name: '小三元', hand: '55566677z123456m', id: 8009, value: 64},
    {name: '字一色', hand: '111222333555z66z', id: 8010, value: 64},
    {name: '一色双龙会', hand: '11223355778899s', id: 8012, value: 64},
    {name: '一色四同顺', hand: '111122223333m55p', id: 8013, value: 48},
    {name: '一色四节高', hand: '222333444555m66p', id: 8014, value: 48},
    {name: '一色四步高', hand: '122333444556m77p', id: 8015, value: 32},
    {name: '混幺九', hand: '111999m111p222z33z', id: 8017, value: 32},
    {name: '七对排除单钓将', hand: '1122m4466p7788s33z', id: 8018, value: 24, excluded: [8080]},
    {name: '全双刻', hand: '222444m666p888s22s', id: 8020, value: 24},
    {name: '各组均带幺九', hand: '123789m111p222z99s', id: 8054, value: 4},
    {name: '全大', hand: '777m789p777999s88p', id: 8024, value: 24},
    {name: '全中排除断幺', hand: '456m444555p456s66s', id: 8025, value: 24, excluded: [8069]},
    {name: '全小', hand: '111m123p111222s33p', id: 8026, value: 24},
    {name: '清龙排除连六与老少副', hand: '123456789m234s11z', id: 8027, value: 16, excluded: [8072, 8073]},
    {name: '三色双龙会', hand: '123789m123789p55s', id: 8028, value: 16},
    {name: '三同刻', hand: '666m666p666s123m44z', id: 8031, value: 16},
    {name: '三风刻', hand: '111222333z123p55s', id: 8037, value: 12},
    {name: '花龙', hand: '123m456p789s123s11z', id: 8038, value: 8},
    {name: '三色三同顺', hand: '345m345p345s789m11z', id: 8040, value: 8},
    {name: '三色三节高', hand: '222m333p444s123m55z', id: 8041, value: 8},
    {name: '三色三步高', hand: '234m345p456s789m11z', id: 8049, value: 6},
    {name: '五门齐', hand: '123m456p789s111z55z', id: 8050, value: 6},
];

for (const {name, hand, id, value, excluded = []} of guobiaoHands) {
    test(`国标 ${name}`, () => {
        scoresAt({rules: {_guobiao: true}, hand});
        const result = fans(calcFanGuobiao(1, false));
        assert.equal(result[id], value, JSON.stringify(result));
        for (const excludedId of excluded)
            assert.equal(result[excludedId], undefined);
    });
}

test('国标非庄家荣和十三幺，放铳者付番数加底分，另两家各付底分', () => {
    scoresAt({rules: {_guobiao: true}, hand: '19m19p19s1234567z', winningTile: '1z'});
    const win = huleOnePlayerGuobiao(1);
    assert.equal(win.count, 88);
    assert.deepEqual(state.delta_scores, [-9600, 11200, -800, -800]);
});

const riichiHands = [
    {name: '断幺', hand: '234m456p234678s55p', id: 12, val: 1},
    {name: '一杯口', hand: '112233m678p222s55z', id: 13, val: 1},
    {name: '混全带幺九', hand: '123789m111p222z99s', id: 15, val: 2},
    {name: '一气通贯', hand: '123456789m678p44s', id: 16, val: 2},
    {name: '三色同顺', hand: '456m456p456s789m66p', id: 17, val: 2},
    {name: '三色同刻', hand: '444m444p444s123m11z', id: 19, val: 2},
    {name: '小三元', hand: '55566677z123456m', id: 23, val: 2},
    {name: '混老头', hand: '11999m111p222333z1m', id: 24, val: 2},
    {name: '纯全带幺九', hand: '123789m111p789s11s', id: 26, val: 3},
    {name: '混一色', hand: '123456789m555z11z', id: 27, val: 3},
    {name: '二杯口', hand: '112233m778899p55z', id: 28, val: 3},
    {name: '清一色', hand: '12334556778999s', id: 29, val: 6},
    {name: '大三元', hand: '555666777z123m44p', id: 37, yakuman: true},
    {name: '字一色', hand: '111222333555z66z', id: 39, yakuman: true},
    {name: '绿一色', hand: '222333444666s66z', id: 40, yakuman: true},
    {name: '清老头', hand: '111999m111999p11s', id: 41, yakuman: true},
    {name: '小四喜', hand: '11122233344z567p', id: 43, yakuman: true},
    {name: '九莲宝灯', hand: '11123456789995p', id: 47, yakuman: true, val: 2},
];

for (const {name, hand, id, val = 1, yakuman = false} of riichiHands) {
    test(`立直麻将 ${name}计入正确役种和番值`, () => {
        scoresAt({hand});
        const result = calcFan(1, false, 0);
        assert.equal(fans(result)[id], val, JSON.stringify(result.fans));
        assert.equal(Boolean(result.yiman), yakuman);
    });
}

for (const [switches, expected] of [[{}, 2], [{disable_double_yakuman: true}, 1]]) {
    test(`国士十三面按双倍役满开关计为 ${expected} 倍役满`, () => {
        scoresAt({rules: switches, hand: '19m19p19s1234567z1z'});
        const result = calcFan(1, false, 0);
        assert.equal(result.yiman, true);
        assert.equal(fans(result)[49], expected);
    });
}

test('万象修罗百搭可作缺失的箭牌，计入役牌与宝牌并恢复原手牌', () => {
    scoresAt({rules: {wanxiangxiuluo_mode: true}, hand: '123m456p789s55z11z'});
    state.player_tiles[1].unshift('bd');
    const before = state.player_tiles[1].slice();
    state.dora_indicator[0] = ['7z'];
    const result = calcFan(1, false, 0);
    assert.equal(fans(result)[7], 1, JSON.stringify(result));
    assert.equal(fans(result)[31], 3);
    assert.deepEqual(state.player_tiles[1], before);
});

test('宝牌双刃将表宝牌和影牌分列，影牌从合计番数扣除', () => {
    scoresAt({rules: {baopaishuangren_mode: true}, hand: '123456m234p33z67s', winningTile: '8s'});
    state.dora_indicator[0] = ['1m', '3m', '4p'];
    state.dora_indicator[1] = ['4z', '4z', '4z'];
    const win = huleOnePlayer(1);
    assert.equal(fans(win)[14], 1);
    assert.equal(fans(win)[31], 4);
    assert.equal(fans(win)[810], 3);
    assert.equal(win.count, 2);
    assert.equal(win.point_rong, 2000);
});

for (const [isDraw, expectedVa, fanId] of [[true, 8, 8043], [false, 8, 8044]]) {
    test(`国标最后一张牌${isDraw ? '自摸计妙手回春' : '荣和计海底捞月'}`, () => {
        scoresAt({rules: {_guobiao: true}, hand: '345m345p345s789m11z', selfDraw: isDraw});
        state.paishan.length = 0;
        const result = fans(calcFanGuobiao(1, isDraw));
        assert.equal(result[fanId], expectedVa);
        assert.equal(result[8040], 8);
    });
}

test('国标两明杠按双明杠计番，排除单明杠', () => {
    scoresAt({rules: {_guobiao: true}, hand: '123m789s44z'});
    state.fulu[1] = [
        {type: 2, tile: ['3p', '3p', '3p', '3p'], from: 0},
        {type: 2, tile: ['6p', '6p', '6p', '6p'], from: 2},
    ];
    const result = fans(calcFanGuobiao(1, false));
    assert.equal(result[8056], 4);
    assert.equal(result[8075], undefined);
});

test('国标四杠排除三杠，副露空缺只剩一对将牌', () => {
    scoresAt({rules: {_guobiao: true}, hand: '44z'});
    state.fulu[1] = ['1m', '9m', '1p', '9s'].map((tile, index) => ({
        type: index < 2 ? 2 : 3, tile: Array(4).fill(tile),
    }));
    const result = fans(calcFanGuobiao(1, false));
    assert.equal(result[8004], 88);
    assert.equal(result[8016], undefined);
});

test('国标不足八番的普通荣和按错和赔付', t => {
    t.mock.method(console, 'log', () => {});
    scoresAt({rules: {_guobiao: true}, hand: '123456m234p33z67s', winningTile: '8s'});
    const win = huleOnePlayerGuobiao(1);
    assert.equal(win.cuohu, true);
    assert.equal(win.count, 0);
    assert.deepEqual(state.delta_scores, [1000, -3000, 1000, 1000]);
});

test('川麻非末家自摸时，已和牌者免付，其余对手付和牌分及自摸加分', () => {
    scoresAt({rules: {chuanma: true}, hand: '11123445678999p', selfDraw: true});
    state.gaps[1] = 1;
    state.huled[3] = true;
    const win = huleOnePlayerChuanma(1);
    assert.equal(win.count, 3);
    assert.deepEqual(state.delta_scores, [-5000, 10000, -5000, 0]);
    assert.equal(win.dadian, 10000);
});

test('非庄家自摸收取本场与供托，供托只由牌桌支付', () => {
    scoresAt({hand: '123456m234p33z678s', selfDraw: true});
    state.base_info.benchangbang = 2;
    state.base_info.liqibang = 1;
    const win = huleOnePlayer(1);
    assert.equal(win.point_sum, 1500);
    assert.deepEqual(state.delta_scores, [-900, 3100, -600, -600]);
    assert.equal(state.base_info.liqibang, 0);
});

test('晴天井按番指数计分，超过满贯点数继续增长', () => {
    scoresAt({rules: {_qingtianjing: true}, hand: '123456789m555z11z'});
    state.dora_indicator[0] = ['1p'];
    const result = calcFan(1, false, 0);
    assert.deepEqual(fans(result), {7: 1, 16: 2, 27: 3});
    assert.equal(calcSudian(result), result.fu * 256);
});

for (const [name, rules, declaration, expected] of [
    ['开立直', {}, {liqi: 1, kai: true}, {9005: 2}],
    ['开两立直', {}, {liqi: 2, kai: true}, {9006: 3}],
    ['真立直', {beishuizhizhan_mode: true}, {liqi: 1, beishui_type: 1}, {806: 3}],
    ['真两立直', {beishuizhizhan_mode: true}, {liqi: 2, beishui_type: 1}, {807: 4}],
    ['极立直', {beishuizhizhan_mode: true}, {liqi: 1, beishui_type: 2}, {808: 5}],
    ['极两立直', {beishuizhizhan_mode: true}, {liqi: 2, beishui_type: 2}, {809: 6}],
    ['机会卡五两立直和一发', {field_spell_mode: 500}, {liqi: 2, yifa: 1}, {18: 4, 30: 2}],
]) {
    for (const specialHand of [false, true]) {
        test(`${specialHand ? '晴天井国士' : '普通平和'}按${name}计入宣言役`, () => {
            scoresAt({
                rules: {...rules, _qingtianjing: specialHand},
                hand: specialHand ? '119m19p19s123456z7z' : '123456m234p33z678s',
            });
            state.liqi_info[1] = {yifa: 0, kai: false, ...declaration};
            if (specialHand) {
                state.dora_indicator[0] = ['2m'];
                state.dora_indicator[1] = ['2m'];
            } else if (declaration.kai) {
                state.liqi_info[0].liqi = 1;
            }
            const result = fans(calcFan(1, false, 0));
            assert.deepEqual(result, specialHand ? {42: 13, ...expected} : {14: 1, ...expected});
        });
    }
}

for (const [description, hand, selfDraw, expectedId] of [
    ['一筒摸月', '123m456p789s11z1p1p', true, 57],
    ['九筒捞鱼', '123m456s789s11z9p9p', false, 58],
]) {
    test(`古役${description}替换普通海底役`, () => {
        scoresAt({rules: {guyi_mode: true}, hand, selfDraw});
        state.paishan.length = 14;
        const result = fans(calcFan(1, selfDraw, 0));
        assert.equal(result[expectedId], 5);
        assert.equal(result[selfDraw ? 5 : 6], undefined);
    });
}

test('古役国士双立直在河底另计石上三年', () => {
    scoresAt({rules: {guyi_mode: true}, hand: '119m19p19s123456z7z'});
    state.liqi_info[1].liqi = 2;
    state.paishan.length = 14;
    assert.deepEqual(fans(calcFan(1, false, 0)), {42: 1, 63: 1});
});

test('古役五门齐要求万筒索、风牌和三元牌俱全', () => {
    scoresAt({rules: {guyi_mode: true}, hand: '123m456p789s555z11z'});
    assert.equal(fans(calcFan(1, false, 0))[54], 2);
    state.player_tiles[1] = separate('123m456p789s555z11m');
    assert.equal(fans(calcFan(1, false, 0))[54], undefined);
});

test('咏唱按两类最长连续切牌分别奖励，和牌时计入绯与苍', () => {
    scoresAt({rules: {yongchang_mode: true}, hand: '123456m234p33z678s'});
    state.shoumoqie[1] = [
        ...Array(7).fill(false), ...Array(9).fill(true), ...Array(2).fill(false),
    ];
    updateShoumoqie(1);
    assert.equal(state.yongchang_data[1].moqie_count, 7);
    assert.equal(state.yongchang_data[1].shouqie_count, 9);
    assert.deepEqual(fans(calcFan(1, false, 0)), {14: 1, 801: 3, 802: 3});
});

test('魂之一击过载荣和计过载役，和牌者仍可计自身立直与一发', () => {
    scoresAt({rules: {hunzhiyiji_mode: true}, hand: '123456m234p33z678s'});
    state.hunzhiyiji_info[1].liqi = 1;
    state.hunzhiyiji_info[0].liqi = 1;
    assert.deepEqual(fans(calcFan(1, false, 0)), {14: 1, 30: 1, 803: 2, 804: 2});
    state.hunzhiyiji_info[1].overload = true;
    assert.deepEqual(fans(calcFan(1, false, 0)), {14: 1, 803: 2, 804: 2});
});

test('大三元荣和由放铳者和责任者各付一半役满点数', () => {
    scoresAt({hand: '789p4s', winningTile: '4s'});
    state.fulu[1] = [
        {type: 1, tile: Array(3).fill('5z'), from: 0},
        {type: 1, tile: Array(3).fill('6z'), from: 3},
        {type: 1, tile: Array(3).fill('7z'), from: 2},
    ];
    const win = huleOnePlayer(1);
    assert.equal(win.point_rong, 32000);
    assert.deepEqual(win.baopai_seats, [2]);
    assert.deepEqual(state.delta_scores, [-16000, 32000, -16000, 0]);
});

test('川麻非和牌形自摸赔六番并附加自摸点数', t => {
    t.mock.method(console, 'log', () => {});
    scoresAt({rules: {chuanma: true}, hand: '13579m13579p1357s', selfDraw: true});
    const win = huleOnePlayerChuanma(1);
    assert.deepEqual(win.fans, [{id: 9000, val: 0}]);
    assert.deepEqual(state.delta_scores, [33000, -99000, 33000, 33000]);
});

test('立直麻将无役荣和按诈和赔满贯', t => {
    t.mock.method(console, 'log', () => {});
    scoresAt({hand: '123m456p789s111s3z', winningTile: '3z'});
    const win = huleOnePlayer(1);
    assert.deepEqual(win.fans, [{id: 9000, val: 0}]);
    assert.deepEqual(state.delta_scores, [4000, -8000, 2000, 2000]);
});

for (const [name, hand, meld, id, closedFan, openFan] of [
    ['一气通贯', '456789m678p44s', ['1m', '2m', '3m'], 16, 2, 1],
    ['三色同顺', '456p456s789m66p', ['4m', '5m', '6m'], 17, 2, 1],
    ['混一色', '456789m555z11z', ['1m', '2m', '3m'], 27, 3, 2],
    ['清一色', '34556778999s', ['1s', '2s', '3s'], 29, 6, 5],
    ['纯全带幺九', '789m111p789s11s', ['1m', '2m', '3m'], 26, 3, 2],
    ['混全带幺九', '789m111p222z99s', ['1m', '2m', '3m'], 15, 2, 1],
]) {
    test(`${name}的开放副露减一番`, () => {
        scoresAt({hand});
        state.fulu[1] = [{type: 0, tile: meld, from: 0}];
        assert.equal(fans(calcFan(1, false, 0))[id], openFan);
        state.fulu[1] = [];
        state.player_tiles[1].unshift(...meld);
        assert.equal(fans(calcFan(1, false, 0))[id], closedFan);
    });
}

test('禁食断只影响开放断幺，门清仍成立', () => {
    scoresAt({hand: '456p234678s55p'});
    state.fulu[1] = [{type: 0, tile: ['2m', '3m', '4m'], from: 0}];
    assert.equal(fans(calcFan(1, false, 0))[12], 1);
    setConfig({mode: {mode: 1, detail_rule: {_no_shiduan: true}}});
    assert.equal(fans(calcFan(1, false, 0))[12], undefined);
    state.player_tiles[1].unshift('2m', '3m', '4m');
    state.fulu[1] = [];
    assert.equal(fans(calcFan(1, false, 0))[12], 1);
});

for (const [name, rules, expected] of [
    ['默认可累计役满', {}, 8000],
    ['禁用累计役满', {disable_leijiyiman: true}, 6000],
    ['符数边界切上满贯', {have_qieshangmanguan: true}, 2000],
    ['关闭切上满贯', {}, 1920],
]) {
    test(`基本点按配置处理${name}`, () => {
        scoresAt({hand: '123456m234p33z678s', rules});
        const val = expected >= 6000 ? 13 : 4;
        assert.equal(calcSudian({fans: [{id: 2, val}], fu: 30}), expected);
    });
}

for (const [name, hand, id, val] of [
    ['七星不靠', '14m25p369s1234567z', 8019, 24],
    ['全不靠', '147m258p36s123456z', 8033, 12],
    ['全不靠复合组合龙', '147m258p369s12345z', 8034, 12],
    ['组合龙配面子与雀头', '147m258p369s11122z', 8034, 12],
    ['全带五', '456m456p456s555m55p', 8030, 16],
    ['大于五', '666m678p789s678m88p', 8035, 12],
    ['小于五', '111m234m123p234s44p', 8036, 12],
    ['推不倒', '123345p222888s55z', 8039, 8],
]) {
    test(`国标特殊牌型与组合计番：${name}`, () => {
        scoresAt({rules: {_guobiao: true}, hand});
        const points = calcFanGuobiao(1, false);
        assert.equal(fans(points)[id], val, JSON.stringify(points.fans));
    });
}

test('国标补花单列花牌番，不改变起和检查的计分', () => {
    scoresAt({rules: {_guobiao: true, _guobiao_huapai: true}, hand: '345m345p345s789m1z', winningTile: '1z'});
    state.fulu[1] = [{type: 4, tile: ['0m']}, {type: 4, tile: ['0m']}];
    const win = huleOnePlayerGuobiao(1);
    assert.equal(win.cuohu, false);
    assert.equal(fans(win)[8040], 8);
    assert.equal(fans(win)[8092], 2);
});

test('国标人和只在闲家首巡荣和且庄家已切牌时成立', () => {
    scoresAt({rules: {_guobiao: true}, seat: 2, hand: '123456m789p11s55z', winningTile: '5z'});
    state.liqi_info[2].yifa = 1;
    state.liqi_info[1].yifa = 0;
    assert.equal(fans(calcFanGuobiao(2, false))[8085], 8);
});

for (const [seat, payments, total] of [
    [0, [2200, -1100, -1100], 2200],
    [1, [-900, 1500, -600], 1500],
]) {
    test(`三麻无自摸损座位 ${seat} 逐家取整并均摊北家份额`, () => {
        scoresAt({mode: 11, rules: {_no_zimosun: true}, hand: '123456p234s33z678s', seat, selfDraw: true});
        const win = huleOnePlayer(seat);
        assert.equal(win.count, 2);
        assert.equal(win.fu, 20);
        assert.deepEqual(state.delta_scores.slice(0, 3), payments);
        assert.equal(win.point_sum, total);
    });
}

test('川麻查大叫选最大有效和牌价并恢复原手牌', () => {
    scoresAt({rules: {chuanma: true}, hand: '1112344567899p'});
    state.gaps[1] = 1;
    const original = state.player_tiles[1].slice();
    const points = calcFanChuanma(1, false, true);
    assert.equal(fans(points)[1006], 3);
    assert.equal(calcSudianChuanma(points), 4000);
    assert.deepEqual(state.player_tiles[1], original);
});

test('川麻龙七对用四张相同牌组成两对并扣除该根', () => {
    scoresAt({rules: {chuanma: true}, hand: '11112244p556688s'});
    state.gaps[1] = 1;
    const points = fans(calcFanChuanma(1, false));
    assert.equal(points[1012], 4);
    assert.equal(points[1000], undefined);
});

test('禁用役满复合不改写包牌责任，大三元仍由责任者承担役满', () => {
    scoresAt({rules: {no_composite_yakuman: true}, hand: '789p44s', selfDraw: true});
    state.fulu[1] = [
        {type: 1, tile: ['5z', '5z', '5z'], from: 0},
        {type: 1, tile: ['6z', '6z', '6z'], from: 3},
        {type: 1, tile: ['7z', '7z', '7z'], from: 2},
    ];
    const win = huleOnePlayer(1);
    assert.deepEqual(win.baopai_seats, [2]);
    assert.deepEqual(state.delta_scores, [0, 32000, -32000, 0]);
});
