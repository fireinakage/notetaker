-- Connect a Discord account to an already-signed-in CordNotes user (not a login method)

CREATE TABLE IF NOT EXISTS discord_connections (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  discord_user_id TEXT NOT NULL,
  discord_username TEXT NOT NULL,
  discord_global_name TEXT,
  discord_avatar_url TEXT,
  access_token TEXT NOT NULL DEFAULT '',
  guilds_json TEXT NOT NULL DEFAULT '[]',
  connected_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

ALTER TABLE whitelisted_users ADD COLUMN discord_user_id TEXT NOT NULL DEFAULT '';
