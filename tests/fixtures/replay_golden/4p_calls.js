// 合成黄金输出场景：只用离线构造 API，不含真实玩家资料。
// 四麻暗杠、碰、吃后荒牌流局。
clearProject();
setConfig({category: 1, meta: {mode_id: 0}, mode: {mode: 1, detail_rule: {}}});
begin_tiles[0] = '11112345678899m';
begin_tiles[1] = '99m1122334455p6s';
begin_tiles[2] = '78p1112223334s5s';
begin_tiles[3] = '1234567z123456p';
randomPaishan();
zimingpai('1m', 'angang');
mopai();
qiepai('9m');
mingpai();
qiepai('6s');
mingpai();
qiepai('8p');
moqieLiuju();
