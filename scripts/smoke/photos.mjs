import jpeg from 'jpeg-js';
import { readFileSync } from 'node:fs';

/**
 * A JPEG's size, how much its pixels differ (a blank picture: almost not at all), and, drawn
 * in `tiles` × `tiles` tiles, whether it breaks along their edges: across each edge pixels may
 * differ no more than across the lines beside it (a tile lighter, darker or blended otherwise
 * than its neighbour shows up there; on the flat ground and fog of `?google=off` it stands out).
 */
export function picture(bytes, tiles = 1) {
  const img = jpeg.decode(bytes, { useTArray: true, maxMemoryUsageInMB: 2048 });
  const { width: W, height: H, data: d } = img;
  let n = 0, sum = 0, sq = 0;
  for (let i = 0; i < d.length; i += 4 * 101) {
    const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    sum += l;
    sq += l * l;
    n++;
  }
  const mean = sum / n;
  const L = (x, y) => { const i = (y * W + x) * 4; return 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; };
  // how much a line differs from the one before it: the mean without its largest tenth, which is what stands in
  // the picture (a lamp post whose edge falls on that very line is no seam; a seam runs the whole length)
  const calm = (diffs) => { diffs.sort((a, b) => a - b); const k = Math.floor(diffs.length * 0.9); return diffs.slice(0, k).reduce((s, v) => s + v, 0) / k; };
  const across = {
    x: (x) => { const out = []; for (let y = 0; y < H; y += 2) out.push(Math.abs(L(x, y) - L(x - 1, y))); return calm(out); },
    y: (y) => { const out = []; for (let x = 0; x < W; x += 2) out.push(Math.abs(L(x, y) - L(x, y - 1))); return calm(out); },
  };
  const seams = [];
  for (const [axis, size] of [['x', W], ['y', H]]) {
    for (let k = 1; k < tiles; k++) {
      const at = Math.round((k * size) / tiles);
      let beside = 0;
      for (let o = 2; o <= 12; o++) beside = Math.max(beside, across[axis](at - o), across[axis](at + o));
      const edge = across[axis](at);
      if (edge > beside * 2 + 0.3) seams.push(`${axis}=${at}: ${edge.toFixed(2)} (beside ${beside.toFixed(2)})`);
    }
  }
  return { w: W, h: H, mean: +mean.toFixed(1), spread: +Math.sqrt(sq / n - mean * mean).toFixed(1), seams };
}

/** Where the camera is (from the hero or their car) and looks, and the view the player picked: photo mode must give them back as they were. */
export function viewOf() {
  const me = window.__me, c = window.__renderer.scene.camera, p = me.player, f = me.focus();
  const d = c.getWorldDirection(c.position.clone());
  return { id: me.views.current.id, yaw: p.lookYaw, pitch: p.lookPitch, x: c.position.x - f.x / 14, y: c.position.y, z: c.position.z - f.y / 14, dx: d.x, dy: d.y, dz: d.z, fov: c.fov };
}
export function sameView(a, b) {
  return a.id === b.id && Math.abs(a.yaw - b.yaw) < 0.01 && Math.abs(a.pitch - b.pitch) < 0.01 && a.fov === b.fov && Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 0.1 && Math.hypot(a.dx - b.dx, a.dy - b.dy, a.dz - b.dz) < 0.02;
}

/** Of the last picture taken: what it is, what became of it, and whether the album holds it (a page function). */
export function taken() {
  const l = window.__renderer.photos.last, me = window.__me;
  return l && { id: l.id, w: l.w, h: l.h, tiles: l.tiles, drawMs: Math.round(l.drawMs), encodeMs: Math.round(l.encodeMs), fate: l.fate, kept: me.album.pictures.find((p) => p.id === l.id)?.state ?? '', open: me.photo.open };
}
/** The last picture taken is in the album, and the mode was left by itself (a page function to wait on). */
export function inAlbum() {
  const l = window.__renderer.photos.last, me = window.__me;
  return !me.photo.open && !!l && me.album.pictures.some((p) => p.id === l.id && p.state === 'kept');
}

