import { createHash, randomBytes, randomInt, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { HttpError, json, readJson, requireMethod } from './http.mjs';
import { STARTER_ID, isUnlocked, unlockRule } from '../shared/smoke-unlocks.mjs';

const routes = '/api/smoke/';
const sessionCookie = 'smoke_session';
const sessionAge = 30 * 24 * 60 * 60;
const hour = 60 * 60 * 1000;
const roundAge = 2 * hour;
const roomAge = 2 * hour;
const presenceAge = 75_000;
const roomAlphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const passwordKey = promisify(scrypt);
const passwordOptions = { N: 32768, r: 8, p: 2, maxmem: 64 * 1024 * 1024 };
const dummySalt = randomBytes(16).toString('hex');
const dummyKey = randomBytes(64);
const untrustedKeys = new Set(['__proto__', 'prototype', 'constructor']);

function digest(value) {
  return createHash('sha256').update(value).digest('hex');
}

function dayInBeijing(now) {
  return new Date(now + 8 * hour).toISOString().slice(0, 10);
}

function limit(db, action, actor, now, maximum, window = 600_000) {
  const timestamp = Math.floor(now / 1000);
  const bucket = 'smoke:' + action + ':' + digest(actor || 'unknown');
  const row = db.first(`INSERT INTO rate_limits (bucket, hits, expires) VALUES (?, 1, ?)
    ON CONFLICT(bucket) DO UPDATE SET hits = CASE WHEN expires <= ? THEN 1 ELSE hits + 1 END,
    expires = CASE WHEN expires <= ? THEN excluded.expires ELSE expires END RETURNING hits, expires`,
  bucket, timestamp + window / 1000, timestamp, timestamp);
  if (row.hits > maximum) {
    throw new HttpError(429, '操作过于频繁，请稍后再试。', { 'Retry-After': String(row.expires - timestamp) });
  }
}

function credentials(body) {
  const username = typeof body.username === 'string' ? body.username.normalize('NFKC').trim().toLowerCase() : '';
  if (!/^[a-z0-9][a-z0-9_.-]{2,23}$/.test(username)) throw new HttpError(400, '账号须为 3–24 位英文字母、数字、点、下划线或连字符，并以字母或数字开头。');
  if (typeof body.password !== 'string' || body.password.length < 8 || body.password.length > 128) {
    throw new HttpError(400, '密码长度须在 8–128 位之间。');
  }
  return { username, password: body.password };
}

function nicknameFor(value) {
  const nickname = typeof value === 'string' ? value.trim().replace(/\s+/gu, ' ') : '';
  const key = nickname.normalize('NFKC').replace(/[\p{Cf}\uFE0E\uFE0F]/gu, '').toLowerCase();
  if ([...key].length < 2 || [...nickname].length > 18 || /[\p{Cc}\u202A-\u202E\u2066-\u2069]/u.test(nickname)) {
    throw new HttpError(400, '公开昵称须为 2–18 个字符。');
  }
  return { nickname, key };
}

function readToken(request) {
  const value = request.headers.get('cookie')?.split(';').map(item => item.trim()).find(item => item.startsWith(sessionCookie + '='));
  const token = value?.slice(sessionCookie.length + 1);
  return token && /^[a-f0-9]{64}$/.test(token) ? digest(token) : null;
}

function sessionHeader(request, token, maxAge) {
  const secure = new URL(request.url).protocol === 'https:' || process.env.NODE_ENV === 'production';
  return `${sessionCookie}=${token}; Path=${routes}; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}

function issueSession(request, db, userId, now) {
  const token = randomBytes(32).toString('hex');
  db.run('DELETE FROM smoke_sessions WHERE expires_at <= ? OR token_hash = ?', now, readToken(request));
  db.run('INSERT INTO smoke_sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)', digest(token), userId, now + sessionAge * 1000);
  return sessionHeader(request, token, sessionAge);
}

function currentUser(request, db, now) {
  const token = readToken(request);
  return token ? db.first(`SELECT a.id, a.username, a.nickname, a.nickname_key, a.preferences, a.total, a.completed
    FROM smoke_sessions s JOIN smoke_accounts a ON a.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?`, token, now) : null;
}

function requireUser(user, profile = true) {
  if (!user) throw new HttpError(401, '请先登录烟雾工坊。');
  if (profile && !user.nickname) throw new HttpError(409, '请先设置公开昵称。');
  return user;
}

function dailyProgress(db, userId, day) {
  // Count distinct Beijing dates across all history, independent of the recent activity chart.
  const { activeDays, lastDay } = db.first(`SELECT COUNT(*) AS activeDays, MAX(day) AS lastDay FROM (
    SELECT day FROM smoke_daily WHERE user_id = ? AND has_completion = 1 AND day <= ?
    ORDER BY day DESC LIMIT 30
  )`, userId, day);
  return { activeDays, completedToday: lastDay === day };
}

function viewUser(db, userId, now) {
  const user = db.first('SELECT id, username, nickname, preferences, total, completed FROM smoke_accounts WHERE id = ?', userId);
  if (!user) return null;
  const day = dayInBeijing(now);
  const history = db.all('SELECT day AS date, count FROM smoke_daily WHERE user_id = ? AND day >= ? ORDER BY day DESC', userId, dayInBeijing(now - 30 * 24 * hour));
  return { ...user, ...dailyProgress(db, userId, day), preferences: JSON.parse(user.preferences),
    today: history.find(row => row.date === day)?.count ?? 0, history };
}

async function authenticate(request, ctx, now, register) {
  const { db, clientIp } = ctx;
  const { username, password } = credentials(await readJson(request));
  db.run('DELETE FROM rate_limits WHERE expires <= ?', Math.floor(now / 1000));
  limit(db, register ? 'register' : 'login', clientIp, now, register ? 12 : 30);
  if (register) {
    const id = randomUUID();
    const salt = randomBytes(16).toString('hex');
    const key = await passwordKey(password, salt, 64, passwordOptions);
    const cookie = db.transaction(() => {
      const created = db.first(`INSERT INTO smoke_accounts (id, username, password_salt, password_hash, created_at)
        VALUES (?, ?, ?, ?, ?) ON CONFLICT(username) DO NOTHING RETURNING id`, id, username, salt, key.toString('hex'), now);
      if (!created) throw new HttpError(409, '该账号已经注册。');
      return issueSession(request, db, id, now);
    });
    return json({ user: viewUser(db, id, now) }, 201, { 'Set-Cookie': cookie });
  }

  limit(db, 'login-account', `${clientIp || 'unknown'}:${username}`, now, 12);
  const found = db.first('SELECT id, password_salt, password_hash FROM smoke_accounts WHERE username = ?', username);
  const key = await passwordKey(password, found?.password_salt ?? dummySalt, 64, passwordOptions);
  const matches = timingSafeEqual(key, found ? Buffer.from(found.password_hash, 'hex') : dummyKey);
  if (!found || !matches) throw new HttpError(401, '账号或密码不正确。');
  const cookie = db.transaction(() => issueSession(request, db, found.id, now));
  return json({ user: viewUser(db, found.id, now) }, 200, { 'Set-Cookie': cookie });
}

function leaderboard(db, user, now) {
  const entries = db.all(`SELECT a.id AS userId, a.nickname, a.total, COALESCE(d.count, 0) AS today
    FROM smoke_accounts a LEFT JOIN smoke_daily d ON d.user_id = a.id AND d.day = ?
    WHERE a.nickname_key IS NOT NULL AND a.total > 0 ORDER BY a.total DESC, a.nickname_key LIMIT 50`, dayInBeijing(now));
  const rank = user?.nickname && user.total > 0 ? db.first(`SELECT COUNT(*) + 1 AS rank FROM smoke_accounts
    WHERE nickname_key IS NOT NULL AND (total > ? OR (total = ? AND nickname_key < ?))`, user.total, user.total, user.nickname_key).rank : null;
  return { entries: entries.map((entry, index) => ({ rank: index + 1, ...entry })), rank };
}

function startRound(db, user, { nonce, stick = STARTER_ID }, now) {
  if (typeof nonce !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(nonce)) {
    throw new HttpError(400, '本次体验编号无效。');
  }
  const rule = unlockRule(stick);
  if (!rule) throw new HttpError(400, '烟支款式无效。');
  const userId = user.id;
  return db.transaction(() => {
    const activeDays = rule.day ? dailyProgress(db, userId, dayInBeijing(now)).activeDays : 0;
    if (!isUnlocked(stick, user.completed, activeDays)) {
      const target = rule.day ? `累计活跃 ${rule.day} 天` : `累计完整体验 ${rule.count} 根`;
      throw new HttpError(403, `${target}后解锁这款烟支。`);
    }
    db.run('UPDATE smoke_rounds SET finished_at = ? WHERE user_id = ? AND finished_at IS NULL AND started_at <= ?', now, userId, now - roundAge);
    const previous = db.first('SELECT id, started_at AS startedAt FROM smoke_rounds WHERE user_id = ? AND nonce = ?', userId, nonce);
    if (previous) return previous;
    const { count } = db.first('SELECT COUNT(*) AS count FROM smoke_rounds WHERE user_id = ? AND finished_at IS NULL', userId);
    if (count >= 12) {
      const oldest = db.first('SELECT id FROM smoke_rounds WHERE user_id = ? AND finished_at IS NULL ORDER BY started_at, id LIMIT 1', userId);
      db.run('UPDATE smoke_rounds SET finished_at = ? WHERE id = ?', now, oldest.id);
    }
    const id = randomUUID();
    db.run('INSERT INTO smoke_rounds (id, user_id, nonce, started_at) VALUES (?, ?, ?, ?)', id, userId, nonce, now);
    return { id, startedAt: now };
  });
}

function finishRound(db, userId, body, now) {
  const { id, draws, outcome } = body;
  if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id) || !Number.isSafeInteger(draws) || draws < 0 || draws > 1000 || !['burned', 'extinguished'].includes(outcome)) {
    throw new HttpError(400, '本次体验记录无效。');
  }
  return db.transaction(() => {
    const round = db.first('SELECT started_at, finished_at, counted FROM smoke_rounds WHERE id = ? AND user_id = ?', id, userId);
    if (!round) throw new HttpError(404, '找不到本次体验。');
    if (round.finished_at !== null) return Boolean(round.counted);
    const elapsed = now - round.started_at;
    // Close interrupted rounds too, so a retry cannot turn a discarded stick into a completion.
    const counted = outcome === 'burned' && draws >= 1 && elapsed >= 1200 && elapsed <= roundAge;
    db.run('UPDATE smoke_rounds SET finished_at = ?, counted = ? WHERE id = ?', now, Number(counted), id);
    if (counted) {
      db.run('UPDATE smoke_accounts SET total = total + 1, completed = completed + 1 WHERE id = ?', userId);
      db.run(`INSERT INTO smoke_daily (user_id, day, count, has_completion) VALUES (?, ?, 1, 1)
        ON CONFLICT(user_id, day) DO UPDATE SET count = count + 1, has_completion = 1`, userId, dayInBeijing(now));
    }
    return counted;
  });
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validateStructure(value, depth = 0) {
  if (depth > 12 || (typeof value === 'number' && !Number.isFinite(value))) throw new HttpError(400, '提交内容无效。');
  if (value === null || typeof value !== 'object') return;
  for (const [key, child] of Object.entries(value)) {
    if (untrustedKeys.has(key)) throw new HttpError(400, '提交内容无效。');
    validateStructure(child, depth + 1);
  }
}

function encodeData(value, maximum) {
  validateStructure(value);
  const encoded = JSON.stringify(value);
  if (Buffer.byteLength(encoded) > maximum) throw new HttpError(413, '提交内容过长。');
  return encoded;
}

function workValues(body, previous = {}) {
  const title = typeof body.title === 'string' ? body.title.trim().replace(/\s+/gu, ' ') : previous.title;
  const config = body.config ?? (previous.config === undefined ? {} : JSON.parse(previous.config));
  const replay = body.replay ?? (previous.replay === undefined ? [] : JSON.parse(previous.replay));
  const published = body.published ?? Boolean(previous.published);
  if (!title || [...title].length > 40 || /\p{Cc}/u.test(title)) throw new HttpError(400, '作品名须为 1–40 个字符。');
  if (!isObject(config) || (!isObject(replay) && !Array.isArray(replay)) || typeof published !== 'boolean') {
    throw new HttpError(400, '作品配置无效。');
  }
  if (Array.isArray(replay) && replay.length > 500) throw new HttpError(413, '作品回放记录过长。');
  return [title, encodeData(config, 4096), encodeData(replay, 96 * 1024), Number(published)];
}

const workColumns = `w.id, w.title, w.user_id, w.config, w.parent_id, w.published, w.created_at, a.nickname,
  CASE WHEN json_type(w.replay) = 'array' THEN json_array_length(w.replay) > 0
    ELSE COALESCE(json_array_length(w.replay, '$.events'), 0) > 0 END AS has_replay,
  EXISTS (SELECT 1 FROM smoke_favorites f WHERE f.user_id = ? AND f.work_id = w.id) AS favorite,
  (SELECT COUNT(*) FROM smoke_favorites f WHERE f.work_id = w.id) AS favorite_count`;

function viewWork(row) {
  const work = { id: row.id, title: row.title, nickname: row.nickname, userId: row.user_id,
    config: JSON.parse(row.config), parentId: row.parent_id, published: Boolean(row.published), createdAt: row.created_at,
    hasReplay: Boolean(row.has_replay), isFavorite: Boolean(row.favorite), favoriteCount: row.favorite_count };
  if (row.replay !== undefined) work.replay = JSON.parse(row.replay);
  return work;
}

function findWork(db, id, userId) {
  const work = db.first(`SELECT ${workColumns}, w.replay FROM smoke_works w JOIN smoke_accounts a ON a.id = w.user_id
    WHERE w.id = ? AND (w.published = 1 OR w.user_id = ?)`, userId, id, userId);
  if (!work) throw new HttpError(404, '该作品不存在或尚未公开。');
  return work;
}

async function works(request, db, user, url, now) {
  if (request.method === 'POST') {
    const { id: userId } = requireUser(user);
    limit(db, 'work-create', userId, now, 60, hour);
    const body = await readJson(request, 110 * 1024);
    const values = workValues(body);
    const parentId = body.parentId ?? null;
    if (parentId !== null && (typeof parentId !== 'string' || !/^[a-f0-9-]{36}$/.test(parentId))) throw new HttpError(400, '原作品编号无效。');
    return db.transaction(() => {
      if (parentId) findWork(db, parentId, userId);
      const id = randomUUID();
      db.run(`INSERT INTO smoke_works (id, user_id, parent_id, title, config, replay, published, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, id, userId, parentId, ...values, now);
      return json({ work: viewWork(findWork(db, id, userId)) }, 201);
    });
  }
  requireMethod(request, 'GET');
  const scope = url.searchParams.get('scope') ?? 'public';
  const account = user?.id ?? null;
  const offset = Number(url.searchParams.get('offset') ?? 0);
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 10_000) throw new HttpError(400, '作品页数无效。');
  let filter;
  const params = [account];
  if (scope === 'public') filter = 'w.published = 1';
  else if (scope === 'mine' || scope === 'favorites') {
    requireUser(user);
    if (scope === 'mine') {
      filter = 'w.user_id = ?';
      params.push(account);
    } else {
      filter = '(w.published = 1 OR w.user_id = ?) AND EXISTS (SELECT 1 FROM smoke_favorites f WHERE f.user_id = ? AND f.work_id = w.id)';
      params.push(account, account);
    }
  } else throw new HttpError(400, '作品分类无效。');
  const rows = db.all(`SELECT ${workColumns} FROM smoke_works w JOIN smoke_accounts a ON a.id = w.user_id
    WHERE ${filter} ORDER BY w.created_at DESC, w.id LIMIT 41 OFFSET ?`, ...params, offset);
  return json({ works: rows.slice(0, 40).map(viewWork), nextOffset: rows.length > 40 ? offset + 40 : null });
}

