/**
 * Where the remembered players (`server/players.ts`) are kept:
 *
 *   PLAYERS_TABLE   a DynamoDB table (the machine: `npm run players-table` makes it and lets
 *                   the machine's role read and write it), in AWS_REGION (eu-central-1);
 *                   the machine's own credentials, never a key
 *   PLAYERS_DIR     else a folder, a file a player (server/.cache/players): development,
 *                   `smoke`, a site with no table
 *
 * A save is kept gzipped (a player's stats are mostly names: a tenth of the size).
 */
import { createHash } from 'node:crypto';
import { link, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { gunzip, gzip } from 'node:zlib';
import { ConditionalCheckFailedException, DynamoDBClient, GetItemCommand, PutItemCommand, UpdateItemCommand } from '@aws-sdk/client-dynamodb';
import type { AttributeValue } from '@aws-sdk/client-dynamodb';
import type { SaveData } from '../src/core/SaveSystem';
import type { PlayerFields, PlayerRow, PlayerStore } from './players';

const zip = promisify(gzip);
const unzip = promisify(gunzip);

export function playerStoreOf(env: NodeJS.ProcessEnv): PlayerStore {
  if (env.PLAYERS_TABLE) return new DynamoStore(env.PLAYERS_TABLE, env.AWS_REGION || 'eu-central-1');
  return new FileStore(env.PLAYERS_DIR || 'server/.cache/players');
}

const NUMBERS = ['made', 'seen'] as const;

/** A DynamoDB table of key `key` (a string); everything a player is a row. */
export class DynamoStore implements PlayerStore {
  readonly label: string;
  private readonly db: DynamoDBClient;

  constructor(
    private readonly table: string,
    region: string,
  ) {
    this.label = `DynamoDB ${table} (${region})`;
    // a request that hangs holds up that player's joins: given up after a few seconds, and tried again
    this.db = new DynamoDBClient({ region, maxAttempts: 4, requestHandler: { connectionTimeout: 1000, requestTimeout: 3000 } });
  }

  async get(key: string): Promise<PlayerRow | null> {
    const r = await this.db.send(new GetItemCommand({ TableName: this.table, Key: { key: { S: key } }, ConsistentRead: true }));
    const it = r.Item;
    if (!it) return null;
    const num = (a: AttributeValue | undefined): number => Number(a?.N ?? 0);
    return {
      key,
      name: it.name?.S ?? key,
      password: it.password?.S ?? '',
      save: it.save?.B ? (JSON.parse((await unzip(it.save.B)).toString('utf8')) as SaveData) : null,
      made: num(it.made),
      seen: num(it.seen),
      devices: (it.devices?.L ?? []).map((d) => d.S ?? '').filter(Boolean),
      ...(it.guest?.BOOL ? { guest: true } : {}),
      ...(it.expires?.N ? { expires: Number(it.expires.N) } : {}),
    };
  }

  async make(row: PlayerRow): Promise<boolean> {
    const item: Record<string, AttributeValue> = { key: { S: row.key }, ...(await this.attributes(row)) };
    try {
      // a row with no password (from the days of PINs) is no player: written over
      await this.db.send(
        new PutItemCommand({ TableName: this.table, Item: item, ConditionExpression: 'attribute_not_exists(#k) OR attribute_not_exists(#p)', ExpressionAttributeNames: { '#k': 'key', '#p': 'password' } }),
      );
      return true;
    } catch (err) {
      if (err instanceof ConditionalCheckFailedException) return false;
      throw err;
    }
  }

  async set(key: string, fields: PlayerFields): Promise<void> {
    const values = await this.attributes(fields);
    const names = Object.keys(values);
    if (!names.length) return;
    await this.db.send(
      new UpdateItemCommand({
        TableName: this.table,
        Key: { key: { S: key } },
        UpdateExpression: `SET ${names.map((_, i) => `#f${i} = :v${i}`).join(', ')}`,
        ExpressionAttributeNames: Object.fromEntries(names.map((n, i) => [`#f${i}`, n])),
        ExpressionAttributeValues: Object.fromEntries(names.map((n, i) => [`:v${i}`, values[n]!])),
      }),
    );
  }

  private async attributes(fields: PlayerFields): Promise<Record<string, AttributeValue>> {
    const out: Record<string, AttributeValue> = {};
    if (fields.name !== undefined) out.name = { S: fields.name };
    if (fields.password !== undefined) out.password = { S: fields.password };
    if (fields.save) out.save = { B: await zip(JSON.stringify(fields.save)) };
    for (const k of NUMBERS) if (fields[k] !== undefined) out[k] = { N: String(fields[k]) };
    if (fields.devices) out.devices = { L: fields.devices.map((d) => ({ S: d })) };
    if (fields.guest !== undefined) out.guest = { BOOL: fields.guest };
    // the table's expiry (`npm run players-table`) takes a guest's row away once this is past
    if (fields.expires !== undefined) out.expires = { N: String(fields.expires) };
    return out;
  }
}

/** A folder with a JSON file a player, named by a hash of the name (any alphabet). */
export class FileStore implements PlayerStore {
  readonly label: string;
  private made = false;

  constructor(private readonly dir: string) {
    this.label = `files in ${dir}`;
  }

  async get(key: string): Promise<PlayerRow | null> {
    try {
      return JSON.parse(await readFile(this.file(key), 'utf8')) as PlayerRow;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw err;
    }
  }

  async make(row: PlayerRow): Promise<boolean> {
    await this.ready();
    // written whole aside, then linked in only if there is none: never half a file under the name
    const tmp = `${this.file(row.key)}.${process.pid}.${Date.now()}.make`;
    await writeFile(tmp, JSON.stringify(row));
    try {
      await link(tmp, this.file(row.key));
      return true;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
      // a row with no password (from the days of PINs) is no player: written over
      if ((await this.get(row.key))?.password) return false;
      await rename(tmp, this.file(row.key));
      return true;
    } finally {
      await unlink(tmp).catch(() => {});
    }
  }

  async set(key: string, fields: PlayerFields): Promise<void> {
    const row = await this.get(key);
    if (!row) throw new Error(`no player "${key}" to change`);
    const tmp = `${this.file(key)}.new`;
    await writeFile(tmp, JSON.stringify({ ...row, ...fields }));
    await rename(tmp, this.file(key));
  }

  private async ready(): Promise<void> {
    if (this.made) return;
    await mkdir(this.dir, { recursive: true });
    this.made = true;
  }

  private file(key: string): string {
    return join(this.dir, `${createHash('sha1').update(key).digest('hex')}.json`);
  }
}
