/** While a chosen game runs (Dead by Daylight by default), turn Spotify down in the Windows
 *  volume mixer, just that app, by a share you choose. When the game closes the volume goes back
 *  where it was, unless you moved it yourself. What was changed is saved to a file, so a crash
 *  or a restart in the middle of a game still puts it back. */
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { duckTarget, isDuckGame, shouldRestore } from '@shared/game-mix';

export interface DuckSettings {
  enabled: boolean;
  /** Percent of the normal volume to keep while the game runs (10–90). */
  level: number;
  games: string[];
  apps: string[];
}

export interface DuckDeps {
  settings(): DuckSettings;
  listProcesses(): Promise<Array<{ name: string }> | null>;
  /** The mixer volume (0–1) of an app's audio, or null if it isn't playing anything. */
  getVolume(app: string): Promise<number | null>;
  setVolume(app: string, volume: number): Promise<boolean>;
  /** Where to remember what was changed. */
  file: string;
  onChange?(s: DuckStatus): void;
}

export interface DuckStatus {
  active: boolean;
  game: string | null;
  /** App → [volume before, volume we set], as percents. */
  apps: Record<string, [number, number]>;
}

type Saved = Record<string, { before: number; ducked: number }>;
const GONE_CHECKS = 2;

export class MusicDuck {
  private saved: Saved = {};
  private game: string | null = null;
  private missing = 0;
  private busy = false;
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(private readonly d: DuckDeps) {
    try {
      if (existsSync(d.file)) {
        const j: unknown = JSON.parse(readFileSync(d.file, 'utf8'));
        if (j && typeof j === 'object') this.saved = j as Saved;
      }
    } catch {
      this.saved = {};
    }
  }

  status(): DuckStatus {
    return {
      active: !!this.game,
      game: this.game,
      apps: Object.fromEntries(
        Object.entries(this.saved).map(([k, v]) => [
          k,
          [Math.round(v.before * 100), Math.round(v.ducked * 100)] as [number, number],
        ]),
      ),
    };
  }

  private save(): void {
    try {
      if (!Object.keys(this.saved).length) return void rmSync(this.d.file, { force: true });
      writeFileSync(`${this.d.file}.tmp`, JSON.stringify(this.saved));
      renameSync(`${this.d.file}.tmp`, this.d.file);
    } catch {
      /* the volume still goes back at the end of the game; only crash recovery is lost */
    }
  }

  /** One check: turn down when the game is running, put back when it has gone. */
  async poll(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      const s = this.d.settings();
      const procs = s.enabled ? await this.d.listProcesses() : [];
      if (!procs) return; // couldn't look: change nothing
      const hit = procs.find((p) => isDuckGame(p.name, s.games));
      if (hit) {
        this.missing = 0;
        this.game = hit.name;
        await this.duck(s);
      } else if (Object.keys(this.saved).length || this.game) {
        if (!s.enabled || ++this.missing >= GONE_CHECKS) await this.restore();
      }
    } finally {
      this.busy = false;
    }
  }

  private async duck(s: DuckSettings): Promise<void> {
    let changed = false;
    for (const app of s.apps) {
      if (this.saved[app]) continue; // already turned down (don't fight a change you made)
      const now = await this.d.getVolume(app).catch(() => null);
      if (now == null) continue; // not playing yet; looked at again next time
      const target = duckTarget(now, s.level);
      if (target >= now) continue; // already quiet enough
      if (await this.d.setVolume(app, target).catch(() => false)) {
        this.saved[app] = { before: now, ducked: target };
        changed = true;
      }
    }
    if (changed) {
      this.save();
      this.d.onChange?.(this.status());
    }
  }

  private async restore(): Promise<void> {
    for (const [app, v] of Object.entries(this.saved)) {
      const now = await this.d.getVolume(app).catch(() => null);
      if (now != null && shouldRestore(now, v.ducked))
        await this.d.setVolume(app, v.before).catch(() => false);
    }
    this.saved = {};
    this.game = null;
    this.missing = 0;
    this.save();
    this.d.onChange?.(this.status());
  }

  startWatching(intervalMs = 8_000): void {
    void this.poll();
    if (this.timer) clearInterval(this.timer);
    this.timer = setInterval(() => void this.poll(), intervalMs);
    this.timer.unref?.();
  }

  /** On quit: put the volume back. */
  async dispose(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    if (Object.keys(this.saved).length) await this.restore();
  }
}
