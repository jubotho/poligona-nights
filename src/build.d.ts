/**
 * The commit the page and the game server were built from (vite.config.ts): a page that
 * meets a server of another build loads itself again (main.ts), so it never draws what it
 * does not know (a plane it has never heard of drawn as the fallback car).
 */
declare const __BUILD__: string;
