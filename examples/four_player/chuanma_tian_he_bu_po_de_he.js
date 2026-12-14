// SPDX-License-Identifier: MIT
clearProject();

// 赤羽之战的天和是不破地和的, 有汪汪录佐证: 137期片尾 https://www.bilibili.com/video/BV1jX4y1P7zi?t=598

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
            init_point: 100000,
        }
    }
});

begin_tiles[0] = '11234567899m159s';
begin_tiles[1] = '357m1123467899p';
begin_tiles[2] = '159m1123467899s';
begin_tiles[3] = '2224466888m159p';
randomPaishan('5p5s5m');
huanpai(['159s', '357m', '159m', '159p'], 1);
dingque('psmp');
hupai();

zimoHu();

zimoHu(true);
