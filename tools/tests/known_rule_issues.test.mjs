// SPDX-License-Identifier: MIT
/**
 * 计番、结算与活动动作的定点回归。每个用例用 clearProject 重建合成状态，
 * 再调用构建后的离线核心。百搭候选评分与顺序由 wildcard_selection.test.mjs 覆盖。
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import {clearProject, randomPaishan, mopai, qiepai, zimingpai, huangpai} from '../.generated/replay_editor/core/core.js';
import {setConfig} from '../.generated/replay_editor/core/short_function.js';
import {dingque} from '../.generated/replay_editor/core/activity_function.js';
import * as data from '../.generated/replay_editor/core/data.js';
import {separate} from '../.generated/replay_editor/core/exported_utils.js';
import {calcFan, calcFanGuobiao, calcFanChuanma} from '../.generated/replay_editor/core/calc_fan.js';
import {huleOnePlayer} from '../.generated/replay_editor/core/hule_one_player.js';
import {updateShoumoqie, calcSudianChuanma} from '../.generated/replay_editor/core/utils.js';
import {get_fafu} from '../.generated/replay_editor/core/misc.js';

// 与 tools/lib/replay_worker.mjs:15-19 相同的种子 PRNG：让牌山/摸牌顺序可复现。
// 断言只依赖给定手牌与规则分支，不依赖具体牌山；固定种子避免偶发失败。
let randomState = 0x6d2b79f5;
Math.random = () => {
    randomState = Math.imul(randomState ^ (randomState >>> 15), 1 | randomState);
    randomState ^= randomState + Math.imul(randomState ^ (randomState >>> 7), 61 | randomState);
    return ((randomState ^ (randomState >>> 14)) >>> 0) / 4294967296;
};

const tiles = separate;
const fanIds = ret => ret.fans.filter(fan => fan.val !== 0).map(fan => fan.id).sort((a, b) => a - b);
const fanSum = ret => ret.fans.reduce((sum, fan) => sum + fan.val, 0);

// 核心用 console 报告不合规输入；测试期间静默，避免污染 TAP 输出。
const silence = () => {
    const {log, warn, error} = console;
    console.log = console.warn = console.error = () => {};
    return () => Object.assign(console, {log, warn, error});
};
const characterize = (name, fn) => test(name, () => {
    const restore = silence();
    try { fn(); } finally { restore(); }
});

const setDoras = indicator => {
    data.dora_indicator[0] = tiles(indicator);
    data.dora_indicator[1] = tiles(indicator);
    data.dora_cnt.cnt = 1;
    data.dora_cnt.li_cnt = 1;
};

// 开一局新牌（设置 player_cnt、重置 all_data），并把每家副露/收支/立直状态清空。
const resetRound = (mode, detailRule = {}) => {
    clearProject();
    // clearProject 不重置 cur_actions；显式清空，避免上一个用例的未完成小局动作
    // （例如 RecordGangResult）泄漏到本用例的查询结果里。
    data.all_data.cur_actions.length = 0;
    setConfig({category: 1, meta: {mode_id: 0}, mode: {mode, detail_rule: detailRule}});
    randomPaishan();
    setDoras('2m');
    for (let seat = 0; seat < 4; seat++) {
        data.fulu[seat] = [];
        data.delta_scores[seat] = 0;
        data.liqi_info[seat] = {liqi: 0, yifa: 0, kai: false};
    }
};

const setHand = (seat, hand) => {
    data.player_tiles[seat] = tiles(hand);
    data.fulu[seat] = [];
};
const setLiqi = (seat, liqi, yifa = 0) => { data.liqi_info[seat] = {liqi, yifa, kai: false}; };
const currentRound = () => data.all_data.all_actions.at(-1);
const currentAction = name => data.all_data.cur_actions.find(action => action.name === name);
const noTileOf = round => round.find(action => action.name === 'RecordNoTile');

// ---------------------------------------------------------------------------
// JS-01：国士分支未检查古役开关便计石上三年
// ---------------------------------------------------------------------------
characterize('JS-01 国士分支检查古役开关（已修复）', () => {
    resetRound(1);
    setHand(0, '119m19p19s123456z7z'); // 普通国士：最后的 7z 为和牌张
    setLiqi(0, 2); // 双立直
    data.paishan.length = 14; // 四麻 wangpai_num=14：河底/海底条件
    const ret = calcFan(0, false, 1);
    // 已修复（2026-11-04）：未开启 guyi_mode/_yifanjieguyi 时只有 id 42。
    assert.deepEqual(fanIds(ret), [42]);
    assert.equal(ret.yiman, true);
});

characterize('JS-01 对照：开启古役时石上三年成立', () => {
    resetRound(1, {guyi_mode: true});
    setHand(0, '119m19p19s123456z7z');
    setLiqi(0, 2);
    data.paishan.length = 14;
    assert.deepEqual(fanIds(calcFan(0, false, 1)), [42, 63]);
});

characterize('JS-01 对照：非河底国士不计石上三年', () => {
    resetRound(1);
    setHand(0, '119m19p19s123456z7z');
    setLiqi(0, 2);
    assert.deepEqual(fanIds(calcFan(0, false, 1)), [42]);
});

// ---------------------------------------------------------------------------
// JS-02：三麻无自摸损的取整及庄家付款字段错误
// ---------------------------------------------------------------------------
characterize('JS-02 三麻无自摸损：庄家自摸（已修复）', () => {
    resetRound(11, {_no_zimosun: true});
    setHand(0, '112233p456789s5z5z'); // 立直+门前清自摸+一杯口 = 3 番 30 符，B=960
    setLiqi(0, 1);
    const info = huleOnePlayer(0);
    assert.equal(info.count, 3);
    assert.equal(info.fu, 30);
    // 已修复（2026-11-04）：两家各 3000（ceil(2B/100)*100 + 500），总收 6000；
    // 付款字段与 delta_scores 一致。修复前为 [4000,-2000,-2000] 且 point_sum=5800。
    assert.equal(info.point_zimo_qin, 2000);
    assert.equal(info.point_zimo_xian, 3000);
    assert.equal(info.point_sum, 6000);
    assert.deepEqual(data.delta_scores.slice(0, 3), [6000, -3000, -3000]);
});

characterize('JS-02 三麻无自摸损：子家自摸（已修复）', () => {
    resetRound(11, {_no_zimosun: true});
    setHand(1, '112233p456789s5z5z');
    setLiqi(1, 1);
    // 子家自摸：显式给一个摸牌动作，让 huleOnePlayer 判定 zimo。
    data.all_data.cur_actions.push({name: 'RecordDealTile', data: {seat: 1, tile: '5z'}});
    const info = huleOnePlayer(1);
    // 已修复（2026-11-04）：庄家 2500 + 子家 1500 = 4000。修复前为 2400/1500。
    assert.equal(info.count, 3);
    assert.equal(info.fu, 30);
    assert.equal(info.point_zimo_qin, 2500);
    assert.equal(info.point_zimo_xian, 1500);
    assert.equal(info.point_sum, 4000);
    assert.deepEqual(data.delta_scores.slice(0, 3), [-2500, 4000, -1500]);
});

characterize('JS-02 对照：四麻有自摸损时逐家取整正确', () => {
    resetRound(1);
    setHand(0, '112233p456789s5z5z');
    setLiqi(0, 1);
    const info = huleOnePlayer(0);
    assert.equal(info.count, 3);
    assert.equal(info.fu, 30);
    // 四麻庄家 3 番 30 符：每家 2000，共 6000，逐家取整符合预期。
    assert.deepEqual(data.delta_scores.slice(0, 4), [6000, -2000, -2000, -2000]);
});

// ---------------------------------------------------------------------------
// JS-03：三麻无自摸损没有作用于包牌部分
// ---------------------------------------------------------------------------
const baopaiHand = '123p5s5s'; // 门内 123p + 5s 雀头，和牌张为最后的 5s
const setBaopaiFulu = () => {
    data.fulu[1] = [
        {type: 1, tile: tiles('5z5z5z'), from: 0},
        {type: 1, tile: tiles('6z6z6z'), from: 2},
        {type: 1, tile: tiles('7z7z7z'), from: 2}, // 最后一碰的供牌者为大三元责任者
    ];
};

characterize('JS-03 三麻无自摸损：包牌责任金额（已修复）', () => {
    resetRound(11, {_no_zimosun: true});
    setHand(1, baopaiHand);
    setBaopaiFulu();
    data.all_data.cur_actions.push({name: 'RecordDealTile', data: {seat: 1, tile: '5s'}});
    const info = huleOnePlayer(1);
    assert.deepEqual(fanIds(info), [37]); // 大三元
    assert.equal(info.yiman, true);
    assert.deepEqual(info.baopai_seats, [2]);
    // 已修复（2026-11-04）：无自摸损时责任者付 32000。修复前为 24000。
    assert.deepEqual(data.delta_scores.slice(0, 3), [0, 32000, -32000]);
});

characterize('JS-03 对照：三麻有自摸损时包牌责任金额正确', () => {
    resetRound(11);
    setHand(1, baopaiHand);
    setBaopaiFulu();
    data.all_data.cur_actions.push({name: 'RecordDealTile', data: {seat: 1, tile: '5s'}});
    huleOnePlayer(1);
    // 有自摸损时责任者付 24000。
    assert.deepEqual(data.delta_scores.slice(0, 3), [0, 24000, -24000]);
});

// ---------------------------------------------------------------------------
// JS-04：赤羽暗杠/摸入牌补杠的付款记录被覆盖
// ---------------------------------------------------------------------------
characterize('JS-04 赤羽暗杠逐笔结算全部付款人（已修复）', () => {
    clearProject();
    data.all_data.cur_actions.length = 0;
    setConfig({category: 1, meta: {mode_id: 0}, mode: {mode: 1, detail_rule: {chuanma: true}}});
    data.begin_tiles[0] = '1111p234p567789s5p'; // 庄家起手 14 张含四张 1p
    randomPaishan();
    setDoras('2m');
    dingque('mmmm');
    zimingpai('1p', 'angang');
    mopai(); // 川麻在摸牌入口调用 calcGangPoint 结算杠分
    const gang = currentAction('RecordGangResult');
    assert.ok(gang, '暗杠后应有 RecordGangResult');
    // 已修复（2026-11-04）：三家各付 2000，即 [6000,-2000,-2000,-2000]；杠台账保留全部三笔。
    assert.deepEqual(gang.data.gang_infos.delta_scores, [6000, -2000, -2000, -2000]);
    assert.deepEqual(data.chuanma_gangs.over, [
        {from: 1, to: 0, val: 2000},
        {from: 2, to: 0, val: 2000},
        {from: 3, to: 0, val: 2000},
    ]);
});

characterize('JS-04 对照：四麻暗杠不结算杠分', () => {
    clearProject();
    data.all_data.cur_actions.length = 0;
    setConfig({category: 1, meta: {mode_id: 0}, mode: {mode: 1, detail_rule: {}}});
    data.begin_tiles[0] = '1111p234p567789s5p';
    randomPaishan();
    setDoras('2m');
    zimingpai('1p', 'angang');
    mopai();
    assert.equal(currentAction('RecordGangResult'), undefined);
    assert.deepEqual(data.delta_scores, [0, 0, 0, 0]);
});

// ---------------------------------------------------------------------------
// JS-05：咏唱之战最长连续段扫描跳过牌张
// ---------------------------------------------------------------------------
const setShoumoqie = sequence => {
    data.shoumoqie[0] = sequence;
    updateShoumoqie(0);
    return data.yongchang_data[0];
};

characterize('JS-05 最长连续段扫描不再跳过牌张（已修复）', () => {
    resetRound(1, {yongchang_mode: true});
    // 摸切 3 次、手切 1 次、摸切 5 次：连续段应为摸切 5 / 手切 1。
    const info = setShoumoqie([false, false, false, true, false, false, false, false, false]);
    // 已修复（2026-11-04）：moqie_count=5、moqie_bonus=2。
    assert.equal(info.moqie_count, 5);
    assert.equal(info.moqie_bonus, 2);
    assert.equal(info.shouqie_count, 1);
});

characterize('JS-05 对照：单段同类序列计数正确', () => {
    resetRound(1, {yongchang_mode: true});
    const moqie = setShoumoqie([false, false, false, false, false, false, false, false, false]);
    assert.equal(moqie.moqie_count, 9);
    assert.equal(moqie.moqie_bonus, 5); // 9 张落在 [9,12) 档
    const shouqie = setShoumoqie([true, true, true, true, true, true, true, true, true]);
    assert.equal(shouqie.shouqie_count, 9);
    assert.equal(shouqie.shouqie_bonus, 3); // 9 张落在 [9,12) 档
});

// ---------------------------------------------------------------------------
// JS-06：百搭代表牌未加入完整牌张计数（漏宝牌）
// ---------------------------------------------------------------------------
characterize('JS-06 百搭代表牌计入宝牌（已修复）', () => {
    resetRound(1, {wanxiangxiuluo_mode: true});
    // 和牌前手牌 = 一张百搭 + 123456m234678p，和牌张 5z；百搭只能代表另一张白。
    data.player_tiles[1] = ['bd', ...tiles('123456m234678p5z')];
    data.fulu[1] = [];
    setDoras('7z'); // 指示牌 7z → 宝牌为白(5z)
    const ret = calcFan(1, true);
    // 已修复（2026-11-04）：实体白与百搭代表牌各 1 番，总计 3 番（id31=2）。
    assert.deepEqual(fanIds(ret), [1, 31]);
    assert.equal(ret.fans.find(fan => fan.id === 31).val, 2);
    assert.equal(fanSum(ret), 3);
});

characterize('JS-06 对照：两张实体白时宝牌计 2 番', () => {
    resetRound(1);
    setHand(1, '123456m234678p5z5z');
    setDoras('7z');
    const ret = calcFan(1, true);
    // 同一牌形的实体版本：门前清自摸和 + 两张白宝牌，计数正确。
    assert.deepEqual(fanIds(ret), [1, 31]);
    assert.equal(ret.fans.find(fan => fan.id === 31).val, 2);
    assert.equal(fanSum(ret), 3);
});

// ---------------------------------------------------------------------------
// JS-07：大车轮、大竹林、大数邻未检查门清
// ---------------------------------------------------------------------------
characterize('JS-07 副露形不再误计大车轮（已修复）', () => {
    resetRound(1, {guyi_mode: true});
    setHand(1, '2345566778p8p'); // 门内 11 张 + 吃 234p；cnt2 中 2-8 各两张
    data.fulu[1] = [{type: 0, tile: tiles('234p'), from: 0}];
    data.liqi_info[1] = {liqi: 0, yifa: 0, kai: false};
    const ret = calcFan(1, true);
    // 已修复（2026-11-04）：副露形不再返回大车轮 id 60，回到普通役判定。
    const ids = fanIds(ret);
    assert.ok(!ids.includes(60), JSON.stringify(ids));
    assert.deepEqual(ids, [12, 29]);
});

characterize('JS-07 对照：门清七对形大车轮成立', () => {
    resetRound(1, {guyi_mode: true});
    setHand(1, '22334455667788p');
    const ret = calcFan(1, true);
    assert.deepEqual(fanIds(ret), [60]);
    assert.equal(ret.yiman, true);
});

// ---------------------------------------------------------------------------
// JS-08：国标九莲把副露形计入
// ---------------------------------------------------------------------------
characterize('JS-08 国标副露形不再误计九莲（已修复）', () => {
    resetRound(1, {_guobiao: true});
    setHand(1, '1145678999p1p'); // 门内 11 张 + 吃 123p；和前待牌只有 1/3/6/9
    data.fulu[1] = [{type: 0, tile: tiles('123p'), from: 0}];
    data.liqi_info[1] = {liqi: 0, yifa: 0, kai: false};
    const ret = calcFanGuobiao(1, false);
    // 已修复（2026-11-04）：副露形不再出现九莲 8003；其余番种按普通国标重新计算。
    const ids = fanIds(ret);
    assert.ok(!ids.includes(8003), JSON.stringify(ids));
    assert.deepEqual(ids, [8021, 8027, 8065, 8074]);
});

characterize('JS-08 对照：门清九莲成立', () => {
    resetRound(1, {_guobiao: true});
    setHand(1, '1112345678999p1p');
    const ret = calcFanGuobiao(1, false);
    assert.deepEqual(fanIds(ret), [8003, 8027, 8065]);
    assert.equal(fanSum(ret), 106);
});

// ---------------------------------------------------------------------------
// JS-09：风纪卡（幻境传说庄家卡1）庄家门清荣和条件方向相反
// ---------------------------------------------------------------------------
const fengjikaRule = {field_spell_mode: 1};

characterize('JS-09 风纪卡条件方向已修正（已修复）', () => {
    resetRound(1, fengjikaRule);
    setHand(0, '112233p456789s5z5z'); // 一杯口 id13
    setDoras('3z'); // 宝牌/里宝指示均不匹配手牌
    // 规则：庄家门清荣和必须已立直，否则诈和；当前实现正好相反。
    const unliqi = calcFan(0, false, 1);
    setLiqi(0, 1);
    const liqi = calcFan(0, false, 1);
    // 已修复（2026-11-04）：未立直的庄家门清荣和返回空番（诈和），已立直正常计番。
    assert.deepEqual(fanIds(unliqi), []);
    assert.equal(unliqi.fu, 0);
    assert.deepEqual(fanIds(liqi), [2, 13]);
});

characterize('JS-09 对照：庄家自摸与闲家荣和不受风纪卡限制', () => {
    resetRound(1, fengjikaRule);
    setHand(0, '112233p456789s5z5z');
    setDoras('3z');
    setLiqi(0, 0);
    assert.deepEqual(fanIds(calcFan(0, true)), [1, 13]); // 庄家自摸
    setHand(1, '112233p456789s5z5z');
    assert.deepEqual(fanIds(calcFan(1, false, 0)), [13]); // 闲家荣和
});

// ---------------------------------------------------------------------------
// JS-10：四麻三听一未的默认罚符缺省值错误
// ---------------------------------------------------------------------------
const fafuHands = ['123456789m123p1s', '123456789m456p2s', '123456789m789p3s', '123456789m147p9s'];

characterize('JS-10 三听一未的默认罚符缺省值（已修复）', () => {
    resetRound(1);
    assert.equal(get_fafu(3, 1), 3000); // 已修复（2026-11-04）：缺省 3000，未听者付 3000、三位听牌者各收 1000。
    resetRound(1, {noting_fafu_3: 3000});
    assert.equal(get_fafu(3, 1), 3000); // 显式配置不触发回退错误（对照）
});

characterize('JS-10 三听一未荒牌流局金额为整数（已修复）', () => {
    resetRound(1);
    fafuHands.forEach((hand, seat) => {
        setHand(seat, hand);
        data.paihe[seat] = {liujumanguan: false, tiles: []};
    });
    huangpai();
    const result = noTileOf(currentRound());
    const delta = result.data.scores[0].delta_scores;
    // 已修复（2026-11-04）：唯一未听者付 3000，三位听牌者各收 1000；金额为整数。
    assert.deepEqual(delta, [1000, 1000, 1000, -3000]);
    assert.equal(delta.reduce((sum, value) => sum + value, 0), 0);
});

characterize('JS-10 对照：显式 noting_fafu_3=3000 时金额为整数且守恒', () => {
    resetRound(1, {noting_fafu_3: 3000});
    fafuHands.forEach((hand, seat) => {
        setHand(seat, hand);
        data.paihe[seat] = {liujumanguan: false, tiles: []};
    });
    huangpai();
    const delta = noTileOf(currentRound()).data.scores[0].delta_scores;
    assert.deepEqual(delta, [1000, 1000, 1000, -3000]);
    assert.equal(delta.reduce((sum, value) => sum + value, 0), 0);
});

// ---------------------------------------------------------------------------
// JS-12：赤羽花猪支付（局部修复后的集成行为）
// ---------------------------------------------------------------------------
const chuanmaHands = [
    '123456789p147s9p', // 无万子 → 非花猪
    '123456789s147p9s', // 无万子 → 非花猪
    '123456789m147p9m', // 有万子且定缺万 → 花猪
    '123456789m147s9m', // 有万子且定缺万 → 花猪
];

characterize('JS-12 赤羽全员未听时仍结算花猪且付款对象正确', () => {
    resetRound(1, {chuanma: true});
    chuanmaHands.forEach((hand, seat) => {
        setHand(seat, hand);
        data.gaps[seat] = 1; // 定缺万：gaps 1 表示缺 m（见 baseUtils.isHuazhu 注释）
        data.paihe[seat] = {liujumanguan: false, tiles: []};
    });
    huangpai();
    const result = noTileOf(currentRound());
    // 两名花猪各向两名非花猪付 8000，
    // 花猪之间不互付、已和牌者不参与；这里固定现有集成行为。
    // 金额取 max(8000, 查大叫)；高点数用例见 chuanma_draw.test.mjs。
    assert.deepEqual(result.data.scores[0].delta_scores, [16000, 16000, -16000, -16000]);
    assert.deepEqual(result.data.scores[0].taxes, [0, 0, 0, 0]);
});

characterize('JS-12 对照：无人花猪时不产生花猪支付', () => {
    resetRound(1, {chuanma: true});
    ['123456789p147s9p', '123456789s147p9s', '123456789p147s9s', '123456789s147p9p']
        .forEach((hand, seat) => {
            setHand(seat, hand);
            data.gaps[seat] = 1;
            data.paihe[seat] = {liujumanguan: false, tiles: []};
        });
    huangpai();
    assert.deepEqual(noTileOf(currentRound()).data.scores[0].delta_scores, [0, 0, 0, 0]);
});

// ---------------------------------------------------------------------------
// JS-13：川麻查大叫在 ret 初始化前调用 updateRet（已修复，回归）
// ---------------------------------------------------------------------------
characterize('JS-13 川麻查大叫不再抛 ReferenceError（回归）', () => {
    resetRound(1, {chuanma: true});
    // 3n+1 张且听牌 → 进入查大叫分支，修复前在这里抛出
    // ReferenceError: Cannot access 'ret' before initialization。
    setHand(1, '1112223334445p');
    data.gaps[1] = 1; // 定缺万，手牌全筒 → 非花猪，不提前返回
    let ret;
    assert.doesNotThrow(() => { ret = calcFanChuanma(1, false, true); });
    assert.deepEqual(fanIds(ret), [1000, 1006]);
    assert.equal(ret.fu, 40);
    assert.equal(calcSudianChuanma(ret), 8000);
});

characterize('JS-13 对照：未听牌时查大叫返回空结果', () => {
    resetRound(1, {chuanma: true});
    setHand(0, '123456789p147s9p');
    data.gaps[0] = 1;
    const ret = calcFanChuanma(0, false, true);
    assert.deepEqual(ret.fans, []);
    assert.equal(ret.fu, 0);
    assert.equal(calcSudianChuanma(ret), 0);
});