async function workDetail(request, db, user, id, action) {
  if (action === 'favorite') {
    requireMethod(request, 'POST');
    const { id: userId } = requireUser(user);
    const { active } = await readJson(request);
    if (typeof active !== 'boolean') throw new HttpError(400, '请选择收藏状态。');
    return db.transaction(() => {
      findWork(db, id, userId);
      if (active) db.run('INSERT INTO smoke_favorites (user_id, work_id) VALUES (?, ?) ON CONFLICT(user_id, work_id) DO NOTHING', userId, id);
      else db.run('DELETE FROM smoke_favorites WHERE user_id = ? AND work_id = ?', userId, id);
      return json({ work: viewWork(findWork(db, id, userId)) });
    });
  }
  if (request.method === 'GET') return json({ work: viewWork(findWork(db, id, user?.id ?? null)) });
  const { id: userId } = requireUser(user);
  if (request.method === 'PATCH') {
    const body = await readJson(request, 110 * 1024);
    return db.transaction(() => {
      const row = findWork(db, id, userId);
      if (row.user_id !== userId) throw new HttpError(403, '只能编辑自己的作品。');
      db.run('UPDATE smoke_works SET title = ?, config = ?, replay = ?, published = ? WHERE id = ?', ...workValues(body, row), id);
      return json({ work: viewWork(findWork(db, id, userId)) });
    });
  }
  requireMethod(request, 'DELETE');
  const row = db.first('DELETE FROM smoke_works WHERE id = ? AND user_id = ? RETURNING id', id, userId);
  if (!row) throw new HttpError(404, '找不到可删除的作品。');
  return json({ deleted: true });
}

