// SPDX-License-Identifier: MIT
clearProject();

// 忽略换三张, 初始点数设为 1000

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
            chuanma: true,
            init_point: 1000,
        }
    }
});

begin_tiles[0] = '11113334448889m';
begin_tiles[1] = '1112345678999p';
begin_tiles[2] = '1112345678999s';
begin_tiles[3] = '2223455567888s';
randomPaishan();
dingque('psmp');
zimingpai(true);
