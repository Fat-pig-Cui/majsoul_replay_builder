#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// 成品展开层工具：用离线核心执行 products/ 脚本（与 convert_paipu.mjs 同一 worker 和种子），
// 输出 trace JSONL，并维护 products/trace_index.json 中的标签与摘要。格式见 docs/product_trace_format.md。
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {pathToFileURL} from 'node:url';
import {buildRuntime, repositoryRoot, runtimeRoot} from './build_replay_runtime.mjs';
import {checkPrivateOutput, writePrivate} from './lib/private_files.mjs';
import {compileScene} from './lib/scene_compiler.mjs';
import {buildTrace, compareTraces, makeFanNamer, roundsFromReplay, summarizeTrace, toJsonl} from './lib/product_trace.mjs';

const run = promisify(execFile);
const productsRoot = path.join(repositoryRoot, 'products');
const manifestPath = path.join(productsRoot, 'manifest.json');
const indexPath = path.join(productsRoot, 'trace_index.json');
const defaultOutDir = path.join(repositoryRoot, 'tools', '.local', 'traces');
const scenesRoot = path.join(productsRoot, 'scenes');
const worker = path.join(repositoryRoot, 'tools', 'lib', 'replay_worker.mjs');

const usage = `Usage:
  node tools/product_trace.mjs <script.js | replay.paipu.json> [-o out.trace.jsonl] [--seed N]
  node tools/product_trace.mjs --all [--out-dir DIR] [--write-index]
  node tools/product_trace.mjs --check [--sample N | --full]
  node tools/product_trace.mjs --scenes

单个输入不带 -o 时输出到标准输出。--all 默认写入 tools/.local/traces/，
--write-index 重写 products/trace_index.json。--check 重新生成并与索引中的摘要比对，
默认抽样 8 个，--full 检查全部。--scenes 编译 products/scenes/*.scene.json
并与对应成品的 trace 逐行比对。`;

export const readManifest = () => JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
export const readIndex = () => JSON.parse(fs.readFileSync(indexPath, 'utf8'));

let fanNamerPromise;
async function fanNamer() {
    fanNamerPromise ??= (async () => {
        buildRuntime();
        const {DIYFans, guobiaoFans} = await import(pathToFileURL(path.join(runtimeRoot, 'core', 'constants.js')).href);
        return makeFanNamer([DIYFans(), guobiaoFans()]);
    })();
    return fanNamerPromise;
}

/** 执行一个可信脚本，返回 worker 的 payload。失败时抛出带核心错误信息的 Error。 */
export async function executeScript(scriptPath, seed) {
    buildRuntime();
    try {
        const {stdout} = await run(process.execPath, [worker, scriptPath, path.join(runtimeRoot, 'offline.js'), String(seed)],
            {timeout: 60000, maxBuffer: 256 * 1024 * 1024});
        return JSON.parse(stdout);
    } catch (error) {
        let payload;
        try { payload = JSON.parse(error.stdout); } catch { /* 非 JSON 输出 */ }
        const detail = payload?.error ? `${payload.error.message}${payload.error.location ? ` (line ${payload.error.location.line})` : ''}` : (error.killed ? 'timeout' : error.message);
        throw new Error(detail);
    }
}

const sha256 = text => crypto.createHash('sha256').update(text).digest('hex');

/** 由 worker 的 all_data 或牌谱 JSON 生成 trace 文本与摘要。 */
export async function traceFromData(data, meta) {
    const rounds = roundsFromReplay(data);
    const config = data.config ?? data.head?.config ?? {};
    const {lines, issues} = buildTrace(rounds, {meta: {...meta, mode: config.mode?.mode ?? null}, fanName: await fanNamer()});
    const text = toJsonl(lines);
    return {text, lines, issues, summary: summarizeTrace(lines, config.mode?.detail_rule), sha256: sha256(text)};
}

export async function traceProduct(name, seed) {
    const payload = await executeScript(path.join(productsRoot, name), seed);
    const errors = (payload.diagnostics ?? []).filter(item => item.level === 'error');
    if (errors.length) throw new Error(errors.map(item => item.message).join('; '));
    return traceFromData(payload.all_data, {source: `products/${name}`, seed: Number(seed)});
}

async function mapLimit(items, limit, fn) {
    const results = new Array(items.length);
    let next = 0;
    await Promise.all(Array.from({length: Math.min(limit, items.length)}, async () => {
        while (next < items.length) {
            const index = next++;
            results[index] = await fn(items[index], index);
        }
    }));
    return results;
}

const concurrency = () => Math.max(1, Math.min(8, os.availableParallelism?.() ?? 4));

