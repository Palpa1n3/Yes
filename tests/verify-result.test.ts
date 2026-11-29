import { describe, expect, it } from 'vitest';
import {
  checkHeader,
  finalText,
  parseReview,
  reviewPrompt,
  ruleChecks,
  rulesOnly,
} from '@shared/verify-result';

const good = `# Budget mechanical keyboards
${'The Redragon K552 is about £35 and well reviewed. '.repeat(6)}

## Sources
- https://www.rtings.com/keyboard
- https://www.example.test/review`;

describe('checking background results', () => {
  it('rules: sources, links, length and refusals', () => {
    expect(ruleChecks(good)).toEqual([]);
    expect(ruleChecks('Too short.')).toEqual([
      'The write-up is very short.',
      'No links to sources.',
    ]);
    expect(ruleChecks(`${'Long text without any links at all. '.repeat(10)}`)).toEqual([
      'No links to sources.',
    ]);
    expect(ruleChecks(`${'See https://a.test for more. '.repeat(10)}`)).toEqual([
      'No sources section at the end.',
    ]);
    expect(ruleChecks(`I couldn't find reliable information. ${good}`)).toContain(
      'It says it could not do (part of) the research.',
    );
  });

  it('reads the second look, with rule problems capping the confidence', () => {
    expect(parseReview('{"confidence":"high","issues":[]}', [])).toEqual({
      confidence: 'high',
      issues: [],
      reviewed: true,
    });
    expect(
      parseReview(
        'Here you go: {"confidence": "low", "issues": ["The K552 is now £45, not £35."]}',
        [],
      ),
    ).toEqual({ confidence: 'low', issues: ['The K552 is now £45, not £35.'], reviewed: true });
    expect(
      parseReview('{"confidence":"high","issues":[]}', ['No sources section at the end.']),
    ).toMatchObject({
      confidence: 'medium',
      issues: ['No sources section at the end.'],
    });
    expect(parseReview('not json', ['The write-up is very short.'])).toEqual({
      confidence: 'low',
      issues: ['The write-up is very short.'],
      reviewed: false,
    });
    expect(rulesOnly([])).toEqual({ confidence: 'medium', issues: [], reviewed: false });
    expect(reviewPrompt('keyboards', good)).toMatch(
      /^You are checking a research write-up[\s\S]*keyboards[\s\S]*Redragon/,
    );
  });

  it('puts a clear line at the top of the note', () => {
    expect(checkHeader({ confidence: 'high', issues: [], reviewed: true })).toBe(
      '✓ Checked by a second look: the key facts check out.',
    );
    expect(
      checkHeader({ confidence: 'low', issues: ['Price is out of date.'], reviewed: true }),
    ).toBe('⚠ Checked by a second look: treat this with care.\n- Price is out of date.');
    expect(checkHeader({ confidence: 'medium', issues: [], reviewed: false })).toBe(
      "⚠ Checked by rules only: nothing specific looks wrong, but the key facts weren't confirmed.",
    );
  });
});

describe('the write-up is the final answer, not the notes on the way', () => {
  it('keeps the text after the last search', () => {
    expect(
      finalText([
        { type: 'text', text: "I'll start by searching several shops." },
        { type: 'server_tool_use' },
        { type: 'web_search_tool_result' },
        { type: 'text', text: 'The snapshots are old, so I will fetch pages.' },
        { type: 'server_tool_use' },
        { type: 'web_fetch_tool_result' },
        { type: 'text', text: '# Cheapest Switch OLED\n' },
        { type: 'text', text: 'Argos: £279.' },
      ]),
    ).toBe('# Cheapest Switch OLED\nArgos: £279.');
    expect(finalText([{ type: 'text', text: ' Just an answer. ' }])).toBe('Just an answer.');
    // Nothing after the last search: fall back to all the text rather than nothing.
    expect(finalText([{ type: 'text', text: 'Notes.' }, { type: 'server_tool_use' }])).toBe(
      'Notes.',
    );
  });
});
