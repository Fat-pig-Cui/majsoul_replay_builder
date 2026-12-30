// SPDX-License-Identifier: MIT
import {validateSchema} from './scene_schema.mjs';
import {standardFanNames} from './fan_names.mjs';
import {modeList, resolveMode} from './scene_modes.mjs';

const tilePattern = /^(?:[0-9][mps]|[1-7]z)$/;
const suits = 'mps';
const kind = tile => tile.replace(/^0/, '5');
const handOrder = (left, right) => 'mpsz'.indexOf(left[1]) - 'mpsz'.indexOf(right[1])
    || Number(kind(left)[0]) - Number(kind(right)[0]);

// 四麻与三麻的牌张预算、牌山长度和离线核心模式。三麻去掉二至八万，赤牌为 0p、0s 各一张。
function copyBudgetFor(players) {
    const counts = new Map();
    const add = (tile, count) => counts.set(tile, count);
    for (const suit of suits) {
        for (let n = 1; n <= 9; n++) {
            if (players === 3 && suit === 'm' && n >= 2 && n <= 8) continue;
            add(n + suit, 4);
        }
        if (suit === 'm') {
            if (players === 4) { add('0m', 1); add('5m', 3); }
        } else {
            add('0' + suit, 1);
            add('5' + suit, 3);
        }
    }
    for (let n = 1; n <= 7; n++) add(n + 'z', 4);
    return counts;
}

const profiles = {
    4: {players: 4, total: 136, live: 69, wall: 83, dead: 14, mode: 1, point: 25000, budget: copyBudgetFor(4)},
    3: {players: 3, total: 108, live: 54, wall: 68, dead: 14, mode: 11, point: 35000, budget: copyBudgetFor(3)},
};
const abortTypes = {nine_terminals: 1, four_winds: 2, four_kans: 3, four_riichi: 4, triple_ron: 5};
// 生成脚本在终局后调用可选探针钩子；离线转换宿主用它采集核心终局状态（听牌、振听、点数、副露）。
const probeLine = "if (typeof __sceneProbe === 'function') __sceneProbe()";
// 规划阶段直接核对的断言键；其余结果断言在 scene_results.mjs 中基于离线核心输出核对。
const planAssertionKeys = ['winner', 'zimo', 'fan_ids', 'riichi_turn', 'win_turn', 'ippatsu', 'winning_tile'];
const resultAssertionKeys = ['fans', 'fans_exact', 'han', 'fu', 'yakuman', 'dora', 'ura_dora', 'aka_dora', 'kita_dora',
    'point_sum', 'point_rong', 'point_zimo_qin', 'point_zimo_xian', 'hand', 'waits', 'tenpai', 'furiten', 'pao_seats',
    'delta_scores', 'scores', 'old_scores', 'melds'];
const assertionKeys = [...planAssertionKeys, ...resultAssertionKeys];
const meldOps = {chi: 3, pon: 3, open_kan: 4, closed_kan: 4, added_kan: 4};
const fanNameToId = new Map(Object.entries(standardFanNames).map(([id, name]) => [name, Number(id)]));

export function validateAssertions(input, path, players) {
    fields(input, assertionKeys, path);
    const assertions = {...input};
    if (assertions.winner !== undefined) integer(assertions.winner, 0, players - 1, path + '.winner');
    for (const key of ['zimo', 'ippatsu', 'fans_exact', 'yakuman'])
        requireScene(assertions[key] === undefined || typeof assertions[key] === 'boolean', 'schema', path + '.' + key, '需要布尔值');
    for (const key of ['riichi_turn', 'win_turn'])
        if (assertions[key] !== undefined) integer(assertions[key], 1, 71, path + '.' + key);
    requireScene(assertions.fan_ids === undefined || (Array.isArray(assertions.fan_ids)
        && assertions.fan_ids.every(id => Number.isInteger(id) && id > 0)),
    'schema', path + '.fan_ids', '需要正整数番种 ID 数组');
    if (assertions.winning_tile !== undefined) tile(assertions.winning_tile, path + '.winning_tile');
    if (assertions.fans !== undefined) {
        requireScene(Array.isArray(assertions.fans) && assertions.fans.length >= 1 && assertions.fans.length <= 32,
            'schema', path + '.fans', '需要 1–32 个番种匹配项');
        assertions.fans.forEach((matcher, index) => {
            const itemPath = `${path}.fans[${index}]`;
            fields(matcher, ['id', 'name', 'val'], itemPath);
            requireScene(matcher.id !== undefined || matcher.name !== undefined, 'schema', itemPath, '需要 id 或 name');
            if (matcher.id !== undefined) integer(matcher.id, 1, 9999, itemPath + '.id');
            if (matcher.name !== undefined) {
                requireScene(typeof matcher.name === 'string' && fanNameToId.has(matcher.name), 'schema', itemPath + '.name',
                    '未知番种名称 ' + matcher.name, {hints: ['使用标准番种中文名，或改用 id']});
                if (matcher.id !== undefined)
                    requireScene(fanNameToId.get(matcher.name) === matcher.id, 'schema', itemPath, '番种名称与 id 不一致');
            }
            if (matcher.val !== undefined) integer(matcher.val, 1, 999, itemPath + '.val');
        });
    }
    for (const key of ['han', 'fu', 'dora', 'ura_dora', 'aka_dora', 'kita_dora', 'point_sum', 'point_rong', 'point_zimo_qin', 'point_zimo_xian'])
        if (assertions[key] !== undefined) integer(assertions[key], 0, 1e9, path + '.' + key);
    for (const key of ['hand', 'waits'])
        if (assertions[key] !== undefined) tiles(assertions[key], path + '.' + key);
    for (const key of ['tenpai', 'furiten', 'pao_seats']) {
        if (assertions[key] === undefined) continue;
        requireScene(Array.isArray(assertions[key]) && assertions[key].length <= players
            && assertions[key].every(seat => Number.isInteger(seat) && seat >= 0 && seat < players)
            && new Set(assertions[key]).size === assertions[key].length,
        'schema', path + '.' + key, '需要互不相同的座位数组');
    }
    for (const key of ['delta_scores', 'scores', 'old_scores']) {
        if (assertions[key] === undefined) continue;
        requireScene(Array.isArray(assertions[key]) && assertions[key].length === players
            && assertions[key].every(value => Number.isInteger(value)),
        'schema', path + '.' + key, `需要 ${players} 个整数`);
    }
    if (assertions.melds !== undefined) {
        requireScene(Array.isArray(assertions.melds) && assertions.melds.length <= 16, 'schema', path + '.melds', '需要至多 16 个副露断言');
        assertions.melds.forEach((item, index) => {
            const itemPath = `${path}.melds[${index}]`;
            fields(item, ['seat', 'op', 'tiles'], itemPath);
            if (item.seat !== undefined) integer(item.seat, 0, players - 1, itemPath + '.seat');
            requireScene(typeof item.op === 'string' && Object.hasOwn(meldOps, item.op), 'schema', itemPath + '.op',
                '未知副露类型', {hints: ['可选: ' + Object.keys(meldOps).join(', ')]});
            requireScene(tiles(item.tiles, itemPath + '.tiles').length === meldOps[item.op], 'schema', itemPath + '.tiles',
                `${item.op} 需要 ${meldOps[item.op]} 张牌`);
        });
    }
    return assertions;
}

const windTiles = new Set(['1z', '2z', '3z', '4z']);
const terminalTiles = /^(?:[19][mps]|[1-7]z)$/;
const callOps = ['chi', 'pon', 'open_kan'];
const kanOps = ['open_kan', 'closed_kan', 'added_kan'];
const kindsFor = players => [
    ...['m', 'p', 's'].flatMap(suit => Array.from({length: 9}, (_, n) => (n + 1) + suit)
        .filter(tile => !(players === 3 && suit === 'm' && Number(tile[0]) >= 2 && Number(tile[0]) <= 8))),
    ...Array.from({length: 7}, (_, n) => (n + 1) + 'z'),
];

export class SceneError extends Error {
    constructor(code, path, message, {source, hints, state} = {}) {
        super(message);
        Object.assign(this, {code, path, source, hints: hints ?? [], state});
    }

    toJSON() {
        const result = {code: this.code, path: this.path, message: this.message};
        if (this.source !== undefined) result.source = this.source;
        result.hints = this.hints;
        if (this.state !== undefined) result.state = this.state;
        return result;
    }
}

function requireScene(condition, code, path, message, extra) {
    if (!condition) throw new SceneError(code, path, message, extra);
}

function fields(value, allowed, path) {
    requireScene(value && typeof value === 'object' && !Array.isArray(value),
        'schema', path, '需要 JSON 对象');
    for (const key of Object.keys(value))
        requireScene(allowed.includes(key), 'schema', path + '.' + key, '未知字段');
}

function integer(value, min, max, path) {
    requireScene(Number.isInteger(value) && value >= min && value <= max,
        'schema', path, `需要 ${min}–${max} 的整数`);
    return value;
}

function tiles(input, path) {
    requireScene(typeof input === 'string', 'schema', path, '需要牌串');
    const compact = input.replace(/\s/g, '');
    requireScene(/^(?:[0-9]+[mps]|[1-7]+z)*$/.test(compact), 'schema', path, '无效牌串');
    return (compact.match(/[0-9]+[mpsz]/g) ?? []).flatMap(group =>
        Array.from(group.slice(0, -1), n => n + group.at(-1)));
}

function tile(input, path) {
    requireScene(typeof input === 'string' && tilePattern.test(input), 'schema', path, '需要单张牌码');
    return input;
}

function shuffle(values, seed) {
    let state = seed >>> 0;
    for (let index = values.length - 1; index > 0; index--) {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        const other = state % (index + 1);
        [values[index], values[other]] = [values[other], values[index]];
    }
    return values;
}

function discardChoice(hand, strategy, safeAgainst) {
    if (strategy === 'tsumogiri') return hand.at(-1);
    const counts = new Map();
    for (const tile of hand) counts.set(kind(tile), (counts.get(kind(tile)) ?? 0) + 1);
    function value(tile) {
        const [number, suit] = kind(tile);
        const rank = Number(number);
        const count = counts.get(kind(tile));
        if (suit === 'z') return (count - 1) * 4;
        return (count - 1) * 4 + Number(tile[0] === '0') * 2
            + (counts.get((rank - 1) + suit) ?? 0) + (counts.get((rank + 1) + suit) ?? 0);
    }
    let candidates = hand;
    if (strategy === 'defense' && safeAgainst.length) {
        const safeCount = tile => safeAgainst.filter(river => river.has(kind(tile))).length;
        const safest = Math.max(...hand.map(safeCount));
        candidates = hand.filter(tile => safeCount(tile) === safest);
    }
    return candidates.reduce((choice, candidate) => value(candidate) < value(choice) ? candidate : choice, candidates.at(-1));
}

// 每个动作允许的字段。未知字段一律按 schema 错误拒绝。
const actionFields = {
    draw: ['op', 'seat', 'tile'],
    discard: ['op', 'seat', 'tile', 'riichi', 'anpai'],
    auto_call: ['op', 'seat'],
    auto_riichi: ['op', 'seat'],
    auto_kan: ['op', 'seat'],
    auto_added_kan: ['op', 'seat'],
    auto_rinshan: ['op', 'seat'],
    auto_chankan: ['op', 'seat'],
    auto_haitei: ['op', 'seat'],
    auto_houtei: ['op', 'seat'],
    auto_pass: ['op', 'seat'],
    auto_win: ['op', 'seat', 'seats'],
    auto_rank: ['op'],
    auto_mute: ['op', 'seat'],
    auto_point_diff: ['op'],
    chi: ['op', 'seat', 'tiles'],
    pon: ['op', 'seat', 'tiles'],
    open_kan: ['op', 'seat', 'tiles'],
    closed_kan: ['op', 'seat', 'tile'],
    added_kan: ['op', 'seat', 'tile'],
    kita: ['op', 'seat', 'tile'],
    fill: ['op', 'seat', 'count'],
    advance: ['op', 'seat', 'count', 'turns', 'until'],
    win: ['op', 'seat', 'seats'],
    abort: ['op', 'type', 'seats'],
    unveil: ['op', 'seat', 'lock'],
    huanpai: ['op', 'type', 'tiles'],
    dingque: ['op', 'gaps'],
    muyu: ['op', 'muyu_seats'],
    exhaustive: ['op', 'seat'],
};

// 校验单个动作的结构与字段类型，返回规范化后的浅拷贝。
function validateAction(action, path, players) {
    requireScene(action && typeof action === 'object' && !Array.isArray(action), 'schema', path, '需要动作对象');
    requireScene(typeof action.op === 'string' && Object.hasOwn(actionFields, action.op),
        'schema', path + '.op', '未知动作');
    const {op} = action;
    fields(action, actionFields[op], path);
    if (action.seat !== undefined) integer(action.seat, 0, players - 1, path + '.seat');
    if (op === 'auto_call' || op === 'auto_riichi' || op === 'auto_kan' || op === 'auto_added_kan'
        || op === 'auto_rinshan' || op === 'auto_chankan' || op === 'auto_haitei' || op === 'auto_houtei'
        || op === 'auto_pass' || op === 'auto_win' || op === 'auto_mute') integer(action.seat, 0, players - 1, path + '.seat');
    if (action.riichi !== undefined)
        requireScene(op === 'discard' && typeof action.riichi === 'boolean',
            'schema', path + '.riichi', '仅切牌动作接受布尔值立直标志');
    if (action.anpai !== undefined)
        requireScene(op === 'discard' && typeof action.anpai === 'boolean',
            'schema', path + '.anpai', '仅切牌动作接受暗牌标志');
    if (action.tile !== undefined) {
        requireScene(['draw', 'discard', 'closed_kan', 'added_kan', 'kita'].includes(op),
            'schema', path + '.tile', '该动作没有牌张参数');
        tile(action.tile, path + '.tile');
    }
    if (op === 'huanpai') {
        requireScene(Array.isArray(action.tiles) && action.tiles.length === 4
            && action.tiles.every(item => typeof item === 'string'),
        'schema', path + '.tiles', '换三张需要四家各一组牌串');
        action.tiles.forEach((item, index) => {
            requireScene(tiles(item, path + '.tiles[' + index + ']').length === 3,
                'schema', path + '.tiles[' + index + ']', '每家需要交出 3 张牌');
        });
        integer(action.type, 0, 2, path + '.type');
    } else if (callOps.includes(op)) {
        integer(action.seat, 0, players - 1, path + '.seat');
        const needed = op === 'open_kan' ? 3 : 2;
        requireScene(tiles(action.tiles, path + '.tiles').length === needed,
            'schema', path + '.tiles', '副露需要指定手牌张');
    } else {
        requireScene(action.tiles === undefined, 'schema', path + '.tiles', '该动作没有副露牌参数');
    }
    if (op === 'closed_kan' || op === 'added_kan') tile(action.tile, path + '.tile');
    if (op === 'advance' && (action.turns !== undefined || action.until !== undefined)) {
        requireScene([action.count, action.turns, action.until].filter(value => value !== undefined).length === 1,
            'schema', path, 'advance 只能指定 count、turns、until 之一');
        if (action.turns !== undefined) {
            integer(action.turns, 1, 99, path + '.turns');
            return {op, count: action.turns * players};
        }
        const until = action.until;
        fields(until, ['seat', 'draw', 'discard', 'turn'], path + '.until');
        requireScene(['draw', 'discard', 'turn'].filter(key => until[key] !== undefined).length === 1,
            'schema', path + '.until', 'until 需要恰好一个 draw、discard 或 turn 条件');
        if (until.seat !== undefined) integer(until.seat, 0, players - 1, path + '.until.seat');
        if (until.draw !== undefined) tile(until.draw, path + '.until.draw');
        if (until.discard !== undefined) tile(until.discard, path + '.until.discard');
        if (until.turn !== undefined) {
            requireScene(until.seat !== undefined, 'schema', path + '.until.seat', 'until.turn 需要 seat');
            integer(until.turn, 1, 71, path + '.until.turn');
        }
        return {op, until: {...until}};
    }
    if (op === 'fill' || op === 'advance') {
        requireScene(action.count !== undefined, 'schema', path + '.count', 'advance 需要次数');
        integer(action.count, 1, 999, path + '.count');
    } else if (action.count !== undefined) {
        requireScene(false, 'schema', path + '.count', '仅 fill 接受次数参数');
    }
    if (action.seats !== undefined) {
        requireScene(['win', 'abort'].includes(op), 'schema', path + '.seats', '该动作没有多座位参数');
        requireScene(Array.isArray(action.seats) && action.seats.length >= 1 && action.seats.length <= players - 1
            && action.seats.every(seat => Number.isInteger(seat) && seat >= 0 && seat < players)
            && new Set(action.seats).size === action.seats.length,
        'schema', path + '.seats', '需要互不相同的座位数组');
    }
    if (op === 'abort') {
        requireScene(typeof action.type === 'string' && Object.hasOwn(abortTypes, action.type),
            'schema', path + '.type', '未知途中流局类型', {hints: ['可选: ' + Object.keys(abortTypes).join(', ')]});
        if (action.type === 'triple_ron')
            requireScene(Array.isArray(action.seats) && action.seats.length === 3,
                'schema', path + '.seats', '三家和了需要三家座位');
    }
    if (op === 'unveil' && action.lock !== undefined)
        requireScene(typeof action.lock === 'boolean', 'schema', path + '.lock', '需要布尔值');
    if (op === 'dingque') {
        requireScene(typeof action.gaps === 'string' && action.gaps.length === 4 && /^[mps]+$/.test(action.gaps),
            'schema', path + '.gaps', '定缺需要四家花色字符串');
    }
    if (op === 'muyu')
        requireScene(typeof action.muyu_seats === 'string' && /^[0-3]*$/.test(action.muyu_seats),
            'schema', path + '.muyu_seats', '龙之目玉需要座位队列字符串');
    return {...action};
}

