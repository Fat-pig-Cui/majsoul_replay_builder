// SPDX-License-Identifier: MIT
// P1：结果断言、最终顺位与独立结算账本验证。全部基于离线核心输出（牌谱记录与终局探针），不重新计番。
import {SceneError} from './scene_authoring.mjs';
import {standardFanNames} from './fan_names.mjs';

const kind = value => value.replace(/^0/, '5');
const stripName = name => name.replace(/^\.lq\./, '');

export function parseTileString(input) {
    const compact = String(input).replace(/\s/g, '');
    return (compact.match(/[0-9]+[mpsz]/g) ?? []).flatMap(group =>
        Array.from(group.slice(0, -1), n => n + group.at(-1)));
}

const sortedTiles = list => [...list].sort();
const sameMultiset = (left, right) => sortedTiles(left).join(' ') === sortedTiles(right).join(' ');
const sameKindSet = (left, right) =>
    [...new Set(left.map(kind))].sort().join(' ') === [...new Set(right.map(kind))].sort().join(' ');
const sameSeats = (left, right) => [...left].sort().join(',') === [...right].sort().join(',');
const fanText = fans => (fans ?? []).map(fan => `${fan.id}:${standardFanNames[fan.id] ?? '未知'}×${fan.val}`).join('、') || '无';

function normalizeRecords(records) {
    return records.map(record => ({name: stripName(record.name), data: record.data}));
}

function terminalOf(records) {
    const terminal = records.at(-1);
    if (!terminal || !['RecordHule', 'RecordNoTile', 'RecordLiuJu'].includes(terminal.name))
        throw new SceneError('assertion', '$.actions', '缺少核心终局记录');
    return terminal;
}

function requireAssert(condition, path, message, hints = []) {
    if (!condition) throw new SceneError('assertion', path, message, {hints});
}

function matchFan(fan, matcher) {
    if (matcher.id !== undefined && fan.id !== matcher.id) return false;
    if (matcher.name !== undefined && standardFanNames[fan.id] !== matcher.name) return false;
    if (matcher.val !== undefined && fan.val !== matcher.val) return false;
    return true;
}

function settleArrays(records, probe, players) {
    const terminal = terminalOf(records);
    if (terminal.name === 'RecordHule') {
        const {old_scores, delta_scores, scores} = terminal.data;
        return {old_scores, delta_scores, scores};
    }
    if (terminal.name === 'RecordNoTile') {
        const info = terminal.data.scores?.[0];
        if (!info) throw new SceneError('assertion', '$.actions', '核心流局记录缺少 scores');
        const scores = info.old_scores.map((value, seat) => value + info.delta_scores[seat]);
        return {old_scores: info.old_scores, delta_scores: info.delta_scores, scores};
    }
    const zeros = Array(players).fill(0);
    return {old_scores: probe ? [...probe.scores] : zeros, delta_scores: zeros, scores: probe ? [...probe.scores] : zeros};
}

