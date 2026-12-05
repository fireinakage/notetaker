-- Add Discord banner, accent color, bio, pronouns, and note categories

ALTER TABLE discord_targets ADD COLUMN discord_banner_url TEXT;
ALTER TABLE discord_targets ADD COLUMN discord_accent_color TEXT;
ALTER TABLE discord_targets ADD COLUMN discord_bio TEXT NOT NULL DEFAULT '';
ALTER TABLE discord_targets ADD COLUMN discord_pronouns TEXT NOT NULL DEFAULT '';

ALTER TABLE notes ADD COLUMN category TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_notes_target_category
  ON notes(target_id, category, pinned DESC, created_at DESC);
