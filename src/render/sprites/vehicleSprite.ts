import { M, shade, TAU } from '../../core/math';
import type { VehicleDef } from '../../data/vehicles';
import { makeCanvas } from '../three/util';
import { sideProfile } from '../vehicleShape';
import { rr, VEHICLE_FEATURES } from './vehicleFeatures';
import type { Dims } from './vehicleFeatures';

export const RES = 3; // sprite pixels per world px
export const PAD = 6; // world px of margin around the body (mirrors, spoilers, bars)

/** The body outline: rounded corners and a nose that tapers by the style's amount. */
function bodyPath(c: CanvasRenderingContext2D, def: VehicleDef, d: Dims, grow = 0): void {
  const hl = d.hl + grow,
    hw = d.hw + grow;
  const cr = def.style.corner * d.W,
    t = def.style.taper * d.W;
  c.beginPath();
  c.moveTo(-hl + cr, -hw);
  c.lineTo(hl - cr * 1.5, -hw + t);
  c.quadraticCurveTo(hl, -hw + t, hl, -hw + t + cr);
  c.lineTo(hl, hw - t - cr);
  c.quadraticCurveTo(hl, hw - t, hl - cr * 1.5, hw - t);
  c.lineTo(-hl + cr, hw);
  c.quadraticCurveTo(-hl, hw, -hl, hw - cr);
  c.lineTo(-hl, -hw + cr);
  c.quadraticCurveTo(-hl, -hw, -hl + cr, -hw);
  c.closePath();
}

/**
 * Paints a top-down sprite for a vehicle type in one colour (or as a burnt-out
 * wreck), at RES sprite pixels per world px with PAD of margin for mirrors and bars.
 */
