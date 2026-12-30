// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import {beforeEach, test} from 'node:test';
import {dingque, huanpai, qiangduoSubmit, qiangduoTake} from '../../.generated/replay_editor/core/activity_function.js';
import {isTile} from '../../.generated/replay_editor/core/base_utils.js';
import {calcFanChuanma, calcFanGuobiao} from '../../.generated/replay_editor/core/calc_fan.js';
import {clearProject, gameBegin} from '../../.generated/replay_editor/core/core.js';
import * as state from '../../.generated/replay_editor/core/data.js';
import {calcHupai, calcTingpai, judgeTile, separate} from '../../.generated/replay_editor/core/exported_utils.js';
import {seedRng, shuffle} from '../../.generated/replay_editor/core/rng.js';
import {setConfig} from '../../.generated/replay_editor/core/short_function.js';
import {resetRoundState} from '../../.generated/replay_editor/core/state.js';
import {calcDoras, calcSudian, calcTianming, updateShoumoqie} from '../../.generated/replay_editor/core/utils.js';

beforeEach(clearProject);

function configure(detailRule) {
    setConfig({category: 1, meta: {mode_id: 0}, mode: {mode: 1, detail_rule: detailRule}});
    gameBegin();
    resetRoundState();
}

for (const [name, hand, expected] of [
    ['四面子一雀头', '123456m789p123s11z', 1],
    ['七个不同对子', '1122m4455p7788s11z', 2],
    ['十三种幺九各一张并成对', '119m19p19s1234567z', 3],
    ['独张字牌拆不出面子或雀头', '123456m789p123s12z', 0],
]) {
    test(`和牌形判定：${name}`, () => {
        const tiles = separate(hand);
        const before = tiles.slice();
        assert.equal(calcHupai(tiles), expected);
        assert.deepEqual(tiles, before);
    });
}

test('单钓只听同一张字牌，查询结果可以安全修改', () => {
    const hand = separate('123456m789p123s1z');
    state.player_tiles[0] = hand.slice();
    const waits = calcTingpai(0);
    assert.deepEqual(waits, [{tile: '1z'}]);
    waits[0].tile = '2z';
    assert.deepEqual(calcTingpai(0), [{tile: '1z'}]);
    assert.deepEqual(state.player_tiles[0], hand);
});

test('多面听与虚听边界按牌张余量分别返回', () => {
    state.player_tiles[0] = separate('1112345678999m');
    assert.deepEqual(calcTingpai(0).map(item => item.tile).sort(),
        ['1m', '2m', '3m', '4m', '5m', '6m', '7m', '8m', '9m'].sort());
    state.player_tiles[0] = separate('1111234567899m');
    assert.ok(!calcTingpai(0).some(item => item.tile === '1m'));
});

for (const [fan, fu, expected] of [[1, 30, 240], [4, 40, 2000], [6, 30, 3000], [8, 30, 4000], [11, 30, 6000]]) {
    test(`立直麻将 ${fan} 番 ${fu} 符的基本点为 ${expected}`, () => {
        assert.equal(calcSudian({fans: [{id: 1, val: fan}], fu}), expected);
    });
}

test('国标十三幺计 88 番，替换一个必需幺九后不计', () => {
    configure({_guobiao: true});
    state.paishan.push('2m');
    state.all_data.cur_actions.push({name: 'RecordDiscardTile', data: {seat: 3, tile: '1z'}});
    state.player_tiles[0] = separate('19m19p19s1234567z1z');
    assert.ok(calcFanGuobiao(0, false).fans.some(({id, val}) => id === 8006 && val === 88));
    state.player_tiles[0] = separate('129m19p19s123456z1z');
    assert.ok(!calcFanGuobiao(0, false).fans.some(({id}) => id === 8006));
});

