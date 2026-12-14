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
            _guobiao: true,
            _guobiao_no_8fanfu: true,
            _guobiao_lianzhuang: true,
        }
    }
});

// 组合龙, 门前请, 平和, 四归一, 坎张
begin_tiles[0] = '147m258p2333469s1z';
begin_tiles[1] = '2223334445556z';
begin_tiles[2] = '1122336678999p';
begin_tiles[3] = '1122445678999s';
randomPaishan('3s');
qiepai();
normalMoqie();
hupai();
