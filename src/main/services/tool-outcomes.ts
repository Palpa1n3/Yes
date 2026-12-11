/** userData/tool-outcomes.json (see shared/tool-outcomes.ts). */
import { writeFileSync } from 'node:fs';
import { addOutcome, oftenFailing, type Outcomes } from '@shared/tool-outcomes';
import { redact } from './diagnostics';
import { readJsonSafe } from './safe-json';

export class ToolOutcomes {
  private all: Outcomes;

  constructor(
    private readonly file: string,
    private readonly now: () => number = Date.now,
  ) {
    const saved = readJsonSafe(file);
    this.all = saved && typeof saved === 'object' ? (saved as Outcomes) : {};
  }

  add(tool: string, ok: boolean, error = ''): void {
    this.all = addOutcome(this.all, tool, ok, redact(error), this.now());
    try {
      writeFileSync(this.file, JSON.stringify(this.all));
    } catch {
      /* only statistics */
    }
  }

  failing(): ReturnType<typeof oftenFailing> {
    return oftenFailing(this.all);
  }
}
