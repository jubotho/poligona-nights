import * as THREE from 'three';
import type { Slot } from '../../game/Slot';
import { UI } from '../hud/kit';
import { S } from './util';
import { shownHeight } from '../../entities/flight';
import { PLANE_GROUND } from './planeModel';
import type { Stand } from './util';

/** How far a name can be read, metres; how tall it stands on screen (a share of the view's height). */
const READ_METRES = 450;
const SCREEN_HEIGHT = 0.035;

interface Tag {
  sprite: THREE.Sprite;
  name: string;
  aspect: number;
}

function paint(name: string): { tex: THREE.CanvasTexture; aspect: number } {
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d')!;
  const font = `700 44px ${UI}`;
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(name).width) + 44;
  c.width = w;
  c.height = 64;
  ctx.font = font;
  ctx.fillStyle = 'rgba(8,10,18,0.62)';
  ctx.beginPath();
  ctx.roundRect(0, 0, w, 64, 20);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, w / 2, 34);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return { tex, aspect: w / 64 };
}

/**
 * The names of the other players in the shared world, floating over their hero, or over
 * their car while they drive. Always the same size on screen and seen through walls, so a
 * friend can be found; the viewer's own name is not drawn.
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
      let tag = this.tags.get(s);
      if (!tag || tag.name !== s.name) {
        if (tag) this.drop(tag);
        const { tex, aspect } = paint(s.name);
        const mat = new THREE.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false, sizeAttenuation: false, transparent: true });
        tag = { sprite: new THREE.Sprite(mat), name: s.name, aspect };
        tag.sprite.renderOrder = 10;
        tag.sprite.scale.set(SCREEN_HEIGHT * aspect, SCREEN_HEIGHT, 1);
        this.tags.set(s, tag);
        this.group.add(tag.sprite);
      }
      const p = s.player;
      const v = p.vehicle;
      const x = v ? v.rx(alpha) : p.rx(alpha),
        y = v ? v.ry(alpha) : p.ry(alpha);
      const far = Math.hypot(x - f.x, y - f.y) * S > READ_METRES;
      tag.sprite.visible = !far && p.indoor === space;
      if (!tag.sprite.visible) continue;
      // in a car: the driver's name over it, those riding along stacked above
      const seat = v && v.driverSlot !== s.id ? 1 + me.g.inCar(v).filter((o) => o.id !== v.driverSlot && o.id < s.id).length : 0;
      // a plane full of friends shows its pilot's name only
      if (v?.def.plane && seat > 0) {
        tag.sprite.visible = false;
        continue;
      }
      const over = v ? (v.def.style.height ?? 1.4) + 0.8 + seat * 0.45 : 2.2 + p.rz(alpha) * S;
      // a plane's over the ground it is drawn over, as high as it is drawn
      const ground = stand(p, x * S, y * S);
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
