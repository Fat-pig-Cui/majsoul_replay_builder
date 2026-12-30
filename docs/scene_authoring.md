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
| `players` | 3 或 4，默认 4。三麻使用 108 张牌（去掉二至八万，赤牌为 0p、0s），支持 `kita` 拔北。 |
| `dealer` | 庄家座位 0–`players`-1，默认 0。 |
| `round` | 首局场况：`chang`（场风 0–3）、`ju`（必须等于 `dealer`）、`ben`（本场 0–99）、`riichi_sticks`（起始供托 0–64）。 |
| `scores` | 按座位排列的起始点数（非负整数），默认 25000（四麻）/35000（三麻）。 |
| `final` | 最终结算声明：`ranking`（座位顺序）、`scores`（按座位的最终点数）、`points`（按座位的精算点）。编译时与核心 `gameEnd` 结果核对。 |
| `constraints` | 过程约束数组，见“过程约束”。 |
| `rounds` | 多局场景数组，每局结构同单局（`hands`/`wall`/`actions`/`target`/`assertions`/`constraints`/`expect`）。不能与顶层单局字段同时使用，见“多局场景”。 |
| `initial` | 多局场景首局起始状态：`chang`、`ju`、`ben`、`riichi_sticks`、`scores`。 |
| `hands` | 与 `players` 数量一致的起手牌串，如 `"112344m 0p 12z"`。允许空串及不满起手牌数，缺牌由剩余牌补齐。 |
| `wall.head`、`wall.tail` | 分别固定活牌山前缀及王牌后缀（四麻 69/14，三麻 54/14）。尾部最后一张是第一次岭上牌。 |
| `actions` | 原子动作数组。与 `target` 同时出现时作为关键动作前缀，见“混合构造”。 |
| `target` | 单个逆向和牌目标。未提供 `after_target` 时必须同时给出 `win_turn` 和 `winning_tile`。 |
| `target_candidates` | 1–16 个目标，按顺序尝试，使用第一个通过全部断言及回读的候选。 |
| `after_target` | 与 `target` 同时使用：目标在立直切牌后停止自动和牌，改为执行这些动作，由它们决定终局。此时 `target` 不得指定 `win_turn`、`winning_tile`。 |
| `strategy` | `tsumogiri` 默认摸切，`shape` 优先舍掉孤张并保留赤牌和相邻牌，`defense` 优先舍现物。可为四家分别指定策略，如 `["shape","tsumogiri","defense","shape"]`。 |
| `mode` | 构造模式，默认 `strict`。`synthetic` 允许附加 `intent`、`title`、`description` 元数据；`display` 还可附加 `display` 展示对象。三种模式共用 `tools/lib/scene_modes.mjs` 的能力描述。 |
| `assertions` | 可组合检查规划层结果（`winner`、`zimo`、`riichi_turn`、`win_turn`、`ippatsu`、`winning_tile`、`fan_ids`）与核心结果断言（番符、宝牌、点数、手牌、听牌、副露、振听、包牌、结算），见“目标断言与结果核对”。 |

每种花色使用一张赤五和三张普通五。编译器先扣除全部显式起手牌、摸牌约束和固定牌山牌，再填充未指定的位置。回读时独立检查完整 136 张牌和每个摸切动作。失败不会创建牌谱文件。

## 格式校验与诊断

[`tools/scene_schema.json`](../tools/scene_schema.json) 是场景格式的 JSON Schema（2020-12）。生成场景前可把它交给大模型或编辑器做补全和校验。编译器在规划前用同一文件校验结构，未知字段、牌码格式、取值范围和 `target`/`target_candidates` 并存都在这一步报错。牌张守恒、轮转和规则仍由编译器检查。

错误输出到 stderr，是一个 JSON 对象：

| 字段 | 含义 |
| :---: | :---: |
| `code` | `schema`、`tile_budget`、`tile_conflict`、`state`、`target`、`assertion`、`constraint`、`ledger`、`core`、`invalid_win` 等。 |
| `path` | 出错输入的 JSONPath。 |
| `message` | 中文说明。 |
| `source` | 可选。冲突的另一方，如某摸牌位置已被 `$.wall.head[24]` 固定；牌张超量时为已占用该牌的路径数组。状态错误指向最后成功执行的动作或相关输入路径。 |
| `hints` | 修复建议数组，可能为空。 |
| `state` | 可选。规划和继续编译过程中状态错误或核心回读失败时的状态快照，包含 `seat`、`phase`、`hand`、`rivers`、`melds`、`kita`、`wall_remaining`、`draws`、`replacement_draws`、`scores`、`riichi_sticks` 和 `last_action`。 |

