-- Add sanitized rich HTML content and archive flag to notes

ALTER TABLE notes ADD COLUMN content_html TEXT NOT NULL DEFAULT '';
ALTER TABLE notes ADD COLUMN archived INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_notes_target_archived
  ON notes(target_id, archived, pinned DESC, created_at DESC);
