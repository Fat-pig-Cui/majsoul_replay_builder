// SPDX-License-Identifier: MIT
// 声明式场景构造模式：strict / synthetic / display 共用同一描述接口，
// 规划器、编译器与查询工具都通过 resolveMode 判断允许的声明能力。

export const modes = Object.freeze({
    strict: Object.freeze({
        kind: 'strict',
        allowMixedActions: true,
        allowMetadata: false,
        allowDisplay: false,
        describe: '严格模式：默认模式，不附加元数据与展示字段。',
    }),
    synthetic: Object.freeze({
        kind: 'synthetic',
        allowMixedActions: true,
        allowMetadata: true,
        allowDisplay: false,
        describe: '合成模式：在严格模式基础上可附 intent/title/description 元数据。',
    }),
    display: Object.freeze({
        kind: 'display',
        allowMixedActions: true,
        allowMetadata: true,
        allowDisplay: true,
        describe: '展示模式：在合成模式基础上允许 display 展示字段，供预览与说明用途。',
    }),
});

export function resolveMode(input) {
    const kind = input === undefined ? 'strict' : (typeof input === 'string' ? input : input?.kind);
    if (!Object.hasOwn(modes, kind))
        throw new Error('未知构造模式 ' + kind);
    return modes[kind];
}

export function modeList() {
    return Object.keys(modes);
}
