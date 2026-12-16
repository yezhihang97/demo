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
  ruby:    ['#8d1737', '#ffce84', '#ae693d'],
  red:     ['#b11625', '#fff3ce', '#cf8445'],
  amber:   ['#d07828', '#ffe0a8', '#d59c60'],
  gold:    ['#edb842', '#802f19', '#f1b440'],
  wheat:   ['#f3dcac', '#993326', '#cc9249'],
  pearl:   ['#faf5e8', '#bb3128', '#e0a557'],
  rose:    ['#ecd0ca', '#813e4e', '#a96155'],
  silver:  ['#bdc2c6', '#a41642', '#be8756'],
  ice:     ['#e2f1ff', '#2763a4', '#d9d9cc'],
  sky:     ['#6ac3d3', '#f6ffff', '#b2d2d1'],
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

// [永久键或活跃日序号，品牌，展示名，稀有度序号，虚拟 mg，配色，地区主题创作（可选）]
function area(region, motif, rows) {
  return rows.map(([key, brand, name, tier, tarMg, palette, original = false], i) => {
    const [ink, accent, filter] = palettes[palette];
    const day = typeof key === 'number' ? key : 0;
    return {
      id: day ? dayIds.get(day) : key, day, region, brand, name, tier, tarMg,
      family: families.get(brand) ?? brand, ink, accent, filter, motif, variant: i + 1, original,
    };
  });
}

