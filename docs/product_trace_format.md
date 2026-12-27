# 成品 trace 格式

trace 是成品牌谱的展开层。每行一个 JSON 对象，记录一个动作及执行后的状态摘要，供阅读和定位错误。trace 由工具生成，不要手改。

## 生成

在构造器仓库根目录运行。

~~~sh
# 单个脚本或已转换的牌谱 JSON，输出到标准输出
node tools/product_trace.mjs 'products/4P/三家流满.js'
node tools/product_trace.mjs tools/.local/replays/example.paipu.json

# 全部成品，写入 tools/.local/traces/，并重写 products/trace_index.json
node tools/product_trace.mjs --all --write-index

# 一致性检查：重新生成并比对索引中的 trace 摘要；意图层场景比对
node tools/product_trace.mjs --check --full
node tools/product_trace.mjs --scenes
~~~

脚本由 `tools/lib/replay_worker.mjs` 在离线核心中执行，种子取 `products/manifest.json` 的 `seed`，与 `convert_paipu.mjs` 相同。状态通过重放核心记录的动作得到，不读取核心内部变量，所以同一套代码也能展开 `compile_scene.mjs` 的输出。

全部 trace 约 3.8 MiB，属于生成物，只写入已忽略的 `tools/.local/traces/`，不提交。提交的是 `products/trace_index.json`，其中每个成品保存一份摘要和 trace 的 SHA-256。

## 行类型

所有行都有 `type`。牌码与核心一致，`0m` 为赤五。手牌串按花色合并，例如 `"19m19p19s1234567z"`。

### meta

文件第一行。

| 字段 | 含义 |
| :---: | :---: |
| `format` | 格式版本，当前为 1。 |
| `source` | 来源路径，相对构造器仓库根目录。 |
| `seed` | 执行种子。展开已有牌谱 JSON 时省略。 |
| `mode` | `config.mode.mode`。 |
| `rounds` | 小局数。 |

### round

每局开始一行，对应 `RecordNewRound`。

| 字段 | 含义 |
| :---: | :---: |
| `round_index` | 从 0 开始的小局序号。 |
| `round` | 如 `东1-0`，即场风、局数和本场。 |
| `dealer`、`ben`、`liqibang` | 庄家座位、本场数、场供立直棒。 |
| `players` | 人数，三麻为 3。 |
| `scores`、`wall_left`、`doras` | 开局点数、剩余可摸牌数、宝牌指示牌。 |
| `hands` | 各家起手牌串。 |

### step

局内每个非终局动作一行。

| 字段 | 含义 |
| :---: | :---: |
| `round_index`、`round` | 所属小局。 |
| `step` | 局内动作序号，从 1 开始，与该局 `all_actions` 下标一致。 |
| `op` | 见下表。 |
| `seat`、`tile` | 操作座位和牌。 |
| `hand`、`melds`、`river` | 动作执行后该座位的手牌、副露和牌河。被鸣走的牌从牌河移除。 |
| `in_riichi` | 该座位已立直，且本行不是立直宣言本身。 |
| `wall_left`、`scores` | 动作执行后的剩余可摸牌数和点数。 |

| `op` | 来源动作 | 附加字段 |
| :---: | :---: | :---: |
| `draw` | `RecordDealTile` | |
| `discard` | `RecordDiscardTile` | `tsumogiri`、`riichi`，可选 `double_riichi`、`open_riichi` |
| `discard_hidden` | `RecordRevealTile`（暗夜之战暗牌） | 同上 |
| `chi`、`pon`、`open_kan` | `RecordChiPengGang` | `from`、`tiles` |
| `closed_kan`、`added_kan` | `RecordAnGangAddGang` | |
| `nukidora` | `RecordBaBei` | |
| `exchange` | `RecordChangeTile`（换三张） | `change_type` |
| `win_mid` | 血战、血流的中途和牌 | `wins`、`delta_scores` |
| `kan_payment` | `RecordGangResult` | `delta_scores` |
| `false_win` | `RecordCuohu` | `zimo` |
| `select_gap`、`lock_tile`、`unveil`、`fill_awaiting` | 川麻定缺和活动场动作 | 原记录中的关键字段 |
| `other` | 未登记的动作 | `record` |

