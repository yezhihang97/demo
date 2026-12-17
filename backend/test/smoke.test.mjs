import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { openDatabase } from '../local.mjs';
import { handleSmokeApi } from '../smoke.mjs';
import { REGIONAL } from '../../shared/smoke-regional.mjs';
import { DAILY_STICKS } from '../../shared/smoke-unlocks.mjs';

const origin = 'https://smoke.example.test';
const password = 'a-test-password';

function setup(t) {
  const db = openDatabase(':memory:');
  t.after(() => db.close());
  let now = Date.UTC(2026, 11, 12, 15, 59, 53);
  async function call(path, { method, body, cookie, headers = {} } = {}) {
    const request = new Request(origin + '/api/smoke/' + path, {
      method: method ?? (body === undefined ? 'GET' : 'POST'),
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(cookie ? { Cookie: cookie } : {}),
        ...headers
      },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const response = await handleSmokeApi(request, { db, clientIp: '127.0.0.1', now: () => now });
    const cookieHeader = response.headers.get('Set-Cookie');
    return { status: response.status, data: await response.json(), cookieHeader, cookie: cookieHeader?.split(';')[0] };
  }
  async function makeUser(username, nickname) {
    const created = await call('register', { body: { username, password } });
    assert.equal(created.status, 201);
    if (nickname === undefined) return created;
    const profile = await call('profile', { cookie: created.cookie, body: { nickname } });
    assert.equal(profile.status, 200);
    return { ...created, data: profile.data };
  }
  return { call, makeUser, advance: ms => { now += ms; } };
}

test('progress migrations inherit old totals and recorded days only once', t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const migrate = name => db.exec(readFileSync(new URL(`../../drizzle/${name}.sql`, import.meta.url), 'utf8'));
  migrate('0001_smoke');
  db.exec(`INSERT INTO smoke_accounts (id, username, password_salt, password_hash, total, created_at)
    VALUES ('first', 'first', 'salt', 'hash', 35, 0), ('second', 'second', 'salt', 'hash', 0, 0)`);
  db.exec(`INSERT INTO smoke_daily (user_id, day, count) VALUES ('first', '2026-01-01', 30), ('first', '2026-12-12', 5)`);
  migrate('0002_smoke_progress');
  migrate('0003_smoke_active_days');
  db.exec('UPDATE smoke_accounts SET total = total + 1');
  db.exec(`INSERT INTO smoke_daily (user_id, day, count) VALUES ('first', '2026-12-13', 1)`);
  const days = db.prepare('SELECT has_completion FROM smoke_daily ORDER BY day').all();
  assert.deepEqual(days.map(row => row.has_completion), [1, 1, 0]);
  const rows = db.prepare('SELECT total, completed FROM smoke_accounts ORDER BY id').all();
  assert.deepEqual(rows.map(row => [row.total, row.completed]), [[36, 35], [1, 0]]);
  for (const bad of [-1, 2.5]) {
    assert.throws(() => db.prepare('UPDATE smoke_accounts SET completed = ?').run(bad), /CHECK constraint failed/);
  }
});

test('accounts and public nicknames are normalized and unique, with first-use profile and persistent login', async t => {
  const { call, makeUser } = setup(t);
  const old = await makeUser(' Alice ');
  assert.match(old.cookieHeader, /HttpOnly/);
  assert.match(old.cookieHeader, /Secure/);
  assert.equal(old.data.user.nickname, null);
  assert.equal((await call('rounds/start', { body: { nonce: randomUUID() }, cookie: old.cookie })).status, 409);
  assert.equal((await call('register', { body: { username: 'ＡＬＩＣＥ', password } })).status, 409);
  assert.equal((await call('profile', { body: { nickname: '发光  云' }, cookie: old.cookie })).status, 200);
  const other = await makeUser('account2');
  assert.equal((await call('profile', { body: { nickname: '发光 云' }, cookie: other.cookie })).status, 409);
  const settings = await call('preferences', { cookie: old.cookie, body: { preferences: { theme: 'night' } } });
  assert.equal(settings.data.user.preferences.theme, 'night');
  const login = await call('login', { body: { username: 'ALICE', password } });
  assert.equal(login.data.user.id, old.data.user.id);
  assert.equal(login.data.user.nickname, '发光 云');
  assert.equal(login.data.user.preferences.theme, 'night');
  await call('logout', { cookie: login.cookie, body: {} });
  assert.equal((await call('me', { cookie: login.cookie })).data.user, null);
  assert.equal((await call('profile', { cookie: old.cookie, headers: { Origin: 'https://elsewhere.example' }, body: { nickname: '其他名字' } })).status, 403);
});

