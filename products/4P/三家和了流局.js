// SPDX-License-Identifier: MIT
clearProject();


player_datas[0].nickname = '合成玩家0';
player_datas[1].nickname = '合成玩家1';
player_datas[2].nickname = '合成玩家2';
player_datas[3].nickname = '合成玩家3';
player_datas[0].avatar_id = 400102;
player_datas[1].avatar_id = 400104;
player_datas[2].avatar_id = 400105;
player_datas[3].avatar_id = 400106;

setConfig({
    category: 1,
    meta: {mode_id: 0},
    mode: {
        mode: 1,
        detail_rule: {
            have_sanjiahele: true,
        }
    }
});

begin_tiles[0] = '1112340678999m6z';
begin_tiles[1] = '1112223334446z';
begin_tiles[2] = '19m19p19s1234567z';
begin_tiles[3] = '222444666888s6z';
randomPaishan();
qiepai(true);
liuju(5);
