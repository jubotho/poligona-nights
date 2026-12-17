/** The versions git tells of, newest first: written into the page by the build (scripts/whatsnew/log.ts, vite.config.ts). */
declare module 'virtual:whats-new' {
  const versions: { id: string; at: string; items: string[] }[];
  export default versions;
}
