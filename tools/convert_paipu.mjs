#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Adapted from majsoul-replay-editor/tools/convert_paipu.mjs.
// 本转换工具经唯一权利人授权采用 MIT，许可全文见仓库根目录 license。
// 依赖的离线生成核心也采用 MIT，见 src/LICENSE。

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {buildRuntime, runtimeRoot} from './build_replay_runtime.mjs';
import {checkPrivateOutput, writePrivate} from './lib/private_files.mjs';
import {pathToFileURL} from 'node:url';

const toolPath = fileURLToPath(import.meta.url);
const repoDir = path.dirname(path.dirname(toolPath));
const defaultSeed = 0x6d2b79f5;
const defaultVersion = 210715;

const usage = `Usage:
  node tools/convert_paipu.mjs <script.js> [options]

Options:
  -o, --output <path>       Output path (default: tools/.local/replays/<script>.paipu.json)
      --force               Allow replacing an existing output file
      --seed <uint32>       Fixed random seed (default: ${defaultSeed})
      --uuid <value>        Replay UUID placeholder
      --timestamp <seconds> Value for head.start_time (default: 0)
      --duration <seconds>  Replay duration for head.end_time (default: 1)
      --require-playable    Reject JSON incompatible with the selected playback options
      --legacy-replay-actions  Check compatibility with the legacy playback adapter
      --include-current     Also export an unclosed current round
      --probe-out <path>    Write scene probe snapshots (JSON) collected at round ends
      --timeout-ms <value>  Script execution time limit (default: 30000)
  -h, --help                Show this message

The input must be a trusted self-made replay script. Network fetchers such as
products/GetPaipuJSON.js are not replay generators and cannot be converted.`;

const fail = message => {
    throw new Error(message);
};

const parseInteger = (value, option, {min = 0, max = Number.MAX_SAFE_INTEGER} = {}) => {
    if (!/^(?:0x[0-9a-f]+|\d+)$/i.test(value))
        fail(`${option} must be a non-negative integer: ${value}`);
    const number = Number(value);
    if (!Number.isSafeInteger(number) || number < min || number > max)
        fail(`${option} is outside the supported range: ${value}`);
    return number;
};

const parseArgs = argv => {
    const options = {
        force: false,
        includeCurrent: false,
        output: undefined,
        seed: defaultSeed,
        duration: 1,
        timeoutMs: 30000,
        timestamp: 0,
        probeOut: undefined,
        uuid: undefined,
    };
    const positional = [];

    for (let index = 0; index < argv.length; index++) {
        const arg = argv[index];
        const value = () => {
            index++;
            if (index >= argv.length)
                fail(`${arg} requires a value`);
            return argv[index];
        };

        switch (arg) {
            case '-h':
            case '--help':
                return {help: true};
            case '-o':
            case '--output':
                options.output = value();
                break;
            case '--force':
                options.force = true;
                break;
            case '--seed':
                options.seed = parseInteger(value(), '--seed', {max: 0xffffffff});
                break;
            case '--uuid':
                options.uuid = value();
                break;
            case '--timestamp':
                options.timestamp = parseInteger(value(), '--timestamp');
                break;
            case '--duration':
                options.duration = parseInteger(value(), '--duration');
                break;
            case '--require-playable':
                options.requirePlayable = true;
                break;
            case '--legacy-replay-actions':
                options.legacyActions = true;
                break;
            case '--include-current':
                options.includeCurrent = true;
                break;
            case '--probe-out':
                options.probeOut = value();
                break;
            case '--timeout-ms':
                options.timeoutMs = parseInteger(value(), '--timeout-ms', {min: 1, max: 300000});
                break;
            default:
                if (arg.startsWith('-'))
                    fail(`unknown option: ${arg}`);
                positional.push(arg);
        }
    }

    if (positional.length !== 1)
        fail('exactly one input script is required');
    if (options.timestamp + options.duration > Number.MAX_SAFE_INTEGER)
        fail('--timestamp plus --duration exceeds the supported range');
    return {...options, script: positional[0]};
};

