/** Interface messages repeat (one deprecation warning filled 90% of the owner's log, and the log
 *  keeps only the last 500 lines, so real errors were pushed out). The same warning is logged
 *  once per run; the same error at most once every 10 minutes. Pure; tested in tests/log-dedupe.test.ts. */
export const ERROR_REPEAT_MS = 10 * 60_000;

export class LogDedupe {
  private seen = new Map<string, number>();

  /** Whether to log this message now (and remember it). */
  shouldLog(level: 'error' | 'warn', message: string, now = Date.now()): boolean {
    const key = `${level}:${message}`;
    const last = this.seen.get(key);
    if (last !== undefined && (level === 'warn' || now - last < ERROR_REPEAT_MS)) return false;
    if (this.seen.size > 2000) this.seen.clear(); // never grows without limit
    this.seen.set(key, now);
    return true;
  }
}