test('rounds are bound to the signed-in player and counted once on the Beijing completion date', async t => {
  const { call, makeUser, advance } = setup(t);
  const alice = await makeUser('alice', '熄灯之后');
  const bob = await makeUser('bob', '月下访客');
  const begin = (nonce = randomUUID()) => call('rounds/start', { cookie: alice.cookie, body: { nonce } });
  const end = (id, draws = 1, cookie = alice.cookie) => call('rounds/finish', { cookie, body: { id, draws, outcome: 'burned' } });
  const firstNonce = randomUUID();
  const first = (await begin(firstNonce)).data;
  assert.deepEqual((await begin(firstNonce)).data, first);
  assert.equal((await end(first.id, 2, bob.cookie)).status, 404);
  advance(3000);
  const second = (await begin()).data;
  assert.notEqual(second.id, first.id);
  const same = await Promise.all([end(first.id), end(first.id)]);
  assert.deepEqual(same.map(result => result.data.user.total), [1, 1]);
  assert.equal(same[0].data.user.completed, 1);
  assert.equal(same[0].data.user.activeDays, 1);
  assert.equal(same[0].data.user.completedToday, true);
  assert.equal(same[0].data.user.today, 1);
  assert.deepEqual((await begin(firstNonce)).data, first);
  advance(5000);
  const nextDay = await end(second.id);
  assert.equal(nextDay.data.user.today, 1);
  assert.equal(nextDay.data.user.total, 2);
  assert.deepEqual(nextDay.data.user.history, [{ date: '2026-12-13', count: 1 }, { date: '2026-12-12', count: 1 }]);
  const empty = (await begin()).data;
  advance(1500);
  assert.equal((await end(empty.id, 0)).data.counted, false);
  const { entries, rank } = (await call('leaderboard', { cookie: alice.cookie })).data;
  assert.deepEqual(entries, [{ rank: 1, userId: alice.data.user.id, nickname: '熄灯之后', total: 2, today: 1 }]);
  assert.equal(rank, 1);
});

test('switching, stopping or abandoning a partial round never changes counts, history or rank', async t => {
  const { call, makeUser, advance } = setup(t);
  const { cookie } = await makeUser('switcher', '中途换款');
  const start = async stick => (await call('rounds/start', { cookie, body: { nonce: randomUUID(), stick } })).data.id;
  const finish = async (id, outcome) => (await call('rounds/finish', { cookie, body: { id, draws: 4, outcome } })).data;
  const partial = await start('tideline');
  advance(4000);
  const replacement = await start('shuangxi');
  for (const outcome of ['extinguished', 'extinguished', 'burned']) {
    const { counted, user } = await finish(partial, outcome);
    assert.equal(counted, false);
    assert.deepEqual([user.today, user.total, user.completed, user.activeDays], [0, 0, 0, 0]);
    assert.deepEqual(user.history, []);
  }
  assert.deepEqual((await call('leaderboard', { cookie })).data, { entries: [], rank: null });
  advance(45_000);
  const completed = await finish(replacement, 'burned');
  assert.equal(completed.counted, true);
  assert.deepEqual([completed.user.today, completed.user.total, completed.user.completed], [1, 1, 1]);
  const stopped = await start('tideline');
  advance(20_000);
  assert.equal((await finish(stopped, 'extinguished')).counted, false);
  await start('shuangxi'); // Leaving the page sends no finish receipt.
  advance(2 * 3600_000);
  await start('tideline');
  assert.deepEqual((await call('me', { cookie })).data.user, completed.user);
  const { entries } = (await call('leaderboard', { cookie })).data;
  assert.deepEqual(entries.map(entry => [entry.today, entry.total]), [[1, 1]]);
});

