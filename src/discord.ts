const DISCORD_EPOCH = 1420070400000n;
const MAX_UINT64 = 18446744073709551615n;

export interface DiscordProfile {
  id: string;
  username: string | null;
  globalName: string | null;
  avatarUrl: string;
  bannerUrl: string | null;
  accentColor: string | null;
  bio: string | null;
  pronouns: string | null;
  createdAt: string;
}

export type SnowflakeParseResult =
  | {
      valid: true;
      id: string;
      createdAt: string;
      defaultAvatarUrl: string;
    }
  | {
      valid: false;
      error: string;
    };

export function normalizeDiscordUserId(raw: unknown): string {
  if (typeof raw !== "string" && typeof raw !== "number") return "";
  const trimmed = String(raw).trim();
  const mentionMatch = /^<@!?(\d+)>$/.exec(trimmed);
  return mentionMatch ? mentionMatch[1] : trimmed;
}

export function parseDiscordSnowflake(rawId: unknown): SnowflakeParseResult {
  const id = normalizeDiscordUserId(rawId);
  if (!/^\d{17,20}$/.test(id)) {
    return {
      valid: false,
      error: "Discord User ID must be a 17–20 digit numeric Snowflake ID.",
    };
  }

  let snowflake: bigint;
  try {
    snowflake = BigInt(id);
  } catch {
    return { valid: false, error: "Invalid Discord User ID." };
  }

  if (snowflake <= 0n || snowflake > MAX_UINT64) {
    return { valid: false, error: "Discord User ID is out of 64-bit Snowflake range." };
  }

  const timestampMs = Number((snowflake >> 22n) + DISCORD_EPOCH);
  if (!Number.isFinite(timestampMs) || timestampMs < Number(DISCORD_EPOCH)) {
    return { valid: false, error: "Invalid Discord Snowflake timestamp." };
  }

  if (timestampMs > Date.now() + 86_400_000) {
    return { valid: false, error: "Discord User ID timestamp is in the future." };
  }

  const defaultAvatarIndex = Number((snowflake >> 22n) % 6n);
  return {
    valid: true,
    id,
    createdAt: new Date(timestampMs).toISOString(),
    defaultAvatarUrl: `https://cdn.discordapp.com/embed/avatars/${defaultAvatarIndex}.png`,
  };
}

interface DiscordApiUser {
  id: string;
  username?: string;
  global_name?: string | null;
  avatar?: string | null;
  banner?: string | null;
  banner_color?: string | null;
  accent_color?: number | null;
  bio?: string | null;
  pronouns?: string | null;
  discriminator?: string;
}

function formatAccentColor(bannerColor?: string | null, accentColor?: number | null): string | null {
  if (typeof bannerColor === "string" && /^#[0-9a-fA-F]{6}$/.test(bannerColor.trim())) {
    return bannerColor.trim();
  }
  if (typeof accentColor === "number" && Number.isInteger(accentColor) && accentColor >= 0 && accentColor <= 0xffffff) {
    return `#${accentColor.toString(16).padStart(6, "0")}`;
  }
  return null;
}

function emptyDiscordProfile(parsed: Extract<SnowflakeParseResult, { valid: true }>): DiscordProfile {
  return {
    id: parsed.id,
    username: null,
    globalName: null,
    avatarUrl: parsed.defaultAvatarUrl,
    bannerUrl: null,
    accentColor: null,
    bio: null,
    pronouns: null,
    createdAt: parsed.createdAt,
  };
}

export async function fetchDiscordProfile(
  userId: unknown,
  botToken: string | undefined,
  fetchImpl: typeof fetch = fetch,
): Promise<
  | {
      ok: true;
      resolved: boolean;
      lookupWarning?: string;
      profile: DiscordProfile;
    }
  | { ok: false; status: number; error: string }
> {
  const parsed = parseDiscordSnowflake(userId);
  if (!parsed.valid) {
    return { ok: false, status: 400, error: parsed.error };
  }

  const token = botToken?.trim();
  if (!token) {
    return {
      ok: true,
      resolved: false,
      profile: emptyDiscordProfile(parsed),
    };
  }

  try {
    const res = await fetchImpl(`https://discord.com/api/v10/users/${parsed.id}`, {
      headers: {
        Authorization: `Bot ${token}`,
        "User-Agent": "CordNotes (https://github.com/fireinakage/notetaker, 1.0)",
      },
    });

    if (!res.ok) {
      return {
        ok: true,
        resolved: false,
        lookupWarning:
          res.status === 404
            ? "Discord API reported user not found (404)."
            : `Discord API lookup returned HTTP ${res.status}.`,
        profile: emptyDiscordProfile(parsed),
      };
    }

    const data = (await res.json()) as DiscordApiUser;
    let avatarUrl = parsed.defaultAvatarUrl;
    if (data.avatar) {
      const ext = String(data.avatar).startsWith("a_") ? "gif" : "png";
      avatarUrl = `https://cdn.discordapp.com/avatars/${parsed.id}/${data.avatar}.${ext}?size=256`;
    } else if (data.discriminator && data.discriminator !== "0") {
      const idx = Number(data.discriminator) % 5;
      avatarUrl = `https://cdn.discordapp.com/embed/avatars/${idx}.png`;
    }

    let bannerUrl: string | null = null;
    if (data.banner) {
      const ext = String(data.banner).startsWith("a_") ? "gif" : "png";
      bannerUrl = `https://cdn.discordapp.com/banners/${parsed.id}/${data.banner}.${ext}?size=600`;
    }

    const username =
      data.discriminator && data.discriminator !== "0"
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
        bannerUrl,
        accentColor: formatAccentColor(data.banner_color, data.accent_color),
        bio: data.bio?.trim() || null,
        pronouns: data.pronouns?.trim() || null,
        createdAt: parsed.createdAt,
      },
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: true,
      resolved: false,
      lookupWarning: `Discord API lookup failed: ${msg}`,
      profile: emptyDiscordProfile(parsed),
    };
  }
}