// 过程约束：声明式、可组合。在每次动作后求值，违反时报告约束路径、触发动作 source 和当前状态快照。
const constraintTypes = ['all', 'any', 'not', 'riichi_before', 'no_win_before', 'river_never', 'hand_never', 'draw_never', 'draw_by', 'discard_by'];

function normalizeConstraint(node, path, players) {
    requireScene(node && typeof node === 'object' && !Array.isArray(node), 'schema', path, '约束需要对象');
    requireScene(typeof node.type === 'string' && constraintTypes.includes(node.type),
        'schema', path + '.type', '未知约束类型', {hints: ['可选: ' + constraintTypes.join(', ')]});
    if (node.type === 'all' || node.type === 'any') {
        fields(node, ['type', 'constraints'], path);
        requireScene(Array.isArray(node.constraints) && node.constraints.length >= 1 && node.constraints.length <= 16,
            'schema', path + '.constraints', '需要 1–16 个子约束');
        return {type: node.type, constraints: node.constraints.map((child, index) =>
            normalizeConstraint(child, `${path}.constraints[${index}]`, players))};
    }
    if (node.type === 'not') {
        fields(node, ['type', 'constraint'], path);
        return {type: 'not', constraint: normalizeConstraint(node.constraint, path + '.constraint', players)};
    }
    if (node.type === 'riichi_before') {
        fields(node, ['type', 'seat', 'turn'], path);
        return {type: 'riichi_before', seat: integer(node.seat, 0, players - 1, path + '.seat'),
            turn: integer(node.turn, 1, 71, path + '.turn')};
    }
    if (node.type === 'no_win_before') {
        fields(node, ['type', 'seat', 'turn'], path);
        return {type: 'no_win_before', ...(node.seat !== undefined ? {seat: integer(node.seat, 0, players - 1, path + '.seat')} : {}),
            turn: integer(node.turn, 1, 71, path + '.turn')};
    }
    if (node.type === 'river_never' || node.type === 'hand_never' || node.type === 'draw_never') {
        fields(node, ['type', 'seat', 'tiles'], path);
        const list = tiles(node.tiles, path + '.tiles');
        requireScene(list.length >= 1 && list.length <= 14, 'schema', path + '.tiles', '需要 1–14 张牌');
        return {type: node.type, ...(node.seat !== undefined ? {seat: integer(node.seat, 0, players - 1, path + '.seat')} : {}),
            tiles: [...new Set(list.map(kind))]};
    }
    fields(node, ['type', 'seat', 'tile', 'turn'], path);
    return {type: node.type, seat: integer(node.seat, 0, players - 1, path + '.seat'),
        tile: kind(tile(node.tile, path + '.tile')), turn: integer(node.turn, 1, 71, path + '.turn')};
}

function constraintLabel(node) {
    if (node.type === 'all' || node.type === 'any') return node.type + '(' + node.constraints.map(constraintLabel).join(', ') + ')';
    if (node.type === 'not') return 'not(' + constraintLabel(node.constraint) + ')';
    const parts = [node.type];
    if (node.seat !== undefined) parts.push('seat=' + node.seat);
    if (node.tiles) parts.push('tiles=' + node.tiles.join(''));
    if (node.tile) parts.push('tile=' + node.tile);
    if (node.turn !== undefined) parts.push('turn=' + node.turn);
    return parts.join(' ');
}

// 返回 {status: 'ok'|'violated'|'pending', index?, path?, message?}。index 为触发动作在 history 中的序号。
function evaluateConstraint(node, S, final) {
    const history = S.history;
    const terminal = S.terminal;
    const pending = {status: 'pending'};
    const ok = {status: 'ok'};
    if (node.type === 'all' || node.type === 'any') {
        const results = node.constraints.map(child => evaluateConstraint(child, S, final));
        if (node.type === 'all') {
            const bad = results.filter(result => result.status === 'violated');
            if (bad.length) return bad.at(-1);
            return results.every(result => result.status === 'ok') ? ok : pending;
        }
        const good = results.find(result => result.status === 'ok');
        if (good) return good;
        if (results.every(result => result.status === 'violated'))
            return results.reduce((latest, result) => (result.index ?? -1) >= (latest.index ?? -1) ? result : latest);
        return pending;
    }
    if (node.type === 'not') {
        const inner = evaluateConstraint(node.constraint, S, final);
        if (inner.status === 'ok') return {...inner, status: 'violated', message: '取反约束被满足: ' + constraintLabel(node.constraint)};
        if (inner.status === 'violated') return {...inner, status: 'ok'};
        return pending;
    }
    const unresolved = () => final && !(S.allowPartial && !terminal);
    if (node.type === 'riichi_before') {
        let late;
        for (const [index, step] of history.entries()) {
            if (step.op !== 'discard' || step.seat !== node.seat) continue;
            if (step.riichi && step.turn <= node.turn)
                return ok;
            if (step.turn >= node.turn && late === undefined)
                late = {index, message: `座位 ${node.seat} 未在第 ${node.turn} 巡前立直（第 ${step.turn} 巡切牌）`};
        }
        if (late) return {...late, status: 'violated'};
        if (terminal || unresolved())
            return {status: 'violated', index: history.length - 1,
                message: `座位 ${node.seat} 未在第 ${node.turn} 巡前立直`};
        return pending;
    }
    if (node.type === 'no_win_before') {
        if (terminal?.op === 'win') {
            const hits = (terminal.wins ?? []).filter(win => (node.seat === undefined || win.seat === node.seat) && win.win_turn < node.turn);
            if (hits.length)
                return {status: 'violated', index: history.length - 1,
                    message: `座位 ${hits[0].seat} 在第 ${hits[0].win_turn} 巡和牌，早于第 ${node.turn} 巡`};
        }
        if (terminal || unresolved()) return ok;
        return pending;
    }
    if (node.type === 'river_never') {
        for (const [index, step] of history.entries()) {
            if (step.op === 'discard' && (node.seat === undefined || step.seat === node.seat) && node.tiles.includes(kind(step.tile)))
                return {status: 'violated', index, message: `座位 ${step.seat} 牌河出现禁止的 ${step.tile}`};
        }
        return ok;
    }
    if (node.type === 'draw_never') {
        for (const [index, step] of history.entries()) {
            if (step.op === 'draw' && (node.seat === undefined || step.seat === node.seat) && node.tiles.includes(kind(step.tile)))
                return {status: 'violated', index, message: `座位 ${step.seat} 摸到禁止的 ${step.tile}`};
        }
        return ok;
    }
    if (node.type === 'hand_never') {
        for (const [seat, seen] of S.seenHand.entries()) {
            if (node.seat !== undefined && node.seat !== seat) continue;
            for (const value of node.tiles) {
                const hit = seen.get(value);
                if (hit) return {status: 'violated', index: hit.index, path: hit.path,
                    message: `座位 ${seat} 手牌出现禁止的 ${value}`};
            }
        }
        return ok;
    }
    if (node.type === 'draw_by' || node.type === 'discard_by') {
        const op = node.type === 'draw_by' ? 'draw' : 'discard';
        let passed;
        for (const [index, step] of history.entries()) {
            if (step.op !== op || step.seat !== node.seat) continue;
            if (kind(step.tile) === node.tile && step.turn <= node.turn) return ok;
            if (step.turn > node.turn && passed === undefined) passed = index;
        }
        if (passed !== undefined || terminal || unresolved())
            return {status: 'violated', index: passed ?? history.length - 1,
                message: `座位 ${node.seat} 未在第 ${node.turn} 巡前${op === 'draw' ? '摸到' : '打出'} ${node.tile}`};
        return pending;
    }
    throw new Error('未知约束类型 ' + node.type);
}

function recordSeenHand(S, index, path) {
    if (!S.seenHand) return;
    for (const [seat, hand] of S.hands.entries()) {
        const seen = S.seenHand[seat];
        for (const entry of hand) {
            const value = kind(entry.tile);
            if (!seen.has(value)) seen.set(value, {index, path});
        }
    }
}

// 在每次动作（或 fill/advance 内部每一步）之后调用；同步 historyPaths 并累积已出现手牌。
function runConstraints(S, path) {
    if (!S.constraints?.length) return;
    while (S.historyPaths.length < S.history.length) S.historyPaths.push(path);
    recordSeenHand(S, S.history.length - 1, path);
    for (const [index, node] of S.constraints.entries()) {
        const result = evaluateConstraint(node, S, false);
        if (result.status === 'violated') throwConstraint(S, index, node, result, path);
    }
}

function throwConstraint(S, index, node, result, fallbackPath) {
    const source = result.path ?? (result.index >= 0 && result.index < S.historyPaths.length
        ? S.historyPaths[result.index] : (result.index < 0 ? '$.hands' : fallbackPath));
    throw new SceneError('constraint', `$.constraints[${index}]`, '过程约束违反: ' + (result.message ?? constraintLabel(node)), {
        source, state: snapshotState(S),
        hints: ['约束: ' + constraintLabel(node), `触发动作: ${source}`],
    });
}

function checkConstraintsFinal(S) {
    if (!S.constraints?.length) return;
    for (const [index, node] of S.constraints.entries()) {
        const result = evaluateConstraint(node, S, true);
        if (result.status === 'violated') throwConstraint(S, index, node, result, S.lastPath);
    }
}

function snapshotState(S) {
    return {
        seat: S.seat,
        phase: S.terminal ? 'finished' : S.phase,
        players: S.players,
        hand: S.hands.map(hand => hand.map(entry => entry.tile)),
        rivers: S.rivers.map(river => river.map(entry => entry.tile)),
        melds: S.melds.map(list => list.map(meld => ({op: meld.op, tiles: meld.tiles.map(entry => entry.tile)}))),
        kita: S.kita.map(list => list.map(entry => entry.tile)),
        wall_remaining: S.wall.slice(S.draws, S.wall.length - S.replacementDraws),
        wall_remaining_count: S.wall.length - S.draws - S.replacementDraws,
        draws: S.draws,
        replacement_draws: S.replacementDraws,
        scores: [...S.scores],
        riichi_sticks: S.riichiSticks,
        last_action: S.lastPath,
    };
}

function fail(S, code, path, message, extra = {}) {
    throw new SceneError(code, path, message, {...extra, state: snapshotState(S)});
}

function handCodes(S, seat) {
    return S.hands[seat].map(entry => entry.tile);
}

// 活牌山剩余可摸牌数（含尚未摸出的岭上牌之外的活牌）。
function liveRemaining(S) {
    return S.liveWall - S.draws - S.replacementDraws;
}

function sortHand(S, seat) {
    S.hands[seat].sort((left, right) => handOrder(left.tile, right.tile));
}

function takeEntity(S, seat, value, path, message = '手牌中没有指定牌 ') {
    const index = S.hands[seat].map(entry => entry.tile).lastIndexOf(value);
    if (index < 0) fail(S, 'state', path, message + value, {source: `$.hands[${seat}]`,
        hints: ['检查该座位起手牌或之前的摸牌约束']});
    return S.hands[seat].splice(index, 1)[0];
}

function doraIndicatorPositions(players) {
    const positions = [];
    for (let i = 0; i < 5; i++) {
        positions.push(21 - 4 * players + 2 * i, 22 - 4 * players + 2 * i);
    }
    return positions;
}

// 继续构造时按需把尚未观察到的同种牌换到指定摸牌位置，保持牌张守恒。
function trySwapWall(S, pos, wanted, replacement) {
    if (S.fixed[pos]) return false;
    const indicators = new Set(doraIndicatorPositions(S.players).map(offset => S.wall.length - offset));
    const candidates = [];
    if (!replacement) {
        for (let index = S.draws; index < S.liveWall - S.replacementDraws; index++)
            if (index !== pos && !S.fixed[index]) candidates.push(index);
    } else {
        for (let index = S.wall.length - S.dead; index <= S.wall.length - 1 - S.replacementDraws; index++)
            if (index !== pos && index >= S.wall.length - 1 - S.replacementDraws && !S.fixed[index] && !indicators.has(index))
                candidates.push(index);
    }
    const other = candidates.find(index => S.wall[index] === wanted);
    if (other === undefined) return false;
    [S.wall[pos], S.wall[other]] = [S.wall[other], S.wall[pos]];
    [S.wallIds[pos], S.wallIds[other]] = [S.wallIds[other], S.wallIds[pos]];
    return true;
}

function engineDraw(S, action, path) {
    if (S.phase !== 'draw') fail(S, 'state', path, '当前无法摸牌', {source: S.lastPath, hints: ['在 draw 前补一个 discard']});
    const seat = S.seat;
    const replacement = Boolean(S.pendingReplacement);
    if (replacement) {
        if (S.replacementDraws >= S.dead || S.draws + S.replacementDraws >= S.liveWall)
            fail(S, 'state', path, '活牌山已用尽', {source: S.lastPath});
    } else if (S.draws + S.replacementDraws >= S.liveWall) {
        fail(S, 'state', path, '活牌山已用尽', {source: S.lastPath});
    }
    const pos = replacement ? S.wall.length - 1 - S.replacementDraws : S.draws;
    let value = S.wall[pos];
    if (action.tile && action.tile !== value) {
        if (!trySwapWall(S, pos, action.tile, replacement)) {
            const source = replacement ? '$.wall.tail' : (S.sources[pos] ?? '$.wall');
            fail(S, 'tile_conflict', path + '.tile', replacement ? '指定岭上牌与牌山尾冲突' : '指定摸牌与已有约束冲突', {
                source,
                hints: [`第 ${pos} 个牌山位置当前为 ${value}，没有可交换的同种未观察牌`,
                    '删除该牌张约束，或调整 wall.head / wall.tail'],
            });
        }
        value = S.wall[pos];
    }
    if (replacement) {
        S.replacementDraws++;
        S.pendingReplacement = false;
    } else {
        S.draws++;
    }
    const entity = {id: S.wallIds[pos], tile: value};
    S.hands[seat].push(entity);
    S.turns[seat]++;
    S.lastDraw = {seat, id: entity.id, tile: value};
    S.lastDiscard = null;
    S.kanTile = null;
    S.phase = 'discard';
    S.lines.push(`mopai(${seat})`);
    const step = S.history.length;
    S.history.push({op: 'draw', seat, tile: value, tile_id: entity.id, turn: S.turns[seat], replacement});
    S.flow.push({step, op: 'draw', tile_id: entity.id, tile: value,
        from: {zone: replacement ? 'dead_wall' : 'wall', index: pos}, to: {zone: 'hand', seat}});
    S.lastPath = path;
}

