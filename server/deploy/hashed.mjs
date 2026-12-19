// A file whose name carries its content's hash (`name.<8 hex>.ext`: the people of
// build-people, the sounds of build-sounds) never changes under that name, so our server
// tells the browser and the CDN to keep it for good. Read by caddyfile.mjs and by
// tests/architecture.test.ts, which checks every such name against its file's SHA-1.
// Caddy matches it only for a file that is there: a missing name falls back to the page,
// which must never be kept for good.

/**
 * A name with the first 8 hex digits of its content's SHA-1 before its extension. Spelt
 * without `{8}`: in a Caddyfile braces are placeholders.
 */
export const HASHED = new RegExp(`\\.${'[0-9a-f]'.repeat(8)}\\.[a-z0-9]+$`);

/** What a file that never changes under its name is told: a year, never asked again. */
export const FOR_GOOD = 'public, max-age=31536000, immutable';
