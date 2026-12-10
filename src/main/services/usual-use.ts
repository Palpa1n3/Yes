/** Samples what's running every 10 minutes and keeps each app's normal in
 *  userData/usual-use.json. Only names, processor and memory figures; nothing leaves the PC. */
import { readFileSync, writeFileSync } from 'node:fs';
import type { TaskInfo } from '@shared/tasks';
import { learnUse, type Baseline, type Unusual } from '@shared/usual-use';

export class UsualUse {
  private base: Baseline = {};
  private last: Unusual[] = [];

  constructor(private readonly d: { file: string; tasks(): Promise<TaskInfo[]> }) {
    try {
      this.base = JSON.parse(readFileSync(d.file, 'utf8')) as Baseline;
    } catch {
      /* nothing learnt yet */
    }
  }

  async sample(): Promise<void> {
    const tasks = await this.d.tasks().catch(() => []);
    if (!tasks.length) {
      this.last = [];
      return;
    }
    const r = learnUse(this.base, tasks);
    this.base = r.base;
    this.last = r.unusual;
    try {
      writeFileSync(this.d.file, JSON.stringify(this.base));
    } catch {
      /* not fatal */
    }
  }

  unusual(): Unusual[] {
    return [...this.last];
  }

  baseline(): Baseline {
    return this.base;
  }
}
