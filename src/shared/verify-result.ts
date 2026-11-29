/** Automatic result verification (Phase 4, item 5): every finished background result is
 *  checked before it's saved: simple rules first (not empty, not a refusal, sources listed, links
 *  present, not a stub), then a quick independent second look (a cheaper model spot-checking the
 *  key facts) that rates its confidence and names anything doubtful. The note in Notes starts
 *  with the outcome. Pure; tested in tests/verify-result.test.ts. */

export interface ResultCheck {
  confidence: 'high' | 'medium' | 'low';
  /** Specific things worth checking (empty when nothing was found). */
  issues: string[];
  /** Whether the second look ran (false: only the rules). */
  reviewed: boolean;
}

/** The free checks on the text alone. */
export function ruleChecks(text: string): string[] {
  const t = text.trim();
  const issues: string[] = [];
  if (t.length < 200) issues.push('The write-up is very short.');
  if (
    /\b(I (can't|cannot|couldn't|could not|am unable to)|I'm (not able|unable) to)\b/i.test(
      t.slice(0, 400),
    )
  )
    issues.push('It says it could not do (part of) the research.');
  if (!/https?:\/\/\S+/.test(t)) issues.push('No links to sources.');
  else if (!/(^|\n)\s*#*\s*(sources?|references?|links?)\b/i.test(t))
    issues.push('No sources section at the end.');
  return issues;
}

/** The second look's instructions (it may search the web a little). */
export function reviewPrompt(goal: string, text: string): string {
  return `You are checking a research write-up before it's given to someone. The request was: ${goal}

Spot-check the 2 or 3 most important facts with a quick web search (numbers, prices, dates, names, claims that something is the best/latest). Then answer with ONLY a JSON object, no other text:
{"confidence": "high" | "medium" | "low", "issues": ["short, specific things that look wrong, unsupported or out of date"]}
Use "high" when the key facts check out, "medium" when some couldn't be confirmed, "low" when something important is wrong. Put ONLY problems in "issues" (wrong, unsupported or out of date), never things that checked out; an empty list is fine.

The write-up:
${text.slice(0, 12_000)}`;
}

/** The second look's answer → a check (combined with the rule issues). */
export function parseReview(answer: string, ruleIssues: string[]): ResultCheck {
  const m = /\{[\s\S]*\}/.exec(answer);
  let confidence: ResultCheck['confidence'] = 'medium';
  let issues: string[] = [];
  let reviewed = false;
  if (m)
    try {
      const j = JSON.parse(m[0]) as { confidence?: unknown; issues?: unknown };
      if (j.confidence === 'high' || j.confidence === 'medium' || j.confidence === 'low') {
        confidence = j.confidence;
        reviewed = true;
      }
      if (Array.isArray(j.issues))
        issues = j.issues
          .filter((x): x is string => typeof x === 'string' && !!x.trim())
          .map((x) => x.trim().slice(0, 200))
          .slice(0, 6);
    } catch {
      /* unreadable: rules only */
    }
  const all = [...ruleIssues, ...issues];
  // Rule problems cap the confidence: no sources can't be "high".
  if (ruleIssues.length && confidence === 'high') confidence = 'medium';
  if (ruleIssues.some((i) => /could not do|very short/.test(i))) confidence = 'low';
  return { confidence, issues: all, reviewed };
}

/** Only the rules (the second look couldn't run). */
export const rulesOnly = (ruleIssues: string[]): ResultCheck => ({
  confidence: ruleIssues.length ? 'low' : 'medium',
  issues: ruleIssues,
  reviewed: false,
});

/** The line at the top of the note. */
export function checkHeader(c: ResultCheck): string {
  const how = c.reviewed ? 'Checked by a second look' : 'Checked by rules only';
  if (!c.issues.length && c.confidence === 'high') return `✓ ${how}: the key facts check out.`;
  if (!c.issues.length)
    return `⚠ ${how}: nothing specific looks wrong, but the key facts weren't confirmed.`;
  const head =
    c.confidence === 'low'
      ? `⚠ ${how}: treat this with care.`
      : c.confidence === 'medium'
        ? `⚠ ${how}: mostly fine, worth checking:`
        : `✓ ${how}: fine, small points:`;
  return [head, ...c.issues.map((i) => `- ${i}`)].join('\n');
}

/** The answer in a reply that used web tools: the text after the last search or page fetch (what
 *  came before is Claude's notes on the way). All the text when there were no tool calls. */
export function finalText(content: Array<{ type: string; text?: string }>): string {
  const tool = /server_tool_use|web_search_tool_result|web_fetch_tool_result/;
  let last = -1;
  content.forEach((b, i) => {
    if (tool.test(b.type)) last = i;
  });
  const after = content.slice(last + 1).filter((b) => b.type === 'text' && b.text);
  const pick = after.length ? after : content.filter((b) => b.type === 'text' && b.text);
  return pick
    .map((b) => b.text ?? '')
    .join('')
    .trim();
}
