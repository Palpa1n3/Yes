/** A bigger project's folder: the plan with where it has got to, each step's result, and simple
 *  checks on the finished piece. Pure; tested in tests/main/projectFolder.test.ts. */
import type { BigState } from './big-project';

/** A name Windows will accept. */
export function safeName(text: string, max = 60): string {
  const clean = text
    .replace(/[^\p{L}\p{N} _-]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
    .trim();
  return clean || 'Project';
}

/** Things worth a second look in a finished piece. Free rules, not a judgement of quality. */
export function checkPiece(text: string): string[] {
  const out: string[] = [];
  const words = text.split(/\s+/).filter(Boolean).length;
  if (words < 200) out.push(`It is short (${words} words).`);
  if (!/https?:\/\//i.test(text)) out.push('It links no sources.');
  if (!/^#{1,4}\s+\S/m.test(text)) out.push('It has no headings.');
  if (/\bTODO\b|\bTBD\b|\[(insert|add|your)\b[^\]]*\]/i.test(text))
    out.push('It still has gaps marked to fill in.');
  return out;
}

export interface ProjectFile {
  name: string;
  text: string;
}

export function projectFiles(goal: string, big: BigState, status: string): ProjectFile[] {
  const lines = [
    `# Plan: ${goal}`,
    '',
    `Status: ${status}. $${big.spentUsd.toFixed(2)} of $${big.limitUsd.toFixed(2)} spent.`,
    ...(big.why ? [big.why] : []),
    ...(big.sources?.length
      ? [`Your files used: ${big.sources.map((s) => s.name).join(', ')}.`]
      : []),
    '',
  ];
  const files: ProjectFile[] = [];
  big.steps.forEach((s, i) => {
    const file = `Step ${i + 1} - ${safeName(s.goal, 40)}.md`;
    const where = s.result ? `done, see "${file}"` : s.note ? `sent back: ${s.note}` : 'waiting';
    lines.push(`${i + 1}. ${s.goal} (${s.specialist}): ${where}`);
    if (s.result) files.push({ name: file, text: `# ${s.goal}\n\n${s.result}\n` });
  });
  if (!big.steps.length) lines.push('The plan is still being written.');
  if (big.checks)
    lines.push(
      '',
      '## Checks on the finished piece',
      '',
      ...(big.checks.length
        ? big.checks.map((c) => `- ${c}`)
        : ['- Nothing stood out. Still read it before relying on it.']),
    );
  return [{ name: 'Plan.md', text: `${lines.join('\n')}\n` }, ...files];
}
