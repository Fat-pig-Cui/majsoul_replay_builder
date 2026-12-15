# 离线牌谱编写指南

## 生成第一份牌谱

在仓库根目录使用 Node.js 20 或更新版本。

~~~sh
npm ci --prefix tools --ignore-scripts
node tools/convert_paipu.mjs tests/fixtures/synthetic_generator.js \
  --seed 1831565813 -o tools/.local/replays/guide.paipu.json
~~~

重复执行时更换输出文件名。种子固定洗牌及脚本中对 `Math.random()` 的调用。转换器默认只导出已结束的小局，调试时可用 `--include-current` 附加当前小局。

## 对局、起手与牌山

1. 每份脚本开头调用 `clearProject()`，再用 `setConfig({category: 1, meta: {mode_id: 0}, mode: {mode: 1, detail_rule: {}}})` 配置四麻东风。三麻、二麻可参考已有示例。`_chang_ju_ben_num_: [场风, 庄家座位, 本场数, 供托棒数]` 和 `_scores_` 可设定首局状态。场风和座位从 0 开始。
2. 用 `player_datas[seat]` 设置合成昵称、头像或个人装扮。客户端初始视角通过启动器的 `--main-seat auto|0|1|2|3` 选择。
3. 用 `begin_tiles[seat]` 指定起手。牌码用 `m/p/s/z` 表示万／筒／索／字，`0` 表示赤五，支持 `123m 055p 77z` 这样的简写。庄家 14 张、闲家 13 张。缺牌可由随机牌山补齐。
4. 用 `randomPaishan(head, tail)` 固定起手以外的牌山头尾，其他牌按种子填充。`.` 表示随机占位。常规四麻的尾部最后一张是第一次岭上摸牌。已有完整牌山时用 `setPaishan(text)`，输入同样从起手之后开始。
5. 局末调用和牌或流局函数提交结果。下一局重新设起手及牌山，点数和场次由结算推进。如需跳转，在下一局构造前调用 `setRound(chang, ju, ben)`。仅在需要手动设定当前点数时使用 `setScores(scores)`，首局初始点数用 `_scores_`。

[四麻起手示例](../tests/fixtures/synthetic_generator.js) · [三麻](../tests/fixtures/replay_golden/3p_default.js) · [二麻](../tests/fixtures/replay_golden/2p_default.js) · [多局](../tests/fixtures/replay_golden/4p_multi_round.js)

## 摸切、鸣牌与结束小局

| 调用 | 用法 |
| :---: | :---: |
| `mopai()`、`mopai(seat, tile)` | 自动按动作顺序摸牌，或指定座位和牌。常规开局庄家已有 14 张，可直接切牌。 |
| `qiepai()`、`qiepai('6z', true)` | 自动切牌，或指定牌并立直。可显式传座位，用 `'kailiqi'` 生成开立直。 |
| `mingpai()`、`mingpai(seat, '23p')` | 自动选择吃碰杠，或指定座位与从手中取出的牌。碰或吃之后切牌，开杠之后补摸。 |
| `zimingpai('1m', 'angang')` | 暗杠。加杠用 `'jiagang'`，拔北用 `'babei'`，拔牌类型及牌张受当前规则配置影响。 |
| `hupai()`、`hupai(1)`、`hupai([1, 2])` | 从最近动作推断和牌，或指定单个／多个和牌座位。血流、赤羽等连续和牌规则的结束条件另见各模式。 |
| `huangpai()`、`liuju(type?)` | 分别记录荒牌流局和途中流局。途中流局类型 1 至 5 为九种九牌、四风连打、四杠散了、四家立直、三家和了。 |

批量动作可用 `setDealTiles()`、`setDiscardTiles()` 按座位预设摸切。常用组合是 `normalMoqie(n)`、`moqieLiqi(tile)`、`comboMopai(n)`、`mingQiepai(tile)`、`zimoHu()` 和 `moqieLiuju()`。调试时用 `getLstAction()`、`getLeftTileCnt()`、`calcTingpai(seat)` 查看最近动作、可摸牌数和听牌。可读 `player_tiles`、`all_data` 检查状态，优先通过构造接口改动。 `separate()` 可拆分牌串，`judgeTile()` 和 `isEqualTile()` 提供牌型筛选和赤牌等效比较，`calcHupai()` 返回牌张的和牌形编号。 [离线 API 定义](../src/offline.ts) · [吃碰杠示例](../tests/fixtures/replay_golden/4p_calls.js)