const clone = value => JSON.parse(JSON.stringify(value));

const deriveCharacterId = avatarId => {
    const numericAvatarId = Number(avatarId);
    if (!Number.isSafeInteger(numericAvatarId))
        return undefined;

    // Skin IDs use a hundred-based character slot: 40012101 -> 20000121
    // and the legacy six-digit form 400101 -> 200001. The final two digits
    // select the skin and are therefore ignored here.
    const characterSlot = Math.floor((numericAvatarId % 10000) / 100);
    if (numericAvatarId >= 40000000 && numericAvatarId < 50000000)
        return 20000100 + characterSlot;
    if (numericAvatarId >= 400000 && numericAvatarId < 500000)
        return 200000 + characterSlot;
    return undefined;
};

const normalizeAccount = (player, seat, warnings) => {
    const source = player ?? {};
    const avatarId = source.avatar_id ?? 400101;
    const character = source.character ?? {};
    const derivedCharid = deriveCharacterId(avatarId);
    const charid = derivedCharid ?? character.charid ?? 200001;
    if (derivedCharid === undefined && character.charid === undefined)
        warnings.push(`avatar_id ${avatarId} for seat ${seat} does not match a known skin ID pattern; using charid 200001`);

    return {
        account_id: source.account_id ?? 100000 + seat,
        seat,
        nickname: source.nickname ?? `电脑${seat}`,
        avatar_id: avatarId,
        character: {
            ...clone(character),
            charid,
            level: character.level ?? 5,
            exp: character.exp ?? 0,
            skin: character.skin ?? avatarId,
            is_upgraded: character.is_upgraded ?? true,
            extra_emoji: character.extra_emoji ?? [10, 11, 12],
        },
        title: source.title ?? 600001,
        level: clone(source.level ?? {id: 10503, score: 4500}),
        level3: clone(source.level3 ?? {id: 20503, score: 4500}),
        avatar_frame: source.avatar_frame ?? 0,
        verified: source.verified ?? 0,
        views: clone(source.views ?? []),
    };
};

const normalizeAction = action => {
    if (!action || typeof action.name !== 'string' || !Object.hasOwn(action, 'data'))
        fail('all_data contains an invalid replay action');

    const data = clone(action.data);
    // The editor's in-memory action uses seat as a convenience field. The
    // decoded old-client RecordNewRound schema already identifies it with ju.
    if (action.name.replace(/^\.lq\./, '') === 'RecordNewRound')
        delete data.seat;

    return {
        type: 1,
        result: {
            name: action.name.startsWith('.lq.') ? action.name : `.lq.${action.name}`,
            data,
        },
    };
};

const makeUuid = (scriptSource, seed) => {
    const digest = crypto.createHash('sha256').update(scriptSource).update(String(seed)).digest('hex');
    return `000000-${digest.slice(0, 8)}-${digest.slice(8, 12)}-4${digest.slice(12, 15)}-8${digest.slice(15, 18)}-${digest.slice(18, 30)}`;
};

const suitOrder = ['m', 'p', 's', 'z'];

// ['1m', '0m', '7z'] -> '01m7z'，与 begin_tiles 写法一致，便于对照脚本。
const compactTiles = tiles => {
    const groups = new Map();
    const other = [];
    for (const tile of tiles) {
        const match = /^([0-9])([mpsz])$/.exec(tile);
        if (!match) {
            other.push(tile);
            continue;
        }
        groups.set(match[2], (groups.get(match[2]) ?? '') + match[1]);
    }
    const text = suitOrder.filter(suit => groups.has(suit))
        .map(suit => [...groups.get(suit)].sort().join('') + suit).join('');
    return [text, ...other].filter(Boolean).join(' ');
};

