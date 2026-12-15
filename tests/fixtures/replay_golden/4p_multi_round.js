// 合成黄金输出场景：只用离线构造 API，不含真实玩家资料。
// 四麻三小局：示例荣和、荒牌流局、摸牌自摸，覆盖连庄、本场和场次推进。
clearProject();
setConfig({category: 1, meta: {mode_id: 0}, mode: {mode: 1, detail_rule: {}}});
demoGame();
randomPaishan();
qiepai();
moqieLiuju();
begin_tiles[1] = '1112223334445m';
randomPaishan('5m');
qiepai();
mopai();
hupai();
