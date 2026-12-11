import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { openDatabase } from '../local.mjs';
import { handleSmokeApi } from '../smoke.mjs';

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
  const end = (id, draws = 1, cookie = alice.cookie) => call('rounds/finish', { cookie, body: { id, draws, outcome: 'extinguished' } });
  const firstNonce = randomUUID();
  const first = (await begin(firstNonce)).data;
  assert.deepEqual((await begin(firstNonce)).data, first);
  assert.equal((await end(first.id, 2, bob.cookie)).status, 404);
  advance(3000);
  const second = (await begin()).data;
  assert.notEqual(second.id, first.id);
  const same = await Promise.all([end(first.id), end(first.id)]);
  assert.deepEqual(same.map(result => result.data.user.total), [1, 1]);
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
