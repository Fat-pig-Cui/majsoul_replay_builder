import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';

export const toolsRoot = path.dirname(fileURLToPath(import.meta.url));
export const repositoryRoot = path.dirname(toolsRoot);
export const runtimeRoot = path.join(toolsRoot, '.generated', 'replay-editor');

const require = createRequire(import.meta.url);
const TSC_PATH = path.join(path.dirname(require.resolve('typescript')), 'tsc.js');
const TSCONFIG_PATH = path.join(repositoryRoot, 'third_party', 'replay-editor', 'tsconfig.json');

/** 在转译前运行 TypeScript 类型检查；失败时抛出带路径的错误。 */
export function typeCheckRuntime() {
    try {
        execFileSync(process.execPath, [TSC_PATH, '-p', TSCONFIG_PATH], {stdio: 'inherit'});
    } catch {
        throw new Error(`离线生成核心类型检查失败: ${path.relative(repositoryRoot, TSCONFIG_PATH)}`);
    }
}

export function buildRuntime() {
    typeCheckRuntime();
    const sourceRoot = path.join(repositoryRoot, 'third_party', 'replay-editor');
    const files = ['offline.ts', ...fs.readdirSync(path.join(sourceRoot, 'core'))
        .filter(name => name.endsWith('.ts')).map(name => `core/${name}`)];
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
    return files.length;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
    console.log(`PASS offline runtime: ${buildRuntime()} source modules`);
