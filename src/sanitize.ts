const ALLOWED_TAGS = new Set([
  "p",
  "div",
  "br",
  "b",
  "strong",
  "i",
  "em",
  "u",
  "s",
  "strike",
  "del",
  "ul",
  "ol",
  "li",
  "a",
  "span",
  "code",
  "pre",
  "blockquote",
]);

const VOID_TAGS = new Set(["br"]);

const STRIP_WITH_CONTENT_TAGS = new Set([
  "script",
  "style",
  "iframe",
  "object",
  "embed",
  "svg",
  "math",
  "noscript",
  "template",
]);

function escapeHtmlAttr(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function decodeBasicEntities(text: string): string {
  return text
    .replaceAll("&nbsp;", " ")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&#x27;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
}

function sanitizeColor(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed) || /^#[0-9a-fA-F]{6}$/.test(trimmed)) {
    return trimmed.toLowerCase();
  }
  const rgbMatch = /^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/i.exec(trimmed);
  if (rgbMatch) {
    const r = Number(rgbMatch[1]);
    const g = Number(rgbMatch[2]);
    const b = Number(rgbMatch[3]);
    if (r <= 255 && g <= 255 && b <= 255) {
      return `rgb(${r}, ${g}, ${b})`;
    }
  }
  return null;
}

function sanitizeHref(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = decodeBasicEntities(raw).trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:" || parsed.protocol === "mailto:") {
      return parsed.href;
    }
  } catch {
    return null;
  }
  return null;
}

function parseAttributes(rawAttrs: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRegex = /([a-zA-Z_:][a-zA-Z0-9_.:-]*)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match: RegExpExecArray | null;
  while ((match = attrRegex.exec(rawAttrs)) !== null) {
    const name = match[1].toLowerCase();
    const val = match[2] ?? match[3] ?? match[4] ?? "";
    attrs[name] = val;
  }
  return attrs;
}

function extractColorStyle(styleRaw: string | undefined): string | null {
  if (!styleRaw) return null;
  const colorMatch = /(?:^|;)\s*color\s*:\s*([^;]+)/i.exec(styleRaw);
  return colorMatch ? sanitizeColor(colorMatch[1]) : null;
}

/**
 * Sanitizes rich-text HTML from the note editor using an explicit tag/attribute allowlist.
 * Converts `<font color="...">` (emitted by execCommand) into `<span style="color: ...">`.
 */
export function sanitizeNoteHtml(rawHtml: unknown): string {
  if (typeof rawHtml !== "string") return "";
  const input = rawHtml.trim();
  if (!input) return "";

  const out: string[] = [];
  const openStack: string[] = [];
  let skipUntilTag: string | null = null;
  let pos = 0;

  while (pos < input.length) {
    const lt = input.indexOf("<", pos);
    if (lt === -1) {
      if (!skipUntilTag) {
        out.push(input.slice(pos));
      }
      break;
    }

    if (lt > pos && !skipUntilTag) {
      out.push(input.slice(pos, lt));
    }

    const gt = input.indexOf(">", lt + 1);
    if (gt === -1) {
      if (!skipUntilTag) {
        out.push(input.slice(lt).replaceAll("<", "&lt;"));
      }
      break;
    }

    const rawTag = input.slice(lt + 1, gt).trim();
    pos = gt + 1;

    if (!rawTag || rawTag.startsWith("!") || rawTag.startsWith("?")) {
      continue;
    }

    const isClosing = rawTag.startsWith("/");
    const tagBody = isClosing ? rawTag.slice(1).trim() : rawTag;
    const spaceIdx = tagBody.search(/[\s/]/);
    const rawName = (spaceIdx === -1 ? tagBody : tagBody.slice(0, spaceIdx)).toLowerCase();
    const attrPart = spaceIdx === -1 ? "" : tagBody.slice(spaceIdx);

    if (skipUntilTag) {
      if (isClosing && rawName === skipUntilTag) {
        skipUntilTag = null;
      }
      continue;
    }

    if (!isClosing && STRIP_WITH_CONTENT_TAGS.has(rawName)) {
      if (!rawTag.endsWith("/")) {
        skipUntilTag = rawName;
      }
      continue;
    }

    const normalizedName = rawName === "font" ? "span" : rawName;
    if (!ALLOWED_TAGS.has(normalizedName)) {
      continue;
    }

    if (isClosing) {
      const idx = openStack.lastIndexOf(normalizedName);
      if (idx !== -1) {
        while (openStack.length > idx) {
          const popped = openStack.pop()!;
          out.push(`</${popped}>`);
        }
      }
      continue;
    }

    if (VOID_TAGS.has(normalizedName)) {
      out.push(`<${normalizedName}>`);
      continue;
    }

    const attrs = parseAttributes(attrPart);
    const safeAttrs: string[] = [];

    if (normalizedName === "a") {
      const href = sanitizeHref(attrs.href);
      if (href) {
        safeAttrs.push(`href="${escapeHtmlAttr(href)}"`);
        safeAttrs.push('target="_blank"');
        safeAttrs.push('rel="noopener noreferrer"');
      }
    }

    if (normalizedName === "ul" && attrs["data-checklist"] === "true") {
      safeAttrs.push('data-checklist="true"');
    }

    if (normalizedName === "li" && (attrs["data-checked"] === "true" || attrs["data-checked"] === "false")) {
      safeAttrs.push(`data-checked="${attrs["data-checked"]}"`);
    }

    const safeColor =
      extractColorStyle(attrs.style) || (rawName === "font" ? sanitizeColor(attrs.color) : null);
    if (safeColor) {
      safeAttrs.push(`style="color: ${safeColor}"`);
    }

    const attrStr = safeAttrs.length > 0 ? ` ${safeAttrs.join(" ")}` : "";
    out.push(`<${normalizedName}${attrStr}>`);
    if (!rawTag.endsWith("/")) {
      openStack.push(normalizedName);
    } else {
      out.push(`</${normalizedName}>`);
    }
  }

  while (openStack.length > 0) {
    out.push(`</${openStack.pop()!}>`);
  }

  return out.join("").trim();
}

/**
 * Extracts normalized plain text from sanitized rich-text HTML for search and previews.
 */
export function htmlToPlainText(html: string): string {
  if (!html) return "";
  const withNewlines = html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|blockquote|pre)>/gi, "\n")
    .replace(/<[^>]*>/g, "");
  return decodeBasicEntities(withNewlines)
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