function engineDiscard(S, action, path) {
    if (S.phase !== 'discard' || S.pendingReplacement) fail(S, 'state', path, '当前无法切牌', {source: S.lastPath, hints: ['在 discard 前补一个 draw']});
    const seat = S.seat;
    const hand = S.hands[seat];
    const codes = hand.map(entry => entry.tile);
    const forced = S.locked[seat] || S.declarations[seat] !== null;
    const safeAgainst = S.rivers.map((river, index) => ({index, kinds: new Set(river.map(entry => kind(entry.tile)))}))
        .filter(item => item.index !== seat && S.declarations[item.index] !== null).map(item => item.kinds);
    const choice = action.tile ?? discardChoice(codes, forced ? 'tsumogiri' : S.strategies[seat], safeAgainst);
    const index = codes.lastIndexOf(choice);
    if (index < 0) fail(S, 'state', path, '手牌中没有指定切牌 ' + choice, {source: `$.hands[${seat}]`,
        hints: ['检查该座位起手牌或之前的摸牌约束']});
    const riichi = Boolean(action.riichi);
    const anpai = Boolean(action.anpai);
    if (S.declarations[seat] !== null && (index !== hand.length - 1 || riichi || anpai))
        fail(S, 'state', path, '立直后只能摸切', {source: `$.declarations[${seat}]`,
            hints: ['立直后自动切牌固定为摸切，删除 tile、riichi 和 anpai']});
    if (anpai && !S.rules.reveal_discard)
        fail(S, 'state', path, '暗牌需要 rules.reveal_discard 开启', {source: '$.rules', hints: ['删除 anpai，或在 rules 中设置 reveal_discard: true']});
    if (riichi && anpai) fail(S, 'state', path, '立直与暗牌不能同时使用', {source: path});
    const implicit = S.history.at(-1)?.op === 'draw' && S.history.at(-1).seat === seat && index === hand.length - 1;
    const [entity] = hand.splice(index, 1);
    if (!implicit) sortHand(S, seat);
    if (anpai) {
        S.scores[seat] -= 1000;
        S.riichiSticks++;
    }
    if (riichi) {
        if (!S.melds[seat].every(meld => meld.op === 'closed_kan'))
            fail(S, 'state', path, '立直需要门清和足够的剩余牌', {source: `$.melds[${seat}]`, hints: ['删除该座位的吃碰明杠动作']});
        if (S.draws + S.replacementDraws > S.liveWall - 4)
            fail(S, 'state', path, '立直需要门清和足够的剩余牌', {source: '$.wall', hints: ['活牌山剩余不足 4 张，无法立直']});
        if (S.scores[seat] < 1000)
            fail(S, 'state', path, '立直需要门清和足够的剩余牌', {source: '$.rules', hints: ['该座位点数不足 1000']});
    }
    const line = implicit && !anpai
        ? `qiepai(${seat},${riichi})`
        : `qiepai(${seat},${JSON.stringify(choice)},${riichi}${anpai ? ",'anpai'" : ''})`;
    S.lines.push(line);
    if (riichi) {
        S.lines.push(`if (!calcTingpai(${seat}).length) throw new Error('立直后手牌未听牌')`);
        S.lines.push(`const __riichi_waits_${seat} = calcTingpai(${seat}).map(t => t.tile).sort().join(',')`);
        S.scores[seat] -= 1000;
        S.riichiSticks++;
    }
    const discardTurn = S.turns[seat] + Number(seat === S.dealer);
    if (riichi) S.declarations[seat] = {turn: discardTurn, index: S.history.length};
    S.rivers[seat].push({id: entity.id, tile: choice, riichi, anpai, hidden: anpai, called: false});
    S.lastDiscard = {seat, tile: choice, id: entity.id, riverIndex: S.rivers[seat].length - 1, anpai, hidden: anpai, called: false};
    S.lastDraw = null;
    const step = S.history.length;
    S.history.push({op: 'discard', seat, tile: choice, tile_id: entity.id, riichi, anpai, turn: discardTurn, moqie: implicit});
    S.flow.push({step, op: 'discard', tile_id: entity.id, tile: choice,
        from: {zone: 'hand', seat}, to: {zone: 'river', seat, index: S.lastDiscard.riverIndex}});
    S.seat = (seat + 1) % S.players;
    S.phase = 'draw';
    S.lastPath = path;
}

function engineCall(S, action, path) {
    const {op} = action;
    const caller = action.seat;
    const last = S.lastDiscard;
    if (!(S.phase === 'draw' && !S.pendingReplacement && last && caller !== last.seat
        && S.declarations[caller] === null && S.draws + S.replacementDraws < S.liveWall))
        fail(S, 'state', path, '当前无法副露', {source: S.lastPath, hints: ['副露需要上一张舍牌、门清状态和足够的牌山']});
    if (last.hidden) fail(S, 'state', path, '暗牌需要先开牌才能副露', {source: S.lastPath, hints: ['先添加 unveil 动作']});
    if (op === 'open_kan' && S.rules.zhanxing && liveRemaining(S) <= 3)
        fail(S, 'state', path, '占星之战牌山剩余三张及以下不能开杠', {source: '$.rules.zhanxing', hints: ['占星按实际牌山剩余张数限制开杠']});
    const taken = tiles(action.tiles, path + '.tiles');
    const groupKinds = [...taken, last.tile].map(kind).sort();
    if (op === 'chi') {
        if (S.players !== 4) fail(S, 'state', path, '三麻不能吃牌', {source: '$.players'});
        if (!(caller === S.seat && groupKinds[0][1] !== 'z'
            && groupKinds.every(value => value[1] === groupKinds[0][1])
            && Number(groupKinds[2][0]) - Number(groupKinds[1][0]) === 1
            && Number(groupKinds[1][0]) - Number(groupKinds[0][0]) === 1))
            fail(S, 'state', path, '吃牌需要上家舍牌组成同花色顺子', {source: `$.hands[${caller}]`});
    } else if (!groupKinds.every(value => value === groupKinds[0])) {
        fail(S, 'state', path, '碰杠需要同种牌', {source: `$.hands[${caller}]`});
    }
    const takenEntities = taken.map(value => takeEntity(S, caller, value, path, '手牌中没有指定副露牌 '));
    const river = S.rivers[last.seat][last.riverIndex];
    river.called = true;
    const discardEntity = {id: last.id, tile: last.tile};
    S.lines.push(`mingpai(${caller},${JSON.stringify(taken.join(''))})`);
    const group = [...takenEntities, discardEntity];
    S.melds[caller].push({op, tiles: group, from: last.seat, called_id: last.id});
    const step = S.history.length;
    S.history.push({op, seat: caller, tiles: group.map(entry => entry.tile), tile_ids: group.map(entry => entry.id), from: last.seat, called_tile: last.tile});
    for (const entity of takenEntities)
        S.flow.push({step, op, tile_id: entity.id, tile: entity.tile, from: {zone: 'hand', seat: caller}, to: {zone: 'meld', seat: caller}});
    S.flow.push({step, op, tile_id: discardEntity.id, tile: discardEntity.tile,
        from: {zone: 'river', seat: last.seat, index: last.riverIndex}, to: {zone: 'meld', seat: caller}});
    S.seat = caller;
    S.phase = op === 'open_kan' ? 'draw' : 'discard';
    if (op === 'open_kan') {
        S.pendingReplacement = true;
        S.kanCount++;
        S.kanSeats.push(caller);
        S.kanTile = null;
    }
    S.lastCall = step;
    S.lastDiscard = undefined;
    S.lastDraw = null;
    S.lastPath = path;
}

function automaticCall(S, seat, path) {
    const last = S.lastDiscard;
    const hand = handCodes(S, seat);
    const same = hand.filter(value => kind(value) === kind(last.tile));
    if (same.length >= 3) return {op: 'open_kan', seat, tiles: same.slice(0, 3).join('')};
    if (same.length >= 2) return {op: 'pon', seat, tiles: same.slice(0, 2).join('')};
    if (S.players === 4 && seat === (last.seat + 1) % S.players && last.tile[1] !== 'z') {
        const rank = Number(kind(last.tile)[0]);
        const suit = last.tile[1];
        for (const [left, right] of [[rank - 2, rank - 1], [rank - 1, rank + 1], [rank + 1, rank + 2]]) {
            if (left < 1 || right > 9) continue;
            const first = hand.find(value => kind(value) === left + suit);
            const second = hand.find(value => kind(value) === right + suit && value !== first);
            if (first && second) return {op: 'chi', seat, tiles: first + second};
        }
    }
    fail(S, 'state', path, `座位 ${seat} 没有可自动副露的动作`, {source: S.lastPath,
        hints: ['改用显式 chi、pon 或 open_kan，并提供具体牌张']});
}

function engineAutoCall(S, action, path) {
    if (!(S.phase === 'draw' && !S.pendingReplacement && S.lastDiscard && !S.lastDiscard.hidden))
        fail(S, 'state', path, '自动副露需要上一张公开舍牌', {source: S.lastPath});
    engineCall(S, automaticCall(S, action.seat, path), path);
}

function engineAutoRiichi(S, action, path) {
    if (S.phase !== 'discard' || S.seat !== action.seat)
        fail(S, 'state', path, '自动立直需要当前座位处于切牌阶段', {source: S.lastPath});
    engineDiscard(S, {seat: action.seat, riichi: true}, path);
}

function engineAutoKan(S, action, path) {
    if (S.phase !== 'discard' || S.seat !== action.seat)
        fail(S, 'state', path, '自动暗杠需要当前座位处于切牌阶段', {source: S.lastPath});
    const hand = handCodes(S, action.seat);
    const tile = [...new Set(hand.map(kind))].find(value => hand.filter(item => kind(item) === value).length >= 4);
    if (tile === undefined)
        fail(S, 'state', path, `座位 ${action.seat} 没有可自动暗杠的牌`, {source: `$.hands[${action.seat}]`});
    engineSelfKan(S, {op: 'closed_kan', seat: action.seat, tile}, path);
}

function engineAutoAddedKan(S, action, path) {
    if (S.phase !== 'discard' || S.seat !== action.seat)
        fail(S, 'state', path, '自动加杠需要当前座位处于切牌阶段', {source: S.lastPath});
    const hand = handCodes(S, action.seat);
    const tile = S.melds[action.seat].map(meld => meld.op === 'pon'
        ? hand.find(value => kind(value) === kind(meld.tiles[0].tile)) : undefined).find(Boolean);
    if (tile === undefined || !hand.some(value => kind(value) === kind(tile)))
        fail(S, 'state', path, `座位 ${action.seat} 没有可自动加杠的副露`, {source: `$.melds[${action.seat}]`});
    engineSelfKan(S, {op: 'added_kan', seat: action.seat, tile}, path);
}

function engineAutoRinshan(S, action, path) {
    if (!(S.phase === 'draw' && S.pendingReplacement && S.seat === action.seat))
        fail(S, 'state', path, '岭上和需要等待杠后补摸', {source: S.lastPath});
    engineDraw(S, {}, path);
    engineWin(S, {seat: action.seat}, path);
}

function engineAutoChankan(S, action, path) {
    if (!(S.phase === 'draw' && S.pendingReplacement && S.kanTile))
        fail(S, 'state', path, '抢杠和需要等待加杠后的和牌窗口', {source: S.lastPath});
    engineWin(S, {seat: action.seat}, path);
}

function advanceToLastDraw(S, path) {
    if (S.phase === 'discard') engineDiscard(S, {}, path);
    while (S.draws + S.replacementDraws < S.liveWall - 1) {
        engineDraw(S, {}, path);
        engineDiscard(S, {}, path);
    }
    engineDraw(S, {}, path);
}

function engineAutoHaitei(S, action, path) {
    advanceToLastDraw(S, path);
    engineWin(S, {seat: action.seat}, path);
}

function engineAutoHoutei(S, action, path) {
    advanceToLastDraw(S, path);
    engineDiscard(S, {}, path);
    engineWin(S, {seat: action.seat}, path);
}

function engineAutoPass(S, action, path) {
    if (S.terminal) fail(S, 'state', path, '终局后不能弃和', {source: S.lastPath});
    S.lines.push(`// auto_pass(${action.seat})`);
    S.lastPath = path;
}

function engineAutoWin(S, action, path) {
    engineWin(S, action.seats ? {seats: action.seats} : {seat: action.seat}, path);
}

function engineAutoRank(S, path) {
    S.final = {ranking: S.scores.map((score, seat) => ({score, seat}))
        .sort((left, right) => right.score - left.score || left.seat - right.seat)
        .map(item => item.seat)};
    S.lines.push('// auto_rank');
    S.lastPath = path;
}

function engineAutoMute(S, action, path) {
    if (S.terminal) fail(S, 'state', path, '终局后不能声明默听', {source: S.lastPath});
    S.lines.push(`// auto_mute(${action.seat})`);
    S.lastPath = path;
}

function engineAutoPointDiff(S, path) {
    S.final = {...(S.final ?? {}), points: [...S.scores]};
    S.lines.push('// auto_point_diff');
    S.lastPath = path;
}

function engineSelfKan(S, action, path) {
    const {op} = action;
    const seat = S.seat;
    if (S.phase !== 'discard' || S.pendingReplacement) fail(S, 'state', path, '当前无法开杠', {source: S.lastPath});
    if (S.draws + S.replacementDraws >= S.liveWall) fail(S, 'state', path, '当前无法开杠', {hints: ['活牌山已用尽']});
    if (S.rules.zhanxing && liveRemaining(S) <= 3)
        fail(S, 'state', path, '占星之战牌山剩余三张及以下不能开杠', {source: '$.rules.zhanxing', hints: ['占星按实际牌山剩余张数限制开杠']});
    if (S.kanCount >= 4) fail(S, 'state', path, '不能继续开杠', {source: S.lastPath, hints: ['单局最多四次杠']});
    const value = action.tile;
    const declared = S.declarations[seat] !== null;
    if (declared) {
        if (op !== 'closed_kan') fail(S, 'state', path, '立直后只能暗杠', {source: `$.declarations[${seat}]`});
        if (!S.lastDraw || S.lastDraw.seat !== seat || kind(S.lastDraw.tile) !== kind(value))
            fail(S, 'state', path, '立直后只能暗杠刚摸到的牌', {source: `$.declarations[${seat}]`,
                hints: ['立直后暗杠的牌必须是本次摸到的牌']});
    }
    let entity;
    if (op === 'closed_kan') {
        const hand = S.hands[seat];
        const group = hand.filter(entry => kind(entry.tile) === kind(value));
        if (!(group.length === 4 && group.some(entry => entry.tile === value)))
            fail(S, 'state', path, '暗杠需要四张同种牌', {source: `$.hands[${seat}]`});
        const ids = new Set(group.map(entry => entry.id));
        S.hands[seat] = hand.filter(entry => !ids.has(entry.id));
        S.melds[seat].push({op, tiles: group});
        entity = group.find(entry => entry.tile === value);
        sortHand(S, seat);
        S.lines.push(`zimingpai(${seat},${JSON.stringify(value)},'angang')`);
        if (declared)
            S.lines.push(`if (calcTingpai(${seat}).map(t => t.tile).sort().join(',') !== __riichi_waits_${seat}) throw new Error('立直后暗杠改变了听牌')`);
    } else {
        const meld = S.melds[seat].find(candidate => candidate.op === 'pon' && kind(candidate.tiles[0].tile) === kind(value));
        if (!meld) fail(S, 'state', path, '加杠需要相应的已碰副露', {source: `$.melds[${seat}]`});
        entity = takeEntity(S, seat, value, path, '手牌中没有指定牌 ');
        meld.op = 'added_kan';
        meld.tiles.push(entity);
        sortHand(S, seat);
        S.lines.push(`zimingpai(${seat},${JSON.stringify(value)},'jiagang')`);
    }
    const step = S.history.length;
    S.history.push({op, seat, tile: value, tile_id: entity.id});
    S.flow.push({step, op, tile_id: entity.id, tile: value, from: {zone: 'hand', seat}, to: {zone: 'meld', seat}});
    S.pendingReplacement = true;
    S.kanCount++;
    S.kanSeats.push(seat);
    S.kanTile = {seat, tile: value, id: entity.id};
    S.phase = 'draw';
    S.lastCall = step;
    S.lastDiscard = undefined;
    S.lastDraw = null;
    S.lastPath = path;
}

