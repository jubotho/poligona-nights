import { openTo } from '../../entities/ownership';
import { TEXT } from '../../data/text';
import { TAU } from '../../core/math';
import { JOB_MARK } from '../../data/jobs';
import { PLAYER_MARKS } from '../../data/net';
import { TOUCH } from '../../data/phone';
import type { AABB } from '../../core/math';
import { WORLD_CONFIG } from '../../data/world';
import type { Slot } from '../../game/Slot';
import { unproject } from '../../world/GeoProjection';
import type { MapLayer } from './MapLayer';
import { UI, MONO, PINK, CYAN, AMBER, rr } from './kit';
import type { HudKit } from './kit';

/** The minimap in the top-left corner: photo map, route, blips, street name. */
export class Minimap {
  constructor(
    private readonly k: HudKit,
    private readonly map: MapLayer,
  ) {}

  minimap(c: CanvasRenderingContext2D, me: Slot): void {
    const u = this.k.u;
    const S = Math.round(188 * u * (this.k.touch ? TOUCH.minimap : 1)),
      x0 = 16 + this.k.inset.l,
      y0 = 16 + this.k.inset.t;
    // the street plate below: on a computer with the GPS position as a third line
    const plateH = (this.k.touch ? 40 : 54) * u;
    // the minimap and its street plate below (a tap opens the map on a phone)
    me.ui.minimapRect = { x: x0, y: y0, w: S, h: S + 8 + plateH };
    const f = me.focus();
    const ms = 0.06 * u;
    const half = S / 2 / ms;
    const view: AABB = { minX: f.x - half, minY: f.y - half, maxX: f.x + half, maxY: f.y + half };
    c.save();
    rr(c, x0, y0, S, S, 10);
    c.clip();
    c.fillStyle = '#0a0f1c';
    c.fillRect(x0, y0, S, S);
    c.save();
    c.translate(x0 + S / 2, y0 + S / 2);
    c.scale(ms, ms);
    c.translate(-f.x, -f.y);
    this.map.draw(c, view, ms, false);
    if (me.gps.path.length > 1) {
      c.strokeStyle = PINK;
      c.lineWidth = 3.2 / ms;
      c.lineJoin = 'round';
      c.lineCap = 'round';
      c.globalAlpha = 0.9;
      c.beginPath();
      c.moveTo(me.gps.path[0]!.x, me.gps.path[0]!.y);
      for (let i = 1; i < me.gps.path.length; i++) c.lineTo(me.gps.path[i]!.x, me.gps.path[i]!.y);
      c.stroke();
      c.globalAlpha = 1;
    }
    c.restore();

    const cx = x0 + S / 2,
      cy = y0 + S / 2;
    /** World → minimap px; far points are pinned to the rim. */
    const at = (wx: number, wy: number, pin: boolean): { x: number; y: number; in: boolean } => {
      let dx = (wx - f.x) * ms,
        dy = (wy - f.y) * ms;
      const lim = S / 2 - 9;
      const inside = Math.abs(dx) <= lim && Math.abs(dy) <= lim;
      if (!inside && pin) {
        const k = lim / Math.max(Math.abs(dx), Math.abs(dy));
        dx *= k;
        dy *= k;
      }
      return { x: cx + dx, y: cy + dy, in: inside };
    };
    const dot = (wx: number, wy: number, r: number, color: string, pin = false): void => {
      const p = at(wx, wy, pin);
      if (!p.in && !pin) return;
      c.fillStyle = 'rgba(0,0,0,0.7)';
      c.beginPath();
      c.arc(p.x, p.y, r + 1.2, 0, TAU);
      c.fill();
      c.fillStyle = color;
      c.beginPath();
      c.arc(p.x, p.y, r, 0, TAU);
      c.fill();
    };
    for (const pk of me.g.pickups) if (pk.active && !pk.def.hidden && openTo(pk, me)) dot(pk.x, pk.y, 2.2, pk.def.color);
    // someone with a job for you (held at the rim when further away)
    for (const n of me.g.npcs) {
      if (n.hails === me.id && n.active && n.indoor === me.player.indoor) dot(n.x, n.y, 3.6 + Math.sin(this.k.t * 6) * 0.8, JOB_MARK.color, true);
    }
    for (const m of me.intel) dot(m.x, m.y, 3.4, AMBER, true);
    // places you can walk into: always on the minimap, held at its edge when further away; a chain's many branches only within it
    for (const r of me.g.rooms.list) {
      const d = at(r.outside.x, r.outside.y, !r.def.chain);
      if (r.def.chain && !d.in) continue;
      this.k.placeIcon(c, d.x, d.y, d.in ? 1 : 0.7, r.def);
      // a chain's emblem names it; a place of its own is named under its sign
      if (d.in && !r.def.chain) this.k.text(c, r.def.label, d.x, d.y + 17, `700 ${9 * u}px ${UI}`, '#ffffff', 'center');
    }
    for (const ph of me.g.payphones) {
      const available = me.quests.isAvailable(ph.questId);
      const ringing = me.interaction.rings.has(ph.id);
      this.k.phoneIcon(c, at(ph.x, ph.y, ringing), ringing, available, 1);
    }
    if (me.wanted.level > 0) {
      const blink = Math.floor(this.k.t * 5) % 2 === 0;
      for (const v of me.g.vehicles) if (v.brain?.faction === 'police' && !v.wreck) dot(v.x, v.y, 3.4, blink ? '#ff3b4e' : '#4d8dff');
      for (const n of me.g.npcs) if (n.active && n.type.faction === 'police') dot(n.x, n.y, 2.4, blink ? '#4d8dff' : '#ff3b4e');
    }
    for (const v of me.g.vehicles) if (v.brain?.faction === 'gang' && !v.wreck) dot(v.x, v.y, 3.2, '#ff4d5e');
    for (const o of me.gps.players()) dot(o.x, o.y, 3.4, PLAYER_MARKS.color, true);
    if (me.gps.waypoint) dot(me.gps.waypoint.x, me.gps.waypoint.y, 4, CYAN, true);
    const target = me.quests.marker();
    if (target) {
      const p = at(target.x, target.y, true);
      const pulse = 1 + Math.sin(this.k.t * 6) * 0.25;
      c.fillStyle = 'rgba(0,0,0,0.75)';
      c.beginPath();
      c.arc(p.x, p.y, 7.5, 0, TAU);
      c.fill();
      const job = !!me.quests.active && !me.quests.story(me.quests.active.def.id);
      c.fillStyle = job ? JOB_MARK.side : PINK;
      c.beginPath();
      c.moveTo(p.x, p.y - 6 * pulse);
      c.lineTo(p.x + 5 * pulse, p.y);
      c.lineTo(p.x, p.y + 6 * pulse);
      c.lineTo(p.x - 5 * pulse, p.y);
      c.closePath();
      c.fill();
    }
    // player arrow
    const heading = me.player.vehicle ? me.player.vehicle.angle : me.player.angle;
    c.save();
    c.translate(cx, cy);
    c.rotate(heading);
    c.fillStyle = '#ffffff';
    c.strokeStyle = '#05060c';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(8, 0);
    c.lineTo(-5.5, 5.5);
    c.lineTo(-2.5, 0);
    c.lineTo(-5.5, -5.5);
    c.closePath();
    c.stroke();
    c.fill();
    c.restore();
    c.restore();

    rr(c, x0, y0, S, S, 10);
    const hot = me.wanted.level > 0 && me.wanted.seen;
    c.strokeStyle = hot ? (Math.floor(this.k.t * 3.5) % 2 === 0 ? '#ff3b4e' : '#4d8dff') : 'rgba(255,255,255,0.22)';
    c.lineWidth = hot ? 3 : 2;
    c.stroke();
    this.k.text(c, TEXT.hud.north, cx, y0 + 15, `700 ${11 * u}px ${UI}`, 'rgba(255,255,255,0.7)', 'center');

    // street name plate: the real street you are on and its neighbourhood
    const py = y0 + S + 8;
    this.k.panel(c, x0, py, S, plateH, 'rgba(255,255,255,0.12)', 7);
    c.save();
    rr(c, x0, py, S, plateH, 7);
    c.clip();
    const district = me.g.world.districtAt(f.x, f.y) ?? WORLD_CONFIG.district;
    this.k.text(c, (me.gps.streetName || district).toUpperCase(), x0 + 10, py + 17 * u, `700 ${12.5 * u}px ${UI}`, '#ffffff');
    this.k.text(c, `${district} · ${WORLD_CONFIG.city}`, x0 + 10, py + 32 * u, `${10.5 * u}px ${UI}`, 'rgba(255,255,255,0.55)');
    if (!this.k.touch) {
      const ll = unproject(f.x, f.y);
      this.k.text(c, TEXT.hud.gps(ll.lat, ll.lon), x0 + 10, py + 46 * u, `600 ${9.5 * u}px ${MONO}`, CYAN);
    }
    c.restore();
  }
}
