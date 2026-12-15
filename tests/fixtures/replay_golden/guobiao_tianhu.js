// 合成黄金输出场景：只用离线构造 API，不含真实玩家资料。
// 国标庄家起手和牌。
clearProject();
setConfig({category: 1, meta: {mode_id: 0}, mode: {mode: 1, detail_rule: {_guobiao: true}}});
begin_tiles[0] = '11223344556677z';
begin_tiles[1] = '1112345678999m';
begin_tiles[2] = '1112345678999p';
begin_tiles[3] = '1112345678999s';
randomPaishan();
hupai();
