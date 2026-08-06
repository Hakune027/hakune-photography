PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS likes (
  photo_id TEXT NOT NULL,
  visitor_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (photo_id, visitor_hash)
);

CREATE INDEX IF NOT EXISTS likes_photo_created_idx
  ON likes (photo_id, created_at DESC);

CREATE TABLE IF NOT EXISTS comments (
  id TEXT PRIMARY KEY,
  photo_id TEXT NOT NULL,
  nickname TEXT NOT NULL,
  content TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'hidden')),
  visitor_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS comments_public_idx
  ON comments (photo_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS comments_admin_idx
  ON comments (status, created_at DESC);

CREATE TABLE IF NOT EXISTS rate_limits (
  rate_key TEXT NOT NULL,
  action TEXT NOT NULL,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (rate_key, action, window_start)
);

CREATE INDEX IF NOT EXISTS rate_limits_cleanup_idx
  ON rate_limits (window_start);
