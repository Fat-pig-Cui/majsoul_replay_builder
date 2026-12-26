// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import {beforeEach, test} from 'node:test';
import '../../.generated/replay_editor/offline.js';
import {configureHost, host} from '../../.generated/replay_editor/core/offline_adapter.js';
import {guobiaoFans, DIYFans} from '../../.generated/replay_editor/core/constants.js';
import {seedRng} from '../../.generated/replay_editor/core/rng.js';

const api = globalThis;

beforeEach(() => {
    api.clearProject();
    seedRng(87);
});

test('离线入口安装公共构造 API 和脚本所需的状态对象', () => {
    const methods = [
        'clearProject', 'setConfig', 'setDiscardTiles', 'setDealTiles', 'setPaishan',
        'randomPaishan', 'mopai', 'qiepai', 'mingpai', 'zimingpai', 'hupai', 'huangpai',
        'liuju', 'setMuyuSeats', 'huanpai', 'dingque', 'kaipai', 'kaipaiLock', 'qiangduoSubmit',
        'qiangduoTake', 'setRound', 'getLeftTileCnt', 'normalMoqie', 'moqieLiqi', 'comboMopai',
        'mingQiepai', 'zimoHu', 'moqieLiuju', 'judgeTile', 'isEqualTile', 'separate',
        'calcHupai', 'calcTingpai', 'getLstAction', 'setScores', 'demoGame', 'setPlayGame',
        'tenhou2Majsoul', 'reportYaku', 'reportYaku_yiji',
    ];
    for (const name of methods)
        assert.equal(typeof api[name], 'function', name);
    assert.equal(api.reportYaku_voice, undefined);
    assert.equal(api.all_data.player_datas, api.player_datas);
    assert.equal(api.begin_tiles.length, 4);
    assert.equal(api.player_tiles.length, 4);
});

test('宿主正在查看牌谱时拒绝清空编辑状态', t => {
    const original = {...host};
    t.after(() => configureHost(original));
    api.player_datas[0].nickname = '合成座位';
    configureHost({desktopActive: true});
    assert.throws(() => api.clearProject(), /退出当前牌谱/);
    assert.equal(api.player_datas[0].nickname, '合成座位');
    assert.equal(host.editFunction, original.editFunction);
});

function startRound(hand) {
    api.begin_tiles.splice(0, 4, hand, '456789m123p6789s', '123456789p1234s', '123456789s4567z');
    api.randomPaishan();
}

test('快捷摸切按照顺序产生两对摸切动作，并保留摸切标志', () => {
    startRound('123456789m123p11z');
    api.qiepai('1z');
    api.normalMoqie(2);
    const actions = api.all_data.cur_actions.slice(-4);
    assert.deepEqual(actions.map(({name, data}) => [name, data.seat]), [
        ['RecordDealTile', 1], ['RecordDiscardTile', 1],
        ['RecordDealTile', 2], ['RecordDiscardTile', 2],
    ]);
    for (const [draw, discard] of [[actions[0], actions[1]], [actions[2], actions[3]]]) {
        assert.equal(draw.data.tile, discard.data.tile);
        assert.equal(discard.data.moqie, true);
    }
    assert.throws(() => api.normalMoqie(false), /参数不合规/);
});

test('快捷暗杠补回一张岭上牌，错误参数仍由入口拒绝', () => {
    startRound('1111z123m456p789s2z');
    api.comboMopai('1z');
    assert.deepEqual(api.all_data.cur_actions.slice(-2).map(({name}) => name), [
        'RecordAnGangAddGang', 'RecordDealTile',
    ]);
    assert.equal(api.player_tiles[0].length, 11);
    assert.throws(() => api.comboMopai(false), /参数不合规/);
    assert.throws(() => api.zimoHu(1), /参数不合规/);
    assert.throws(() => api.mingQiepai(false), /参数不合规/);
    assert.throws(() => api.moqieLiqi(false), /参数不合规/);
});

