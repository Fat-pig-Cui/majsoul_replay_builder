#!/usr/bin/env node
// SPDX-License-Identifier: MIT
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {buildRuntime, runtimeRoot} from './build_replay_runtime.mjs';
import {compilePlan} from './lib/scene_compiler.mjs';
import {continueScene, planScene, SceneError} from './lib/scene_authoring.mjs';
import {solvePlan} from './lib/action_solver.mjs';

const [sceneFile, goalFile] = process.argv.slice(2);
if (!sceneFile || !goalFile) {
    console.error('用法: node tools/solve_scene.mjs scene.json goal.json');
    process.exitCode = 1;
} else {
    try {
        const scene = JSON.parse(fs.readFileSync(sceneFile, 'utf8'));
        const goal = JSON.parse(fs.readFileSync(goalFile, 'utf8'));
        const plan = planScene({...scene, allow_partial: true});
        buildRuntime();
        const core = await import(pathToFileURL(path.join(runtimeRoot, 'core', 'exported_utils.js')).href);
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
        const result = solvePlan(plan, goal, {calcHupai: core.calcHupai, validateWin});
        console.log(JSON.stringify(result, null, 2));
        if (!result.ok) process.exitCode = 1;
    } catch (error) {
        console.error(JSON.stringify(error.toJSON?.() ?? {code: 'io', message: error.message}));
        process.exitCode = 1;
    }
}