const describeDiagnostics = (diagnostics, roundPrefix) => {
    // warn/error 全部保留；info 只保留失败小局的，例如“起手牌数量不够, 补全至14张”。
    const relevant = (diagnostics ?? []).filter(item =>
        item.level !== 'info' || (roundPrefix && item.message.startsWith(roundPrefix)));
    return relevant.slice(-20).map(item => `    [${item.level}] ${item.message}`);
};

const describeFailure = (payload, scriptPath, scriptSource) => {
    const {error, diagnostics, round} = payload;
    const lines = [`离线脚本执行失败: ${error.message}`];
    if (error.location) {
        const sourceLine = scriptSource.split(/\r?\n/)[error.location.line - 1];
        lines.push(`  位置: ${path.relative(process.cwd(), scriptPath) || scriptPath}:${error.location.line}`);
        if (sourceLine !== undefined)
            lines.push(`    ${error.location.line} | ${sourceLine.trim()}`);
    }
    if (Number.isInteger(error.completed_rounds))
        lines.push(`  已完成小局: ${error.completed_rounds}`);
    if (Array.isArray(round?.hands) && round.hands.some(hand => hand.length > 0)) {
        lines.push('  出错时手牌:');
        round.hands.forEach((hand, seat) => {
            const role = seat === round.dealer ? '庄' : '闲';
            lines.push(`    seat ${seat} (${role}) ${String(hand.length).padStart(2)} 张: ${compactTiles(hand)}`);
        });
    }
    const roundPrefix = /^(第\d+局)/.exec(error.message)?.[1];
    const notes = describeDiagnostics(diagnostics, roundPrefix);
    if (notes.length > 0)
        lines.push('  核心诊断:', ...notes);
    lines.push('  提示: 先核对该局 begin_tiles 的张数（庄家14张、闲家13张）和牌山顺序。');
    return lines.join('\n');
};

const parseWorkerOutput = buffer => {
    try {
        return JSON.parse(buffer.toString('utf8'));
    } catch {
        return undefined;
    }
};

