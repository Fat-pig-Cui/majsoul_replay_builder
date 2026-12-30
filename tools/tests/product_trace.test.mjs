// SPDX-License-Identifier: MIT
// 成品展开层门禁：trace 格式单元测试、索引与清单同步、抽样重新生成比对摘要、意图层场景比对。
import test from 'node:test';
import assert from 'node:assert/strict';
import {buildTrace, compactTiles, compareTraces, summarizeTrace} from '../lib/product_trace.mjs';
import {checkAgainstIndex, checkScenes, readIndex, readManifest, sampleNames} from '../product_trace.mjs';

const newRound = {name: 'RecordNewRound', data: {chang: 0, ju: 0, ben: 0, liqibang: 0, left_tile_count: 69,
    scores: [25000, 25000, 25000, 25000], doras: ['1z'],
    tiles0: ['1m', '2m', '3m', '4p', '5p', '6p', '7s', '8s', '9s', '2z', '2z', '5z', '5z', '1z'],
    tiles1: ['1m', '1m', '1m', '2p', '2p', '2p', '3s', '3s', '3s', '4s', '4s', '4s', '7z'],
    tiles2: ['9m', '9m', '9m', '9p', '9p', '9p', '9s', '9s', '1s', '1s', '1s', '6z', '6z'],
    tiles3: ['2m', '3m', '4m', '5m', '6m', '7m', '8m', '2s', '3s', '4s', '5s', '6s', '7z']}};

test('trace 逐步重放手牌、牌河、立直和结算', () => {
    const rounds = [[
        newRound,
        {name: 'RecordDiscardTile', data: {seat: 0, tile: '1z', moqie: false, is_liqi: true, is_wliqi: true, doras: ['1z']}},
        {name: 'RecordDealTile', data: {seat: 1, tile: '7z', left_tile_count: 68}},
    ]];
    rounds[0].push({name: 'RecordHule', data: {hules: [{seat: 1, zimo: true, hu_tile: '7z', hand: ['1m', '1m', '1m'],
        ming: [], liqi: false, fu: 40, count: 13, yiman: true, fans: [{id: 38, val: 1}], point_sum: 32000}],
    delta_scores: [-16000, 32000, -8000, -8000], scores: [8000, 57000, 17000, 17000]}});
    const {lines, issues} = buildTrace(rounds, {meta: {source: 'synthetic'}});
    assert.deepEqual(issues, []);
    assert.equal(lines[0].type, 'meta');
    assert.equal(lines[1].round, '东1-0');
    assert.equal(lines[2].op, 'discard');
    assert.equal(lines[2].double_riichi, true);
    assert.deepEqual(lines[2].river, ['1z']);
    assert.equal(lines[2].hand, '123m456p789s2255z');
    assert.equal(lines[3].hand, '111m222p333444s77z');
    assert.equal(lines[4].type, 'result');
    assert.deepEqual(lines[4].wins[0].fans, [{id: 38, name: '四暗刻', val: 1}]);
    assert.deepEqual(lines[4].scores, [8000, 57000, 17000, 17000]);
    const summary = summarizeTrace(lines, {});
    assert.deepEqual(summary.endings, ['tsumo']);
    assert.ok(summary.features.includes('double_riichi') && summary.features.includes('yakuman'));
});

test('手牌缺张时记录重放偏差而不是静默继续', () => {
    const {issues} = buildTrace([[newRound, {name: 'RecordDiscardTile', data: {seat: 0, tile: '9m'}}]]);
    assert.equal(issues.length, 1);
    assert.match(issues[0].message, /没有 9m/);
});

test('compactTiles 与 compareTraces', () => {
    assert.equal(compactTiles(['7z', '0m', '1m', 'bd']), '01m7z bd');
    const a = [{type: 'meta'}, {x: 1}, {x: 2}];
    assert.deepEqual(compareTraces(a, [{type: 'meta', other: true}, {x: 1}, {x: 2}]).equal, true);
    const diff = compareTraces(a, [{x: 1}, {x: 3}]);
    assert.equal(diff.common, 1);
    assert.deepEqual(diff.first_difference.expected, {x: 2});
});

test('trace 索引与成品清单逐项对应', () => {
    const manifest = readManifest();
    const index = readIndex();
    assert.equal(String(index.seed), String(manifest.seed));
    const covered = [...Object.keys(index.products), ...Object.keys(index.failures)].sort();
    assert.deepEqual(covered, Object.keys(manifest.scenarios).sort(), '运行 node tools/product_trace.mjs --all --write-index');
    for (const [name, entry] of Object.entries(index.products))
        assert.equal(entry.rounds, manifest.scenarios[name].rounds, `${name} 局数与清单不一致`);
});

test('trace 索引为每个成品保留可检索的意图和特征标签', () => {
    const index = readIndex();
    const entries = Object.entries(index.products);
    assert.equal(entries.length, Object.keys(readManifest().scenarios).length);
    for (const [name, entry] of entries) {
        assert.equal(typeof entry.intent, 'string', `${name} 缺少 intent`);
        assert.ok(entry.intent.trim().length > 0, `${name} 的 intent 为空`);
        assert.ok(Array.isArray(entry.tags) && entry.tags.length >= 2, `${name} 的 tags 信息不足`);
        assert.equal(typeof entry.players, 'number', `${name} 缺少 players 摘要`);
        assert.ok(Array.isArray(entry.features), `${name} 缺少 features 摘要`);
        assert.ok(Array.isArray(entry.endings), `${name} 缺少 endings 摘要`);
    }
});

test('抽样重新生成 trace 与索引摘要一致', async () => {
    const names = sampleNames(Object.keys(readManifest().scenarios), 6);
    assert.deepEqual(await checkAgainstIndex(names, readIndex()), []);
});

test('意图层场景编译结果与成品 trace 一致', async () => {
    const results = await checkScenes();
    assert.ok(results.length > 0);
    for (const result of results) assert.ok(result.ok, `${result.file}: ${result.message}`);
});