test('new accounts can start 双喜, 蓝七 and only ordinary regional styles', async t => {
  const { call, makeUser, advance } = setup(t);
  const { cookie } = await makeUser('starter', '初来乍到');
  const begin = stick => call('rounds/start', { cookie, body: { nonce: randomUUID(), stick } });
  assert.equal((await begin('shuangxi')).status, 200);
  assert.equal((await begin('tideline')).status, 200);
  assert.ok(REGIONAL.some(s => s.tier === 0));
  for (const { id, tier } of REGIONAL) {
    assert.equal((await begin(id)).status, tier === 0 ? 200 : 403, id);
    advance(1000); // Exercise the full catalogue without testing the per-minute request limit.
  }
  for (const id of ['shuangxi-1', 'tideline-1', 'yuxi']) assert.equal((await begin(id)).status, 403, id);
  const { data: { user } } = await call('me', { cookie });
  assert.equal(user.completed, 0);
  assert.equal(user.activeDays, 0);
});

test('only valid burned rounds grant progress, once per round, regardless of preferences', async t => {
  const { call, makeUser, advance } = setup(t);
  const { cookie, data } = await makeUser('progress', '守望灯火');
  assert.equal(data.user.completed, 0);
  assert.equal(data.user.activeDays, 0);
  assert.equal(data.user.completedToday, false);
  const begin = (stick, nonce = randomUUID()) => call('rounds/start', { cookie, body: { nonce, stick } });
  const end = (id, outcome = 'burned', draws = 1) => call('rounds/finish', { cookie, body: { id, outcome, draws } });
  const config = { stick: 'nanjing', scene: 'rain' };
  const forged = await call('preferences', { cookie, body: {
    config, completed: 50, activeDays: 30, completedToday: true, records: { played: 50, completed: 50, activeDays: 30 }
  } });
  assert.equal(forged.status, 200);
  assert.deepEqual(forged.data.user.preferences.config, config);
  assert.equal(forged.data.user.completed, 0);
  assert.equal(forged.data.user.activeDays, 0);
  assert.equal(forged.data.user.completedToday, false);
  assert.equal((await begin('nanjing')).status, 403);
  assert.equal((await begin('yuxi')).status, 403);
  for (const bad of ['missing', 'constructor', 'fj-ya', 'bj-eight', 'tw-blue', 'mo-lotus', 'xz-blue', 'mo-port', '', null, ['shuangxi']]) assert.equal((await begin(bad)).status, 400);

  const early = await begin('shuangxi');
  advance(1199);
  assert.equal((await end(early.data.id)).data.counted, false);
  const empty = await begin('shuangxi');
  advance(1200);
  assert.equal((await end(empty.data.id, 'burned', 0)).data.counted, false);
  const legacy = await begin();
  assert.equal(legacy.status, 200);
  advance(1200);
  assert.equal((await end(legacy.data.id, 'extinguished')).data.counted, false);
  assert.equal((await end(legacy.data.id)).data.user.completed, 0);
  assert.equal((await begin('shuangxi-1')).status, 403);

  const nonce = randomUUID();
  const first = await begin('shuangxi', nonce);
  assert.equal((await begin('yuxi', nonce)).status, 403);
  advance(1200);
  const responses = await Promise.all([end(first.data.id), end(first.data.id)]);
  for (const { data: { user, counted } } of responses) {
    assert.equal(counted, true);
    assert.equal(user.completed, 1);
    assert.equal(user.activeDays, 1);
    assert.equal(user.completedToday, true);
    assert.equal(user.total, 1);
    assert.equal(user.today, 1);
  }
  assert.equal((await call('me', { cookie })).data.user.completed, 1);
  assert.equal((await call('login', { body: { username: 'progress', password } })).data.user.completed, 1);
});

