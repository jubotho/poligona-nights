import * as THREE from 'three';
import { CAR_PARTS } from '../../data/carParts';
import { pieceMaterial } from './carLook';
import type { Shed } from './DentedBody';
import type { LevelGround } from './util';

const CFG = CAR_PARTS.debris;

interface Bit {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  /** Its turning: the axis times the rate (rad/s). */
  spin: THREE.Vector3;
  /** Half its thickness (it lies on its flattest side), and how high its middle is while it tumbles. */
  thin: number;
  roll: number;
  /** Which of its own axes is the thin one. */
  axis: THREE.Vector3;
  age: number;
  resting: boolean;
  /** How it will lie, while it is still settling. */
  flat: THREE.Quaternion | null;
  /** No car kicks it again before this age. */
  calm: number;
  /** The level it lies on: its car's when it fell (a bridge's deck, or the ground). */
  level: number;
}

/** A car that may kick what lies on the road: where it is and how it moves (the scene's metres, m/s). */
export interface Kicker {
  x: number;
  z: number;
  vx: number;
  vz: number;
  r: number;
  /** The level it drives on: it kicks only what lies there. */
  level: number;
}

/**
 * The parts knocked off cars, on the road: each is thrown off its car, falls, bounces,
 * tumbles, lies down flat, is kicked along by a car that drives over it and sinks away
 * after a while. The view's alone (as smoke is): nothing in the game knows of them, a
 * car drives through one, and each browser throws its own a little differently.
 */
export class Debris3D {
  readonly group = new THREE.Group();
  private bits: Bit[] = [];
  private readonly q = new THREE.Quaternion();
  private readonly v = new THREE.Vector3();

  /** `most`: how many lie about at once. */
  constructor(private readonly most: number) {}

  get count(): number {
    return this.bits.length;
  }

  /** A part just off a car: `car` is the car's model as it stands in the scene, (vx, vz) how the car moves (m/s), `level` the level it is on. */
  add(shed: Shed, car: THREE.Object3D, vx: number, vz: number, level: number): void {
    car.updateMatrixWorld();
    const turn = car.getWorldQuaternion(new THREE.Quaternion());
    const mesh = new THREE.Mesh(shed.geometry, pieceMaterial());
    mesh.castShadow = true;
    mesh.position.copy(shed.position).applyMatrix4(car.matrixWorld);
    mesh.quaternion.copy(turn).multiply(shed.quaternion);
    const t = CFG.throw;
    const jitter = (): number => 0.7 + Math.random() * 0.6;
    const vel = new THREE.Vector3(shed.out.x * t.out * jitter(), 0, shed.out.z * t.out * jitter()).applyQuaternion(turn);
    vel.x += vx;
    vel.z += vz;
    vel.y = (0.6 + shed.out.y) * t.up * jitter();
    const spin = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(t.spin * (0.4 + Math.random() * 0.6));
    const h = [shed.half.x, shed.half.y, shed.half.z];
    const k = h.indexOf(Math.min(...h));
    const sorted = [...h].sort((a, b) => a - b);
    this.bits.push({
      mesh, vel, spin, thin: Math.max(0.02, sorted[0]!), roll: Math.max(0.05, sorted[1]! * 0.6),
      axis: new THREE.Vector3(+(k === 0), +(k === 1), +(k === 2)), age: 0, resting: false, flat: null, calm: 0.6, level,
    });
    this.group.add(mesh);
    while (this.bits.length > this.most) this.drop(0);
  }

  update(dt: number, on: LevelGround, cars: readonly Kicker[], ncars: number): void {
    if (!this.bits.length || dt <= 0) return;
    const b = CFG.bounce;
    for (let i = this.bits.length - 1; i >= 0; i--) {
      const bit = this.bits[i]!;
      const p = bit.mesh.position;
      bit.age += dt;
      if (bit.age > CFG.lasts + CFG.fade) {
        this.drop(i);
        continue;
      }
      const ground = on(bit.level);
      const floor = ground(p.x, p.z);
      if (bit.age > CFG.lasts) {
        // sinks away
        p.y -= (dt * (bit.thin * 2 + 0.06)) / CFG.fade;
        continue;
      }
      if (bit.age > bit.calm && p.y - floor < 0.8) {
        for (let c = 0; c < ncars; c++) {
          const car = cars[c]!;
          const speed = Math.hypot(car.vx, car.vz);
          if (speed < CFG.kick || car.level !== bit.level) continue;
          const dx = p.x - car.x,
            dz = p.z - car.z;
          if (dx * dx + dz * dz > car.r * car.r) continue;
          // shoved on ahead and a little aside, off the car's line
          const aside = Math.sign(dx * car.vz - dz * car.vx) || 1;
          bit.vel.set(car.vx * 1.05 + (car.vz / speed) * aside * 1.6, 1.2 + speed * 0.06, car.vz * 1.05 - (car.vx / speed) * aside * 1.6);
          bit.spin.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(CFG.throw.spin * 0.6);
          bit.resting = false;
          bit.flat = null;
          bit.calm = bit.age + 0.5;
          break;
        }
      }
      if (bit.resting) {
        if (bit.flat) {
          const k = Math.min(1, dt * 10);
          bit.mesh.quaternion.slerp(bit.flat, k);
          p.y += (floor + bit.thin - p.y) * k;
          if (bit.mesh.quaternion.angleTo(bit.flat) < 0.01) {
            bit.mesh.quaternion.copy(bit.flat);
            bit.flat = null;
          }
        } else p.y = floor + bit.thin;
        continue;
      }
      bit.vel.y -= CFG.gravity * dt;
      p.addScaledVector(bit.vel, dt);
      const rate = bit.spin.length();
      if (rate > 1e-3) bit.mesh.quaternion.premultiply(this.q.setFromAxisAngle(this.v.copy(bit.spin).divideScalar(rate), rate * dt));
      const low = ground(p.x, p.z) + bit.roll;
      if (p.y > low) continue;
      p.y = low;
      if (bit.vel.y < 0) {
        bit.vel.y *= -b.up;
        bit.vel.x *= b.along;
        bit.vel.z *= b.along;
        bit.spin.multiplyScalar(b.spin);
      }
      if (Math.hypot(bit.vel.x, bit.vel.z) < CFG.rest && Math.abs(bit.vel.y) < 1) {
        // lies down on its flattest side, whichever way up it came to rest
        bit.resting = true;
        const up = this.v.copy(bit.axis).applyQuaternion(bit.mesh.quaternion);
        const to = new THREE.Vector3(0, up.y < 0 ? -1 : 1, 0);
        bit.flat = new THREE.Quaternion().setFromUnitVectors(up, to).multiply(bit.mesh.quaternion);
      }
    }
  }

  /** Nothing lies on the road any more. */
  clear(): void {
    while (this.bits.length) this.drop(0);
  }

  private drop(i: number): void {
    const [bit] = this.bits.splice(i, 1);
    if (!bit) return;
    this.group.remove(bit.mesh);
    bit.mesh.geometry.dispose();
  }
}