export function paintVehicle(def: VehicleDef, color: string, wreck: boolean): HTMLCanvasElement {
  const L = def.length * M,
    W = def.width * M;
  // a real body shape places the windscreen, roof and rear window where they are on the car
  const marks = sideProfile(def)?.marks;
  const d: Dims = {
    L, W, hl: L / 2, hw: W / 2,
    c0: -L / 2 + (marks?.glassRear ?? def.style.cabinStart) * L,
    c1: -L / 2 + (marks?.cowl ?? def.style.cabinEnd) * L,
  };
  const cv = makeCanvas(Math.ceil((L + PAD * 2) * RES), Math.ceil((W + PAD * 2) * RES));
  const c = cv.getContext('2d')!;
  c.scale(RES, RES);
  c.translate(d.hl + PAD, d.hw + PAD);
  const base = wreck ? '#1f1c1a' : color;

  // body with a soft highlight along the centre line
  bodyPath(c, def, d);
  const g = c.createLinearGradient(0, -d.hw, 0, d.hw);
  g.addColorStop(0, shade(base, -0.3));
  g.addColorStop(0.22, base);
  g.addColorStop(0.5, shade(base, wreck ? 0.04 : 0.16));
  g.addColorStop(0.78, base);
  g.addColorStop(1, shade(base, -0.3));
  c.fillStyle = g;
  c.fill();
  c.save();
  bodyPath(c, def, d);
  c.clip();
  // nose and tail shading
  const e = c.createLinearGradient(-d.hl, 0, d.hl, 0);
  e.addColorStop(0, 'rgba(0,0,0,0.3)');
  e.addColorStop(0.12, 'rgba(0,0,0,0)');
  e.addColorStop(0.88, 'rgba(0,0,0,0)');
  e.addColorStop(1, 'rgba(0,0,0,0.22)');
  c.fillStyle = e;
  c.fillRect(-d.hl, -d.hw, L, W);
  if (!wreck) for (const f of def.features) if (VEHICLE_FEATURES[f]?.layer === 'under') VEHICLE_FEATURES[f]!.paint(c, def, d, color);
  // hood creases
  c.strokeStyle = 'rgba(0,0,0,0.2)';
  c.lineWidth = 0.6;
  c.beginPath();
  c.moveTo(d.c1 + 1, -d.hw * 0.62);
  c.lineTo(d.hl - 2, -d.hw * 0.46);
  c.moveTo(d.c1 + 1, d.hw * 0.62);
  c.lineTo(d.hl - 2, d.hw * 0.46);
  c.stroke();
  c.restore();

  // greenhouse: glass all round, roof panel in the middle
  const inset = W * 0.1;
  const glass = wreck ? '#0d0d0f' : def.style.glass;
  c.fillStyle = glass;
  rr(c, d.c0, -d.hw + inset, d.c1 - d.c0, W - inset * 2, W * 0.16);
  c.fill();
  const cabL = d.c1 - d.c0;
  const roofColor = wreck ? '#262220' : def.style.roof === 'body' ? shade(color, 0.07) : def.style.roof;
  c.fillStyle = roofColor;
  const r0 = marks ? -L / 2 + marks.roofRear * L : d.c0 + cabL * 0.17,
    r1 = marks ? -L / 2 + marks.roofFront * L : d.c0 + cabL * 0.73;
  rr(c, r0, -d.hw + inset + 1.5, r1 - r0, W - inset * 2 - 3, W * 0.1);
  c.fill();
  if (!wreck) {
    // windscreen glare + pillars
    c.fillStyle = 'rgba(255,255,255,0.2)';
    c.beginPath();
    c.moveTo(d.c1 - cabL * 0.2, -d.hw + inset + 2);
    c.lineTo(d.c1 - 1.5, -d.hw + inset + 3);
    c.lineTo(d.c1 - 1.5, -d.hw * 0.1);
    c.lineTo(d.c1 - cabL * 0.2, -d.hw * 0.25);
    c.closePath();
    c.fill();
    c.strokeStyle = shade(color, -0.1);
    c.lineWidth = 0.9;
    c.beginPath();
    for (const sy of [-1, 1]) {
      c.moveTo(r0, sy * (d.hw - inset - 1.5));
      c.lineTo(d.c0 + 1, sy * (d.hw - inset - 0.3));
      c.moveTo(r1, sy * (d.hw - inset - 1.5));
      c.lineTo(d.c1 - 1, sy * (d.hw - inset - 0.3));
    }
    c.stroke();
    // door mirrors
    c.fillStyle = shade(color, -0.25);
    c.fillRect(d.c1 - cabL * 0.12, -d.hw - 2, 2.4, 2.4);
    c.fillRect(d.c1 - cabL * 0.12, d.hw - 0.4, 2.4, 2.4);
    // lamps (sized by the car's face when it has one) and the top of the grille
    const face = def.style.face;
    const lw = W * (face?.lamps.width ?? 0.2),
      tw = W * (face?.tails.width ?? 0.22);
    c.fillStyle = '#fff5cf';
    rr(c, d.hl - 2.4, -d.hw + def.style.taper * W + 1.2, 2, lw, 0.8);
    c.fill();
    rr(c, d.hl - 2.4, d.hw - def.style.taper * W - 1.2 - lw, 2, lw, 0.8);
    c.fill();
    c.fillStyle = '#8e1a17';
    c.fillRect(-d.hl + 0.3, -d.hw + 1.4, 1.6, tw);
    c.fillRect(-d.hl + 0.3, d.hw - 1.4 - tw, 1.6, tw);
    if (face?.tails.bar) c.fillRect(-d.hl + 0.3, -d.hw + 1.4 + tw, 0.8, W - 2.8 - tw * 2);
    if (face) {
      const gw = W * face.grille.width;
      const split = face.grille.split ?? 0;
      c.fillStyle = face.grille.frame ?? face.grille.mesh;
      if (split > 0) {
        const w = (gw * (1 - split)) / 2;
        c.fillRect(d.hl - 1.1, -gw / 2, 1.1, w);
        c.fillRect(d.hl - 1.1, gw / 2 - w, 1.1, w);
      } else c.fillRect(d.hl - 1.1, -gw / 2, 1.1, gw);
    }
    for (const f of def.features) if (VEHICLE_FEATURES[f]?.layer === 'over') VEHICLE_FEATURES[f]!.paint(c, def, d, color);
  } else {
    // burnt patches and exposed metal
    c.save();
    bodyPath(c, def, d);
    c.clip();
    for (let i = 0; i < 14; i++) {
      c.fillStyle = i % 3 === 0 ? 'rgba(120,70,40,0.35)' : 'rgba(0,0,0,0.4)';
      c.beginPath();
      c.arc(((i * 37) % L) - d.hl, ((i * 53) % W) - d.hw, 3 + (i % 4) * 1.6, 0, TAU);
      c.fill();
    }
    c.restore();
  }
  bodyPath(c, def, d);
  c.strokeStyle = 'rgba(0,0,0,0.6)';
  c.lineWidth = 0.9;
  c.stroke();
  return cv;
}