修复时先看 `source` 判断保留哪一方，再按 `hints` 修改。状态快照中的 `scores` 是规划器记账（初始点数扣除立直棒和暗牌、开牌费用），不包含和牌结算，结算以离线核心回读为准。

## 动作

| `op` | 字段与含义 |
| :---: | :---: |
| `draw` | 从下一预定位置摸牌。可用 `tile` 同时约束所摸牌。开杠或拔北后从尾部摸岭上牌。 |
| `discard` | 可指定 `tile`，省略时采用所选策略。用 `riichi: true` 立直。暗夜之战用 `anpai: true` 暗牌（需要 `rules.reveal_discard`，不能与立直同时使用）。 |
| `chi`、`pon`、`open_kan` | 指定鸣牌的 `seat` 和从其手中取出的 `tiles`。三麻不能吃牌，不能鸣未开牌的暗牌。 |
| `auto_call` | 指定座位从上一张公开舍牌自动选择副露，优先明杠、碰、吃。没有可执行副露时返回状态错误。 |
| `auto_riichi` | 指定当前座位按场景策略选择切牌并宣布立直，离线核心会继续核对门清、听牌、点数和剩余牌山。 |
| `auto_kan` | 指定当前座位从手牌中自动选择暗杠，随后进入岭上补摸，杠合法性由离线核心核对。 |
| `auto_added_kan` | 指定当前座位从已碰副露中自动选择加杠，随后进入岭上补摸，抢杠窗口和杠合法性由离线核心核对。 |
| `auto_rinshan` | 在杠后补摸窗口执行自摸和，和牌方式由核心记录为岭上开花路径。 |
| `auto_chankan` | 在加杠窗口执行荣和，和牌方式由核心记录为抢杠路径。 |
| `auto_haitei`、`auto_houtei` | 推进到最后一张活牌并执行自摸或荣和。 |
| `auto_pass`、`auto_win` | 记录声明式弃和或自动和牌决策。弃和不改变核心动作历史。 |
| `auto_rank` | 按当前账面点数生成确定顺位，平分时按座位号稳定排序。 |
| `auto_mute`、`auto_point_diff` | 记录默听决策，或把当前账面点数作为确定的点差结果暴露给断言和编辑器。 |
| `closed_kan`、`added_kan` | 用 `tile` 指定暗杠或加杠的牌种。立直后只允许暗杠刚摸到的牌，并在生成脚本中校验听牌不变。 |
| `kita` | 三麻拔北。从当前座位手牌取出 `4z`（可省略 `tile`），随后从尾部补摸。 |
| `fill` | 在等待普通摸牌时填充 `count` 个摸切循环。 |
| `advance` | 推进摸切。三种形式三选一：`count` 为 N 个摸切循环；`turns` 为 N 个完整巡（等于 `count = N × players`）；`until` 为过程条件，按自然摸切推进到条件满足即停：`{seat?, draw?, discard?, turn?}`，`draw`/`discard` 在对应座位摸到/打出该牌种（赤五与普通五按同种比较）后立即停止，`turn` 需配合 `seat`，在该座位第 N 次摸牌前停止。牌山用尽仍未满足时报 `state` 错误。`until` 之后的 `draw.tile` 位置由运行时换牌检查。 |
| `win` | 自摸、单人荣和或多人荣和。荣和须显式提供 `seat`，多人荣和用 `seats`（例如 `[1, 2]`）；`have_toutiao` 规则下拒绝多家，`have_sanjiahele` 规则下三家和须改用 `abort`。 |
| `abort` | 途中流局，`type` 为 `nine_terminals`（九种九牌）、`four_winds`（四风连打）、`four_kans`（四杠散了）、`four_riichi`（四家立直）或 `triple_ron`（三家和了，需 `rules.have_sanjiahele` 和 `seats` 三家座位）。规划器先校验对应条件，再输出核心的 `liuju(type)`。 |
| `unveil` | 暗夜之战开牌：紧接其他座位的暗牌切牌，`seat` 为开牌者，`lock: true` 对应 `kaipaiLock`。 |
| `huanpai` | 换三张，仅在小局开始且未切牌前使用；`type` 为 0–2，`tiles` 为四家各交出的 3 张牌串。 |
| `dingque` | 定缺，仅在小局开始且未切牌前使用；`gaps` 为四家花色字符串。 |
| `exhaustive` | 继续摸切直到活牌用尽，再记录荒牌流局。 |

