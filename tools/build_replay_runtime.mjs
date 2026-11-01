import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';

export const toolsRoot = path.dirname(fileURLToPath(import.meta.url));
export const repositoryRoot = path.dirname(toolsRoot);
export const runtimeRoot = path.join(toolsRoot, '.generated', 'replay-editor');

export function buildRuntime() {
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
        fs.writeFileSync(target, code);
    }
    return files.length;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
    console.log(`PASS offline runtime: ${buildRuntime()} source modules`);
