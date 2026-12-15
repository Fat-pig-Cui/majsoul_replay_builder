import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ignored = path.join(repo, 'tools', '.local');

export function checkPrivateOutput(filename) {
    const target = path.resolve(filename);
    const relative = path.relative(repo, target);
    const localRelative = path.relative(ignored, target);
    const within = name => name !== '..' && !name.startsWith('..' + path.sep) && !path.isAbsolute(name);
    if (within(relative) && !within(localRelative))
        throw new Error('仓库内输出必须写入已忽略的 tools/.local/');
    // 不允许沿现有符号链接写入其他文件。
    for (let item = target; item !== path.dirname(item); item = path.dirname(item)) {
        let stat;
        try { stat = fs.lstatSync(item); }
        catch (error) { if (error.code !== 'ENOENT') throw new Error('无法检查输出路径'); }
        if (stat?.isSymbolicLink()) throw new Error('输出路径不能包含符号链接');
    }
    return target;
}

export function writePrivate(filename, payload, {force = false} = {}) {
    const target = checkPrivateOutput(filename);
    fs.mkdirSync(path.dirname(target), {recursive: true, mode: 0o700});
    const descriptor = fs.openSync(target, force ? 'w' : 'wx', 0o600);
    try {
        fs.fchmodSync(descriptor, 0o600);
        fs.writeFileSync(descriptor, payload);
    } finally {
        fs.closeSync(descriptor);
    }
    return target;
}
