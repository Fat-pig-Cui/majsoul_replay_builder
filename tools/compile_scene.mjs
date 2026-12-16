// SPDX-License-Identifier: MIT
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {checkPrivateOutput, writePrivate} from './lib/private_files.mjs';
import {planScene, SceneError, verifySceneReplay} from './lib/scene_authoring.mjs';

function main(args) {
    if (args.length === 1 && args[0] === '--help') {
        console.log('node tools/compile_scene.mjs scene.json (-o output.paipu.json | --inspect)');
        return;
    }
    const [input, flag, output, ...extra] = args;
    const inspect = flag === '--inspect' && output === undefined;
    if (!input || (!inspect && (flag !== '-o' || !output || extra.length)))
        throw new SceneError('arguments', '$', '用法见 --help');
    let scene;
    try {
        scene = JSON.parse(fs.readFileSync(input, 'utf8'));
    } catch (error) {
        throw new SceneError('input', '$', error.message);
    }
    const targets = scene?.target_candidates;
    if (targets !== undefined && (!Array.isArray(targets) || targets.length < 1 || targets.length > 16
        || scene.target !== undefined))
        throw new SceneError('schema', '$.target_candidates', '需要 1–16 个候选且不能同时指定 target');
    if (!inspect) {
        checkPrivateOutput(output);
        if (fs.existsSync(output)) throw new SceneError('output', '$', '输出文件已存在');
    }

    const directory = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'replay_scene_'));
    try {
        const generated = path.join(directory, 'scene.js');
        const converted = path.join(directory, 'scene.paipu.json');
        const converter = fileURLToPath(new URL('./convert_paipu.mjs', import.meta.url));
        if (targets === undefined) {
            publish(compile(scene));
        } else {
            const {target_candidates: _, ...common} = scene;
            const failures = [];
            for (const target of targets) {
                try {
                    publish(compile({...common, target}));
                    return;
                } catch (error) {
                    if (!(error instanceof SceneError)) throw error;
                    failures.push(error.toJSON());
                }
            }
            throw new SceneError('unsatisfied', '$.target_candidates', JSON.stringify(failures));
        }

        function compile(candidate) {
            const plan = planScene(candidate);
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
        }

        function publish({plan, replay}) {
            if (inspect)
                console.log(JSON.stringify({terminal: plan.terminal, state: plan.state, naturalness: plan.naturalness}, null, 2));
            else
                writePrivate(output, JSON.stringify(replay, null, 2) + '\n');
        }
    } finally {
        fs.rmSync(directory, {recursive: true, force: true});
    }
}

try {
    main(process.argv.slice(2));
} catch (error) {
    console.error(JSON.stringify(error instanceof SceneError ? error : new SceneError('io', '$', error.message)));
    process.exitCode = 1;
}
