-- Track Discord username, display name, avatar, and banner changes per tracked user

CREATE TABLE IF NOT EXISTS discord_profile_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  target_id INTEGER NOT NULL REFERENCES discord_targets(id) ON DELETE CASCADE,
  owner_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  field TEXT NOT NULL,
  old_value TEXT,
  new_value TEXT,
  changed_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_profile_history_target
  ON discord_profile_history(target_id, changed_at DESC, id DESC);