test('天凤数字输入的单次摸切转换成指定牌张与局终动作', () => {
    const log = [[
        [0, 0, 0], [25000, 25000, 25000, 25000], [46], [],
        [11, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 41], [41], [41],
        [14, 15, 16, 17, 18, 19, 21, 22, 23, 36, 37, 38, 39], [], [],
        [21, 22, 23, 24, 25, 26, 27, 28, 29, 31, 32, 33, 34], [], [],
        [31, 32, 33, 34, 35, 36, 37, 38, 39, 44, 45, 46, 47], [], [],
    ]];
    api.tenhou2Majsoul({log});
    const [start, discard, end] = api.all_data.all_actions[0];
    assert.equal(start.name, 'RecordNewRound');
    assert.equal(start.data.tiles0.filter(tile => tile === '1z').length, 2);
    assert.equal(discard.name, 'RecordDiscardTile');
    assert.equal(discard.data.tile, '1z');
    assert.equal(end.name, 'RecordNoTile');
    assert.throws(() => api.tenhou2Majsoul(null), /canceled/);
});

test('可见牌河重建单次手切与摸切，并保留表里指示牌次序', () => {
    api.setPlayGame({
        tiles0: '123456789m123p1z', tiles1: '456789m123p6789s',
        tiles2: '123456789p1234s', tiles3: '123456789s4567z',
        paihe0: '2z', paihe1: '3zg', paihe2: '', paihe3: '',
        fulu0: [], fulu1: [], fulu2: [], fulu3: [],
        dora: ['4z'], li_dora: ['5z'], end_mode: 0,
    });
    const [start, firstDiscard, draw, nextDiscard, end] = api.all_data.all_actions[0];
    assert.deepEqual(start.data.doras, ['4z']);
    assert.deepEqual([firstDiscard.name, firstDiscard.data.tile], ['RecordDiscardTile', '2z']);
    assert.deepEqual([draw.name, draw.data.tile, draw.data.seat], ['RecordDealTile', '3z', 1]);
    assert.equal(nextDiscard.data.moqie, true);
    assert.equal(end.name, 'RecordNoTile');
});

test('国标与自定义番种返回独立目录，代表条目具有正确番种号', () => {
    for (const [catalog, id] of [[guobiaoFans, 8006], [DIYFans, 9000]]) {
        const entries = catalog();
        assert.ok(Object.hasOwn(entries, id));
        delete entries[id];
        assert.ok(Object.hasOwn(catalog(), id));
    }
});

for (const [mode, players] of [[21, 2], [11, 3], [1, 4]]) {
    test(`内置演示局按 ${players} 人配置生成单局和牌`, () => {
        api.setConfig({mode: {mode, detail_rule: {}}});
        api.demoGame();
        assert.equal(api.player_datas.length, players);
        assert.equal(api.all_data.all_actions.length, 1);
        const [start, ...actions] = api.all_data.all_actions[0];
        assert.equal(start.name, 'RecordNewRound');
        assert.equal(start.data.scores.length, players);
        const win = actions.at(-1);
        assert.equal(win.name, 'RecordHule');
        assert.equal(win.data.hules[0].seat, 0);
        assert.equal(win.data.hules[0].hu_tile, '6z');
        assert.equal(win.data.hules[0].zimo, false);
    });
}

