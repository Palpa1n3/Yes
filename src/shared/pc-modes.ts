/** The four PC modes: what each one changes, said before it happens. Pure; tested in
 *  tests/main/pc-modes.test.ts. */
export type PcMode = 'gaming' | 'work' | 'quiet' | 'performance';

export const PC_MODES: Record<PcMode, { label: string; changes: string[] }> = {
  gaming: {
    label: 'Gaming',
    changes: [
      'Starts gaming mode with your Settings › Gaming choices (power plan, apps to close).',
      'Alton shows messages instead of speaking over the game, if you set it to.',
    ],
  },
  work: {
    label: 'Work',
    changes: [
      'Balanced power plan, graphics card at its normal limit.',
      'Puts your windows where your saved layout called “Work” has them, if you saved one.',
    ],
  },
  quiet: {
    label: 'Quiet',
    changes: [
      'Power saver plan.',
      'Holds the graphics card to a lower power limit, so it runs cooler and quieter (Windows asks you to confirm).',
    ],
  },
  performance: {
    label: 'Performance',
    changes: ['Highest-performance power plan, graphics card at its normal limit (never above).'],
  },
};

export function parsePcMode(v: unknown): PcMode | null {
  const m = String(v ?? '').toLowerCase();
  return Object.hasOwn(PC_MODES, m) ? (m as PcMode) : null;
}

export interface PcModeState {
  mode: PcMode | null;
  label: string | null;
  since: number;
}
