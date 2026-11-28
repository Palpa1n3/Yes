/** Context-sensitive humour (Phase 5, item 2): Alton's humour setting is a ceiling, not a rule.
 *  For each message it reads the mood: serious subjects get no jokes at all; a frustrated
 *  person gets help, not sarcasm; someone joking around gets a little more play; late at night
 *  it stays calm. Gives a one-line note for that message (or nothing when the usual is right).
 *  Pure; tested in tests/humour.test.ts. */

export type Mood = 'serious' | 'frustrated' | 'playful' | 'late' | 'normal';

const SERIOUS =
  /\b(died|dying|death|passed away|funeral|grief|griev|cancer|hospital|a&e|ambulance|emergency|suicid|self[- ]harm|depress|anxiety attack|panic attack|miscarriage|divorce|lost my job|made redundant|evict|debt|bailiff|overdraft|can'?t pay|rent arrears|abuse|assault|police|lost all my|deleted all my|data loss|crying|heartbroken)\b/i;
const FRUSTRATED =
  /(\b(ugh+|argh+|ffs|wtf|for god'?s sake|useless|ridiculous|still (not|doesn'?t|won'?t)|not working|doesn'?t work|won'?t work|keeps (crashing|failing)|again\?!|why (won'?t|doesn'?t|isn'?t))\b|!!+|\b(fuck|shit|damn|bloody)\b)/i;
const PLAYFUL = /(\b(lol|lmao|haha+|hehe+|jk|banter)\b|😂|🤣|😜|😏|😆|:d\b|xd\b)/i;

/** The mood a message shows (serious wins over everything). */
export function readMood(text: string, hour: number): Mood {
  const t = text.trim();
  if (SERIOUS.test(t)) return 'serious';
  const shouting = (t.match(/\b[A-Z]{4,}\b/g)?.length ?? 0) >= 2;
  if (FRUSTRATED.test(t) || shouting) return 'frustrated';
  if (PLAYFUL.test(t)) return 'playful';
  if (hour >= 0 && hour < 5) return 'late';
  return 'normal';
}

/** The humour level to use for this message (0 none … 3 frequent), from the personality's. */
export function humourFor(mood: Mood, base: number): number {
  const b = Math.max(0, Math.min(3, Math.round(base)));
  if (mood === 'serious') return 0;
  if (mood === 'frustrated') return Math.min(b, 1);
  if (mood === 'late') return Math.min(b, 1);
  if (mood === 'playful') return b === 0 ? 0 : Math.min(3, b + 1);
  return b;
}

/** A note for this message when the mood changes the usual humour (null when it doesn't). */
export function humourNote(text: string, base: number, hour: number): string | null {
  const mood = readMood(text, hour);
  if (mood === 'normal') return null;
  const level = humourFor(mood, base);
  switch (mood) {
    case 'serious':
      return 'This message is about something serious: no jokes, no sarcasm, no quips. Be kind, calm and plain, and get straight to what helps.';
    case 'frustrated':
      return `The user sounds frustrated: no sarcasm or teasing${level ? ' (at most one light, warm remark)' : ''}. Acknowledge it briefly and fix the problem.`;
    case 'late':
      return "It's the middle of the night: keep it calm and quiet, light humour at most.";
    case 'playful':
      return level > base
        ? 'The user is joking around: you can be a bit more playful than usual, and gentle sarcasm is fine, as long as it stays friendly.'
        : null;
  }
}
