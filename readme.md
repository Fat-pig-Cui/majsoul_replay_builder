# Mahjong Soul Replay Builder

用 JavaScript 编写自制雀魂牌谱，离线生成 `.paipu.json`。支持手牌、牌山、动作、计番与结算。可单独运行，无需客户端或账号。

## 快速开始

在仓库根目录使用 Node.js 20 或更新版本和 npm。

```sh
npm ci --prefix tools --ignore-scripts
node tools/convert_paipu.mjs examples/examples/1.js --seed 1831565813
```

结果写入 `tools/.local/replays/1.paipu.json`。使用 `-o` 指定输出，覆盖已有文件需传入 `--force`。只运行可信脚本，子进程的超时机制不限制文件和网络访问。

- [编写指南](docs/replay_authoring.md) 介绍基本动作、导入和活动场。宝牌双刃使用 `baopaishuangren_mode: true`。
- [示例目录](examples/readme.md) 提供三麻、四麻、役满、活动场和国标等脚本。
- [核心说明](src/readme.md) 记录规则边界和实现。运行 `node tools/export_fans.mjs` 导出自定义番种 JSON。
- 使用 Python 3.9+ 和 Bash 运行 `bash scripts/ci_public.sh`，检查源码、类型、合成回归和示例。单独运行测试可用 `npm test --prefix tools`。

## 来源与许可

基于 GrandDawn 和 Fat-pig-Cui 的 [majsoul-replay-editor](https://github.com/Fat-pig-Cui/majsoul-replay-editor) 离线构造源码与示例，加入 TypeScript 严格检查、种子随机、规则修正和命令行转换。适用 [MIT 许可证](license)，见[核心声明](src/notice)与[示例声明](examples/notice)。本项目是独立的非官方工具。
