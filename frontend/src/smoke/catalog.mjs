import { REGIONAL } from '../../../shared/smoke-regional.mjs';
import { RARITIES, STARTER_ID, rarityForStick, unlockRule } from '../../../shared/smoke-unlocks.mjs';

export { RARITIES, DAILY_STICKS, isUnlocked } from '../../../shared/smoke-unlocks.mjs';

// Every stick is drawn in the same 362 × 1086 frame, including transparent margins.
const stickBounds = Object.freeze({ x: 138.5, y: 50, width: 85.5, height: 989, filterY: 725 });

function artwork(folder) {
  return {
    thumb: new URL(`./art/${folder}/thumb.webp`, import.meta.url).href,
    closed: new URL(`./art/${folder}/closed.webp`, import.meta.url).href,
    stick: new URL(`./art/${folder}/stick.webp`, import.meta.url).href,
    stickBounds,
  };
}

export function rarityFor(price) {
  if (!Number.isFinite(price) || price < RARITIES[0].min) return undefined;
  return RARITIES.reduce((tier, band) => price >= band.min ? band : tier);
}

const originals = [
  {
    id: 'zhonghua', name: '中华', brand: '中华', region: '上海', tarMg: 11, art: artwork('zhonghua'),
    paper: '#f8f5eb', accent: '#edbd66', filter: '#c78a48', ink: '#831f20', pattern: 'stripes',
  },
  {
    // Keep the original ID for saved selections, works and collection records.
    id: 'tideline', name: '蓝七', brand: '七匹狼', region: '福建', tarMg: 8, art: artwork('lanqi'),
    paper: '#f8f7ef', accent: '#d6ab58', filter: '#dba64c', ink: '#10243b', pattern: 'tide',
  },
  {
    id: 'liqun', name: '黑利', brand: '利群', region: '浙江', tarMg: 11, art: artwork('liqun'),
    paper: '#f8f6ee', accent: '#ddb172', filter: '#743d2c', ink: '#50241a', pattern: 'stripes',
  },
  {
    id: 'shuangxi', name: '双喜', brand: '红双喜', region: '上海', tarMg: 10, art: artwork('shuangxi'),
    paper: '#fffbf0', accent: '#ffcd64', filter: '#d7a257', ink: '#b32e25', pattern: 'dots',
  },
  {
    id: 'yuxi', name: '软玉', brand: '玉溪', region: '云南', tarMg: 11, art: artwork('yuxi'),
    paper: '#f8f6ee', accent: '#dda653', filter: '#aa6841', ink: '#75251d', pattern: 'diamonds',
  },
  {
    id: 'huanghelou', name: '1916', brand: '黄鹤楼', region: '湖北', tarMg: 10, art: artwork('huanghelou'),
    paper: '#fcfaf5', accent: '#edc577', filter: '#efae40', ink: '#75532d', pattern: 'stripes',
  },
  {
    id: 'hetianxia', name: '天下', brand: '天下', region: '湖南', tarMg: 11, art: artwork('hetianxia'),
    paper: '#fafaf7', accent: '#ebb671', filter: '#551d1d', ink: '#531e34', pattern: 'vines',
  },
  {
    id: 'nanjing', name: '九五', brand: '南京', region: '江苏', tarMg: 11, art: artwork('nanjing'),
    paper: '#fffcf5', accent: '#275794', filter: '#ffcd29', ink: '#996017', pattern: 'vines',
  },
  {
    id: 'chongcao', name: '虫草', brand: '冬虫夏草', region: '内蒙古', tarMg: 10, art: artwork('chongcao'),
    paper: '#fefaf6', accent: '#dba04e', filter: '#edb276', ink: '#a85e21', pattern: 'stripes',
  },
];

const editions = REGIONAL.map(item => ({
  ...item, paper: '#faf8ef', pattern: 'stripes', art: artwork('cn-' + item.id),
}));

export const STICKS = [...originals, ...editions].map(stick => ({
  family: stick.id, ...stick, rarity: rarityForStick(stick.id), rule: unlockRule(stick.id),
}));

export function unlockLabel(stick) {
  if (stick.rule.count === 0) return '初始开放';
  return stick.rule.day ? `活跃 ${stick.rule.day} 天解锁` : `累计 ${stick.rule.count} 根解锁`;
}

export const SCENES = [
  { id: 'tide', name: '潮汐观测台', description: '静海边的一扇圆窗，潮汐反射着远处的光。', tone: '#69bcaa' },
  { id: 'rain', name: '雨幕温室', description: '夜雨击打玻璃，模糊的温室灯光在远处散开。', tone: '#8bb5bf' },
  { id: 'mesa', name: '砂岩夕线', description: '山脊层层叠进暮色，最后一点暖光留在天际。', tone: '#e4ad7b' },
  { id: 'aurora', name: '极光冰原', description: '低垂的极光顺着覆雪山谷缓慢流动。', tone: '#93d4b8' },
  { id: 'orbit', name: '回声轨道', description: '月弧、星屑与远处带着细环的行星。', tone: '#a4b7e5' },
  { id: 'garden', name: '苔痕庭院', description: '石阶以外，青苔和树冠浸在安静的夜雾里。', tone: '#a1b780' },
];

const options = (entries) => entries.map(([id, name, description]) => ({ id, name, description }));