function roomCode() {
  return Array.from({ length: 6 }, () => roomAlphabet[randomInt(roomAlphabet.length)]).join('');
}

function getRoom(db, roomId, now) {
  const room = db.first('SELECT id, owner_id, created_at FROM smoke_rooms WHERE id = ? AND touched_at > ?', roomId, now - roomAge);
  if (!room) throw new HttpError(404, '房间已结束或房间码无效。');
  return room;
}

function getMember(db, roomId, userId) {
  const member = db.first('SELECT joined_after FROM smoke_room_members WHERE room_id = ? AND user_id = ?', roomId, userId);
  if (!member) throw new HttpError(404, '你当前不在这个房间。');
  return member;
}

function touchRoom(db, roomId, userId, now) {
  db.run('UPDATE smoke_rooms SET touched_at = ? WHERE id = ?', now, roomId);
  db.run('UPDATE smoke_room_members SET seen_at = ? WHERE room_id = ? AND user_id = ?', now, roomId, userId);
}

function viewEvent(row) {
  return { seq: row.seq, senderId: row.sender_id, kind: row.kind, data: JSON.parse(row.data), createdAt: row.created_at };
}

function viewRoom(db, room, member, now, after = 0) {
  const players = db.all(`SELECT a.id, a.nickname, m.seen_at AS lastSeenAt FROM smoke_room_members m
    JOIN smoke_accounts a ON a.id = m.user_id WHERE m.room_id = ? ORDER BY a.id <> ?, a.id`, room.id, room.owner_id)
    .map(player => ({ ...player, online: player.lastSeenAt > now - presenceAge }));
  const cursor = Math.max(after, member.joined_after);
  const events = db.all(`SELECT seq, sender_id, kind, data, created_at FROM smoke_room_events
    WHERE room_id = ? AND seq > ? AND created_at >= ? ORDER BY seq LIMIT 200`, room.id, cursor, now - 120_000).map(viewEvent);
  return { id: room.id, code: room.id, ownerId: room.owner_id, createdAt: room.created_at,
    status: players.length === 2 ? 'ready' : 'waiting', players, events, cursor: events.at(-1)?.seq ?? cursor };
}