test('川麻清一色计番，手中存有定缺花色时不能和牌', () => {
    configure({chuanma: true});
    state.player_tiles[0] = separate('11123445678999p');
    state.all_data.cur_actions.push({name: 'RecordDiscardTile', data: {seat: 3, tile: '9p'}});
    dingque('mpsm');
    assert.ok(calcFanChuanma(0, false).fans.some(({id, val}) => id === 1006 && val === 3));
    dingque('pmsm');
    assert.deepEqual(calcFanChuanma(0, false).fans, []);
});

test('换对家三张后，各家的留牌与收到的牌均正确', () => {
    configure({chuanma: true});
    const outgoing = ['123m', '456m', '789m', '123p'];
    const kept = ['1z', '2z', '3z', '4z'];
    for (let seat = 0; seat < 4; seat++)
        state.player_tiles[seat] = separate(outgoing[seat] + kept[seat]);
    huanpai(outgoing, 1);
    for (let seat = 0; seat < 4; seat++)
        assert.deepEqual(state.player_tiles[seat], separate(outgoing[(seat + 2) % 4] + kept[seat]));
    const action = state.all_data.cur_actions.at(-1);
    assert.equal(action.name, 'RecordChangeTile');
    assert.equal(action.data.change_type, 1);
});

test('强夺供牌与取牌须通过模式、数量和座位检查', () => {
    const supply = {submit_seat: 2, groups: [{count: 2, tiles: ['1m', '2m']}]};
    const take = {take_seat: 0, from_seat: 2, count: 1, tiles: ['2m']};
    assert.throws(() => qiangduoSubmit([supply]), /当前配置不是强夺之战/);
    configure({amusement_switches: [19]});
    assert.throws(() => qiangduoSubmit([{...supply, groups: [{count: 1, tiles: ['1m', '2m']}]}]), /count/);
    assert.throws(() => qiangduoTake([{...take, from_seat: 0}]), /取牌信息不合规/);
    assert.deepEqual(state.all_data.cur_actions, []);

    qiangduoSubmit([supply]);
    qiangduoTake([take]);
    assert.equal(state.all_data.cur_actions.length, 2);
    const [submitted, taken] = state.all_data.cur_actions;
    assert.equal(submitted.name, 'RecordSubmit');
    assert.deepEqual(submitted.data.submits, [supply]);
    assert.equal(taken.name, 'RecordTake');
    assert.deepEqual(taken.data.takes, [take]);
});

test('重新设种子可重复洗牌且保持牌张多重集', () => {
    const deck = separate('5550m1122p123s1z');
    seedRng(123);
    const first = shuffle(deck.slice());
    seedRng(123);
    assert.deepEqual(shuffle(deck.slice()), first);
    assert.deepEqual(first.slice().sort(), deck.slice().sort());
});

for (const [name, category, included, excluded] of [
    ['幺九字', 'Y', ['1m', '9s', '1z'], ['2m']],
    ['中张', 'D', ['2p', '0p'], ['9m', '1z']],
    ['老头', 'T', ['1m', '9p'], ['1z', '5m']],
    ['字牌', 'H', ['7z'], ['1s']],
    ['万子', 'M', ['1m'], ['1p']],
    ['筒子', 'P', ['1p'], ['1s']],
    ['索子', 'S', ['1s'], ['1m']],
    ['绿一色', 'L', ['2s', '6z'], ['5s', '7z']],
    ['将对', 'jiangdui', ['2p', '0s', '8m'], ['2z', '6p']],
    ['全双', 'quanshuang', ['2m', '8s'], ['2z', '5p']],
    ['全大', 'quanda', ['7m', '9p'], ['6s', '7z']],
    ['全中', 'quanzhong', ['4p', '0s', '6m'], ['3p', '5z']],
    ['全小', 'quanxiao', ['1m', '3p'], ['4s', '3z']],
    ['大于五', 'dayuwu', ['6p', '9m'], ['0m', '6z']],
    ['小于五', 'xiaoyuwu', ['1p', '4s'], ['0m', '4z']],
    ['推不倒', 'tuibudao', ['1p', '5z'], ['1m', '7z']],
    ['红孔雀', 'hongkongque', ['1s', '7z'], ['2s', '6z']],
    ['红一点', 'hongyidian', ['4s', '7z'], ['5s', '5z']],
    ['黑一色', 'heiyise', ['2p', '4z'], ['5p', '5z']],
]) {
    test(`识别${name}的牌张边界`, () => {
        for (const tile of included)
            assert.equal(judgeTile(tile, category), true, tile);
        for (const tile of excluded)
            assert.equal(judgeTile(tile, category), false, tile);
    });
}

