/**
 * The program plays a mission of the paper through, alone in the whole city, before anyone
 * else does: it goes where each step sends it, talks, takes the picture, finds the thing,
 * follows the car, and the mission must complete. What a step's time allows is measured
 * against the way there. It jumps from place to place, so a mission takes seconds. A mission
 * that branches is played once for every way through it (`questWays`): each answer given,
 * each rule broken and forgiven.
 */
import { AudioSynth } from '../../../src/core/AudioSynth';
import { InputManager } from '../../../src/core/InputManager';
import { M, dist } from '../../../src/core/math';
import type { DailyMission } from '../../../src/data/daily';
import { LOSABLE, QUEST_TUNING } from '../../../src/data/quests';
import type { QuestStepDef, VehicleClass } from '../../../src/data/quests';
import type { Vehicle } from '../../../src/entities/Vehicle';
import { Game } from '../../../src/Game';
import type { Slot } from '../../../src/game/Slot';
import { vehicleClass } from '../../../src/game/StoryHost';
import { questWays } from '../../../src/systems/quest/ways';
import { recalled } from '../../../src/systems/quest/memory';
import type { QuestWay } from '../../../src/systems/quest/ways';
import { isHidden } from '../../../src/world/OpenSpots';
import type { AnchorSpec } from '../../../src/world/WorldMap';
import { BRANCHING } from './brief';
import type { City } from './city';

const STEP = 1 / 60;
/** Metres a second a player covers of the straight line (roads wind, lights and turns slow them), and the seconds any step costs. */
const PACE = { foot: 3, car: 8, start: 20, walker: 1.2 };
/** The longest straight way of one step, and of a whole mission of each kind (metres). */
const LONGEST = { quick: 5_000, drive: 25_000, person: 25_000, riddle: 15_000, big: 40_000 };
const SECONDS = 420;

/** Plays it, every way through it; what is wrong with it, in English for the writer (nothing: each was completed). */
export function playThrough(m: DailyMission, city: City): string[] {
  const out: string[] = [];
  for (const spec of placesOf(m)) if (!city.reachable(spec)) out.push(`${m.kind}: nobody can come to ${label(city, spec)} (in a wall or a wood, or no road near): another place, snap or dist`);
  // a place to stand at is never the middle of a grove: the ring of a search may be
  for (const step of m.quest.steps) {
    if (!['GO_TO_LOCATION', 'WAIT_AT', 'VISIT_ALL'].includes(step.type)) continue;
    for (const spec of [...(step.at ? [step.at] : []), ...(step.stops ?? [])]) {
      const a = city.world.resolveAnchor(spec, false);
      if (spec.snap === 'none' && isHidden(city.world, a.x, a.y)) out.push(`${m.kind}: ${label(city, spec)} is in trees or bushes: snap curb`);
    }
  }
  if (out.length) return out;
  const { ways, more } = questWays(m.quest, Object.fromEntries((m.dialogs ?? []).map((d) => [d.id, d])), BRANCHING.ways);
  if (more) return [`${m.kind}: more than ${BRANCHING.ways} ways through it: fewer answers that note something, fewer orElse`];
  // a problem of every way is told once; one of some ways, with what was noted on them
  const found = new Map<string, QuestWay[]>();
  for (const way of ways) for (const p of playWay(m, city, way)) found.set(p, [...(found.get(p) ?? []), way]);
  return [...found].map(([p, on]) => (on.length === ways.length ? p : `${p} [on the way where ${on.map((w) => (w.facts.length ? `${w.facts.join(' and ')} was noted` : 'nothing was noted')).join(', and where ')}]`));
}

