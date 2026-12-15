// 合成黄金输出场景：只用离线构造 API，不含真实玩家资料。
// 四麻闲家默听荣和断幺九 1 番 40 符（双碰听 5p／8p，基本点 320），覆盖点数向上取整。
clearProject();
setConfig({category: 1, meta: {mode_id: 0}, mode: {mode: 1, detail_rule: {}}});
begin_tiles[0] = '1112223336667z8p';
begin_tiles[1] = '234m345p678s5588p';
begin_tiles[2] = '1112223334445s';
begin_tiles[3] = '1112223334445m';
randomPaishan('', '1z....');
qiepai('8p');
hupai(1);