export const REGIONAL = [
  // 蓝七沿用首版美术，另四款与它一起开放。
  ...area('福建', 'tideline', [
    ['fj-red', '七匹狼', '软红', 0, 10, 'red'],
    ['fj-grey', '七匹狼', '灰狼', 0, 11, 'silver'],
    ['fj-ya', '七匹狼', '纯雅', 0, 6, 'indigo'],
    ['fj-jing', '七匹狼', '纯境', 0, 8, 'sky'],
  ]),
  ...area('北京', 'zhonghua', [
    ['bj-eight', '中南海', '中南海八', 0, 8, 'ice'],
    ['bj-five', '中南海', '中南海五', 0, 5, 'pearl'],
    ['bj-blue', '中南海', '蓝色时光', 0, 8, 'blue'],
    [1, '中南海', '典八', 1, 8, 'indigo'],
  ]),
  ...area('天津', 'liqun', [
    ['tj-red', '恒大', '硬红恒大', 0, 11, 'red'],
    ['tj-open', '恒大', '全开式', 0, 11, 'gold'],
    [3, '恒大', '烟魁1949', 1, 10, 'wheat'],
  ]),
  ...area('河北', 'yuxi', [
    ['he-green', '钻石', '绿石', 0, 11, 'jade'],
    ['he-soft', '钻石', '软红石', 0, 11, 'scarlet'],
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
    ['ln-red', '人民大会堂', '红堂', 0, 11, 'scarlet'],
    ['ln-blue', '人民大会堂', '蓝堂', 0, 10, 'blue'],
    [4, '人民大会堂', '硬细支', 1, 8, 'pearl'],
  ]),
  ...area('吉林', 'chongcao', [
    ['jl-red', '长白山', '硬红山', 0, 10, 'ruby'],
    ['jl-soft', '长白山', '软红山', 0, 10, 'red'],
    ['jl-seven', '长白山', '777', 0, 7, 'indigo'],
    [2, '长白山', '神韵', 1, 5, 'wheat'],
  ]),
  ...area('黑龙江', 'liqun', [
    ['hl-style', '哈尔滨', '风尚', 0, 8, 'sky'],
    ['hl-lao', '哈尔滨', '老巴夺', 0, 10, 'cedar'],
    [21, '龙烟', '金安', 3, 10, 'gold'],
  ]),
  ...area('上海', 'hetianxia', [
    ['sh-peony', '牡丹', '红牡丹', 0, 11, 'scarlet'],
  ]),
  ...area('江苏', 'nanjing', [
    ['js-star', '苏烟', '五星红杉树', 0, 11, 'ruby'],
    ['js-xuan', '南京', '煊赫门', 0, 8, 'sky'],
    [22, '苏烟', '金砂', 3, 11, 'rose'],
  ]),
  ...area('浙江', 'liqun', [
    ['zj-white', '利群', '白利', 0, 11, 'pearl'],
    ['zj-long', '利群', '长嘴利群', 0, 11, 'wheat'],
    [5, '利群', '软红利群', 1, 11, 'scarlet'],
  ]),
  ...area('安徽', 'huanghelou', [
    ['ah-wan', '黄山', '普皖', 0, 11, 'red'],
    ['ah-one', '黄山', '一品黄山', 0, 11, 'pearl'],
    [6, '黄山', '金皖', 1, 11, 'gold'],
    [13, '黄山', '红方印', 2, 10, 'wheat'],
  ]),
  ...area('江西', 'huanghelou', [
    ['jx-gold', '金圣', '硬金圣', 0, 11, 'gold'],
    ['jx-dian', '金圣', '典藏', 0, 11, 'red'],
    [7, '金圣', '原生工坊', 1, 10, 'cedar'],
  ]),
  ...area('山东', 'huanghelou', [
    ['sd-bai', '泰山', '白将', 0, 11, 'pearl'],
    ['sd-hong', '泰山', '宏图', 0, 11, 'ruby'],
    ['sd-yue', '泰山', '望岳', 0, 8, 'wheat'],
    ['sd-xin', '泰山', '心悦', 0, 6, 'rose'],
  ]),
  ...area('河南', 'chongcao', [
    ['ha-di', '黄金叶', '帝豪', 0, 10, 'red'],
    ['ha-man', '黄金叶', '金满堂', 0, 10, 'amber'],
    ['ha-lu', '黄金叶', '乐途', 0, 10, 'wheat'],
    [29, '黄金叶', '天叶', 4, 10, 'pearl'],
  ]),
  ...area('湖北', 'huanghelou', [
    ['hb-blue', '黄鹤楼', '软蓝楼', 0, 11, 'blue'],
    [9, '黄鹤楼', '雅香金', 1, 10, 'gold'],
    [14, '黄鹤楼', '硬红楼', 2, 11, 'scarlet'],
  ]),
  ...area('湖南', 'hetianxia', [
    ['hn-fu', '芙蓉', '芙蓉后', 0, 11, 'red'],
    [10, '芙蓉王', '黄芙', 1, 10, 'wheat'],
    [15, '芙蓉王', '蓝芙', 2, 10, 'indigo'],
  ]),
  ...area('广东', 'shuangxi', [
    ['gd-hard', '双喜', '硬经典', 0, 11, 'scarlet'],
    ['gd-soft', '双喜', '软经典', 0, 11, 'ruby'],
    ['gd-century', '双喜', '世纪经典', 1, 10, 'wheat'],
  ]),
  ...area('广西', 'nanjing', [
    ['gx-cloud', '真龙', '祥云', 0, 10, 'pearl'],
    ['gx-yuan', '真龙', '起源', 1, 10, 'amber'],
    [23, '真龙', '海韵', 3, 10, 'blue'],
  ]),
  ...area('海南', 'tideline', [
    ['hi-red', '椰树', '红椰树', 0, 11, 'scarlet'],
    ['hi-king', '椰王', '椰王', 0, 10, 'gold'],
    ['hi-sea', '宝岛', '一品沉香', 1, 8, 'cedar'],
  ]),
  ...area('四川', 'yuxi', [
    ['sc-blue', '娇子', '蓝娇', 0, 10, 'blue'],
    ['sc-era', '娇子', '时代', 0, 10, 'pearl'],
    [16, '娇子', '宽窄好运', 2, 10, 'gold'],
    [24, '娇子', '宽窄如意', 3, 10, 'jade'],
  ]),
  ...area('重庆', 'nanjing', [
    ['cq-gold', '天子', '金天子', 0, 10, 'gold'],
    ['cq-river', '天子', '千里江山', 2, 10, 'sky'],
    [25, '天子', '软黄天子', 3, 11, 'wheat'],
  ]),
  ...area('贵州', 'chongcao', [
    ['gz-long', '黄果树', '长征', 0, 11, 'red'],
    ['gz-best', '黄果树', '佳品', 0, 11, 'jade'],
    ['gz-classic', '黄果树', '经典黄果树', 0, 11, 'wheat'],
  ]),
  ...area('云南', 'yuxi', [
    ['yn-purple', '云烟', '紫云', 0, 11, 'plum'],
    ['yn-tower', '红塔山', '经典1956', 0, 11, 'pearl'],
    ['yn-river', '红河', '红河甲', 0, 11, 'red'],
    ['yn-yin', '玉溪', '印象', 4, 10, 'cedar'],
  ]),
  ...area('西藏', 'huanghelou', [
    ['xz-snow', '雪域', '雪域', 0, 10, 'ice'],
    ['xz-sun', '雪域', '细支雪域', 1, 7, 'blue'],
    ['xz-blue', '雪域', '纳木蓝', 2, 8, 'indigo', true],
  ]),
  ...area('陕西', 'zhonghua', [
    ['sn-monkey', '金丝猴', '金丝猴', 0, 11, 'gold'],
    ['sn-good', '猴王', '猴王磨砂', 0, 11, 'amber'],
    ['sn-luck', '好猫', '招财猫', 0, 8, 'scarlet'],
  ]),
  ...area('甘肃', 'huanghelou', [
    ['gs-best', '兰州', '兰州精品', 0, 10, 'red'],
    ['gs-ji', '兰州', '吉祥兰州', 0, 8, 'blue'],
    [17, '兰州', '飞天', 2, 8, 'indigo'],
    [8, '兰州', '兰州桥', 1, 8, 'sky'],
  ]),
  ...area('青海', 'tideline', [
    ['qh-lake', '青海湖', '青海湖', 0, 10, 'sky'],
    ['qh-salt', '日月山', '日月山', 0, 8, 'ice'],
    ['qh-shore', '江河源', '江河源', 0, 9, 'wheat'],
  ]),
  ...area('宁夏', 'huanghelou', [
    ['nx-hill', '贺兰山', '贺兰山', 0, 10, 'jade'],
    ['nx-sand', '乒坛', '乒坛', 0, 9, 'scarlet'],
    ['nx-moon', '乒坛', '乒坛听装', 1, 8, 'indigo'],
  ]),
  ...area('新疆', 'yuxi', [
    ['xj-blue', '雪莲', '蓝雪莲', 0, 10, 'blue'],
    ['xj-red', '雪莲', '红精品', 0, 11, 'scarlet'],
    ['xj-time', '雪莲', '岁月', 4, 10, 'cedar'],
  ]),
  ...area('香港', 'shuangxi', [
    ['hk-classic', '南洋红双喜', '南洋经典', 0, 11, 'red'],
    ['hk-tin', '南洋红双喜', '南洋罐装', 1, 10, 'gold'],
    ['hk-lotus', '金香港', '金香港', 2, 8, 'gold'],
  ]),
  ...area('澳门', 'liqun', [
    ['mo-gold', '金澳门', '金澳门', 0, 10, 'gold'],
    ['mo-lotus', '金澳门', '白莲', 1, 8, 'pearl', true],
    ['mo-port', '金澳门', '濠江夜', 2, 9, 'night', true],
  ]),
  ...area('台湾', 'chongcao', [
    ['tw-blue', '阿里山', '蓝阿里山', 0, 8, 'blue'],
    ['tw-magic', '阿里山', '魔镜', 1, 6, 'night'],
    ['tw-view', '阿里山', '景泰蓝', 3, 8, 'indigo'],
  ]),
];
