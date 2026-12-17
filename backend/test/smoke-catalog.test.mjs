import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { REGIONAL } from '../../shared/smoke-regional.mjs';
import { DAILY_STICKS, DEFAULT_STICK, RARITIES, STICKS, isUnlocked, rarityFor, sanitizeConfig, unlockLabel } from '../../frontend/src/smoke/catalog.mjs';
import { fullDrawPercent, inhaleBurn, maxInhaleMs, passiveBurn } from '../../frontend/src/smoke/burn.mjs';
import { achievementList } from '../../frontend/src/smoke/player-tools.mjs';

const originals = STICKS.filter(s => s.id === s.family);

test('the original nine collection keys keep their order alongside the regional styles', () => {
  assert.equal(STICKS.length, 65);
  assert.deepEqual(RARITIES.map(tier => STICKS.filter(s => s.rarity === tier).length), [18, 19, 10, 10, 8]);
  assert.equal(STICKS.length, 9 + REGIONAL.length);
  assert.equal(new Set(STICKS.map(s => s.id)).size, STICKS.length);
  assert.deepEqual(STICKS.slice(0, 9), originals);
  assert.deepEqual(originals.map(s => [s.id, s.brand, s.name]), [
    ['zhonghua', '中华', '中华'], ['tideline', '七匹狼', '蓝七'], ['liqun', '利群', '黑利'],
    ['shuangxi', '红双喜', '双喜'], ['yuxi', '玉溪', '软玉'], ['huanghelou', '黄鹤楼', '1916'],
    ['hetianxia', '天下', '天下'], ['nanjing', '南京', '九五'], ['chongcao', '冬虫夏草', '虫草'],
  ]);
  assert.deepEqual(new Set(STICKS.slice(9).map(s => s.id)), new Set(REGIONAL.map(s => s.id)));
});

test('regional filters match active styles, including five Fujian wolves and a single Shanghai 中华', () => {
  const regions = new Set(STICKS.map(s => s.region));
  assert.deepEqual(regions, new Set([
    '北京', '上海', '天津', '重庆', '河北', '山西', '辽宁', '吉林', '黑龙江', '江苏', '浙江', '安徽',
    '福建', '江西', '山东', '河南', '湖北', '湖南', '广东', '海南', '四川', '云南', '陕西',
    '甘肃', '台湾', '内蒙古', '广西', '西藏', '宁夏', '新疆', '香港',
  ]));
  for (const region of regions) {
    const styles = STICKS.filter(s => s.region === region);
    assert.equal(new Set(styles.map(s => s.name)).size, styles.length, region);
  }
  const wolves = STICKS.filter(s => s.region === '福建' && s.brand === '七匹狼');
  assert.deepEqual(new Set(wolves.map(s => s.name)), new Set(['蓝七', '软红', '灰狼', '纯境', '锋芒']));
  assert.deepEqual(STICKS.filter(s => s.region === '上海' && s.brand === '中华').map(s => s.id), ['zhonghua']);
});

test('refreshed starter styles keep their original collection keys and unique names', () => {
  assert.equal(STICKS.some(s => ['红牡丹', '招财猫', '蓝阿里山'].includes(s.name)), false);
  for (const [id, name, region, brand, tarMg] of [
    ['sd-bai', '白将', '山东', '泰山', 11],
    ['sh-peony', '牡丹', '上海', '牡丹', 11],
    ['hn-baisha', '白沙', '湖南', '白沙', 11],
    ['fj-red', '软红', '福建', '七匹狼', 10],
    ['fj-grey', '灰狼', '福建', '七匹狼', 11],
    ['jx-qingci', '青瓷', '江西', '金圣', 8],
    ['gd-1906', '1906', '广东', '双喜', 10],
    ['zj-white', '白利', '浙江', '利群', 11],
    ['js-xuan', '煊赫门', '江苏', '南京', 8],
    ['sn-luck', '好猫', '陕西', '好猫', 11],
    ['fj-bridge', '金桥', '福建', '金桥', 11],
    ['tw-cherry', '阿里山', '台湾', '阿里山', 8],
    ['fj-jing', '纯境', '福建', '七匹狼', 8],
    ['ha-lu', '乐途', '河南', '黄金叶', 10],
    ['fj-feng', '锋芒', '福建', '七匹狼', 8],
    ['jx-teng', '滕王阁', '江西', '金圣', 8],
  ]) {
    const matches = STICKS.filter(s => s.name === name);
    assert.equal(matches.length, 1, name);
    const style = matches[0];
    assert.deepEqual([style.id, style.region, style.brand, style.tarMg], [id, region, brand, tarMg]);
    assert.equal(style.rarity.name, '普通', name);
    assert.equal(isUnlocked(id, 0, 0), true, name);
  }
});