// 核对 assertions 中由核心结果判定的断言（fans/han/fu/宝牌/点数/手牌/听牌/副露/振听/包牌/结算）。
export function checkResultAssertions(plan, rawRecords, probe) {
    const assertions = plan.assertions ?? {};
    const keys = Object.keys(assertions).filter(key => !['winner', 'zimo', 'fan_ids', 'riichi_turn', 'win_turn', 'ippatsu', 'winning_tile'].includes(key));
    if (!keys.length) return;
    const players = plan.players ?? 4;
    const records = normalizeRecords(rawRecords);
    const terminal = terminalOf(records);
    const hules = terminal.name === 'RecordHule' ? terminal.data.hules ?? [] : [];
    const primary = assertions.winner === undefined ? hules[0]
        : hules.find(hule => hule.seat === assertions.winner) ?? hules[0];
    const primarySelected = assertions.winner === undefined || hules.some(hule => hule.seat === assertions.winner);
    const needWin = () => requireAssert(primary && primarySelected, '$.assertions',
        primarySelected ? '该断言需要和牌结果' : '断言指定的和牌座位不在核心和牌结果中',
        [primarySelected ? '当前终局: ' + terminal.name : '核心和牌座位: ' + hules.map(hule => hule.seat).join(', ')]);

    if (assertions.fans !== undefined || assertions.fans_exact !== undefined) {
        needWin();
        const fans = primary.fans ?? [];
        const used = new Set();
        assertions.fans = assertions.fans ?? [];
        for (const [index, matcher] of assertions.fans.entries()) {
            const found = fans.findIndex((fan, fanIndex) => !used.has(fanIndex) && matchFan(fan, matcher));
            requireAssert(found >= 0, `$.assertions.fans[${index}]`,
                '和牌缺少匹配的番种: ' + JSON.stringify(matcher), ['实际番种: ' + fanText(fans)]);
            used.add(found);
        }
        if (assertions.fans_exact) {
            requireAssert(used.size === fans.length && assertions.fans.length === fans.length,
                '$.assertions.fans_exact', '番种列表与核心结果不完全一致',
                ['实际番种: ' + fanText(fans), `声明了 ${assertions.fans.length} 项，核心有 ${fans.length} 项`]);
        }
    }
    if (assertions.han !== undefined) {
        needWin();
        requireAssert(primary.count === assertions.han, '$.assertions.han', `番数断言失败: 期望 ${assertions.han}，核心 ${primary.count}`);
    }
    if (assertions.fu !== undefined) {
        needWin();
        requireAssert(primary.fu === assertions.fu, '$.assertions.fu', `符数断言失败: 期望 ${assertions.fu}，核心 ${primary.fu}`);
    }
    if (assertions.yakuman !== undefined) {
        needWin();
        requireAssert(Boolean(primary.yiman) === assertions.yakuman, '$.assertions.yakuman',
            `役满断言失败: 期望 ${assertions.yakuman}，核心 ${Boolean(primary.yiman)}`);
    }
    const doraIds = {dora: 31, aka_dora: 32, ura_dora: 33, kita_dora: 34};
    for (const [key, id] of Object.entries(doraIds)) {
        if (assertions[key] === undefined) continue;
        needWin();
        const actual = (primary.fans ?? []).filter(fan => fan.id === id).reduce((sum, fan) => sum + fan.val, 0);
        requireAssert(actual === assertions[key], '$.assertions.' + key,
            `${key} 断言失败: 期望 ${assertions[key]}，核心 ${actual}`, ['实际番种: ' + fanText(primary.fans)]);
    }
    for (const key of ['point_sum', 'point_rong', 'point_zimo_qin', 'point_zimo_xian']) {
        if (assertions[key] === undefined) continue;
        needWin();
        requireAssert(primary[key] === assertions[key], '$.assertions.' + key,
            `${key} 断言失败: 期望 ${assertions[key]}，核心 ${primary[key]}`);
    }
    if (assertions.hand !== undefined) {
        needWin();
        const expected = parseTileString(assertions.hand);
        const actual = [...(primary.hand ?? []), primary.hu_tile];
        requireAssert(sameMultiset(actual, expected), '$.assertions.hand',
            '和牌手牌断言失败', ['核心手牌（含和牌张）: ' + actual.join(''), '声明手牌: ' + assertions.hand]);
    }
    if (assertions.melds !== undefined) {
        for (const [index, item] of assertions.melds.entries()) {
            const seat = item.seat ?? (primary ? primary.seat : assertions.winner);
            requireAssert(seat !== undefined, `$.assertions.melds[${index}].seat`, '缺少副露座位（没有和牌者可默认）');
            const actual = plan.state.melds?.[seat] ?? [];
            const expected = parseTileString(item.tiles);
            requireAssert(actual.some(meld => meld.op === item.op && sameMultiset(meld.tiles, expected)),
                `$.assertions.melds[${index}]`, `座位 ${seat} 缺少副露 ${item.op}:${item.tiles}`,
                ['实际副露: ' + (actual.map(meld => `${meld.op}:${meld.tiles.join('')}`).join(' ') || '无')]);
        }
    }
    if (assertions.waits !== undefined || assertions.tenpai !== undefined || assertions.furiten !== undefined) {
        requireAssert(probe, '$.assertions', '缺少核心终局探针快照，无法核对听牌/振听', ['通过 compileScene / compilePlan 编译以获得探针']);
    }
    if (assertions.waits !== undefined) {
        needWin();
        const actual = probe.waits?.[primary.seat] ?? [];
        const expected = parseTileString(assertions.waits);
        requireAssert(sameKindSet(actual, expected), '$.assertions.waits', '听牌断言失败',
            ['核心听牌: ' + actual.join(' '), '声明听牌: ' + assertions.waits]);
    }
    if (assertions.tenpai !== undefined) {
        const actual = Array.from({length: players}, (_, seat) => seat)
            .filter(seat => (probe.waits?.[seat] ?? []).length > 0);
        requireAssert(sameSeats(actual, assertions.tenpai), '$.assertions.tenpai', '听牌座位断言失败',
            ['核心听牌座位: ' + actual.join(', ')]);
    }
    if (assertions.furiten !== undefined) {
        const actual = Array.from({length: players}, (_, seat) => seat)
            .filter(seat => Boolean(probe.zhenting?.result?.[seat]));
        requireAssert(sameSeats(actual, assertions.furiten), '$.assertions.furiten', '振听座位断言失败',
            ['核心振听座位: ' + actual.join(', ')]);
    }
    if (assertions.pao_seats !== undefined) {
        needWin();
        const actual = primary.baopai_seats ?? [];
        requireAssert(sameSeats(actual, assertions.pao_seats), '$.assertions.pao_seats', '包牌座位断言失败',
            ['核心包牌座位: ' + actual.join(', ')]);
    }
    const settled = settleArrays(records, probe, players);
    for (const key of ['delta_scores', 'scores', 'old_scores']) {
        if (assertions[key] === undefined) continue;
        const actual = settled[key] ?? [];
        requireAssert(assertions[key].length === actual.length
            && assertions[key].every((value, seat) => value === actual[seat]),
        '$.assertions.' + key, `${key} 断言失败`, ['核心值: ' + JSON.stringify(actual)]);
    }
}