function engineKita(S, action, path) {
    if (S.players !== 3) fail(S, 'state', path, '拔北仅在三麻可用', {source: '$.players'});
    const seat = S.seat;
    if (S.phase !== 'discard' || S.pendingReplacement) fail(S, 'state', path, '当前无法拔北', {source: S.lastPath});
    if (S.nukiCount >= 4) fail(S, 'state', path, '不能继续拔北', {source: S.lastPath, hints: ['北只有四张']});
    if (S.draws + S.replacementDraws >= S.liveWall) fail(S, 'state', path, '当前无法拔北', {source: '$.wall', hints: ['活牌山已用尽']});
    const value = action.tile ?? '4z';
    if (value !== '4z') fail(S, 'state', path, '拔北只能拔出北风', {source: path + '.tile', hints: ['tile 省略或填 4z']});
    const declared = S.declarations[seat] !== null;
    if (declared && (!S.lastDraw || S.lastDraw.seat !== seat || S.lastDraw.tile !== '4z'))
        fail(S, 'state', path, '立直后只能拔出刚摸到的北', {source: `$.declarations[${seat}]`});
    const entity = takeEntity(S, seat, '4z', path, '手牌中没有北风 ');
    S.kita[seat].push(entity);
    sortHand(S, seat);
    S.lines.push(`zimingpai(${seat},'4z','babei')`);
    const step = S.history.length;
    S.history.push({op: 'kita', seat, tile: '4z', tile_id: entity.id});
    S.flow.push({step, op: 'kita', tile_id: entity.id, tile: '4z', from: {zone: 'hand', seat}, to: {zone: 'kita', seat}});
    S.pendingReplacement = true;
    S.nukiCount++;
    S.phase = 'draw';
    S.lastCall = step;
    S.lastDiscard = undefined;
    S.lastDraw = null;
    S.lastPath = path;
}

function engineWin(S, action, path) {
    const zimo = S.phase === 'discard' && !S.pendingReplacement;
    let source;
    let seats;
    if (zimo) {
        const winner = action.seat ?? S.seat;
        if (winner !== S.seat || (action.seats && action.seats.length !== 1))
            fail(S, 'state', path, '和牌座位与当前摸切状态冲突', {source: S.lastPath});
        seats = [winner];
    } else {
        const last = S.history.at(-1);
        if (S.lastDiscard)
            source = {seat: S.lastDiscard.seat, tile: S.lastDiscard.tile, id: S.lastDiscard.id, kind: 'discard'};
        else if (S.kanTile && last?.op === 'added_kan')
            source = {seat: S.kanTile.seat, tile: S.kanTile.tile, id: S.kanTile.id, kind: 'chankan'};
        if (!source) fail(S, 'state', path, '荣和需要舍牌或加杠及显式和牌座位', {source: S.lastPath});
        if (S.lastDiscard?.hidden) fail(S, 'state', path, '暗牌需要先开牌才能荣和', {source: S.lastPath});
        seats = action.seats ?? (action.seat !== undefined ? [action.seat] : undefined);
        if (!seats || !seats.length) fail(S, 'state', path, '荣和需要舍牌或加杠及显式和牌座位', {hints: ['添加 seat 或 seats']});
        if (seats.includes(source.seat)) fail(S, 'state', path, '和牌座位与当前摸切状态冲突', {source: S.lastPath});
        if (seats.length > 1) {
            if (S.rules.have_toutiao || S.rules.jiuchao_mode)
                fail(S, 'state', path, '头跳规则只能单家和牌', {source: '$.rules', hints: ['只保留座位顺序最先的和牌者']});
            if (seats.length >= 3 && S.rules.have_sanjiahele)
                fail(S, 'state', path, '三家和了规则下三家和为途中流局', {source: '$.rules', hints: ['改用 abort type: "triple_ron"']});
        }
        seats = [...seats].sort((left, right) =>
            ((left - source.seat - 1 + S.players) % S.players) - ((right - source.seat - 1 + S.players) % S.players));
    }
    const wins = seats.map(seat => {
        const declaration = S.declarations[seat];
        const winTurn = S.turns[seat] + Number(seat === S.dealer);
        return {seat, zimo, winning_tile: zimo ? (S.lastDraw?.tile ?? handCodes(S, seat).at(-1)) : source.tile,
            riichi_turn: declaration?.turn ?? null, win_turn: winTurn,
            ippatsu: Boolean(declaration && declaration.index > S.lastCall
                && (zimo ? winTurn === declaration.turn + 1 : winTurn === declaration.turn))};
    });
    S.lines.push(seats.length === 1 ? `hupai(${seats[0]})` : `hupai([${seats.join(',')}])`);
    S.lines.push(probeLine);
    const step = S.history.length;
    S.history.push({op: 'win', seat: seats[0], seats, zimo});
    const tile = wins[0].winning_tile;
    if (zimo) {
        S.flow.push({step, op: 'win', tile_id: S.lastDraw?.id, tile, from: {zone: 'hand', seat: seats[0]}, to: {zone: 'win', seat: seats[0]}});
    } else {
        for (const seat of seats)
            S.flow.push({step, op: 'win', tile_id: source.id, tile, from: {zone: source.kind === 'chankan' ? 'meld' : 'river', seat: source.seat}, to: {zone: 'win', seat}});
    }
    S.terminal = {op: 'win', winner: wins[0].seat, winners: seats, zimo, winning_tile: wins[0].winning_tile,
        riichi_turn: wins[0].riichi_turn, win_turn: wins[0].win_turn, ippatsu: wins[0].ippatsu, wins};
    S.terminalPath = path;
    S.lastPath = path;
}

function engineAbort(S, action, path) {
    const {type} = action;
    const seat = S.seat;
    const historyOps = S.history.map(step => step.op);
    const discardCount = S.rivers.reduce((sum, river) => sum + river.length, 0);
    if (type === 'nine_terminals') {
        const distinct = new Set(handCodes(S, seat).filter(value => terminalTiles.test(kind(value))).map(kind));
        if (!(S.phase === 'discard' && !S.pendingReplacement && S.declarations[seat] === null
            && S.melds.every(list => list.length === 0) && S.kanCount === 0 && S.nukiCount === 0
            && discardCount === 0 && handCodes(S, seat).length === 14 && distinct.size >= 9))
            fail(S, 'state', path, '九种九牌需要第一巡未鸣牌且持有至少九种幺九牌', {source: S.lastPath});
    } else if (type === 'four_winds') {
        if (S.players !== 4) fail(S, 'state', path, '四风连打仅限四麻', {source: '$.players'});
        const firsts = S.rivers.map(river => river[0]?.tile);
        if (!(S.phase === 'draw' && S.lastDiscard && discardCount === 4
            && S.melds.every(list => list.length === 0) && S.kanCount === 0
            && firsts.every(value => value !== undefined && kind(value) === kind(firsts[0]) && windTiles.has(kind(value)))))
            fail(S, 'state', path, '四风连打需要四家首打同一风牌且未鸣牌', {source: S.lastPath});
    } else if (type === 'four_kans') {
        const afterReplacement = S.phase === 'discard' && S.history.at(-1)?.op === 'draw' && S.history.at(-1)?.replacement;
        const afterDiscard = S.phase === 'draw' && S.lastDiscard;
        if (!(S.kanCount === 4 && new Set(S.kanSeats).size >= 2 && (afterReplacement || afterDiscard)))
            fail(S, 'state', path, '四杠散了需要两家以上共四次杠，且在第四次杠的补摸之后', {source: S.lastPath});
    } else if (type === 'four_riichi') {
        if (S.players !== 4) fail(S, 'state', path, '四家立直仅限四麻', {source: '$.players'});
        const last = S.history.at(-1);
        if (!(S.phase === 'draw' && last?.op === 'discard' && last.riichi && S.declarations.every(Boolean)))
            fail(S, 'state', path, '四家立直需要第四家刚立直', {source: S.lastPath});
    } else if (type === 'triple_ron') {
        if (!S.rules.have_sanjiahele) fail(S, 'state', path, '三家和了流局需要 rules.have_sanjiahele 开启', {source: '$.rules'});
        if (!(S.phase === 'draw' && S.lastDiscard && !S.lastDiscard.hidden))
            fail(S, 'state', path, '三家和了需要上一张可荣和的舍牌', {source: S.lastPath});
        const seats = action.seats ?? [];
        if (seats.includes(S.lastDiscard.seat)) fail(S, 'state', path, '三家和了的座位不能包含放铳家', {source: S.lastPath});
        const tile = S.lastDiscard.tile;
        for (const ronSeat of seats)
            S.lines.push(`if (!calcHupai([...player_tiles[${ronSeat}], ${JSON.stringify(tile)}])) throw new Error('三家和了需要三家都能荣和')`);
    }
    S.lines.push(`liuju(${abortTypes[type]})`);
    S.lines.push(probeLine);
    S.history.push({op: 'abort', type, seats: action.seats});
    S.terminal = {op: 'abort', type, ...(action.seats ? {seats: action.seats} : {})};
    S.terminalPath = path;
    S.lastPath = path;
}

function engineUnveil(S, action, path) {
    if (!S.rules.reveal_discard) fail(S, 'state', path, '开牌需要 rules.reveal_discard 开启', {source: '$.rules'});
    const seat = action.seat;
    const last = S.lastDiscard;
    if (!(seat !== undefined && S.lastDiscard && last.hidden && S.history.at(-1)?.op === 'discard' && S.history.at(-1).anpai))
        fail(S, 'state', path, '开牌需要紧接在其他座位暗牌之后', {source: S.lastPath});
    if (seat === last.seat) fail(S, 'state', path, '暗牌玩家不能自己开牌', {source: S.lastPath});
    const lock = Boolean(action.lock);
    S.lines.push(lock ? `kaipaiLock(${seat})` : `kaipai(${seat})`);
    S.rivers[last.seat][last.riverIndex].hidden = false;
    last.hidden = false;
    S.scores[seat] -= 2000;
    S.riichiSticks += 2;
    if (lock) {
        S.scores[last.seat] -= 4000;
        S.riichiSticks += 4;
        S.locked[last.seat] = true;
    }
    S.history.push({op: 'unveil', seat, lock});
    S.lastPath = path;
}

function engineHuanpai(S, action, path) {
    if (S.players !== 4) fail(S, 'state', path, '换三张仅限四麻', {source: '$.players'});
    if (!S.history.every(step => step.op === 'huanpai' || step.op === 'dingque') || S.phase !== 'discard')
        fail(S, 'state', path, '换三张只能在小局开始时进行', {source: S.lastPath});
    const outgoing = action.tiles.map((item, seat) => tiles(item, path + '.tiles[' + seat + ']'));
    const taken = outgoing.map((values, seat) => values.map(value => takeEntity(S, seat, value, path, '手牌中没有换出的牌 ')));
    const step = S.history.length;
    for (let seat = 0; seat < 4; seat++) {
        const fromSeat = (seat - action.type + 3) % 4;
        for (const entity of taken[fromSeat]) {
            S.hands[seat].push(entity);
            S.flow.push({step, op: 'huanpai', tile_id: entity.id, tile: entity.tile,
                from: {zone: 'hand', seat: fromSeat}, to: {zone: 'hand', seat}});
        }
        sortHand(S, seat);
    }
    S.lines.push(`huanpai(${JSON.stringify(action.tiles)},${action.type})`);
    S.history.push({op: 'huanpai', type: action.type, tiles: action.tiles});
    S.lastPath = path;
}

function engineDingque(S, action, path) {
    if (!S.history.every(step => step.op === 'huanpai' || step.op === 'dingque') || S.phase !== 'discard')
        fail(S, 'state', path, '定缺只能在小局开始时进行', {source: S.lastPath});
    S.lines.push(`dingque(${JSON.stringify(action.gaps)})`);
    S.history.push({op: 'dingque', gaps: action.gaps});
    S.lastPath = path;
}

function engineMuyu(S, action, path) {
    if (!/^[0-3]*$/.test(action.muyu_seats))
        fail(S, 'schema', path + '.muyu_seats', '龙之目玉座位队列只能包含 0–3');
    S.lines.push(`setMuyuSeats(${JSON.stringify(action.muyu_seats)})`);
    S.muyuSeats = action.muyu_seats;
    S.lastPath = path;
}

function engineExhaustive(S, path) {
    if (S.phase === 'draw' && !S.pendingReplacement && S.draws + S.replacementDraws >= S.liveWall && !S.lastDiscard) {
        S.lines.push('huangpai()');
        S.lines.push(probeLine);
        S.terminal = {op: 'exhaustive'};
        S.terminalPath = path;
        S.lastPath = path;
        return;
    }
    while (S.draws + S.replacementDraws < S.liveWall || S.phase === 'discard') {
        if (S.phase === 'draw') engineDraw(S, {}, path);
        engineDiscard(S, {}, path);
    }
    S.lines.push('huangpai()');
    S.history.push({op: 'exhaustive'});
    S.terminal = {op: 'exhaustive'};
    S.lastPath = path;
}

// 执行一个已通过结构校验的动作。所有状态错误都附带当前状态快照。
function applyAction(S, action, path) {
    if (S.terminal) fail(S, 'state', path, '终局动作之后仍有动作', {source: S.lastPath});
    const {op} = action;
    if (action.seat !== undefined && !['win', 'unveil', 'abort', 'huanpai', 'dingque', 'exhaustive', 'kita', 'auto_call', 'auto_riichi', 'auto_kan', 'auto_added_kan',
        'auto_rinshan', 'auto_chankan', 'auto_haitei', 'auto_houtei', 'auto_pass', 'auto_win', 'auto_rank', 'auto_mute', 'auto_point_diff'].includes(op)
        && !callOps.includes(op) && op !== 'closed_kan' && op !== 'added_kan'
        && action.seat !== S.seat)
        fail(S, 'state', path, '座位与轮转顺序不一致', {source: S.lastPath,
            hints: [`当前应由座位 ${S.seat} 行动`]});
    if (op === 'draw') engineDraw(S, action, path);
    else if (op === 'discard') engineDiscard(S, action, path);
    else if (op === 'auto_call') engineAutoCall(S, action, path);
    else if (op === 'auto_riichi') engineAutoRiichi(S, action, path);
    else if (op === 'auto_kan') engineAutoKan(S, action, path);
    else if (op === 'auto_added_kan') engineAutoAddedKan(S, action, path);
    else if (op === 'auto_rinshan') engineAutoRinshan(S, action, path);
    else if (op === 'auto_chankan') engineAutoChankan(S, action, path);
    else if (op === 'auto_haitei') engineAutoHaitei(S, action, path);
    else if (op === 'auto_houtei') engineAutoHoutei(S, action, path);
    else if (op === 'auto_pass') engineAutoPass(S, action, path);
    else if (op === 'auto_win') engineAutoWin(S, action, path);
    else if (op === 'auto_rank') engineAutoRank(S, path);
    else if (op === 'auto_mute') engineAutoMute(S, action, path);
    else if (op === 'auto_point_diff') engineAutoPointDiff(S, path);
    else if (callOps.includes(op)) engineCall(S, action, path);
    else if (op === 'closed_kan' || op === 'added_kan') engineSelfKan(S, action, path);
    else if (op === 'kita') engineKita(S, action, path);
    else if (op === 'win') engineWin(S, action, path);
    else if (op === 'abort') engineAbort(S, action, path);
    else if (op === 'unveil') engineUnveil(S, action, path);
    else if (op === 'huanpai') engineHuanpai(S, action, path);
    else if (op === 'dingque') engineDingque(S, action, path);
    else if (op === 'muyu') engineMuyu(S, action, path);
    else if (op === 'fill' || op === 'advance') {
        if (action.seat !== undefined) fail(S, 'state', path, 'fill 需要等待普通摸牌的状态', {source: S.lastPath});
        if (!(S.phase === 'draw' && !S.pendingReplacement)) fail(S, 'state', path, 'fill 需要等待普通摸牌的状态', {source: S.lastPath});
        if (op === 'advance' && action.until) engineAdvanceUntil(S, action.until, path);
        else {
            for (let index = 0; index < action.count; index++) {
                engineDraw(S, {}, path);
                runConstraints(S, path);
                engineDiscard(S, {}, path);
                runConstraints(S, path);
            }
        }
    } else if (op === 'exhaustive') {
        if (action.seat !== undefined) fail(S, 'schema', path + '.seat', '该动作没有座位参数');
        engineExhaustive(S, path);
    }
    runConstraints(S, path);
}

