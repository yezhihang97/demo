CREATE TABLE smoke_accounts (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_salt TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  nickname TEXT,
  nickname_key TEXT UNIQUE,
  preferences TEXT NOT NULL DEFAULT '{}',
  total INTEGER NOT NULL DEFAULT 0 CHECK (total >= 0),
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX smoke_rank ON smoke_accounts(total DESC, nickname_key) WHERE nickname_key IS NOT NULL;
--> statement-breakpoint
CREATE TABLE smoke_sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES smoke_accounts(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX smoke_session_expiry ON smoke_sessions(expires_at);
--> statement-breakpoint
CREATE TABLE smoke_rounds (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES smoke_accounts(id) ON DELETE CASCADE,
  nonce TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  finished_at INTEGER,
  counted INTEGER NOT NULL DEFAULT 0 CHECK (counted IN (0, 1)),
  UNIQUE (user_id, nonce)
);
--> statement-breakpoint
CREATE INDEX smoke_open_rounds ON smoke_rounds(user_id, started_at) WHERE finished_at IS NULL;
--> statement-breakpoint
CREATE TABLE smoke_daily (
  user_id TEXT NOT NULL REFERENCES smoke_accounts(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  count INTEGER NOT NULL CHECK (count > 0),
  PRIMARY KEY (user_id, day)
);
--> statement-breakpoint
CREATE TABLE smoke_works (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES smoke_accounts(id) ON DELETE CASCADE,
  parent_id TEXT,
  title TEXT NOT NULL,
  config TEXT NOT NULL,
  replay TEXT NOT NULL,
  published INTEGER NOT NULL CHECK (published IN (0, 1)),
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX smoke_works_gallery ON smoke_works(created_at DESC, id) WHERE published = 1;
--> statement-breakpoint
CREATE INDEX smoke_works_author ON smoke_works(user_id, created_at DESC, id);
--> statement-breakpoint
CREATE TABLE smoke_favorites (
  user_id TEXT NOT NULL REFERENCES smoke_accounts(id) ON DELETE CASCADE,
  work_id TEXT NOT NULL REFERENCES smoke_works(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, work_id)
);
--> statement-breakpoint
CREATE INDEX smoke_favorites_work ON smoke_favorites(work_id);
--> statement-breakpoint
CREATE TABLE smoke_presence (
  user_id TEXT PRIMARY KEY REFERENCES smoke_accounts(id) ON DELETE CASCADE,
  seen_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX smoke_presence_seen ON smoke_presence(seen_at);
--> statement-breakpoint
CREATE TABLE smoke_rooms (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES smoke_accounts(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  touched_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX smoke_rooms_touched ON smoke_rooms(touched_at);
--> statement-breakpoint
CREATE TABLE smoke_room_members (
  room_id TEXT NOT NULL REFERENCES smoke_rooms(id) ON DELETE CASCADE,
  user_id TEXT PRIMARY KEY REFERENCES smoke_accounts(id) ON DELETE CASCADE,
  joined_after INTEGER NOT NULL DEFAULT 0,
  seen_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX smoke_room_members_room ON smoke_room_members(room_id);
--> statement-breakpoint
CREATE TABLE smoke_room_events (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  room_id TEXT NOT NULL REFERENCES smoke_rooms(id) ON DELETE CASCADE,
  sender_id TEXT NOT NULL REFERENCES smoke_accounts(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  data TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX smoke_room_events_cursor ON smoke_room_events(room_id, seq);
--> statement-breakpoint
CREATE INDEX smoke_room_events_expiry ON smoke_room_events(room_id, created_at);
