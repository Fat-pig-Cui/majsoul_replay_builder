import fs from 'node:fs';
import vm from 'node:vm';
import {pathToFileURL} from 'node:url';

// 这是可信脚本的执行宿主，不是安全沙箱。父进程施加同步/异步总时限。
const [scriptPath, runtimePath, seed] = process.argv.slice(2);
globalThis.window = globalThis;
globalThis.view = {DesktopMgr: {Inst: {active: false}}};
globalThis.editFunction = () => {};
let state = Number(seed);
Math.random = () => {
    state = Math.imul(state ^ (state >>> 15), 1 | state);
    state ^= state + Math.imul(state ^ (state >>> 7), 61 | state);
    return ((state ^ (state >>> 14)) >>> 0) / 4294967296;
};
console.log = console.info = console.warn = console.error = () => {};
await import(pathToFileURL(runtimePath).href);
const result = vm.runInThisContext(fs.readFileSync(scriptPath, 'utf8'), {filename: 'trusted-replay.js'});
if (result && typeof result.then === 'function') await result;
process.stdout.write(JSON.stringify(globalThis.all_data));
