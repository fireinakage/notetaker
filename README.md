# CordNotes — Discord User Notes (Cloudflare Workers + D1)

A serverless web application running on **Cloudflare Workers + D1** where you sign in with **GitHub**, enter any **Discord User ID**, and keep private, searchable, timestamped notes on Discord users.

## Features

- **GitHub OAuth Sign-In**: GitHub OAuth 2.0 login with `HttpOnly`, `SameSite=Lax`, `Secure` session cookies and Web Crypto HMAC-signed CSRF `state` verification.
- **Cloudflare D1 Storage**: Serverless SQLite database (`DB` binding) with per-GitHub-user isolation (`owner_user_id` scoping on every query).
- **Discord User ID Lookup & Snowflake Decoding**:
  - Accepts raw 17–20 digit Discord User IDs or pasted `<@123...>` mentions.
  - Decodes each Discord account's exact creation timestamp from its Snowflake ID and generates a Discord default avatar fallback.
  - Optionally resolves real Discord usernames, display names, and avatars when `DISCORD_BOT_TOKEN` is set.
- **Rich Note Management**: Multiple timestamped notes per Discord user, pin notes/users, custom aliases and `#tags`, full-text search across IDs/aliases/tags/notes, and JSON export.

## Local Development

1. Copy `.dev.vars.example` to `.dev.vars` (or use your existing `.env`):
   ```powershell
   Copy-Item .dev.vars.example .dev.vars
   ```
   Fill in `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, and `SESSION_SECRET`.
   In your GitHub OAuth App **Redirect URIs**, include `http://localhost:5173/auth/github/callback` for local `cf dev`.

2. Install dependencies, apply the D1 migration locally, and start the dev server:
   ```powershell
   npm install
   npm run db:migrate:local
   npm run dev
   ```

3. Run typecheck and Workers runtime tests:
   ```powershell
   npm run typecheck
   npm test
   ```

## Deploy to Your Cloudflare Domain & Auto-Deploy from GitHub

1. **Authenticate `cf` CLI** (for manual deploy & D1/secret setup):
   ```powershell
   cf auth login
   ```
2. **Create & migrate your production D1 database**:
   ```powershell
   cf d1 create --name cordnotes-db
   ```
   Copy the returned database UUID, apply the schema migration, and set `D1_DATABASE_ID` (or put it in [cloudflare.config.ts](cloudflare.config.ts)):
   ```powershell
   cf d1 migrations apply --database-id <YOUR_D1_DATABASE_ID> --dir migrations
   ```
3. **Upload Worker secrets** (never commit secrets to Git):
   ```powershell
   npx wrangler secret put GITHUB_CLIENT_ID --name cordnotes
   npx wrangler secret put GITHUB_CLIENT_SECRET --name cordnotes
   npx wrangler secret put SESSION_SECRET --name cordnotes
   # Optional:
   npx wrangler secret put DISCORD_BOT_TOKEN --name cordnotes
   ```
4. **Attach your Cloudflare domain**:
   - Deploy with `CUSTOM_DOMAIN=notes.yourdomain.com D1_DATABASE_ID=<YOUR_D1_DATABASE_ID> npm run deploy` (or add `"notes.yourdomain.com"` to `domains` in [cloudflare.config.ts](cloudflare.config.ts), or attach the Custom Domain in Cloudflare Dashboard → **Workers & Pages → cordnotes → Settings → Domains & Routes**).
   - Add `https://notes.yourdomain.com/auth/github/callback` to **Redirect URIs** in your GitHub OAuth App.
5. **Auto-deploy from GitHub (Workers Builds)**:
   - Push this repo to GitHub (`git push -u origin main`).
   - In Cloudflare Dashboard → **Workers & Pages → cordnotes → Settings → Builds**, connect your GitHub repository (`fireinakage/notetaker`) with build command `npm run build` and deploy command `npx cf deploy`.
