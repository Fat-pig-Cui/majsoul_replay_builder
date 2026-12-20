// SPDX-License-Identifier: MIT
// 查询声明式场景状态，输出 JSON。和牌形判定和计分全部来自离线核心。
import fs from 'node:fs';
import {buildRuntime, runtimeRoot} from './build_replay_runtime.mjs';
import {legalActions, planScene, SceneError} from './lib/scene_authoring.mjs';
import {compileScene} from './lib/scene_compiler.mjs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

const usage = `node tools/query_scene.mjs <command> ...
  legal_actions scene.json        部分场景（可无终局）的当前合法动作
  waits --hand <tiles>            13 张手牌的听牌，或 14 张手牌各切法的听牌
  shanten --hand <tiles>          向听数：-1 和了、0 听牌、1 一向听，更大时为 null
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

async function handQuery(command, tiles) {
    const {calcHupai} = await loadCore();
    if (tiles.length % 3 === 1) {
        const waits = waitsOf(calcHupai, tiles);
        if (command === 'waits') return {tiles: tiles.length, tenpai: waits.length > 0, waits};
        if (waits.length) return {shanten: 0, waits};
        // 一向听：存在一次进张和一次切牌后听牌。
        const improving = kinds.filter(draw => tiles.some((_, index) => {
            const next = [...tiles, draw];
            next.splice(index, 1);
            return waitsOf(calcHupai, next).length > 0;
        }));
        return {shanten: improving.length ? 1 : null, improving_tiles: improving,
            note: improving.length ? undefined : '两向听或更差，当前只计算到一向听'};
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
        return {shanten: null, note: '14 张手牌切一张后不听牌，当前只对 13 张手牌计算一向听'};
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
        const actions = legalActions(plan);
        const {seat, phase, hand} = plan.state;
        // 摸牌后手牌成和牌形时，补充自摸候选；役种由 score 子命令经核心核定。
        if (phase === 'discard' && !plan.terminal && ![0, 12].includes(calcHupai(hand[seat])))
            actions.push({op: 'win', seat, note: '和牌形成立，役种需用 score 核定'});
        return {command, seat, phase, terminal: plan.terminal ?? null, actions};
    }
    if (command === 'score') {
        const {plan, replay} = compileScene(scene);
        const last = replay.data.data.actions.at(-1).result ?? replay.data.data.actions.at(-1);
        if (plan.terminal.op !== 'win') return {command, terminal: plan.terminal, result: last.name};
        const {hules, old_scores, delta_scores, scores} = last.data;
        return {command, terminal: plan.terminal,
            hules: hules.map(({seat, zimo, hu_tile, fans, fu, count, yiman, point_sum, title_id, hand, doras, li_doras}) =>
                ({seat, zimo, hu_tile, fans, fu, count, yiman, point_sum, title_id, hand, doras, li_doras})),
            old_scores, delta_scores, scores};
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
