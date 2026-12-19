/**
 * A written job tried on the real district, as the game would meet it: who asks, where,
 * what they say and where each step sends the player, from a few seeds round a few spots
 * across the district (the map in git, which the tests play on too).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Rng } from '../../src/core/math';
import { getCharacter } from '../../src/data/characters';
import type { JobTemplate } from '../../src/data/jobs';
import { WORLD_CONFIG } from '../../src/data/world';
import { makeJob } from '../../src/systems/JobGenerator';
import type { Job } from '../../src/systems/JobGenerator';
import { photoExtras } from '../../src/world/Imagery';
import { parseOsm } from '../../src/world/OsmParser';
import type { OsmData } from '../../src/world/OsmParser';
import { Places } from '../../src/world/Places';
import { WorldMap } from '../../src/world/WorldMap';

const M = 14;

export interface District {
  world: WorldMap;
  places: Places;
  /** Spots the player may be at when someone appears: across the district. */
  centres: { x: number; y: number }[];
  /** How many named places of each kind it has. */
  counts: Record<string, number>;
}

/** The district's world as the game has it, with the tree crowns and parked cars of the photos. */
export function district(root = process.cwd()): District {
  const read = <T>(name: string): T => JSON.parse(readFileSync(join(root, 'data/map', name), 'utf8')) as T;
  const world = new WorldMap(parseOsm(read<OsmData>('osm.json')), 'baked', photoExtras(read('cars.json'), read('canopy.json')));
  const places = new Places(world);
  const start = world.resolveAnchor(WORLD_CONFIG.playerStart);
  const centres: { x: number; y: number }[] = [{ x: start.x, y: start.y }];
  for (const name of ['кв. Полигона', 'Gabco', 'McDonald', 'Печатница на БНБ', 'Бизнес Център Евротур']) {
    const lm = world.findLandmark(name);
    if (lm) centres.push({ x: lm.x, y: lm.y });
  }
  const counts: Record<string, number> = {};
  for (const l of world.landmarks) if (l.name && world.inBounds(l.x, l.y)) counts[l.kind] = (counts[l.kind] ?? 0) + 1;
  return { world, places, centres, counts };
}

/** Of one variant: how often it was made, of how many people met who could ask it. */
export interface Made {
  variant: number;
  made: number;
  tries: number;
}

/** Every variant of a template, tried from a few seeds round each spot. */
export function tryOnMap(t: JobTemplate, d: District, seeds = 4): { made: Made[]; jobs: Job[] } {
  const made: Made[] = [];
  const jobs: Job[] = [];
  t.variants.forEach((_, variant) => {
    let n = 0,
      tries = 0;
    for (const c of d.centres) {
      for (let s = 1; s <= seeds; s++) {
        const rng = new Rng(s * 7919 + variant);
        const rnd = (): number => rng.next();
        const at = d.places.near(t.giver.at, c.x, c.y, 45, 140, rnd) ?? d.places.beside(t.giver.at, c.x, c.y, 45, 140, rnd);
        if (!at) continue;
        tries++;
        const job = makeJob(t, at, d.places, rng, `job${s}`, variant);
        if (!job) continue;
        n++;
        if (jobs.filter((j) => j.variant === variant).length < 2) jobs.push(job);
      }
    }
    made.push({ variant, made: n, tries });
  });
  return { made, jobs };
}

/** A job as the player would read it, for the review page. */
export interface Sample {
  variant: number;
  title: string;
  tagline: string;
  who: string;
  /** Where they stand. */
  at: string;
  ask: string;
  yes: string;
  no: string;
  thanks: string;
  reward: number;
  /** Minutes and seconds for the whole job, when it has a time. */
  limit: string;
  steps: { type: string; text: string; place: string; metres: number; said: string }[];
  completeText: string;
  failText: string;
}

const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

export function sampleOf(job: Job, d: District): Sample {
  const q = job.quest;
  const ask = job.offer.nodes[job.offer.start]!;
  const said = new Map(job.dialogs.map((t) => [t.id, t.nodes[t.start]?.text ?? '']));
  let from = { x: job.giver.at.x, y: job.giver.at.y };
  const steps = q.steps.map((s) => {
    const at = s.at ? d.world.resolveAnchor(s.at) : s.stops?.[0] ? d.world.resolveAnchor(s.stops[0]) : null;
    const metres = at ? Math.round(Math.hypot(at.x - from.x, at.y - from.y) / M / 10) * 10 : 0;
    if (at) from = at;
    const place = s.stops ? s.stops.map((x) => d.world.resolveAnchor(x).label).join(', ') : (at?.label ?? '');
    const text = s.text.replace('{place}', place).replace('{time}', s.within ? clock(s.within) : s.seconds ? clock(s.seconds) : q.limit ? clock(q.limit) : '');
    return { type: s.type, text, place, metres, said: s.dialog ? (said.get(s.dialog) ?? '') : '' };
  });
  const choices = ask.choices ?? [];
  return {
    variant: job.variant,
    title: q.title,
    tagline: q.tagline,
    who: getCharacter(job.giver.character).name,
    at: job.giver.at.label,
    ask: ask.text,
    yes: choices[0]?.label ?? '',
    no: choices[1]?.label ?? '',
    thanks: job.offer.nodes.yes?.text ?? '',
    reward: q.reward,
    limit: q.limit ? clock(q.limit) : '',
    steps,
    completeText: q.completeText,
    failText: q.failText,
  };
}
