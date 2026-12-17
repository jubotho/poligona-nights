import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TOUCH_FIRST } from '../core/Device';
import { PEOPLE_MODELS, REAL_PEOPLE } from '../data/people';
import { TEXT } from '../data/text';
import type { BodyId } from '../data/people';
import { buildPerson, posePerson } from './three/personModel';
import type { PersonView } from './three/personModel';
import { RealPeople } from './three/RealPeople';
import type { Candidate, RealPerson } from './three/RealPeople';
import { S } from './three/util';

/**
 * The people lab (peoplelab.html): every real body standing, walking, running and
 * talking side by side, driven by the very code the game uses (RealPeople.pose), on a
 * floor that moves at their speed so sliding feet show, next to today's box people.
 * Notes typed under each body are kept in this browser and copied out with one button.
 */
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
const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 200);
const controls = new OrbitControls(camera, canvas);

const ids = Object.keys(PEOPLE_MODELS.bodies) as BodyId[];
const GAP = 1.6;
const mid = ((ids.length - 1) * GAP) / 2;
camera.position.set(mid, 1.6, 6.5);
controls.target.set(mid, 1.0, 0);
controls.update();

// a floor of metre squares that slides under their feet at their speed
const tile = document.createElement('canvas');
tile.width = tile.height = 128;
const tc = tile.getContext('2d')!;
tc.fillStyle = '#7a7f74';
tc.fillRect(0, 0, 128, 128);
tc.strokeStyle = '#5b6057';
tc.lineWidth = 4;
tc.strokeRect(0, 0, 128, 128);
const floorTex = new THREE.CanvasTexture(tile);
floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping;
floorTex.repeat.set(60, 60);
floorTex.colorSpace = THREE.SRGBColorSpace;
const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: floorTex }));
scene.add(floor);

const people = new RealPeople(TOUCH_FIRST, ids);
scene.add(people.group);

// ---- what they do
type Mode = 'idle' | 'walk' | 'run' | 'talk';
let mode: Mode = 'walk';
let speed = 1.3;
let facing: 'side' | 'front' = 'side';
let boxes = true;
const speedInput = $('speed') as HTMLInputElement;
const speedLabel = $('speedLabel');
const SPEEDS: Record<Mode, number> = { idle: 0, walk: 1.3, run: 3.6, talk: 0 };
const LABELS: Record<Mode, string> = TEXT.peopleLab.gaits;
const T = TEXT.peopleLab;

const button = (parent: HTMLElement, label: string, onClick: (b: HTMLButtonElement) => void): HTMLButtonElement => {
  const b = document.createElement('button');
  b.textContent = label;
  b.onclick = () => onClick(b);
  parent.appendChild(b);
  return b;
};
const modeButtons = new Map<Mode, HTMLButtonElement>();
const showSpeed = (): void => {
  speedInput.value = String(speed);
  speedLabel.textContent = T.speed(speed);
  for (const [m, b] of modeButtons) b.classList.toggle('on', m === mode);
};
for (const m of Object.keys(LABELS) as Mode[])
  modeButtons.set(
    m,
    button($('gaits'), LABELS[m], () => {
      mode = m;
      speed = SPEEDS[m];
      showSpeed();
    }),
  );
speedInput.oninput = (): void => {
  speed = Number(speedInput.value);
  mode = speed < REAL_PEOPLE.still ? 'idle' : speed < REAL_PEOPLE.runFrom ? 'walk' : 'run';
  showSpeed();
};
button($('toggles'), T.likeHero, () => {
  speed = 3.4;
  mode = 'run';
  showSpeed();
});
button($('toggles'), T.faceUs, (b) => {
  facing = facing === 'side' ? 'front' : 'side';
  b.textContent = facing === 'side' ? T.faceUs : T.profile;
});
button($('toggles'), T.hideBoxes, (b) => {
  boxes = !boxes;
  b.textContent = boxes ? T.hideBoxes : T.showBoxes;
  for (const v of boxViews) v.group.visible = boxes;
});
showSpeed();

// ---- today's box people behind them, for comparison
const boxViews: PersonView[] = ids.map((_, i) => {
  const v = buildPerson({ shirt: ['#3b5b8c', '#b8452c', '#2d2d2d', '#d98bb0'][i % 4]!, pants: '#33373d', skin: '#d9a882', hair: '#3a2a20', hat: 'none', hatColor: '#000', build: 1 });
  scene.add(v.group);
  return v;
});