普通摸切可附上 `seat` 来检查轮转顺序。立直要求门清、听牌和足够的剩余牌。已立直座位的自动切牌为摸切。场景入口支持单局与多局（`rounds`）。活动场可声明暗夜、换三张、定缺、咏唱规则和龙之目玉动作；占星之战声明式校验牌山剩余三张及以下禁止开杠；天命及需要特殊牌面后缀的活动场规则仍使用 JavaScript 构造接口，不在此入口伪造结果。三麻当前主要支持纯 `actions` 场景；逆向模板按 `players` 通用处理，但未做三麻模板专项验收。

## 过程约束

`constraints` 是声明式、可组合的过程约束数组，数组内全部满足才通过。约束在规划阶段求值：每次动作（含 `fill`/`advance` 内部每一步）后检查一次，终局时再对未决约束求值。违反时抛出 `constraint` 诊断，`path` 指向 `$.constraints[i]`，`source` 指向触发动作（如 `$.actions[3]`、`$.target` 或初始手牌 `$.hands[1]`），`state` 为检查时刻的状态快照，`hints` 给出约束摘要。牌种比较默认按牌种（`0m` 与 `5m` 同种）。

| `type` | 字段 | 含义 |
| :---: | :---: | :---: |
| `riichi_before` | `seat`、`turn` | 该座位不晚于第 `turn` 巡（切牌巡目 ≤ `turn`）立直。超过该巡未立直即违反。 |
| `no_win_before` | `turn`、`seat?` | 任何座位（或指定座位）不得在第 `turn` 巡前和牌（`win_turn < turn` 违反）。 |
| `river_never` | `tiles`、`seat?` | 牌河（含被鸣走的舍牌）不得出现这些牌。 |
| `hand_never` | `tiles`、`seat?` | 任一时刻手牌（含起手与摸牌瞬间）不得出现这些牌。 |
| `draw_never` | `tiles`、`seat?` | 不得摸到这些牌（含岭上牌）。 |
| `draw_by` | `seat`、`tile`、`turn` | 该座位不晚于第 `turn` 巡摸到该牌（摸牌巡目 = 历史记录的摸牌序号）。 |
| `discard_by` | `seat`、`tile`、`turn` | 该座位不晚于第 `turn` 巡打出该牌。 |
| `all`、`any` | `constraints` | 合取 / 析取 1–16 个子约束。`any` 只在全部子约束都违反时违反。 |
| `not` | `constraint` | 取反。 |

示例：

~~~json
"constraints": [
  {"type": "riichi_before", "seat": 1, "turn": 6},
  {"type": "no_win_before", "turn": 5},
  {"type": "river_never", "seat": 1, "tiles": "1m"},
  {"type": "hand_never", "tiles": "7z"}
]
~~~

`allow_partial` 计划在未终局时只检查已经发生的违反，未决约束留到继续编译后判断。

## 多局场景

`rounds` 声明多局，每局是独立的单局结构（`hands`、`wall`、`actions`、`target`、`target_candidates`、`after_target`、`strategy`、`assertions`、`constraints`、`expect`）。顶层使用 `initial` 声明首局场况与点数，`final` 声明最终顺位与点数；顶层不能同时出现 `hands`、`actions`、`round`、`scores` 等单局字段。

跨局点数、本场、供托和亲家由离线核心自动继承：编译器逐局规划，每局结束后向核心追加一个探针局并读取核心推进后的下一局局头（`RecordNewRound` 的 `chang`、`ju`、`ben`、`liqibang`、`scores`），作为下一局规划与回读核验的起始状态，不自行重算结算。每局可用 `expect` 显式断言该局起始状态（`chang`、`ju`、`ben`、`riichi_sticks`、`scores`），与核心推导值不一致时报 `assertion` 并给出推导值。多局场景必须通过 `compileScene`（`compile_scene.mjs`）编译，`planScene` 会报 `schema` 错误提示。

每局分别核验动作回读、结果断言与结算账本；失败诊断的 `path`/`source` 带 `$.rounds[k]` 前缀。`final` 与核心 `gameEnd` 排序核对。多局场景中的 `target_candidates` 会按顺序尝试候选，规划、探针推进或最终回读/断言失败时都会继续回退到下一个候选；全部失败时报 `unsatisfied`。核心本身不自动判定终局（如飞人/全庄结束），局数由 `rounds` 长度决定。

## 目标断言与结果核对

