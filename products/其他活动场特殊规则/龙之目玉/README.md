# 龙之目玉模式

活动场对应 `mode_id` 是 35, 关键词是 `muyu_mode`

## 规则说明

- 开始时会翻开3张宝牌指示牌, 最多翻开5张宝牌指示牌, 之后开杠不再增加
- 开始时随机一位玩家获得目玉标记, 当该玩家累计打出5张牌后(鸣牌除外), 目玉标记会随机重新选择一位玩家(包括自己)
- 目玉标记的玩家本局和牌后可获得双倍点数(立直棒, 本场费除外), 但放铳或他家自摸时需要支付双倍的点数(立直棒, 本场费除外)
- 各家起始点数 40000

## 函数特殊说明

### 设置目玉位置

`setMuyuSeats(muyu_seats)`

`muyu_seats` 指定一小局目玉出现的位置顺序, 若顺序队列已用完, 则目玉位置随机刷新

例子: `setMuyuSeats('1230');`

## 示例牌谱

- [demo01](demo01.js)

源自 GrandDawn 与 Fat-pig-Cui 的上游中文文档，按 MIT 发布。 [上游原文](https://github.com/Fat-pig-Cui/majsoul-replay-editor/blob/main/products/%E5%85%B6%E4%BB%96%E6%B4%BB%E5%8A%A8%E5%9C%BA%E7%89%B9%E6%AE%8A%E8%A7%84%E5%88%99/%E9%BE%99%E4%B9%8B%E7%9B%AE%E7%8E%89/README.md)
