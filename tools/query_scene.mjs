// SPDX-License-Identifier: MIT
// 查询声明式场景状态，输出 JSON。和牌形判定和计分全部来自离线核心。
import fs from 'node:fs';
import {buildRuntime, runtimeRoot} from './build_replay_runtime.mjs';
import {continueScene, legalActions, planScene, SceneError} from './lib/scene_authoring.mjs';
import {compilePlan, compileScene} from './lib/scene_compiler.mjs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

const usage = `node tools/query_scene.mjs <command> ...
  legal_actions scene.json        部分场景（可无终局）的当前合法动作
  waits --hand <tiles>            13 张手牌的听牌，或 14 张手牌各切法的听牌
  shanten --hand <tiles>          向听数：-1 和了、0 听牌、1 以上的完整向听数
  score scene.json                编译并返回离线核心的和牌计分
  inspect scene.json              编译并返回终局状态、手牌、牌山和历史`;

const kinds = [...'mps'].flatMap(suit => Array.from({length: 9}, (_, n) => (n + 1) + suit))
    .concat(Array.from({length: 7}, (_, n) => (n + 1) + 'z'));
const simple = tile => tile.replace(/^0/, '5');

let core;
async function loadCore() {
    if (!core) {
        buildRuntime();
        core = await import(pathToFileURL(path.join(runtimeRoot, 'core', 'exported_utils.js')).href);
    }
    return core;
}

function parseHand(text) {
    if (typeof text !== 'string' || !/^(?:\s*(?:[0-9]+[mps]|[1-7]+z))*\s*$/.test(text))
        throw new SceneError('schema', '$.hand', '无效牌串', {hints: ['示例: "123m 456p 789s 1122z"']});
    const tiles = (text.replace(/\s/g, '').match(/[0-9]+[mpsz]/g) ?? [])
        .flatMap(group => Array.from(group.slice(0, -1), n => n + group.at(-1)));
    const counts = new Map();
    for (const tile of tiles) counts.set(simple(tile), (counts.get(simple(tile)) ?? 0) + 1);
    for (const [tile, count] of counts)
        if (count > 4) throw new SceneError('tile_budget', '$.hand', '同种牌超过 4 张 ' + tile);
    return tiles;
}

function waitsOf(calcHupai, tiles) {
    const counts = new Map();
    for (const tile of tiles) counts.set(simple(tile), (counts.get(simple(tile)) ?? 0) + 1);
    // 与核心 calcTingpai 一致：排除虚听（第五张）和十三不搭古役。
    return kinds.filter(tile => (counts.get(tile) ?? 0) < 4 && ![0, 12].includes(calcHupai([...tiles, tile])));
}


function handCounts(tiles) {
    const counts = Array(34).fill(0);
    for (const tile of tiles) counts[kinds.indexOf(simple(tile))]++;
    return counts;
}

function standardShantenFromCounts(counts) {
    let best = 8;
    const visit = (index, melds, taatsu, pair) => {
        while (index < 34 && counts[index] === 0) index++;
        if (index >= 34) {
            const capped = Math.min(taatsu, 4 - melds);
            best = Math.min(best, 8 - 2 * melds - capped - pair);
            return;
        }
        const rank = index < 27 ? index % 9 : 0;
        if (counts[index] >= 3) {
            counts[index] -= 3;
            visit(index, melds + 1, taatsu, pair);
            counts[index] += 3;
        }
        if (index < 27 && rank <= 6 && counts[index + 1] > 0 && counts[index + 2] > 0) {
            counts[index]--; counts[index + 1]--; counts[index + 2]--;
            visit(index, melds + 1, taatsu, pair);
            counts[index]++; counts[index + 1]++; counts[index + 2]++;
        }
        if (counts[index] >= 2) {
            counts[index] -= 2;
            if (!pair) visit(index, melds, taatsu, 1);
            else visit(index, melds, taatsu + 1, pair);
            counts[index] += 2;
        }
        if (index < 27 && rank <= 7 && counts[index + 1] > 0) {
            counts[index]--; counts[index + 1]--;
            visit(index, melds, taatsu + 1, pair);
            counts[index]++; counts[index + 1]++;
        }
        if (index < 27 && rank <= 6 && counts[index + 2] > 0) {
            counts[index]--; counts[index + 2]--;
            visit(index, melds, taatsu + 1, pair);
            counts[index]++; counts[index + 2]++;
        }
        counts[index]--;
        visit(index + 1, melds, taatsu, pair);
        counts[index]++;
    };
    visit(0, 0, 0, 0);
    return best;
}

function chiitoiShantenFromCounts(counts) {
    let pairs = 0, distinct = 0;
    for (const count of counts) {
        if (count > 0) distinct++;
        if (count >= 2) pairs++;
    }
    return 6 - pairs + Math.max(0, 7 - distinct);
}

