# Mahjong Soul Replay Builder

用 JavaScript 编写自制雀魂牌谱，离线生成 `.paipu.json`。支持手牌、牌山、动作、计番与结算。可单独运行，无需客户端或账号。

## 快速开始

在仓库根目录使用 Node.js 20 或更新版本和 npm。

```sh
npm ci --prefix tools --ignore-scripts
node tools/convert_paipu.mjs products/examples/1.js --seed 1831565813
```

结果写入 `tools/.local/replays/1.paipu.json`。使用 `-o` 指定输出，覆盖已有文件需传入 `--force`。只运行可信脚本，子进程的超时机制不限制文件和网络访问。

- [声明式场景编译](docs/scene_authoring.md) 介绍 JSON 动作、状态检查、牌山约束、逆向和牌目标、混合构造、JSON Schema 与查询工具。
- [编写指南](docs/replay_authoring.md) 介绍基本动作、导入和活动场。宝牌双刃使用 `baopaishuangren_mode: true`。
- [示例目录](products/README.md) 提供三麻、四麻、役满、活动场和国标等脚本。
- [核心说明](src/README.md) 记录规则边界和实现。运行 `node tools/export_fans.mjs` 导出自定义番种 JSON。
- 使用 Python 3.9+ 和 Bash 运行 `bash scripts/ci_public.sh`，检查源码、类型、合成回归和示例。单独运行测试可用 `npm test --prefix tools`。

## 提交前检查

安装依赖后，在子仓库根目录运行：

```sh
npm run precheck --prefix tools
```

构建通过后依次运行以下两组，两组均通过才返回成功。

1. [核心功能测试](tools/tests/core) 根据牌型、计分规则、状态变化和公开接口构造独立用例。覆盖率仅由这一组产生，分母包含 `src/` 转译的全部运行时模块。行、分支和函数覆盖率分别达到 90%、80% 和 90% 才通过。
2. [成品牌谱测试](products/README.md) 按清单实际运行 `products/` 内的所有脚本，核验预期小局数、错误诊断和同种子输出。役满合集另核验末动作、倍数与结算字段。

`npm test --prefix tools` 和公开 CI 同时运行上述两组及已有专项回归。构建后可用 `npm run test:core --prefix tools` 查看逐文件覆盖报告，或运行 `npm run test:examples --prefix tools` 单独检查成品兼容性。

## 来源与许可

基于 GrandDawn 和 Fat-pig-Cui 的 [majsoul-replay-editor](https://github.com/Fat-pig-Cui/majsoul-replay-editor) 离线构造源码与示例，加入 TypeScript 严格检查、种子随机、规则修正和命令行转换。适用 [MIT 许可证](LICENSE)，见[核心声明](src/NOTICE)与[示例声明](products/NOTICE)。本项目是独立的非官方工具。
