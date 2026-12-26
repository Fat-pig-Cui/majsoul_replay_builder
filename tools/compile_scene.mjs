// SPDX-License-Identifier: MIT
import fs from 'node:fs';
import {checkPrivateOutput, writePrivate} from './lib/private_files.mjs';
import {SceneError} from './lib/scene_authoring.mjs';
import {compileScene} from './lib/scene_compiler.mjs';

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
    if (!inspect) {
        checkPrivateOutput(output);
        if (fs.existsSync(output)) throw new SceneError('output', '$', '输出文件已存在', {hints: ['换一个输出路径或先删除旧文件']});
    }
    const {plan, replay, ledger, final} = compileScene(scene);
    if (inspect)
        console.log(JSON.stringify({terminal: plan.terminal, state: plan.state, naturalness: plan.naturalness,
            start: plan.start, constraints: plan.constraints, ledger, final,
            rounds: plan.rounds?.map((round, index) => ({index, round: round.round, start: round.start, terminal: round.terminal}))}, null, 2));
    else
        writePrivate(output, JSON.stringify(replay, null, 2) + '\n');
}

try {
    main(process.argv.slice(2));
} catch (error) {
    console.error(JSON.stringify(error instanceof SceneError ? error : new SceneError('io', '$', error.message)));
    process.exitCode = 1;
}