test('报菜名入口受配置开关控制，启用时单局包含全部番种和语音条目', t => {
    t.mock.method(console, 'warn', () => {});
    api.reportYaku();
    api.reportYaku_yiji();
    assert.equal(api.all_data.all_actions.length, 0);

    api.setConfig({mode: {mode: 1, detail_rule: {_report_yakus: true}}});
    api.reportYaku();
    assert.equal(api.all_data.all_actions.length, 1);
    const win = api.all_data.all_actions[0].at(-1);
    assert.equal(win.name, 'RecordHule');
    assert.equal(win.data.hules.length, 1);
    const hule = win.data.hules[0];
    const fanIds = hule.fans.map(({id}) => id);
    assert.equal(fanIds.length, 103);
    assert.deepEqual(fanIds.slice(0, 8), [9200, 9201, 9202, 9203, 9204, 9205, 9206, 9207]);
    assert.ok(fanIds.includes(2), '普通役种包含立直');
    assert.deepEqual(fanIds.slice(71, 82), [
        9300, 9301, 9302, 9303, 9310, 9304, 9305, 9306, 9307, 9308, 9309,
    ]);
    assert.deepEqual(fanIds.slice(82, 88), [9311, 9312, 9400, 9401, 9403, 9402]);
    assert.deepEqual(fanIds.slice(88), [35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 47, 48, 49, 50]);
    const dora = hule.fans.filter(({id}) => [31, 32, 33, 34].includes(id));
    assert.deepEqual(dora.map(({id}) => id), [31, 31, 31, 31, 32, 32, 32, 32, 34, 34, 34, 34, 33]);
    assert.deepEqual(dora.map(({val}) => val), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
    assert.equal(hule.yiman, false);
    assert.equal(hule.title_id, 0);
    assert.equal(hule.count, 207);
    assert.equal(hule.fu, 170);
    assert.equal(hule.point_sum, 192000);
    assert.equal(hule.point_rong, 192000);
    assert.equal(hule.point_zimo_qin, 96000);
    assert.equal(hule.point_zimo_xian, 48000);

    api.clearProject();
    api.setConfig({mode: {mode: 1, detail_rule: {_report_yakus: true}}});
    api.reportYaku_yiji();
    assert.equal(api.all_data.all_actions.length, 10);
    for (const round of api.all_data.all_actions) {
        const win = round.at(-1);
        assert.equal(win.name, 'RecordHule');
        assert.ok(win.data.hules[0].fans.length > 0);
    }
});

test('快捷摸切立直保留宣言，并使下一家摸牌携带供托', () => {
    startRound('123456789m123p11z');
    api.qiepai('1z');
    api.setDealTiles(['', '1z', '', '']);
    api.moqieLiqi('1z');
    api.mopai();
    const [draw, discard, next] = api.all_data.cur_actions.slice(-3);
    assert.equal(draw.data.tile, '1z');
    assert.equal(discard.data.moqie, true);
    assert.equal(discard.data.is_wliqi, true);
    assert.equal(next.data.liqi.seat, 1);
    assert.equal(next.data.liqi.liqibang, 1);
});

test('快捷鸣切出的副露及指定摸切通过公开 API 生效', () => {
    api.begin_tiles.splice(0, 4, '123456789m123p12z', '456789m123p67s11z', '123456789p1234s', '123456789s4567z');
    api.randomPaishan();
    api.qiepai('1z');
    api.setDiscardTiles(['', '7s', '', '']);
    api.mingQiepai('11z');
    assert.deepEqual(api.all_data.cur_actions.slice(-2).map(({name, data}) => [name, data.seat]), [
        ['RecordChiPengGang', 1], ['RecordDiscardTile', 1],
    ]);
    assert.equal(api.getLstAction().data.tile, '7s');
    api.setDealTiles(['', '', '5z', '']);
    api.normalMoqie('5z');
    assert.equal(api.getLstAction().data.tile, '5z');
    assert.equal(api.getLstAction().data.moqie, true);
});

test('可见牌河导入碰牌时匹配供牌方和切牌顺序', () => {
    api.setPlayGame({
        tiles0: '123456789m123p1z', tiles1: '456789m123p6s',
        tiles2: '123456789p1234s', tiles3: '123456789s4567z',
        paihe0: '2z', paihe1: '7s', paihe2: '', paihe3: '',
        fulu0: [], fulu1: ['_222z'], fulu2: [], fulu3: [],
        dora: ['4z'], li_dora: ['5z'], end_mode: 0,
    });
    const [, discard, call, afterCall, end] = api.all_data.all_actions[0];
    assert.equal(discard.data.tile, '2z');
    assert.equal(call.name, 'RecordChiPengGang');
    assert.equal(call.data.type, 1);
    assert.deepEqual(call.data.tiles, ['2z', '2z', '2z']);
    assert.deepEqual(call.data.froms, [1, 1, 0]);
    assert.deepEqual([afterCall.data.seat, afterCall.data.tile], [1, '7s']);
    assert.equal(end.name, 'RecordNoTile');
});

test('可见牌河导入暗杠时保留补摸及之后的切牌次序', () => {
    api.setPlayGame({
        tiles0: '123m456p789s1z', tiles1: '456789m123p6789s',
        tiles2: '123456789p1234s', tiles3: '123456789s4567z',
        paihe0: '3zg', paihe1: '', paihe2: '', paihe3: '',
        fulu0: ['2222z'], fulu1: [], fulu2: [], fulu3: [],
        dora: ['4z'], li_dora: ['5z'], first_op: 1, end_mode: 0,
    });
    const [, kan, draw, discard, end] = api.all_data.all_actions[0];
    assert.equal(kan.name, 'RecordAnGangAddGang');
    assert.equal(kan.data.type, 3);
    assert.deepEqual([draw.data.tile, discard.data.tile], ['3z', '3z']);
    assert.equal(discard.data.moqie, true);
    assert.equal(end.name, 'RecordNoTile');
});

test('天凤副露编码导入碰牌，供牌和自切牌转换为原有座次', () => {
    const log = [[
        [0, 0, 0], [25000, 25000, 25000, 25000], [46], [],
        [11, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 41], [42], [42],
        [14, 15, 16, 17, 18, 19, 21, 22, 23, 36, 37, 42, 42], ['p424242'], [37],
        [21, 22, 23, 24, 25, 26, 27, 28, 29, 31, 32, 33, 34], [], [],
        [31, 32, 33, 34, 35, 36, 37, 38, 39, 44, 45, 46, 47], [], [],
    ]];
    api.tenhou2Majsoul({log});
    const [, discard, call, afterCall] = api.all_data.all_actions[0];
    assert.equal(discard.data.tile, '2z');
    assert.equal(call.name, 'RecordChiPengGang');
    assert.equal(call.data.type, 1);
    assert.deepEqual(call.data.froms, [1, 1, 0]);
    assert.deepEqual([afterCall.data.seat, afterCall.data.tile], [1, '7s']);
});

test('天凤暗杠编码消耗四张，补摸后仍由同一座切牌', () => {
    const log = [[
        [0, 0, 0], [25000, 25000, 25000, 25000], [46], [],
        [11, 12, 13, 14, 15, 16, 17, 18, 19, 21, 41, 41, 41],
        [41, 43], ['a41414141', 43],
        [14, 15, 16, 17, 18, 19, 21, 22, 23, 36, 37, 38, 39], [], [],
        [21, 22, 23, 24, 25, 26, 27, 28, 29, 31, 32, 33, 34], [], [],
        [31, 32, 33, 34, 35, 36, 37, 38, 39, 44, 45, 46, 47], [], [],
    ]];
    api.tenhou2Majsoul({log});
    const [, kan, draw, discard] = api.all_data.all_actions[0];
    assert.equal(kan.name, 'RecordAnGangAddGang');
    assert.equal(kan.data.type, 3);
    assert.deepEqual([draw.data.seat, draw.data.tile], [0, '3z']);
    assert.equal(discard.data.tile, '3z');
});

test('reportYaku 单局追加全部非番语音条目', t => {
    t.mock.method(console, 'warn', () => {});
    api.setConfig({mode: {mode: 1, detail_rule: {_report_yakus: true}}});
    api.reportYaku();
    assert.equal(api.all_data.all_actions.length, 1);

    const expected = {
        9200: 'act_rich', 9201: 'act_drich', 9202: 'act_chi', 9203: 'act_pon', 9204: 'act_kan',
        9205: 'act_babei', 9206: 'act_ron', 9207: 'act_tumo',
        9300: 'gameend_manguan', 9301: 'gameend_tiaoman', 9302: 'gameend_beiman',
        9303: 'gameend_sanbeiman', 9310: 'gameend_leijiyiman', 9304: 'gameend_yiman1',
        9305: 'gameend_yiman2', 9306: 'gameend_yiman3', 9307: 'gameend_yiman4',
        9308: 'gameend_yiman5', 9309: 'gameend_yiman6',
        9311: 'gameend_tingpai', 9312: 'gameend_noting', 9400: 'gameend_sifenglianda',
        9401: 'gameend_sigangliuju', 9403: 'gameend_jiuzhongjiupai', 9402: 'gameend_sijializhi',
    };
    const win = api.all_data.all_actions[0].at(-1);
    assert.equal(win.name, 'RecordHule');
    assert.equal(win.data.hules.length, 1);
    const hule = win.data.hules[0];
    const voiceFans = [
        ...hule.fans.slice(0, 8),
        ...hule.fans.slice(71, 88),
    ];
    assert.deepEqual(voiceFans.map(({id}) => id), [
        9200, 9201, 9202, 9203, 9204, 9205, 9206, 9207,
        9300, 9301, 9302, 9303, 9310, 9304, 9305, 9306, 9307, 9308, 9309,
        9311, 9312, 9400, 9401, 9403, 9402,
    ]);
    assert.deepEqual(new Set(voiceFans.map(({id}) => id)), new Set(Object.keys(expected).map(Number)));
    assert.ok(voiceFans.every(({val}) => val === 0));
    assert.equal(hule.yiman, false);
    assert.equal(hule.title_id, 0);
    const diy = DIYFans();
    for (const [id, sound] of Object.entries(expected))
        assert.equal(diy[id].sound, sound, `番种 ${id} 的语音`);
});
