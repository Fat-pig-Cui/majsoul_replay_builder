// 合成黄金输出场景：只用离线构造 API，不含真实玩家资料。
// 赤羽定缺后全员荒牌流局，覆盖花猪支付。
// 有听牌者的查大叫结算由同目录的 chuanma_ting_draw.js 覆盖。
clearProject();
setConfig({category: 1, meta: {mode_id: 0}, mode: {mode: 1, detail_rule: {chuanma: true}}});
randomPaishan();
dingque('mmmm');
qiepai();
moqieLiuju();
