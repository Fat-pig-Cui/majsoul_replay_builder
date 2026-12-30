// SPDX-License-Identifier: MIT
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {compareNaturalness, planScene, SceneError, splitReplayRounds, verifyRoundReplay, verifySceneReplay} from './scene_authoring.mjs';
import {validateSchema} from './scene_schema.mjs';
import {checkFinalResult, checkResultAssertions, verifyRoundLedger} from './scene_results.mjs';
import {generateStandardCandidates} from './target_solver.mjs';

const converter = fileURLToPath(new URL('../convert_paipu.mjs', import.meta.url));

/** 规划、按自然度排序后交给离线核心转换并回读核验。失败时继续尝试剩余候选。 */
export function compileScene(scene) {
    if (scene && typeof scene === 'object' && scene.rounds !== undefined) return compileMatch(scene);
    const targetFans = scene?.target?.fans;
    if (targetFans !== undefined) return compileTargetFans(scene, targetFans);
    const targets = scene?.target_candidates;
    if (targets === undefined) return compileOne(scene);
    if (!Array.isArray(targets) || targets.length < 1 || targets.length > 16 || scene.target !== undefined)
        throw new SceneError('schema', '$.target_candidates', '需要 1–16 个候选且不能同时指定 target',
            {hints: ['删除 target，或把它移入 target_candidates']});
    const {target_candidates: _, ...common} = scene;
    const failures = [];
    const planned = [];
    for (const target of targets) {
        try { planned.push({target, plan: planScene({...common, target})}); }
        catch (error) {
            if (!(error instanceof SceneError)) throw error;
            failures.push(error.toJSON());
        }
    }
    planned.sort((left, right) => compareNaturalness(left.plan.naturalness, right.plan.naturalness));
    for (const {plan} of planned) {
        try {
            return compilePlan(plan);
        } catch (error) {
            if (!(error instanceof SceneError)) throw error;
            failures.push(error.toJSON());
        }
    }
    throw new SceneError('unsatisfied', '$.target_candidates', JSON.stringify(failures),
        {hints: ['逐个查看候选失败原因并修改对应 target']});
}


function compileTargetFans(scene, fans) {
    if (!Array.isArray(fans) || !fans.length || scene.target_candidates !== undefined)
        throw new SceneError('schema', '$.target.fans', '需要非空番种目标数组');
    const {fans: _, ...target} = scene.target;
    const candidates = generateStandardCandidates(fans, target.winning_tile);
    const failures = [];
    for (const concealed of candidates) {
        try {
            const assertions = {...(scene.assertions ?? {}), fans};
            return compileOne({...scene, assertions, target: {...target, concealed_before_win: concealed}});
        } catch (error) {
            if (!(error instanceof SceneError)) throw error;
            failures.push(error.toJSON());
        }
    }
    throw new SceneError('unsatisfied', '$.target.fans', JSON.stringify({candidates: candidates.length, failures: failures.slice(-8)}),
        {hints: ['减少番种约束，或改用 concealed_before_win 直接指定和牌前手牌']});
}

function compileOne(scene) {
    return compilePlan(planScene(scene));
}

