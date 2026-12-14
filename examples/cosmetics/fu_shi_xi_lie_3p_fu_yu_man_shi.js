// SPDX-License-Identifier: MIT
clearProject();

// 同期UP装扮:
// 立直棒-饺子
// 和牌-烟花
// 立直-鼠生威

player_datas[0].nickname = '合成玩家0';
player_datas[1].nickname = '合成玩家1';
player_datas[2].nickname = '合成玩家2';
player_datas[0].avatar_id = 401708;
player_datas[1].avatar_id = 401804;
player_datas[2].avatar_id = 406603;

player_datas[0].views = player_datas[1].views = player_datas[2].views = [
    {slot: 0, item_id: 305028}, // 立直棒-饺子
    {slot: 1, item_id: 305029}, // 和牌-烟花
    {slot: 2, item_id: 305303}, // 立直-鼠生威
];

setConfig({
    category: 1,
    meta: {mode_id: 0},
    mode: {
        mode: 11,
        detail_rule: {
            init_point: 100000,
        }
    }
});

// 示例对局
demoGame();