## 活动场和特殊规则

| 规则 | 配置或关键动作 |
| :---: | :---: |
| 修罗、赤羽 | 开局后用 `huanpai(tiles, direction)` 换三张，方向 0／1／2 分别为逆时针／对家／顺时针。赤羽换牌后用 `dingque(gaps)` 定缺。见 [赤羽荒牌结算示例](../tests/fixtures/replay_golden/chuanma_multi_ting_draw.js)。 |
| 龙之目玉 | 在牌山初始化前用 `setMuyuSeats(seats)` 设定持有者。 |
| 暗夜 | `reveal_discard: true`。先 `qiepai('anpai')`，紧接着可用 `kaipai(seat)` 开出该牌，或用 `kaipaiLock(seat)` 记录开牌后锁定。见 [开牌与锁定](../tests/fixtures/activity_dark_lock.js)。 |
| 占星、背水 | 占星 `mopai(seat, [index])` 可选候选牌位置。牌山余三张及以下开杠会触发校验提示。背水以 `qiepai(tile, true, [type])` 选择立直类型，`type` 为 0、1 或 2。 |
| 魂之一击 | `hunzhiyiji_mode: true`。连续摸牌计数归零后的三次暗杠各接一次岭上摸牌，计数保持 0。见 [动作示例](../tests/fixtures/activity_soul_strike.js)。 |
| 下克上 | `amusement_switches: [18]`。按和牌当时点数计算倍率，小于 10000 为 4 倍，10000 至 19999 为 3 倍，20000 至 29999 为 2 倍，其余为 1 倍。见 [跨局示例](../tests/fixtures/activity_score_multiplier.js)。 |
| 强夺、宝牌双刃 | 强夺用 `qiangduoSubmit()` 和 `qiangduoTake()` 写入交牌与取牌动作。模式 ID、开关和宝牌双刃计番口径见 [活动场配置](../readme.md)。 |
| 二人、开立直、血流 | 二人可参考模式 21。血流可以打到荒牌，或显式用 `hupai(true)` 结束。 |
| 国标、古役 | 国标用 `_guobiao: true`，补花另设 `_guobiao_huapai: true`，当前构造示例用 `0m` 代表花牌。雀魂古役用 `guyi_mode: true`，一番街古役用 `_yifanjieguyi: true`。见 [国标补花](../tests/fixtures/display_flower.js)、[雀魂古役](../examples/ancient_yaku/majsoul.js) 和 [一番街古役](../examples/ancient_yaku/ichifan.js)。 |

## 导入可见牌面与天凤编辑器数据

**可见牌面。** 把观察到的牌写成对象后调用 `setPlayGame(round)`，也可传小局数组。为每个在座玩家传 `tiles0..3`、`paihe0..3` 和 `fulu0..3` 对应字段，以空字符串或空数组表示缺项。牌河用 `g` 标记摸切、`r` 标记立直，例如 `5pgr`。副露用 `_` 标记下一张为被鸣的牌，例如 `_213m`，用 `^` 标记加杠补的牌。填写 `dora` 与 `li_dora`，以 `first_op` 选择普通开局（0）、暗杠开局（1）或直接处理结局（2）。当前实现会读取庄家的第一条牌河记录。用 `end_mode: 1` 加 `hu_seat` 指定和牌，空的和牌座位数组会自动推断，`2` 表示途中流局，其他值走荒牌流局。若最后一步是摸牌，可填 `lst_mopai`。隐藏牌由种子补齐，生成后应核对可见动作。 [可运行合成示例](../tests/fixtures/import_visible_tiles.js)

**天凤编辑器 JSON。** 在可信脚本中调用 `tenhou2Majsoul({log: [...]})`。单局数组依次包含局头、点数、表里宝牌指示牌，再按座位各放一组起手、摸牌、切牌。当前实现处理 `log[0]`，会修改输入数组，按现有规则重建动作并以荒牌动作收尾。请选择与输入相符的座位数。输入中的结果和后续小局需要另行构造。 [可运行合成示例](../tests/fixtures/import_tenhou.js)

两份示例均可作为 `tools/convert_paipu.mjs` 的输入。

