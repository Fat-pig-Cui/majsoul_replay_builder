// SPDX-License-Identifier: MIT
clearProject();

// 川麻的理论最大牌型是 花天月地清十八罗汉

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
        }
    }
});

begin_tiles[0] = '22335777889p159s';
begin_tiles[1] = '2589m445569p159s';
begin_tiles[2] = '112346689p3467s';
begin_tiles[3] = '114699m469p3467s';
randomPaishan('', '23785p');
huanpai(['159s', '159s', '238p', '469p'], 1);
dingque('msmp');
qiepai('9p');
mingQiepai('2m');
normalMoqie(50);
mopai();
comboMopai(4);
hupai();
huangpai();