/** 核对最终顺位、最终点数与精算点（核心 head.result.players）。 */
export function checkFinalResult(plan, replay) {
    const final = plan.final;
    if (!final) return undefined;
    const players = plan.players ?? 4;
    const result = replay.head?.result?.players;
    if (!Array.isArray(result)) throw new SceneError('assertion', '$.final', '核心结果缺少最终顺位');
    const ranking = result.map(player => player.seat);
    const scores = Array(players).fill(0);
    const points = Array(players).fill(0);
    for (const player of result) {
        scores[player.seat] = player.part_point_1;
        points[player.seat] = player.total_point;
    }
    if (final.ranking !== undefined)
        requireAssert(sameSeats(ranking, final.ranking) && ranking.join(',') === final.ranking.join(','),
            '$.final.ranking', '最终顺位断言失败', ['核心顺位: ' + JSON.stringify(ranking)]);
    if (final.scores !== undefined)
        requireAssert(final.scores.every((value, seat) => value === scores[seat]), '$.final.scores',
            '最终点数断言失败', ['核心最终点数（按座位）: ' + JSON.stringify(scores)]);
    if (final.points !== undefined)
        requireAssert(final.points.every((value, seat) => value === points[seat]), '$.final.points',
            '最终精算点断言失败', ['核心精算点（按座位）: ' + JSON.stringify(points)]);
    return {ranking, scores, points};
}

function ledgerFail(plan, path, message, hints = []) {
    throw new SceneError('ledger', path, message, {hints, state: plan.state});
}

