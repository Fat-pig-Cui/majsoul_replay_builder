// 庄家从 29000 点起步，首局按 2 倍结算，下一局切换为 1 倍。
clearProject();
setConfig({
    category: 1,
    meta: {mode_id: 0},
    mode: {mode: 1, detail_rule: {amusement_switches: [18], _scores_: [29000, 25000, 25000, 25000]}},
});
for (let round = 0; round < 2; round++) {
    begin_tiles[0] = '123m123p123s11122z';
    randomPaishan('', '4p9s1p1s');
    hupai();
}
