// 合成黄金输出场景：只用离线构造 API，不含真实玩家资料。
// 三麻默认规则：示例荣和后荒牌流局。
clearProject();
setConfig({category: 1, meta: {mode_id: 0}, mode: {mode: 11, detail_rule: {}}});
demoGame();
randomPaishan();
qiepai();
moqieLiuju();
