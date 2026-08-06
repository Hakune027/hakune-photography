ALTER TABLE email_notification_events ADD COLUMN source_id TEXT;

CREATE INDEX IF NOT EXISTS email_notification_events_source_idx
  ON email_notification_events (type, photo_id, source_id);
