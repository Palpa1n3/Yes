import { describe, expect, it } from 'vitest';
import { finishReply, needsPc, type PhoneMessage } from '@shared/phone';

const waiting = (): PhoneMessage => ({
  role: 'assistant',
  text: 'Half an ans',
  at: 1,
  pc: true,
  job: 'job-1',
});

describe('phone: a reply cut off from the PC', () => {
  it('takes the rest once the PC has finished', () => {
    const m = waiting();
    expect(finishReply(m, { text: 'Half an answer.', done: true, sources: [] })).toBe(true);
    expect(m.text).toBe('Half an answer.');
    expect(m.job).toBeUndefined();
  });

  it('keeps waiting while the PC is still working', () => {
    const m = waiting();
    expect(finishReply(m, { text: 'Half an answ', done: false })).toBe(true);
    expect(m.job).toBe('job-1');
  });

  it('keeps what it has when the PC has forgotten the job', () => {
    const m = waiting();
    finishReply(m, null);
    expect(m.text).toContain('Half an ans');
    expect(m.text).toContain('open this chat on your PC');
    expect(m.job).toBeUndefined();
  });

  it('knows which requests are no use without the PC', () => {
    for (const t of [
      'open spotify on my PC',
      'what mods need updating?',
      'shut down my computer',
      'is Steam still downloading?',
    ])
      expect(needsPc(t), t).toBe(true);
    for (const t of ['what’s the capital of France?', 'add milk to my list', 'text Sam I’m late'])
      expect(needsPc(t), t).toBe(false);
  });
});
