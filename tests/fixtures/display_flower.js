// 国标用赤五万表示花牌。庄家补花后切八筒，南家荣和。
clearProject();
setConfig({category: 1, meta: {mode_id: 0}, mode: {mode: 1, detail_rule: {
    _guobiao: true, _guobiao_huapai: true
}}});
for (let seat = 0; seat < 4; seat++) player_datas[seat].nickname = `合成玩家${seat}`;
begin_tiles[0] = '123456789s1230m8p';
begin_tiles[1] = '111222z123456m8p';
begin_tiles[2] = '123456789p4567s';
begin_tiles[3] = '123456789m1234p';
randomPaishan('7s', '9s');
zimingpai('0m', 'babei');
mopai();
qiepai('8p');
hupai(1);
