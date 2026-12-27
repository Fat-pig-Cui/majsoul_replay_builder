import fs from 'node:fs';
import vm from 'node:vm';
import {pathToFileURL} from 'node:url';

// 这是可信脚本的执行宿主，不是安全沙箱。父进程施加同步/异步总时限。
// stdout 只输出一个 JSON：成功时 {ok, all_data, diagnostics}，失败时 {ok, error, diagnostics, round}。
const SCRIPT_FILENAME = 'trusted-replay.js';
const MAX_DIAGNOSTICS = 200;

const [scriptPath, runtimePath, seed] = process.argv.slice(2);
// 核心的宿主能力由 core/offline_adapter.ts 的默认值提供（编辑功能开启、桌面 UI 不活动）；
// 这里不再注入 view/editFunction 全局变量。window 仅为兼容旧自制脚本对浏览器的假设。
globalThis.window = globalThis;

// 核心用 console 报告不合规输入（牌数、牌山、切牌不存在等），收集起来交给父进程。
const diagnostics = [];
const record = level => (...args) => {
    const item = {level, message: args.map(String).join(' ')};
    if (diagnostics.length < MAX_DIAGNOSTICS)
        diagnostics.push(item);
    else if (level === 'error' && !diagnostics.some(diagnostic => diagnostic.level === 'error'))
        diagnostics[diagnostics.length - 1] = item;
};
console.log = console.info = record('info');
console.warn = record('warn');
console.error = record('error');

const scriptLocation = error => {
    const match = String(error?.stack ?? '').match(new RegExp(`${SCRIPT_FILENAME.replace('.', '\\.')}:(\\d+)(?::(\\d+))?`));
    return match ? {line: Number(match[1]), column: match[2] ? Number(match[2]) : undefined} : undefined;
};

let baseInfo;
// 生成脚本在终局后调用 __sceneProbe()；采集核心内部终局状态（听牌、振听、点数、手牌、副露）。
// 普通自制脚本不会调用它，probes 为空数组。
const probes = [];
const takeProbe = () => {
    const coreData = probeCoreData;
    if (!coreData || !baseInfo) return;
    const players = baseInfo.player_cnt;
    const seats = Array.from({length: players}, (_, seat) => seat);
    probes.push({
        zhenting: JSON.parse(JSON.stringify(coreData.zhenting)),
        scores: [...coreData.scores].slice(0, players),
        liqibang: baseInfo.liqibang,
        chang: baseInfo.chang,
        ju: baseInfo.ju,
        ben: baseInfo.ben,
        hands: seats.map(seat => (globalThis.player_tiles?.[seat] ?? []).map(String)),
        fulu: seats.map(seat => (coreData.fulu?.[seat] ?? []).map(item => ({type: item.type, tile: [...item.tile], from: item.from}))),
        waits: seats.map(seat => {
            try { return probeCalcTingpai(seat).map(item => item.tile); }
            catch { return []; }
        }),
        // 包牌明细与龙之目玉倍率供结算账本核对包牌/活动场结构。
        baopai: seats.map(seat => (coreData.baopai?.[seat] ?? []).map(item => ({seat: item.seat, val: item.val}))),
        muyu_times: seats.map(seat => coreData.muyu?.times?.[seat] ?? 1),
    });
};
let probeCoreData;
let probeCalcTingpai = () => [];
globalThis.__sceneProbe = takeProbe;
const roundSnapshot = () => {
    const tiles = globalThis.player_tiles;
    return {
        dealer: Number.isInteger(baseInfo?.ju) ? baseInfo.ju : undefined,
        hands: Array.isArray(tiles) ? tiles.map(hand => Array.isArray(hand) ? hand.map(String) : []) : undefined,
    };
};

const finish = (payload, code) => {
    process.stdout.write(JSON.stringify(payload));
    process.exitCode = code;
};

try {
    const runtimeUrl = pathToFileURL(runtimePath);
    await import(runtimeUrl.href);
    // 显式种子注入：核心使用 core/rng.ts；旧脚本若仍调用 Math.random，也共享同一序列。
    const rng = await import(new URL('./core/rng.js', runtimeUrl).href);
    rng.seedRng(Number(seed));
    Math.random = rng.random;
    // 与 offline.js 共享同一模块实例，只读取庄家座位用于报错。
    ({base_info: baseInfo} = await import(new URL('./core/data.js', runtimeUrl).href));
    probeCoreData = await import(new URL('./core/data.js', runtimeUrl).href);
    ({calcTingpai: probeCalcTingpai} = await import(new URL('./core/exported_utils.js', runtimeUrl).href));
    const result = vm.runInThisContext(fs.readFileSync(scriptPath, 'utf8'), {filename: SCRIPT_FILENAME});
    if (result && typeof result.then === 'function') await result;
    finish({ok: true, all_data: globalThis.all_data, diagnostics, probes}, 0);
} catch (error) {
    finish({
        ok: false,
        error: {
            name: error?.name ?? 'Error',
            message: error?.message ?? String(error),
            location: scriptLocation(error),
            completed_rounds: Array.isArray(globalThis.all_data?.all_actions)
                ? globalThis.all_data.all_actions.length : undefined,
        },
        diagnostics,
        round: roundSnapshot(),
    }, 2);
}
