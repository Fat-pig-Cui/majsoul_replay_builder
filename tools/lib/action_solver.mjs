// SPDX-License-Identifier: MIT
// 通用声明式动作搜索。搜索只使用场景规划器暴露的合法动作，并保留每一步失败状态。
import {continueScene, legalActions, SceneError} from './scene_authoring.mjs';

function matchesGoal(plan, goal, actions) {
    if (goal.terminal !== undefined && plan.terminal?.op !== goal.terminal) return false;
    if (goal.winner !== undefined && plan.terminal?.winner !== goal.winner) return false;
    for (const key of ['zimo', 'winning_tile', 'riichi_turn', 'win_turn'])
        if (goal[key] !== undefined && plan.terminal?.[key] !== goal[key]) return false;
    if (goal.winners !== undefined
        && JSON.stringify(plan.terminal?.winners ?? []) !== JSON.stringify(goal.winners)) return false;
    if (goal.history_ops !== undefined) {
        const ops = plan.state.history.map(step => step.op);
        if (!goal.history_ops.every((op, index) => ops[index] === op)) return false;
    }
    if (goal.history_suffix !== undefined) {
        const ops = plan.state.history.map(step => step.op);
        const suffix = ops.slice(-goal.history_suffix.length);
        if (suffix.length !== goal.history_suffix.length
            || !goal.history_suffix.every((op, index) => suffix[index] === op)) return false;
    }
    if (goal.contains_ops !== undefined) {
        const ops = new Set(plan.state.history.map(step => step.op));
        if (!goal.contains_ops.every(op => ops.has(op))) return false;
    }
    if (goal.action_ops !== undefined
        && !goal.action_ops.every((op, index) => actions[index]?.op === op)) return false;
    if (goal.contains_actions !== undefined) {
        const ops = new Set(actions.map(action => action.op));
        if (!goal.contains_actions.every(op => ops.has(op))) return false;
    }
    if (goal.seat !== undefined && plan.state.seat !== goal.seat) return false;
    if (goal.source_seat !== undefined) {
        const previous = plan.state.history.at(-2);
        if (previous?.seat !== goal.source_seat) return false;
    }
    for (const key of ['phase', 'draws', 'replacement_draws', 'kan_count', 'nuki_count'])
        if (goal[key] !== undefined && plan.state[key] !== goal[key]) return false;
    if (goal.hand !== undefined) {
        const seat = goal.hand_seat ?? plan.state.seat;
        if (JSON.stringify(plan.state.hand[seat]) !== JSON.stringify(goal.hand)) return false;
    }
    if (goal.melds !== undefined) {
        const seat = goal.melds_seat ?? plan.state.seat;
        if (JSON.stringify(plan.state.melds[seat]) !== JSON.stringify(goal.melds)) return false;
    }
    return true;
}

function automaticActions(plan, legal, {includeEndgame = true} = {}) {
    const state = plan.state;
    if (state.phase === 'finished') return [];
    const actions = [];
    const add = action => actions.push(action);
    const last = state.history.at(-1);
    if (state.phase === 'draw') {
        if (last?.op === 'discard') {
            for (let seat = 0; seat < state.players; seat++)
                if (seat !== last.seat) add({op: 'auto_call', seat});
        }
        if (last?.op === 'added_kan') {
            for (let seat = 0; seat < state.players; seat++)
                if (seat !== last.seat) add({op: 'auto_chankan', seat});
        }
        if (['open_kan', 'closed_kan', 'added_kan', 'kita'].includes(last?.op))
            add({op: 'auto_rinshan', seat: state.seat});
        if (includeEndgame) {
            add({op: 'auto_haitei', seat: state.seat});
            add({op: 'auto_houtei', seat: state.seat});
        }
    } else if (state.phase === 'discard') {
        add({op: 'auto_riichi', seat: state.seat});
        add({op: 'auto_kan', seat: state.seat});
        add({op: 'auto_added_kan', seat: state.seat});
    }
    for (const action of legal)
        if (action.op === 'win') add({op: 'auto_win', ...(action.seats ? {seats: action.seats} : {seat: action.seat})});
    add({op: 'auto_pass', seat: state.seat});
    add({op: 'auto_mute', seat: state.seat});
    add({op: 'auto_rank'});
    add({op: 'auto_point_diff'});
    return actions;
}

function stateKey(plan, actions) {
    const state = plan.state;
    const declarativeActions = actions.filter(action =>
        ['auto_pass', 'auto_mute', 'auto_rank', 'auto_point_diff'].includes(action.op));
    return JSON.stringify([
        state.seat, state.phase, state.draws, state.replacement_draws, state.kan_count, state.nuki_count,
        state.hand, state.melds, state.kita, state.rivers,
        state.history.map(step => [step.op, step.seat, step.from, step.tile, step.called_tile]),
        declarativeActions,
    ]);
}

export function solvePlan(plan, goal = {}, {
    maxNodes = 2000, maxDepth = 32, calcHupai, validateWin, includeAutomatic = true, includeEndgame = true,
} = {}) {
    const queue = [{plan, actions: []}];
    const seen = new Set();
    let nodes = 0;
    while (queue.length && nodes < maxNodes) {
        const current = queue.shift();
        nodes++;
        if (matchesGoal(current.plan, goal, current.actions)) return {ok: true, plan: current.plan, actions: current.actions, nodes};
        if (current.actions.length >= maxDepth || current.plan.terminal) continue;
        const key = stateKey(current.plan, current.actions);
        if (seen.has(key)) continue;
        seen.add(key);
        const candidates = legalActions(current.plan, {calcHupai, validateWin});
        if (includeAutomatic) candidates.push(...automaticActions(current.plan, candidates, {includeEndgame}));
        const unique = new Map(candidates.map(action => [JSON.stringify(action), action]));
        for (const action of unique.values()) {
            try {
                const next = continueScene(current.plan, [action], {allow_partial: true});
                queue.push({plan: next, actions: [...current.actions, action]});
            } catch (error) {
                if (!(error instanceof SceneError)) throw error;
            }
        }
    }
    return {ok: false, nodes, error: {code: 'unsatisfied', message: '动作搜索未找到满足条件的路径', goal}};
}