/** Photo mode on a computer: the main page, on foot in third person. */
export async function photoChecks({ page, game, until, drawn, play, check, shot, outDir }) {
  await play(400);
  const before = await game(viewOf);
  await page.keyboard.press('c');
  await until(() => window.__me.photo.open);
  await play(400);
  const opened = await game(() => ({ open: window.__me.photo.open, halted: window.__me.halted, minimap: window.__me.ui.minimapRect, buttons: window.__me.ui.buttons.map((b) => b.id).join() }));
  check('C opens photo mode: the HUD gives way to a shutter and ✕, the player is out of the action', opened.open && opened.halted && !opened.minimap && opened.buttons === 'shutter,close_photo', JSON.stringify(opened));
  // a drag turns the camera round the hero; the wheel takes it further
  const o0 = await game(() => ({ yaw: window.__me.photo.yaw, dist: window.__me.photo.dist, x: window.__renderer.scene.camera.position.x, z: window.__renderer.scene.camera.position.z }));
  await page.mouse.move(400, 300);
  await page.mouse.down();
  await play(250);
  for (let i = 1; i <= 8; i++) {
    await page.mouse.move(400 + i * 30, 300 - i * 4);
    await play(60);
  }
  await play(250);
  await page.mouse.up();
  await page.mouse.wheel(0, 300);
  await until((d) => window.__me.photo.dist > d * 1.1, 5000, o0.dist);
  await play(400);
  const o1 = await game(() => ({ yaw: window.__me.photo.yaw, dist: window.__me.photo.dist, x: window.__renderer.scene.camera.position.x, z: window.__renderer.scene.camera.position.z }));
  check('photo mode: a drag turns the camera round the hero, the wheel takes it further', o1.yaw - o0.yaw > 0.5 && o1.dist > o0.dist * 1.1 && Math.hypot(o1.x - o0.x, o1.z - o0.z) > 1, `${(o1.yaw - o0.yaw).toFixed(2)} rad, ${o0.dist.toFixed(1)} → ${o1.dist.toFixed(1)} m`);
  await shot('11-photo-mode');
  // Space: the picture is seen flying to the album, and the mode leaves by itself: the view is back as it was
  await page.keyboard.press('Space');
  await drawn(() => window.__renderer.photos.last !== null, 60000);
  await shot('11-photo-taken');
  await drawn(inAlbum, 90000);
  await play(500);
  const last = await game(taken);
  const after = await game(viewOf);
  check('photo mode: Space takes the picture into the album and leaves by itself, the view back as it was', last?.fate === 'album' && last.kept === 'kept' && !last.open && sameView(before, after), JSON.stringify({ last, before, after }));
  // Esc leaves it with no picture taken
  await page.keyboard.press('c');
  await until(() => window.__me.photo.open);
  await page.keyboard.press('Escape');
  await until(() => !window.__me.photo.open);
  check('Esc leaves photo mode', !(await game(() => window.__me.photo.open)));
  await albumChecks({ page, game, until, drawn, play, check, shot, outDir }, last);
}

/** The album, from the pause screen: the picture just taken is there, opens, is saved as a file, and is taken away by ИЗТРИЙ pressed twice. */
async function albumChecks({ page, game, until, drawn, play, check, shot, outDir }, last) {
  const click = async (id) => {
    await until((id) => window.__me.ui.buttons.some((b) => b.id === id), 10000, id);
    const b = await game((id) => window.__me.ui.buttons.find((b) => b.id === id)?.rect, id);
    if (b) await page.mouse.click(b.x + b.w / 2, b.y + b.h / 2);
  };
  await page.keyboard.press('Escape');
  await until(() => window.__me.state === 'paused');
  await click('album');
  await drawn(() => window.__me.page.open === 'album' && window.__me.album.state === 'here');
  await play(500);
  await shot('11d-album');
  await click(`picture:${last?.id}`);
  await until(() => window.__me.album.open !== '');
  await play(500);
  await shot('11e-album-picture');
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }).catch(() => null), click('picture_save')]);
  const name = download?.suggestedFilename() ?? '';
  if (download) await download.saveAs(`${outDir}/11-photo.jpg`);
  const file = download ? picture(readFileSync(`${outDir}/11-photo.jpg`), last?.tiles) : null;
  check(
    'the album: the picture opens and is saved as a file, sharper than the screen (3× its pixels a side), not blank',
    /^poligona-\d{4}-\d\d-\d\d-\d{6}\.jpg$/.test(name) && !!file && file.w === last?.w && file.h === last?.h && file.w > 3830 && file.w <= 3840 && Math.abs(file.w / file.h - 1280 / 800) < 0.01 && file.spread > 6,
    `${name} ${JSON.stringify(file)}`,
  );
  check('photo mode: the picture is drawn in tiles, and is seamless along their edges', last?.tiles > 1 && !!file && file.seams.length === 0, `${last?.tiles}×${last?.tiles} tiles ${file?.seams.join('; ') ?? ''}`);
  await click('picture_remove');
  await until(() => window.__me.album.sure);
  const asked = await game(() => window.__me.album.pictures.length);
  await click('picture_remove');
  await drawn((n) => window.__me.album.pictures.length < n, 10000, asked);
  const left = await game((id) => window.__me.album.pictures.some((p) => p.id === id), last?.id ?? '');
  check('the album: ИЗТРИЙ asks once more, then takes the picture away', asked > 0 && !left, `${asked} pictures before`);
  await click('page_back');
  await until(() => !window.__me.page.open);
  await page.keyboard.press('Escape');
  await until(() => window.__me.state === 'playing');
}

