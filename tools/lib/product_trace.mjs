// SPDX-License-Identifier: MIT
// 把离线核心记录的牌谱动作展开成 trace 行。格式见 docs/product_trace_format.md。
// 状态只由动作本身重放得到，不读取核心内部变量，因此同样适用于 compile_scene 生成的牌谱 JSON。
import {standardFanNames} from './fan_names.mjs';

export const TRACE_FORMAT = 1;

const winds = ['东', '南', '西', '北'];
const suits = ['m', 'p', 's', 'z'];
const liujuNames = {1: '九种九牌', 2: '四风连打', 3: '四杠散了', 4: '四家立直', 5: '三家和了'};
const callNames = {0: 'chi', 1: 'pon', 2: 'open_kan'};

/** 同种牌比较用：赤五 0 视为 5，去掉特殊牌后缀 t。 */
export const tileKind = tile => String(tile).replace(/t$/, '').replace(/^0([mps])$/, '5$1');

/** ['1m','0m','7z'] -> '01m7z'。同花色内按数字字符排序，非标准牌码以空格分隔附在后面。 */
export const compactTiles = tiles => {
    const groups = new Map();
    const other = [];
    for (const tile of tiles) {
        const match = /^([0-9])([mpsz])$/.exec(tile);
        if (match) groups.set(match[2], (groups.get(match[2]) ?? '') + match[1]);
        else other.push(tile);
    }
    const text = suits.filter(suit => groups.has(suit))
        .map(suit => [...groups.get(suit)].sort().join('') + suit).join('');
    return [text, ...other.sort()].filter(Boolean).join(' ');
};

export const roundLabel = ({chang, ju, ben}) => `${winds[chang] ?? chang}${ju + 1}-${ben}`;

const strip = name => name.replace(/^\.lq\./, '');

/** 接受 all_data.all_actions（[[{name,data}]]）或转换后的牌谱 JSON，统一成按局分组的动作。 */
export function roundsFromReplay(replay) {
    if (Array.isArray(replay?.all_actions)) return replay.all_actions.map(round => round.map(a => ({name: strip(a.name), data: a.data})));
    const actions = replay?.data?.data?.actions;
    if (!Array.isArray(actions)) throw new Error('无法识别的牌谱：需要 all_data 或 GameDetailRecords');
    const rounds = [];
    for (const {result} of actions) {
        const name = strip(result.name);
        if (name === 'RecordNewRound') rounds.push([]);
        if (!rounds.length) throw new Error('牌谱第一个动作不是 RecordNewRound');
        rounds.at(-1).push({name, data: result.data});
    }
    return rounds;
}

export function makeFanNamer(extraTables = []) {
    const names = new Map(Object.entries(standardFanNames).map(([id, name]) => [Number(id), name]));
    for (const table of extraTables)
        for (const row of Object.values(table)) if (!names.has(row.id)) names.set(row.id, row.name_chs ?? row.name);
    return id => names.get(id) ?? null;
}

function removeTile(hand, tile) {
    let index = hand.lastIndexOf(tile);
    if (index < 0) index = hand.findLastIndex(item => tileKind(item) === tileKind(tile));
    if (index < 0) return false;
    hand.splice(index, 1);
    return true;
}

const describeWin = (hule, fanName) => ({
    seat: hule.seat,
    zimo: hule.zimo,
    tile: hule.hu_tile,
    hand: compactTiles(hule.hand ?? []),
    melds: hule.ming ?? [],
    riichi: hule.liqi,
    fu: hule.fu,
    han: hule.count,
    yakuman: hule.yiman,
    fans: (hule.fans ?? []).map(fan => ({id: fan.id, name: fanName(fan.id), val: fan.val})),
    points: hule.zimo ? hule.point_sum : hule.point_rong,
});

/**
 * 生成 trace 行对象数组。meta 由调用方提供（source、seed 等）。
 * 返回 {lines, issues}；issues 记录手牌重放与核心记录不一致的位置，正常应为空。
 */
