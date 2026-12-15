# 离线牌谱生成核心

`offline.ts` 提供离线构造 API，由转换器调用。构建按 `tsconfig.json` 做严格类型检查，并将生成物写入被 Git 忽略的 `tools/.generated/`。API 用法、活动场动作和导入示例见 [离线牌谱编写指南](../docs/replay_authoring.md)。

## 源码与维护

- `core/offline_adapter.ts` 提供 `HostCapabilities`，将构造核心与浏览器宿主隔离。
- `core/state.ts` 管理整场和单局状态，`core/round.ts` 负责提交小局和推进场次。旧 API 经 `data.ts` 访问共享状态，`setConfig()` 复制调用者传入的配置。
- `core/calc_fan.ts` 提供兼容入口，`calc_fan_chuanma.ts`、`calc_fan_guobiao.ts`、`fan_search.ts` 和 `rule_context.ts` 承担具体规则与搜索。
- `core/settlement.ts` 按付款人记录逐笔整数转账及牌桌奖励。自摸 `point_sum` 取各家实际取整后付款之和。赤羽花猪支付取 `max(8000, 查大叫点数)`。
- `core/rng.ts` 提供可注入种子的 Fisher–Yates 洗牌。百搭候选比较时排除里宝，同分候选使用种子随机顺序，最终结算按正常规则计入里宝。

修改 TypeScript 后运行 `npm test --prefix tools`。定点规则回归覆盖合成状态下的计番、结算和动作分支，golden 测试对照完整合成牌谱的动作与诊断。上游脚本兼容性由独立门禁覆盖。文件入口见 [规则回归](../tools/tests/known_rule_issues.test.mjs) 和 [上游示例](../examples/readme.md)。

## 规则与验证边界

- 禁用役满复合时是否应同时取消包牌仍待裁定。现有合成反例为纯大三元自摸，开关切换前责任者独付 32000，切换后庄家付 16000、另两家各付 8000。
- 国标补花与人和的交互仍待确认。此前的完整补花、补摸、计番流程未复现误计。
- 占星按实际牌山剩余三张及以下禁止开杠。构造接口能生成相关动作时，仍须检查完整动作是否合法。
- 下克上的倍率以和牌时的点数为准，同批支付在计算倍率后入账。下克上、宝牌开关联动和一色三／四连环名称均按现有规则口径维护。

合成用例验证对应输入的离线输出。完整动作合法性、真实客户端画面和服务器行为各需独立证据。

## 来源与许可

本目录取自 2026-10-02 的本地源码快照。原 `constants.ts` 的 SHA-256 为 `45d1ce63e8b1ff8166412f0ed29ae3354419e24f3d359da2d6cccfd357d037b0`。本地移植保留离线构造、计分和结算，加入严格类型检查与显式宿主接口。来源、署名与许可范围见 [notice](notice)、[license](license) 和 [第三方声明](../readme.md)。
