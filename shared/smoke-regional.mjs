// 地区按图鉴分组。名称为短称，档位、mg 和配色用于虚拟体验，不作为报价或商品规格。
// 同一天沿用原收藏键，原有解锁进度、历史作品和客户端保存的选择仍能解析。
const dayIds = new Map([
  [1, 'shuangxi-1'], [2, 'tideline-1'], [3, 'yuxi-1'], [4, 'liqun-1'],
  [5, 'zhonghua-1'], [6, 'huanghelou-1'], [7, 'shuangxi-2'], [8, 'hetianxia-1'],
  [9, 'nanjing-1'], [10, 'chongcao-1'], [11, 'tideline-2'], [12, 'yuxi-2'],
  [13, 'liqun-2'], [14, 'huanghelou-2'], [15, 'shuangxi-3'], [16, 'zhonghua-2'],
  [17, 'hetianxia-2'], [18, 'nanjing-2'], [19, 'chongcao-2'], [20, 'tideline-3'],
  [21, 'yuxi-3'], [22, 'liqun-3'], [23, 'zhonghua-3'], [24, 'huanghelou-3'],
  [25, 'hetianxia-3'], [27, 'nanjing-3'], [29, 'chongcao-3'],
]);
const families = new Map([
  ['七匹狼', 'tideline'], ['利群', 'liqun'], ['玉溪', 'yuxi'], ['黄鹤楼', 'huanghelou'],
  ['南京', 'nanjing'], ['冬虫夏草', 'chongcao'], ['红双喜', 'shuangxi'],
]);

// 盒面、烫印、滤嘴
const palettes = {
  scarlet: ['#c82121', '#ffe3a2', '#db9b55'],
  amber:   ['#d07828', '#ffe0a8', '#d59c60'],
  gold:    ['#edb842', '#802f19', '#f1b440'],
  wheat:   ['#f3dcac', '#993326', '#cc9249'],
  pearl:   ['#faf5e8', '#bb3128', '#e0a557'],
  rose:    ['#ecd0ca', '#813e4e', '#a96155'],
  crimson: ['#d82232', '#f6dcb3', '#f6f3eb'],
  silver:  ['#515b63', '#bc293b', '#f4f3ee'],
  glaze:   ['#006775', '#d9b652', '#008899'],
  wine:    ['#751528', '#edcf81', '#412021'],
  ivory:   ['#f5f0e3', '#c51c1d', '#c8896e'],
  crest:   ['#e5e8e8', '#c30c12', '#b87240'],
  peony:   ['#cc090d', '#8ed4ed', '#e7ad44'],
  crane:   ['#f6f3ea', '#008948', '#c48246'],
  sky:     ['#6ac3d3', '#f6ffff', '#b2d2d1'],
  dragon:  ['#b8dee2', '#843032', '#123f65'],
  amberCat: ['#ffca1d', '#7c2c16', '#efaa1c'],
  bridge:  ['#ae2342', '#c8aa75', '#d99156'],
  cherry:  ['#f5c9dc', '#b81456', '#eea9b6'],
  lagoon:  ['#07c8db', '#f6ce77', '#09b3c2'],
  satin:   ['#efd0aa', '#a72121', '#dfb98d'],
  onyx:    ['#212122', '#e2c078', '#25211f'],
  pavilion: ['#30192e', '#f1c688', '#39133b'],
  blue:    ['#2462ad', '#f6edbb', '#ce9446'],
  indigo:  ['#183569', '#ffe7a3', '#bc8e5d'],
  night:   ['#172535', '#f5ce78', '#634737'],
  violet:  ['#573582', '#ffe7a9', '#886176'],
  plum:    ['#582042', '#fbd99d', '#964453'],
  cedar:   ['#623728', '#fcd289', '#9f6738'],
  jade:    ['#176b5f', '#ffe7a0', '#739780'],
  leaf:    ['#8da653', '#fff9db', '#bba163'],
  mint:    ['#c9ead4', '#197060', '#b8bd90'],
};

// [永久键或活跃日序号，品牌，展示名，稀有度序号，虚拟 mg，配色]
function area(region, motif, rows) {
  return rows.map(([key, brand, name, tier, tarMg, palette], i) => {
    const [ink, accent, filter] = palettes[palette];
    const day = typeof key === 'number' ? key : 0;
    return {
      id: day ? dayIds.get(day) : key, day, region, brand, name, tier, tarMg,
      family: families.get(brand) ?? brand, ink, accent, filter, motif, variant: i + 1,
    };
  });
}

