// 四麻报菜名合集 · 同一副牌山，覆盖除四风连打外的 81 项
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
            init_point: 1000000,
        }
    }
});

// 绝对座位始终为东、南、西、北。每条路线从同一组配牌和相同的 69 张活牌开始。
const liveWall = [
    '2m7p2m1z8p4s1m2z7z7s',
    '9m3z7p8s4m4z3m5z5m1z',
    '4m3p6m2z4m4p7m3z0m6s',
    '5m4z6m0s2s1z6m7s3s2z',
    '7m7m2p3z8m8m3p4z8m2p',
    '5s1z2p3p5s2z3p4p5s3z',
    '4p5p5p4z6p6p5p6p0p'
].join('');
// 从右往左依次为四张岭上、五对表里指示牌。
const deadWall = '6p2p7s8p7s8p7p8s3m8p6z4p7p6z';

function start(title, wind) {
    setRound(wind, 0, 0);
    begin_tiles[0] = '22233344466688s';
    begin_tiles[1] = '2m111999p111999s';
    begin_tiles[2] = '19m19p19s5556677z';
    begin_tiles[3] = '112334567899m7z';
    randomPaishan(liveWall, deadWall);

    // roundBegin 会随机重排四家配牌内部的顺序。按三轮各四张、每家一张、庄家一张还原固定发牌顺序。
    const record = all_data.cur_actions[0].data;
    const hands = [record.tiles0, record.tiles1, record.tiles2, record.tiles3];
    const deal = [];
    for (let i = 0; i < 12; i += 4) {
        for (const hand of hands) deal.push(...hand.slice(i, i + 4));
    }
    for (const hand of hands) deal.push(hand[12]);
    deal.push(hands[0][13]);
    const wall = deal.join('') + liveWall + deadWall;
    if (wall.length !== 272 || record.paishan.slice(106) !== wall.slice(106)) {
        throw new Error(title + ' 的牌山不一致');
    }
    record.paishan = wall;
    // 固定 136 张牌的两位编码字符串的 SHA-256。
    record.sha256 = '46534255985ccd7cdcc5beb91ef643c0ec519cfe13082c1033e06f8c78830946';
}
// 第 1 至 12 局，自然役满及单倍至六倍。
// 庄家的固定十四张已经和牌。
start('天和、绿一色、四暗刻单骑（四倍役满）', 0);
hupai();

start('地和、四暗刻单骑（三倍役满）', 0);
qiepai('2s');
zimoHu();

start('清老头、四暗刻单骑（三倍役满）', 0);
qiepai('2s');
normalMoqie('2m'); // 1
normalMoqie(3);
normalMoqie('2m'); // 5
normalMoqie(); // 西家打活牌 6 的四索
mingpai(0, '44s');
qiepai('3s');
normalMoqie('8p'); // 南家保留活牌 7 的一万
normalMoqie();
normalMoqie('1m'); // 北家打一万
hupai();

start('四暗刻（役满）', 0);
{
    qiepai('2s');
    const discards = ['2s', '2s', '3s', '4z', '3s', '3s', '4s', '4z', '4s', '4s'];
    for (const tile of discards) {
        normalMoqie(3);
        normalMoqie(tile);
    }
    normalMoqie(3);
    zimoHu(); // 44 的西完成第四副暗刻
}

start('九莲宝灯（役满）', 0);
qiepai('2s');
normalMoqie(2);
normalMoqie('7z'); // 3
normalMoqie(3);
normalMoqie('2m'); // 7
normalMoqie(3);
zimoHu(); // 11

start('纯正九莲宝灯（两倍役满）', 0);
qiepai('2s');
normalMoqie(2);
normalMoqie('7z'); // 3
normalMoqie(3);
normalMoqie('3m'); // 7
normalMoqie(3);
normalMoqie('2m'); // 11
normalMoqie(3);
zimoHu(); // 15