function kokushiShantenFromCounts(counts) {
    const orphanIndexes = '19m19p19s1234567z'.replace(/[0-9]+[mpsz]/g, group => group.slice(0, -1).split('').map(rank => rank + group.at(-1)).join(' '))
        .split(' ').map(tile => kinds.indexOf(simple(tile)));
    let unique = 0, pair = 0;
    for (const index of orphanIndexes) {
        if (counts[index] > 0) unique++;
        if (counts[index] >= 2) pair = 1;
    }
    return 13 - unique - pair;
}

function shantenOfTiles(tiles) {
    const counts = handCounts(tiles);
    return Math.min(standardShantenFromCounts(counts), chiitoiShantenFromCounts(counts), kokushiShantenFromCounts(counts));
}

async function handQuery(command, tiles) {
    const {calcHupai} = await loadCore();
    if (tiles.length % 3 === 1) {
        const waits = waitsOf(calcHupai, tiles);
        if (command === 'waits') return {tiles: tiles.length, tenpai: waits.length > 0, waits};
        if (waits.length) return {shanten: 0, waits};
        const shanten = shantenOfTiles(tiles);
        if (shanten <= 1) {
            const improving = kinds.filter(draw => tiles.some((_, index) => {
                const next = [...tiles, draw];
                next.splice(index, 1);
                return waitsOf(calcHupai, next).length > 0;
            }));
            return {shanten, improving_tiles: improving};
        }
        return {shanten};
    }
    if (tiles.length % 3 === 2) {
        if (![0, 12].includes(calcHupai(tiles))) return command === 'waits'
            ? {tiles: tiles.length, complete: true, discards: []} : {shanten: -1};
        const discards = [];
        for (const tile of new Set(tiles)) {
            const rest = [...tiles];
            rest.splice(rest.indexOf(tile), 1);
            const waits = waitsOf(calcHupai, rest);
            if (waits.length) discards.push({discard: tile, waits});
        }
        if (command === 'waits') return {tiles: tiles.length, complete: false, discards};
        if (discards.length) return {shanten: 0, discards};
        let best = Infinity;
        for (const tile of new Set(tiles)) {
            const rest = [...tiles];
            rest.splice(rest.indexOf(tile), 1);
            best = Math.min(best, shantenOfTiles(rest));
        }
        return {shanten: best};
    }
    throw new SceneError('schema', '$.hand', '手牌张数需要为 3n+1 或 3n+2', {hints: ['门清 13 或 14 张，副露后相应减少 3 张']});
}

function readScene(file) {
    try {
        return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (error) {
        throw new SceneError('input', '$', error.message);
    }
}

async function main(args) {
    const [command, ...rest] = args;
    if (!command || command === '--help') return {usage};
    if (command === 'waits' || command === 'shanten') {
        if (rest.length !== 2 || rest[0] !== '--hand') throw new SceneError('arguments', '$', usage);
        return {command, ...(await handQuery(command, parseHand(rest[1])))};
    }
    if (!['legal_actions', 'score', 'inspect'].includes(command))
        throw new SceneError('arguments', '$', '未知子命令 ' + command, {hints: ['可用: legal_actions, waits, shanten, score, inspect']});
    if (rest.length !== 1) throw new SceneError('arguments', '$', usage);
    const scene = readScene(rest[0]);
    if (command === 'legal_actions') {
        const plan = planScene({...scene, allow_partial: true});
        const {calcHupai} = await loadCore();
        // 用离线核心实际编译候选和牌，过滤无役、振听等核心判定的无效和牌。
        const validateWin = action => {
            const clean = action.seats ? {op: 'win', seats: action.seats} : {op: 'win', seat: action.seat};
            try {
                compilePlan(continueScene(plan, [clean]));
                return true;
            } catch (error) {
                if (error instanceof SceneError) return false;
                throw error;
            }
        };
        const actions = legalActions(plan, {calcHupai, validateWin});
        const {seat, phase} = plan.state;
        return {command, seat, phase, terminal: plan.terminal ?? null, actions,
            note: '和牌候选已由离线核心校验役种与振听；切牌候选排除食替'};
    }
    if (command === 'score') {
        const {plan, replay, ledger, final} = compileScene(scene);
        const last = replay.data.data.actions.at(-1).result ?? replay.data.data.actions.at(-1);
        if (plan.terminal.op !== 'win') return {command, terminal: plan.terminal, result: last.name, ledger, final};
        const {hules, old_scores, delta_scores, scores} = last.data;
        return {command, terminal: plan.terminal,
            hules: hules.map(({seat, zimo, hu_tile, fans, fu, count, yiman, point_sum, title_id, hand, doras, li_doras}) =>
                ({seat, zimo, hu_tile, fans, fu, count, yiman, point_sum, title_id, hand, doras, li_doras})),
            old_scores, delta_scores, scores, ledger, final};
    }
    const {plan} = compileScene(scene);
    return {command, terminal: plan.terminal, state: plan.state, naturalness: plan.naturalness};
}

try {
    console.log(JSON.stringify(await main(process.argv.slice(2)), null, 2));
} catch (error) {
    console.error(JSON.stringify(error instanceof SceneError ? error : new SceneError('io', '$', error.message)));
    process.exitCode = 1;
}
