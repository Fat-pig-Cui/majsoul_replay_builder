// 合成黄金输出场景：只用离线构造 API，不含真实玩家资料。
// 三麻无自摸损：庄家立直后自摸，基本点不是 100 的整数倍。
// 按四麻标准切上后均摊北家份额，核对各家付款与自摸总额。
clearProject();
setConfig({category: 1, meta: {mode_id: 0}, mode: {mode: 11, detail_rule: {_no_zimosun: true}}});
begin_tiles[0] = '112233p456789s5z9m';
begin_tiles[1] = '1112223334449s';
begin_tiles[2] = '1112223336667z';
randomPaishan();
qiepai('9m');
normalMoqie(2);
mopai('1z');
qiepai('1z', true);
normalMoqie(2);
mopai('2z');
qiepai('2z');
normalMoqie(2);
mopai('5z');
hupai();