test('each style keeps its two-second consumption, including idle burn', () => {
  assert.equal(maxInhaleMs, 2000);
  assert.deepEqual(originals.map(s => [s.name, s.tarMg, fullDrawPercent(s.tarMg)]), [
    ['中华', 11, '7.3'], ['蓝七', 8, '9.5'], ['黑利', 11, '7.3'],
    ['双喜', 10, '7.9'], ['软玉', 11, '7.3'],
    ['1916', 10, '7.9'], ['天下', 11, '7.3'], ['九五', 11, '7.3'], ['虫草', 10, '7.9'],
  ]);
  const percentages = { 5: '14.4', 6: '12.2', 7: '10.7', 8: '9.5', 9: '8.6', 10: '7.9', 11: '7.3', 12: '6.8' };
  for (const { name, tarMg } of STICKS) {
    assert.ok(Number.isInteger(tarMg) && tarMg >= 5 && tarMg <= 12, name);
    assert.equal(fullDrawPercent(tarMg), percentages[tarMg], name);
  }
  assert.equal(passiveBurn(2000), 2000 / 150000);
  assert.equal(inhaleBurn(2000, 8), 2000 / 24500);
  assert.ok(inhaleBurn(2000, 8) > inhaleBurn(2000, 10));
  assert.ok(inhaleBurn(2000, 10) > inhaleBurn(2000, 11));
});

test('a partial stick left idle cannot finish on its own, but the last draw can finish it', () => {
  const partial = inhaleBurn(2000, 8) + passiveBurn(2000);
  const idle = partial + passiveBurn(300_000, partial);
  assert.equal(idle, 0.99);
  assert.equal(passiveBurn(120, idle), 0);
  assert.equal(passiveBurn(120, 0.999), 0);
  assert.ok(idle + inhaleBurn(600, 12) >= 1);
});

test('completion achievements ignore partial rounds in old local records and totals', () => {
  const awards = completed => achievementList({ played: 12 }, { total: 12, completed })
    .filter(a => ['first', 'ten'].includes(a.id) && a.unlocked).map(a => a.id);
  assert.deepEqual(awards(0), []);
  assert.deepEqual(awards(1), ['first']);
  assert.deepEqual(awards(10), ['first', 'ten']);
});

test('draw consumption is proportional to time, independent of frame rate, with a safe fallback', () => {
  for (const { tarMg } of STICKS) {
    const full = inhaleBurn(2000, tarMg);
    assert.equal(inhaleBurn(1000, tarMg), full / 2);
    assert.equal(inhaleBurn(0, tarMg), 0);
    const parts = [16, 50, 120, 664, 1150].reduce((sum, elapsed) => sum + inhaleBurn(elapsed, tarMg), 0);
    assert.ok(Math.abs(full - parts) < 1e-12);
  }
  for (const mg of [undefined, NaN, 0, -1]) assert.equal(inhaleBurn(850, mg), inhaleBurn(850, 8));
});

test('five rarity bands include their lower bound and the starter band covers 1 through 20', () => {
  assert.deepEqual(RARITIES.map(r => r.min), [1, 21, 30, 40, 80]);
  assert.deepEqual(RARITIES.map(r => r.unlockAt), [0, 10, 20, 35, 50]);
  assert.deepEqual(RARITIES.map(r => r.colorName), ['白色', '紫色', '粉色', '红色', '黄橙色']);
  assert.equal(new Set(RARITIES.map(r => r.color)).size, 5);
  assert.equal(rarityFor(10), RARITIES[0]);
  assert.equal(rarityFor(20), RARITIES[0]);
  for (const [index, tier] of RARITIES.entries()) {
    assert.equal(rarityFor(tier.min), tier);
    assert.equal(rarityFor(tier.min - .01), RARITIES[index - 1]);
  }
  assert.equal(rarityFor(1000), RARITIES.at(-1));
  assert.equal(rarityFor(NaN), undefined);
  assert.deepEqual(RARITIES.map(tier => originals.filter(s => s.rarity === tier).map(s => s.name)), [
    ['蓝七', '双喜'], ['软玉'], ['黑利'], ['中华'], ['1916', '天下', '九五', '虫草'],
  ]);
  for (const { id, tier } of REGIONAL) {
    assert.ok(RARITIES[tier], id);
    assert.equal(STICKS.find(s => s.id === id).rarity, RARITIES[tier], id);
  }
});

test('every ordinary style starts open and higher rarities need a count or a daily reward', () => {
  const starters = new Set(['shuangxi', 'tideline', ...REGIONAL.filter(s => s.tier === 0).map(s => s.id)]);
  assert.equal(starters.size, 18);
  assert.deepEqual(new Set(STICKS.filter(s => isUnlocked(s.id, 0, 0)).map(s => s.id)), starters);
  assert.equal(isUnlocked('unknown', 500, 30), false);
  for (const { id, rarity, rule } of STICKS) {
    assert.equal(rarity === RARITIES[0], starters.has(id), id);
    if (rule.day) {
      assert.equal(DAILY_STICKS[rule.day - 1].id, id);
    } else {
      assert.deepEqual(rule, { count: rarity.unlockAt }, id);
      if (rule.count > 0) assert.equal(isUnlocked(id, rule.count - 1, 30), false, id);
      assert.equal(isUnlocked(id, rule.count, 0), true, id);
    }
  }
});