function yakumanWestWindRoute(westFirstDiscard) {
    qiepai('2s');
    normalMoqie('1s'); // 南家保留 1 的二万
    normalMoqie(westFirstDiscard); // 2
    normalMoqie(); // 北家打 3 的二万
    mingpai(1, '22m');
    qiepai('9s');
}

for (const thirteenWait of [false, true]) {
    start(thirteenWait ? '国士无双十三面（两倍役满）' : '国士无双（役满）', 0);
    yakumanWestWindRoute('6z');
    normalMoqie('7z'); // 4
    normalMoqie(3);
    normalMoqie(thirteenWait ? '5z' : '7p'); // 8
    normalMoqie(3);
    normalMoqie('5z'); // 12
    normalMoqie(3);
    normalMoqie(thirteenWait ? '7p' : '1z'); // 16
    normalMoqie(3);
    zimoHu(); // 20
}

start('大三元（役满）', 0);
yakumanWestWindRoute('1p');
{
    const discards = ['1s', '9s', '9p', '4z', '2z', '2z', '3z', '4z', '3z', '2z', '3z', '4z'];
    for (const tile of discards) {
        normalMoqie(tile);
        normalMoqie(3);
    }
    mopai(); // 52，第四张东，手里原有 4、20、36 的东
    comboMopai('1z');
    qiepai('7p');
    normalMoqie('7z');
    mingpai(2, '77z');
    qiepai('9m');
    normalMoqie('1m');
    hupai();
}

start('小四喜（役满）', 0);
{
    qiepai('2s');
    const discards = ['2s', '3s', '3s', '4s', '4s', '6s', '6s', '6s', '8s', '8s'];
    for (const tile of discards) {
        normalMoqie(3);
        normalMoqie(tile);
    }
    normalMoqie(3);
    zimoHu(); // 44
}

for (const fourKans of [false, true]) {
    start(fourKans ? '四杠子、大四喜、字一色、四暗刻单骑（六倍役满）' :
        '大四喜、字一色、四暗刻单骑（五倍役满）', 0);
    qiepai('2s');
    const discards = ['2s', '2s', '3s', '3s', '3s', '4s', '4s', '4s', '6s', '6s', '6s', '8s'];
    for (const tile of discards) {
        normalMoqie(3);
        normalMoqie(tile);
    }
    normalMoqie(3);
    mopai(); // 52
    comboMopai('1z');
    qiepai('8s');
    if (!fourKans) {
        normalMoqie(); // 53
        normalMoqie('6z'); // 西家打起手中的发
        hupai();
    } else {
        normalMoqie(3);
        mopai(); // 56
        comboMopai('2z');
        qiepai();
        normalMoqie(3);
        mopai(); // 60
        comboMopai('3z');
        qiepai();
        normalMoqie(3);
        mopai(); // 64
        comboMopai('4z');
        hupai();
    }
}
// 第 13 至 21 局，四组门风和连风、三元牌。
function eastFlush() {
    qiepai('2s');
    normalMoqie(3);
    normalMoqie('2s'); // 活牌 4
    normalMoqie(3);
    normalMoqie('3s'); // 活牌 8
    normalMoqie(3);
    normalMoqie('3s'); // 活牌 12
    normalMoqie(7);
    normalMoqie('4s'); // 活牌 20
    normalMoqie(3);
    normalMoqie('4s'); // 活牌 24
    normalMoqie(3);
    normalMoqie('6s'); // 活牌 28
    normalMoqie(7);
    normalMoqie('6s'); // 活牌 36
    normalMoqie(3);
    normalMoqie('6s'); // 活牌 40
    normalMoqie(3);
    zimoHu(); // 活牌 44
}

start('连东、混一色', 0);
eastFlush();

start('东、混一色', 3);
eastFlush();

