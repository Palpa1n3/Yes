/** Alton's memory of how it did things (userData/workflows.json; shared/workflows.ts). */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { addWorkflow, similarWorkflows, type Workflow } from '@shared/workflows';

export class WorkflowStore {
  private list: Workflow[] = [];

  constructor(private readonly file?: string) {
    try {
      if (file && existsSync(file)) {
        const j = JSON.parse(readFileSync(file, 'utf8')) as unknown;
        if (Array.isArray(j)) this.list = j as Workflow[];
      }
    } catch {
      /* fresh */
    }
  }

  private save(): void {
    if (!this.file) return;
    try {
      mkdirSync(dirname(this.file), { recursive: true });
      writeFileSync(`${this.file}.tmp`, JSON.stringify(this.list));
      renameSync(`${this.file}.tmp`, this.file);
    } catch {
      /* not fatal */
    }
  }

  all(): Workflow[] {
    return [...this.list];
  }

  add(w: Workflow | null): void {
    if (!w) return;
    this.list = addWorkflow(this.list, w);
    this.save();
  }

  /** Earlier workflows like this task (counted as used). */
  like(task: string, kind: Workflow['kind']): Workflow[] {
    const found = similarWorkflows(this.list, task, kind);
    if (found.length) {
      for (const w of found) w.uses++;
      this.save();
    }
    return found;
  }

  /** The learned_workflows tool: list what was learned, or forget one. */
  tool(input: unknown): unknown {
    const o = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
    if (o.action === 'forget') {
      const id = typeof o.id === 'string' ? o.id : '';
      const before = this.list.length;
      this.list = this.list.filter((w) => w.id !== id);
      this.save();
      return before === this.list.length
        ? { error: `Nothing learned with id ${id}.` }
        : { result: 'Forgotten.' };
    }
    return {
      learned: this.list.slice(0, 20).map((w) => ({
        id: w.id,
        kind: w.kind === 'agent' ? 'Agent Mode task' : 'research',
        task: w.task,
        outcome: w.outcome,
        ...(w.steps.length ? { steps: w.steps } : {}),
        ...(w.sources?.length ? { goodSources: w.sources } : {}),
        note: w.note,
        learned: new Date(w.at).toLocaleDateString(),
        usedSince: w.uses,
      })),
    };
  }
}