/** Plays one way through it. */
function playWay(m: DailyMission, city: City, way: QuestWay): string[] {
  const g = new Game(city.world, new AudioSynth(), 7);
  const s = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
  g.resetWorld();
  s.state = 'playing';
  const q = m.quest;
  const out: string[] = [];
  let ended = '';
  s.bus.on('QUEST_COMPLETED', (e) => void (e.quest === q.id && (ended = `completed${e.ending ? `, with the ending ${e.ending}` : ''}`)));
  s.bus.on('QUEST_FAILED', (e) => void (e.quest === q.id && (ended = `failed: ${e.reason}`)));

  // what this way recalls of the days before is in their save: a quest done at all first, then how
  const before = way.recalled.map((f) => recalled(q.recalls?.[f] ?? '')).sort((a, b) => Number(a.ending !== undefined) - Number(b.ending !== undefined));
  for (const b of before) s.story.remember(b.id, b.ending ?? '');
  s.quests.offer(q);
  for (const d of m.dialogs ?? []) s.dialog.add(d);
  if (!s.story.begin(q.id)) return [`${m.kind}: the game does not start it`];

  let metres = 0,
    needed = 0,
    broke = false;
  // the first place is come to from anywhere: only what follows is measured
  let from: { x: number; y: number } | null = null;
  for (const { index: i } of way.steps) {
    if (ended) break;
    const step = q.steps[i]!;
    const where = `${m.kind} step ${i} ${step.type}`;
    if (s.quests.active?.index !== i) return [...out, `${where}: the step before it did not end where it should`];
    // what this way breaks, as the step begins
    if (way.broke && !broke && i >= (q.fragile?.from ?? 0)) {
      broke = true;
      s.quests.slip('broken');
    }
    const lost = way.slips.includes(i) && LOSABLE.includes(step.type);
    if (lost) s.quests.lose('');
    else if (way.slips.includes(i)) s.quests.slip(step.within !== undefined ? 'late' : 'fast');
    const legs = goals(step, s, city);
    let leg = 0;
    for (const p of legs) {
      if (from) leg += dist(from.x, from.y, p.x, p.y) / M;
      from = p;
    }
    metres += leg;
    const time = PACE.start + leg / (step.onFoot ? PACE.foot : PACE.car) + (step.type === 'WAIT_AT' || step.type === 'LOOK_AT' ? (step.seconds ?? 0) : 0) + (step.type === 'FIND_ITEM' || step.hidden ? 90 : 0) + (step.type === 'SHADOW' ? leg / PACE.walker : 0) + (step.type === 'CATCH' ? 30 : 0);
    needed += time;
    if (step.within !== undefined && step.within < time) out.push(`${where}: within ${step.within} s is too short, its way of ${Math.round(leg)} m needs ${Math.ceil(time)} s or more`);
    if (step.onFoot && leg > 1200) out.push(`${where}: ${Math.round(leg)} m on foot is too far (1200 at most)`);
    // lost: the game goes on by itself to the step after it
    const why = lost ? (playOn(s, 2, () => !!ended || s.quests.active?.index !== i) ? null : 'lost, it did not go on to the next step') : doStep(step, s, city, () => !!ended || s.quests.active?.index !== i, way.picks[i] ?? [], way.who[i] ?? 0);
    if (why) return [...out, `${where}: ${why}`];
  }
  const wanted = `completed${way.ending ? `, with the ending ${way.ending}` : ''}`;
  if (ended !== wanted) out.push(`${m.kind}: played to its end it was ${ended || 'not over'}, not ${wanted}`);
  if (metres > LONGEST[m.kind]) out.push(`${m.kind}: ${Math.round(metres)} m between its places in all, ${LONGEST[m.kind]} at most for this kind`);
  if (q.limit !== undefined && q.limit < needed + 60) out.push(`${m.kind}: limit ${q.limit} s is too short, it needs ${Math.ceil(needed + 60)} s or more`);
  return out;
}

/** The game goes on until `done`, at most so many seconds. */
function playOn(s: Slot, seconds: number, done: () => boolean): boolean {
  for (let i = 0; i < seconds * 60 && !done(); i++) s.g.step(STEP);
  return done();
}

const label = (city: City, spec: AnchorSpec): string => `"${city.world.resolveAnchor(spec, false).label}"`;

