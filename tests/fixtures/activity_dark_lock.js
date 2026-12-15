// 南家开牌，庄家付费锁定。南家下一巡暗牌被西家开出并荣和。
clearProject();
setConfig({category: 1, meta: {mode_id: 0}, mode: {mode: 1, detail_rule: {reveal_discard: true}}});
begin_tiles[0] = '1112345678999m7z';
begin_tiles[2] = '123456p789s111z5z';
randomPaishan('5z');
qiepai('7z', 'anpai');
kaipaiLock(1);
mopai();
qiepai('anpai');
kaipai(2);
hupai(2);