function createRoom(db, userId, now) {
  return db.transaction(() => {
    db.run('DELETE FROM smoke_rooms WHERE touched_at <= ?', now - roomAge);
    const existing = db.first('SELECT room_id FROM smoke_room_members WHERE user_id = ?', userId);
    if (existing) {
      const room = getRoom(db, existing.room_id, now);
      touchRoom(db, room.id, userId, now);
      return viewRoom(db, room, getMember(db, room.id, userId), now);
    }
    for (let attempt = 0; attempt < 8; attempt++) {
      const id = roomCode();
      const room = db.first(`INSERT INTO smoke_rooms (id, owner_id, created_at, touched_at) VALUES (?, ?, ?, ?)
        ON CONFLICT(id) DO NOTHING RETURNING id, owner_id, created_at`, id, userId, now, now);
      if (!room) continue;
      db.run('INSERT INTO smoke_room_members (room_id, user_id, seen_at) VALUES (?, ?, ?)', id, userId, now);
      return viewRoom(db, room, { joined_after: 0 }, now);
    }
    throw new HttpError(503, '暂时无法创建房间，请稍后再试。');
  });
}

function joinRoom(db, roomId, userId, now) {
  return db.transaction(() => {
    db.run('DELETE FROM smoke_rooms WHERE touched_at <= ?', now - roomAge);
    const room = getRoom(db, roomId, now);
    const existing = db.first('SELECT room_id, joined_after FROM smoke_room_members WHERE user_id = ?', userId);
    if (existing && existing.room_id !== roomId) throw new HttpError(409, '请先离开当前房间。');
    if (!existing) {
      db.run('DELETE FROM smoke_room_members WHERE room_id = ? AND user_id <> ? AND seen_at <= ?', roomId, room.owner_id, now - 120_000);
      const { count } = db.first('SELECT COUNT(*) AS count FROM smoke_room_members WHERE room_id = ?', roomId);
      if (count >= 2) throw new HttpError(409, '这个房间已经有两人。');
      const { seq } = db.first('SELECT COALESCE(MAX(seq), 0) AS seq FROM smoke_room_events WHERE room_id = ?', roomId);
      db.run('INSERT INTO smoke_room_members (room_id, user_id, joined_after, seen_at) VALUES (?, ?, ?, ?)', roomId, userId, seq, now);
    }
    touchRoom(db, roomId, userId, now);
    return viewRoom(db, room, getMember(db, roomId, userId), now);
  });
}