export async function traceAll(names, seed) {
    return mapLimit(names, concurrency(), async name => {
        try { return {name, ...(await traceProduct(name, seed))}; }
        catch (error) { return {name, error: error.message}; }
    });
}

const outName = name => name.replace(/\.js$/, '.trace.jsonl');

/** 按固定步长抽样，避免随机性；总包含第一个和最后一个。 */
export function sampleNames(names, count) {
    if (count >= names.length) return names;
    const step = (names.length - 1) / (count - 1);
    return [...new Set(Array.from({length: count}, (_, i) => names[Math.round(i * step)]))];
}

// 目录名即上游的主题分组，作为初始标签；运行时特征标签用于让索引可直接检索。
const pathTags = name => name.split('/').slice(0, -1).filter(part => !['template.js'].includes(part));

const ruleTagNames = new Map([
    ['chuanma', 'chuanma'], ['_guobiao', 'guobiao'], ['guyi_mode', 'guyi'],
    ['wanxiangxiuluo_mode', 'activity:wanxiangxiuluo'], ['yongchang_mode', 'activity:yongchang'],
    ['tianming_mode', 'activity:tianming'], ['hunzhiyiji_mode', 'activity:hunzhiyiji'],
    ['zhanxing', 'activity:zhanxing'], ['baopaishuangren_mode', 'activity:baopaishuangren'],
]);

const inferredTags = (name, summary) => [...new Set([
    ...pathTags(name),
    summary.players ? `${summary.players}P` : null,
    ...summary.rules.map(rule => ruleTagNames.get(rule) ?? `rule:${rule}`),
    ...summary.features.map(feature => `feature:${feature}`),
    ...summary.endings.map(ending => `ending:${ending}`),
].filter(Boolean))];

const inferredIntent = summary => {
    const players = summary.players ? `${summary.players} 人` : '未知人数';
    const rules = summary.rules.length ? `，规则 ${summary.rules.join('、')}` : '';
    const endings = summary.endings.length ? `，结局 ${summary.endings.join('、')}` : '';
    const features = summary.features.length ? `，动作/特征 ${summary.features.slice(0, 6).join('、')}` : '';
    const fans = summary.fans.length ? `，包含 ${summary.fans.slice(0, 6).map(item => item.name ?? item.id).join('、')}` : '';
    return `合成牌谱示范：${players}离线对局${rules}${endings}${features}${fans}。`;
};

function indexEntry(result, previous) {
    return {
        // 既有人工内容优先保留，否则使用 trace 摘要生成可检索的说明。
        intent: previous?.intent || inferredIntent(result.summary),
        tags: previous?.tags?.length ? [...new Set([...previous.tags, ...inferredTags(result.name, result.summary)])]
            : inferredTags(result.name, result.summary),
        ...result.summary,
        trace_sha256: result.sha256,
    };
}

