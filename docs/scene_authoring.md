# 声明式场景编写

在构造器仓库根目录运行以下命令。第一次运行先按主 README 安装依赖。

~~~sh
node tools/compile_scene.mjs tests/fixtures/synthetic_nine_gates_scene.json \
  -o tools/.local/replays/nine_gates.paipu.json
node tools/compile_scene.mjs tests/fixtures/synthetic_nine_gates_scene.json --inspect
~~~

示例为标准四麻东一局。南家第六次摸牌后立直，第七次摸到普通五万，自摸纯正九莲宝灯。牌谱计番只显示该双倍役满（ID 47），一发根据立直到和牌间的动作核定。场景输出使用已有转换器，可交给原有牌谱编码流程。运行命令需要 Node.js 20 或更新版本。

## 场景字段

| 字段 | 规则 |
| :---: | :---: |
| `version` | 必填，当前为 1。 |
| `seed` | 32 位非负整数，用于补齐剩余配牌和牌山。默认 1。 |
| `dealer` | 庄家座位 0–3，默认 0。 |
| `hands` | 四个起手牌串，如 `"112344m 0p 12z"`。允许空串及不满起手牌数，缺牌由剩余牌补齐。 |
| `wall.head`、`wall.tail` | 分别固定活牌山前缀及王牌后缀。尾部最后一张是第一次岭上牌。 |
| `actions` | 原子动作数组。与逆向目标互斥。 |
| `target` | 单个逆向和牌目标。 |
| `target_candidates` | 1–16 个目标，按顺序尝试，使用第一个通过全部断言及回读的候选。 |
| `strategy` | `tsumogiri` 默认摸切，`shape` 优先舍掉孤张并保留赤牌和相邻牌，`defense` 优先舍现物。可为四家分别指定策略，如 `["shape","tsumogiri","defense","shape"]`。 |
| `assertions` | 可组合检查 `winner`、`zimo`、`riichi_turn`、`win_turn`、`ippatsu`、`winning_tile` 和 `fan_ids`。 |

每种花色使用一张赤五和三张普通五。编译器先扣除全部显式起手牌、摸牌约束和固定牌山牌，再填充未指定的位置。回读时独立检查完整 136 张牌和每个摸切动作。输入错误输出含 `code`、`path` 和 `message` 的 JSON，失败不会创建牌谱文件。

## 动作

| `op` | 字段与含义 |
| :---: | :---: |
| `draw` | 从下一预定位置摸牌。可用 `tile` 同时约束所摸牌。开杠后从尾部摸岭上牌。 |
| `discard` | 可指定 `tile`，省略时采用所选策略。用 `riichi: true` 立直。 |
| `chi`、`pon`、`open_kan` | 指定鸣牌的 `seat` 和从其手中取出的 `tiles`。 |
| `closed_kan`、`added_kan` | 用 `tile` 指定暗杠或加杠的牌种。 |
| `fill` | 在等待普通摸牌时填充 `count` 个摸切循环。 |
| `win` | 自摸或单人荣和。荣和须显式提供和牌的 `seat`。 |
| `exhaustive` | 继续摸切直到活牌用尽，再记录荒牌流局。 |

普通摸切可附上 `seat` 来检查轮转顺序。立直要求门清、听牌和足够的剩余牌。已立直座位的自动切牌为摸切。当前场景入口覆盖单局，立直后暗杠、多人荣和、途中流局及活动场可使用 JavaScript 构造接口。

## 逆向目标与策略检查

目标接受闲家 `seat`、`riichi_turn`、`win_turn` 和 `winning_tile`。可以指定 `shape: "pure_nine_gates"` 或 `shape: "seven_pairs"`，并提供 `suit`。也可以提供任意合法的 13 张 `concealed_before_win` 牌串，由离线核心检验实际听牌及计分。目标座位允许预设部分或完整起手牌，包括目标和牌形之外的牌张。其他座位的配牌、牌山固定前后缀、立直与和牌巡目和所需番种都可以同时约束。

编译器保留目标座位预设的起手牌，优先利用固定牌山中可用的对应摸牌，在立直前逐张换掉目标手牌以外的牌，其余起手空位用目标手牌补足。立直前留有多少可用摸牌位置，限制了可换入的牌数。和牌张保留在指定巡目的摸牌位置。连续巡目产生一发，间隔数巡目则由原始动作核对一发状态。指定候选数组可尝试不同花色、巡目或牌形。

`--inspect` 验证生成结果后输出终局状态、各家手牌和副露、剩余牌山、逐动作历史及策略统计。统计包括摸牌次数、切牌次数和摸牌后切出不同牌的次数。`shape` 按对当前手牌结构的贡献选择切牌。`defense` 根据其他已立直座位各自公开的牌河，优先切对最多立直者为现物的牌，再用同一牌形启发式平分。赤五和普通五按同种牌比较。两种策略都使用当前信息，指标只度量生成动作。
