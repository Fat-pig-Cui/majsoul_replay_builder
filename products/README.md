# 成品牌谱

这里的成品主要取自原 [majsoul-replay-editor](https://github.com/Fat-pig-Cui/majsoul-replay-editor) 仓库，原仓库 `products/` 下的内容由 Fat-pig-Cui 编写。目录按原样组织。来源逐项登记在 [manifest.json](manifest.json)。 [来源声明](NOTICE) · [MIT 许可证](LICENSE)

| 目录 | 内容 |
| :---: | :---: |
| `3P/`、`4P/` | 三麻、四麻、虚构作品复刻和对局模板 |
| `4P/所有役满合集/` | 按倍数和复合方式编排的 10 份脚本，共 99 局 |
| `其他活动场特殊规则/`、`自制模式/` | 活动场和自定义对局规则 |
| `国标麻将/`、`古役专题/` | 国标番种牌例与古役专题 |
| `预设模版/` | 装扮预设 |
| `作弊牌型/` | 极端牌型及报菜名模板，部分场景的牌张数量超出常规限制 |

## 牌例说明和索引

- [自然役满合集逐局索引](4P/所有役满合集/README.md)
- [国标番种牌例索引](国标麻将/国标所有番种nomi/README.md)
- [金八番的牌型分析](国标麻将/金八番/README.md)
- [装扮预设索引](预设模版/README.md)
- [活动场配置](../docs/replay_authoring.md#活动场配置补充)

### 其他目录说明

- [对局操作语音合集](3P/对局操作语音合集/README.md)
- [修罗之战相关](4P/修罗之战相关/README.md)
- [包牌与包杠的本场划分](4P/包牌与包杠的本场划分/README.md)
- [天才麻将少女](4P/影视作品名场面还原/天才麻将少女/README.md)
- [所有报菜名合集](4P/所有报菜名合集/README.md)
- [赤羽之战相关](4P/赤羽之战相关/README.md)
- [作弊牌型](作弊牌型/README.md)
- [纯享版报菜名](作弊牌型/纯享版报菜名/README.md)
- [古役专题](古役专题/README.md)
- [国标麻将](国标麻将/README.md)
- [其他活动场特殊规则](其他活动场特殊规则/README.md)
- [自制模式](自制模式/README.md)

### 上游历史资料

- [汪汪录名场面复刻](4P/其他牌谱/汪汪录名场面复刻/README.md)
- [第五届火龙果杯决赛](4P/其他牌谱/第五届火龙果杯决赛/README.md)
- [十八倍铳满_一个真实存在的测试对局](4P/十八倍铳满_一个真实存在的测试对局/README.md)
- [MLeague](4P/影视作品名场面还原/MLeague/README.md)
- [第五届火龙果杯部分对局](根据可见手牌和牌河生成雀魂牌谱/第五届火龙果杯部分对局/README.md)

从构造器根目录可单独生成单倍役满篇。

```sh
node tools/convert_paipu.mjs 'products/4P/所有役满合集/01_单倍役满.js' \
  --seed 1831565813 -o tools/.local/replays/yakuman-single.paipu.json
```

`npm run test:examples --prefix tools` 按清单逐项运行脚本，核验预期小局数、错误诊断和同种子输出。役满合集另核验每局末动作、倍数和结算点差。 [成品门禁](../tools/tests/upstream_examples.test.mjs)

`node tools/product_trace.mjs --all --write-index` 把每份成品展开成逐步 trace（写入 `tools/.local/traces/`），并更新 [trace_index.json](trace_index.json) 中的局数、番种、规则和结局摘要。意图层场景在 `scenes/`。 [trace 格式](../docs/product_trace_format.md)

更新成品时同步登记原路径和预期小局数。进入公开仓库的脚本使用合成数据并遵循公开文件检查；`4P/其他牌谱/` 与 `4P/十八倍铳满_一个真实存在的测试对局/` 中的真实牌谱及说明列在公开树检查的白名单中，保留真实昵称与牌谱 UUID。 [公开树检查](../scripts/check_public_tree.py)