// advance.until：按自然摸切推进，直到满足摸到/打出指定牌或到达指定座位第 N 次摸牌之前。
function engineAdvanceUntil(S, until, path) {
    const seat = until.seat;
    const matches = value => kind(value) === kind(until.draw ?? until.discard);
    if (until.turn !== undefined && S.seat === seat && S.turns[seat] + 1 > until.turn)
        fail(S, 'state', path + '.until.turn', `已超过座位 ${seat} 的第 ${until.turn} 次摸牌`, {source: S.lastPath});
    for (let guard = 0; guard < 999; guard++) {
        if (until.turn !== undefined && S.seat === seat && S.turns[seat] + 1 === until.turn) return;
        if (S.draws + S.replacementDraws >= S.liveWall)
            fail(S, 'state', path + '.until', 'advance until 条件在活牌山用尽前未满足', {source: S.lastPath,
                hints: ['调整牌山固定前缀或改用 fill / draw 指定摸牌']});
        engineDraw(S, {}, path);
        runConstraints(S, path);
        if (until.draw !== undefined && S.lastDraw && (seat === undefined || S.lastDraw.seat === seat) && matches(S.lastDraw.tile)) return;
        engineDiscard(S, {}, path);
        runConstraints(S, path);
        const last = S.history.at(-1);
        if (until.discard !== undefined && last.op === 'discard' && (seat === undefined || last.seat === seat) && matches(last.tile)) return;
    }
    fail(S, 'state', path + '.until', 'advance until 超过 999 次摸切仍未满足条件', {source: S.lastPath});
}

function buildConfigLines(S) {
    const detailRule = {...S.rules};
    if (S.round.chang !== 0 || S.round.ju !== S.dealer || S.round.ben !== 0 || S.startSticks !== 0)
        detailRule._chang_ju_ben_num_ = [S.round.chang, S.round.ju, S.round.ben, S.startSticks];
    if (S.scoresProvided) detailRule._scores_ = [...S.startScores];
    return [
        'clearProject()',
        `setConfig({category:1, meta:{mode_id:0}, mode:{mode:${S.mode}, detail_rule:${JSON.stringify(detailRule)}}})`,
    ];
}

function buildRoundLines(S) {
    return [
        ...S.beginTiles.map((values, seat) => `begin_tiles[${seat}] = ${JSON.stringify(values.join(''))}`),
        `setPaishan(${JSON.stringify(S.wall.join(''))})`,
        ...S.lines,
    ];
}

function buildStateView(S) {
    return {
        dealer: S.dealer,
        players: S.players,
        round: S.round,
        seat: S.seat,
        phase: S.terminal ? 'finished' : S.phase,
        draws: S.draws,
        replacement_draws: S.replacementDraws,
        kan_count: S.kanCount,
        nuki_count: S.nukiCount,
        hand: S.hands.map(hand => hand.map(entry => entry.tile)),
        hand_ids: S.hands.map(hand => hand.map(entry => entry.id)),
        melds: S.melds.map(list => list.map(meld => ({
            op: meld.op, tiles: meld.tiles.map(entry => entry.tile), tile_ids: meld.tiles.map(entry => entry.id),
            ...(meld.from !== undefined ? {from: meld.from} : {}),
        }))),
        kita: S.kita.map(list => list.map(entry => entry.tile)),
        kita_ids: S.kita.map(list => list.map(entry => entry.id)),
        rivers: S.rivers.map(river => river.map(entry => ({
            tile: entry.tile, tile_id: entry.id, riichi: entry.riichi, anpai: entry.anpai, called: entry.called,
        }))),
        scores: [...S.scores],
        muyu_seats: S.muyuSeats,
        riichi_sticks: S.riichiSticks,
        wall_remaining: S.wall.slice(S.draws, S.wall.length - S.replacementDraws),
        wall_remaining_ids: S.wallIds.slice(S.draws, S.wallIds.length - S.replacementDraws),
        history: S.history,
        flow: S.flow,
    };
}

function naturalnessOf(S) {
    const stats = {
        strategy: S.strategies,
        draws: S.draws,
        discards: S.history.filter(action => action.op === 'discard').length,
        hand_discards: S.history.filter((action, index) => action.op === 'discard'
            && S.history[index - 1]?.op === 'draw' && S.history[index - 1].tile !== action.tile).length,
    };
    return {...stats, score: Math.max(0, 100 - stats.hand_discards * 5)};
}

export function compareNaturalness(left, right) {
    return (right?.score ?? 0) - (left?.score ?? 0)
        || (left?.hand_discards ?? 0) - (right?.hand_discards ?? 0)
        || (left?.discards ?? 0) - (right?.discards ?? 0);
}

export function rankScenePlans(plans) {
    return [...plans].sort((left, right) => compareNaturalness(left.naturalness, right.naturalness));
}

function checkAssertions(S, assertions) {
    const terminal = S.terminal;
    requireScene(terminal || S.allowPartial === true, 'state', '$.actions', '场景需要终局动作', {
        state: snapshotState(S), hints: ['在末尾添加 win、abort 或 exhaustive']});
    for (const [key, value] of Object.entries(assertions)) {
        if (resultAssertionKeys.includes(key)) continue;
        if (key === 'fan_ids') {
            requireScene(terminal?.op === 'win', 'assertion', '$.assertions.fan_ids', '需要和牌结果', {state: snapshotState(S)});
            continue;
        }
        if (key === 'winner' && terminal?.op === 'win')
            requireScene((terminal.winners ?? [terminal.winner]).includes(value), 'assertion', '$.assertions.winner',
                '目标断言失败', {state: snapshotState(S)});
        else
            requireScene(terminal && terminal[key] === value, 'assertion', '$.assertions.' + key, '目标断言失败', {state: snapshotState(S)});
    }
}

function finalizePlan(S) {
    if (!(S.allowPartial && !S.terminal)) checkConstraintsFinal(S);
    checkAssertions(S, S.assertions);
    const plan = {
        seed: S.seed, mode: S.mode, players: S.players, round: S.round, rules: S.rules,
        start: {chang: S.round.chang, ju: S.round.ju, ben: S.round.ben, riichi_sticks: S.startSticks, scores: [...S.startScores]},
        source: [...buildConfigLines(S), ...buildRoundLines(S)].join('\n') + '\n',
        terminal: S.terminal ?? undefined,
        assertions: S.assertions,
        constraints: S.constraints,
        final: S.final,
        state: buildStateView(S),
        naturalness: naturalnessOf(S),
        allow_partial: Boolean(S.allowPartial),
    };
    Object.defineProperty(plan, 'engine', {value: S, enumerable: false, writable: true, configurable: true});
    Object.defineProperty(plan, 'roundLines', {value: buildRoundLines(S).join('\n') + '\n', enumerable: false, writable: true, configurable: true});
    return plan;
}

function emptyEngine(scene, ctx) {
    const {players, dealer, chang, ju, ben, riichiSticks, startScores, scoresProvided, seed, mode, rules, strategies, assertions, constraints, final} = ctx;
    const profile = profiles[players];
    const S = {
        players, dealer, round: {chang, ju, ben}, rules, mode: profile.mode, liveWall: profile.live, dead: profile.dead,
        seed, strategies, assertions: {...assertions}, allowPartial: scene.allow_partial === true,
        constraints, final, historyPaths: [], seenHand: [], terminalPath: '$', startScores: [...startScores], startSticks: riichiSticks,
        scoresProvided,
        wall: [], wallIds: [], fixed: [], sources: [],
        hands: [], rivers: [], melds: [], kita: [],
        seat: dealer, phase: 'discard', turns: Array(players).fill(0),
        draws: 0, replacementDraws: 0, kanCount: 0, kanSeats: [], nukiCount: 0,
        pendingReplacement: false, kanTile: null, lastDraw: null, lastDiscard: undefined,
        lastCall: -1, declarations: Array(players).fill(null), locked: Array(players).fill(false),
        scores: [...startScores], riichiSticks,
        history: [], flow: [], lines: [], terminal: null,
        muyuSeats: '',
        lastPath: '$', beginTiles: [],
    };
    return S;
}