function northOutside() {
    qiepai('2s');
    normalMoqie(2);
    normalMoqie('7z'); // 活牌 3
    mingpai('77z');
    qiepai('9s');
    normalMoqie('2m'); // 活牌 4
    normalMoqie(7);
    normalMoqie('3m'); // 活牌 12
    normalMoqie(3);
    normalMoqie('3m'); // 活牌 16
    normalMoqie(3);
    normalMoqie('4m'); // 活牌 20
    normalMoqie(7);
    normalMoqie('5m'); // 活牌 28
    normalMoqie(3);
    normalMoqie('6m'); // 活牌 32
    normalMoqie(3);
    normalMoqie('9m'); // 活牌 36
    normalMoqie(7);
    normalMoqie('2m'); // 活牌 44
    normalMoqie(3);
    zimoHu(); // 活牌 48
}

start('连北、混全带幺九', 3);
northOutside();

start('北、混全带幺九', 1);
northOutside();

function westTerminals() {
    qiepai('2s');
    normalMoqie('9s'); // 活牌 1
    normalMoqie(1);
    normalMoqie('2m'); // 活牌 3
    mingpai('22m');
    qiepai('9s');
    normalMoqie('1p'); // 活牌 4
    normalMoqie(7);
    normalMoqie('9p'); // 活牌 12
    normalMoqie(7);
    normalMoqie('1s'); // 活牌 20
    normalMoqie(7);
    normalMoqie('9s'); // 活牌 28
    normalMoqie(7);
    normalMoqie('6z'); // 活牌 36
    normalMoqie(7);
    normalMoqie('6z'); // 活牌 44
    normalMoqie('7z'); // 活牌 45
    mingpai('77z');
    qiepai('9m');
    normalMoqie('1m'); // 活牌 46
    hupai();
}

start('连西、中、混老头、对对和', 2);
westTerminals();

start('西、中、混老头、对对和', 1);
westTerminals();

function southTerminals() {
    qiepai('2s');
    normalMoqie('9s'); // 活牌 1
    normalMoqie(3);
    normalMoqie('9s'); // 活牌 5
    normalMoqie('4s'); // 活牌 6
    mingpai('44s');
    qiepai('2s');
    normalMoqie('9s'); // 活牌 7
    normalMoqie(1);
    normalMoqie('7z'); // 活牌 9
    mingpai('77z');
    qiepai('9s');
    normalMoqie(14);
    normalMoqie('2m'); // 活牌 24
    normalMoqie(15);
    normalMoqie('1m'); // 活牌 40
    normalMoqie(15);
    normalMoqie('8p'); // 活牌 56
    normalMoqie('1p'); // 活牌 57
    mingpai('111p');
    mopai();
    qiepai('2m');
    normalMoqie('6z'); // 活牌 58
    hupai();
}

start('连南、混老头、对对和', 1);
southTerminals();

start('南、混老头、对对和', 0);
southTerminals();

// 白、发、小三元
start('白、发、小三元', 0);
qiepai('2s');
normalMoqie(1);
normalMoqie('1p'); // 活牌 2
mingpai('111p');
mopai();
qiepai('6z');
mingpai('66z');
qiepai('7p');
normalMoqie(3);
normalMoqie('1m'); // 活牌 6
normalMoqie(3);
normalMoqie('9m'); // 活牌 10
normalMoqie(3);
normalMoqie('9p'); // 活牌 14
normalMoqie(15);
normalMoqie('1s'); // 活牌 30
normalMoqie(3);
zimoHu(); // 活牌 34

// 第 22 至 37 局，表宝牌 1 至 12 张及 15 张、岭上与海底。
start('表宝牌1', 0);
qiepai('2s');
normalMoqie('9p'); // 1
normalMoqie(3);
normalMoqie('9p'); // 5
normalMoqie(7);
zimoHu(); // 13

start('表宝牌2', 0);
qiepai('2s');
normalMoqie('9p'); // 1，留下 2m
normalMoqie(15);
normalMoqie('2m'); // 17，留下 3m
normalMoqie(3);
zimoHu(); // 21，4m

start('表宝牌3、赤宝牌、海底摸月、倍满', 0);
qiepai('2s');
normalMoqie('1p'); // 1
normalMoqie(3);
normalMoqie('1p'); // 5，留下 8p
normalMoqie(51);
normalMoqie('1p'); // 57
normalMoqie(3);
normalMoqie('8p'); // 61
normalMoqie(7);
zimoHu(); // 69