function placesOf(m: DailyMission): AnchorSpec[] {
  return m.quest.steps.flatMap((s) => [
    ...(s.at ? [s.at] : []), ...(s.stops ?? []),
    ...[...(s.onStart ?? []), ...(s.onDone ?? []), ...(s.orElse ?? [])].flatMap((a) => ('at' in a && a.do !== 'intel' ? [a.at] : [])),
  ]);
}

/** Where a step sends the player, in order. */
function goals(step: QuestStepDef, s: Slot, city: City): { x: number; y: number }[] {
  const at = (spec: AnchorSpec): { x: number; y: number } => city.world.resolveAnchor(spec);
  if (step.type === 'TALK_TO_NPC') {
    const t = s.story.tagged(step.tag);
    return t.exists ? [t] : [];
  }
  if (step.type === 'COLLECT') return s.story.everyTagged(step.tag);
  if (step.type === 'CATCH') return s.story.tagged(step.tag).exists ? [s.story.tagged(step.tag)] : [];
  if (step.type === 'SHADOW') return [...(s.story.tagged(step.tag).exists ? [{ x: s.story.tagged(step.tag).x, y: s.story.tagged(step.tag).y }] : []), at(step.at)];
  if (step.type === 'ASK_ALL' || step.type === 'CHOOSE_ONE') return step.people.flatMap((p) => (s.story.tagged(p.tag).exists ? [s.story.tagged(p.tag)] : [])).slice(0, step.type === 'CHOOSE_ONE' ? 1 : undefined);
  if (step.type === 'FOLLOW' || step.type === 'RACE') {
    const t = s.story.tagged(step.tag);
    return [...(t.exists ? [{ x: t.x, y: t.y }] : []), at(step.at)];
  }
  return [...(step.at ? [at(step.at)] : []), ...(step.stops ?? []).map(at)];
}

/**
 * Does one step; why it cannot be done, else null. `picks`: the answers to give in its talks, in
 * order (the first, when they run out); `who`: the one of its people to choose.
 */