test('牌张校验区分普通输入、牌山占位、过短编码和未知花色', () => {
    for (const tile of ['1m', '0pt', '7z', 'bd'])
        assert.equal(isTile(tile), true, tile);
    for (const tile of ['1', '0z', '8z', '2q', '1px', '1ptt', 'SS'])
        assert.equal(isTile(tile), false, tile);
    assert.equal(isTile('SS', true), true);
    assert.equal(isTile('5p', true), true);
    assert.throws(() => judgeTile('?', 'Y'), /tile 格式不合规/);
    assert.throws(() => judgeTile('1m', 'unknown'), /type 格式不合规/);
});

for (const [name, rules, expected] of [
    ['四张赤宝牌', {dora_count: 4}, {'0m': 1, '0p': 2, '0s': 1, '5pt': 0, '5p': 2}],
    ['国标补花', {_guobiao: true, _guobiao_huapai: true}, {'0m': 8, '0p': 0, '5p': 4}],
    ['明镜牌山', {jiuchao_mode: true}, {'0p': 0, '5p': 1, '5pt': 3}],
    ['修罗牌山', {wanxiangxiuluo_mode: true}, {bd: 4}],
]) {
    test(`牌种配置按${name}分配额外牌张`, () => {
        configure(rules);
        for (const [tile, count] of Object.entries(expected))
            assert.equal(state.base_info.all_tile_nums[tile], count, tile);
    });
}

test('天命只计手中和副露的自有天命牌，荣和张由放铳者提供', () => {
    configure({tianming_mode: true});
    state.player_tiles[0] = ['1mt', '2m', '3mt'];
    state.fulu[0] = [
        {type: 0, tile: ['4pt', '5p', '6pt'], from: 3},
        {type: 3, tile: ['7s', '7st', '7st', '7st']},
    ];
    assert.equal(calcTianming(0, true), 7);
    assert.equal(calcTianming(0, false), 6);
});

for (const [discards, drawBonus, handBonus] of [
    [2, 0, 0], [3, 1, 1], [5, 2, 1], [6, 2, 2], [7, 3, 2],
    [9, 5, 3], [12, 12, 5], [18, 12, 12],
]) {
    test(`咏唱连续 ${discards} 次摸切或手切跨越的奖励档位`, () => {
        configure({yongchang_mode: true});
        state.shoumoqie[0] = [...Array(discards).fill(false), ...Array(discards).fill(true)];
        updateShoumoqie(0);
        assert.equal(state.yongchang_data[0].moqie_bonus, drawBonus);
        assert.equal(state.yongchang_data[0].shouqie_bonus, handBonus);
    });
}

for (const [rules, visible, concealed] of [
    [{}, 5, 5], [{_no_ganglidora: true}, 5, 1], [{_no_gangdora: true}, 1, 1],
    [{_no_lidora: true}, 5, 0], [{_no_dora: true}, 0, 0],
]) {
    test(`指示牌上限按规则配置应用至表 ${visible} 里 ${concealed}`, () => {
        configure(rules);
        state.dora_cnt.cnt = state.dora_cnt.li_cnt = 6;
        state.dora_indicator[0] = ['1m', '2m', '3m', '4m', '5m', '6m'];
        const indicators = calcDoras();
        assert.deepEqual(indicators, state.dora_indicator[0].slice(0, visible));
        assert.equal(state.dora_cnt.li_cnt, concealed);
    });
}
