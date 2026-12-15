const lanqiArt = {
  closed: new URL('./art/lanqi/closed.png', import.meta.url).href,
  open: new URL('./art/lanqi/open.png', import.meta.url).href,
  stick: new URL('./art/lanqi/stick.png', import.meta.url).href,
  stickBounds: { x: 277, y: 100, width: 171, height: 1978, filterY: 1450 },
};

const stickDesigns = [
  // Keep the original ID for saved selections and collection records.
  ['tideline', '蓝七', '海岸', '云蓝硬盒，白色烟纸，素黄滤嘴配细金环。', '#f8f7ef', '#d6ab58', '#dba64c', '#10243b', 'tide', '01', lanqiArt],
  ['kelp', '眠藻', '海岸', '微绿纸面配几何藻叶，沉静而柔软。', '#cfe4d2', '#85b16b', '#467447', '#224532', 'vines', '02'],
  ['salt', '盐花', '海岸', '盐晶纹压在清冷的浅蓝纸面，尾帽带一点银色。', '#e2edf0', '#b1c4da', '#648ea6', '#2b4960', 'grid', '03'],
  ['lighthouse', '灯塔', '海岸', '在薄雾与暖白之间，留下两圈橘红。', '#f1e3d3', '#db7a55', '#ad543f', '#66382d', 'stripes', '04'],
  ['ocean-ink', '墨海', '海岸', '深蓝的几何水纹环绕浅墨纸面。', '#b7cbd9', '#6b91c1', '#294e6e', '#132c48', 'tide', '05'],
  ['pearl', '珠光', '海岸', '略带暖粉的珠灰纸面和交错的细小钻石。', '#e5e1e3', '#bd9cac', '#88697d', '#624e68', 'diamonds', '06'],
  ['cinder', '昨夜余烬', '暖光', '焦糖、炭红与散落的火星纹。', '#ead8be', '#da915f', '#a54f40', '#532f28', 'sparks', '07'],
  ['maple', '晚枫', '暖光', '铜黄色叶脉在暖木色尾帽上延伸。', '#f3dfbf', '#db9c52', '#935d3a', '#5b3d29', 'vines', '08'],
  ['mesa', '赤丘', '暖光', '沙褐纸面，像黄昏里逐层褪色的岩壁。', '#e3c2a4', '#cb7e62', '#914842', '#563c40', 'strata', '09'],
  ['copper', '铜线圈', '暖光', '一段铜丝被细细绕成环，映着同色的刻线。', '#dfd2bd', '#be8d64', '#885931', '#53372e', 'circuits', '10'],
  ['tea', '晚茶', '暖光', '磨砂纸的茶褐色，与金色的小叶图案。', '#e6d7bb', '#b7a169', '#707049', '#3a442c', 'vines', '11'],
  ['marigold', '万寿菊', '暖光', '以金黄点纹标出缕缕落日。', '#f3e4ba', '#e5b841', '#ac762e', '#654624', 'dots', '12'],
  ['aurora', '极光折带', '夜空', '紫青两色印在低饱和的纸面。', '#dedcf0', '#ae9bdf', '#5965a3', '#363957', 'stripes', '13'],
  ['orbital', '回声轨道', '夜空', '细白星图环着深靛纸面。', '#c5c8e0', '#9b99e5', '#3c4376', '#2a295a', 'stars', '14'],
  ['comet', '流星钴', '夜空', '钴蓝的斜纹和银色星点，像一粒流星。', '#d4e0f1', '#769cde', '#415d97', '#2a3f68', 'sparks', '15'],
  ['retrograde', '逆行', '夜空', '冷玫瑰色纸面与错位的电路图案。', '#dacee1', '#bc84be', '#6b426e', '#44294b', 'circuits', '16'],
  ['luna', '静月', '夜空', '温润灰白纸面上浮着浅金色月相。', '#e7e7e3', '#c0b487', '#717786', '#414c56', 'phases', '17'],
  ['midnight', '夜航', '夜空', '稀疏的青色星点勾勒墨黑海图。', '#aabfc4', '#73b3b9', '#304954', '#142e39', 'stars', '18'],
  ['glass', '玻璃芽', '手作', '清透绿的玻璃点嵌在浅草色纸面。', '#d9ebc8', '#9cc875', '#588043', '#364d33', 'dots', '19'],
  ['lichen', '苔衣', '手作', '苔绿与旧档案纸的暖灰印纹。', '#dce0c6', '#a6aa66', '#687b45', '#3e492c', 'grid', '20'],
  ['iris', '雨鸢尾', '手作', '薄紫叶脉环过带有雨色的冷灰纸面。', '#ded7e8', '#957cbc', '#5f5390', '#3c315a', 'vines', '21'],
  ['porcelain', '白瓷', '手作', '近白的纸面映出一抹青瓷和细格。', '#e9eee3', '#9db8a3', '#597e6d', '#435b53', 'grid', '22'],
  ['paper-fold', '千叠纸', '手作', '淡茶色纸面沿几何折痕分出明暗。', '#eee0c2', '#c8b188', '#98634c', '#60483c', 'diamonds', '23'],
  ['red-thread', '绯线', '手作', '莓红和墨紫交织的一段手染条纹。', '#eddbd9', '#c67785', '#934c64', '#5c364d', 'stripes', '24'],
  ['foam-drift', '浮沫', '海岸', '雾蓝纸面接着浅湖蓝尾帽，白色圆点像潮水退去后的泡沫。', '#e4f3f5', '#c3edf0', '#498da3', '#284e68', 'dots', '25'],
  ['reef-bloom', '珊瑚影', '海岸', '浅杏色纸面配粉橘尾帽，细细的枝叶纹围着一圈暗红。', '#fae3db', '#ff9b84', '#c95f73', '#71394c', 'vines', '26'],
  ['sun-glass', '琥珀窗', '暖光', '浅金色纸面下接琥珀色尾帽，深紫褐色衬出层层刻纹。', '#f8e9b9', '#f8c464', '#a66a47', '#493249', 'strata', '27'],
  ['sky-chart', '星图刻片', '夜空', '烟蓝纸面露出靛色尾帽，几道淡绿折线像星图上的坐标。', '#c6dce0', '#d4ed88', '#35495f', '#25294e', 'circuits', '28'],
  ['blueprint-note', '蓝晒短笺', '手作', '浅麦色纸面与靛蓝细格，保留蓝晒纸的微冷色泽。', '#e9dbb7', '#8ba4e2', '#435893', '#27364e', 'grid', '29'],
  ['wax-seal', '晚灯蜡印', '手作', '米白纸面配紫红尾帽，暖金色的弧纹像蜡印轻轻压过。', '#f2e4d7', '#efa16d', '#793f59', '#381f3d', 'phases', '30'],
];

export const STICKS = stickDesigns.map(([id, name, series, description, paper, accent, filter, ink, pattern, detail, art]) => ({
  id, name, series, description, paper, accent, filter, ink, pattern, detail, art,
}));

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
  scene: 'tide', stick: 'tideline', color: '#b4decc', accent: '#edc58c', layer: false,
  amount: 1, dispersion: 1, direction: 0, wind: 0, shape: 'circle', formation: 'single',
  ash: 'cinder', lighter: 'spark', light: 'night', quality: 'auto', reducedMotion: false,
  ambient: .25, effects: .42, input: 'hold', micSensitivity: 1,
});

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
