import SITES from './deploy/sites.json';

/** What a site's world lets its players do that another's does not. */
export interface SiteRules {
  /** Any player may skip the hour, for everyone (`Game.freeHour`): a site to try things on. */
  freeHour: boolean;
}

/**
 * The rules of the site this server is: its entry in `server/deploy/sites.json`, found by
 * the port it listens on (the machine starts each site on its own port: `deploy.sh`). The
 * list is the one of the server's own build, so a branch tried on its own address carries
 * its rules with it. A server that is no site (a developer's, a test's) has none of them.
 */
export function siteRules(port: number): SiteRules {
  const site = (SITES.sites as { port: number; freeHour?: boolean }[]).find((s) => s.port === port);
  return { freeHour: site?.freeHour === true };
}
