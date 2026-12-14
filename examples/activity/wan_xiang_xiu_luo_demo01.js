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
            wanxiangxiuluo_mode: true,
        }
    }
});

begin_tiles[0] = 'b145678m22349p19s';
begin_tiles[1] = 'b23p237s1236666z';
begin_tiles[2] = 'b19m14569p23688s';
begin_tiles[3] = 'b1p17s112233444z';
randomPaishan('7s7s', '7z....');
huanpai(['9p19s', '123z', '19m1p', '1p17s'], 1);
hupai();

zimoHu();

zimoHu(true);