test('starting with 蓝七, one day can unlock four count milestones but only one daily reward', async t => {
  const { call, makeUser, advance } = setup(t);
  const { cookie } = await makeUser('levels', '追风逐月');
  const begin = stick => call('rounds/start', { cookie, body: { nonce: randomUUID(), stick } });
  const tiers = [[10, 'yuxi'], [20, 'liqun'], [35, 'zhonghua'], [50, 'huanghelou']];
  let current = 'tideline';
  let completed = 0;
  for (const [index, [threshold, next]] of tiers.entries()) {
    const rewards = [next, ...REGIONAL.filter(s => s.tier === index + 1 && !s.day).map(s => s.id)];
    while (completed < threshold) {
      if (completed === threshold - 1) {
        for (const id of rewards) assert.equal((await begin(id)).status, 403, id);
      }
      const round = await begin(current);
      assert.equal(round.status, 200);
      advance(30_000);
      const body = { id: round.data.id, draws: 12, outcome: 'burned' };
      const finished = await call('rounds/finish', { cookie, body });
      completed++;
      assert.equal(finished.data.user.completed, completed);
      assert.equal(finished.data.user.activeDays, 1);
    }
    for (const id of rewards) assert.equal((await begin(id)).status, 200, id);
    current = next;
  }
  assert.equal((await begin('shuangxi-1')).status, 200);
  for (const id of ['tideline-1', 'hetianxia', 'nanjing', 'chongcao']) assert.equal((await begin(id)).status, 403);
});

test('a completed day uses the Beijing finish date and survives later extinguishes and duplicate receipts', async t => {
  const { call, makeUser, advance } = setup(t);
  const { cookie } = await makeUser('midnight', '午夜钟声');
  const begin = async () => (await call('rounds/start', { cookie, body: { nonce: randomUUID() } })).data.id;
  const end = async (id, outcome = 'burned') =>
    (await call('rounds/finish', { cookie, body: { id, draws: 1, outcome } })).data.user;
  const first = await begin();
  advance(2000);
  assert.equal((await end(first)).activeDays, 1);
  const second = await begin();
  advance(2000);
  assert.equal((await end(second, 'extinguished')).completedToday, true);
  const crossing = await begin();
  advance(3000); // Midnight in Beijing.
  const retry = await end(first);
  assert.equal(retry.completedToday, false);
  assert.equal(retry.activeDays, 1);
  const after = await end(crossing);
  assert.equal(after.completedToday, true);
  assert.equal(after.activeDays, 2);
  assert.equal(after.completed, 2);
  assert.equal(after.total, 2);
});

test('each distinct active date opens the next daily reward despite gaps, capped at 30', async t => {
  const { call, makeUser, advance } = setup(t);
  const username = 'daily';
  let { cookie } = await makeUser(username, '积日成月');
  const begin = stick => call('rounds/start', { cookie, body: { nonce: randomUUID(), stick } });
  const dayMs = 24 * 60 * 60 * 1000;
  assert.deepEqual(DAILY_STICKS.map(({ id }) => id), [
    'shuangxi-1', 'tideline-1', 'yuxi-1', 'liqun-1', 'zhonghua-1', 'huanghelou-1',
    'shuangxi-2', 'hetianxia-1', 'nanjing-1', 'chongcao-1', 'tideline-2', 'yuxi-2',
    'liqun-2', 'huanghelou-2', 'shuangxi-3', 'zhonghua-2', 'hetianxia-2', 'nanjing-2',
    'chongcao-2', 'tideline-3', 'yuxi-3', 'liqun-3', 'zhonghua-3', 'huanghelou-3',
    'hetianxia-3', 'hetianxia', 'nanjing-3', 'nanjing', 'chongcao-3', 'chongcao',
  ]);
  for (let day = 1; day <= 31; day++) {
    if (day === 2) {
      advance(31 * dayMs); // First completion is now outside the history chart and the old session has expired.
      const login = await call('login', { body: { username, password } });
      cookie = login.cookie;
      assert.equal(login.data.user.activeDays, 1);
      assert.equal(login.data.user.completedToday, false);
      assert.deepEqual(login.data.user.history, []);
      assert.equal((await begin('shuangxi-1')).status, 200);
    }
    const reward = DAILY_STICKS[day - 1]?.id;
    if (reward) assert.equal((await begin(reward)).status, 403);
    const round = await begin('shuangxi');
    advance(2000);
    const body = { id: round.data.id, draws: 1, outcome: 'burned' };
    const { data: { user } } = await call('rounds/finish', { cookie, body });
    assert.equal(user.activeDays, Math.min(day, 30));
    assert.equal(user.completedToday, true);
    assert.equal(user.completed, day);
    if (reward) assert.equal((await begin(reward)).status, 200);
    if (day < 31) advance(dayMs - 2000);
  }
  assert.equal((await begin('chongcao')).status, 200);
  assert.equal((await begin('zhonghua')).status, 403);
});

