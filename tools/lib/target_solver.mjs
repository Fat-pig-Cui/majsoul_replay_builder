// SPDX-License-Identifier: MIT
// 标准形逆向候选生成器。它只生成合成候选，最终番种和牌张合法性仍由离线核心核对。
const suits = ['m', 'p', 's'];
const honors = ['1z', '2z', '3z', '4z', '5z', '6z', '7z'];
const kind = tile => tile.replace(/^0/, '5');
const tileKinds = suits.flatMap(suit => Array.from({length: 9}, (_, index) => `${index + 1}${suit}`)).concat(honors);

function matcherIds(fans) {
    return new Set(fans.map(item => Number(item.id)).filter(Number.isInteger));
}

function allowedKinds(ids) {
    const tanyao = ids.has(12);
    const pure = ids.has(29);
    const half = ids.has(27);
    return tileKinds.filter(tile => {
        const rank = Number(tile[0]);
        if (tanyao && (tile[1] === 'z' || rank === 1 || rank === 9)) return false;
        if (pure && tile[1] !== 'm') return false;
        if (half && tile[1] !== 'm' && tile[1] !== 'z') return false;
        return true;
    });
}

function meldsFor(ids, allowed) {
    const result = [];
    for (const tile of allowed) result.push([tile, tile, tile]);
    if (!ids.has(21)) {
        for (const suit of suits) {
            for (let rank = 1; rank <= 7; rank++) {
                const meld = [`${rank}${suit}`, `${rank + 1}${suit}`, `${rank + 2}${suit}`];
                if (meld.every(tile => allowed.includes(tile))) result.push(meld);
            }
        }
    }
    return result;
}

function compact(values) {
    return suits.map(suit => {
        const ranks = values.filter(tile => tile[1] === suit).map(tile => tile[0]).join('');
        return ranks ? ranks + suit : '';
    }).concat(honors.length ? (() => {
        const ranks = values.filter(tile => tile[1] === 'z').map(tile => tile[0]).join('');
        return ranks ? ranks + 'z' : '';
    })() : '').join('');
}

export function generateStandardCandidates(fans, winningTile, limit = 12000) {
    const ids = matcherIds(fans);
    const allowed = allowedKinds(ids);
    const melds = meldsFor(ids, allowed);
    const pairs = allowed.filter(tile => !ids.has(14) || tile[1] !== 'z');
    const results = [];
    const counts = new Map();
    const add = (tile, amount) => counts.set(tile, (counts.get(tile) ?? 0) + amount);
    const remove = (tile, amount) => {
        const next = (counts.get(tile) ?? 0) - amount;
        if (next) counts.set(tile, next); else counts.delete(tile);
    };
    const walk = (start, selected) => {
        if (results.length >= limit) return;
        if (selected.length === 4) {
            for (const pair of pairs) {
                add(pair, 2);
                if ((counts.get(pair) ?? 0) <= 4 && (counts.get(kind(winningTile)) ?? 0) + 1 <= 4) {
                    const complete = [...selected.flat(), pair, winningTile];
                    const index = complete.indexOf(winningTile);
                    if (index >= 0) {
                        const before = [...complete];
                        before.splice(index, 1);
                        results.push(compact(before));
                    }
                }
                remove(pair, 2);
                if (results.length >= limit) break;
            }
            return;
        }
        for (let index = start; index < melds.length && results.length < limit; index++) {
            const meld = melds[index];
            const delta = new Map();
            for (const tile of meld) delta.set(tile, (delta.get(tile) ?? 0) + 1);
            if ([...delta].some(([tile, amount]) => (counts.get(tile) ?? 0) + amount > 4)) continue;
            for (const [tile, amount] of delta) add(tile, amount);
            selected.push(meld);
            walk(index, selected);
            selected.pop();
            for (const [tile, amount] of delta) remove(tile, amount);
        }
    };
    if (allowed.includes(kind(winningTile))) walk(0, []);
    return [...new Set(results)];
}

export function targetFanIds(fans) {
    return matcherIds(fans);
}