async function main(argv) {
    const args = [...argv];
    const take = flag => {
        const index = args.indexOf(flag);
        if (index < 0) return undefined;
        const [, value] = args.splice(index, 2);
        if (value === undefined) throw new Error(`${flag} 需要参数`);
        return value;
    };
    const has = flag => {
        const index = args.indexOf(flag);
        if (index >= 0) args.splice(index, 1);
        return index >= 0;
    };
    if (has('-h') || has('--help')) return console.log(usage);
    const manifest = readManifest();
    const seed = take('--seed') ?? manifest.seed;
    const names = Object.keys(manifest.scenarios);

    if (has('--all')) {
        const outDir = path.resolve(take('--out-dir') ?? defaultOutDir);
        const writeIndex = has('--write-index');
        if (args.length) throw new Error(`未知参数: ${args.join(' ')}`);
        const results = await traceAll(names, seed);
        const failures = results.filter(r => r.error);
        const previous = fs.existsSync(indexPath) ? readIndex().products : {};
        const products = {};
        for (const result of results) {
            if (result.error) continue;
            const target = path.join(outDir, outName(result.name));
            checkPrivateOutput(target);
            writePrivate(target, result.text, {force: true});
            if (result.issues.length) console.warn(`重放偏差 ${result.name}: ${result.issues.length} 处，首个 ${JSON.stringify(result.issues[0])}`);
            products[result.name] = indexEntry(result, previous[result.name]);
        }
        for (const failure of failures) console.error(`执行失败 ${failure.name}: ${failure.error}`);
        console.log(`trace: ${results.length - failures.length}/${results.length} 成功，写入 ${path.relative(process.cwd(), outDir) || '.'}`);
        if (writeIndex) {
            const index = {format: 1, seed: Number(seed), generator: 'tools/product_trace.mjs',
                failures: Object.fromEntries(failures.map(f => [f.name, f.error])), products};
            fs.writeFileSync(indexPath, JSON.stringify(index, null, 1) + '\n');
            console.log(`已更新 ${path.relative(process.cwd(), indexPath)}`);
        }
        if (failures.length) process.exitCode = 1;
        return;
    }

    if (has('--check')) {
        const full = has('--full');
        const sample = Number(take('--sample') ?? 8);
        if (args.length) throw new Error(`未知参数: ${args.join(' ')}`);
        const index = readIndex();
        const selected = full ? names : sampleNames(names, sample);
        const mismatches = await checkAgainstIndex(selected, index);
        for (const message of mismatches) console.error(message);
        console.log(`trace check: ${selected.length - mismatches.length}/${selected.length} 一致`);
        if (mismatches.length) process.exitCode = 1;
        return;
    }

    if (has('--scenes')) {
        const results = await checkScenes(seed);
        let failed = 0;
        for (const r of results) {
            const status = r.ok ? 'ok' : 'FAIL';
            if (!r.ok) failed++;
            console.log(`${status} ${r.file}: ${r.message}`);
        }
        if (failed) process.exitCode = 1;
        return;
    }

    const output = take('-o') ?? take('--output');
    if (args.length !== 1) throw new Error('需要一个输入文件；见 --help');
    const input = path.resolve(args[0]);
    let result;
    if (input.endsWith('.js')) {
        const payload = await executeScript(input, seed);
        result = await traceFromData(payload.all_data, {source: path.relative(repositoryRoot, input).split(path.sep).join('/'), seed: Number(seed)});
    } else {
        result = await traceFromData(JSON.parse(fs.readFileSync(input, 'utf8')), {source: path.basename(input)});
    }
    for (const issue of result.issues) console.warn(`重放偏差: ${JSON.stringify(issue)}`);
    if (output) writePrivate(output, result.text, {force: true});
    else process.stdout.write(result.text);
}

export const listScenes = () => fs.existsSync(scenesRoot)
    ? fs.readdirSync(scenesRoot).filter(name => name.endsWith('.scene.json')).sort() : [];

/**
 * 意图层一致性：编译场景、生成 trace，与成品脚本的 trace 比对。
 * compare 为 full 时要求逐行一致；prefix 时要求至少 min_common_lines 行一致（已知偏差写在 known_divergence）。
 */
export async function checkScenes(seed = readManifest().seed) {
    const results = [];
    for (const file of listScenes()) {
        const doc = JSON.parse(fs.readFileSync(path.join(scenesRoot, file), 'utf8'));
        const name = doc.source.replace(/^products\//, '');
        try {
            const original = await traceProduct(name, seed);
            const {replay} = compileScene(doc.scene);
            const compiled = await traceFromData(replay, {source: `products/scenes/${file}`});
            const cmp = compareTraces(original.lines, compiled.lines);
            const ok = doc.compare === 'full' ? cmp.equal : cmp.common >= (doc.min_common_lines ?? cmp.total);
            results.push({file, ok, comparison: cmp,
                message: cmp.equal ? `与 ${doc.source} 逐行一致（${cmp.total} 行）`
                    : `共同前缀 ${cmp.common}/${cmp.total} 行，首个差异在第 ${cmp.first_difference.line} 行` +
                      (doc.compare === 'prefix' ? `（要求至少 ${doc.min_common_lines} 行）` : '')});
        } catch (error) {
            results.push({file, ok: false, message: error.message});
        }
    }
    return results;
}

export async function checkAgainstIndex(selected, index) {
    const results = await traceAll(selected, index.seed);
    const messages = [];
    for (const result of results) {
        const expected = index.products[result.name];
        const knownFailure = index.failures?.[result.name];
        if (result.error) {
            if (!knownFailure) messages.push(`${result.name}: 执行失败 ${result.error}`);
            continue;
        }
        if (!expected) { messages.push(`${result.name}: 索引中缺少条目，运行 --all --write-index`); continue; }
        if (result.issues.length) messages.push(`${result.name}: 重放偏差 ${JSON.stringify(result.issues[0])}`);
        if (expected.trace_sha256 !== result.sha256)
            messages.push(`${result.name}: trace 摘要变化（索引 ${expected.trace_sha256.slice(0, 12)}，现 ${result.sha256.slice(0, 12)}）`);
    }
    return messages;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    main(process.argv.slice(2)).catch(error => {
        console.error(`product_trace failed: ${error.message}`);
        process.exitCode = 1;
    });
}