function notenFafu(rules, tingCount, noTingCount) {
    const pick = (key, fallback) => typeof rules[key] === 'number' ? rules[key] : fallback;
    if (tingCount === 1) return pick('noting_fafu_1', 1000);
    if (tingCount === 2) return pick('noting_fafu_2', noTingCount === 1 ? 2000 : 1500);
    if (tingCount === 3) return pick('noting_fafu_3', 3000);
    return 0;
}

const YIMAN_SUDIAN = 8000;

// 与核心 hule_one_player.ts 的 calcPoint 保持一致，供包牌与非包牌部分拆分。
function calcPointLike(c_sudian, {qinjia, players, noZimosun, extraTimes}) {
    const qieshang = point => Math.ceil(point / 100) * 100;
    let rong, sum, zimo_qin, zimo_xian;
    if (qinjia) {
        rong = 6 * c_sudian;
        sum = 6 * c_sudian;
        zimo_qin = 2 * c_sudian;
        zimo_xian = 2 * c_sudian;
        if (noZimosun && players === 3) {
            const base = qieshang(2 * c_sudian);
            const extra = base / (players - 1);
            zimo_qin = base;
            zimo_xian = base + extra;
            sum = (players - 1) * zimo_xian;
        } else if (noZimosun)
            zimo_xian = 6 / (players - 1) * c_sudian;
        else
            sum = 2 * (players - 1) * c_sudian;
    } else {
        rong = 4 * c_sudian;
        sum = 4 * c_sudian;
        zimo_qin = 2 * c_sudian;
        zimo_xian = c_sudian;
        if (noZimosun && players === 3) {
            const qin_base = qieshang(2 * c_sudian);
            const xian_base = qieshang(c_sudian);
            const extra = xian_base / (players - 1);
            zimo_qin = qin_base + extra;
            zimo_xian = xian_base + extra;
            sum = zimo_qin + (players - 2) * zimo_xian;
        } else if (noZimosun) {
            zimo_qin = (players + 2) / (players - 1) * c_sudian;
            zimo_xian = 3 / (players - 1) * c_sudian;
        } else
            sum = players * c_sudian;
    }
    const ret = [rong, sum, zimo_qin, zimo_xian];
    for (let index = 0; index < ret.length; index++)
        ret[index] = qieshang(ret[index]) * extraTimes;
    ret[1] = qinjia ? (players - 1) * ret[3] : ret[2] + (players - 2) * ret[3];
    return ret;
}

// 包杠在开杠后的岭上摸牌和牌时生效；切牌会清除包杠状态。
function detectBaogangSeat(plan, rules) {
    if (!rules._baogang) return undefined;
    let baogang;
    for (const step of plan.state.history ?? []) {
        if (step.op === 'open_kan') baogang = step.from;
        else if (step.op === 'discard' || step.op === 'win' || step.op === 'abort' || step.op === 'exhaustive') {
            if (step.op === 'win') break;
            baogang = undefined;
        }
    }
    return baogang;
}

/**
 * 独立结算账本：逐局记录点数收支（立直棒、和牌、本场、供托、流局罚符、包牌），
 * 校验点数守恒，并与核心牌谱记录的 old_scores / delta_scores / scores 及终局探针逐项一致。
 */