export function buildTrace(rounds, {meta = {}, fanName = makeFanNamer()} = {}) {
    const lines = [{type: 'meta', format: TRACE_FORMAT, ...meta, rounds: rounds.length}];
    const issues = [];
    rounds.forEach((actions, roundIndex) => {
        const start = actions[0];
        if (start?.name !== 'RecordNewRound') throw new Error(`第 ${roundIndex} 局不是以 RecordNewRound 开始`);
        const d = start.data;
        const players = [d.tiles0, d.tiles1, d.tiles2, d.tiles3].filter(Array.isArray).filter((t, i) => i < 3 || t.length > 0).length;
        const hands = [d.tiles0, d.tiles1, d.tiles2, d.tiles3].slice(0, players).map(t => [...t]);
        const rivers = hands.map(() => []);
        const melds = hands.map(() => []);
        const riichi = hands.map(() => false);
        let wallLeft = d.left_tile_count;
        let scores = d.scores ? [...d.scores] : undefined;
        let doras = d.doras ?? [];
        const label = roundLabel(d);
        lines.push({type: 'round', round_index: roundIndex, round: label, dealer: d.ju, ben: d.ben, liqibang: d.liqibang,
            players, scores: scores && [...scores], wall_left: wallLeft, doras, hands: hands.map(compactTiles)});
        let lastDiscard;
        actions.slice(1).forEach((action, offset) => {
            const step = offset + 1;
            const a = action.data;
            const issue = message => issues.push({round_index: roundIndex, step, op: action.name, message});
            const take = (seat, tile) => { if (!removeTile(hands[seat], tile)) issue(`座位 ${seat} 手牌中没有 ${tile}`); };
            if (Array.isArray(a.scores) && typeof a.scores[0] === 'number') scores = [...a.scores];
            if (Array.isArray(a.doras)) doras = a.doras;
            if (Number.isInteger(a.left_tile_count)) wallLeft = a.left_tile_count;
            if (a.liqi?.score !== undefined && scores) scores[a.liqi.seat] = a.liqi.score;
            const line = {type: 'step', round_index: roundIndex, step, round: label};
            switch (action.name) {
                case 'RecordDealTile':
                    hands[a.seat].push(a.tile);
                    Object.assign(line, {op: 'draw', seat: a.seat, tile: a.tile});
                    break;
                case 'RecordDiscardTile':
                case 'RecordRevealTile':
                    take(a.seat, a.tile);
                    rivers[a.seat].push(a.tile);
                    if (a.is_liqi || a.is_wliqi) riichi[a.seat] = true;
                    lastDiscard = {seat: a.seat};
                    Object.assign(line, {op: action.name === 'RecordDiscardTile' ? 'discard' : 'discard_hidden', seat: a.seat,
                        tile: a.tile, tsumogiri: a.moqie, riichi: Boolean(a.is_liqi || a.is_wliqi)},
                    a.is_wliqi ? {double_riichi: true} : {}, a.is_kailiqi ? {open_riichi: true} : {});
                    break;
                case 'RecordChiPengGang': {
                    const tiles = a.tiles;
                    const from = a.froms.find(seat => seat !== a.seat);
                    tiles.forEach((tile, i) => { if (a.froms[i] === a.seat) take(a.seat, tile); });
                    const called = tiles[a.froms.findIndex(seat => seat !== a.seat)];
                    if (from !== undefined && rivers[from].length) rivers[from].pop();
                    melds[a.seat].push(`${callNames[a.type]}(${tiles.join(',')})`);
                    Object.assign(line, {op: callNames[a.type] ?? `call_${a.type}`, seat: a.seat, tile: called, from, tiles});
                    break;
                }
                case 'RecordAnGangAddGang': {
                    const closed = a.type === 3;
                    if (closed) for (let i = 0; i < 4; i++) take(a.seat, a.tiles);
                    else take(a.seat, a.tiles);
                    if (closed) melds[a.seat].push(`closed_kan(${a.tiles})`);
                    else {
                        const index = melds[a.seat].findIndex(m => m.startsWith('pon(') && m.slice(4, -1).split(',').every(t => tileKind(t) === tileKind(a.tiles)));
                        if (index >= 0) melds[a.seat][index] = melds[a.seat][index].replace(/^pon\(/, 'added_kan(').replace(/\)$/, `,${a.tiles})`);
                        else melds[a.seat].push(`added_kan(${a.tiles})`);
                    }
                    lastDiscard = undefined;
                    Object.assign(line, {op: closed ? 'closed_kan' : 'added_kan', seat: a.seat, tile: a.tiles});
                    break;
                }
                case 'RecordBaBei':
                    take(a.seat, a.tile);
                    melds[a.seat].push(`nukidora(${a.tile})`);
                    Object.assign(line, {op: 'nukidora', seat: a.seat, tile: a.tile});
                    break;
                case 'RecordChangeTile':
                    a.change_tile_infos.forEach((info, seat) => {
                        if (seat >= players) return;
                        for (const tile of info.out_tiles) take(seat, tile);
                        hands[seat].push(...info.in_tiles);
                    });
                    Object.assign(line, {op: 'exchange', change_type: a.change_type});
                    break;
                case 'RecordHule':
                case 'RecordHuleXueZhanMid':
                case 'RecordHuleXueZhanEnd':
                case 'RecordHuleXueLiuMid':
                case 'RecordHuleXueLiuEnd': {
                    const terminal = action.name === 'RecordHule' || action.name.endsWith('End');
                    Object.assign(line, {type: terminal ? 'result' : 'step', op: terminal ? 'win' : 'win_mid',
                        wins: (a.hules ?? []).map(h => describeWin(h, fanName)), delta_scores: a.delta_scores});
                    if (Array.isArray(a.scores)) scores = [...a.scores];
                    // 血战/血流中途和牌后，和牌者的和了牌离开手牌（自摸）或移出牌河（荣和）。
                    if (!terminal) for (const h of a.hules ?? []) {
                        if (h.zimo) take(h.seat, h.hu_tile);
                        else if (lastDiscard && rivers[lastDiscard.seat].length) rivers[lastDiscard.seat].pop();
                    }
                    break;
                }
                case 'RecordNoTile': {
                    const last = (a.scores ?? []).at(-1);
                    if (Array.isArray(last?.old_scores)) scores = last.old_scores.map((s, i) =>
                        s + (a.scores ?? []).reduce((sum, item) => sum + (item.delta_scores?.[i] ?? 0), 0));
                    Object.assign(line, {type: 'result', op: 'exhaustive_draw', tenpai: (a.players ?? []).map(p => Boolean(p.tingpai)),
                        nagashi_mangan: Boolean(a.liujumanguan)});
                    break;
                }
                case 'RecordLiuJu':
                    Object.assign(line, {type: 'result', op: 'abortive_draw', liuju_type: a.type, liuju_name: liujuNames[a.type] ?? null},
                        a.seat !== undefined ? {seat: a.seat} : {});
                    break;
                case 'RecordGangResult':
                case 'RecordGangResultEnd':
                    if (Array.isArray(a.gang_infos?.scores)) scores = [...a.gang_infos.scores];
                    Object.assign(line, {type: action.name === 'RecordGangResultEnd' ? 'result' : 'step', op: 'kan_payment',
                        delta_scores: a.gang_infos?.delta_scores});
                    break;
                case 'RecordCuohu':
                    if (Array.isArray(a.cuohu_info?.scores)) scores = [...a.cuohu_info.scores];
                    Object.assign(line, {op: 'false_win', seat: a.cuohu_info?.seat, zimo: a.cuohu_info?.zimo});
                    break;
                case 'RecordSelectGap':
                    Object.assign(line, {op: 'select_gap', gap_types: a.gap_types});
                    break;
                case 'RecordLockTile':
                    Object.assign(line, {op: 'lock_tile', seat: a.seat, lock_state: a.lock_state});
                    break;
                case 'RecordUnveilTile':
                    Object.assign(line, {op: 'unveil', seat: a.seat});
                    break;
                case 'RecordFillAwaitingTiles':
                    Object.assign(line, {op: 'fill_awaiting', seat: a.operation?.seat, awaiting: a.awaiting_tiles});
                    break;
                default:
                    Object.assign(line, {op: 'other', record: action.name});
            }
            const seat = line.seat;
            if (line.type === 'step' && Number.isInteger(seat) && seat < players) {
                line.hand = compactTiles(hands[seat]);
                if (melds[seat].length) line.melds = [...melds[seat]];
                line.river = [...rivers[seat]];
                if (riichi[seat] && line.op !== 'discard') line.in_riichi = true;
            }
            line.wall_left = wallLeft;
            line.scores = scores && [...scores];
            if (line.type === 'result') {
                line.hands = hands.map(compactTiles);
                line.melds = melds.map(m => [...m]);
                line.doras = doras;
            }
            lines.push(line);
        });
    });
    return {lines, issues};
}

