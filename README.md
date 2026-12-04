# CordNotes — Discord User Notes with GitHub Login

A web application where you sign in with **GitHub**, enter any **Discord User ID**, and keep private, searchable, timestamped notes on Discord users.

## Features

- **GitHub OAuth Sign-In**: Real GitHub OAuth 2.0 login with `HttpOnly` session cookies and CSRF `state` verification.
- **Per-User SQLite Storage**: Uses Node.js built-in `node:sqlite` (`DatabaseSync`) so every GitHub user has their own isolated Discord user targets and notes.
- **Discord User ID Lookup & Snowflake Decoding**:
  - Accepts raw 17–20 digit Discord User IDs or pasted `<@123...>` mentions.
  - Automatically decodes each Discord account's exact creation date from its Snowflake ID and generates a Discord default avatar fallback.
  - Optionally resolves real Discord usernames, display names, and avatars when `DISCORD_BOT_TOKEN` is configured.
- **Rich Note Management**: Add multiple timestamped notes per Discord user, pin important notes or users, assign custom aliases and `#tags`, search across IDs/aliases/tags/note text, and export all notes as JSON.

## Quick Start

1. **Configure environment variables**
   Copy `.env.example` to `.env`:
   ```powershell
   Copy-Item .env.example .env
   ```
   Fill in your GitHub OAuth App credentials:
   - Go to **GitHub Settings → Developer settings → OAuth Apps → New OAuth App**
   - **Homepage URL**: `http://localhost:3000`
   - **Redirect URI** (formerly Authorization callback URL): `http://localhost:3000/auth/github/callback`
   - Copy **Client ID** (`GITHUB_CLIENT_ID`) and generate a **Client Secret** (`GITHUB_CLIENT_SECRET`) into `.env`.
   - Set `SESSION_SECRET` to a long random string.
   - *(Optional)* Add `DISCORD_BOT_TOKEN` if you want automatic Discord username/avatar lookups.
   - *(Optional)* Set `ENABLE_DEMO_LOGIN=true` in `.env` if you want to test locally before configuring GitHub OAuth.

2. **Install dependencies & start**
   ```powershell
   npm install
   npm start
   ```
   Then open `http://localhost:3000` in your browser.

3. **Run tests**
   ```powershell
   npm test
   ```