export const SHAPES = options([
  ['circle', '圆环', '经典而缓慢散开的环。'],
  ['heart', '爱心', '向内弯曲的两瓣雾形。'],
  ['star', '星芒', '五端尖角扩散出细丝。'],
  ['diamond', '菱晶', '线条清晰的四角雾环。'],
  ['triangle', '三角', '三个方向的均匀轮廓。'],
  ['square', '方环', '圆角的四边雾线。'],
  ['moon', '弯月', '一个内凹的月牙轮廓。'],
  ['clover', '四叶草', '四瓣相连的雾形。'],
  ['cloud', '软云', '像浮云一样的圆弧边。'],
  ['wave', '波纹', '一条随风起伏的曲线。'],
  ['infinity', '无穷', '交错成双环的雾丝。'],
  ['swirl', '旋涡', '由内而外的螺旋。'],
  ['flower', '纸花', '五瓣轻柔的曲线。'],
]);

export const FORMATIONS = options([
  ['single', '单环', '释放一个烟圈。'],
  ['stack', '叠影', '三个环依次浮起。'],
  ['fan', '扇面', '三个烟圈向外散开。'],
  ['orbit', '环绕', '薄雾沿圆形轨道扩散。'],
]);

export const ASH_STYLES = options([
  ['cinder', '自然余烬', '灰白碎屑里点着微光。'],
  ['sparks', '金色火花', '暖金火花短暂迸溅。'],
  ['petal', '浅粉花屑', '柔粉花瓣旋下。'],
  ['snow', '冷白雪粒', '清冷的小颗粒飘落。'],
  ['pixels', '绿像素', '明亮的像素方块。'],
  ['leaves', '四季落叶', '深浅不一的小叶片。'],
  ['comet', '微型流星', '一簇带尾的亮点。'],
  ['stardust', '紫色星屑', '紫白小星在黑暗中短暂闪耀。'],
  ['rain', '蓝色雨珠', '冰蓝雨滴落向地面。'],
  ['confetti', '多彩纸片', '不同颜色的细长纸片。'],
  ['crystal', '透明晶屑', '带棱角的淡青碎晶。'],
  ['pollen', '金色花粉', '温暖的小点轻轻浮起。'],
]);

export const LIGHTERS = options([
  ['spark', '砂轮火星', '一闪而过的暖橙火星。'],
  ['match', '木梗火柴', '微弱金焰向上舒展。'],
  ['arc', '电弧', '冷青色的细弧。'],
  ['sun', '光热', '柔和的金色光晕。'],
]);

export const DEFAULT_CONFIG = Object.freeze({
  scene: 'tide', stick: STARTER_ID, color: '#b4decc', accent: '#edc58c', layer: false,
  amount: 1, dispersion: 1, direction: 0, wind: 0, shape: 'circle', formation: 'single',
  ash: 'cinder', lighter: 'spark', light: 'night', quality: 'auto', reducedMotion: false,
  ambient: .25, effects: .42, input: 'hold', micSensitivity: 1,
});

export const DEFAULT_STICK = STICKS.find(stick => stick.id === DEFAULT_CONFIG.stick);

function known(value, entries, fallback) {
  return entries.some(({ id }) => id === value) ? value : fallback;
}

function numeric(value, min, max, fallback) {
  if ((typeof value !== 'number' && typeof value !== 'string') || value === '') return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(min, Math.min(max, parsed)) : fallback;
}

function color(value, fallback) {
  return typeof value === 'string' && /^#[\da-f]{6}$/i.test(value) ? value.toLowerCase() : fallback;
}

export function sanitizeConfig(value = {}) {
  const config = value && typeof value === 'object' ? value : {};
  return {
    scene: known(config.scene, SCENES, DEFAULT_CONFIG.scene),
    stick: known(config.stick, STICKS, DEFAULT_CONFIG.stick),
    color: color(config.color, DEFAULT_CONFIG.color),
    accent: color(config.accent, DEFAULT_CONFIG.accent),
    layer: config.layer === true,
    amount: numeric(config.amount, .3, 2, 1),
    dispersion: numeric(config.dispersion, .45, 1.8, 1),
    direction: numeric(config.direction, -75, 75, 0),
    wind: numeric(config.wind, -1, 1, 0),
    shape: known(config.shape, SHAPES, DEFAULT_CONFIG.shape),
    formation: known(config.formation, FORMATIONS, DEFAULT_CONFIG.formation),
    ash: known(config.ash, ASH_STYLES, DEFAULT_CONFIG.ash),
    lighter: known(config.lighter, LIGHTERS, DEFAULT_CONFIG.lighter),
    light: config.light === 'day' ? 'day' : 'night',
    quality: ['auto', 'high', 'low'].includes(config.quality) ? config.quality : 'auto',
    reducedMotion: config.reducedMotion === true,
    ambient: numeric(config.ambient, 0, 1, DEFAULT_CONFIG.ambient),
    effects: numeric(config.effects, 0, 1, DEFAULT_CONFIG.effects),
    input: ['hold', 'tap', 'mic'].includes(config.input) ? config.input : 'hold',
    micSensitivity: numeric(config.micSensitivity, .6, 2, DEFAULT_CONFIG.micSensitivity),
  };
}
