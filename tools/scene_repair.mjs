#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// 保守的场景自动修复。每个修复候选都必须重新通过完整编译和核心回读。
import {compileScene} from './lib/scene_compiler.mjs';

function terminalAction(action) {
    return ['win', 'abort', 'exhaustive'].includes(action?.op);
}

export function repairCandidates(scene) {
    const candidates = [];
    if (Array.isArray(scene.actions) && scene.actions.length && !terminalAction(scene.actions.at(-1)))
        candidates.push({...scene, actions: [...scene.actions, {op: 'exhaustive'}]});
    if (scene.allow_partial === true && (!scene.actions || !terminalAction(scene.actions.at(-1))))
        candidates.push({...scene, allow_partial: false, actions: [...(scene.actions ?? []), {op: 'exhaustive'}]});
    return candidates;
}

export function repairScene(scene) {
    const attempts = [];
    try { return {ok: true, repaired: false, scene, result: compileScene(scene), attempts}; }
    catch (error) { attempts.push({repaired: false, error: error.toJSON?.() ?? {message: error.message}}); }
    for (const candidate of repairCandidates(scene)) {
        try { return {ok: true, repaired: true, scene: candidate, result: compileScene(candidate), attempts}; }
        catch (error) { attempts.push({repaired: true, error: error.toJSON?.() ?? {message: error.message}}); }
    }
    return {ok: false, repaired: false, scene, attempts};
}
