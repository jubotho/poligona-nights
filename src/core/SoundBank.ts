/**
 * The recorded sounds this browser has: each file is fetched from our own site and
 * decoded the first time it is asked for, and `get` answers null until it is ready (the
 * caller plays its fallback meanwhile). View only: nothing here changes the game.
 */
export class SoundBank {
  private readonly buffers = new Map<string, AudioBuffer | null>();
  /** Let go of while still on their way: forgotten as they arrive. */
  private readonly unwanted = new Set<string>();

  constructor(private readonly ctx: BaseAudioContext) {}

  /** The decoded sound, or null while it loads (or if it cannot be had). */
  get(file: string): AudioBuffer | null {
    this.unwanted.delete(file);
    if (!this.buffers.has(file)) this.load(file);
    return this.buffers.get(file) ?? null;
  }

  /** Start loading these now, so they are ready when first heard. */
  preload(files: Iterable<string>): void {
    for (const f of files) if (!this.buffers.has(f)) this.load(f);
  }

  /** Let a long sound go when it will not be heard for a while (a phone has little memory); asked again, it loads again. */
  drop(file: string): void {
    if (this.buffers.get(file)) this.buffers.delete(file);
    else if (this.buffers.has(file)) this.unwanted.add(file);
  }

  private load(file: string): void {
    this.buffers.set(file, null);
    fetch(file)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`${file}: ${r.status}`))))
      .then((data) => this.ctx.decodeAudioData(data))
      .then((buf) => void (this.unwanted.delete(file) ? this.buffers.delete(file) : this.buffers.set(file, buf)))
      // a network hiccup on a phone: try again a little later
      .catch(() => void setTimeout(() => this.buffers.delete(file), 8000));
  }
}
