import { useState } from 'react';
import { TRY_ITEMS, type TryItem } from '@shared/try-list';
import { Panel } from '@renderer/components/panels/Panel';
import { useUiStore } from '@renderer/stores/uiStore';

const SAVED = 'alton.tried';
type Marks = Record<string, 'ok' | 'problem'>;

function load(): Marks {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(SAVED) ?? '{}');
    return v && typeof v === 'object' ? (v as Marks) : {};
  } catch {
    return {};
  }
}

/** New features: what to try, how, and whether it worked. Kept on this PC. */
export function TryTab() {
  const [marks, setMarks] = useState<Marks>(load);
  const { setTab, openSettings } = useUiStore();
  const mark = (id: string, as: 'ok' | 'problem'): void => {
    // Pressing the same mark again takes it off.
    const next: Marks =
      marks[id] === as
        ? Object.fromEntries(Object.entries(marks).filter(([k]) => k !== id))
        : { ...marks, [id]: as };
    setMarks(next);
    localStorage.setItem(SAVED, JSON.stringify(next));
  };
  const open = (to: TryItem['to']): void => {
    if (to === 'keys') openSettings('keys');
    else if (to) setTab(to);
  };
  const left = TRY_ITEMS.filter((i) => !marks[i.id]).length;

  return (
    <div className="mx-auto w-full max-w-[820px]">
      <Panel code="SEC.24" title="New features to try">
        <p className="mb-2 text-[12px] text-text-muted">
          {left ? `${left} still to try.` : 'All tried.'} Mark each one. If something has a problem,
          tell Claude which and what happened.
        </p>
        <ul>
          {TRY_ITEMS.map((i) => (
            <li key={i.id} className="border-b border-line/30 py-3 last:border-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 flex-1 text-[13px] font-medium text-text-primary">
                  {i.title}
                </span>
                {i.to && (
                  <button type="button" className="hud-button" onClick={() => open(i.to)}>
                    Open
                  </button>
                )}
                <button
                  type="button"
                  className={`hud-button ${marks[i.id] === 'ok' ? '!border-ok !text-ok' : ''}`}
                  aria-pressed={marks[i.id] === 'ok'}
                  onClick={() => mark(i.id, 'ok')}
                >
                  Works
                </button>
                <button
                  type="button"
                  className={`hud-button ${marks[i.id] === 'problem' ? '!border-alert !text-alert' : ''}`}
                  aria-pressed={marks[i.id] === 'problem'}
                  onClick={() => mark(i.id, 'problem')}
                >
                  Problem
                </button>
              </div>
              <p className="mt-1 text-[12px] leading-snug text-text-muted">{i.how}</p>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
