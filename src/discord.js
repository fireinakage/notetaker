const DISCORD_EPOCH = 1420070400000n;
const MAX_UINT64 = 18446744073709551615n;

/**
 * Clean up pasted Discord User IDs (e.g. trims spaces or <@!123456789012345678> mentions).
 * @param {unknown} raw
 * @returns {string}
 */
function normalizeDiscordUserId(raw) {
  if (typeof raw !== 'string' && typeof raw !== 'number') return '';
  const trimmed = String(raw).trim();
  const mentionMatch = /^<@!?(\d+)>$/.exec(trimmed);
  return mentionMatch ? mentionMatch[1] : trimmed;
}

/**
 * Validate a Discord Snowflake ID and decode its creation timestamp & default avatar URL.
 * @param {unknown} rawId
 */
function parseDiscordSnowflake(rawId) {
  const id = normalizeDiscordUserId(rawId);
  if (!/^\d{17,20}$/.test(id)) {
    return { valid: false, error: 'Discord User ID must be a 17–20 digit numeric Snowflake ID.' };
  }

  let snowflake;
  try {
    snowflake = BigInt(id);
  } catch {
    return { valid: false, error: 'Invalid Discord User ID.' };
  }

  if (snowflake <= 0n || snowflake > MAX_UINT64) {
    return { valid: false, error: 'Discord User ID is out of 64-bit Snowflake range.' };
  }

  const timestampMs = Number((snowflake >> 22n) + DISCORD_EPOCH);
  if (!Number.isFinite(timestampMs) || timestampMs < Number(DISCORD_EPOCH)) {
    return { valid: false, error: 'Invalid Discord Snowflake timestamp.' };
  }

  // Allow slight clock skew up to 1 day ahead
  if (timestampMs > Date.now() + 86_400_000) {
    return { valid: false, error: 'Discord User ID timestamp is in the future.' };
  }

  const defaultAvatarIndex = Number((snowflake >> 22n) % 6n);
  return {
    valid: true,
    id,
    createdAt: new Date(timestampMs).toISOString(),
    defaultAvatarUrl: `https://cdn.discordapp.com/embed/avatars/${defaultAvatarIndex}.png`,
  };
}

/**
 * Optionally fetch a Discord user profile from Discord REST API v10 if a bot token is configured.
 * Gracefully degrades if no token is provided or if Discord returns an error.
 * @param {string} userId
 * @param {string} botToken
 * @param {typeof fetch} [fetchImpl=fetch]
 */
async function fetchDiscordProfile(userId, botToken, fetchImpl = fetch) {
  const parsed = parseDiscordSnowflake(userId);
  if (!parsed.valid) {
    return { ok: false, status: 400, error: parsed.error };
  }

  if (!botToken) {
    return {
      ok: true,
      resolved: false,
      profile: {
        id: parsed.id,
        username: null,
        globalName: null,
        avatarUrl: parsed.defaultAvatarUrl,
        createdAt: parsed.createdAt,
      },
    };
  }

  try {
    const res = await fetchImpl(`https://discord.com/api/v10/users/${parsed.id}`, {
      headers: {
        Authorization: `Bot ${botToken}`,
        'User-Agent': 'CordNotes (https://github.com/fireinakage/notetaker, 1.0)',
      },
    });

    if (!res.ok) {
      return {
        ok: true,
        resolved: false,
        lookupWarning: res.status === 404
          ? 'Discord API reported user not found (404).'
          : `Discord API lookup returned HTTP ${res.status}.`,
        profile: {
          id: parsed.id,
          username: null,
          globalName: null,
          avatarUrl: parsed.defaultAvatarUrl,
          createdAt: parsed.createdAt,
        },
      };
    }

    const data = await res.json();
    let avatarUrl = parsed.defaultAvatarUrl;
    if (data.avatar) {
      const ext = String(data.avatar).startsWith('a_') ? 'gif' : 'png';
      avatarUrl = `https://cdn.discordapp.com/avatars/${parsed.id}/${data.avatar}.${ext}?size=256`;
    } else if (data.discriminator && data.discriminator !== '0') {
      const idx = Number(data.discriminator) % 5;
      avatarUrl = `https://cdn.discordapp.com/embed/avatars/${idx}.png`;
    }

    const username = data.discriminator && data.discriminator !== '0'
      ? `${data.username}#${data.discriminator}`
      : data.username || null;

    return {
      ok: true,
      resolved: true,
      profile: {
        id: parsed.id,
        username,
        globalName: data.global_name || null,
        avatarUrl,
        createdAt: parsed.createdAt,
      },
    };
  } catch (err) {
    return {
      ok: true,
      resolved: false,
      lookupWarning: `Discord API lookup failed: ${err.message}`,
      profile: {
        id: parsed.id,
        username: null,
        globalName: null,
        avatarUrl: parsed.defaultAvatarUrl,
        createdAt: parsed.createdAt,
      },
    };
  }
}

module.exports = {
  normalizeDiscordUserId,
  parseDiscordSnowflake,
  fetchDiscordProfile,
};
