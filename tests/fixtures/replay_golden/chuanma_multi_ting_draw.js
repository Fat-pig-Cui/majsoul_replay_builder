// 合成黄金输出场景：两名玩家听牌、两名玩家未听牌的赤羽荒牌流局。
// 用于固定多人查大叫的逐家结算和零和输出。
clearProject();
setConfig({category: 1, meta: {mode_id: 0}, mode: {mode: 1, detail_rule: {chuanma: true}}});
begin_tiles[0] = '1112223334445p';
begin_tiles[1] = '2223334445556p';
randomPaishan();
dingque('mmmm');
qiepai();
moqieLiuju();
