// 魂之一击的连续摸牌次数归零后，三次暗杠接三次岭上摸牌。
clearProject();
setConfig({category: 1, meta: {mode_id: 0}, mode: {mode: 1, detail_rule: {hunzhiyiji_mode: true}}});
begin_tiles[0] = '333p333s33379m557z';
randomPaishan('1m1p1s2m2p3p', '8m3m3s');
qiepai('7z', true);
normalMoqie(5);
mopai();
for (const tile of ['3p', '3s', '3m']) {
    zimingpai(tile, 'angang');
    mopai();
}
hupai();
