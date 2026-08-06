CREATE TABLE IF NOT EXISTS email_notification_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL CHECK (type IN ('like', 'comment')),
  photo_id TEXT NOT NULL,
  nickname TEXT,
  content TEXT,
  comment_status TEXT CHECK (comment_status IS NULL OR comment_status IN ('pending', 'approved', 'hidden')),
  like_count INTEGER,
  created_at INTEGER NOT NULL,
  batch_key TEXT
);

CREATE INDEX IF NOT EXISTS email_notification_events_pending_idx
  ON email_notification_events (batch_key, id);

CREATE INDEX IF NOT EXISTS email_notification_events_created_idx
  ON email_notification_events (created_at, id);