副露写成 `pon(1z,1z,1z)`、`closed_kan(2s)`、`added_kan(5m,5m,0m,5m)` 或 `nukidora(4z)`。

### result

每局最后一行，记录结算。

| `op` | 来源动作 | 附加字段 |
| :---: | :---: | :---: |
| `win` | `RecordHule`、`RecordHuleXueZhanEnd`、`RecordHuleXueLiuEnd` | `wins`、`delta_scores` |
| `exhaustive_draw` | `RecordNoTile` | `tenpai`（按座位）、`nagashi_mangan` |
| `abortive_draw` | `RecordLiuJu` | `liuju_type`、`liuju_name` |
| `kan_payment` | `RecordGangResultEnd`（开杠击飞） | `delta_scores` |

结算行还给出全部座位的 `hands`、`melds`，以及 `doras`、`wall_left` 和结算后 `scores`。

`wins` 中每项包括 `seat`、`zimo`、`tile`、`hand`、`melds`、`riichi`、`fu`、`han`、`yakuman`、`points` 和 `fans`。`fans` 每项为 `{id, name, val}`。番种名称取自 `tools/lib/fan_names.mjs`，自制番和国标番运行时从核心 `constants.js` 读取；查不到时 `name` 为 `null`。

示例：

```json
{"type":"step","round_index":0,"step":9,"round":"东1-0","op":"discard","seat":0,"tile":"4p","tsumogiri":true,"riichi":true,"hand":"3s","melds":["closed_kan(2s)","closed_kan(4s)","closed_kan(6s)","closed_kan(8s)"],"river":["4p"],"wall_left":65,"scores":[24000,25000,25000,25000]}
```

## 重放偏差

展开器按动作增减手牌。动作要切出的牌不在重放手牌中时，工具输出“重放偏差”警告，`--check` 视其为失败。当前全部成品没有偏差。

## 索引 `products/trace_index.json`

`products` 按清单键记录每个成品：

| 字段 | 来源 |
| :---: | :---: |
| `intent` | 人工填写的示范要点，默认 `null`。重写索引时保留。 |
| `tags` | 初始为上游目录名，人工修改后重写索引时保留。 |
| `players`、`rounds`、`mode`、`steps` | trace 统计。 |
| `rules` | `detail_rule` 中取真值的键名，即特殊规则。 |
| `endings` | 本牌谱出现的结局：`tsumo`、`ron`、`multi_ron`、`exhaustive_draw`、`nagashi_mangan`、`abortive_N`、`kan_bust`。 |
| `features` | 出现过的立直、鸣牌、役满等。 |
| `fans` | 出现过的番种 ID 与名称。 |
| `max_han` | 非役满和牌的最高番数。 |
| `trace_sha256` | 完整 trace 文本的 SHA-256。 |

`failures` 列出执行失败的脚本和错误信息。

## 意图层场景 `products/scenes/*.scene.json`

场景文件包一层元数据，用于保存 `source`、`compare` 等场景格式之外的字段。编译器的场景格式本身已支持 `intent`、`title`、`description` 和 `display`（需 `synthetic` 或 `display` 模式），但 `source`、`compare`、`known_divergence` 仍需外层包装。

| 字段 | 含义 |
| :---: | :---: |
| `source` | 对应成品脚本。 |
| `intent` | 自然语言说明。 |
| `scene` | 传给 `compile_scene` 的场景。 |
| `compare` | `full` 要求编译结果的 trace 与原 trace 逐行一致（忽略 meta 行）。`prefix` 只要求前 `min_common_lines` 行一致。 |
| `known_divergence` | `prefix` 时说明差异原因。 |

## 调试闭环

1. 断言或客户端显示在某局某步出错时，运行 `node tools/product_trace.mjs <脚本>`，用 `round_index` 和 `step` 找到该行，读该座位的 `hand`、`river` 和 `wall_left`。
2. 往前看同一座位的 `draw` 行，确认牌山给出的牌是否符合预期。
3. 有意图层场景时修改 `scene.json`，否则修改原脚本。
4. 再生成 trace，与旧文件 `diff`。`--scenes` 会报告共同前缀长度和第一处差异行。
5. 成品变更后运行 `--all --write-index` 更新索引，并提交 `products/trace_index.json`。