function runConverter(source, seed, {includeCurrent = false} = {}) {
    const directory = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'replay_scene_'));
    try {
        const generated = path.join(directory, 'scene.js');
        const converted = path.join(directory, 'scene.paipu.json');
        const probeFile = path.join(directory, 'probe.json');
        fs.writeFileSync(generated, source, {mode: 0o600});
        const args = [converter, generated, '--seed', String(seed), '-o', converted, '--force', '--probe-out', probeFile];
        if (includeCurrent) args.push('--include-current');
        try {
            execFileSync(process.execPath, args, {encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']});
        } catch (error) {
            throw new SceneError('core', '$.actions', error.stderr?.trim() || error.message);
        }
        const replay = JSON.parse(fs.readFileSync(converted, 'utf8'));
        const probes = fs.existsSync(probeFile) ? JSON.parse(fs.readFileSync(probeFile, 'utf8')) : [];
        return {replay, probes};
    } finally {
        fs.rmSync(directory, {recursive: true, force: true});
    }
}

/** 编译已有计划（包括从中途状态继续得到的计划），交给离线核心转换并回读核验。 */
export function compilePlan(plan) {
    try {
        const {replay, probes} = runConverter(plan.source, plan.seed);
        verifySceneReplay(plan, replay);
        const records = replay.data.data.actions.map(action => action.result ?? action);
        const probe = probes[0];
        const ledger = verifyRoundLedger(plan, records, probe, plan.rules);
        checkResultAssertions(plan, records, probe);
        const final = checkFinalResult(plan, replay);
        return {plan, replay, ledger, final, probes};
    } catch (error) {
        if (error instanceof SceneError && error.state === undefined) error.state = plan.state;
        throw error;
    }
}

const matchFields = ['version', 'seed', 'players', 'rules', 'mode', 'strategy', 'initial', 'rounds', 'final'];
const singleOnlyFields = ['dealer', 'round', 'hands', 'wall', 'actions', 'target', 'target_candidates', 'after_target',
    'assertions', 'constraints', 'scores', 'allow_partial'];
const expectKeys = ['chang', 'ju', 'ben', 'riichi_sticks', 'scores'];

function integerField(value, min, max, path) {
    if (!Number.isInteger(value) || value < min || value > max)
        throw new SceneError('schema', path, `需要 ${min}–${max} 的整数`);
    return value;
}

function checkExpect(expect, state, k, players) {
    if (expect === undefined) return;
    for (const key of expectKeys) {
        if (expect[key] === undefined) continue;
        const derived = state[key];
        const ok = key === 'scores'
            ? Array.isArray(expect.scores) && expect.scores.length === players && expect.scores.every((value, seat) => value === derived[seat])
            : expect[key] === derived;
        if (!ok)
            throw new SceneError('assertion', `$.rounds[${k}].expect.${key}`,
                `第 ${k + 1} 局起始状态断言失败: ${key}`, {hints: [`核心推导值: ${JSON.stringify(derived)}`]});
    }
}

function prefixRoundError(error, k) {
    if (!(error instanceof SceneError)) return error;
    const scoped = new Set(['actions', 'assertions', 'constraints', 'hands', 'wall', 'target', 'target_candidates',
        'strategy', 'after_target', 'ledger']);
    const rewrite = value => {
        if (typeof value !== 'string' || !value.startsWith('$.')) return value;
        const rest = value.slice(2);
        const segment = rest.split(/[.[]/)[0];
        if (segment === 'round') return `$.rounds[${k}].expect` + rest.slice('round'.length);
        if (segment === 'scores') return `$.rounds[${k}].expect.scores` + rest.slice('scores'.length);
        if (scoped.has(segment)) return `$.rounds[${k}].${rest}`;
        return value;
    };
    error.path = rewrite(error.path);
    if (error.source !== undefined) error.source = rewrite(error.source);
    return error;
}

function validateMatch(scene) {
    const schemaError = validateSchema(scene);
    if (schemaError) throw new SceneError('schema', schemaError.path, schemaError.message, {hints: schemaError.hints});
    for (const key of Object.keys(scene)) {
        if (matchFields.includes(key)) continue;
        if (singleOnlyFields.includes(key))
            throw new SceneError('schema', '$.' + key, '多局场景不能同时使用单局字段 ' + key,
                {hints: ['把该字段移入 rounds 中对应的一局，或删除 rounds 使用单局场景']});
        throw new SceneError('schema', '$.', '未知字段 ' + key, {hints: ['允许的字段: ' + matchFields.join(', ')]});
    }
    if (scene.version !== 1) throw new SceneError('schema', '$.version', '仅支持版本 1');
    const players = scene.players ?? 4;
    if (players !== 3 && players !== 4) throw new SceneError('schema', '$.players', '当前支持四麻和三麻');
    const defaultPoint = players === 4 ? 25000 : 35000;
    const initial = scene.initial ?? {};
    for (const key of Object.keys(initial))
        if (!['chang', 'ju', 'ben', 'riichi_sticks', 'scores'].includes(key))
            throw new SceneError('schema', '$.initial.' + key, '未知字段');
    const state = {
        chang: integerField(initial.chang ?? 0, 0, 3, '$.initial.chang'),
        ju: integerField(initial.ju ?? 0, 0, players - 1, '$.initial.ju'),
        ben: integerField(initial.ben ?? 0, 0, 99, '$.initial.ben'),
        riichi_sticks: integerField(initial.riichi_sticks ?? 0, 0, 64, '$.initial.riichi_sticks'),
        scores: Array(players).fill(defaultPoint),
    };
    if (initial.scores !== undefined) {
        if (!Array.isArray(initial.scores) || initial.scores.length !== players
            || !initial.scores.every(value => Number.isInteger(value) && value >= 0 && value <= 1e9))
            throw new SceneError('schema', '$.initial.scores', `需要 ${players} 个非负整数点数`);
        state.scores = [...initial.scores];
    }
    const rules = scene.rules ?? {};
    if (!rules || typeof rules !== 'object' || Array.isArray(rules))
        throw new SceneError('schema', '$.rules', '需要规则对象');
    for (const key of ['_chang_ju_ben_num_', '_scores_'])
        if (rules[key] !== undefined)
            throw new SceneError('schema', '$.rules.' + key, '请改用场景字段声明初始场况',
                {hints: ['多局场景使用 initial；单局场景使用 round 与 scores']});
    if (!Array.isArray(scene.rounds) || scene.rounds.length < 1 || scene.rounds.length > 20)
        throw new SceneError('schema', '$.rounds', '需要 1–20 局');
    if (scene.strategy !== undefined) {
        const strategy = scene.strategy;
        const ok = typeof strategy === 'string'
            ? ['tsumogiri', 'shape', 'defense'].includes(strategy)
            : Array.isArray(strategy) && strategy.length === players && strategy.every(item => ['tsumogiri', 'shape', 'defense'].includes(item));
        if (!ok) throw new SceneError('schema', '$.strategy', `需要一个策略名或按座位排列的 ${players} 个策略名`);
    }
    return {players, state, rules, mode: scene.mode ?? 'strict', seed: integerField(scene.seed ?? 1, 0, 0xffffffff, '$.seed')};
}

/**
 * 多局场景：逐局规划，借助离线核心自动继承跨局点数、本场、供托和亲家。
 * 每局结束用核心推进后的下一局局头（RecordNewRound）取得继承状态，不自行重算结算。
 */
function compileMatch(scene) {
    const {players, state: initialState, rules, mode, seed} = validateMatch(scene);
    const roundCount = scene.rounds.length;
    const verifyMatch = (plans, bodies, configLines) => {
        const source = configLines + bodies.join('');
        const {replay, probes} = runConverter(source, seed);
        const roundRecords = splitReplayRounds(replay);
        if (roundRecords.length !== plans.length)
            throw new SceneError('core', '$.rounds', `核心回读局数 ${roundRecords.length} 与场景 ${plans.length} 不一致`);
        const ledgers = [];
        for (const [k, plan] of plans.entries()) {
            try {
                verifyRoundReplay(plan, roundRecords[k]);
                ledgers.push(verifyRoundLedger(plan, roundRecords[k], probes[k], rules));
                checkResultAssertions(plan, roundRecords[k], probes[k]);
            } catch (error) {
                if (error instanceof SceneError && error.state === undefined) error.state = plan.state;
                throw prefixRoundError(error, k);
            }
        }
        const last = plans.at(-1);
        const matchPlan = {...last, source, rounds: plans, final: scene.final, ledger: ledgers};
        let final;
        try {
            final = checkFinalResult(matchPlan, replay);
        } catch (error) {
            if (error instanceof SceneError && error.state === undefined) error.state = last.state;
            throw error;
        }
        return {plan: matchPlan, replay, ledger: ledgers, final, probes};
    };
    const solve = (k, state, plans, bodies, configLines) => {
        const roundInput = scene.rounds[k];
        const {expect, ...round} = roundInput;
        checkExpect(expect, state, k, players);
        const subScene = {
            version: 1, seed: (seed + k) >>> 0, players, rules, mode, dealer: state.ju,
            ...round,
            round: {chang: state.chang, ju: state.ju, ben: state.ben, riichi_sticks: state.riichi_sticks},
            scores: state.scores,
        };
        const strategy = round.strategy ?? scene.strategy;
        if (strategy !== undefined) subScene.strategy = strategy;
        let candidates;
        if (round.target_candidates !== undefined) {
            if (!Array.isArray(round.target_candidates) || round.target_candidates.length < 1
                || round.target_candidates.length > 16 || round.target !== undefined)
                throw prefixRoundError(new SceneError('schema', '$.target_candidates', '需要 1–16 个候选且不能同时指定 target'), k);
            candidates = round.target_candidates;
        } else {
            candidates = [subScene.target === undefined ? null : subScene.target];
        }
        const common = {...subScene};
        delete common.target;
        delete common.target_candidates;
        const failures = [];
        const plannedCandidates = [];
        for (const target of candidates) {
            try {
                const plan = target === null ? planScene(common) : planScene({...common, target});
                plannedCandidates.push({target, plan});
            } catch (error) {
                if (!(error instanceof SceneError)) throw error;
                failures.push(error.toJSON());
            }
        }
        plannedCandidates.sort((left, right) => compareNaturalness(left.plan.naturalness, right.plan.naturalness));
        for (const {plan} of plannedCandidates) {
            const nextPlans = [...plans, plan];
            const nextBodies = [...bodies, plan.roundLines];
            let nextConfig = configLines;
            if (!nextConfig) nextConfig = plan.source.slice(0, plan.source.length - plan.roundLines.length);
            try {
                if (k === roundCount - 1) return verifyMatch(nextPlans, nextBodies, nextConfig);
                // 追加一个随机起手的探针局，读取核心推进后的下一局局头。
                const probeSource = nextConfig + nextBodies.join('') + 'randomPaishan()\n';
                let probeResult;
                try {
                    probeResult = runConverter(probeSource, seed, {includeCurrent: true});
                } catch (error) {
                    if (error instanceof SceneError) error.path = `$.rounds[${k}]`;
                    throw error;
                }
                const probeRounds = splitReplayRounds(probeResult.replay);
                const nextRecords = probeRounds.at(-1);
                if (!nextRecords?.[0] || nextRecords[0].name !== '.lq.RecordNewRound')
                    throw new SceneError('core', `$.rounds[${k + 1}]`, '无法从核心取得下一局局头');
                const header = nextRecords[0].data;
                const nextState = {
                    chang: header.chang, ju: header.ju, ben: header.ben,
                    riichi_sticks: header.liqibang, scores: [...header.scores].slice(0, players),
                };
                return solve(k + 1, nextState, nextPlans, nextBodies, nextConfig);
            } catch (error) {
                if (!(error instanceof SceneError)) throw error;
                failures.push(error.toJSON());
            }
        }
        if (candidates.length > 1 || round.target_candidates !== undefined)
            throw prefixRoundError(new SceneError('unsatisfied', '$.target_candidates', JSON.stringify(failures),
                {hints: ['逐个查看候选失败原因并修改对应 target']}), k);
        if (failures.length) throw prefixRoundError(new SceneError(failures[0].code, failures[0].path,
            failures[0].message, {source: failures[0].source, hints: failures[0].hints, state: failures[0].state}), k);
        throw prefixRoundError(new SceneError('unsatisfied', '$.rounds', '没有任何可用候选'), k);
    };
    return solve(0, initialState, [], [], '');
}
