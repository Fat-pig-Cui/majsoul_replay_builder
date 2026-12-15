# 成品牌谱

原仓库 `products/` 中收录的成品按上游目录和文件名组织。四个来自上游独立 `examples/` 目录的入门脚本归在这里的 `examples/` 下。脚本使用合成座位名，来源逐项登记在 [manifest.json](manifest.json)。 [来源声明](notice) · [MIT 许可证](license)

| 目录 | 内容 |
| :---: | :---: |
| `3P/`、`4P/` | 三麻、四麻、虚构作品复刻和对局模板 |
| `4P/所有役满合集/` | 按倍数和复合方式编排的 10 份脚本，共 99 局 |
| `其他活动场特殊规则/`、`自制模式/` | 活动场和自定义对局规则 |
| `国标麻将/`、`古役专题/` | 国标番种牌例与古役专题 |
| `预设模版/` | 装扮预设 |
| `作弊牌型/` | 极端牌型及报菜名模板，部分场景的牌张数量超出常规限制 |
| `examples/` | 上游入门脚本与基准输入 |

## 牌例说明和索引

- [自然役满合集逐局索引](../docs/yakuman_cases.md)
- [国标番种牌例索引](../docs/guobiao_fan_cases.md)
- [金八番的牌型分析](../docs/golden_eight_fan.md)
- [装扮预设索引](../docs/cosmetic_templates.md)
- [活动场配置](../docs/replay_authoring.md#活动场配置补充)

从构造器根目录可单独生成单倍役满篇。

```sh
node tools/convert_paipu.mjs 'products/4P/所有役满合集/01_单倍役满.js' \
  --seed 1831565813 -o tools/.local/replays/yakuman-single.paipu.json
```

`npm run test:examples --prefix tools` 按清单逐项运行脚本，核验预期小局数、错误诊断和同种子输出。役满合集另核验每局末动作、倍数和结算点差。 [成品门禁](../tools/tests/upstream_examples.test.mjs)

更新成品时同步登记原路径和预期小局数。进入公开仓库的脚本使用合成数据，并遵循公开文件检查。 [公开树检查](../scripts/check_public_tree.py)
