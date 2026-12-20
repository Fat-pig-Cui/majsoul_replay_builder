// SPDX-License-Identifier: MIT
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {planScene, SceneError, verifySceneReplay} from './scene_authoring.mjs';

const converter = fileURLToPath(new URL('../convert_paipu.mjs', import.meta.url));

/** 规划、交给离线核心转换并回读核验。target_candidates 按顺序尝试。 */
export function compileScene(scene) {
    const targets = scene?.target_candidates;
    if (targets === undefined) return compileOne(scene);
    if (!Array.isArray(targets) || targets.length < 1 || targets.length > 16 || scene.target !== undefined)
        throw new SceneError('schema', '$.target_candidates', '需要 1–16 个候选且不能同时指定 target',
            {hints: ['删除 target，或把它移入 target_candidates']});
    const {target_candidates: _, ...common} = scene;
    const failures = [];
    for (const target of targets) {
        try {
            return compileOne({...common, target});
        } catch (error) {
            if (!(error instanceof SceneError)) throw error;
            failures.push(error.toJSON());
        }
    }
    throw new SceneError('unsatisfied', '$.target_candidates', JSON.stringify(failures),
        {hints: ['逐个查看候选失败原因并修改对应 target']});
}

function compileOne(scene) {
    const plan = planScene(scene);
    const directory = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'replay_scene_'));
    try {
        const generated = path.join(directory, 'scene.js');
        const converted = path.join(directory, 'scene.paipu.json');
        fs.writeFileSync(generated, plan.source, {mode: 0o600});
        try {
            execFileSync(process.execPath, [converter, generated, '--seed', String(plan.seed),
                '-o', converted, '--force'], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']});
        } catch (error) {
            throw new SceneError('core', '$.actions', error.stderr?.trim() || error.message);
        }
        const replay = JSON.parse(fs.readFileSync(converted, 'utf8'));
        verifySceneReplay(plan, replay);
        return {plan, replay};
    } finally {
        fs.rmSync(directory, {recursive: true, force: true});
    }
}