const runReplayScript = async (scriptPath, scriptSource, options) => {
    buildRuntime();
    let output;
    try {
        output = execFileSync(process.execPath, [
            path.join(repoDir, 'tools', 'lib', 'replay_worker.mjs'),
            scriptPath, path.join(runtimeRoot, 'offline.js'), String(options.seed),
        ], {timeout: options.timeoutMs, maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe']});
    } catch (error) {
        if (error.code === 'ETIMEDOUT' || error.signal === 'SIGTERM')
            fail(`离线脚本超过 ${options.timeoutMs} ms 仍未结束；检查是否有死循环或未完成的 Promise，或调大 --timeout-ms`);
        const payload = error.stdout ? parseWorkerOutput(error.stdout) : undefined;
        if (payload && payload.ok === false && payload.error)
            fail(describeFailure(payload, scriptPath, scriptSource));
        const stderr = error.stderr?.toString('utf8').trim().split(/\r?\n/).slice(-8).join('\n    ');
        fail(`离线脚本执行失败（退出码 ${error.status ?? error.signal}）；仅支持可信的自制牌谱脚本` +
            (stderr ? `\n    ${stderr}` : ''));
    }
    const payload = parseWorkerOutput(output);
    if (!payload || payload.ok !== true)
        fail('离线脚本宿主没有返回有效结果');
    return payload;
};

const convert = async (options, replayDiagnostics) => {
    const scriptPath = path.resolve(options.script);
    if (path.extname(scriptPath) !== '.js')
        fail(`input must be a .js replay script: ${scriptPath}`);
    if (!fs.existsSync(scriptPath))
        fail(`input script does not exist: ${scriptPath}`);

    const scriptSource = fs.readFileSync(scriptPath, 'utf8');
    if (/\bfetchGameRecord\b|\bfetchData\s*\(/.test(scriptSource))
        fail('this is a network record fetcher, not a self-made replay generator');

    const {all_data: allData, diagnostics, probes} = await runReplayScript(scriptPath, scriptSource, options);
    if (!allData || !Array.isArray(allData.all_actions) || !Array.isArray(allData.player_datas) || !allData.config)
        fail('the script did not produce all_data in the replay-editor format');
    if (allData.all_actions.length === 0)
        fail('the script completed without any finished replay rounds');
    if (!Array.isArray(allData.cur_actions))
        fail('all_data.cur_actions must be an array');
    if (allData.cur_actions.length > 0 && !options.includeCurrent)
        fail('the script left a round unfinished; call a terminal action or pass --include-current');

    const rounds = allData.all_actions.map(round => {
        if (!Array.isArray(round) || round.length === 0)
            fail('all_data contains an empty completed round');
        return round;
    });
    if (options.includeCurrent && allData.cur_actions.length > 0)
        rounds.push(allData.cur_actions);

    const actionErrors = (diagnostics ?? []).filter(item => item.level === 'error');
    if (actionErrors.length)
        fail(actionErrors.map(item => item.message).join('\n'));
    const warnings = (diagnostics ?? []).filter(item => item.level === 'warn').map(item => item.message);
    const actions = rounds.flat().map(normalizeAction);
    const accounts = allData.player_datas.map((player, seat) => normalizeAccount(player, seat, warnings));
    const output = {
        head: {
            uuid: options.uuid ?? makeUuid(scriptSource, options.seed),
            start_time: options.timestamp,
            end_time: options.timestamp + options.duration,
            config: clone(allData.config),
            accounts,
            result: {players: clone(allData.players)},
        },
        data: {
            name: '.lq.GameDetailRecords',
            data: {
                version: defaultVersion,
                actions,
            },
        },
        data_url: '',
    };

    const compatibility = replayDiagnostics?.(output, options) ?? {errors: [], warnings: []};
    if (options.requirePlayable && compatibility.errors.length)
        fail(compatibility.errors.join('\n'));
    warnings.push(...compatibility.warnings, ...compatibility.errors);
    return {output, warnings, rounds: rounds.length, actions: actions.length, probes: Array.isArray(probes) ? probes : []};
};

export async function main({replayDiagnostics, outputRoot = repoDir, checkOutput = checkPrivateOutput} = {}) {
    let options;
    try {
        options = parseArgs(process.argv.slice(2));
        if (options.help) {
            console.log(replayDiagnostics ? usage : usage.replace(/^.*--(?:legacy-replay-actions|require-playable).*\n/gm, ''));
            return;
        }

        if (!replayDiagnostics && (options.requirePlayable || options.legacyActions))
            fail('Playback options require a client protocol adapter');
        const sourcePath = path.resolve(options.script);
        const outputPath = path.resolve(options.output ?? path.join(outputRoot, 'tools', '.local', 'replays',
            path.basename(sourcePath, '.js') + '.paipu.json'));
        if (sourcePath === outputPath)
            fail('output path must differ from the input script');
        checkOutput(outputPath);
        if (fs.existsSync(outputPath) && !options.force)
            fail(`output already exists: ${outputPath}; pass --force to replace it`);

        const {output, warnings, rounds, actions, probes} = await convert(options, replayDiagnostics);
        writePrivate(outputPath, `${JSON.stringify(output, null, 2)}\n`, {force: options.force});
        if (options.probeOut !== undefined) {
            const probePath = path.resolve(options.probeOut);
            checkOutput(probePath);
            writePrivate(probePath, `${JSON.stringify(probes)}\n`, {force: true});
        }
        console.log(`Wrote ${path.basename(outputPath)} (${rounds} rounds, ${actions} actions)`);
        for (const warning of warnings)
            console.warn(`Warning: ${warning}`);
    } catch (error) {
        console.error(`Conversion failed: ${error.message}`);
        process.exitCode = 1;
    }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
    await main();
