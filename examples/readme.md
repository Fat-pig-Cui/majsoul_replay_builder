# 上游合成牌谱示例

本目录收录上游离线构造脚本。导入时使用合成座位名。清单中的 `source` 记录已知的上游路径，署名与授权见 [notice](notice) 和 [license](license)。

| 目录 | 内容 |
| :---: | :---: |
| `examples/` | 上游入门示例和基准输入 |
| `three_player/`、`four_player/` | 三麻、四麻牌谱及虚构作品复刻 |
| `yakuman/` | 所有自然役满合集，10 份脚本共 99 局，按单倍至六倍及复合方式编号 |
| `activity/`、`custom/`、`special/` | 活动场、自制规则和极端牌型 |
| `guobiao/`、`ancient_yaku/` | 国标麻将、雀魂古役和一番街古役 |
| `cosmetics/`、`templates/` | 装扮预设和可直接运行的对局模板 |

合集各脚本可单独生成牌谱。例如在仓库根目录生成单倍役满篇。

```sh
node tools/convert_paipu.mjs examples/yakuman/01_single.js \
  --seed 1831565813 -o tools/.local/replays/yakuman-single.paipu.json
```

[manifest.json](manifest.json) 记录脚本清单、固定种子和预期小局数。[示例门禁](../tools/tests/upstream_examples.test.mjs) 用该清单运行脚本，检查清单与目录一致、小局数符合预期、重复运行结果一致。役满合集还校验每局和牌、倍数和结算连续性。

`special/` 含用于测试极端牌型的合成脚本，部分牌张数量超出常规牌桌限制。

引入或更新示例时，选择符合离线 API 生命周期的合成脚本，并同步更新清单。涉及真实账号、牌谱链接、本机路径、日志或非源码资源的示例应排除。该门禁覆盖构造脚本兼容性，麻将规则由独立的规则回归和 golden 测试核验。
