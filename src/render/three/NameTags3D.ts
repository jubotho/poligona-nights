import * as THREE from 'three';
import { FOOD_BY_ID } from '../../data/food';
import { FREEZE_TAG } from '../../data/frost';
import type { Slot } from '../../game/Slot';
import { titleName } from '../../game/Titles';
import { UI } from '../hud/kit';
import { S } from './util';
import { shownHeight } from '../../entities/flight';
import { PLANE_GROUND } from './planeModel';
import type { Stand } from './util';

/** How far a name can be read, metres; how tall it stands on screen (a share of the view's height). */
const READ_METRES = 450;
const SCREEN_HEIGHT = 0.035;

/** A title's line under the name, as tall as a share of the name's (64 px a line). */
const TITLE_LINE = 40;
const GOLD = '#ffd34d';
/** The line over the name with what they have just eaten. */
const ATE = '#8df09a';

interface Tag {
  sprite: THREE.Sprite;
  /** What it was painted with: the name, and the title under it (an achievement's id). */
  name: string;
  title: string;
  ate: string;
  /** Its height, a share of a name alone. */
  tall: number;
  /** Where in it the name's middle is, from the bottom (0..1). */
  middle: number;
}

/** The name, under it in gold the title the player goes by, and over it for a moment what they have just eaten. */
function paint(name: string, title: string, ate: string, color = '#ffffff'): { tex: THREE.CanvasTexture; aspect: number; tall: number; middle: number } {
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d')!;
  const font = `700 44px ${UI}`,
    small = `italic 600 28px ${UI}`,
    bite = `700 32px ${UI}`;
  ctx.font = font;
  let w = ctx.measureText(name).width;
  if (title) {
    ctx.font = small;
    w = Math.max(w, ctx.measureText(title).width);
  }
  if (ate) {
    ctx.font = bite;
    w = Math.max(w, ctx.measureText(ate).width);
  }
  w = Math.ceil(w) + 44;
  const top = ate ? TITLE_LINE : 0;
  const h = top + 64 + (title ? TITLE_LINE : 0);
  c.width = w;
  c.height = h;
  ctx.fillStyle = 'rgba(8,10,18,0.62)';
  ctx.beginPath();
  ctx.roundRect(0, 0, w, h, 20);
  ctx.fill();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.fillText(name, w / 2, top + 34);
  if (ate) {
    ctx.font = bite;
    ctx.fillStyle = ATE;
    ctx.fillText(ate, w / 2, top / 2 + 6);
  }
  if (title) {
    ctx.font = small;
    ctx.fillStyle = GOLD;
    ctx.fillText(title, w / 2, top + 64 + TITLE_LINE / 2 - 6);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return { tex, aspect: w / h, tall: h / 64, middle: 1 - (top + 32) / h };
}

/**
 * The names of the other players in the shared world, floating over their hero, or over
 * their car while they drive, over it for a few seconds what they ate, each with the title they go by under it (`slot.title`: an
 * achievement's name; one riding along shows none, it would hang over the driver's name).
 * Always the same size on screen and seen through walls, so a friend can be found; the
 * viewer's own name is not drawn.
 */
export class NameTags3D {
  readonly group = new THREE.Group();
  private tags = new Map<Slot, Tag>();

  sync(me: Slot, alpha: number, space: string, stand: Stand): void {
    const seen = new Set<Slot>();
    const f = me.focus();
    for (const s of me.g.slots) {
      if (s === me || !s.name) continue;
      seen.add(s);
      const p = s.player;
      const v = p.vehicle;
      // in a car: the driver's name over it, those riding along stacked above
      const seat = v && v.driverSlot !== s.id ? 1 + me.g.inCar(v).filter((o) => o.id !== v.driverSlot && o.id < s.id).length : 0;
      const title = seat ? '' : s.title;
      const ate = FOOD_BY_ID.get(s.eating.told)?.did ?? '';
      let tag = this.tags.get(s);
      // one who plays with ice: a snowflake before the name; in freeze tag, the team's colour
      const shown = (s.icePlay ? '❄ ' : '') + s.name + (s.tagTeam ? `#${s.tagTeam}` : '');
      if (!tag || tag.name !== shown || tag.title !== title || tag.ate !== ate) {
        if (tag) this.drop(tag);
        const { tex, aspect, tall, middle } = paint((s.icePlay ? '❄ ' : '') + s.name, titleName(me.g.achievements, title), ate, s.tagTeam ? FREEZE_TAG.colors[s.tagTeam - 1] : '#ffffff');
        const mat = new THREE.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false, sizeAttenuation: false, transparent: true });
        tag = { sprite: new THREE.Sprite(mat), name: shown, title, ate, tall, middle };
        tag.sprite.renderOrder = 10;
        tag.sprite.scale.set(SCREEN_HEIGHT * tall * aspect, SCREEN_HEIGHT * tall, 1);
        // the name stays where it was: a title hangs under it, what they ate stands over it
        tag.sprite.center.set(0.5, middle);
        this.tags.set(s, tag);
        this.group.add(tag.sprite);
      }
      const x = v ? v.rx(alpha) : p.rx(alpha),
        y = v ? v.ry(alpha) : p.ry(alpha);
      const far = Math.hypot(x - f.x, y - f.y) * S > READ_METRES;
      tag.sprite.visible = !far && p.indoor === space;
      if (!tag.sprite.visible) continue;
      // a plane full of friends shows its pilot's name only
      if (v?.def.plane && seat > 0) {
        tag.sprite.visible = false;
        continue;
      }
      const over = v ? (v.def.style.height ?? 1.4) + 0.8 + seat * 0.45 : 2.2 + p.rz(alpha) * S;
      // a plane's over the ground it is drawn over, as high as it is drawn
      const ground = stand(p);
      const base = v?.flight ? (PLANE_GROUND.get(v) ?? ground(x * S, y * S)) + shownHeight(v, alpha) * S : ground(x * S, y * S);
      tag.sprite.position.set(x * S, base + over, y * S);
    }
    for (const [s, tag] of this.tags) {
      if (seen.has(s)) continue;
      this.drop(tag);
      this.tags.delete(s);
    }
  }

  private drop(tag: Tag): void {
    this.group.remove(tag.sprite);
    tag.sprite.material.map?.dispose();
    tag.sprite.material.dispose();
  }
}