start('表宝牌4', 0);
qiepai('2s');
normalMoqie('9s');
normalMoqie('9p'); // 2
mingpai(1, '999p');
normalMoqie('6z'); // 岭上
normalMoqie(3);
normalMoqie('9s'); // 6
normalMoqie(3);
normalMoqie('9s'); // 10，留下 7s
normalMoqie(19);
normalMoqie('7s'); // 30
normalMoqie(3);
normalMoqie('2m'); // 34，留下赤五索
normalMoqie(7);
normalMoqie('2m'); // 42，留下 7m 单骑
normalMoqie(25);
normalMoqie('7m'); // 68，N 河底点和
hupai();

start('表宝牌5', 0);
qiepai('2s');
normalMoqie('9s');
normalMoqie('9p'); // 2
mingpai(1, '999p');
normalMoqie('6z'); // 岭上
normalMoqie(7);
normalMoqie('9s'); // 10
normalMoqie(3);
normalMoqie('2m'); // 14，留下 8s
normalMoqie(27);
normalMoqie('2m'); // 42，留下 7m 单骑
normalMoqie(25);
normalMoqie('7m'); // 68，N 河底点和
hupai();

function fixedDoraKan(tile, discard) {
    normalMoqie(tile);
    mingpai(1, tile.repeat(3));
    normalMoqie(discard);
}

start('表宝牌6', 0);
qiepai('2s');
normalMoqie('2m');
fixedDoraKan('1p', '2m'); // 2
normalMoqie('6z'); // 3
hupai();

start('表宝牌7', 0);
qiepai('2s');
normalMoqie('2m');
fixedDoraKan('9p', '2m'); // 2
normalMoqie('6z'); // 3
hupai();

start('表宝牌8', 0);
qiepai('2s');
normalMoqie('9s');
fixedDoraKan('9p', '6z'); // 2
fixedDoraKan('1p', '7p'); // 3
normalMoqie(3);
normalMoqie('9s'); // 7，留下 1m
normalMoqie(3);
normalMoqie('9s'); // 11，留下 9m
normalMoqie(3);
normalMoqie('1m'); // 15
normalMoqie(3);
normalMoqie('9m'); // 19
normalMoqie(3);
normalMoqie('2m'); // 23，留下 6m
normalMoqie(39);
normalMoqie('2m'); // 63，留下 5p 单骑
normalMoqie(3);
zimoHu(); // 67，海底

start('表宝牌9', 0);
qiepai('2s');
normalMoqie('2m');
fixedDoraKan('1p', '2m'); // 2
fixedDoraKan('1s', '7p'); // 3
normalMoqie('6z'); // 4
hupai();

start('表宝牌10', 0);
qiepai('2s');
normalMoqie('2m');
fixedDoraKan('1p', '2m'); // 2
fixedDoraKan('9s', '7p'); // 3
normalMoqie('6z'); // 4
hupai();

start('表宝牌11', 0);
qiepai('2s');
normalMoqie('2m');
fixedDoraKan('1p', '2m'); // 2
fixedDoraKan('9p', '7p'); // 3
normalMoqie('6z'); // 4
hupai();

start('表宝牌12', 0);
qiepai('2s');
normalMoqie('2m');
fixedDoraKan('9p', '2m'); // 2
fixedDoraKan('9s', '7p'); // 3
normalMoqie('6z'); // 4
hupai();

start('一大堆宝牌、三杠子、累计役满', 0);
qiepai('2s');
normalMoqie('2m');
fixedDoraKan('1p', '2m'); // 2
fixedDoraKan('1s', '7p'); // 3
fixedDoraKan('9p', '4p'); // 4
normalMoqie('6z'); // 5
hupai();

