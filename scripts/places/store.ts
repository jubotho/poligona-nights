/**
 * The store: one SQLite file (Node's own `node:sqlite`), written whole into a new file
 * and moved over the old one, so the server (server/places.ts, read-only) never sees
 * half of it. A record is its JSON (`data`) plus the columns the server looks by.
 */
import { existsSync, renameSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import type { PlaceRecord } from '../../src/world/placeRecord';
import type { Review } from './match';

export const SCHEMA = `
CREATE TABLE places (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  kind_key TEXT NOT NULL,
  grp TEXT,
  x REAL NOT NULL,
  y REAL NOT NULL,
  photos INTEGER NOT NULL,
  data TEXT NOT NULL
);
CREATE INDEX places_kind ON places(kind);
CREATE INDEX places_xy ON places(x, y);
CREATE TABLE review (osm TEXT NOT NULL, google TEXT NOT NULL, data TEXT NOT NULL);
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`;

export function writeStore(file: string, records: PlaceRecord[], review: Review[], meta: Record<string, unknown>): void {
  const tmp = `${file}.new`;
  if (existsSync(tmp)) rmSync(tmp);
  const db = new DatabaseSync(tmp);
  db.exec(SCHEMA);
  db.exec('BEGIN');
  const put = db.prepare('INSERT INTO places (id, kind, kind_key, grp, x, y, photos, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  for (const r of records) put.run(r.id, r.kind, r.kindKey, r.group, r.x, r.y, r.photos.length, JSON.stringify(r));
  const rev = db.prepare('INSERT INTO review (osm, google, data) VALUES (?, ?, ?)');
  for (const r of review) rev.run(r.osm, r.google, JSON.stringify(r));
  const m = db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)');
  for (const [k, v] of Object.entries(meta)) m.run(k, JSON.stringify(v));
  db.exec('COMMIT');
  db.close();
  renameSync(tmp, file);
}

/** Every record of a store, in id order (for the summary and the tests). */
export function readStore(file: string): { records: PlaceRecord[]; review: Review[]; meta: Record<string, unknown> } {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const records = (db.prepare('SELECT data FROM places ORDER BY id').all() as { data: string }[]).map((r) => JSON.parse(r.data) as PlaceRecord);
    const review = (db.prepare('SELECT data FROM review').all() as { data: string }[]).map((r) => JSON.parse(r.data) as Review);
    const meta = Object.fromEntries((db.prepare('SELECT key, value FROM meta').all() as { key: string; value: string }[]).map((r) => [r.key, JSON.parse(r.value)]));
    return { records, review, meta };
  } finally {
    db.close();
  }
}
