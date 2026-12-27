import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TOUCH_FIRST } from '../core/Device';
import { CLOTHES, placeOf } from '../data/clothes';
import type { Wear } from '../data/clothes';
import { ITEM_BY_ID } from '../data/items';
import { REAL_PEOPLE } from '../data/people';
import { TEXT } from '../data/text';
import { RealPeople } from './three/RealPeople';
import type { Candidate, RealPerson } from './three/RealPeople';
import type { Ride } from './three/riderPose';

/**
 * The clothes lab (clotheslab.html): the hero in the clothes of `CLOTHES`, any of them
 * together and in other colours, next to himself without them, standing, moving, with his
 * arms up and sat on a motorbike, drawn by the game's own code. `?wear=jacket,gloves&pose=run&view=back&still`
 * opens it on one picture. Notes are kept in this browser and copied with a button.
 */
const T = TEXT.clothesLab;
const asked = new URLSearchParams(location.search);
const $ = (id: string): HTMLElement => document.getElementById(id)!;
const canvas = $('gl') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
const scene = new THREE.Scene();
scene.background = new THREE.Color('#b4c8dc');
scene.add(new THREE.HemisphereLight(0xffffff, 0x777777, 1.5));
const sun = new THREE.DirectionalLight(0xffffff, 2);
sun.position.set(30, 60, 40);
scene.add(sun);
const floor = new THREE.Mesh(new THREE.CircleGeometry(4, 48).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#7a7f74' }));
scene.add(floor);
const camera = new THREE.PerspectiveCamera(35, 1, 0.05, 100);
const controls = new OrbitControls(camera, canvas);

const people = new RealPeople(TOUCH_FIRST, true);
scene.add(people.group);

type Pose = keyof typeof T.poses;
type View = keyof typeof T.views;
const has = <K extends string>(o: Record<K, unknown>, k: string | null): k is K => !!k && k in o;
let pose: Pose = has(T.poses, asked.get('pose')) ? (asked.get('pose') as Pose) : 'idle';
let view: View = has(T.views, asked.get('view')) ? (asked.get('view') as View) : 'all';
let both = !asked.has('one');
let turning = false;
const on = new Set((asked.get('wear') ?? CLOTHES[0]!.id).split(',').filter((id) => CLOTHES.some((d) => d.id === id)));
const colors = new Map(CLOTHES.map((d) => [d.id, d.color]));

// ---- the buttons
const button = (parent: HTMLElement, label: string, click: () => void): HTMLButtonElement => {
  const b = document.createElement('button');
  b.textContent = label;
  b.onclick = click;
  parent.appendChild(b);
  return b;
};
const shown: (() => void)[] = [];
let wears: Wear[] = [];
const refresh = (): void => {
  wears = [...on].map((id) => ({ id, color: colors.get(id)! }));
  shown.forEach((f) => f());
};
for (const d of CLOTHES) {
  const b = button($('clothes'), ITEM_BY_ID.get(d.id)?.name ?? d.id, () => {
    if (!on.delete(d.id)) {
      // one thing at each place, as in the game
      for (const o of [...on]) if (placeOf(o) === placeOf(d.id)) on.delete(o);
      on.add(d.id);
    }
    refresh();
  });
  const row = document.createElement('div');
  row.className = 'row';
  row.style.margin = '4px 0';
  $('colors').appendChild(row);
  d.colors.forEach((c, i) => {
    const s = button(row, '', () => {
      colors.set(d.id, c);
      refresh();
    });
    s.className = 'color';
    s.style.background = c;
    s.setAttribute('aria-label', `${b.textContent}: ${T.color(i + 1)}`);
    shown.push(() => s.classList.toggle('on', colors.get(d.id) === c));
  });
  shown.push(() => {
    b.classList.toggle('on', on.has(d.id));
    row.hidden = !on.has(d.id);
    row.style.display = on.has(d.id) ? '' : 'none';
  });
}
for (const p of Object.keys(T.poses) as Pose[]) {
  const b = button($('poses'), T.poses[p], () => {
    pose = p;
    refresh();
  });
  shown.push(() => b.classList.toggle('on', pose === p));
}
for (const v of Object.keys(T.views) as View[]) {
  const b = button($('views'), T.views[v], () => {
    view = v;
    look();
    refresh();
  });
  shown.push(() => b.classList.toggle('on', view === v));
}
const turn = button($('views'), T.turn, () => {
  turning = !turning;
  turn.textContent = turning ? T.stop : T.turn;
});
const pair = button($('views'), '', () => {
  both = !both;
  look();
  refresh();
});
shown.push(() => (pair.textContent = both ? T.after : T.before));

// ---- the notes
const NOTE = 'clotheslab.note';
const note = $('note') as HTMLTextAreaElement;
note.value = localStorage.getItem(NOTE) ?? '';
note.oninput = (): void => localStorage.setItem(NOTE, note.value);
$('copy').onclick = (): void => {
  navigator.clipboard.writeText(`${T.notesTitle}\n${note.value.trim()}`).then(
    () => ($('copied').textContent = T.copied),
    () => ($('copied').textContent = T.notCopied),
  );
};

// ---- the hero dressed, and beside him as he is
const APART = 0.55;
const person = (): Candidate => ({
  key: {}, body: REAL_PEOPLE.hero, dist: 2, seen: true, real: true,
  m: { x: 0, y: 0, z: 0, angle: Math.PI / 2, speed: 0, talking: false, air: false, indoor: false, ride: null, fling: null, held: null },
});
const cands = [person(), person()];
let bodies: (RealPerson | null)[] = [null, null];

/** Where the camera stands: how far round from the front (rad), how high it looks, how far away. */
const VIEWS: Record<View, { round: number; at: number; away: number; aside?: number }> = {
  all: { round: 0.35, at: 0.98, away: 3.9 },
  front: { round: 0, at: 1.32, away: 1.9 },
  back: { round: Math.PI, at: 1.32, away: 1.9 },
  side: { round: Math.PI / 2, at: 1.32, away: 1.9 },
  collar: { round: 0.45, at: 1.62, away: 0.85 },
  nape: { round: Math.PI - 0.4, at: 1.62, away: 0.85 },
  cuff: { round: 0.7, at: 1.05, away: 0.95, aside: 0.28 },
};
function look(): void {
  const v = VIEWS[view];
  const x = (both && v.away > 1 ? 0 : both ? APART : 0) + (v.aside ?? 0);
  // a narrow screen stands further back to see both
  const wide = both && v.away > 1 ? 1.25 / Math.min(1.25, camera.aspect) : Math.max(1, 0.6 / camera.aspect);
  controls.target.set(x, v.at, 0);
  camera.position.set(x + Math.sin(v.round) * v.away * wide, v.at + 0.12 * v.away * wide, Math.cos(v.round) * v.away * wide);
  controls.update();
}

/** A seat, pegs and grips with no bike round them, where a road bike has them. */
function seat(x: number): Ride {
  const frame = new THREE.Object3D();
  frame.position.set(x, 0, 0);
  frame.rotation.y = -Math.PI / 2;
  scene.add(frame);
  const grip = (z: number): THREE.Object3D => {
    const g = new THREE.Object3D();
    g.position.set(0.48, 1.0, z);
    frame.add(g);
    return g;
  };
  return { frame, seat: new THREE.Vector3(-0.25, 0.8, 0), pegs: [new THREE.Vector3(-0.1, 0.35, -0.2), new THREE.Vector3(-0.1, 0.35, 0.2)], grips: [grip(-0.33), grip(0.33)], tuck: 0.25, scale: 1, head: new THREE.Vector3() };
}
const rides = [seat(0), seat(0)];

/** Both arms up over the head: the hardest a jacket is pulled. */
function armsUp(p: RealPerson, up: number): void {
  p.root.updateMatrixWorld(true);
  for (const s of [-1, 1]) {
    const bone = p.root.getObjectByName(`Bip01_${s < 0 ? 'L' : 'R'}_UpperArm`)!;
    const elbow = p.root.getObjectByName(`Bip01_${s < 0 ? 'L' : 'R'}_Forearm`)!;
    const from = elbow.getWorldPosition(new THREE.Vector3()).sub(bone.getWorldPosition(new THREE.Vector3())).normalize();
    const out = Math.sign(bone.getWorldPosition(new THREE.Vector3()).x - p.root.position.x);
    const to = new THREE.Vector3(out * Math.cos(up), Math.sin(up), 0.1).normalize();
    const turned = new THREE.Quaternion().setFromUnitVectors(from, to).multiply(bone.getWorldQuaternion(new THREE.Quaternion()));
    bone.quaternion.copy(bone.parent!.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(turned));
    bone.updateMatrixWorld(true);
  }
}

const SPEED: Record<Pose, number> = { idle: 0, walk: 1.3, run: 3.4, talk: 0, arms: 0, bike: 0 };
let last = performance.now(),
  frames = 0,
  fpsAt = last,
  clock = 0;
let size = '';
function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  clock += dt;
  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  if (size !== `${w} ${h}`) {
    size = `${w} ${h}`;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    look();
  }
  people.tick();
  cands.forEach((c, i) => {
    if (!bodies[i] && people.ready) bodies[i] = people.make(c.body);
    const p = bodies[i];
    if (!p) return;
    if (i === 0) c.wears = wears;
    c.m.x = both ? (i ? -APART : APART) : 0;
    c.m.speed = SPEED[pose];
    c.m.talking = pose === 'talk';
    rides[i]!.frame.position.x = c.m.x;
    rides[i]!.frame.updateMatrixWorld(true);
    c.m.ride = pose === 'bike' ? rides[i]! : null;
    people.pose(p, c, dt);
    if (pose === 'arms') armsUp(p, asked.has('still') ? 1.2 : Math.sin(clock * 1.2) * 1.2);
    if (i) p.root.visible = both;
  });
  controls.autoRotate = turning;
  controls.update(dt);
  renderer.render(scene, camera);
  frames++;
  if (now - fpsAt > 1000) {
    let tris = 0;
    bodies[0]?.root.traverse((o) => {
      const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
      if (g?.getAttribute('lay')) tris += g.getIndex()!.count / 3;
    });
    $('fps').textContent = `${Math.round((frames * 1000) / (now - fpsAt))} fps · ${T.numbers(tris)}`;
    frames = 0;
    fpsAt = now;
  }
  requestAnimationFrame(frame);
}
bodies = [null, null];
refresh();
requestAnimationFrame(frame);
