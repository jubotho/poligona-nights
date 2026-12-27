// Caddy compresses an answer by its Content-Type, and only the kinds it knows to be text.
// The kinds of file named here have no such type (a .glb leaves as a plain stream of
// bytes) though they shrink well: a rigged body is floating-point numbers, half its size
// once compressed. Each is sent compressed all the same (caddyfile.mjs). Read by
// tests/architecture.test.ts too, which finds what else the page serves that would shrink.

/** Extensions sent compressed whatever their Content-Type. */
export const SQUEEZED = ['glb'];

/** Extensions Caddy compresses by itself (their Content-Type is on its own list). */
export const SQUEEZED_ANYWAY = ['html', 'js', 'mjs', 'css', 'json', 'webmanifest', 'svg', 'wasm', 'txt', 'xml'];