export const REGIONAL = [
  // 纯境恢复旧收藏键，蓝七沿用首版美术。
  ...area('福建', 'tideline', [
    ['fj-red', '七匹狼', '软红', 0, 10, 'crimson'],
    ['fj-grey', '七匹狼', '灰狼', 0, 11, 'silver'],
    ['fj-bridge', '金桥', '金桥', 0, 11, 'bridge'],
    ['fj-jing', '七匹狼', '纯境', 0, 8, 'lagoon'],
    ['fj-feng', '七匹狼', '锋芒', 0, 8, 'onyx'],
  ]),
  ...area('北京', 'zhonghua', [
    [1, '中南海', '典八', 1, 8, 'indigo'],
  ]),
  ...area('天津', 'liqun', [
    [3, '恒大', '烟魁1949', 1, 10, 'wheat'],
  ]),
  ...area('河北', 'yuxi', [
    [11, '钻石', '荷花', 2, 10, 'mint'],
    [18, '钻石', '细支荷花', 3, 6, 'leaf'],
  ]),
  ...area('山西', 'huanghelou', [
    ['sx-purple', '紫气东来', '紫气东来', 1, 10, 'violet'],
    [12, '紫气东来', '祥瑞', 2, 10, 'plum'],
    [19, '紫气东来', '汾清香', 3, 8, 'pearl'],
  ]),
  ...area('内蒙古', 'chongcao', [
    [20, '冬虫夏草', '和润', 3, 6, 'wheat'],
    [27, '冬虫夏草', '金虫草', 4, 10, 'gold'],
  ]),
  ...area('辽宁', 'zhonghua', [
    [4, '人民大会堂', '硬细支', 1, 8, 'pearl'],
  ]),
  ...area('吉林', 'chongcao', [
    [2, '长白山', '神韵', 1, 5, 'wheat'],
  ]),
  ...area('黑龙江', 'liqun', [
    [21, '龙烟', '金安', 3, 10, 'gold'],
  ]),
  ...area('上海', 'hetianxia', [
    ['sh-peony', '牡丹', '牡丹', 0, 11, 'peony'],
  ]),
  ...area('江苏', 'nanjing', [
    ['js-xuan', '南京', '煊赫门', 0, 8, 'dragon'],
    [22, '苏烟', '金砂', 3, 11, 'rose'],
  ]),
  ...area('浙江', 'liqun', [
    ['zj-white', '利群', '白利', 0, 11, 'ivory'],
    [5, '利群', '软红利群', 1, 11, 'scarlet'],
  ]),
  ...area('安徽', 'huanghelou', [
    [6, '黄山', '金皖', 1, 11, 'gold'],
    [13, '黄山', '红方印', 2, 10, 'wheat'],
  ]),
  ...area('江西', 'huanghelou', [
    [7, '金圣', '原生工坊', 1, 10, 'cedar'],
    ['jx-qingci', '金圣', '青瓷', 0, 8, 'glaze'],
    ['jx-teng', '金圣', '滕王阁', 0, 8, 'pavilion'],
  ]),
  ...area('山东', 'huanghelou', [
    ['sd-bai', '泰山', '白将', 0, 11, 'crest'],
  ]),
  ...area('河南', 'chongcao', [
    ['ha-lu', '黄金叶', '乐途', 0, 10, 'satin'],
    [29, '黄金叶', '天叶', 4, 10, 'pearl'],
  ]),
  ...area('湖北', 'huanghelou', [
    [9, '黄鹤楼', '雅香金', 1, 10, 'gold'],
    [14, '黄鹤楼', '硬红楼', 2, 11, 'scarlet'],
  ]),
  ...area('湖南', 'hetianxia', [
    [10, '芙蓉王', '黄芙', 1, 10, 'wheat'],
    [15, '芙蓉王', '蓝芙', 2, 10, 'indigo'],
    ['hn-baisha', '白沙', '白沙', 0, 11, 'crane'],
  ]),
  ...area('广东', 'shuangxi', [
    ['gd-century', '双喜', '世纪经典', 1, 10, 'wheat'],
    ['gd-1906', '双喜', '1906', 0, 10, 'wine'],
  ]),
  ...area('广西', 'nanjing', [
    ['gx-yuan', '真龙', '起源', 1, 10, 'amber'],
    [23, '真龙', '海韵', 3, 10, 'blue'],
  ]),
  ...area('海南', 'tideline', [
    ['hi-sea', '宝岛', '一品沉香', 1, 8, 'cedar'],
  ]),
  ...area('四川', 'yuxi', [
    [16, '娇子', '宽窄好运', 2, 10, 'gold'],
    [24, '娇子', '宽窄如意', 3, 10, 'jade'],
  ]),
  ...area('重庆', 'nanjing', [
    ['cq-river', '天子', '千里江山', 2, 10, 'sky'],
    [25, '天子', '软黄天子', 3, 11, 'wheat'],
  ]),
  ...area('云南', 'yuxi', [
    ['yn-yin', '玉溪', '印象', 4, 10, 'cedar'],
  ]),
  ...area('西藏', 'huanghelou', [
    ['xz-sun', '雪域', '细支雪域', 1, 7, 'blue'],
  ]),
  ...area('陕西', 'zhonghua', [
    ['sn-luck', '好猫', '好猫', 0, 11, 'amberCat'],
  ]),
  ...area('甘肃', 'huanghelou', [
    [17, '兰州', '飞天', 2, 8, 'indigo'],
    [8, '兰州', '兰州桥', 1, 8, 'sky'],
  ]),
  ...area('宁夏', 'huanghelou', [
    ['nx-moon', '乒坛', '乒坛听装', 1, 8, 'indigo'],
  ]),
  ...area('新疆', 'yuxi', [
    ['xj-time', '雪莲', '岁月', 4, 10, 'cedar'],
  ]),
  ...area('香港', 'shuangxi', [
    ['hk-tin', '南洋红双喜', '南洋罐装', 1, 10, 'gold'],
    ['hk-lotus', '金香港', '金香港', 2, 8, 'gold'],
  ]),
  ...area('台湾', 'chongcao', [
    ['tw-cherry', '阿里山', '阿里山', 0, 8, 'cherry'],
    ['tw-magic', '阿里山', '魔镜', 1, 6, 'night'],
    ['tw-view', '阿里山', '景泰蓝', 3, 8, 'indigo'],
  ]),
];
