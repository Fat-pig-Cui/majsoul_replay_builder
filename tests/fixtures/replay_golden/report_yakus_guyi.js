// 合成黄金输出场景：只用离线构造 API，不含真实玩家资料。
// 报菜名牌局，开启古役。
clearProject();
setConfig({category: 1, meta: {mode_id: 0}, mode: {mode: 1, detail_rule: {_report_yakus: true, guyi_mode: true}}});
reportYaku();
