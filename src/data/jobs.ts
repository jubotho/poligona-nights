import type { QuestStepDef, StepOf } from './quests';
import type { PhaseId } from './timeOfDay';
import type { AnchorSpec } from '../world/WorldMap';
import { WRITTEN } from './written';
import { ERRANDS } from './jobs/errands';
import { VISITS } from './jobs/visits';
import { TRIPS } from './jobs/trips';
import { GAMES } from './jobs/games';

/**
 * JOB REGISTRY — small jobs for people the player meets on the street: someone waves,
 * the player talks to them and says yes or no. Each template is a skeleton; the job
 * generator (`systems/JobGenerator.ts`) fills it in from the real map (the mapped places
 * of the kinds it names, so far from each other), picks one of its variants and one of
 * each list of lines, from the game's seed. The templates are in `src/data/jobs/`, grouped by
 * theme: add one at the end of the group that fits, or a variant to one that is there
 * (docs/guides/story-and-jobs.md, *A street job*).
 *
 * In a template's steps `$to` is one of its places (`$giver`: where the person
 * stands) and `@thing` a tag of that job alone (`@giver`: the person). In any text
 * `{to}` is that place's name as the player reads it, `{name}` the person's name,
 * `{who}` their character id, `{item}` the thing, `{reward}` the pay and `{limit}` the
 * time allowed; `{place}` and `{time}` are left for the quest's objective line. What the
 * places store knows of a place: `{to.closes}` (when it shuts tonight) and `{to.address}`;
 * the neighbourhood it is in: `{to.district}` (`Младост 1`); a line that names one is
 * said only when it is known, so give lines without it too. For riddles (a `hidden` step):
 * `{to.kind}` what it is (`детска площадка`), `{to.initial}` the first letter of its name,
 * `{to.dir}` and `{to.dist}` which way and how far (metres) from the place it is measured from.
 */
type Slot = `$${string}`;
/** A quest step written with slots in place of anchors. */
export type Templated<T> = T extends AnchorSpec
  ? AnchorSpec | Slot
  : T extends object
    ? { [K in keyof T]: Templated<T[K]> }
    : T;
/**
 * A job's step with its slots filled in; `leg` gives it time of its own (its `within`):
 * `base` seconds plus `perKm` for each kilometre from the place of the step before.
 * A TALK_TO_NPC step may have, in place of its `dialog`, `say`: what the person asked says (one
 * is picked), as `speaker` (a character). The job makes it a conversation of one line, which the
 * step waits for.
 */
export type FilledStep = { leg?: { base: number; perKm: number } } & (
  | (QuestStepDef & { say?: never; speaker?: never })
  | (Omit<StepOf<'TALK_TO_NPC'>, 'dialog'> & { dialog?: never; say: [string, ...string[]]; speaker: string })
);
/** A job's step as its template has it, written with slots. */
export type JobStep = Templated<FilledStep>;

/** One of the mapped places of these kinds, between `min` and `max` metres from another place of the job. */
export interface JobPlace {
  /** Kinds of mapped places it may be (as OSM tags them: bus_stop, pharmacy, block…). */
  kinds: string[];
  /** The place it is measured from ('giver': where the person stands). */
  from: string;
  min: number;
  max: number;
  snap?: AnchorSpec['snap'];
  /**
   * Open when the job is met, by its real hours (the places store): a place known to be
   * open first, then one whose hours nobody knows, never one known to be shut then.
   */
  open?: boolean;
  /**
   * Only a place whose name has one of these in it (any case: a chain, `Lidl`, `Терминал 2`),
   * or, with `cuisine`, one that cooks one of those (OSM's `pizza`, `sushi`…, from the
   * places store). Give names too: a game without the store knows only the map's names.
   */
  names?: string[];
  cuisine?: string[];
  /** In another neighbourhood than the place it is measured from (`{to.district}`). */
  otherDistrict?: boolean;
}

/** No place of a job is further than this from the one it is measured from (metres): the owner's 3 km. */
export const JOB_REACH = 3000;

/** A spot round another place that is not itself a mapped place (where a lost thing lies). */
export interface JobSpot {
  around: string;
  min: number;
  max: number;
  snap?: AnchorSpec['snap'];
}

export interface JobVariant {
  /** Relative odds among the template's variants. */
  weight: number;
  /** Places of its own, or ones that replace the template's of the same name. */
  places?: Record<string, JobPlace | JobSpot>;
  /** What the person says when asking (one is picked). */
  ask: string[];
  steps: JobStep[];
  completeText: string[];
  /** Pays this many times the template's reward. */
  pay?: number;
  /**
   * Seconds for the whole job: `base` plus `perKm` for each kilometre of the way, shown
   * with `{time}`. Without one it gets `ENCOUNTERS.giveUp`, unshown: a job that gets
   * stuck (a passenger behind a fence) must end, or no booth would ring again.
   */
  limit?: { base: number; perKm: number };
}

export interface JobTemplate {
  id: string;
  /** Relative odds of meeting this job. */
  weight: number;
  /** Parts of the day it is met in; all of them when left out. */
  phases?: PhaseId[];
  /** Hours it is met in, `[from, to)` on the game clock (`[20, 7]` runs past midnight). */
  hours?: [number, number];
  /** Its odds outside `hours`, times `weight` (0 when left out: never). */
  offHours?: number;
  /** What the player carries breaks after this many knocks (`QuestDef.fragile`). */
  fragile?: { knocks: number; speed: number };
  /** Who asks (an NPC type and the character who speaks), and the kinds of places they stand at. */
  giver: { who: { npc: string; character: string }[]; at: string[] };
  places: Record<string, JobPlace | JobSpot>;
  /** Things the job is about, for `{item}`. */
  items?: string[];
  title: string[];
  tagline: string[];
  /** The player's two answers. */
  yes: string;
  no: string;
  /** Said when the player agrees, and when they say no. */
  thanks: string[];
  bye: string[];
  failText: string[];
  /** Pay: `base` plus `perKm` for each kilometre of the way, rounded to tens. */
  reward: { base: number; perKm: number };
  variants: JobVariant[];
}

/** Meeting people who have a job for you. */
export const ENCOUNTERS = {
  /** Seconds of play before the first, and between one and the next (a random span). */
  first: 35,
  every: [40, 80] as [number, number],
  /** How far from the player someone stands when they appear, in metres (out of sight). */
  spawn: { min: 45, max: 140 },
  /** They give up when the player is this far away, or after this many seconds. */
  leaveAt: 300,
  wait: 180,
  /** Seconds a job without a time of its own lasts before the person gives up on you. */
  giveUp: { base: 300, perKm: 240 },
  /** Metres kept from booths and doors, so that F there still answers or goes in. */
  clear: 14,
};

/**
 * The mark over someone who has a job for you (3D and minimap), and the colours of the two
 * side lines, for the arrow, the beacon and the marker on the maps: blue for a mission of
 * the paper, green for a job on the street. Their arrows are seen through (`sideArrow`,
 * 0..1): the red one, to the story, is the one that leads.
 */
export const JOB_MARK = { color: '#ffd23a', paper: '#3d8bff', job: '#35d46a', sideArrow: 0.38 };

/**
 * Every job: the groups written by hand, then the ones kept from the writers' room, always last.
 * The seed picks by position, so the order stays: a new group goes just before `WRITTEN`.
 */
export const JOB_TEMPLATES: JobTemplate[] = [...ERRANDS, ...VISITS, ...TRIPS, ...GAMES, ...WRITTEN.templates];