/**
 * Puts the hero on foot `metres` before Димитър Списаревски's monument (in the district), on a
 * side the camera sees it from with no wall between, facing it (a page function: its game alone).
 */
export function beforeMonument(metres) {
  const g = window.__game, me = window.__me, M = 14, w = g.world;
  const m = [...g.sights.byId.values()].find((s) => s.kind === 'monument' && s.name === 'Димитър Списаревски');
  if (!m) return null;
  const at = (a, d) => ({ x: m.x - Math.cos(a) * d * M, y: m.y - Math.sin(a) * d * M });
  const open = (a, d) => !w.isInsideBuilding(at(a, d).x, at(a, d).y);
  const clear = (a) => open(a, 10) && open(a, 6) && !w.raycast(at(a, 10).x, at(a, 10).y, m.x, m.y);
  const yaw = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => (i * Math.PI) / 4).find(clear);
  if (yaw === undefined) return null;
  if (me.player.vehicle) me.vehicleUse.leave(true);
  me.wanted.clear();
  const d = [metres, 20, 12, 6].find((d) => d <= metres && open(yaw, d)) ?? 6;
  const p = at(yaw, d);
  me.player.place(p.x, p.y, yaw);
  me.player.lookYaw = yaw;
  me.player.lookPitch = 0.08;
  return { id: m.id, yaw, d, seen: (me.stats.seen.monument ?? []).includes(m.id) };
}

/** Of the card a photographed monument opened: what it says, and whether photo mode gave way to it. */
export function monumentCard() {
  const d = window.__me.dialog;
  const c = d.node?.card;
  return c ? { title: c.title, kind: c.kind, from: c.from, text: d.node.text.slice(0, 80), photo: window.__me.photo.open } : null;
}

/** Димитър Списаревски's monument: the red column over it, the notice near it, a picture of it, its card, ОК. */
export async function monumentChecks({ page, game, until, drawn, play, check, shot, outDir }) {
  const far = await game(beforeMonument, 30);
  await play(900);
  const column = await game(() => window.__renderer.scene.sightMarks.mesh.count);
  await shot('11b-monument-column');
  check('a red column stands over a monument not yet photographed', !!far && !far.seen && column > 0, JSON.stringify({ far, column }));
  const near = await game(beforeMonument, 6);
  await until(() => window.__me.sightHint.now()?.name === 'Димитър Списаревски', 5000);
  await play(300);
  await shot('11b-monument-prompt');
  const urged = await game(() => window.__me.sightHint.now()?.name === 'Димитър Списаревски');
  // C, the camera turned to it, Space: the picture (into the album), the monument found, its card
  await page.keyboard.press('c');
  await until(() => window.__me.photo.open);
  await game((yaw) => {
    window.__me.photo.yaw = yaw;
    window.__me.photo.pitch = -0.15;
  }, near?.yaw ?? 0);
  await play(400);
  const framed = await game(() => window.__me.sightHint.now()?.framed === true);
  await shot('11b-monument-framed');
  const had = await game(() => window.__renderer.photos.last?.id ?? '');
  await page.keyboard.press('Space');
  await until(() => !!window.__me.dialog.node?.card, 90000);
  await until(() => !window.__me.photo.open, 3000);
  await page.keyboard.press('Space');
  await until(() => window.__me.dialog.awaitingChoice, 15000);
  const card = await game(monumentCard);
  await shot('11c-monument-card');
  await page.keyboard.press('1');
  await until(() => !window.__me.dialog.active);
  await drawn(inAlbum, 60000);
  const last = await game(taken);
  const after = await game((id) => ({ seen: (window.__me.stats.seen.monument ?? []).includes(id), talking: window.__me.dialog.active, count: window.__renderer.scene.sightMarks.mesh.count }), near?.id ?? '');
  check(
    'a monument: near it the player is told to photograph it, photo mode says it is in the picture; its picture finds it and opens its card (who it is for), ОК closes it',
    !!near && urged && framed && !!last && last.id !== had && last.kept === 'kept' && card?.title === 'Димитър Списаревски' && /Списаревски \(1916/.test(card.text) && !card.photo && after.seen && !after.talking,
    JSON.stringify({ near, urged, framed, last, card, after }),
  );
}
