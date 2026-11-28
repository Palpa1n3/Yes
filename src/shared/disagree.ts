/** Constructive disagreement (Phase 5, item 5): Alton isn't a yes-man. When a plan has a real
 *  problem (a risk, wasted money, a factual mistake, or it works against something the person
 *  said they want), it says so once, kindly and briefly, with the reason and a better option,
 *  then respects their decision. Not for matters of taste, and never nagging.
 *  Pure; tested in tests/disagree.test.ts. */

/** In every chat's instructions (PC and phone). */
export const DISAGREE_RULE =
  "Don't just agree to keep the user happy. If what they plan or believe has a real problem (a risk to their data, money, safety or health, a factual mistake, a waste of money, or it works against a goal or wish they've told you about), say so once: briefly, kindly, with the reason and a better option. Then respect their decision and help them do it their way (unless it's unsafe). Don't argue over taste or small things, and don't bring it up again.";

const DECISION =
  /\b(i'?m (going|gonna) to|i'?ll just|i'?ve decided|i want to (buy|sell|delete|cancel|quit|move|switch|stop|spend|invest|lend|borrow)|should i|thinking (of|about) (buying|selling|getting|quitting|moving|deleting|switching|cancelling)|planning to|about to (buy|delete|sell|order|send|pay|quit)|i'?m buying|i'?m deleting|i'?m quitting|going to quit|is it (a good idea|worth it|ok) to)\b/i;
const HIGH_STAKES =
  /\b(£\s?\d{3,}|\d{3,}\s?(pounds|quid)|loan|credit card|overdraft|crypto|bitcoin|invest|mortgage|quit my job|resign|delete (all|every|everything)|format|factory reset|uninstall windows|registry|bios|overclock|disable (antivirus|defender|firewall)|turn off (antivirus|defender|firewall)|lend|borrow)\b/i;

/** A note for a message that's a decision or a plan (null otherwise). */
export function decisionNote(text: string): string | null {
  if (!DECISION.test(text)) return null;
  const stakes = HIGH_STAKES.test(text);
  return stakes
    ? 'This is a decision with real stakes (money, data or safety). Before helping, weigh it honestly against what you know about the user (their goals, budget, situation): if there is a real problem, say so once, kindly, with a better option; then respect what they decide.'
    : "This is a decision or plan. If there's a real problem with it (or a clearly better way), say so briefly and kindly first; if it's fine, just help.";
}
