// SPDX-License-Identifier: MIT
// 只实现 tools/scene_schema.json 用到的 JSON Schema 2020-12 关键字子集，避免新增运行时依赖。
import fs from 'node:fs';

export const sceneSchema = JSON.parse(fs.readFileSync(new URL('../scene_schema.json', import.meta.url), 'utf8'));
const supported = new Set(['$schema', '$id', '$defs', '$ref', 'title', 'description', 'type', 'properties',
    'additionalProperties', 'required', 'const', 'enum', 'minimum', 'maximum', 'minItems', 'maxItems', 'items',
    'pattern', 'oneOf', 'not']);

function typeOf(value) {
    if (value === null) return 'null';
    if (Array.isArray(value)) return 'array';
    if (Number.isInteger(value)) return 'integer';
    return typeof value;
}

function resolve(root, schema) {
    if (!schema.$ref) return schema;
    const name = schema.$ref.replace(/^#\/\$defs\//, '');
    return {...root.$defs[name], ...Object.fromEntries(Object.entries(schema).filter(([key]) => key !== '$ref'))};
}

/** 返回第一个结构错误，形如 {path, message, hints}；通过时返回 null。 */
export function validateSchema(value, schema = sceneSchema, root = schema, path = '$') {
    schema = resolve(root, schema);
    for (const key of Object.keys(schema))
        if (!supported.has(key)) throw new Error('scene_schema.json 使用了未实现的关键字 ' + key);
    const fail = (message, hints = []) => ({path, message, hints});
    if (schema.const !== undefined && value !== schema.const)
        return fail('需要 ' + JSON.stringify(schema.const), ['改为 ' + JSON.stringify(schema.const)]);
    if (schema.enum && !schema.enum.includes(value))
        return fail('取值不在允许范围内', ['可选值: ' + schema.enum.join(', ')]);
    if (schema.type) {
        const actual = typeOf(value);
        const ok = actual === schema.type || (schema.type === 'number' && actual === 'integer');
        if (!ok) return fail(`需要 ${schema.type}，实际为 ${actual}`);
    }
    if (typeof value === 'number') {
        if (schema.minimum !== undefined && value < schema.minimum)
            return fail(`不能小于 ${schema.minimum}`);
        if (schema.maximum !== undefined && value > schema.maximum)
            return fail(`不能大于 ${schema.maximum}`);
    }
    if (typeof value === 'string' && schema.pattern && !new RegExp(schema.pattern).test(value))
        return fail('格式不符合 ' + schema.pattern, schema.description ? [schema.description] : []);
    if (Array.isArray(value)) {
        if (schema.minItems !== undefined && value.length < schema.minItems)
            return fail(`至少需要 ${schema.minItems} 项`);
        if (schema.maxItems !== undefined && value.length > schema.maxItems)
            return fail(`至多 ${schema.maxItems} 项`);
        if (schema.items)
            for (const [index, item] of value.entries()) {
                const error = validateSchema(item, schema.items, root, `${path}[${index}]`);
                if (error) return error;
            }
    }
    if (typeOf(value) === 'object') {
        for (const key of schema.required ?? [])
            if (!Object.hasOwn(value, key)) return fail('缺少必填字段 ' + key, ['添加字段 ' + key]);
        for (const key of Object.keys(value)) {
            const child = schema.properties?.[key];
            if (child) {
                const error = validateSchema(value[key], child, root, path + '.' + key);
                if (error) return error;
            } else if (schema.additionalProperties === false) {
                return {path: path + '.' + key, message: '未知字段',
                    hints: ['删除该字段；允许的字段: ' + Object.keys(schema.properties ?? {}).join(', ')]};
            }
        }
    }
    if (schema.oneOf) {
        const matches = schema.oneOf.filter(option => !validateSchema(value, option, root, path));
        if (matches.length !== 1) return fail('需要恰好匹配一种形式');
    }
    if (schema.not && !validateSchema(value, schema.not, root, path))
        return fail('字段组合不允许', schema.not.required ? [schema.not.required.join(' 与 ') + ' 不能同时出现'] : []);
    return null;
}
