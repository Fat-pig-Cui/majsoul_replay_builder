import {buildRuntime} from './build_replay_runtime.mjs';

buildRuntime();
const {DIYFans, guobiaoFans} = await import('./.generated/replay_editor/core/constants.js');
const rows = [];
const ids = new Set();
for (const table of [DIYFans(), guobiaoFans()]) {
    for (const [key, row] of Object.entries(table)) {
        const {id, name_chs, show_index, sound} = row;
        if (String(id) !== key || ids.has(id))
            throw new Error(`Invalid or duplicate fan ID: ${key}`);
        ids.add(id);
        rows.push({id, name: name_chs, show_index, sound});
    }
}
console.log(JSON.stringify(rows));