start('岭上开花', 0);
qiepai('2s');
normalMoqie('9p'); // 1
normalMoqie(3);
normalMoqie('9p'); // 5
fixedDoraKan('1p', '6z'); // 6
normalMoqie('1s'); // 7
mingpai(1, '111s');
zimoHu(); // 第二张岭上 7p

function fixedDoraLastDraw(riichi) {
    qiepai('2s');
    normalMoqie('9p'); // 1
    normalMoqie(3);
    normalMoqie('9p'); // 5，留下 8p
    normalMoqie(51);
    normalMoqie('9p'); // 57
    normalMoqie(3);
    mopai(); // 61
    qiepai('8p', riichi);
    normalMoqie(7);
    zimoHu(); // 69
}

start('满贯', 0);
fixedDoraLastDraw(false);

start('跳满', 0);
fixedDoraLastDraw(true);
// 无人鸣牌的一段摸打。键为活牌编号，未列出的牌一律摸切。
function playWall(first, last, cuts = {}) {
    for (let i = first; i <= last; i++) {
        mopai();
        if (cuts[i]) qiepai(cuts[i]);
        else qiepai();
    }
}

// 第 38 至 43 局，门清役、三色及河底。
start('两立直、一发、平和、一杯口、一气通贯、清一色', 0);
qiepai('8s');
normalMoqie(2);
moqieLiqi('7z');
normalMoqie(2);
normalMoqie('9m');
hupai();

start('门前清自摸和、三倍满', 0);
qiepai('8s');
playWall(1, 10, {3: '7z'});
zimoHu();

start('二杯口', 0);
qiepai('8s');
playWall(1, 26, {3: '7z', 15: '8m', 19: '9m', 23: '9m'});
zimoHu();

start('七对子', 0);
qiepai('8s');
playWall(1, 26, {3: '7z', 15: '8m', 23: '5m'});
zimoHu();

start('纯全带幺九、三色同顺', 0);
qiepai('8s');
playWall(1, 50, {
    11: '7z', 35: '1m', 39: '3m', 43: '4m', 47: '5m', 50: '1s'
});
mingpai(3, '23s');
qiepai('6m');
normalMoqie(2);
normalMoqie('1p');
hupai();

start('断幺九、三色同刻、河底捞鱼', 0);
qiepai('8s');
playWall(1, 69, {
    3: '7z', 19: '1m', 31: '1m', 51: '3m', 55: '3m',
    59: '4m', 63: '9m', 67: '9m'
});
hupai();

// 第 44 至 48 局，六项流局语音。
start('九种九牌', 2);
qiepai('8s');
normalMoqie();
mopai();
liuju();

start('四家立直', 2);
qiepai('8s', true);
moqieLiqi('2m');
normalMoqie();
moqieLiqi('7z');
playWall(4, 33, {
    6: '1m', 10: '9m', 14: '1p', 22: '9p', 26: '1s', 30: '7z'
});
moqieLiqi('7z');
liuju();

start('四杠散了', 2);
qiepai('8s');
normalMoqie();
for (const tile of ['1p', '1s', '9p']) {
    normalMoqie(tile);
    mingpai(1, tile.repeat(3));
    mopai();
    qiepai();
}
normalMoqie(2);
mingpai(0, '444s');
mopai();
qiepai();
liuju();

start('荒牌流局，听牌与未听牌', 2);
qiepai('8s');
normalMoqie('1p');
moqieLiuju();

start('流局满贯', 2);
qiepai('8s');
playWall(1, 6, {1: '1s', 5: '1s'});
mingpai(0, '44s');
qiepai('2s');
playWall(7, 9, {9: '7z'});
mingpai(2, '77z');
qiepai('1p');
playWall(10, 69, {68: '1s'});
huangpai();

// 最后一局由北家收取四家立直留下的供托。
start('枪杠', 0);
qiepai('8s');
playWall(1, 42, {6: '1m', 7: '7z', 35: '3m', 39: '9m', 42: '4s'});
mingpai(0, '44s');
qiepai('2s');
normalMoqie(3);
mopai();
zimingpai('4s');
hupai();