export function planScene(scene) {
    const schemaError = validateSchema(scene);
    if (schemaError) throw new SceneError('schema', schemaError.path, schemaError.message, {hints: schemaError.hints});
    fields(scene, ['version', 'seed', 'dealer', 'players', 'round', 'hands', 'wall', 'actions', 'target', 'target_candidates',
        'strategy', 'assertions', 'mode', 'rules', 'constraints', 'allow_partial', 'after_target', 'scores', 'final', 'rounds', 'initial',
        'intent', 'title', 'description', 'display'], '$');
    requireScene(scene.version === 1, 'schema', '$.version', '仅支持版本 1');
    if (scene.rounds !== undefined || scene.initial !== undefined)
        return planMatchRounds(scene);
    const seed = integer(scene.seed ?? 1, 0, 0xffffffff, '$.seed');
    const players = scene.players ?? 4;
    requireScene(players === 4 || players === 3, 'schema', '$.players', '当前支持四麻和三麻');
    const profile = profiles[players];
    const dealer = integer(scene.dealer ?? 0, 0, players - 1, '$.dealer');
    const round = scene.round ?? {};
    fields(round, ['chang', 'ju', 'ben', 'riichi_sticks'], '$.round');
    const chang = integer(round.chang ?? 0, 0, 3, '$.round.chang');
    const ju = integer(round.ju ?? dealer, 0, players - 1, '$.round.ju');
    const ben = integer(round.ben ?? 0, 0, 99, '$.round.ben');
    const riichiSticks = integer(round.riichi_sticks ?? 0, 0, 64, '$.round.riichi_sticks');
    requireScene(ju === dealer, 'schema', '$.round.ju', '当前构造器要求 round.ju 与 dealer 一致');
    const rules = scene.rules ?? {};
    requireScene(rules && typeof rules === 'object' && !Array.isArray(rules), 'schema', '$.rules', '需要规则对象');
    for (const key of ['_chang_ju_ben_num_', '_scores_'])
        requireScene(rules[key] === undefined, 'schema', '$.rules.' + key,
            '请改用场景字段声明初始场况', {hints: ['使用 round.chang / round.ju / round.ben / round.riichi_sticks 与 scores']});
    requireScene(scene.scores === undefined || (Array.isArray(scene.scores) && scene.scores.length === players
        && scene.scores.every(value => Number.isInteger(value) && value >= 0 && value <= 1e9)),
    'schema', '$.scores', `需要 ${players} 个非负整数点数`);
    const startScores = scene.scores === undefined ? Array(players).fill(profile.point) : [...scene.scores];
    const strategy = scene.strategy ?? 'tsumogiri';
    const strategies = Array.isArray(strategy) ? strategy : Array(players).fill(strategy);
    requireScene(strategies.length === players
        && strategies.every(policy => ['tsumogiri', 'shape', 'defense'].includes(policy)),
    'schema', '$.strategy', `需要一个策略名或按座位排列的 ${players} 个策略名`);
    const assertions = validateAssertions(scene.assertions ?? {}, '$.assertions', players);
    const final = scene.final;
    if (final !== undefined) {
        fields(final, ['ranking', 'scores', 'points'], '$.final');
        if (final.ranking !== undefined)
            requireScene(Array.isArray(final.ranking) && final.ranking.length === players
                && final.ranking.every(seat => Number.isInteger(seat) && seat >= 0 && seat < players)
                && new Set(final.ranking).size === players,
            'schema', '$.final.ranking', `需要 ${players} 个互不相同的座位`);
        for (const key of ['scores', 'points'])
            if (final[key] !== undefined)
                requireScene(Array.isArray(final[key]) && final[key].length === players
                    && final[key].every(value => Number.isInteger(value)),
                'schema', '$.final.' + key, `需要 ${players} 个整数`);
    }
    const constraintsInput = scene.constraints ?? [];
    requireScene(Array.isArray(constraintsInput) && constraintsInput.length <= 16, 'schema', '$.constraints', '需要至多 16 个约束');
    const constraints = constraintsInput.map((node, index) => normalizeConstraint(node, `$.constraints[${index}]`, players));

    const supplied = scene.hands ?? Array(players).fill('');
    requireScene(Array.isArray(supplied) && supplied.length === players, 'schema', '$.hands', `需要${players === 4 ? '四' : '三'}家起手牌`);
    const initial = supplied.map((hand, seat) => tiles(hand, '$.hands[' + seat + ']'));
    const wall = scene.wall ?? {};
    fields(wall, ['head', 'tail'], '$.wall');
    const head = tiles(wall.head ?? '', '$.wall.head');
    const suffix = tiles(wall.tail ?? '', '$.wall.tail');
    requireScene(head.length <= profile.live && suffix.length <= profile.dead, 'schema', '$.wall',
        `头部限 ${profile.live} 张，尾部限 ${profile.dead} 张`);
    const actions = scene.actions ?? [];
    requireScene(Array.isArray(actions) && actions.length <= 200, 'schema', '$.actions', '需要至多 200 个动作');
    const afterTarget = scene.after_target ?? [];
    requireScene(Array.isArray(afterTarget) && afterTarget.length <= 200, 'schema', '$.after_target', '需要至多 200 个动作');
    requireScene(afterTarget.length === 0 || scene.target !== undefined || scene.target_candidates !== undefined,
        'schema', '$.after_target', 'after_target 需要同时指定 target 或 target_candidates');
    const modeInput = scene.mode ?? 'strict';
    requireScene(modeList().includes(modeInput), 'schema', '$.mode', '未知构造模式', {hints: ['可选: ' + modeList().join(', ')]});
    const modeInfo = resolveMode(modeInput);
    for (const key of ['intent', 'title', 'description'])
        requireScene(scene[key] === undefined || (modeInfo.allowMetadata && typeof scene[key] === 'string'),
            'schema', '$.' + key, modeInfo.allowMetadata ? '需要字符串' : '当前构造模式不允许附加元数据',
            {hints: ['将 mode 改为 synthetic 或 display']});
    requireScene(scene.display === undefined || (modeInfo.allowDisplay && scene.display && typeof scene.display === 'object' && !Array.isArray(scene.display)),
        'schema', '$.display', modeInfo.allowDisplay ? '需要对象' : '当前构造模式不允许 display 字段',
        {hints: ['将 mode 改为 display']});
    if (scene.target_candidates !== undefined)
        requireScene(Array.isArray(scene.target_candidates) && scene.target_candidates.length > 0, 'schema', '$.target_candidates', '需要非空目标候选数组');

    // 固定牌山约束：wall.head 占头部，wall.tail 占尾部，动作中的 tile 约束稍后叠加。
    const wallLength = profile.wall;
    const fixed = Array(wallLength).fill(undefined);
    const sources = Array(wallLength).fill(undefined);
    head.forEach((value, index) => {
        fixed[index] = value;
        sources[index] = '$.wall.head[' + index + ']';
    });
    suffix.forEach((value, index) => {
        const pos = wallLength - suffix.length + index;
        fixed[pos] = value;
        sources[pos] = '$.wall.tail[' + index + ']';
    });

    // 组合完整动作列表：前缀 + 目标生成（或纯 actions）+ after_target。
    let specs = [];
    let targetAutoAssertions = {};
    if (scene.target !== undefined) {
        const target = scene.target;
        fields(target, ['shape', 'suit', 'seat', 'zimo', 'source_seat', 'dora', 'ura_dora', 'aka_dora', 'riichi_turn', 'win_turn', 'winning_tile', 'concealed_before_win'], '$.target');
        const winner = integer(target.seat, 0, players - 1, '$.target.seat');
        requireScene(winner !== dealer, 'target', '$.target.seat', '逆向模板需要闲家');
        const zimo = target.zimo ?? true;
        requireScene(typeof zimo === 'boolean', 'schema', '$.target.zimo', '需要布尔值');
        const sourceSeat = target.source_seat === undefined ? undefined
            : integer(target.source_seat, 0, players - 1, '$.target.source_seat');
        const wantedDora = target.dora === undefined ? undefined : integer(target.dora, 0, 20, '$.target.dora');
        const wantedUraDora = target.ura_dora === undefined ? undefined : integer(target.ura_dora, 0, 20, '$.target.ura_dora');
        const wantedAkaDora = target.aka_dora === undefined ? undefined : integer(target.aka_dora, 0, 4, '$.target.aka_dora');
        if (!zimo) {
            requireScene(sourceSeat !== undefined && sourceSeat !== winner, 'target', '$.target.source_seat',
                '荣和目标需要不同于和牌者的放铳座位');
        } else {
            requireScene(sourceSeat === undefined, 'target', '$.target.source_seat',
                '自摸目标不能指定放铳座位');
        }
        const prefixActions = actions.map((action, index) => ({action: validateAction(action, '$.actions[' + index + ']', players), path: '$.actions[' + index + ']'}));
        const prefixInfo = walkPrefix(prefixActions, {players, dealer, winner});
        const stopEarly = afterTarget.length > 0;
        requireScene(stopEarly || (target.win_turn !== undefined && target.winning_tile !== undefined),
            'target', '$.target.winning_tile', '目标需要 win_turn 和 winning_tile，除非提供 after_target');
        if (stopEarly)
            requireScene(target.win_turn === undefined && target.winning_tile === undefined,
                'target', '$.target.win_turn', '提供 after_target 时由后续动作决定终局，不再指定 win_turn 和 winning_tile');
        const riichiTurn = integer(target.riichi_turn, 2, 17, '$.target.riichi_turn');
        const winTurn = target.win_turn === undefined ? undefined : integer(target.win_turn, riichiTurn + 1, 17, '$.target.win_turn');
        const winningTile = target.winning_tile === undefined ? undefined : tile(target.winning_tile, '$.target.winning_tile');
        const shapes = {pure_nine_gates: '1112345678999', seven_pairs: '1122445566889'};
        const kokushiTiles = '19m19p19s1234567z';
        let wanted;
        let templateFan;
        if (target.concealed_before_win !== undefined) {
            requireScene(target.shape === undefined && target.suit === undefined,
                'schema', '$.target', '指定和牌前手牌时不使用模板花色');
            wanted = tiles(target.concealed_before_win, '$.target.concealed_before_win');
            requireScene(wanted.length === 13, 'target', '$.target.concealed_before_win', '和牌前需要 13 张');
        } else {
            requireScene(Object.hasOwn(shapes, target.shape) || target.shape === 'thirteen_orphans',
                'schema', '$.target.shape', '未知和牌形');
            if (target.shape === 'thirteen_orphans') {
                requireScene(target.suit === undefined && (winningTile === undefined || /^(?:[19][mps]|[1-7]z)$/.test(winningTile)),
                    'schema', '$.target', '十三幺模板不使用 suit，和牌张必须是幺九或字牌');
                wanted = tiles(kokushiTiles, '$.target.shape');
                templateFan = 49;
            } else {
                requireScene(typeof target.suit === 'string' && suits.includes(target.suit) && target.suit.length === 1,
                    'schema', '$.target.suit', '需要 m、p 或 s');
                if (winningTile !== undefined)
                    requireScene(winningTile[1] === target.suit, 'target', '$.target.winning_tile', '和牌张花色与模板冲突');
                requireScene(target.shape !== 'seven_pairs' || winningTile === undefined || winningTile[0] === '9',
                    'target', '$.target.winning_tile', '七对子模板以九为单骑');
                wanted = tiles(shapes[target.shape] + target.suit, '$.target.shape');
                templateFan = target.shape === 'pure_nine_gates' ? 47 : 25;
            }
        }
        if (!stopEarly && templateFan !== undefined)
            assertions.fan_ids = [...new Set([...(assertions.fan_ids ?? []), templateFan])];

        if (wantedAkaDora !== undefined) {
            const existingAka = wanted.filter(value => value.startsWith('0')).length
                + (winningTile?.startsWith('0') ? 1 : 0);
            const replaceable = wanted.map((value, index) => ({value, index}))
                .filter(item => item.value[0] === '5' && item.value[1] !== 'z');
            requireScene(existingAka <= wantedAkaDora && existingAka + replaceable.length >= wantedAkaDora,
                'target', '$.target.aka_dora', '目标手牌没有足够的五牌安排赤宝牌');
            let remaining = wantedAkaDora - existingAka;
            for (const item of replaceable) {
                if (remaining <= 0) break;
                wanted[item.index] = '0' + item.value[1];
                remaining--;
            }
            requireScene(assertions.aka_dora === undefined || assertions.aka_dora === wantedAkaDora,
                'target', '$.assertions.aka_dora', 'aka_dora 断言与目标冲突');
            if (assertions.aka_dora === undefined) assertions.aka_dora = wantedAkaDora;
        }

        const missing = [...wanted];
        const surplus = [];
        for (const known of initial[winner]) {
            const index = missing.indexOf(known);
            if (index === -1) surplus.push(known);
            else missing.splice(index, 1);
        }
        const {draws, replacementDraws, phase, seat, turns} = prefixInfo;
        const winnerTurns = turns[winner];
        const firstFreeTurn = winnerTurns + 1;
        const liveIndexFor = turn => {
            const k = turn - winnerTurns;
            if (k < 1) return -1;
            const nextSeat = phase === 'discard' ? (seat + 1) % players : seat;
            const f = ((winner - nextSeat + players) % players) + 1 + (k - 1) * players;
            return draws + f - 1;
        };
        const riichiIndex = liveIndexFor(riichiTurn);
        requireScene(riichiIndex >= draws && riichiTurn >= firstFreeTurn, 'target', '$.target.riichi_turn',
            '立直巡目落在显式动作覆盖的范围内', {source: '$.actions',
                hints: [`显式动作已消耗 ${draws} 次摸牌，把 riichi_turn 改为至少 ${Math.max(2, firstFreeTurn)}，或缩短 actions`]});

        const fixedSlots = [];
        const freeSlots = [];
        for (let turn = firstFreeTurn; turn <= riichiTurn; turn++) {
            const index = liveIndexFor(turn);
            if (index < draws || index >= wallLength) continue;
            if (fixed[index] === undefined) freeSlots.push(index);
            else fixedSlots.push(index);
        }
        const exchanges = new Map();
        for (const index of fixedSlots) {
            if (surplus.length === 0) break;
            const matching = missing.indexOf(fixed[index]);
            if (matching === -1) continue;
            missing.splice(matching, 1);
            exchanges.set(index, surplus.shift());
        }
        requireScene(surplus.length <= freeSlots.length, 'target', '$.target.riichi_turn',
            '立直前的可用摸牌位置无法完成起手牌交换', {source: '$.hands[' + winner + ']',
                hints: [`需要换掉 ${surplus.length} 张非目标牌，但只有 ${freeSlots.length} 个可用摸牌位置`,
                    `把 riichi_turn 至少推迟 ${surplus.length - freeSlots.length} 巡，或从 hands[${winner}] 删除 ${surplus.join('')} 中的部分牌`]});
        for (const [position, discard] of surplus.entries()) {
            const index = freeSlots[position];
            fixed[index] = missing.shift();
            sources[index] = '$.target';
            exchanges.set(index, discard);
        }
        initial[winner].push(...missing);

        const eventSeat = zimo ? winner : sourceSeat;
        const liveIndexForEvent = turn => {
            const k = turn - turns[eventSeat];
            if (k < 1) return -1;
            const nextSeat = (phase === 'discard' ? seat + 1 : seat) % players;
            const f = ((eventSeat - nextSeat + players) % players) + 1 + (k - 1) * players;
            return draws + f - 1;
        };
        const winIndex = stopEarly ? -1 : liveIndexForEvent(winTurn);
        if (!stopEarly) {
            requireScene(!fixed[winIndex] || fixed[winIndex] === winningTile,
                'target', '$.target.winning_tile', '和牌摸牌位置已有冲突牌张', {source: sources[winIndex],
                    hints: [`第 ${winIndex} 个摸牌位置已被固定为 ${fixed[winIndex]}`,
                        '修改 win_turn、winning_tile，或删除占用该位置的约束']});
            fixed[winIndex] = winningTile;
            sources[winIndex] = '$.target.winning_tile';

            if (wantedDora !== undefined) {
                const indicatorIndex = profile.wall - doraIndicatorPositions(players)[0];
                const nextDora = indicator => {
                    const normalized = kind(indicator);
                    const rank = Number(normalized[0]);
                    const suit = normalized[1];
                    if (suit === 'm' || suit === 'p' || suit === 's') return (rank === 9 ? 1 : rank + 1) + suit;
                    if (suit === 'z' && rank <= 4) return (rank === 4 ? 1 : rank + 1) + suit;
                    return (rank === 7 ? 5 : rank + 1) + suit;
                };
                const handForDora = [...wanted, winningTile];
                const doraCount = indicator => handForDora.filter(value => kind(value) === nextDora(indicator)).length;
                const candidates = fixed[indicatorIndex] === undefined
                    ? kindsFor(players).sort((left, right) => Number(handForDora.some(value => kind(value) === kind(left)))
                        - Number(handForDora.some(value => kind(value) === kind(right))))
                    : [fixed[indicatorIndex]];
                const indicator = candidates.find(value => doraCount(value) === wantedDora);
                requireScene(indicator !== undefined, 'target', '$.target.dora',
                    `无法从和牌形反向安排 ${wantedDora} 番表宝牌`, {source: '$.wall.tail',
                        hints: ['改用可由目标手牌组成的 dora 数，或直接固定 wall.tail']});
                fixed[indicatorIndex] = indicator;
                sources[indicatorIndex] = '$.target.dora';
                // 固定其余死牌位置，避免未指定的里宝/岭上位置因随机牌山改变目标回放的可复现性。
                // 这些牌不参与表宝牌反向求解，但仍受完整牌张预算约束。
                const used = new Map();
                for (const hand of initial)
                    for (const value of hand) used.set(value, (used.get(value) ?? 0) + 1);
                for (const value of fixed)
                    if (value !== undefined) used.set(value, (used.get(value) ?? 0) + 1);
                const deadCandidates = kindsFor(players);
                const protectedUraIndex = wantedUraDora === undefined ? -1
                    : profile.wall - doraIndicatorPositions(players)[1];
                for (let position = profile.wall - profile.dead; position < profile.wall; position++) {
                    if (fixed[position] !== undefined || position === protectedUraIndex) continue;
                    const value = deadCandidates.find(candidate => (used.get(candidate) ?? 0) < (profile.budget.get(candidate) ?? 0));
                    requireScene(value !== undefined, 'target', '$.target.dora', '无法为反向宝牌目标安排完整死牌区');
                    fixed[position] = value;
                    sources[position] = '$.target.dora';
                    used.set(value, (used.get(value) ?? 0) + 1);
                }
                requireScene(assertions.dora === undefined || assertions.dora === wantedDora,
                    'target', '$.assertions.dora', 'dora 断言与目标冲突');
                if (assertions.dora === undefined) assertions.dora = wantedDora;
            }
            if (wantedUraDora !== undefined) {
                const uraIndex = profile.wall - doraIndicatorPositions(players)[1];
                const handForUra = [...wanted, winningTile];
                const nextUra = indicator => {
                    const normalized = kind(indicator);
                    const rank = Number(normalized[0]);
                    const suit = normalized[1];
                    if (suit === 'm' || suit === 'p' || suit === 's') return (rank === 9 ? 1 : rank + 1) + suit;
                    if (suit === 'z' && rank <= 4) return (rank === 4 ? 1 : rank + 1) + suit;
                    return (rank === 7 ? 5 : rank + 1) + suit;
                };
                const uraCount = indicator => handForUra.filter(value => kind(value) === nextUra(indicator)).length;
                const candidates = fixed[uraIndex] === undefined
                    ? kindsFor(players).sort((left, right) => Number(handForUra.some(value => kind(value) === kind(left)))
                        - Number(handForUra.some(value => kind(value) === kind(right))))
                    : [fixed[uraIndex]];
                const indicator = candidates.find(value => uraCount(value) === wantedUraDora);
                requireScene(indicator !== undefined, 'target', '$.target.ura_dora',
                    `无法从和牌形反向安排 ${wantedUraDora} 番里宝牌`, {source: '$.wall.tail',
                        hints: ['改用可由目标手牌组成的 ura_dora 数，或直接固定 wall.tail']});
                fixed[uraIndex] = indicator;
                sources[uraIndex] = '$.target.ura_dora';
                requireScene(assertions.ura_dora === undefined || assertions.ura_dora === wantedUraDora,
                    'target', '$.assertions.ura_dora', 'ura_dora 断言与目标冲突');
                if (assertions.ura_dora === undefined) assertions.ura_dora = wantedUraDora;
            }
        }

        // 生成动作：先补齐前缀末尾的切牌，再按巡目生成摸切，最后自动和牌或接 after_target。
        const generated = [];
        if (phase === 'discard') generated.push({action: {op: 'discard', seat}, path: '$.target'});
        const endTurn = stopEarly ? riichiTurn : winTurn;
        const endSeat = phase === 'discard' ? (seat + 1) % players : seat;
        const endF = ((eventSeat - endSeat + players) % players) + 1
            + (endTurn - turns[eventSeat] - 1) * players;
        const startF = 1;
        for (let f = startF; f <= endF; f++) {
            const drawer = (endSeat + f - 1) % players;
            const liveIndex = draws + f - 1;
            generated.push({action: {op: 'draw'}, path: '$.target'});
            const isFinalDraw = f === endF && !stopEarly;
            if (isFinalDraw && zimo) continue;
            const discardAction = {op: 'discard'};
            if (drawer === winner) {
                const exchange = exchanges.get(liveIndex);
                if (exchange !== undefined) discardAction.tile = exchange;
                if (liveIndex === riichiIndex) discardAction.riichi = true;
            }
            if (isFinalDraw && !zimo) discardAction.tile = winningTile;
            generated.push({action: discardAction, path: '$.target'});
        }
        if (stopEarly) {
            afterTarget.forEach((action, index) =>
                generated.push({action: validateAction(action, '$.after_target[' + index + ']', players), path: '$.after_target[' + index + ']'}));
        } else {
            generated.push({action: {op: 'win', seat: winner}, path: '$.target'});
            const ippatsu = zimo ? winTurn === riichiTurn + 1 : false;
            for (const [key, value] of Object.entries({winner, zimo, ippatsu,
                riichi_turn: riichiTurn, win_turn: winTurn, winning_tile: winningTile})) {
                requireScene(assertions[key] === undefined || assertions[key] === value,
                    'target', '$.assertions.' + key, '断言与目标冲突');
                targetAutoAssertions[key] = value;
            }
        }
        for (const [key, value] of Object.entries(targetAutoAssertions))
            if (assertions[key] === undefined) assertions[key] = value;
        specs = [...prefixActions, ...generated];
        if (stopEarly) {
            const autoKeys = new Set(Object.keys(targetAutoAssertions));
            for (const key of autoKeys) if (scene.assertions?.[key] === undefined) delete assertions[key];
        }
    } else {
        specs = actions.map((action, index) => ({action: validateAction(action, '$.actions[' + index + ']', players), path: '$.actions[' + index + ']'}));
        requireScene(afterTarget.length === 0, 'schema', '$.after_target', 'after_target 需要同时指定 target 或 target_candidates');
    }

    // 静态扫描：计算摸牌/岭上位置，叠加 tile 约束，检查杠次数和活牌山容量。
    let scanDraws = 0;
    let scanReplacement = 0;
    let scanKans = 0;
    let scanNuki = 0;
    let pending = false;
    // 出现 advance.until 后摸牌位置取决于运行时牌山，后续 draw.tile 不再静态固定，由运行时换牌检查。
    let scanDynamic = false;
    for (const spec of specs) {
        const {action, path} = spec;
        if (action.op === 'draw') {
            let pos;
            if (pending) {
                if (!scanDynamic) requireScene(scanReplacement < profile.dead, 'state', path, '活牌山已用尽');
                pos = wallLength - 1 - scanReplacement;
                scanReplacement++;
                pending = false;
            } else {
                if (!scanDynamic) requireScene(scanDraws + scanReplacement + 1 <= profile.live, 'state', path, '活牌山已用尽');
                pos = scanDraws;
                scanDraws++;
            }
            if (action.tile && !scanDynamic) {
                requireScene(!fixed[pos] || fixed[pos] === action.tile, 'tile_conflict', path + '.tile',
                    pending ? '指定岭上牌与牌山尾冲突' : '指定摸牌与已有约束冲突', {
                        source: sources[pos] ?? (pending ? '$.wall.tail' : '$.wall'),
                        hints: [`第 ${pos} 个牌山位置已被 ${sources[pos] ?? '牌山'} 固定为 ${fixed[pos]}`,
                            '删除其中一个约束，或改为相同牌张'],
                    });
                fixed[pos] = action.tile;
                sources[pos] = path + '.tile';
            }
        } else if (action.op === 'fill' || (action.op === 'advance' && action.until)) {
            if (action.op === 'advance') scanDynamic = true;
            else {
                if (!scanDynamic) requireScene(scanDraws + scanReplacement + action.count <= profile.live, 'state', path, '活牌山已用尽');
                scanDraws += action.count;
            }
        } else if (action.op === 'advance') {
            if (!scanDynamic) requireScene(scanDraws + scanReplacement + action.count <= profile.live, 'state', path, '活牌山已用尽');
            scanDraws += action.count;
        } else if (kanOps.includes(action.op)) {
            scanKans++;
            requireScene(scanKans <= 4 && !pending, 'state', path, '不能继续开杠');
            pending = true;
        } else if (action.op === 'kita') {
            scanNuki++;
            requireScene(scanNuki <= 4 && !pending, 'state', path, '不能继续拔北');
            pending = true;
        } else if (action.op === 'exhaustive') {
            scanDraws = profile.live - scanReplacement;
            pending = false;
        }
    }

    // 牌张守恒：先预留起手牌和固定牌山，再用剩余牌补齐空位。
    const budget = new Map(profile.budget);
    const holders = new Map();
    function reserve(values, path, pathOf = () => path) {
        for (const [index, value] of values.entries()) {
            if (value === undefined) continue;
            const left = budget.get(value);
            requireScene(left > 0, 'tile_budget', pathOf(index), '物理牌张超量 ' + value, {
                source: holders.get(value),
                hints: [`${value} 共 ${profile.budget.get(value) ?? 0} 张，已被 ${(holders.get(value) ?? []).join('、')} 占用`,
                    value[0] === '5' || value[0] === '0' ? '每种花色只有一张赤五（0）和三张普通五（5）' : '删除多余的同种牌约束']});
            budget.set(value, left - 1);
            holders.set(value, [...(holders.get(value) ?? []), pathOf(index)]);
        }
    }
    initial.forEach((hand, seat) => {
        requireScene(hand.length <= (seat === dealer ? 14 : 13), 'tile_budget', '$.hands[' + seat + ']', '起手牌过多');
        reserve(hand, '$.hands[' + seat + ']');
    });
    reserve(fixed, '$.wall', pos => sources[pos] ?? '$.wall');
    const pool = shuffle(Array.from(budget).flatMap(([value, count]) => Array(count).fill(value)), seed);
    initial.forEach((hand, seat) => {
        while (hand.length < (seat === dealer ? 14 : 13)) hand.push(pool.pop());
    });
    const physicalWall = fixed.map(value => value ?? pool.pop());
    requireScene(pool.length === 0 && physicalWall.every(Boolean), 'tile_budget', '$.wall', '配牌后牌张数量不符');

    const S = emptyEngine(scene, {players, dealer, chang, ju, ben, riichiSticks, startScores, scoresProvided: scene.scores !== undefined, seed, mode: profile.mode, rules, strategies, assertions, constraints, final});
    S.fixed = fixed.map(value => value !== undefined);
    S.sources = sources;
    const counters = new Map();
    const nextId = value => {
        const count = (counters.get(value) ?? 0) + 1;
        counters.set(value, count);
        return value + '#' + count;
    };
    const handEntities = initial.map(values => [...values].sort(handOrder).map(value => ({id: nextId(value), tile: value})));
    S.hands = handEntities;
    S.seenHand = handEntities.map((list, seat) => {
        const seen = new Map();
        for (const entry of list) {
            const value = kind(entry.tile);
            if (!seen.has(value)) seen.set(value, {index: -1, path: `$.hands[${seat}]`});
        }
        return seen;
    });
    S.beginTiles = handEntities.map(list => list.map(entry => entry.tile));
    S.wall = physicalWall;
    S.wallIds = physicalWall.map(value => nextId(value));
    S.rivers = Array.from({length: players}, () => []);
    S.melds = Array.from({length: players}, () => []);
    S.kita = Array.from({length: players}, () => []);
    if (scene.target !== undefined && scene.target.seat !== undefined) S.locked[scene.target.seat] = true;

    for (const spec of specs) {
        try {
            applyAction(S, spec.action, spec.path);
        } catch (error) {
            if (error instanceof SceneError && error.state === undefined) error.state = snapshotState(S);
            throw error;
        }
    }
    return finalizePlan(S);
}