test('works preserve replay privacy, favorite identity, and source ancestry', async t => {
  const { call, makeUser } = setup(t);
  const author = await makeUser('author', '花间月色');
  const visitor = await makeUser('visitor', '临江观潮');
  const body = { title: '薄荷雾', config: { color: 'teal' }, replay: [{ at: 0, type: 'ring', data: {} }], published: false };
  const { work } = (await call('works', { cookie: author.cookie, body })).data;
  assert.equal((await call('works/' + work.id)).status, 404);
  assert.equal((await call('works', { cookie: visitor.cookie, body: { ...body, parentId: work.id } })).status, 404);
  assert.equal((await call('works/' + work.id, { method: 'PATCH', cookie: author.cookie, body: { published: true } })).status, 200);
  assert.deepEqual((await call('works/' + work.id)).data.work.replay, body.replay);
  const listItem = (await call('works?scope=public')).data.works[0];
  assert.equal(Object.hasOwn(listItem, 'replay'), false);
  assert.equal(listItem.hasReplay, true);
  await call(`works/${work.id}/favorite`, { cookie: visitor.cookie, body: { active: true } });
  const favorite = (await call(`works/${work.id}/favorite`, { cookie: visitor.cookie, body: { active: true } })).data.work;
  assert.equal(favorite.favoriteCount, 1);
  assert.equal((await call('works?scope=favorites', { cookie: visitor.cookie })).data.works[0].id, work.id);
  const clone = (await call('works', { cookie: visitor.cookie, body: { ...body, parentId: work.id, published: true } })).data.work;
  assert.equal(clone.parentId, work.id);
  assert.equal((await call('works/' + work.id, { cookie: visitor.cookie, method: 'DELETE' })).status, 404);
  assert.equal((await call('works/' + work.id, { cookie: author.cookie, method: 'DELETE' })).status, 200);
  assert.equal((await call('works/' + clone.id)).data.work.parentId, work.id);
});

test('online presence expires and room events reach only the two members', async t => {
  const { call, makeUser, advance } = setup(t);
  const first = await makeUser('one', '第一位');
  const second = await makeUser('two', '第二位');
  const third = await makeUser('three', '第三位');
  const presence = cookie => call('presence', { cookie, body: {} });
  assert.equal((await presence(first.cookie)).data.online, 1);
  assert.equal((await presence(second.cookie)).data.online, 2);
  advance(75_001);
  assert.equal((await presence(first.cookie)).data.online, 1);
  const room = (await call('rooms', { cookie: first.cookie, body: {} })).data.room;
  const path = 'rooms/' + room.id;
  const join = cookie => call(path + '/join', { cookie, body: {} });
  assert.equal((await join(second.cookie)).data.room.players.length, 2);
  assert.equal((await join(third.cookie)).status, 409);
  const event = (await call(path + '/events', { cookie: second.cookie, body: { kind: 'ring', data: { x: 0.5 } } })).data.event;
  assert.equal((await call(path, { cookie: third.cookie })).status, 404);
  assert.deepEqual((await call(path, { cookie: first.cookie })).data.room.events, [event]);
  assert.deepEqual((await call(`${path}?after=${event.seq}`, { cookie: first.cookie })).data.room.events, []);
  assert.equal((await call(path + '/leave', { cookie: second.cookie, body: {} })).status, 200);
  assert.equal((await join(third.cookie)).data.room.players.length, 2);
  await call(path + '/leave', { cookie: first.cookie, body: {} });
  assert.equal((await call(path, { cookie: third.cookie })).status, 404);
});
