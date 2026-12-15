# 下克上模式

活动场对应 `mode_id` 是 53, 关键词是 `amusement_switches`, 而且该数组中要有 18

## 规则说明

- 玩家和牌时, 和牌倍率受当前所持点数影响
    - 30000点及以上: 和牌倍率x1
    - 20000点-29900点: 和牌倍率x2
    - 10000点-19900点: 和牌倍率x3
    - 9900点及以下: 和牌倍率x4
- 本场点数, 不听罚符, 流局满贯不受和牌倍率影响
- 立直成功时支付1000点, 可能会影响和牌倍率

## 示例牌谱

- [demo01](demo01.js)

源自 GrandDawn 与 Fat-pig-Cui 的上游中文文档，按 MIT 发布。 [上游原文](https://github.com/Fat-pig-Cui/majsoul-replay-editor/blob/main/products/%E5%85%B6%E4%BB%96%E6%B4%BB%E5%8A%A8%E5%9C%BA%E7%89%B9%E6%AE%8A%E8%A7%84%E5%88%99/%E4%B8%8B%E5%85%8B%E4%B8%8A/README.md)
