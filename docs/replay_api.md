# 离线构造 API 参考

本页根据上游中文文档第 1–6 篇及当前源码整理，按 MIT 发布。座位从 0 开始，以下状态转移描述脚本编排顺序。 [上游中文文档](https://github.com/Fat-pig-Cui/majsoul-replay-editor/tree/main/doc) · [公开入口](../src/offline.ts) · [许可证](../LICENSE)

## 常规小局状态转移

| 当前状态 | 可执行动作 | 后续状态 |
| :---: | :---: | :---: |
| 新牌谱 | `clearProject()` → `setConfig()` → 填起手并建牌山 | 建立 `RecordNewRound`。庄家有 14 张时进入切牌、自摸、自家鸣牌或九种九牌判断。 |
| 摸牌或庄家起手 | `qiepai()`、`hupai()`、`zimingpai()`，符合条件时 `liuju()` | 切牌后等待响应。自摸或途中流局提交小局。杠与拔牌进入响应及补摸。 |
| 切牌 | `hupai()`、`mingpai()`、`liuju()`，无人响应时 `mopai()` | 荣和提交结算。吃碰后由鸣牌者切牌。明杠后由鸣牌者补摸。未鸣牌则由下家摸牌。 |
| 暗杠、加杠、拔北或补花 | 适用时先处理抢杠／和牌响应，再 `mopai()` | 补摸后回到摸牌状态。开杠后直接切牌会被拒绝。 |
| 可摸牌已耗尽 | `huangpai()` | 写入 `RecordNoTile`，结算并提交小局。 |
| 普通和牌或途中流局 | `hupai()` 或 `liuju(type?)` | 写入 `RecordHule` 或 `RecordLiuJu`，推进局况并提交到 `all_data.all_actions`。 |
| 已结束小局 | 设置下一局起手和牌山，必要时先用 `setRound()`、`setScores()` | 开始下一局。 |

途中流局编号 1–5 依次为九种九牌、四风连打、四杠散了、四家立直、三家和了。省略编号时按当前局面判断。 [动作实现](../src/core/core.ts) · [小局推进](../src/core/round.ts)

## 活动与特殊模式状态转移

| 模式 | 脚本状态转移 |
| :---: | :---: |
| 修罗／赤羽 | 建牌山 → 按配置换三张 → 赤羽按需定缺 → 摸切。赤羽的杠分可随下一次摸牌或局末结算。 |
| 血战／血流 | `hupai(seats, false)` 写入中途和牌 → 继续摸切。血战跳过已和牌的座位，血流允许再次和牌。`hupai(seats, true)` 显式终局，或打到荒牌。 |
| 暗夜 | `qiepai('anpai')` 写入暗牌 → 可选择 `kaipai(seat)` 或 `kaipaiLock(seat)` → 处理后续响应或摸牌。无人开牌时可直接摸牌，由构造器记录锁定。 |
| 占星 | `mopai([index])` 补充候选并选择指定位置 → 未选牌保留 → 按常规切牌。 |
| 背水 | `qiepai(tile, true, [type])` 指定普通、真或极立直 → 按立直后的流程推进。 |
| 龙之目玉 | 建牌山前 `setMuyuSeats()` → 消耗预设持有者队列 → 持有者切牌推进计数 → 点数结算应用持有者倍率。 |
| 魂之一击 | 宣言立直 → 连续摸切 → 连续摸牌计数耗尽且完成响应后进入过载，后续摸牌按座次推进。 |
| 强夺 | 调用 `qiangduoSubmit()` 写交牌记录，调用 `qiangduoTake()` 写取牌记录。两者记录动作，手牌与后续动作由脚本编排。 |
| 国标 | 合法和牌结束小局。启用错和陪打时，错和记录后仍可继续构造小局。补花走拔牌与补摸流程。 |
| 其他规则 | 配牌明牌、明镜、咏唱、天命、下克上和宝牌双刃仍沿用基本动作。它们分别影响公开牌、牌山、活动状态或计分。 |

[活动动作实现](../src/core/activity_function.ts) · [模式配置与成品](../products/其他活动场特殊规则/README.md)

## 变量速查

| 变量 | 用途 |
| :---: | :---: |
| `player_datas[seat]` | 设置合成昵称、角色、头像和装扮。 |
| `begin_tiles[seat]` | 设置各家起手牌串。 |
| `player_tiles[seat]` | 读取当前手牌数组。 |
| `all_data` | 读取当前与已提交动作，主要字段为 `cur_actions` 和 `all_actions`。 |

## 函数参数与返回值

### 对局配置

| 调用 | 参数与默认行为 | 返回 |
| :---: | :---: | :---: |
| `clearProject()` | 清空构造器状态。每份独立牌谱起始调用。 | `void` |
| `setConfig(config)` | 设置 `category`、`meta`、`mode` 等配置。规则开关置于 `mode.detail_rule`。 | `void` |
| `setRound(chang, ju, ben)` | 场风、庄家座位、本场数。 | `void` |
| `setScores(scores)` | 按座位设置当前点数。首局初始点数通过 `_scores_` 设置。 | `void` |
| `setPaishan(tiles)` | 设置去掉起手后的牌山。 | `void` |
| `randomPaishan(head?, tail?)` | 可选牌山头、尾，余牌随机填充。 | `void` |
| `setDealTiles(queues)`、`setDiscardTiles(queues)` | 按座位提供牌串。队列中 `.` 分别表示正常摸牌和摸切。 | `void` |

### 动作、活动及快捷操作

| 调用 | 参数与默认行为 | 返回 |
| :---: | :---: | :---: |
| `mopai(seat?, tile?, [index]?)` | 可选座位与牌。占星索引为 0–2。 | `void` |
| `qiepai(seat?, tile?, declaration?, [type]?, dark?)` | 宣言为布尔值或 `'kailiqi'`，背水档位 0–2，暗牌为 `'anpai'` 或 `'anpai_ignore_1000'`。无牌参数时读取切牌队列或摸切。 | `void` |
| `mingpai(seat?, tiles?, bust?)` | 他家鸣牌使用手中拿出的牌串或数组。省略时依次尝试明杠、碰、吃。川麻可指定杠分击飞。 | `void` |
| `zimingpai(seat?, tile?, type?, bust?)` | 自家鸣牌类型可用 `'angang'`、`'jiagang'`、`'babei'`、`'baxi'`。川麻可指定杠分击飞。 | `void` |
| `hupai(seats?, end?)` | 可指定单座或座位数组。连续和牌模式传 `true` 终局。 | `void` |
| `huangpai()`、`liuju(type?)` | 荒牌流局或途中流局。 | `void` |
| `setMuyuSeats(seats)` | 以座位数字串设定目玉持有者顺序。 | `void` |
| `huanpai(tiles, direction)` | 按座位给出换出的三张牌。方向 0、1、2 为逆时针、对家、顺时针。 | `void` |
| `dingque(gaps)` | 按座位提供花色串，例如 `'smps'`。 | `void` |
| `kaipai(seat)`、`kaipaiLock(seat)` | 指定开牌者，前一动作须为暗牌。 | `void` |
| `qiangduoSubmit(submits)` | 条目含 `submit_seat`、`groups`，组内含 `count`、`tiles`。 | `void` |
| `qiangduoTake(takes)` | 条目含 `take_seat`、`from_seat`、`count`、`tiles`。 | `void` |
| `normalMoqie(nOrTile?)`、`moqieLiqi(nOrTile?)` | 次数或一次指定切牌。默认一次。 | `void` |
| `comboMopai(nOrTile?)` | 重复自家鸣牌并补摸，或指定一次鸣牌的牌码。 | `void` |
| `mingQiepai(nOrTiles?)` | 数字为次数。单张牌指定鸣后打出的牌，多张指定鸣牌所用手牌。 | `void` |
| `zimoHu(end?)`、`moqieLiuju()` | 摸牌后自摸和牌，或摸切到荒牌流局。 | `void` |

五个基本动作 `mopai`、`qiepai`、`mingpai`、`zimingpai`、`hupai` 按参数类型识别上述选项。动作及结算从牌谱状态查看。

### 查询及导入

| 调用 | 参数 | 返回 |
| :---: | :---: | :---: |
| `getLeftTileCnt()` | 当前牌山。 | 可摸牌数。 |
| `getLstAction(num = 1)` | 倒数动作序号。略过换牌、定缺、杠分和占星候选填充。 | 动作对象。未开始小局时抛错，序号越界可能得到 `undefined`。 |
| `separate(tiles)` | 牌串或牌数组。 | 牌数组。 |
| `judgeTile(tile, type)` | 牌码及分类代码。常用 `Y` 幺九、`D` 中张、`T` 老头、`H` 字牌、`M/P/S` 花色、`L` 绿一色。 | 布尔值。 |
| `isEqualTile(a, b)` | 比较牌张，按普通牌归类赤五和特殊后缀。 | 布尔值。 |
| `calcHupai(tiles, type = false)` | 手牌数组。第二参数只用于控制百搭枚举路径，通常省略。 | 牌型编号，详见编写指南。 |
| `calcTingpai(seat, type = false)` | 玩家座位。设为 `true` 时也考虑本手已有四张的候选牌。 | `{ tile }[]`。 |
| `demoGame()` | 生成内置示例小局。 | `void` |
| `setPlayGame(rounds)` | 可见牌面对象或小局数组。 | `void` |
| `tenhou2Majsoul(json)` | 天凤编辑器数据，当前处理 `log[0]`。 | `void` |
| `reportYaku()` | 开启 `_report_yakus` 后填充一局报菜名牌例，单个 `RecordHule` 只有一个 hule，`yiman` 为 `false`、`title_id` 为 0，包含对局操作语音（9200–9207）、普通番种、流局满贯、赤羽番种、其余非番语音条目（9300–9312、9400–9403）以及全部役满番种（35–45、47–50）。客户端报番时在役满番种处清空番种列表并以 `yiman=true` 格式继续显示役满番种，仍为同一次和牌，结算点数按 192000 配置。 | `void` |
| `reportYaku_yiji()` | 开启 `_report_yakus` 后填充一姬专用报菜名牌例。 | `void` |

[离线牌谱编写指南](replay_authoring.md)