// 多局场景的声明式规划入口。它先独立规划每局，跨局点数和终局顺序仍由
// scene_compiler.compileScene() 通过离线核心回读核对。
function planMatchRounds(scene) {
    requireScene(Array.isArray(scene.rounds) && scene.rounds.length > 0, 'schema', '$.rounds',
        '多局场景需要非空 rounds 数组');
    const initial = scene.initial ?? {};
    const base = {version: 1, seed: scene.seed ?? 1, players: scene.players ?? 4};
    for (const key of ['mode', 'rules', 'strategy'])
        if (scene[key] !== undefined) base[key] = scene[key];
    const rounds = scene.rounds.map((input, index) => {
        const {expect: _, ...round} = input;
        const first = index === 0;
        const header = first ? initial : {};
        const dealer = round.dealer ?? (first ? scene.dealer ?? header.ju ?? 0 : 0);
        const subScene = {
            ...base, ...round, dealer,
            round: round.round ?? {
                chang: header.chang ?? 0,
                ju: header.ju ?? dealer,
                ben: header.ben ?? 0,
                riichi_sticks: header.riichi_sticks ?? 0,
            },
        };
        const scores = round.scores ?? (first ? header.scores : undefined);
        if (scores !== undefined) subScene.scores = scores;
        return planScene(subScene);
    });
    return {version: 1, multi_round: true, rounds, final: scene.final, initial: structuredClone(initial)};
}

// 静态走查目标前的显式动作：支持摸切、吃碰杠、拔北和填巡，记录轮转和摸牌序号。
function walkPrefix(specs, {players, dealer, winner}) {
    let phase = 'discard';
    let seat = dealer;
    let draws = 0;
    let replacementDraws = 0;
    let pending = false;
    let kanCount = 0;
    let nukiCount = 0;
    const turns = Array(players).fill(0);
    const allowed = ['draw', 'discard', 'fill', 'advance', 'chi', 'pon', 'open_kan', 'closed_kan', 'added_kan', 'kita', 'muyu'];
    for (const {action, path} of specs) {
        requireScene(allowed.includes(action.op), 'target', path + '.op',
            '与 target 混合时只支持 draw、discard、fill、advance、吃碰杠和拔北', {source: '$.target',
                hints: ['把和牌和流局留给 after_target 或纯 actions 场景，或删除 target']});
        if (action.op === 'draw') {
            requireScene(phase === 'draw', 'state', path, '当前无法摸牌', {hints: ['在 draw 前补一个 discard']});
            if (pending) { replacementDraws++; pending = false; }
            else draws++;
            turns[seat]++;
            phase = 'discard';
        } else if (action.op === 'discard') {
            requireScene(phase === 'discard', 'state', path, '当前无法切牌', {hints: ['在 discard 前补一个 draw']});
            if (seat === winner)
                requireScene(action.tile === undefined && !action.riichi && !action.anpai, 'target', path,
                    '目标座位在显式动作中只能摸切', {source: '$.target.seat',
                        hints: ['删除该动作的 tile、riichi 和 anpai，由 target 安排换牌与立直']});
            seat = (seat + 1) % players;
            phase = 'draw';
        } else if (action.op === 'muyu') {
            requireScene(typeof action.muyu_seats === 'string' && /^[0-3]*$/.test(action.muyu_seats),
                'target', path + '.muyu_seats', '龙之目玉需要座位队列字符串');
        } else if (action.op === 'fill' || action.op === 'advance') {
            requireScene(phase === 'draw' && !pending, 'state', path, action.op + ' 需要等待普通摸牌的状态');
            requireScene(!(action.op === 'advance' && action.until), 'target', path + '.until',
                '与 target 混合时 advance 不支持 until（长度取决于运行时牌山）', {source: '$.target',
                    hints: ['把 advance.until 放到纯 actions 场景，或改用 fill / advance count 并配合 target']});
            for (let index = 0; index < action.count; index++) {
                requireScene(draws + replacementDraws < profiles[players].live, 'state', path, '活牌山已用尽');
                draws++;
                turns[seat]++;
                seat = (seat + 1) % players;
            }
            phase = 'draw';
        } else if (callOps.includes(action.op)) {
            requireScene(phase === 'draw' && !pending, 'state', path, action.op + ' 需要等待舍牌的状态');
            requireScene(action.seat !== winner, 'target', path + '.seat', '目标座位在显式动作中不能副露', {source: '$.target.seat',
                hints: ['删除目标座位的副露，目标需要门清立直']});
            requireScene(action.seat !== (seat - 1 + players) % players, 'state', path + '.seat', '不能鸣自己打出的牌', {source: path});
            if (action.op === 'open_kan') {
                requireScene(kanCount < 4, 'state', path, '不能继续开杠');
                kanCount++;
                pending = true;
            }
            seat = action.seat;
            phase = action.op === 'open_kan' ? 'draw' : 'discard';
        } else if (action.op === 'closed_kan' || action.op === 'added_kan') {
            requireScene(phase === 'discard' && !pending, 'state', path, '当前无法开杠');
            requireScene(seat !== winner, 'target', path, '目标座位在显式动作中不能开杠', {source: '$.target.seat',
                hints: ['删除目标座位的杠，目标需要门清立直']});
            requireScene(kanCount < 4, 'state', path, '不能继续开杠');
            kanCount++;
            pending = true;
            phase = 'draw';
        } else if (action.op === 'kita') {
            requireScene(players === 3, 'state', path, '拔北仅在三麻可用');
            requireScene(phase === 'discard' && !pending, 'state', path, '当前无法拔北');
            requireScene(seat !== winner, 'target', path, '目标座位在显式动作中不能拔北', {source: '$.target.seat',
                hints: ['删除目标座位的拔北，目标需要门清立直']});
            requireScene(nukiCount < 4, 'state', path, '不能继续拔北');
            nukiCount++;
            pending = true;
            phase = 'draw';
        }
    }
    return {phase, seat, draws, replacementDraws, pending, turns, kanCount};
}

/** 从完整牌谱拆出每局的动作记录（RecordNewRound 起，到下一个 RecordNewRound 前）。 */
export function splitReplayRounds(replay) {
    const records = replay.data.data.actions.map(action => action.result ?? action);
    const rounds = [];
    for (const record of records) {
        if (record.name === '.lq.RecordNewRound') rounds.push([]);
        if (!rounds.length) continue;
        if (record.name !== '.lq.RecordLockTile') rounds.at(-1).push(record);
    }
    return rounds;
}

export function verifySceneReplay(plan, replay) {
    verifyRoundReplay(plan, replay.data.data.actions.map(action => action.result ?? action));
}

/** 核验单局动作记录与规划一致，并核对局头状态（场风、局、本场、供托、起始点数）。 */
export function verifyRoundReplay(plan, records) {
    const players = plan.players ?? 4;
    const profile = profiles[players];
    const actions = records.filter(action => action.name !== '.lq.RecordLockTile');
    const terminal = actions.at(-1);
    const initialRound = actions[0]?.data;
    const start = plan.start ?? {chang: plan.round.chang, ju: plan.round.ju, ben: plan.round.ben};
    requireScene(actions[0]?.name === '.lq.RecordNewRound' && initialRound.chang === plan.round.chang
        && initialRound.ju === plan.round.ju
        && initialRound.ben === plan.round.ben, 'core', '$.actions', '离线核心局头与场景不一致', {state: plan.state});
    if (start.riichi_sticks !== undefined)
        requireScene(initialRound.liqibang === start.riichi_sticks, 'core', '$.round.riichi_sticks',
            `离线核心起始供托 ${initialRound.liqibang} 与场景 ${start.riichi_sticks} 不一致`, {state: plan.state});
    if (start.scores !== undefined && plan.engine?.scoresProvided)
        requireScene(Array.isArray(initialRound.scores) && start.scores.every((value, seat) => initialRound.scores[seat] === value),
            'core', '$.scores', `离线核心起始点数 ${JSON.stringify(initialRound.scores)} 与场景 ${JSON.stringify(start.scores)} 不一致`,
            {state: plan.state});
    const wall = tiles(initialRound.paishan, '$.actions[0].paishan');
    const budget = new Map(profile.budget);
    for (const value of wall) budget.set(value, (budget.get(value) ?? 0) - 1);
    requireScene([...budget.values()].every(count => count === 0), 'core', '$.actions[0].paishan',
        '回读完整牌山未通过独立牌张守恒检查', {state: plan.state});

    const expected = [];
    for (const [index, step] of plan.state.history.entries()) {
        const path = '$.actions[' + index + ']';
        switch (step.op) {
            case 'draw': expected.push({name: 'RecordDealTile', seat: step.seat, step, path, checkTile: true}); break;
            case 'discard': expected.push({name: step.anpai ? 'RecordRevealTile' : 'RecordDiscardTile', seat: step.seat, step, path, checkTile: true}); break;
            case 'chi': case 'pon': case 'open_kan': expected.push({name: 'RecordChiPengGang', seat: step.seat, step, path}); break;
            case 'closed_kan': case 'added_kan': expected.push({name: 'RecordAnGangAddGang', seat: step.seat, step, path}); break;
            case 'kita': expected.push({name: 'RecordBaBei', seat: step.seat, step, path}); break;
            case 'unveil': expected.push({name: 'RecordUnveilTile', seat: step.seat, step, path}); break;
            case 'huanpai': expected.push({name: 'RecordChangeTile', step, path}); break;
            case 'dingque': expected.push({name: 'RecordSelectGap', step, path}); break;
            case 'win': break;
            case 'abort': break;
            case 'exhaustive': break;
            default: expected.push({name: '?', step, path});
        }
    }
    const terminalOp = plan.terminal?.op;
    const terminalExpected = terminalOp === 'win' ? {name: 'RecordHule', path: '$.actions'}
        : terminalOp === 'exhaustive' ? {name: 'RecordNoTile', path: '$.actions'}
            : terminalOp === 'abort' ? {name: 'RecordLiuJu', path: '$.actions'} : null;
    requireScene(terminalExpected !== null, 'core', '$.actions', '计划缺少终局动作', {state: plan.state});
    expected.push(terminalExpected);
    const actual = actions.slice(1).filter(action => action.name !== '.lq.RecordLockTile');
    requireScene(actual.length === expected.length, 'core', '$.actions',
        `回读动作数与计划不一致：期望 ${expected.length}，实际 ${actual.length}`, {state: plan.state});
    for (const [index, item] of expected.entries()) {
        const record = actual[index];
        requireScene(record?.name === '.lq.' + item.name && (item.seat === undefined || record.data.seat === item.seat),
            'core', item.path, '回读动作类别或座位与计划不一致', {state: plan.state});
        if (item.checkTile)
            requireScene(record.data.tile === item.step.tile && Boolean(record.data.is_liqi) === Boolean(item.step.riichi),
                'core', item.path, '回读摸切牌或立直标志与计划不一致', {state: plan.state});
    }
    if (terminalOp === 'abort')
        requireScene(terminal?.data?.type === abortTypes[plan.terminal.type], 'core', '$.actions',
            '离线核心记录的途中流局类型与计划不一致', {state: plan.state});
    if (terminalOp === 'win') {
        for (const winner of plan.terminal.winners ?? [plan.terminal.winner]) {
            const win = terminal?.data?.hules?.find(item => item.seat === winner);
            requireScene(win && win.zimo === plan.terminal.zimo && win.hu_tile === plan.terminal.winning_tile,
                'core', '$.actions', '离线核心和牌座位、方式或和牌张与场景不一致', {state: plan.state});
            requireScene(win.count > 0 && win.fans?.length > 0 && win.fans.every(fan => fan.id !== 9000),
                'invalid_win', '$.actions', '离线核心判定该和牌无效或没有役种', {state: plan.state});
        }
        const first = terminal?.data?.hules?.find(item => item.seat === plan.terminal.winner);
        for (const id of plan.assertions.fan_ids ?? [])
            requireScene(first.fans?.some(fan => fan.id === id), 'assertion', '$.assertions.fan_ids', '缺少番种 ID ' + id, {state: plan.state});
    }
}

