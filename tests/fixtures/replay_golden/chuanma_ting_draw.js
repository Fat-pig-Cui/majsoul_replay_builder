// 合成黄金输出场景：只用离线构造 API，不含真实玩家资料。
// 赤羽定缺后 seat 1 保持 1112223334445p 听牌，其余玩家摸切至荒牌流局。
// 覆盖 JS-13 修复后的查大叫分支；修复前该动作链会抛出 ReferenceError。
clearProject();
setConfig({category: 1, meta: {mode_id: 0}, mode: {mode: 1, detail_rule: {chuanma: true}}});
begin_tiles[1] = '1112223334445p';
randomPaishan();
dingque('mmmm');
qiepai();
moqieLiuju();
