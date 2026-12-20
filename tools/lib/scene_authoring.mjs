// SPDX-License-Identifier: MIT
import {validateSchema} from './scene_schema.mjs';

const tilePattern = /^(?:[0-9][mps]|[1-7]z)$/;
const suits = 'mps';
// 四麻活牌山：136 张减去 53 张配牌和 14 张王牌。
const liveWallSize = 69;
const copyBudget = new Map([
    ...Array.from(suits).flatMap(suit => Array.from({length: 10}, (_, n) => [n + suit, n === 0 ? 1 : n === 5 ? 3 : 4])),
    ...Array.from({length: 7}, (_, n) => [(n + 1) + 'z', 4]),
]);
const kind = tile => tile.replace(/^0/, '5');
const handOrder = (left, right) => 'mpsz'.indexOf(left[1]) - 'mpsz'.indexOf(right[1])
    || Number(kind(left)[0]) - Number(kind(right)[0]);

export class SceneError extends Error {
    constructor(code, path, message, {source, hints} = {}) {
        super(message);
        Object.assign(this, {code, path, source, hints: hints ?? []});
    }

    toJSON() {
        const result = {code: this.code, path: this.path, message: this.message};
        if (this.source !== undefined) result.source = this.source;
        result.hints = this.hints;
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

export function planScene(scene) {
    const schemaError = validateSchema(scene);
    if (schemaError) throw new SceneError('schema', schemaError.path, schemaError.message, {hints: schemaError.hints});
    fields(scene, ['version', 'seed', 'dealer', 'players', 'round', 'hands', 'wall', 'actions', 'target', 'target_candidates', 'strategy', 'assertions', 'mode', 'rules', 'constraints', 'allow_partial'], '$');
    requireScene(scene.version === 1, 'schema', '$.version', '仅支持版本 1');
    const seed = integer(scene.seed ?? 1, 0, 0xffffffff, '$.seed');
    const dealer = integer(scene.dealer ?? 0, 0, 3, '$.dealer');
    const players = integer(scene.players ?? 4, 4, 4, '$.players');
    const round = scene.round ?? {};
    fields(round, ['chang', 'ju', 'ben'], '$.round');
    const chang = integer(round.chang ?? 0, 0, 3, '$.round.chang');
    const ju = integer(round.ju ?? dealer, 0, 3, '$.round.ju');
    const ben = integer(round.ben ?? 0, 0, 8, '$.round.ben');
    requireScene(ju === dealer, 'schema', '$.round.ju', '当前构造器要求 round.ju 与 dealer 一致');
    const rules = scene.rules ?? {};
    requireScene(rules && typeof rules === 'object' && !Array.isArray(rules), 'schema', '$.rules', '需要规则对象');
    const strategy = scene.strategy ?? 'tsumogiri';
    const strategies = Array.isArray(strategy) ? strategy : Array(4).fill(strategy);
    requireScene(strategies.length === 4
        && strategies.every(policy => ['tsumogiri', 'shape', 'defense'].includes(policy)),
    'schema', '$.strategy', '需要一个策略名或按座位排列的四个策略名');
    const assertions = {...(scene.assertions ?? {})};
    fields(scene.assertions ?? {}, ['winner', 'zimo', 'fan_ids', 'riichi_turn', 'win_turn', 'ippatsu', 'winning_tile'], '$.assertions');
    if (assertions.winner !== undefined) integer(assertions.winner, 0, 3, '$.assertions.winner');
    for (const key of ['zimo', 'ippatsu'])
        requireScene(assertions[key] === undefined || typeof assertions[key] === 'boolean',
            'schema', '$.assertions.' + key, '需要布尔值');
    for (const key of ['riichi_turn', 'win_turn'])
        if (assertions[key] !== undefined) integer(assertions[key], 1, 71, '$.assertions.' + key);
    requireScene(assertions.fan_ids === undefined || (Array.isArray(assertions.fan_ids)
        && assertions.fan_ids.every(id => Number.isInteger(id) && id > 0)),
    'schema', '$.assertions.fan_ids', '需要正整数番种 ID 数组');

    if (assertions.winning_tile !== undefined) tile(assertions.winning_tile, '$.assertions.winning_tile');

    const supplied = scene.hands ?? ['', '', '', ''];
    requireScene(Array.isArray(supplied) && supplied.length === 4, 'schema', '$.hands', '需要四家起手牌');
    const initial = supplied.map((hand, seat) => tiles(hand, '$.hands[' + seat + ']'));
    const wall = scene.wall ?? {};
    fields(wall, ['head', 'tail'], '$.wall');
    const prefix = tiles(wall.head ?? '', '$.wall.head');
    const suffix = tiles(wall.tail ?? '', '$.wall.tail');
    requireScene(prefix.length <= liveWallSize && suffix.length <= 14, 'schema', '$.wall', '头部限 69 张，尾部限 14 张');
    const actions = scene.actions ?? [];
    requireScene(Array.isArray(actions) && actions.length <= 200, 'schema', '$.actions', '需要至多 200 个动作');
    const mode = scene.mode ?? 'strict';
    requireScene(['strict', 'synthetic', 'display'].includes(mode), 'schema', '$.mode', '未知构造模式');
    if (scene.target_candidates !== undefined) requireScene(Array.isArray(scene.target_candidates) && scene.target_candidates.length > 0, 'schema', '$.target_candidates', '需要非空目标候选数组');

    const constraints = [...prefix];
    // 记录每个固定摸牌位置来自哪条输入，冲突诊断据此报告占用者。
    const sources = prefix.map((_, index) => '$.wall.head[' + index + ']');
    let generated = [];
    const locked = new Set();
    if (scene.target !== undefined) {
        const target = scene.target;
        fields(target, ['shape', 'suit', 'seat', 'riichi_turn', 'win_turn', 'winning_tile', 'concealed_before_win'], '$.target');
        const winner = integer(target.seat, 0, 3, '$.target.seat');
        // 混合构造：显式动作作为关键剧情前缀，逆向目标从前缀结束处继续填充。
        const prefix = walkPrefix(actions, dealer, winner);
        const riichiTurn = integer(target.riichi_turn, 2, 17, '$.target.riichi_turn');
        const winTurn = integer(target.win_turn, riichiTurn + 1, 17, '$.target.win_turn');
        requireScene(winner !== dealer, 'target', '$.target.seat', '逆向模板需要闲家');
        const winningTile = tile(target.winning_tile, '$.target.winning_tile');
        const shapes = {pure_nine_gates: '1112345678999', seven_pairs: '1122445566889'};
        const kokushiTiles = '19m19p19s1234567z';
        let wanted;
        if (target.concealed_before_win !== undefined) {
            requireScene(target.shape === undefined && target.suit === undefined,
                'schema', '$.target', '指定和牌前手牌时不使用模板花色');
            wanted = tiles(target.concealed_before_win, '$.target.concealed_before_win');
            requireScene(wanted.length === 13, 'target', '$.target.concealed_before_win', '和牌前需要 13 张');
        } else {
            requireScene(Object.hasOwn(shapes, target.shape) || target.shape === 'thirteen_orphans',
                'schema', '$.target.shape', '未知和牌形');
            if (target.shape === 'thirteen_orphans') {
                requireScene(target.suit === undefined && /^[19mps]|[1-7]z$/.test(winningTile),
                    'schema', '$.target', '十三幺模板不使用 suit，和牌张必须是幺九或字牌');
                wanted = tiles(kokushiTiles, '$.target.shape');
                assertions.fan_ids = [...new Set([...(assertions.fan_ids ?? []), 49])];
            } else {
                requireScene(typeof target.suit === 'string' && suits.includes(target.suit) && target.suit.length === 1,
                    'schema', '$.target.suit', '需要 m、p 或 s');
                requireScene(winningTile[1] === target.suit, 'target', '$.target.winning_tile', '和牌张花色与模板冲突');
                requireScene(target.shape !== 'seven_pairs' || winningTile[0] === '9',
                    'target', '$.target.winning_tile', '七对子模板以九为单骑');
                wanted = tiles(shapes[target.shape] + target.suit, '$.target.shape');
                const requiredFan = target.shape === 'pure_nine_gates' ? 47 : 25;
                assertions.fan_ids = [...new Set([...(assertions.fan_ids ?? []), requiredFan])];
            }
        }
        const missing = [...wanted];
        const surplus = [];
        for (const known of initial[winner]) {
            const index = missing.indexOf(known);
            if (index === -1) surplus.push(known);
            else missing.splice(index, 1);
        }
        const offset = (winner - dealer + 4) % 4 - 1;
        const riichiIndex = offset + (riichiTurn - 1) * 4;
        const winIndex = offset + (winTurn - 1) * 4;
        const firstFreeTurn = Math.floor((prefix.draws - offset + 3) / 4) + 1;
        requireScene(riichiIndex >= prefix.draws, 'target', '$.target.riichi_turn',
            '立直巡目落在显式动作覆盖的范围内', {source: '$.actions',
                hints: [`显式动作已消耗 ${prefix.draws} 次摸牌，把 riichi_turn 改为至少 ${Math.max(2, firstFreeTurn)}，或缩短 actions`]});

        // Prefer already constrained draw positions so the same physical tile can satisfy both inputs.
        const fixedSlots = [];
        const freeSlots = [];
        for (let index = offset; index <= riichiIndex; index += 4) {
            if (index < prefix.draws) continue;
            if (constraints[index] === undefined) freeSlots.push(index);
            else fixedSlots.push(index);
        }
        const exchanges = new Map();
        for (const index of fixedSlots) {
            const matching = missing.indexOf(constraints[index]);
            if (surplus.length === 0) break;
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
            constraints[index] = missing.shift();
            sources[index] = '$.target';
            exchanges.set(index, discard);
        }
        initial[winner].push(...missing);
        locked.add(winner);
        generated = [...actions];
        if (prefix.phase === 'discard') generated.push({op: 'discard'});
        requireScene(!constraints[winIndex] || constraints[winIndex] === winningTile,
            'target', '$.target.winning_tile', '和牌摸牌位置已有冲突牌张', {source: sources[winIndex],
                hints: [`第 ${winIndex} 个摸牌位置已被固定为 ${constraints[winIndex]}`,
                    '修改 win_turn、winning_tile，或删除占用该位置的约束']});
        constraints[winIndex] = winningTile;
        sources[winIndex] = '$.target.winning_tile';
        for (let index = prefix.draws; index <= winIndex; index++) {
            generated.push({op: 'draw'});
            if (index !== winIndex)
                generated.push({op: 'discard', tile: exchanges.get(index), riichi: index === riichiIndex});
        }
        generated.push({op: 'win', seat: winner});
        for (const [key, value] of Object.entries({winner, zimo: true, ippatsu: winTurn === riichiTurn + 1,
            riichi_turn: riichiTurn, win_turn: winTurn, winning_tile: winningTile})) {
            requireScene(assertions[key] === undefined || assertions[key] === value,
                'target', '$.assertions.' + key, '断言与目标冲突');
        }
    } else {
        generated = actions;
    }

    let drawIndex = 0;
    let kanCount = 0;
    let replacementPending = false;
    const calls = ['chi', 'pon', 'open_kan'];
    const kans = ['open_kan', 'closed_kan', 'added_kan'];
    const specs = generated.map((action, index) => {
        const path = '$.actions[' + index + ']';
        fields(action, ['op', 'seat', 'tile', 'tiles', 'riichi', 'count'], path);
        requireScene(['draw', 'discard', 'win', 'fill', 'advance', 'exhaustive', 'chi', 'pon', ...kans].includes(action.op),
            'schema', path + '.op', '未知动作');
        if (action.seat !== undefined) integer(action.seat, 0, 3, path + '.seat');
        if (action.riichi !== undefined)
            requireScene(action.op === 'discard' && typeof action.riichi === 'boolean',
                'schema', path + '.riichi', '仅切牌动作接受布尔值立直标志');
        if (action.tile !== undefined) {
            requireScene(['draw', 'discard', 'closed_kan', 'added_kan'].includes(action.op), 'schema', path + '.tile', '该动作没有牌张参数');
            tile(action.tile, path + '.tile');
        }
        if (calls.includes(action.op)) {
            integer(action.seat, 0, 3, path + '.seat');
            const needed = action.op === 'open_kan' ? 3 : 2;
            requireScene(tiles(action.tiles, path + '.tiles').length === needed,
                'schema', path + '.tiles', '副露需要指定手牌张');
        } else {
            requireScene(action.tiles === undefined, 'schema', path + '.tiles', '该动作没有副露牌参数');
        }
        if (['closed_kan', 'added_kan'].includes(action.op)) tile(action.tile, path + '.tile');
        if (kans.includes(action.op)) {
            requireScene(++kanCount <= 4 && !replacementPending, 'state', path, '不能继续开杠');
            replacementPending = true;
        }
        if (action.op === 'advance') {
            requireScene(action.count !== undefined, 'schema', path + '.count', 'advance 需要次数');
            integer(action.count, 1, liveWallSize, path + '.count');
        }
        if (action.op === 'draw' && replacementPending) {
            const tailIndex = 14 - kanCount;
            const expandedTail = Array(14 - suffix.length).concat(suffix);
            requireScene(!expandedTail[tailIndex] || !action.tile || expandedTail[tailIndex] === action.tile,
                'tile_conflict', path + '.tile', '指定岭上牌与牌山尾冲突', {source: '$.wall.tail',
                    hints: [`岭上位置已固定为 ${expandedTail[tailIndex]}，删除 tile 或修改 wall.tail`]});
            if (action.tile) {
                expandedTail[tailIndex] = action.tile;
                suffix.splice(0, suffix.length, ...expandedTail);
            }
            replacementPending = false;
        } else if (action.op === 'draw' || action.op === 'fill' || action.op === 'advance') {
            const count = action.op === 'draw' ? 1 : integer(action.count, 1, liveWallSize, path + '.count');
            requireScene(drawIndex + count + kanCount <= liveWallSize, 'state', path, '活牌山已用尽');
            requireScene(!constraints[drawIndex] || !action.tile || constraints[drawIndex] === action.tile,
                'tile_conflict', path + '.tile', '指定摸牌与已有约束冲突', {source: sources[drawIndex],
                    hints: [`第 ${drawIndex} 个摸牌位置已被 ${sources[drawIndex]} 固定为 ${constraints[drawIndex]}`,
                        '删除其中一个约束，或改为相同牌张']});
            if (action.tile) {
                constraints[drawIndex] = action.tile;
                sources[drawIndex] = path + '.tile';
            }
            drawIndex += count;
        }
        if (action.op !== 'fill' && action.op !== 'advance')
            requireScene(action.count === undefined, 'schema', path + '.count', '仅 fill 接受次数参数');
        return {...action, path};
    });

    const budget = new Map(copyBudget);
    const holders = new Map();
    function reserve(values, path, pathOf = () => path) {
        for (const [index, value] of values.entries()) {
            if (value === undefined) continue;
            const left = budget.get(value);
            requireScene(left > 0, 'tile_budget', pathOf(index), '物理牌张超量 ' + value, {
                source: holders.get(value),
                hints: [`${value} 共 ${copyBudget.get(value)} 张，已被 ${(holders.get(value) ?? []).join('、')} 占用`,
                    value[0] === '5' || value[0] === '0' ? '每种花色只有一张赤五（0）和三张普通五（5）' : '删除多余的同种牌约束']});
            budget.set(value, left - 1);
            holders.set(value, [...(holders.get(value) ?? []), pathOf(index)]);
        }
    }
    initial.forEach((hand, seat) => {
        requireScene(hand.length <= (seat === dealer ? 14 : 13), 'tile_budget', '$.hands[' + seat + ']', '起手牌过多');
        reserve(hand, '$.hands[' + seat + ']');
    });
    reserve(constraints, '$.wall.head', index => sources[index] ?? '$.wall.head');
    reserve(suffix, '$.wall.tail');
    const pool = shuffle(Array.from(budget).flatMap(([value, count]) => Array(count).fill(value)), seed);
    initial.forEach((hand, seat) => {
        while (hand.length < (seat === dealer ? 14 : 13)) hand.push(pool.pop());
    });
    const physicalWall = Array.from({length: 83 - suffix.length}, (_, index) => constraints[index] ?? pool.pop());
    physicalWall.push(...Array.from(suffix, value => value ?? pool.pop()));
    requireScene(pool.length === 0 && physicalWall.every(Boolean), 'tile_budget', '$.wall', '配牌后牌张数量不符');

    const hand = initial.map(values => [...values].sort(handOrder));
    const history = [];
    const turn = [0, 0, 0, 0];
    const declarations = [null, null, null, null];
    const rivers = Array.from({length: 4}, () => new Set());
    let seat = dealer;
    let phase = 'discard';
    let draws = 0;
    let replacementDraws = 0;
    let kanPending = false;
    let kanTile;
    let lastCall = -1;
    const melds = [[], [], [], []];
    let lastDiscard;
    let terminal;
    const lines = [
        'clearProject()', `setConfig({category:1, meta:{mode_id:0}, mode:{mode:1, detail_rule:${JSON.stringify(rules)}}})`,
        `setRound(${chang},${ju},${ben})`,
        ...initial.map((values, seat) => `begin_tiles[${seat}] = ${JSON.stringify(values.join(''))}`),
        `setPaishan(${JSON.stringify(physicalWall.join(''))})`,
    ];
    const emit = line => lines.push(line);
    function draw(path) {
        requireScene(phase === 'draw' && draws + replacementDraws < liveWallSize, 'state', path, '当前无法摸牌');
        const value = kanPending ? physicalWall.at(-1 - replacementDraws++) : physicalWall[draws++];
        kanPending = false;
        kanTile = undefined;
        hand[seat].push(value);
        emit(`mopai(${seat})`);
        turn[seat]++;
        phase = 'discard';
        history.push({op: 'draw', seat, tile: value, turn: turn[seat]});
    }

    function discard(value, riichi, path) {
        requireScene(phase === 'discard', 'state', path, '当前无法切牌');
        const activeHand = hand[seat];
        const forced = locked.has(seat) || declarations[seat] !== null;
        const safeAgainst = rivers.filter((_, opponent) => opponent !== seat && declarations[opponent] !== null);
        const choice = value ?? discardChoice(activeHand, forced ? 'tsumogiri' : strategies[seat], safeAgainst);
        const index = activeHand.lastIndexOf(choice);
        requireScene(index >= 0, 'state', path, '手牌中没有指定切牌 ' + choice);
        requireScene(declarations[seat] === null || (index === activeHand.length - 1 && !riichi),
            'state', path, '立直后只能摸切');
        const implicit = history.at(-1)?.op === 'draw' && index === activeHand.length - 1;
        activeHand.splice(index, 1);
        if (!implicit) activeHand.sort(handOrder);
        emit(implicit ? `qiepai(${seat},${Boolean(riichi)})` :
            `qiepai(${seat},${JSON.stringify(choice)},${Boolean(riichi)})`);
        const discardTurn = turn[seat] + Number(seat === dealer);
        if (riichi) {
            requireScene(melds[seat].every(meld => meld.op === 'closed_kan') && draws + replacementDraws <= liveWallSize - 4,
                'state', path, '立直需要门清和足够的剩余牌');
            emit(`if (!calcTingpai(${seat}).length) throw new Error('立直后手牌未听牌')`);
            declarations[seat] = {turn: discardTurn, index: history.length};
        }
        lastDiscard = {seat, tile: choice};
        rivers[seat].add(kind(choice));
        history.push({op: 'discard', seat, tile: choice, riichi: Boolean(riichi), turn: discardTurn});
        seat = (seat + 1) % 4;
        phase = 'draw';
    }

    function removeFromHand(owner, value, path) {
        const index = hand[owner].lastIndexOf(value);
        requireScene(index >= 0, 'state', path, '手牌中没有指定副露牌 ' + value);
        hand[owner].splice(index, 1);
    }

    for (const action of specs) {
        const {op, path} = action;
        requireScene(!terminal, 'state', path, '终局动作之后仍有动作');
        if (action.seat !== undefined && op !== 'win' && !calls.includes(op))
            requireScene(action.seat === seat, 'state', path, '座位与轮转顺序不一致');
        if (op === 'draw') draw(path);
        if (op === 'discard') discard(action.tile, action.riichi, path);
        if (calls.includes(op)) {
            const caller = action.seat;
            requireScene(phase === 'draw' && !kanPending && lastDiscard && caller !== lastDiscard.seat
                && declarations[caller] === null && draws + replacementDraws < liveWallSize,
            'state', path, '当前无法副露');
            const taken = tiles(action.tiles, path + '.tiles');
            const group = [...taken, lastDiscard.tile];
            const kinds = group.map(kind).sort();
            if (op === 'chi') {
                requireScene(caller === seat && kinds[0][1] !== 'z'
                    && kinds.every(value => value[1] === kinds[0][1])
                    && Number(kinds[2][0]) - Number(kinds[1][0]) === 1
                    && Number(kinds[1][0]) - Number(kinds[0][0]) === 1,
                'state', path, '吃牌需要上家舍牌组成同花色顺子');
            } else {
                requireScene(kinds.every(value => value === kinds[0]), 'state', path, '碰杠需要同种牌');
            }
            for (const value of taken) removeFromHand(caller, value, path);
            emit(`mingpai(${caller},${JSON.stringify(taken.join(''))})`);
            melds[caller].push({op, tiles: group});
            seat = caller;
            phase = op === 'open_kan' ? 'draw' : 'discard';
            kanPending = op === 'open_kan';
            lastCall = history.length;
            history.push({op, seat, tiles: group, from: lastDiscard.seat});
            lastDiscard = undefined;
        }
        if (op === 'closed_kan' || op === 'added_kan') {
            requireScene(phase === 'discard' && declarations[seat] === null && draws + replacementDraws < liveWallSize,
                'state', path, '当前无法开杠');
            const {tile: value} = action;
            if (op === 'closed_kan') {
                const group = hand[seat].filter(candidate => kind(candidate) === kind(value));
                requireScene(group.length === 4 && group.includes(value), 'state', path, '暗杠需要四张同种牌');
                for (const item of group) removeFromHand(seat, item, path);
                melds[seat].push({op, tiles: group});
            } else {
                const meld = melds[seat].find(candidate => candidate.op === 'pon' && kind(candidate.tiles[0]) === kind(value));
                requireScene(meld, 'state', path, '加杠需要相应的已碰副露');
                removeFromHand(seat, value, path);
                meld.op = op;
                meld.tiles.push(value);
            }
            hand[seat].sort(handOrder);
            emit(`zimingpai(${seat},${JSON.stringify(value)},'${op === 'closed_kan' ? 'angang' : 'jiagang'}')`);
            kanPending = true;
            kanTile = {seat, tile: value};
            phase = 'draw';
            lastCall = history.length;
            history.push({op, seat, tile: value});
        }
        if (op === 'fill' || op === 'advance') {
            requireScene(phase === 'draw' && !kanPending && action.seat === undefined,
                'state', path, 'fill 需要等待普通摸牌的状态');
            for (let index = 0; index < action.count; index++) {
                draw(path);
                discard(undefined, false, path);
            }
        }
        if (op === 'exhaustive') {
            requireScene(action.seat === undefined, 'schema', path + '.seat', '该动作没有座位参数');
            while (draws + replacementDraws < liveWallSize || phase === 'discard') {
                if (phase === 'draw') draw(path);
                discard(undefined, false, path);
            }
            emit('huangpai()');
            terminal = {op};
        }
        if (op === 'win') {
            requireScene(phase === 'discard' || ((kanTile || lastDiscard) && action.seat !== undefined),
                'state', path, '荣和需要舍牌或加杠及显式和牌座位');
            requireScene(!kanPending || history.at(-1)?.op === 'added_kan', 'state', path, '当前不能抢杠');
            const winner = action.seat ?? seat;
            const zimo = phase === 'discard';
            requireScene(zimo ? winner === seat : winner !== (kanTile ?? lastDiscard)?.seat,
                'state', path, '和牌座位与当前摸切状态冲突');
            const declaration = declarations[winner];
            const winTurn = turn[winner] + Number(winner === dealer);
            terminal = {op, winner, zimo, winning_tile: zimo ? hand[winner].at(-1) : (kanTile ?? lastDiscard).tile,
                riichi_turn: declaration?.turn ?? null, win_turn: winTurn,
                ippatsu: Boolean(declaration && declaration.index > lastCall
                    && (zimo ? winTurn === declaration.turn + 1 : winTurn === declaration.turn))};
            emit(`hupai(${winner})`);
        }
    }
    requireScene(terminal || scene.allow_partial === true, 'state', '$.actions', '场景需要终局动作');
    for (const [key, value] of Object.entries(assertions)) {
        if (key === 'fan_ids') {
            requireScene(terminal?.op === 'win', 'assertion', '$.assertions.fan_ids', '需要和牌结果');
            continue;
        }
        requireScene(terminal && terminal[key] === value, 'assertion', '$.assertions.' + key, '目标断言失败');
    }
    return {seed, mode, players, round: {chang, ju, ben}, rules, source: lines.join('\n') + '\n', terminal, assertions,
        state: {dealer, round: {chang, ju, ben}, seat, phase: terminal ? 'finished' : phase, draws, replacement_draws: replacementDraws, hand, melds, history,
            wall_remaining: physicalWall.slice(draws, physicalWall.length - replacementDraws)},
        naturalness: {strategy, draws, discards: history.filter(action => action.op === 'discard').length,
            hand_discards: history.filter((action, index) => action.op === 'discard'
                && history[index - 1]?.op === 'draw' && history[index - 1].tile !== action.tile).length}};
}

// 静态走查目标前的显式动作，只允许不改变摸牌顺序的动作，使逆向分配能按摸牌序号定位。
function walkPrefix(actions, dealer, winner) {
    let phase = 'discard';
    let seat = dealer;
    let draws = 0;
    for (const [index, action] of actions.entries()) {
        const path = '$.actions[' + index + ']';
        requireScene(['draw', 'discard', 'fill', 'advance'].includes(action?.op), 'target', path + '.op',
            '与 target 混合时只支持 draw、discard、fill、advance', {source: '$.target',
                hints: ['把副露、杠、和牌和流局留给纯 actions 场景，或删除 target', '终局由 target 自动生成']});
        if (action.op === 'draw') {
            requireScene(phase === 'draw', 'state', path, '当前无法摸牌', {hints: ['在 draw 前补一个 discard']});
            draws++;
            phase = 'discard';
        } else if (action.op === 'discard') {
            requireScene(phase === 'discard', 'state', path, '当前无法切牌', {hints: ['在 discard 前补一个 draw']});
            if (seat === winner)
                requireScene(action.tile === undefined && !action.riichi, 'target', path,
                    '目标座位在显式动作中只能摸切', {source: '$.target.seat',
                        hints: ['删除该动作的 tile 和 riichi，由 target 安排换牌与立直']});
            seat = (seat + 1) % 4;
            phase = 'draw';
        } else {
            requireScene(phase === 'draw', 'state', path, action.op + ' 需要等待普通摸牌的状态');
            draws += action.count ?? 0;
            seat = (seat + (action.count ?? 0)) % 4;
        }
    }
    return {draws, phase};
}

export function verifySceneReplay(plan, replay) {
    const actions = replay.data.data.actions.map(action => action.result ?? action);
    const terminal = actions.at(-1);
    const initialRound = actions[0]?.data;
    requireScene(actions[0]?.name === '.lq.RecordNewRound' && initialRound.chang === plan.round.chang
        && initialRound.ju === plan.round.ju
        && initialRound.ben === plan.round.ben, 'core', '$.actions', '离线核心局头与场景不一致');
    const wall = tiles(initialRound.paishan, '$.actions[0].paishan');
    const budget = new Map(copyBudget);
    for (const value of wall) budget.set(value, budget.get(value) - 1);
    requireScene([...budget.values()].every(count => count === 0), 'core', '$.actions[0].paishan',
        '回读完整牌山未通过独立牌张守恒检查');
    const actionNames = {draw: 'RecordDealTile', discard: 'RecordDiscardTile', chi: 'RecordChiPengGang',
        pon: 'RecordChiPengGang', open_kan: 'RecordChiPengGang', closed_kan: 'RecordAnGangAddGang',
        added_kan: 'RecordAnGangAddGang'};
    requireScene(actions.length === plan.state.history.length + 2, 'core', '$.actions', '回读动作数与计划不一致');
    for (const [index, step] of plan.state.history.entries()) {
        const actual = actions[index + 1];
        const path = '$.actions[' + index + ']';
        requireScene(actual.name === '.lq.' + actionNames[step.op] && actual.data.seat === step.seat,
            'core', path, '回读动作类别或座位与计划不一致');
        if (step.op === 'draw' || step.op === 'discard')
            requireScene(actual.data.tile === step.tile && Boolean(actual.data.is_liqi) === Boolean(step.riichi),
                'core', path, '回读摸切牌或立直标志与计划不一致');
    }
    if (plan.terminal.op === 'exhaustive')
        requireScene(terminal?.name === '.lq.RecordNoTile', 'core', '$.actions', '离线核心未记录荒牌流局');
    if (plan.terminal.op === 'win') {
        const win = terminal?.data?.hules?.find(item => item.seat === plan.terminal.winner);
        requireScene(win && win.zimo === plan.terminal.zimo && win.hu_tile === plan.terminal.winning_tile,
            'core', '$.actions', '离线核心和牌座位、方式或和牌张与场景不一致');
        requireScene(win.count > 0 && win.fans?.length > 0 && win.fans.every(fan => fan.id !== 9000),
            'invalid_win', '$.actions', '离线核心判定该和牌无效或没有役种');
        for (const id of plan.assertions.fan_ids ?? [])
            requireScene(win.fans?.some(fan => fan.id === id), 'assertion', '$.assertions.fan_ids', '缺少番种 ID ' + id);
    }
}

// Interactive inspection helpers for declarative tooling.
export function snapshotScene(plan) {
    requireScene(plan && plan.state && Array.isArray(plan.state.history), 'state', '$', '需要已编译场景');
    // Include all mutable planning fields so restoring a snapshot cannot leave
    // terminal metadata or derived counters from a later state behind.
    return structuredClone({state: plan.state, terminal: plan.terminal,
        assertions: plan.assertions, naturalness: plan.naturalness});
}

export function rollbackScene(plan, snapshot) {
    requireScene(plan && plan.state && snapshot, 'state', '$', '需要场景快照');
    // Accept the pre-M1 state-only snapshot shape for callers that persisted it.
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

export function legalActions(plan) {
    requireScene(plan && plan.state, 'state', '$', '需要已编译场景');
    if (plan.state.phase === 'finished' || plan.terminal?.op) return [];
    const seat = plan.state.seat;
    if (plan.state.phase === 'draw') return [{op: 'draw', seat}];
    const hand = plan.state.hand?.[seat] ?? [];
    return [...new Set(hand)].map(tile => ({op: 'discard', seat, tile}));
}
