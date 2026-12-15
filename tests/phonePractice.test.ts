// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { logPractice, progress, type Practice } from '@shared/guitar';
import { applyRecords, detectChanges, mergeRecords, type LifeData } from '@shared/life-sync';
import { app } from '../phone/src/app';
import { renderPractice, wirePractice } from '../phone/src/practice';
import { S } from '../phone/src/state';
import { runPhoneTool } from '../phone/src/tools';

const NOTHING: LifeData = {
  people: [],
  payslips: [],
  priceWatches: [],
  reminders: [],
  pay: [],
  sleep: [],
  payday: [],
  shifts: [],
  workNotes: [],
  work: [],
  commitments: [],
  practice: [],
};

describe('guitar practice on both devices', () => {
  it('keeps both devices’ minutes for the same day', () => {
    const phone = {
      ...NOTHING,
      practice: [{ id: '2026-12-14-phone', day: '2026-12-14', minutes: 10 }],
    };
    const sent = detectChanges(phone, {}, 100);
    const pc = mergeRecords(
      {
        'practice:2026-12-14-pc': {
          id: 'practice:2026-12-14-pc',
          updatedAt: 50,
          data: { id: '2026-12-14-pc', day: '2026-12-14', minutes: 20 },
        },
      },
      sent.records,
    ).store;
    const back = applyRecords(phone, sent.meta, Object.values(pc));
    const log = back.data.practice as Practice[];
    expect(log.reduce((n, p) => n + p.minutes, 0)).toBe(30);
    expect(progress(log, new Date(2026, 11, 14, 20).getTime())).toMatchObject({ daysThisWeek: 1 });
  });

  it('the phone’s Alton logs a practice and draws a chord', () => {
    const state = { people: [], memories: [], lists: [], country: '44', android: true };
    const logged = runPhoneTool('guitar', { action: 'log', minutes: 25 }, state).practice;
    expect(logged?.[0]).toMatchObject({ minutes: 25, id: expect.stringMatching(/-phone$/) });
    const chord = runPhoneTool('guitar', { action: 'chord', chord: 'a minor' }, state);
    expect(chord.result).toContain('Am');
    expect(chord.practice).toBeUndefined();
  });

  describe('the card', () => {
    beforeEach(() => {
      document.body.innerHTML = `<p id="practiceStreak"></p><select id="practiceChord"></select>
        <pre id="practiceShape"></pre><p id="practiceTip"></p>
        <select id="practiceLevel"><option value="beginner"></option></select>
        <input id="practiceMinutes" value="20" /><button id="practicePlanGo"></button>
        <div id="practicePlanBox"></div><button id="practiceLog"></button>
        <button id="practiceUndo" hidden></button><div id="toast"></div>`;
      S.practice = [];
      app.save = vi.fn();
    });

    it('shows a chord, plans a session and logs it', () => {
      wirePractice();
      renderPractice();
      const $ = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
      expect($('practiceShape').textContent).toContain('●');
      expect($('practiceStreak').textContent).toBe('Nothing logged yet.');
      $('practicePlanGo').click();
      expect($('practicePlanBox').children.length).toBeGreaterThan(2);
      $('practiceLog').click();
      expect($('practiceStreak').textContent).toContain('1 day in a row · 20 minutes');
      expect(app.save).toHaveBeenCalled();
    });

    it('shows the log as soon as the app opens', () => {
      S.practice = logPractice([], 15, undefined, Date.now(), 'phone');
      wirePractice();
      expect(document.getElementById('practiceStreak')?.textContent).toContain('15 minutes');
    });

    it('takes back only what the last press added', () => {
      wirePractice();
      const undo = document.getElementById('practiceUndo') as HTMLElement;
      const press = (): void => (document.getElementById('practiceLog') as HTMLElement).click();
      press();
      press();
      undo.click();
      expect(S.practice.map((p) => p.minutes)).toEqual([20]);
      expect(undo.hidden).toBe(true);
      press();
      S.practice = [{ ...S.practice[0]!, minutes: 45 }]; // Alton logged 5 more meanwhile
      undo.click();
      expect(S.practice.map((p) => p.minutes)).toEqual([25]);
    });

    it('removes the day when the only practice was a mistake', () => {
      wirePractice();
      (document.getElementById('practiceLog') as HTMLElement).click();
      const sent = detectChanges({ ...NOTHING, practice: S.practice }, {}, 100);
      (document.getElementById('practiceUndo') as HTMLElement).click();
      expect(S.practice).toEqual([]);
      // the PC, which already had it, is told it has gone
      expect(detectChanges(NOTHING, sent.meta, 200).records).toEqual([
        expect.objectContaining({ deleted: true }),
      ]);
    });
  });
});