export const toJsonl = lines => lines.map(line => JSON.stringify(line)).join('\n') + '\n';

/** 从 trace 行汇总索引标签。只包含可机械判定的事实，示范意图需人工补充。 */
export function summarizeTrace(lines, detailRule = {}) {
    const meta = lines[0];
    const fans = new Map();
    const endings = new Set();
    const features = new Set();
    let maxHan = 0;
    for (const line of lines) {
        if (line.op === 'discard' && line.riichi) features.add(line.double_riichi ? 'double_riichi' : 'riichi');
        if (line.open_riichi) features.add('open_riichi');
        if (['chi', 'pon', 'open_kan', 'closed_kan', 'added_kan', 'nukidora', 'exchange', 'false_win'].includes(line.op)) features.add(line.op);
        if (line.op === 'win_mid') features.add('multiple_wins_in_round');
        if (line.type !== 'result' && line.op !== 'win_mid') continue;
        if (line.op === 'win' || line.op === 'win_mid') {
            if (line.op === 'win') endings.add(line.wins.length > 1 ? 'multi_ron' : line.wins[0]?.zimo ? 'tsumo' : 'ron');
            for (const win of line.wins) {
                maxHan = Math.max(maxHan, win.yakuman ? 0 : win.han ?? 0);
                if (win.yakuman) features.add('yakuman');
                for (const fan of win.fans) if (!fans.has(fan.id)) fans.set(fan.id, fan.name);
            }
        } else if (line.op === 'exhaustive_draw') endings.add(line.nagashi_mangan ? 'nagashi_mangan' : 'exhaustive_draw');
        else if (line.op === 'abortive_draw') endings.add(`abortive_${line.liuju_type}`);
        else if (line.op === 'kan_payment') endings.add('kan_bust');
    }
    const rules = Object.entries(detailRule ?? {})
        .filter(([, value]) => value !== false && value !== 0 && value !== undefined && value !== null)
        .map(([key]) => key).sort();
    return {
        players: lines.find(line => line.type === 'round')?.players ?? null,
        rounds: meta.rounds,
        mode: meta.mode ?? null,
        rules,
        endings: [...endings].sort(),
        features: [...features].sort(),
        fans: [...fans].sort((a, b) => a[0] - b[0]).map(([id, name]) => ({id, name})),
        max_han: maxHan || null,
        steps: lines.filter(line => line.type === 'step').length,
    };
}

/** 逐行比较两份 trace（忽略 meta 行）。返回共同前缀行数和第一处差异。 */
export function compareTraces(expected, actual) {
    const a = expected.filter(line => line.type !== 'meta');
    const b = actual.filter(line => line.type !== 'meta');
    let index = 0;
    while (index < a.length && index < b.length && JSON.stringify(a[index]) === JSON.stringify(b[index])) index++;
    const equal = index === a.length && index === b.length;
    return {equal, common: index, total: a.length,
        first_difference: equal ? null : {line: index, expected: a[index] ?? null, actual: b[index] ?? null}};
}
