/** What MusicTracks needs from the browser and the game; T is a decoded track. */
export interface MusicIO<T> {
  /** Downloads a track's compressed file. */
  download: (key: string) => Promise<ArrayBuffer>;
  /** Decodes a file's bytes; it may take the buffer it's given. */
  decode: (bytes: ArrayBuffer) => Promise<T>;
  /** Makes a decoded track playable. */
  hold: (key: string, track: T) => void;
  /** Lets a decoded track go. */
  drop: (key: string) => void;
  /** A wanted track is decoded and held. */
  ready: (key: string) => void;
  failed: (key: string, err: unknown) => void;
  /** Whether a sound plays the track now, fading or not. */
  inUse: (key: string) => boolean;
}

/**
 * Keeps every music track's compressed file, and decodes only the wanted
 * track (#216): decoded, a track holds about 30 MB. A decode that finishes
 * after another track became wanted is dropped, so the last place wins.
 */
export class MusicTracks<T> {
  private wanted: string | undefined;
  private readonly held = new Set<string>();
  private readonly decoding = new Set<string>();
  private readonly files = new Map<string, Promise<ArrayBuffer>>();
  private readonly io: MusicIO<T>;

  constructor(io: MusicIO<T>) {
    this.io = io;
  }

  /** The tracks decoded now. */
  get decoded(): string[] {
    return [...this.held];
  }

  /** Downloads each track in turn, keeping the files; resolves to whether all arrived. */
  async prefetch(keys: readonly string[]): Promise<boolean> {
    let all = true;
    for (const key of keys) {
      try {
        await this.file(key);
      } catch {
        all = false;
      }
    }

    return all;
  }

  /**
   * Makes key the one track to decode, or none; returns whether it's decoded
   * now, and otherwise starts decoding it and reports ready later.
   */
  want(key: string | undefined): boolean {
    this.wanted = key;
    // A track decoded while audio was locked has no sound to release it.
    for (const held of this.held) {
      if (held !== key && !this.io.inUse(held)) {
        this.held.delete(held);
        this.io.drop(held);
      }
    }
    if (key === undefined || this.held.has(key)) {
      return key !== undefined;
    }
    if (!this.decoding.has(key)) {
      void this.decodeTrack(key);
    }

    return false;
  }

  /** Drops a track that no sound plays any more, unless it's the wanted one. */
  release(key: string): void {
    if (key === this.wanted || !this.held.delete(key)) {
      return;
    }
    this.io.drop(key);
  }

  private file(key: string): Promise<ArrayBuffer> {
    let file = this.files.get(key);
    if (file === undefined) {
      file = this.io.download(key);
      this.files.set(key, file);
      file.catch((err: unknown) => {
        this.files.delete(key);
        this.io.failed(key, err);
      });
    }

    return file;
  }

  private async decodeTrack(key: string): Promise<void> {
    this.decoding.add(key);
    try {
      const track = await this.decodeFile(key);
      if (track === undefined || key !== this.wanted) {
        return;
      }
      this.held.add(key);
      this.io.hold(key, track.value);
      this.io.ready(key);
    } finally {
      this.decoding.delete(key);
    }
  }

  /** The decoded track, or undefined when it failed or stopped being wanted. */
  private async decodeFile(key: string): Promise<{ value: T } | undefined> {
    let bytes: ArrayBuffer;
    try {
      bytes = await this.file(key);
    } catch {
      // file() reported it.
      return undefined;
    }
    if (key !== this.wanted) {
      return undefined;
    }
    try {
      // The decoder may detach its buffer, and the kept file must decode again on a later visit.
      return { value: await this.io.decode(bytes.slice(0)) };
    } catch (err) {
      this.io.failed(key, err);

      return undefined;
    }
  }
}