`assertions` 中以下键由规划器直接核对：`winner`、`zimo`、`riichi_turn`、`win_turn`、`ippatsu`、`winning_tile`、`fan_ids`。其余键在离线核心回读后基于核心输出核对（默认针对主和牌者 `hules[0]`；指定 `winner` 时改为选中该座位的和牌结果；多人和牌时其余和牌者也可用 `delta_scores` 等整局字段核对），失败报 `assertion`：

| 字段 | 核对来源 |
| :---: | :---: |
| `fans` | 核心 `hule.fans` 的子集匹配，每项 `{id?, name?, val?}`；`name` 用标准番种中文名（如 `纯正九莲宝灯`、`立直`、`宝牌`）。`fans_exact: true` 时要求番种多重集完全一致。 |
| `han`、`fu`、`yakuman` | 核心 `hule.count`、`hule.fu`、`hule.yiman`。 |
| `dora`、`aka_dora`、`ura_dora`、`kita_dora` | 核心番种 ID 31/32/33/34 的 `val` 合计。 |
| `point_sum`、`point_rong`、`point_zimo_qin`、`point_zimo_xian` | 核心 `hule` 对应点数（不含本场与供托）。 |
| `hand` | 和牌手牌（核心 `hule.hand` 加上和牌张 `hu_tile`），按牌张多重集比较。 |
| `waits` | 主和牌者的听牌，来自核心 `calcTingpai` 的终局探针，按牌种集合比较。 |
| `tenpai` | 局末听牌座位集合（核心 `calcTingpai` 非空）。 |
| `furiten` | 局末振听座位集合（核心 `zhenting.result`）。核心把振听荣和判为诈和（`invalid_win`），因此该断言用于自摸或非和牌座位。 |
| `pao_seats` | 主和牌者的包牌责任座位（核心 `hule.baopai_seats`）。 |
| `melds` | 副露列表，每项 `{seat?, op, tiles}`；`op` 为 `chi`/`pon`/`open_kan`/`closed_kan`/`added_kan`，默认主和牌者。 |
| `delta_scores`、`scores`、`old_scores` | 本局核心记录的结算前点数、逐座点数变化与结算后点数。 |

终局探针通过转换器的 `--probe-out` 机制在生成脚本终局后调用核心钩子采集（听牌、振听、点数、供托、手牌、副露），不改变牌谱输出。

## 结算账本

每次 `compileScene` / `compilePlan` 编译都会建立独立的逐局结算账本（返回值的 `ledger`，`--inspect` 中也会输出），并与核心输出逐项核对：

- 每局条目 `{from, to, reason, amount}`：`from`/`to` 为座位，`-1` 表示牌桌。`reason` 为 `riichi`（立直棒）、`anpai`（暗牌费）、`unveil`（开牌/锁定费）、`ron`、`tsumo`、`bao`（包牌）、`honba`（本场）、`kyotaku`（供托领取）、`noten`（流局罚符）、`nagashi`（流局满贯）。
- 校验：账本各座位净额与核心 `delta_scores` 一致；局初点数加账本余额等于核心结算后点数；点数加供托池（每根 1000）在局初与局末守恒；核心终局探针点数与供托与账本一致；流局罚符按 `get_fafu` 规则（`noting_fafu_1/2/3` 可覆盖）逐对生成。
- 包牌：账本支持包牌自摸、包牌荣和、包牌家同时放铳、多人和牌含包牌、多包牌、包杠、龙之目玉倍率、天命与下克上倍率、三麻无自摸损（`_no_zimosun`）以及本场分摊；`bao` 为包牌责任者支付，`ron` 为放铳家支付余额，`tsumo` 按各座位实际负担逐笔记录。
- 流局满贯：按核心 `RecordNoTile.scores` 逐满贯家展开为 `nagashi` 条目；三麻 `_no_zimosun` 时只做净额核对。
- 未建模的活动场结算（如川麻查大叫、花猪）会在净额核对阶段报 `ledger` 不一致。

## 混合构造

`actions` 与 `target` 同时出现时，编译器先执行 `actions` 作为关键剧情前缀，再从前缀结束处按逆向目标安排目标座位的换牌、立直和和牌，其余座位摸切或按策略切牌。示例见 [`tests/fixtures/synthetic_mixed_target_scene.json`](../tests/fixtures/synthetic_mixed_target_scene.json)：东家先切 7z，西家摸 1z 并切出，之后南家完成九莲宝灯。

当前规则与限制如下，违反时返回 `target` 或 `state` 诊断和修复建议：