// ---- the cards: numbers and notes
const NOTES = 'peoplelab.notes';
const notes: Record<string, string> = JSON.parse(localStorage.getItem(NOTES) ?? '{}') as Record<string, string>;
const save = (): void => localStorage.setItem(NOTES, JSON.stringify(notes));
const kb = (b: number): string => `${Math.round(b / 1024)} KB`;
for (const id of ids) {
  const m = PEOPLE_MODELS.bodies[id];
  const card = document.createElement('div');
  card.className = 'card';
  card.innerHTML = `<b></b><div class="nums"></div>`;
  card.querySelector('b')!.textContent = REAL_PEOPLE.labels[id];
  card.querySelector('.nums')!.textContent =
    T.numbers(m.triangles, m.bones, m.height, kb(m.bytes.glb), kb(m.bytes.atlas.computer), kb(m.bytes.atlas.phone));
  const ta = document.createElement('textarea');
  ta.placeholder = T.note;
  ta.value = notes[id] ?? '';
  ta.oninput = (): void => {
    notes[id] = ta.value;
    save();
  };
  card.appendChild(ta);
  $('cards').appendChild(card);
}
const all = $('note-all') as HTMLTextAreaElement;
all.value = notes['*'] ?? '';
all.oninput = (): void => {
  notes['*'] = all.value;
  save();
};
$('copy').onclick = async (): Promise<void> => {
  const lines = [T.notesTitle, ...ids.filter((id) => notes[id]?.trim()).map((id) => `- ${REAL_PEOPLE.labels[id]} (${id}): ${notes[id]!.trim()}`)];
  if (notes['*']?.trim()) lines.push(`- ${T.all}: ${notes['*'].trim()}`);
  const text = lines.join('\n');
  try {
    await navigator.clipboard.writeText(text);
    $('copied').textContent = T.copied;
  } catch {
    all.value = text;
    $('copied').textContent = T.notCopied;
  }
};

// ---- the loop
const views: (RealPerson | null)[] = [];
const cands: Candidate[] = ids.map((id, i) => ({
  key: {},
  body: id,
  dist: 6,
  real: true,
  m: { x: i * GAP, y: 0, z: 0, angle: 0, speed: 0, talking: false, air: false, indoor: false },
}));
let last = performance.now();
let walked = 0;
let frames = 0,
  fpsAt = last;
function resize(): void {
  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  if (canvas.width !== Math.floor(w * renderer.getPixelRatio()) || canvas.height !== Math.floor(h * renderer.getPixelRatio())) {
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    // far enough back that the whole row fits across, a narrow phone screen too
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect;
    const away = camera.position.clone().sub(controls.target);
    away.setLength(Math.max(6.5, (mid + 1.2) / half));
    camera.position.copy(controls.target).add(away);
  }
}
function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  resize();
  const angle = facing === 'side' ? 0 : Math.PI / 2;
  const v = mode === 'talk' || mode === 'idle' ? 0 : speed;
  // the floor goes back under them as fast as they go forward
  walked += v * dt;
  if (facing === 'side') floorTex.offset.set(-walked % 1, 0);
  else floorTex.offset.set(0, walked % 1);
  ids.forEach((id, i) => {
    if (!views[i]) views[i] = people.make(id);
    const p = views[i];
    const c = cands[i]!;
    c.m.speed = v;
    c.m.angle = angle;
    c.m.talking = mode === 'talk';
    if (p) people.pose(p, c, dt);
    const b = boxViews[i]!;
    b.legL.parent!.userData.phase = ((b.legL.parent!.userData.phase as number | undefined) ?? 0) + dt * v * 1.9;
    posePerson(b, (i * GAP) / S, -2.2 / S, angle, { walkPhase: b.legL.parent!.userData.phase as number, moving: v > 0.1, lying: false, air: false });
  });
  controls.update();
  renderer.render(scene, camera);
  frames++;
  if (now - fpsAt > 1000) {
    $('fps').textContent = `${Math.round((frames * 1000) / (now - fpsAt))} fps · ${renderer.info.render.calls} draw calls`;
    frames = 0;
    fpsAt = now;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
