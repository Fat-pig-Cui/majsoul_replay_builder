// 四麻报菜名合集 · 14 小局
clearProject();

player_datas[0].nickname = '一姬-契约';
player_datas[1].nickname = '新年初诣';
player_datas[2].nickname = '一姬当千';
player_datas[3].nickname = '绮春歌';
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
            init_point: 500000,
        }
    }
});

// 第1小局 · 东一局 0 本场，天和六倍役满
begin_tiles[0] = '11122233344477z';
begin_tiles[1] = '1112340678999m';
begin_tiles[2] = '1112340678999p';
begin_tiles[3] = '1112340678999s';
randomPaishan();
hupai();

// 第2小局 · 东一局 1 本场，地和五倍役满
setRound(0, 0, 1);
begin_tiles[1]='1122233344477z';
randomPaishan('1z');
qiepai();
zimoHu();

// 第3小局 · 东二局 0 本场，九莲宝灯、清老头、国士无双
setRound(0, 1, 0);
begin_tiles[1]='1p';
begin_tiles[2]='1123405678999p';
begin_tiles[3]='111999m1p111999s';
begin_tiles[0]='19m9p19s11234567z';
randomPaishan();
qiepai('1p');
hupai();

// 第4小局 · 东三局 0 本场，四杠大三元、小四喜、二杯口
setRound(0, 2, 0);
begin_tiles[3]='1111m5555z6667z3s';
begin_tiles[0]='12s11122233344z';
begin_tiles[1]='1122377889999s';
randomPaishan('6z45p3s', '6s7s1s7s6s6s2s5s8s8s9m777z');
qiepai();
mopai();
comboMopai('1m');
comboMopai('5z');
comboMopai('6z');
comboMopai('7z');
qiepai();
normalMoqie();
moqieLiqi();
mopai();
qiepai();
hupai();

// 第5小局 · 东四局 0 本场，河底三响
setRound(0, 3, 0);
begin_tiles[3]='99p111556667z23m7s';
begin_tiles[0]='555m055p455506s7z';
begin_tiles[1]='2222p4444m8888m9p';
begin_tiles[2]='19m19p19s1234567z';
randomPaishan('2s3p5z8s6m' + 'D...'.repeat(14) + 'DDD', '7z....4s4s4s4p4p4z4p8p4p8p3m666m');
qiepai('3m');
moqieLiqi();
mopai();
qiepai('9p');
mingpai('99p');
qiepai('2m');
mopai();
qiepai('5z');
mingpai('55z');
qiepai('7s');
normalMoqie();
mopai();
comboMopai('2p');
comboMopai('4m');
comboMopai('8m');
comboMopai('6m');
qiepai();
normalMoqie(60);
hupai();

// 第6小局 · 南二局 0 本场，海底七对子
setRound(1, 1, 0);
begin_tiles[1] = '2222055588899m1z';
begin_tiles[2] = '11m22p344556677s';
begin_tiles[3] = '1333305558888p';
begin_tiles[0] = '2222338889999s';
randomPaishan('1z', '3s......7s1p4s1p4s1p..9m.');
qiepai();
normalMoqie();
mopai();
comboMopai(2);
qiepai();
mingQiepai('5m');
normalMoqie(64);
zimoHu();

// 第7小局 · 南四局 0 本场，纯正九莲、绿一色、连南
setRound(1, 3, 0);
begin_tiles[3]='3m8s4444z';
begin_tiles[0]='1299m789p12s222z5p';
begin_tiles[1]='1112340678999s';
begin_tiles[2]='244466688s666z2p';
randomPaishan('1p2p4p6p7p8p9m3s', '1z.2m....');
comboMopai('4z');
qiepai('3m');
mingpai('12m');
qiepai('5p');
normalMoqie(2);
mopai();
qiepai('8s');
mingpai('88s');
qiepai('2p');
normalMoqie(4);
mopai();
qiepai();
hupai();

// 第8小局 · 西三局 0 本场，岭上开花、连西、一气通贯
setRound(2, 2, 0);
begin_tiles[2]='8p';
begin_tiles[3]='123456789m5p';
begin_tiles[0]='333z12456789m5p5s';
randomPaishan('7p8p7s8s3z', '9s.2m...5p');
qiepai('8p');
mopai();
qiepai('3m');
mingpai('12m');
qiepai('5s');
normalMoqie(3);
mopai();
comboMopai('3z');
hupai();

// 第9小局 · 西四局 0 本场，四风连打
setRound(2, 3, 0);
begin_tiles[3] = '2223444666888s1z';
begin_tiles[0] = '1112340678999m';
begin_tiles[1] = '1112340678999p';
begin_tiles[2] = '1112340678999s';
randomPaishan('111z');
qiepai(true);
moqieLiqi(3);
liuju();

// 第10小局 · 西四局 1 本场，四杠散了
begin_tiles[3] = '11112223334447z';
begin_tiles[0] = '1112340678999m';
begin_tiles[1] = '1113340678999p';
begin_tiles[2] = '1112340678999s';
randomPaishan('', '5z1p32z');
comboMopai(3);
qiepai();
mingpai();
normalMoqie();
liuju();

// 第11小局 · 西四局 2 本场，四家立直
begin_tiles[3] = '2223444666888s5z';
begin_tiles[0] = '1112340678999m';
begin_tiles[1] = '1112340678999p';
begin_tiles[2] = '1112340678999s';
randomPaishan('555z');
qiepai(true);
moqieLiqi(3);
liuju();

// 第12小局 · 西四局 3 本场，九种九牌
begin_tiles[3] = '19m19p19s12345677z';
begin_tiles[0] = '1112340678999m';
begin_tiles[1] = '1112340678999p';
begin_tiles[2] = '1112340678999s';
randomPaishan();
liuju();

// 第13小局 · 西四局 4 本场，荒牌流局
begin_tiles[3] = '22223444666888s';
begin_tiles[0] = '2228m333557777s';
begin_tiles[1] = '233344447777m0s';
begin_tiles[2] = '05556666888m08p';
randomPaishan('YYYD'.repeat(16) + 'Y', 'D864s');
comboMopai(4);
qiepai(true);
moqieLiuju();

// 第14小局 · 北四局 0 本场，抢加杠双响
setRound(3, 3, 0);
begin_tiles[3] = '11122233355567z';
begin_tiles[0] = '111666m22556p88s';
begin_tiles[1] = '340m34p13334405s';
begin_tiles[2] = '111167p4444777z';
randomPaishan('5p3s..0p', '4s6p2s9p2s2s2m2s.2m8m2m');
qiepai('7z');
mingpai();
mopai();
comboMopai('1p');
comboMopai('4z');
qiepai('8m');
normalMoqie();

mingQiepai('6p');
moqieLiqi('1s');
normalMoqie(2);
mopai();
zimingpai();
hupai();
