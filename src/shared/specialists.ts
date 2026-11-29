/** Specialised agents (Phase 4, item 7): each background task is done by a specialist suited
 *  to it, chosen from what was asked (or named). Every specialist only searches the web (or not
 *  at all) and writes its result to Notes: none of them sends, buys, books or changes anything.
 *  Pure; tested in tests/specialists.test.ts. */

export type SpecialistId = 'researcher' | 'shopper' | 'planner' | 'checker' | 'writer';

export interface Specialist {
  id: SpecialistId;
  label: string;
  /** What it's for, for the person. */
  about: string;
  /** Uses web search and fetch. */
  web: boolean;
  /** The instructions for a goal. */
  prompt(goal: string): string;
  /** Results need sources (the free checks look for them). */
  needsSources: boolean;
}

export const SPECIALISTS: Record<SpecialistId, Specialist> = {
  researcher: {
    id: 'researcher',
    label: 'Research',
    about: 'Looks into a topic and writes a clear summary with sources.',
    web: true,
    needsSources: true,
    prompt: (g) =>
      `Research this thoroughly on the web and write a clear, well-organised summary for me (plain text, short headings and bullet points are fine, list the main sources at the end): ${g}`,
  },
  shopper: {
    id: 'shopper',
    label: 'Shopping',
    about: 'Compares prices and options (postage included), UK first. Never buys anything.',
    web: true,
    needsSources: true,
    prompt: (g) =>
      `Act as a careful shopping scout (UK, prices in £). Find the best options for: ${g}
Compare total price including postage, condition (new/used), seller or shop rating, returns, and delivery time. Give a short table of the top 3–5 options with links, then one recommendation and why. Watch for scams (prices far too low, sellers asking to pay outside the site) and say so. Don't buy or contact anyone. List the sources at the end.`,
  },
  planner: {
    id: 'planner',
    label: 'Plan',
    about: 'Makes plans and itineraries: times, costs, what to book. Books nothing.',
    web: true,
    needsSources: true,
    prompt: (g) =>
      `Make a practical plan for: ${g}
Lay it out step by step (or day by day), with times, rough costs in £, travel between places, and what needs booking (with links). Note anything that depends on the season, opening times or the weather. Don't book anything. List the sources at the end.`,
  },
  checker: {
    id: 'checker',
    label: 'Fact check',
    about: 'Checks whether a claim is true against several reliable sources.',
    web: true,
    needsSources: true,
    prompt: (g) =>
      `Fact-check this carefully: ${g}
Search several reliable, independent sources. Start with a one-line verdict (true / mostly true / misleading / false / can't tell), then the evidence for and against, and what's uncertain. List the sources at the end.`,
  },
  writer: {
    id: 'writer',
    label: 'Draft',
    about: 'Drafts text (emails, posts, letters) for you to send yourself. Never sends anything.',
    web: false,
    needsSources: false,
    prompt: (g) =>
      `Write a draft for me: ${g}
Use plain, natural British English that sounds like a person, not an AI. Keep it to the point. If something needed is missing (names, dates), leave a clear [placeholder]. Give only the draft (and, if useful, one shorter alternative).`,
  },
};

const PICK: Array<[RegExp, SpecialistId]> = [
  [/\b(fact[- ]?check|is it true|true that|really true|verify (the )?claim|debunk)\b/i, 'checker'],
  [
    /\b(draft|write (me |an? )?(email|letter|post|message|reply|cover letter|speech|bio))\b/i,
    'writer',
  ],
  [
    /\b(cheapest|best price|price of|prices?\b|deals?|buy|shop for|for sale|under £\d+|bargain|ebay|amazon|vinted)\b/i,
    'shopper',
  ],
  [
    /\b(plan|itinerary|trip|holiday|weekend away|day out|route|schedule for|organise|organize)\b/i,
    'planner',
  ],
];

/** The specialist for a goal: the named one, else picked from the wording, else the researcher. */
export function pickSpecialist(goal: string, named?: string): Specialist {
  if (named && named in SPECIALISTS) return SPECIALISTS[named as SpecialistId];
  for (const [re, id] of PICK) if (re.test(goal)) return SPECIALISTS[id];
  return SPECIALISTS.researcher;
}

/** A Notes title: "Shopping: …", without saying it twice when the goal already starts that way
 *  ("Fact check: Fact-check: …"). */
export function noteTitle(label: string, goal: string): string {
  const g = goal.trim();
  const colon = g.indexOf(':');
  const lead =
    colon > 0
      ? g
          .slice(0, colon)
          .toLowerCase()
          .replace(/[^a-z]/g, '')
      : '';
  const key = label.toLowerCase().replace(/[^a-z]/g, '');
  return lead && lead === key ? `${label}: ${g.slice(colon + 1).trim()}` : `${label}: ${g}`;
}