- 前缀可以使用 `draw`、`discard`、`fill`、`advance`、`chi`、`pon`、`open_kan`、`closed_kan`、`added_kan` 和 `kita`。前缀中的副露和杠会改变轮转和摸牌序号，目标生成按前缀结束时的座位和摸牌计数继续排布。前缀中的和牌、途中流局和开牌留给 `after_target` 或纯 `actions` 场景。
- 目标座位在前缀中只能摸切，不能副露、开杠或拔北，也不能指定 `tile`、`riichi` 或 `anpai`，以保证门清立直。
- 前缀中其他座位的副露牌必须来自其起手牌；缺少时返回带状态快照的 `state` 诊断。
- 目标的立直摸牌必须在前缀之后。前缀消耗的摸牌次数和建议的最小 `riichi_turn` 会写在 `hints` 中。
- 前缀中带 `tile` 的摸牌与目标需要的位置冲突时，诊断的 `source` 指出占用者。
- 提供 `after_target` 时，目标只生成到立直切牌，之后执行 `after_target` 中的动作并必须自行产生终局；此时不自动添加 `winner`、`zimo`、`ippatsu`、`win_turn` 和模板番种断言。

## 查询工具

`tools/query_scene.mjs` 输出 JSON，错误格式与编译器相同。和牌形判定使用离线核心的 `calcHupai`，计分来自核心生成的牌谱。

~~~sh
node tools/query_scene.mjs legal_actions scene.json
node tools/query_scene.mjs waits --hand "1112345678999m"
node tools/query_scene.mjs shanten --hand "123m 456p 789s 12z 33z"
node tools/query_scene.mjs score tests/fixtures/synthetic_mixed_target_scene.json
node tools/query_scene.mjs inspect tests/fixtures/synthetic_nine_gates_scene.json
~~~

- `legal_actions` 按 `allow_partial` 规划场景，返回当前座位、阶段和候选动作。摸牌阶段列出摸牌、其他座位对上一张舍牌的吃、碰、明杠和荣和；切牌阶段列出切牌、立直切牌、暗杠、加杠、三麻拔北、自摸和九种九牌。立直、自摸和荣和按核心 `calcHupai` 的和牌形筛选；查询工具会用离线核心实际编译候选来过滤无役、振听等无效和牌，并按食替规则排除吃/碰后被鸣牌及同顺子另一端牌的切牌候选。占星之战牌山剩余三张及以下时不列出开杠候选。
- `waits` 对 13 张（或 3n+1 张）手牌返回听牌，对 14 张手牌返回每种能听牌的切法。与核心 `calcTingpai` 一样排除第五张虚听。
- `shanten` 返回完整向听数：-1（和了）、0（听牌）及一向听以上各档；13 张手牌在一向听时附有效进张，14 张手牌返回切一张后的最优向听数。标准形、七对子和国士形取最小向听数。
- `score` 编译场景并返回各和牌者的番种、符、点数，以及场况分数变化。
- `inspect` 与 `compile_scene.mjs --inspect` 相同。

## 实体牌身份与流转

每张物理牌都有稳定 id，格式为牌码加出现序号（如 `0m#1`、`5m#2`），在同一场景和种子下按起手牌座位顺序、再按牌山位置顺序分配。`state.hand_ids`、`state.melds[].tile_ids`、`state.kita_ids`、`state.rivers[].tile_id` 和 `state.wall_remaining_ids` 给出当前持有关系；`state.flow` 逐动作记录每张牌从 `wall`、`dead_wall`、`hand`、`river` 到 `hand`、`river`、`meld`、`kita`、`win` 的移动，每条带 `step`（历史序号）、`op`、`tile_id`、`tile`、`from` 和 `to`。`history` 中的摸切、杠、拔北条目也带 `tile_id`。

## 快照、回滚与继续编译

`snapshotScene(plan)` 保存完整引擎状态（包括实体牌、牌山、轮转、立直、分数记账和历史），`rollbackScene(plan, snapshot)` 恢复该状态。`continueScene(plan, actions, options)` 从计划的当前状态继续执行新的动作，返回新计划而不修改原计划；失败时抛出带状态快照的 `SceneError`。`trySceneActions(plan, actionLists)` 在快照上依次尝试多组后续动作，每组互不影响，返回每组的成功计划或错误，用于在快照上尝试不同后续并回滚，而不是通用分支求解器。继续时若 `draw` 指定 `tile` 与当前位置不同，会在尚未观察且未被约束的牌山位置中交换同种牌，否则报告 `tile_conflict`。继续得到的计划可交给 `compilePlan(plan)` 转换并回读核验。