async function roomAction(request, db, user, url, roomId, action, now) {
  const { id: userId } = requireUser(user);
  if (action === 'join') {
    requireMethod(request, 'POST');
    limit(db, 'room-join', userId, now, 25, 60_000);
    return json({ room: joinRoom(db, roomId, userId, now) });
  }
  if (action === 'events') {
    requireMethod(request, 'POST');
    limit(db, 'room-event', userId, now, 150, 10_000);
    const { kind, data } = await readJson(request, 4096);
    if (typeof kind !== 'string' || !/^[a-z][a-z0-9-]{0,23}$/.test(kind) || !isObject(data)) throw new HttpError(400, '房间操作无效。');
    const encoded = encodeData(data, 3072);
    return db.transaction(() => {
      getRoom(db, roomId, now);
      getMember(db, roomId, userId);
      touchRoom(db, roomId, userId, now);
      db.run('DELETE FROM smoke_room_events WHERE room_id = ? AND created_at < ?', roomId, now - 120_000);
      const event = db.first(`INSERT INTO smoke_room_events (room_id, sender_id, kind, data, created_at)
        VALUES (?, ?, ?, ?, ?) RETURNING seq, sender_id, kind, data, created_at`, roomId, userId, kind, encoded, now);
      return json({ event: viewEvent(event) }, 201);
    });
  }
  if (action === 'leave') {
    requireMethod(request, 'POST');
    return db.transaction(() => {
      const member = db.first('SELECT 1 FROM smoke_room_members WHERE room_id = ? AND user_id = ?', roomId, userId);
      if (!member) return json({ left: true });
      const room = db.first('SELECT owner_id FROM smoke_rooms WHERE id = ?', roomId);
      if (room.owner_id === userId) db.run('DELETE FROM smoke_rooms WHERE id = ?', roomId);
      else db.run('DELETE FROM smoke_room_members WHERE room_id = ? AND user_id = ?', roomId, userId);
      return json({ left: true });
    });
  }
  requireMethod(request, 'GET');
  const after = Number(url.searchParams.get('after') ?? 0);
  if (!Number.isSafeInteger(after) || after < 0) throw new HttpError(400, '无效的房间进度。');
  return db.transaction(() => {
    const room = getRoom(db, roomId, now);
    const member = getMember(db, roomId, userId);
    touchRoom(db, roomId, userId, now);
    return json({ room: viewRoom(db, room, member, now, after) });
  });
}

