import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';

export const toolsRoot = path.dirname(fileURLToPath(import.meta.url));
export const repositoryRoot = path.dirname(toolsRoot);
export const runtimeRoot = path.join(toolsRoot, '.generated', 'replay-editor');
const manifestPath = path.join(runtimeRoot, '.build-manifest.json');

const require = createRequire(import.meta.url);
const TSC_PATH = path.join(path.dirname(require.resolve('typescript')), 'tsc.js');
const TSCONFIG_PATH = path.join(repositoryRoot, 'third_party', 'replay-editor', 'tsconfig.json');

const sourceFiles = () => ['offline.ts', ...fs.readdirSync(path.join(repositoryRoot, 'third_party', 'replay-editor', 'core'))
    .filter(name => name.endsWith('.ts')).map(name => `core/${name}`)];

const buildFingerprint = files => {
    const hash = crypto.createHash('sha256');
    hash.update(`typescript:${ts.version}\n`);
    hash.update('target:ES2022,module:ES2022\n');
    for (const relative of ['tsconfig.json', 'types.d.ts', ...files]) {
        const absolute = path.join(repositoryRoot, 'third_party', 'replay-editor', relative);
        hash.update(relative);
        hash.update('\0');
        hash.update(fs.readFileSync(absolute));
        hash.update('\0');
    }
    return hash.digest('hex');
};

const readManifest = () => {
    try {
        return JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    } catch {
        return undefined;
    }
};

const cacheIsValid = (manifest, fingerprint, files) => {
    if (!manifest || manifest.fingerprint !== fingerprint || manifest.files?.length !== files.length)
        return false;
    return files.every(relative => {
        const target = path.join(runtimeRoot, relative.replace(/\.ts$/, '.js'));
        return fs.existsSync(target);
    });
};

/** 在转译前运行 TypeScript 类型检查；失败时抛出带路径的错误。 */
export function typeCheckRuntime() {
    try {
        execFileSync(process.execPath, [TSC_PATH, '-p', TSCONFIG_PATH], {stdio: 'inherit'});
    } catch {
        throw new Error(`离线生成核心类型检查失败: ${path.relative(repositoryRoot, TSCONFIG_PATH)}`);
    }
}

export function buildRuntime() {
    const sourceRoot = path.join(repositoryRoot, 'third_party', 'replay-editor');
    const files = sourceFiles();
    const fingerprint = buildFingerprint(files);
    if (cacheIsValid(readManifest(), fingerprint, files))
        return files.length;

    typeCheckRuntime();
    for (const relative of files) {
        const source = fs.readFileSync(path.join(sourceRoot, relative), 'utf8');
        const result = ts.transpileModule(source, {
            fileName: relative,
            reportDiagnostics: true,
            compilerOptions: {target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022},
        });
        if (result.diagnostics?.some(d => d.category === ts.DiagnosticCategory.Error))
            throw new Error(`离线生成核心转译失败: ${relative}`);
        const code = result.outputText.replace(/(from\s+['"])(\.\.?\/[^'"]+)(['"])/g,
            (_, start, name, end) => start + (name.endsWith('.js') ? name : name + '.js') + end);
        const target = path.join(runtimeRoot, relative.replace(/\.ts$/, '.js'));
        fs.mkdirSync(path.dirname(target), {recursive: true});
        // 多个转换器子进程会并发重建运行时；必须原子替换，避免 worker 读到半截模块。
        const temporary = `${target}.${process.pid}.${Date.now()}.tmp`;
        fs.writeFileSync(temporary, code);
        fs.renameSync(temporary, target);
    }
    const manifestTmp = `${manifestPath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(manifestTmp, JSON.stringify({version: 1, fingerprint, files}, null, 2) + '\n');
    fs.renameSync(manifestTmp, manifestPath);
    return files.length;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
    console.log(`PASS offline runtime: ${buildRuntime()} source modules`);