编辑器可用 `createSceneSession(scene)` 创建增量会话。`session.apply(actions)` 提交一批动作，`session.snapshot()` 保存可恢复快照，`session.restore(snapshot)` 回滚，`session.fork()` 创建独立会话，`session.branch(actionLists)` 在父会话不变的情况下并行尝试多个后续动作。动作失败时会话保持原计划不变。`session.inspect()` 返回可安全展示的状态、终局、断言和动作统计，不暴露可变引擎对象。

~~~js
import {continueScene, planScene, trySceneActions} from './tools/lib/scene_authoring.mjs';
const partial = planScene({version: 1, allow_partial: true, hands: ['...', '', '', ''], actions: [{op: 'discard'}]});
const branches = trySceneActions(partial, [[{op: 'pon', seat: 1, tiles: '11z'}, {op: 'discard'}, {op: 'exhaustive'}]]);
const plan = continueScene(partial, [{op: 'draw'}, {op: 'exhaustive'}]);
~~~

## 逆向目标与策略检查

目标接受闲家 `seat`、`riichi_turn`、`win_turn` 和 `winning_tile`。可以指定 `shape: "pure_nine_gates"` 或 `shape: "seven_pairs"`，并提供 `suit`。也可以提供任意合法的 13 张 `concealed_before_win` 牌串，由离线核心检验实际听牌及计分。设置 `fans` 后，编译器会生成标准形候选并逐一交给离线核心回读，直到满足番种匹配。目标座位允许预设部分或完整起手牌，包括目标和牌形之外的牌张。其他座位的配牌、牌山固定前后缀、立直与和牌巡目和所需番种都可以同时约束。目标默认自摸，设置 `zimo: false` 并提供不同于 `seat` 的 `source_seat` 后，会固定放铳座位在目标巡摸到 `winning_tile` 并打出，再生成荣和。设置 `dora` 或 `ura_dora` 后会从目标和牌形反向选择对应指示牌，设置 `aka_dora` 后会在目标五牌中安排赤五，并自动加入对应结果断言。

编译器保留目标座位预设的起手牌，优先利用固定牌山中可用的对应摸牌，在立直前逐张换掉目标手牌以外的牌，其余起手空位用目标手牌补足。立直前留有多少可用摸牌位置，限制了可换入的牌数。和牌张保留在指定巡目的摸牌位置。连续巡目产生一发，间隔数巡目则由原始动作核对一发状态。指定候选数组可尝试不同花色、巡目或牌形。

`--inspect` 验证生成结果后输出终局状态、各家手牌和副露、剩余牌山、逐动作历史及策略统计。统计包括摸牌次数、切牌次数、摸牌后切出不同牌的次数和确定性 `naturalness.score`。`rankScenePlans(plans)` 可对多个计划按评分排序。`shape` 按对当前手牌结构的贡献选择切牌。`defense` 根据其他已立直座位各自公开的牌河，优先切对最多立直者为现物的牌，再用同一牌形启发式平分。赤五和普通五按同种牌比较。两种策略都使用当前信息，指标只度量生成动作。

批量候选场景可用 `node tools/scene_eval.mjs <scene.json | directory>` 评测。默认输出每个文件的通过状态和失败路径，添加 `--json` 输出完整的结构化诊断，失败项会使命令返回非零状态。

候选生成器可用 `node tools/scene_retry.mjs <scene.json | directory>` 自动重试。工具按确定的文件名顺序选择首个成功场景，并在 JSON 输出中保留所有失败诊断。

本地编辑器可用 `node tools/editor_server.mjs` 启动，默认监听 `127.0.0.1:4317`。编辑器只调用离线编译器，不读取客户端资源。

通用动作搜索可用 `node tools/solve_scene.mjs scene.json goal.json`。目标对象支持终局、胜者、和牌方式、和牌张、放铳座位、历史动作前缀或后缀、包含的核心动作、包含的自动动作、座位、阶段、摸牌/补牌次数、杠数、拔北数、手牌和副露。搜索会把显式合法动作与自动副露、立直、杠、岭上、抢杠、海底/河底、和牌、弃和、默听、顺位和点差动作放入同一有界队列，并通过离线核心过滤和牌候选。`maxNodes` 和 `maxDepth` 可由 API 调用方限制搜索规模，CLI 返回动作路径、计划状态和搜索节点数。