async function route(request, ctx) {
  const url = new URL(request.url);
  const path = url.pathname.slice(routes.length);
  const { db } = ctx;
  const now = ctx.now?.() ?? Date.now();
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    const origin = request.headers.get('origin');
    if ((origin && origin !== url.origin) || request.headers.get('sec-fetch-site') === 'cross-site') {
      throw new HttpError(403, '请在工坊页面内提交。');
    }
    if (Number(request.headers.get('content-length')) > 110 * 1024) throw new HttpError(413, '提交内容过长。');
  }
  if (path === 'register' || path === 'login') {
    requireMethod(request, 'POST');
    return authenticate(request, ctx, now, path === 'register');
  }
  if (path === 'logout') {
    requireMethod(request, 'POST');
    const token = readToken(request);
    if (token) db.run('DELETE FROM smoke_sessions WHERE token_hash = ?', token);
    return json({ user: null }, 200, { 'Set-Cookie': sessionHeader(request, '', 0) });
  }

  const user = currentUser(request, db, now);
  if (path === 'me') {
    requireMethod(request, 'GET');
    return json({ user: user ? viewUser(db, user.id, now) : null });
  }
  if (path === 'profile') {
    requireMethod(request, 'POST');
    const { id, nickname_key: existing } = requireUser(user, false);
    const { nickname, key } = nicknameFor((await readJson(request)).nickname);
    if (existing && existing === key) return json({ user: viewUser(db, id, now) });
    try {
      const changed = db.first(`UPDATE smoke_accounts SET nickname = ?, nickname_key = ? WHERE id = ?
        AND nickname_key IS NULL RETURNING id`, nickname, key, id);
      if (!changed) throw new HttpError(409, '该账号已设置公开昵称。');
    } catch (error) {
      if (error.errcode === 2067) throw new HttpError(409, '该公开昵称已被使用。');
      throw error;
    }
    return json({ user: viewUser(db, id, now) });
  }
  if (path === 'preferences') {
    requireMethod(request, 'POST');
    const { id } = requireUser(user);
    const body = await readJson(request, 24 * 1024);
    const changes = body.preferences ?? body;
    if (!isObject(changes)) throw new HttpError(400, '设置内容无效。');
    return db.transaction(() => {
      const old = db.first('SELECT preferences FROM smoke_accounts WHERE id = ?', id);
      const encoded = encodeData({ ...JSON.parse(old.preferences), ...changes }, 20 * 1024);
      db.run('UPDATE smoke_accounts SET preferences = ? WHERE id = ?', encoded, id);
      return json({ user: viewUser(db, id, now) });
    });
  }
  if (path === 'leaderboard') {
    requireMethod(request, 'GET');
    return json(leaderboard(db, user, now));
  }
  if (path === 'rounds/start' || path === 'rounds/finish') {
    requireMethod(request, 'POST');
    const { id } = requireUser(user);
    limit(db, 'round', id, now, 150, 60_000);
    if (path === 'rounds/start') return json(startRound(db, user, await readJson(request), now));
    const counted = finishRound(db, id, await readJson(request), now);
    return json({ counted, user: viewUser(db, id, now) });
  }
  if (path === 'presence') {
    if (request.method !== 'GET') {
      requireMethod(request, 'POST');
      const { id } = requireUser(user);
      db.run(`INSERT INTO smoke_presence (user_id, seen_at) VALUES (?, ?)
        ON CONFLICT(user_id) DO UPDATE SET seen_at = excluded.seen_at`, id, now);
    }
    return json({ online: db.first('SELECT COUNT(*) AS count FROM smoke_presence WHERE seen_at > ?', now - presenceAge).count });
  }
  if (path === 'works') return works(request, db, user, url, now);
  const workMatch = /^works\/([a-f0-9-]{36})(?:\/(favorite))?$/.exec(path);
  if (workMatch) return workDetail(request, db, user, workMatch[1], workMatch[2]);
  if (path === 'rooms') {
    requireMethod(request, 'POST');
    const { id } = requireUser(user);
    limit(db, 'room-create', id, now, 20, 60_000);
    return json({ room: createRoom(db, id, now) }, 201);
  }
  const roomMatch = /^rooms\/([a-z2-9]{6})(?:\/(join|events|leave))?$/i.exec(path);
  if (roomMatch) return roomAction(request, db, user, url, roomMatch[1].toUpperCase(), roomMatch[2], now);
  throw new HttpError(404, '找不到这个工坊接口。');
}

export async function handleSmokeApi(request, ctx) {
  try {
    return await route(request, ctx);
  } catch (error) {
    if (error instanceof HttpError) return json({ error: error.message }, error.status, error.headers);
    console.error('Smoke API error:', error.name, error.message);
    return json({ error: '工坊暂时无法响应，请稍后重试。' }, 500);
  }
}