// 交互式检查接口：快照保存完整引擎状态，可回滚并从中途继续编译。
export function snapshotScene(plan) {
    requireScene(plan && plan.state && Array.isArray(plan.state.history), 'state', '$', '需要已编译场景');
    const snapshot = {state: structuredClone(plan.state), terminal: structuredClone(plan.terminal),
        assertions: structuredClone(plan.assertions), naturalness: structuredClone(plan.naturalness)};
    if (plan.engine) snapshot.engine = structuredClone(plan.engine);
    return snapshot;
}

export function rollbackScene(plan, snapshot) {
    requireScene(plan && plan.state && snapshot, 'state', '$', '需要场景快照');
    if (snapshot.engine) {
        const S = structuredClone(snapshot.engine);
        plan.engine = S;
        plan.state = buildStateView(S);
        plan.terminal = S.terminal ?? undefined;
        plan.assertions = structuredClone(S.assertions);
        plan.naturalness = naturalnessOf(S);
        plan.source = [...buildConfigLines(S), ...buildRoundLines(S)].join('\n') + '\n';
        return plan;
    }
    const state = snapshot.state ?? snapshot;
    requireScene(Array.isArray(state.history), 'state', '$.state', '快照缺少动作历史');
    plan.state = structuredClone(state);
    if (snapshot.state) {
        plan.terminal = structuredClone(snapshot.terminal);
        plan.assertions = structuredClone(snapshot.assertions);
        plan.naturalness = structuredClone(snapshot.naturalness);
    }
    return plan;
}

// 从中途状态继续编译：返回新计划，原计划不变。失败时抛出带状态快照的 SceneError。
export function continueScene(plan, actions, options = {}) {
    requireScene(plan && plan.engine, 'state', '$', '需要包含引擎状态的计划，不能从中途快照以外的旧计划继续');
    requireScene(Array.isArray(actions) && actions.length <= 200, 'schema', '$.continue', '需要至多 200 个动作');
    const S = structuredClone(plan.engine);
    if (S.terminal) throw new SceneError('state', '$.continue', '终局动作之后仍有动作', {state: snapshotState(S), source: S.lastPath});
    S.assertions = {...S.assertions, ...(options.assertions ?? {})};
    if (options.allow_partial !== undefined) S.allowPartial = options.allow_partial === true;
    for (const [index, raw] of actions.entries()) {
        const path = '$.continue[' + index + ']';
        const action = validateAction(raw, path, S.players);
        applyAction(S, action, path);
    }
    return finalizePlan(S);
}

// 在快照上依次尝试多组后续动作；每组互不影响，返回每组的成功计划或错误。
export function trySceneActions(plan, actionLists) {
    requireScene(Array.isArray(actionLists), 'schema', '$.candidates', '需要动作列表数组');
    return actionLists.map(actions => {
        try {
            return {ok: true, plan: continueScene(plan, actions, {allow_partial: plan.allow_partial})};
        } catch (error) {
            if (!(error instanceof SceneError)) throw error;
            return {ok: false, error: error.toJSON()};
        }
    });
}

function sessionView(plan) {
    return {
        state: structuredClone(plan.state),
        terminal: structuredClone(plan.terminal),
        assertions: structuredClone(plan.assertions),
        naturalness: structuredClone(plan.naturalness),
        allow_partial: Boolean(plan.allow_partial),
    };
}

/**
 * 面向编辑器的增量场景会话。会话只替换当前计划引用，失败的动作不会污染已有状态。
 * 分支会话由独立计划承载，可以并行尝试而不修改父会话。
 */
export class SceneSession {
    constructor(scene) {
        this._plan = planScene(structuredClone(scene));
    }

    static fromPlan(plan) {
        const session = Object.create(SceneSession.prototype);
        session._plan = plan;
        return session;
    }

    inspect() {
        return sessionView(this._plan);
    }

    snapshot() {
        return snapshotScene(this._plan);
    }

    apply(actions, options = {}) {
        const next = continueScene(this._plan, actions, options);
        this._plan = next;
        return this.inspect();
    }

    restore(snapshot) {
        rollbackScene(this._plan, snapshot);
        return this.inspect();
    }

    fork() {
        const copy = {...this._plan};
        rollbackScene(copy, this.snapshot());
        return SceneSession.fromPlan(copy);
    }

    branch(actionLists) {
        return trySceneActions(this._plan, actionLists).map(result => result.ok
            ? {ok: true, session: SceneSession.fromPlan(result.plan), state: sessionView(result.plan)}
            : result);
    }

    toJSON() {
        return this.inspect();
    }
}

export function createSceneSession(scene) {
    return new SceneSession(scene);
}

function winsWith(calcHupai, codes) {
    const result = calcHupai(codes);
    return result !== 0 && result !== 12;
}

function waitsOf(calcHupai, codes, players) {
    if (codes.length % 3 !== 1) return [];
    const counts = new Map();
    for (const value of codes) counts.set(kind(value), (counts.get(kind(value)) ?? 0) + 1);
    return kindsFor(players).filter(value => (counts.get(value) ?? 0) < 4 && winsWith(calcHupai, [...codes, value]));
}

function combinations(codes, targetKind, count) {
    const available = codes.filter(value => kind(value) === targetKind);
    const results = new Set();
    const walk = (start, picked) => {
        if (picked.length === count) {
            results.add([...picked].sort().join(''));
            return;
        }
        for (let index = start; index < available.length; index++) {
            picked.push(available[index]);
            walk(index + 1, picked);
            picked.pop();
        }
    };
    walk(0, []);
    return [...results].map(text => text.match(/.{2}/g) ?? []);
}

// 列出当前合法动作的结构候选。calcHupai 可选；提供时补充立直、自摸和荣和候选。
// validateWin 可选：传入回调时用核心实际和牌判定过滤无役、振听等无效和牌候选。
export function legalActions(plan, {calcHupai, validateWin} = {}) {
    requireScene(plan && plan.state, 'state', '$', '需要已编译场景');
    const S = plan.engine;
    if (!S) {
        if (plan.state.phase === 'finished' || plan.terminal?.op) return [];
        const seat = plan.state.seat;
        if (plan.state.phase === 'draw') return [{op: 'draw', seat}];
        return [...new Set(plan.state.hand?.[seat] ?? [])].map(tile => ({op: 'discard', seat, tile}));
    }
    if (S.terminal) return [];
    const players = S.players;
    const seat = S.seat;
    const result = [];
    const kanAllowed = !S.rules.zhanxing || liveRemaining(S) > 3;
    const hasWin = value => calcHupai !== undefined && winsWith(calcHupai, value);
    const acceptWin = candidate => validateWin === undefined || validateWin(candidate) !== false;
    const pushWin = candidate => { if (acceptWin(candidate)) result.push(candidate); };
    const ronSeats = tileValue => {
        const seats = [];
        for (let other = 0; other < players; other++)
            if (other !== seat && S.declarations[other] === null && hasWin([...handCodes(S, other), tileValue]))
                seats.push(other);
        return seats;
    };
    const chankanCandidates = () => {
        const last = S.history.at(-1);
        if (!S.kanTile || last?.op !== 'added_kan') return [];
        const actions = [];
        for (let other = 0; other < players; other++)
            if (other !== S.kanTile.seat && hasWin([...handCodes(S, other), S.kanTile.tile]))
                pushWin({op: 'win', seat: other, zimo: false, source: 'chankan'});
        return actions;
    };
    if (S.phase === 'draw') {
        if (S.pendingReplacement) {
            result.push({op: 'draw', seat, replacement: true});
            result.push(...chankanCandidates());
            return result;
        }
        if (S.draws + S.replacementDraws < S.liveWall) result.push({op: 'draw', seat});
        else result.push({op: 'exhaustive'});
        result.push(...chankanCandidates());
        const last = S.lastDiscard;
        if (last && !last.hidden) {
            for (let other = 0; other < players; other++) {
                if (other === last.seat || S.declarations[other] !== null) continue;
                const hand = handCodes(S, other);
                const tileKind = kind(last.tile);
                const pairs = combinations(hand, tileKind, 2);
                for (const pair of pairs) result.push({op: 'pon', seat: other, tiles: pair.join('')});
                if (other === (last.seat + 1) % players && players === 4 && last.tile[1] !== 'z') {
                    const rank = Number(kind(last.tile)[0]);
                    const suit = last.tile[1];
                    for (const [a, b] of [[rank - 2, rank - 1], [rank - 1, rank + 1], [rank + 1, rank + 2]]) {
                        if (a < 1 || b > 9) continue;
                        for (const first of combinations(hand, a + suit, 1))
                            for (const second of combinations(hand, b + suit, 1))
                                result.push({op: 'chi', seat: other, tiles: [...first, ...second].sort().join('')});
                    }
                }
                if (kanAllowed) {
                    const triples = combinations(hand, tileKind, 3);
                    for (const triple of triples) result.push({op: 'open_kan', seat: other, tiles: triple.join('')});
                }
                if (hasWin([...hand, last.tile])) pushWin({op: 'win', seat: other, zimo: false});
            }
            if (S.rules.have_sanjiahele && players === 4) {
                const rons = ronSeats(last.tile);
                if (rons.length === 3) result.push({op: 'abort', type: 'triple_ron', seats: rons});
            }
        }
        if (S.lastDiscard?.hidden)
            for (let other = 0; other < players; other++)
                if (other !== S.lastDiscard.seat) {
                    result.push({op: 'unveil', seat: other, lock: false});
                    result.push({op: 'unveil', seat: other, lock: true});
                }
        return result;
    }
    // discard phase
    const hand = handCodes(S, seat);
    const closed = S.melds[seat].every(meld => meld.op === 'closed_kan');
    const declared = S.declarations[seat] !== null;
    if (declared) {
        const drawn = S.lastDraw;
        if (drawn && drawn.seat === seat) {
            result.push({op: 'discard', seat, tile: drawn.tile, tsumogiri: true});
            const count = hand.filter(value => kind(value) === kind(drawn.tile)).length;
            if (calcHupai && kanAllowed && count === 4) {
                const withoutDrawn = [...hand];
                withoutDrawn.splice(withoutDrawn.lastIndexOf(drawn.tile), 1);
                const before = waitsOf(calcHupai, withoutDrawn, players);
                const after = waitsOf(calcHupai, hand.filter(value => kind(value) !== kind(drawn.tile)), players);
                if (before.length > 0 && before.join() === after.join())
                    result.push({op: 'closed_kan', seat, tile: drawn.tile});
            }
            if (players === 3 && drawn.tile === '4z') result.push({op: 'kita', seat, tile: '4z'});
            if (hasWin(hand)) pushWin({op: 'win', seat, zimo: true});
        }
        return result;
    }
    // 食替：吃后不能切被鸣的牌及同顺子另一端的牌，碰后不能切被鸣的牌。
    const forbiddenKinds = new Set();
    const lastStep = S.history.at(-1);
    if (lastStep && (lastStep.op === 'chi' || lastStep.op === 'pon') && lastStep.seat === seat && lastStep.called_tile) {
        const calledKind = kind(lastStep.called_tile);
        forbiddenKinds.add(calledKind);
        if (lastStep.op === 'chi') {
            const others = [...lastStep.tiles];
            const calledIndex = others.map(kind).indexOf(calledKind);
            if (calledIndex >= 0) others.splice(calledIndex, 1);
            const ranks = others.map(value => Number(kind(value)[0])).sort((a, b) => a - b);
            const calledRank = Number(calledKind[0]);
            if (ranks.length === 2 && ranks[1] - ranks[0] === 1
                && (calledRank === ranks[0] - 1 || calledRank === ranks[1] + 1)) {
                const otherEnd = calledRank < ranks[0] ? ranks[1] + 1 : ranks[0] - 1;
                if (otherEnd >= 1 && otherEnd <= 9) forbiddenKinds.add(otherEnd + calledKind[1]);
            }
        }
    }
    const distinct = [...new Set(hand)].filter(value => !forbiddenKinds.has(kind(value)));
    for (const value of distinct) {
        result.push({op: 'discard', seat, tile: value});
        if (calcHupai && closed && S.draws + S.replacementDraws <= S.liveWall - 4 && S.scores[seat] >= 1000) {
            const remaining = [...hand];
            remaining.splice(remaining.lastIndexOf(value), 1);
            if (waitsOf(calcHupai, remaining, players).length > 0)
                result.push({op: 'discard', seat, tile: value, riichi: true});
        }
    }
    for (const value of distinct) {
        if (kanAllowed && hand.filter(item => kind(item) === kind(value)).length === 4)
            result.push({op: 'closed_kan', seat, tile: value});
    }
    if (kanAllowed)
        for (const meld of S.melds[seat]) {
            if (meld.op !== 'pon') continue;
            const tileValue = meld.tiles[0].tile;
            const present = hand.find(value => kind(value) === kind(tileValue));
            if (present !== undefined) result.push({op: 'added_kan', seat, tile: present});
        }
    if (players === 3 && hand.some(value => value === '4z')) result.push({op: 'kita', seat, tile: '4z'});
    if (hasWin(hand)) pushWin({op: 'win', seat, zimo: true});
    const distinctKinds = new Set(hand.filter(value => terminalTiles.test(kind(value))).map(kind));
    if (hand.length === 14 && distinctKinds.size >= 9 && S.melds.every(list => list.length === 0)
        && S.kanCount === 0 && S.nukiCount === 0 && S.rivers.every(river => river.length === 0))
        result.push({op: 'abort', type: 'nine_terminals'});
    return result;
}