export function verifyRoundLedger(plan, rawRecords, probe, rules = {}) {
    const players = plan.players ?? 4;
    const start = plan.start;
    if (!start) return undefined;
    const records = normalizeRecords(rawRecords);
    const terminal = terminalOf(records);
    const newRound = records[0].data;
    const path = '$.ledger';
    if (newRound.liqibang !== start.riichi_sticks)
        ledgerFail(plan, path, `核心局头供托 ${newRound.liqibang} 与计划 ${start.riichi_sticks} 不一致`);
    if (!start.scores.every((value, seat) => newRound.scores[seat] === value))
        ledgerFail(plan, path, `核心局头点数 ${JSON.stringify(newRound.scores)} 与计划 ${JSON.stringify(start.scores)} 不一致`);

    // 立直棒/暗牌开牌费：由计划历史逐项记录，转入牌桌供托池（to: -1）。
    const deposits = Array(players).fill(0);
    const entries = [];
    const history = plan.state.history ?? [];
    const deposit = (seat, reason, amount) => {
        deposits[seat] += amount;
        entries.push({from: seat, to: -1, reason, amount});
    };
    for (const [index, step] of history.entries()) {
        if (step.op === 'discard' && step.riichi) deposit(step.seat, 'riichi', 1000);
        if (step.op === 'discard' && step.anpai) deposit(step.seat, 'anpai', 1000);
        if (step.op === 'unveil') {
            deposit(step.seat, 'unveil', 2000);
            if (step.lock) {
                const previous = history[index - 1];
                const payer = previous?.op === 'discard' ? previous.seat : step.seat;
                deposit(payer, 'unveil', 4000);
            }
        }
    }
    const depositTotal = deposits.reduce((sum, value) => sum + value, 0);
    if (depositTotal % 1000 !== 0) ledgerFail(plan, path, '立直棒押金不是 1000 的整数倍');
    const sticksAtWin = start.riichi_sticks + depositTotal / 1000;
    const expectedDelta = Array(players).fill(0);
    const ben = newRound.ben;
    const benTimes = typeof rules._ben_times === 'number' && rules._ben_times >= 0 ? rules._ben_times : 1;
    let endScores;
    let endSticks;
    let coreDelta;

    if (terminal.name === 'RecordHule') {
        const {hules = [], old_scores, delta_scores, scores} = terminal.data;
        for (const [seat, value] of old_scores.entries())
            if (value !== start.scores[seat] - deposits[seat])
                ledgerFail(plan, path, `座位 ${seat} 结算前点数 ${value} 与账本 ${start.scores[seat] - deposits[seat]} 不一致`);
        let discarder;
        for (const record of records.slice(0, -1))
            if (['RecordDiscardTile', 'RecordRevealTile', 'RecordAnGangAddGang'].includes(record.name)) discarder = record.data.seat;
        const probeBaopai = probe?.baopai ?? [];
        const muyuTimes = probe?.muyu_times ?? Array(players).fill(1);
        const baogangSeat = detectBaogangSeat(plan, rules);
        const noZimosun = players === 3 && Boolean(rules._no_zimosun);
        for (const [huleIndex, hule] of hules.entries()) {
            const winner = hule.seat;
            const zimo = Boolean(hule.zimo);
            const pao = probeBaopai[winner]?.length ? probeBaopai[winner] : (hule.baopai_seats ?? []).map(seat => ({seat, val: 1}));
            const honbaUnit = huleIndex === 0 ? 100 * ben * benTimes : 0;
            const kyotaku = huleIndex === 0 ? sticksAtWin * 1000 : 0;
            const add = (from, to, reason, amount) => {
                if (!amount) return;
                entries.push({from, to, reason, amount});
                if (from !== -1) expectedDelta[from] -= amount;
                expectedDelta[to] += amount;
            };
            const qinjia = winner === newRound.ju;
            const extraTimes = (hule.tianming_bonus ?? 1) * (hule.xia_ke_shang_coefficient ?? 1);
            const times = seat => (muyuTimes[seat] ?? 1) * (muyuTimes[winner] ?? 1);
            const allBaoVal = pao.reduce((sum, item) => sum + item.val, 0);
            const val = hule.count;
            const [feibaoRong, , feibaoZimoQin, feibaoZimoXian] = calcPointLike(
                (val - allBaoVal) * YIMAN_SUDIAN, {qinjia, players, noZimosun, extraTimes});
            // 包牌与包杠按核心规则逐笔拆分：包牌部分由责任者支付，其余部分按自摸/荣和分摊。
            if (pao.length > 0 && zimo) {
                for (const bao of pao) {
                    for (let tmp = 0; tmp < players; tmp++) {
                        if (tmp === winner) continue;
                        let amount = (tmp === newRound.ju ? 2 : 1) * bao.val * YIMAN_SUDIAN * times(tmp) * extraTimes;
                        if (noZimosun)
                            amount += (winner === newRound.ju ? 2 : 1) * bao.val * YIMAN_SUDIAN * times(tmp) * extraTimes / (players - 1);
                        add(bao.seat, winner, 'bao', amount);
                    }
                }
                for (let tmp = 0; tmp < players; tmp++) {
                    if (tmp === winner) continue;
                    const amount = (tmp === newRound.ju ? feibaoZimoQin : feibaoZimoXian) * times(tmp);
                    const equalSeat = baogangSeat !== undefined ? baogangSeat : tmp;
                    add(equalSeat, winner, 'tsumo', amount);
                }
            } else if (pao.length > 0) {
                if (discarder === undefined) ledgerFail(plan, path, '荣和记录缺少放铳家记录');
                for (const bao of pao) {
                    let amount = bao.val * 2 * YIMAN_SUDIAN * times(discarder) * extraTimes;
                    if (qinjia) amount *= 1.5;
                    add(bao.seat, winner, 'bao', amount);
                }
                const amount = (hule.point_rong + feibaoRong) / 2 * times(discarder);
                add(discarder, winner, 'ron', amount);
            } else if (zimo) {
                for (let tmp = 0; tmp < players; tmp++) {
                    if (tmp === winner) continue;
                    const amount = (tmp === newRound.ju ? hule.point_zimo_qin : hule.point_zimo_xian) * times(tmp);
                    const equalSeat = baogangSeat !== undefined ? baogangSeat : tmp;
                    add(equalSeat, winner, 'tsumo', amount);
                }
            } else {
                if (discarder === undefined) ledgerFail(plan, path, '荣和记录缺少放铳家记录');
                add(discarder, winner, 'ron', hule.point_rong * times(discarder));
            }
            if (honbaUnit) {
                let equalSeat;
                if (pao.length > 0) {
                    const sameSeat = pao.every(item => item.seat === pao[0].seat);
                    const allBaopai = val === allBaoVal;
                    if (baogangSeat !== undefined && zimo) equalSeat = baogangSeat;
                    else if (zimo && allBaopai && sameSeat) equalSeat = pao[0].seat;
                } else if (baogangSeat !== undefined && zimo) equalSeat = baogangSeat;
                if (!zimo) equalSeat = discarder;
                if (equalSeat !== undefined) add(equalSeat, winner, 'honba', (players - 1) * honbaUnit);
                else
                    for (let tmp = 0; tmp < players; tmp++)
                        if (tmp !== winner) add(tmp, winner, 'honba', honbaUnit);
            }
            if (kyotaku) add(-1, winner, 'kyotaku', kyotaku);
        }
        coreDelta = delta_scores;
        endScores = scores;
        endSticks = 0;
    } else if (terminal.name === 'RecordNoTile') {
        const scoreEntries = terminal.data.scores ?? [];
        const info = scoreEntries[0];
        if (!info) ledgerFail(plan, path, '核心流局记录缺少 scores');
        for (const [seat, value] of info.old_scores.entries())
            if (value !== start.scores[seat] - deposits[seat])
                ledgerFail(plan, path, `座位 ${seat} 流局前点数 ${value} 与账本 ${start.scores[seat] - deposits[seat]} 不一致`);
        coreDelta = Array(players).fill(0);
        for (const scoreEntry of scoreEntries)
            for (let seat = 0; seat < players; seat++) coreDelta[seat] += scoreEntry.delta_scores[seat];
        if (terminal.data.liujumanguan) {
            // 流局满贯：核心按每个满贯家分别列出 delta_scores，此处逐家展开为账本条目。
            const noZimoSpecial = players === 3 && rules._no_zimosun;
            for (const scoreEntry of scoreEntries) {
                const winner = scoreEntry.seat;
                if (winner === undefined) ledgerFail(plan, path, '流局满贯记录缺少座位');
                for (let seat = 0; seat < players; seat++) {
                    const amount = -scoreEntry.delta_scores[seat];
                    if (amount <= 0) continue;
                    if (!noZimoSpecial) {
                        const expected = winner === newRound.ju || seat === newRound.ju ? 4000 : 2000;
                        if (amount !== expected)
                            ledgerFail(plan, path, `流局满贯支付 ${amount} 与规则 ${expected} 不一致`,
                                [`满贯家 ${winner}，支付者 ${seat}`]);
                    }
                    entries.push({from: seat, to: winner, reason: 'nagashi', amount});
                    expectedDelta[seat] -= amount;
                    expectedDelta[winner] += amount;
                }
            }
        } else {
            const playersInfo = terminal.data.players ?? [];
            const tenpai = Array.from({length: players}, (_, seat) => Boolean(playersInfo[seat]?.tingpai));
            const tingCount = tenpai.filter(Boolean).length;
            const noTingCount = players - tingCount;
            if (tingCount > 0 && noTingCount > 0) {
                const fafu = notenFafu(rules, tingCount, noTingCount);
                for (let noten = 0; noten < players; noten++) {
                    if (tenpai[noten]) continue;
                    for (let ting = 0; ting < players; ting++) {
                        if (!tenpai[ting]) continue;
                        const amount = fafu / tingCount;
                        if (!Number.isInteger(amount))
                            ledgerFail(plan, path, `流局罚符 ${fafu}/${tingCount} 不是整数`, ['检查 noting_fafu_* 规则值']);
                        entries.push({from: noten, to: ting, reason: 'noten', amount});
                        expectedDelta[noten] -= amount;
                        expectedDelta[ting] += amount;
                    }
                }
            }
        }
        endScores = info.old_scores.map((value, seat) => value + coreDelta[seat]);
        endSticks = sticksAtWin;
    } else {
        coreDelta = Array(players).fill(0);
        endScores = start.scores.map((value, seat) => value - deposits[seat]);
        endSticks = sticksAtWin;
    }

    for (let seat = 0; seat < players; seat++)
        if (expectedDelta[seat] !== coreDelta[seat])
            ledgerFail(plan, path, `座位 ${seat} 账本点数变化 ${expectedDelta[seat]} 与核心 delta_scores ${coreDelta[seat]} 不一致`,
                ['收支: ' + JSON.stringify(entries.filter(entry => entry.from === seat || entry.to === seat))]);
    for (let seat = 0; seat < players; seat++) {
        let balance = 0;
        for (const entry of entries) {
            if (entry.to === seat) balance += entry.amount;
            if (entry.from === seat) balance -= entry.amount;
        }
        if (start.scores[seat] + balance !== endScores[seat])
            ledgerFail(plan, path, `座位 ${seat} 账本余额 ${start.scores[seat] + balance} 与核心结算后点数 ${endScores[seat]} 不一致`);
    }
    const totalStart = start.scores.reduce((sum, value) => sum + value, 0) + start.riichi_sticks * 1000;
    const totalEnd = endScores.reduce((sum, value) => sum + value, 0) + endSticks * 1000;
    if (totalStart !== totalEnd)
        ledgerFail(plan, path, `点数不守恒: 局初 ${totalStart}，局末 ${totalEnd}`);
    if (probe) {
        if (!endScores.every((value, seat) => probe.scores[seat] === value))
            ledgerFail(plan, path, `核心终局探针点数 ${JSON.stringify(probe.scores)} 与结算后点数 ${JSON.stringify(endScores)} 不一致`);
        if (probe.liqibang !== endSticks)
            ledgerFail(plan, path, `核心终局供托 ${probe.liqibang} 与账本 ${endSticks} 不一致`);
    }
    return {
        chang: newRound.chang, ju: newRound.ju, ben: newRound.ben,
        start_scores: [...start.scores], start_sticks: start.riichi_sticks,
        end_scores: [...endScores], end_sticks: endSticks,
        delta_scores: [...coreDelta], entries, conserved: true, total: totalEnd,
    };
}