function doStep(step: QuestStepDef, s: Slot, city: City, over: () => boolean, picks: number[], who: number): string | null {
  const g = s.g;
  /** The game goes on until `done` (or the step is over), at most so many seconds. */
  const play = (seconds: number, done: () => boolean = () => false): boolean => {
    for (let i = 0; i < seconds * 60; i++) {
      if (over() || done()) return true;
      g.step(STEP);
    }
    return over() || done();
  };
  const walk = (x: number, y: number): void => {
    if (s.player.vehicle) s.vehicleUse.leave(true);
    s.player.place(x, y, 0);
  };
  const drive = (x: number, y: number, angle = 0): void => {
    let v = s.player.vehicle;
    const right = step.by ? !!v && step.by.includes(vehicleClass(v.def)) : !!v;
    if (!right || !v) {
      if (v) s.vehicleUse.leave(true);
      const tagged = step.tag ? g.vehicles.find((o) => o.tag === step.tag && o.alive) : undefined;
      const kind = step.by?.includes('car') === false ? CAR_OF[step.by[0]!] : 'golf';
      v = step.type === 'DELIVER_VEHICLE' && tagged ? tagged : g.spawnVehicle(kind ?? 'golf', x, y, angle);
      v.playerOwned = true;
      s.player.place(v.x, v.y, 0);
      s.vehicleUse.enter(v);
    }
    v.place(x, y, angle);
    v.vx = v.vy = 0;
    s.player.place(x, y, angle);
  };
  let asked = 0;
  /** Goes to the person tagged `tag` and talks with them to the end of what they say. */
  const talkTo = (tag: string): string | null => {
    if (!play(3, () => s.story.tagged(tag).exists)) return `nobody tagged '${tag}' stands anywhere`;
    const n = s.story.tagged(tag);
    walk(n.x + 1.2 * M, n.y);
    let begun = false;
    for (let i = 0; i < 60 * 40 && !over(); i++) {
      if (!s.dialog.active) {
        if (begun) return null;
        const o = s.story.tagged(tag);
        s.player.place(o.x + 1.2 * M, o.y, 0);
        s.interaction.interact();
        begun = s.dialog.active;
      } else if (s.dialog.choices.length && !s.dialog.typing) s.dialog.choose(picks[asked++] ?? 0);
      else s.dialog.advance();
      g.step(STEP);
    }
    return over() || begun ? null : `'${tag}' cannot be talked to`;
  };
  const go = (p: { x: number; y: number }): void => (step.by || (s.player.vehicle && !step.onFoot) ? drive(p.x, p.y) : walk(p.x, p.y));
  const to = step.at ? city.world.resolveAnchor(step.at) : null;

  switch (step.type) {
    case 'GO_TO_LOCATION':
    case 'WAIT_AT':
      if (!to) return 'no at';
      go(to);
      return play((step.seconds ?? 0) + 8) ? null : 'being there did not complete it';
    case 'LOOK_AT': {
      if (!to) return 'no at';
      walk(to.x - 3 * M, to.y);
      s.player.lookYaw = s.player.angle = 0;
      return play((step.seconds ?? 0) + 8) ? null : 'standing there and looking at it did not complete it';
    }
    case 'VISIT_ALL':
      for (const spec of step.stops) {
        go(city.world.resolveAnchor(spec));
        play(1.5);
      }
      return play(3) ? null : 'coming to every stop did not complete it';
    case 'PHOTO_OF': {
      const reach = Math.min(step.radius ?? QUEST_TUNING.photo.reach, 40);
      for (const d of [reach * 0.4, reach * 0.7, 6]) {
        for (let a = 0; a < 12; a++) {
          const yaw = (a / 12) * Math.PI * 2;
          const x = to!.x - Math.cos(yaw) * d * M,
            y = to!.y - Math.sin(yaw) * d * M;
          if (city.world.isInsideBuilding(x, y)) continue;
          walk(x, y);
          s.sightseeing.snap(yaw, 0, 2);
          if (play(0.2)) return null;
        }
      }
      return 'no picture of it can be taken from any side';
    }
    case 'TALK_TO_NPC': {
      const why = talkTo(step.tag);
      return why ?? (play(3) ? null : 'talking to them did not complete it');
    }
    case 'ASK_ALL':
    case 'CHOOSE_ONE': {
      const stand = step.people.map((p) => s.story.tagged(p.tag));
      for (let a = 0; a < stand.length; a++) {
        for (let b = a + 1; b < stand.length; b++) {
          if (stand[a]!.exists && stand[b]!.exists && dist(stand[a]!.x, stand[a]!.y, stand[b]!.x, stand[b]!.y) < 4 * M) return `'${step.people[a]!.tag}' and '${step.people[b]!.tag}' stand less than 4 m apart: put them at spots of their own, 6 m or more from each other`;
        }
      }
      for (const p of step.type === 'CHOOSE_ONE' ? [step.people[who]!] : step.people) {
        const why = talkTo(p.tag);
        if (why) return why;
      }
      return play(3) ? null : 'talking to them did not complete it';
    }
    case 'FIND_ITEM': {
      const it = s.story.tagged(step.tag);
      if (!it.exists) return `nothing tagged '${step.tag}' lies anywhere`;
      if (dist(it.x, it.y, to!.x, to!.y) > (step.radius ?? 20) * M) return 'the thing lies outside its ring: put it nearer to at, or widen radius';
      if (city.world.isInsideBuilding(it.x, it.y)) return 'the thing lies inside a building';
      walk(it.x, it.y);
      return play(5) ? null : 'standing on the thing did not complete it';
    }
    case 'CATCH': {
      if (!play(3, () => s.story.tagged(step.tag).exists)) return `nobody tagged '${step.tag}' stands anywhere`;
      // run after them: beside them again every moment, until they are touched
      for (let i = 0; i < 60 * 20 && !over(); i++) {
        const n = s.story.tagged(step.tag);
        if (i % 10 === 0) walk(n.x + 0.8 * M, n.y);
        g.step(STEP);
      }
      return over() ? null : 'they could not be caught';
    }
    case 'SHADOW': {
      if (!play(3, () => s.story.tagged(step.tag).exists)) return `nobody tagged '${step.tag}' stands anywhere`;
      const start = { ...s.story.tagged(step.tag) };
      if (dist(start.x, start.y, to!.x, to!.y) < 40 * M) return 'they have less than 40 m to walk: a goal further off';
      // a few steps behind them all the way
      let k = 0;
      const behind = (): boolean => {
        const n = s.story.tagged(step.tag);
        if (k++ % 20 === 0) walk(n.x - 14 * M, n.y);
        return false;
      };
      if (play(SECONDS, behind)) return null;
      const n = s.story.tagged(step.tag);
      return dist(n.x, n.y, start.x, start.y) < 10 * M ? 'they do not set off: put them on a pavement (snap curb)' : `they did not get there in ${SECONDS} s: a goal nearer by the streets (they walk)`;
    }
    case 'COLLECT': {
      if (!s.story.everyTagged(step.tag).length) return `nothing tagged '${step.tag}' lies anywhere: spawnPickup before it`;
      for (let left = s.story.everyTagged(step.tag); left.length && !over(); left = s.story.everyTagged(step.tag)) {
        const it = left[0]!;
        if (to && step.search && dist(it.x, it.y, to.x, to.y) > (step.radius ?? 25) * M) return 'a thing lies outside its ring: a smaller spread, or a wider radius';
        walk(it.x, it.y);
        const had = left.length;
        if (!play(3, () => s.story.everyTagged(step.tag).length < had)) return 'standing on a thing did not gather it';
      }
      return play(3) ? null : 'gathering them all did not complete it';
    }
    case 'DELIVER_VEHICLE': {
      if (step.withNpc) {
        const n = s.story.tagged(step.withNpc);
        if (!n.exists) return `nobody tagged '${step.withNpc}' stands anywhere`;
        drive(n.x + 3 * M, n.y);
        if (!play(25, () => s.story.passengerTags().includes(step.withNpc!))) return `'${step.withNpc}' does not get in: they need a follow action before this step`;
      }
      drive(to!.x, to!.y);
      return play(8) ? null : 'bringing it there did not complete it';
    }
    case 'FOLLOW': {
      const car = (): Vehicle | undefined => g.vehicles.find((v) => v.tag === step.tag && v.alive);
      let k = 0;
      const near = (): boolean => {
        const c = car();
        if (c && k++ % 20 === 0) {
          // behind it, out of its way
          const x = c.x - Math.cos(c.angle) * 25 * M,
            y = c.y - Math.sin(c.angle) * 25 * M;
          if (step.onFoot) walk(x, y);
          else drive(x, y, c.angle);
        }
        return false;
      };
      return play(SECONDS, near) ? null : 'the car did not get there: another street to start from (snap road or lane) or a nearer goal';
    }
    case 'RACE': {
      const car = (): Vehicle | undefined => g.vehicles.find((v) => v.tag === step.tag && v.alive);
      if (!play(15, () => car()?.brain?.kind === 'errand')) return 'the rival does not take the wheel';
      const c = car()!;
      const start = { x: c.x, y: c.y };
      drive(c.x - Math.cos(c.angle) * 12 * M, c.y - Math.sin(c.angle) * 12 * M, c.angle);
      play(20, () => !!s.quests.active?.started);
      if (!s.quests.active?.started) return 'the race does not start';
      play(25);
      if (dist(c.x, c.y, start.x, start.y) < 60 * M) return 'the rival does not drive off: another street to start from (snap road or lane)';
      drive(to!.x, to!.y);
      return play(5) ? null : 'reaching the finish did not complete it';
    }
    default:
      return 'not a kind of step the paper uses';
  }
}

const CAR_OF: Record<VehicleClass, string> = { car: 'golf', van: 'transit', truck: 'golf', bike: 'golf', plane: 'golf' };
