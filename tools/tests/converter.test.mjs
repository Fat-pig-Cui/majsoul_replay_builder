import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {repositoryRoot} from '../build_replay_runtime.mjs';

const cli = path.join(repositoryRoot, 'tools', 'convert_paipu.mjs');
const fixture = JSON.parse(fs.readFileSync(path.join(repositoryRoot, 'tests/fixtures/synthetic_paipu.json')));
const run = args => execFileSync(process.execPath, [cli, ...args], {cwd: os.tmpdir(), stdio: ['ignore', 'pipe', 'pipe']});

test('真实离线构造API、确定性和新式皮肤映射', () => {
    const temp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'mjs-converter-'));
    try {
        const script = path.join(repositoryRoot, 'tests/fixtures/synthetic_generator.js');
        const first = path.join(temp, 'first.json'), second = path.join(temp, 'second.json');
        run([script, '-o', first, '--uuid', 'synthetic_generator']);
        run([script, '-o', second, '--uuid', 'synthetic_generator']);
        assert.equal(fs.readFileSync(first, 'utf8'), fs.readFileSync(second, 'utf8'));
        const replay = JSON.parse(fs.readFileSync(first));
        assert.equal(replay.head.accounts[0].character.charid, 20000121);
        assert.equal(replay.head.accounts.length, 4);
        assert.equal(replay.data.data.actions[0].result.name, '.lq.RecordNewRound');
        assert.equal(replay.data.data.actions.at(-1).result.name, '.lq.RecordHule');
        assert.throws(() => run([script, '-o', first]));
        run([script, '-o', first, '--force', '--uuid', 'synthetic_generator']);
        assert.equal(fs.statSync(first).mode & 0o777, 0o600);
    } finally { fs.rmSync(temp, {recursive: true, force: true}); }
});

test('原始动作管线逐字段保持和未闭合小局处理', () => {
    const temp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'mjs-actions-'));
    try {
        const script = path.join(temp, 'literal.js'), output = path.join(temp, 'output.json');
        const actions = fixture.data.data.actions.map(action => ({name: action.result.name, data: action.result.data}));
        fs.writeFileSync(script, `Object.assign(all_data, ${JSON.stringify({all_actions: [actions], cur_actions: [],
            player_datas: [], config: fixture.head.config, players: []})});`);
        run([script, '-o', output, '--uuid', fixture.head.uuid, '--timestamp', '1']);
        const actual = JSON.parse(fs.readFileSync(output));
        assert.deepEqual(actual.data.data.actions, fixture.data.data.actions);
        fs.writeFileSync(script, `Object.assign(all_data, ${JSON.stringify({all_actions: [actions], cur_actions: [actions[0]],
            player_datas: [], config: fixture.head.config, players: []})});`);
        assert.throws(() => run([script, '-o', output, '--force']));
        run([script, '-o', output, '--force', '--include-current']);
        assert.equal(JSON.parse(fs.readFileSync(output)).data.data.actions.length, 3);
    } finally { fs.rmSync(temp, {recursive: true, force: true}); }
});

test('拒绝网络获取器、不合法参数和同步/异步失控脚本', () => {
    const temp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'mjs-timeout-'));
    try {
        const script = path.join(temp, 'unsafe.js'), output = path.join(temp, 'out.json');
        for (const source of ['fetchGameRecord("x")', 'while(true) {}',
            '(async () => { await new Promise(() => {}); })()']) {
            fs.writeFileSync(script, source);
            assert.throws(() => run([script, '-o', output, '--timeout-ms', '150']));
            assert.equal(fs.existsSync(output), false);
        }
        assert.throws(() => run([script, '-o', output, '--seed', '-1']));
        assert.throws(() => run([script, '-o', path.join(repositoryRoot, 'unsafe-output.json')]));
    } finally { fs.rmSync(temp, {recursive: true, force: true}); }
});

test('脚本失败时报告行号、源码、已完成小局、手牌和核心诊断', () => {
    const temp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'mjs-error-'));
    try {
        const script = path.join(temp, 'broken.js'), output = path.join(temp, 'out.json');
        fs.writeFileSync(script, [
            'clearProject();',
            "begin_tiles[0] = '1112223334445z7z';",
            "begin_tiles[1] = '11112223334445z';",
            "begin_tiles[2] = '1112340678999p';",
            "begin_tiles[3] = '1112340678999s';",
            'randomPaishan();',
            'qiepai();',
            'hupai();',
        ].join('\n'));
        let stderr = '';
        try {
            run([script, '-o', output]);
        } catch (error) {
            stderr = error.stderr.toString('utf8');
        }
        assert.match(stderr, /hupai: 没给 seat 参数无人能正常和牌/);
        assert.match(stderr, /broken\.js:8\n\s+8 \| hupai\(\);/);
        assert.match(stderr, /已完成小局: 0/);
        assert.match(stderr, /seat 0 \(庄\) 13 张: 1112223334445z/);
        assert.match(stderr, /seat 1 \(闲\) 14 张: 11112223334445z/);
        assert.match(stderr, /\[warn\] 第1局.*闲家起手牌数量超过正常值: 14/);
        assert.equal(fs.existsSync(output), false);
    } finally { fs.rmSync(temp, {recursive: true, force: true}); }
});

test('不存在的切牌和开杠后直接切牌拒绝写出', t => {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'invalid-action-')));
    t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
    const template = fs.readFileSync(path.join(repositoryRoot, 'tests/fixtures/synthetic_generator.js'), 'utf8');
    const script = path.join(dir, 'invalid.js'), output = path.join(dir, 'out.json');
    for (const [actions, error] of [
        ["qiepai('8m');", /全谱第 2 个动作，seat: 0, 手牌不存在要切的牌: 8m/],
        ["zimingpai('1z', 'angang');\nqiepai('7z');", /全谱第 3 个动作，seat: 0, 开杠后须先补摸再切7z/],
    ]) {
        const hand = actions.includes('angang') ? '11112223334477z' : '11122233344477z';
        fs.writeFileSync(script, template.replace('11122233344477z', hand).replace('hupai();', actions + '\nhuangpai();'));
        assert.throws(() => run([script, '-o', output]), failure => error.test(failure.stderr.toString()));
        assert.equal(fs.existsSync(output), false);
    }
});
