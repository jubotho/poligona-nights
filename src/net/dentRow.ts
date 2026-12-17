import { TAU } from '../core/math';
import type { Dent, Vehicle } from '../entities/Vehicle';
import { turn256 } from '../systems/Dents';
import type { DentRow } from './protocol';

/** A car's dents and lost parts as the line carries them (`DentRow`): whole numbers, the grid they are kept on. */
export function writeDents(v: Vehicle): DentRow {
  const row: DentRow = [v.id, v.dentRev, v.parts];
  for (const d of v.dents) row.push(Math.round(d.x * 100), Math.round(d.y * 100), Math.round(d.z * 100), turn256(d.a), Math.round(d.depth * 1000));
  return row;
}

/** The dents a `DentRow` tells, exactly as the server keeps them. */
export function readDents(row: DentRow): Dent[] {
  const out: Dent[] = [];
  for (let i = 3; i + 4 < row.length; i += 5) {
    out.push({ x: row[i]! / 100, y: row[i + 1]! / 100, z: row[i + 2]! / 100, a: (row[i + 3]! * TAU) / 256, depth: row[i + 4]! / 1000 });
  }
  return out;
}
