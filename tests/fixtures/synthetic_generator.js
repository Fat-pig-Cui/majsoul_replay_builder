// 完全合成示例：使用真实构造 API 生成小局，不复制真实玩家资料。
clearProject();
setConfig({category: 1, meta: {mode_id: 0}, mode: {mode: 1, detail_rule: {}}});
for (let seat = 0; seat < 4; seat++) player_datas[seat].nickname = `合成玩家${seat}`;
player_datas[0].avatar_id = 40012101;
begin_tiles[0] = '11122233344477z';
begin_tiles[1] = '1112340678999m';
begin_tiles[2] = '1112340678999p';
begin_tiles[3] = '1112340678999s';
randomPaishan();
hupai();