test('each of 30 active days adds exactly one permanent style beyond all count unlocks', () => {
  assert.equal(DAILY_STICKS.length, 30);
  assert.deepEqual([1, 26, 28, 30].map(day => DAILY_STICKS[day - 1].id), ['shuangxi-1', 'hetianxia', 'nanjing', 'chongcao']);
  const unlocked = days => new Set(STICKS.filter(s => isUnlocked(s.id, 50, days)).map(s => s.id));
  const expected = unlocked(0);
  const countStyles = STICKS.length - DAILY_STICKS.length;
  assert.equal(expected.size, countStyles);
  for (const [index, { id, day }] of DAILY_STICKS.entries()) {
    assert.equal(day, index + 1);
    assert.deepEqual(STICKS.find(s => s.id === id).rule, { day });
    assert.equal(isUnlocked(id, 500, day - 1), false);
    assert.equal(isUnlocked(id, 0, day), true);
    expected.add(id);
    assert.equal(expected.size, countStyles + day);
    assert.deepEqual(unlocked(day), expected);
  }
  assert.deepEqual(unlocked(31), expected);
});

test('unlock labels distinguish initial access, completion counts and active days', () => {
  for (const stick of STICKS) {
    const reward = DAILY_STICKS.find(s => s.id === stick.id);
    const expected = reward ? `活跃 ${reward.day} 天解锁`
      : stick.rarity.unlockAt ? `累计 ${stick.rarity.unlockAt} 根解锁` : '初始开放';
    assert.equal(unlockLabel(stick), expected, stick.id);
  }
});

test('each style has a working closed pack, small swatch and separate stage texture', async () => {
  for (const key of ['thumb', 'closed', 'stick']) {
    assert.equal(new Set(STICKS.map(s => s.art[key])).size, STICKS.length);
    for (const { id, family, art } of STICKS) {
      const folder = id !== family ? `cn-${id}` : id === 'tideline' ? 'lanqi' : id;
      const url = new URL(art[key]);
      assert.ok(url.pathname.endsWith(`/art/${folder}/${key}.webp`), url.pathname);
      const image = await readFile(url);
      const label = `${id}/${key}.webp`;
      assert.ok(image.length > 0, label);
      assert.equal(image.toString('ascii', 8, 16), 'WEBPVP8X', label);
      // The extended WebP header stores width and height minus one as 24-bit integers.
      const width = image.readUIntLE(24, 3) + 1;
      const height = image.readUIntLE(27, 3) + 1;
      if (key === 'thumb') {
        assert.ok(image.length < 4096, `${label} should stay below 4 KiB for the mobile picker`);
        assert.deepEqual([width, height], [72, 108], label);
      } else if (key === 'stick') {
        assert.deepEqual([width, height], [362, 1086], label);
      } else {
        assert.ok(width >= 480 && width * 3 === height * 2, label);
      }
    }
  }
});

test('retired selections fall back to 双喜 without changing their scene', () => {
  assert.equal(DEFAULT_STICK.name, '双喜');
  assert.equal(DEFAULT_STICK.id, 'shuangxi');
  for (const { id } of STICKS) assert.equal(sanitizeConfig({ stick: id }).stick, id);
  for (const stick of ['lighthouse', 'fj-ya', 'tw-blue', 'bj-eight', 'jx-dian', 'mo-lotus', 'xz-blue', 'mo-port']) {
    assert.equal(isUnlocked(stick, 500, 30), false);
    const updated = sanitizeConfig({ stick, scene: 'rain' });
    assert.equal(updated.stick, DEFAULT_STICK.id);
    assert.equal(updated.scene, 'rain');
  }
});

test('wardrobe recognises five styles and keeps already earned eight-style awards', () => {
  const earned = sticks => achievementList({ sticks }).find(item => item.id === 'wardrobe').unlocked;
  const legacy = ['tideline', 'kelp', 'salt', 'lighthouse', 'ocean-ink', 'pearl', 'cinder', 'maple'];
  const current = STICKS.map(s => s.id);
  assert.equal(earned(legacy), true);
  assert.equal(earned(legacy.slice(1)), false);
  assert.equal(earned(['tideline', 'fj-red', 'fj-grey', 'fj-ya', 'fj-jing']), true);
  assert.equal(earned(['tideline', 'fj-red', 'fj-grey', 'fj-jing']), false);
  assert.equal(earned(['bj-eight', 'jl-red', 'hl-style', 'jx-gold', 'jx-dian']), true);
  assert.equal(earned(['mo-lotus', 'xz-blue', 'mo-port', 'tideline', 'shuangxi']), true);
  assert.equal(earned(['tideline', 'fj-red', 'fj-grey', 'fj-ya', 'fj-ya']), false);
  assert.equal(earned([...legacy.slice(0, 7), 'yuxi']), false);
  assert.equal(earned([...current.slice(0, 4), current[0]]), false);
  assert.equal(earned(['tideline', 'tideline-1', 'tideline-2', 'tideline-3', 'yuxi']), true);
  assert.equal(earned(current.slice(0, 5)), true);
  assert.equal(earned(current.slice(-5)), true);
  assert.equal(earned(current), true);
});
