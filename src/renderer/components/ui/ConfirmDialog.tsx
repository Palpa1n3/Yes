import { useEffect, useId, useRef, useState } from 'react';
import { create } from 'zustand';

/** In-app confirmation (Stage B kit), replacing the browser's plain confirm() pop-up: a proper
 *  dialog in Alton's look, keyboard and screen-reader friendly, with an optional "type this to
 *  confirm" word for destructive steps (Clean Mods' second confirmation will use it).
 *
 *    if (await askConfirm({ title: 'Hand back?', body: '…', confirm: 'Hand back' })) { … }
 */
export interface ConfirmOptions {
  title: string;
  body?: string;
  /** The confirm button's words (default "Continue"). */
  confirm?: string;
  cancel?: string;
  /** Red confirm button for destructive actions. */
  danger?: boolean;
  /** The user must type exactly this (e.g. a game's name) before confirming. */
  typeToConfirm?: string;
}

interface Pending extends ConfirmOptions {
  resolve(ok: boolean): void;
}

const useConfirmStore = create<{ pending: Pending | null }>(() => ({ pending: null }));

/** Ask, and wait for the answer (false if dismissed). One dialog at a time. */
export function askConfirm(o: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    useConfirmStore.getState().pending?.resolve(false);
    useConfirmStore.setState({ pending: { ...o, resolve } });
  });
}

/** Mounted once in the app (App.tsx); shows whatever askConfirm asked. */
export function ConfirmHost() {
  const pending = useConfirmStore((s) => s.pending);
  const [typed, setTyped] = useState('');
  const titleId = useId();
  const bodyId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setTyped('');
    if (!pending) return;
    // Focus the safe choice first (or the box to type in).
    (pending.typeToConfirm ? inputRef.current : cancelRef.current)?.focus();
  }, [pending]);

  if (!pending) return null;
  const done = (ok: boolean): void => {
    useConfirmStore.setState({ pending: null });
    pending.resolve(ok);
  };
  const needs = pending.typeToConfirm;
  const ready = !needs || typed.trim().toLowerCase() === needs.trim().toLowerCase();

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-void/70 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) done(false);
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={pending.body ? bodyId : undefined}
        className="hud-panel w-full max-w-md p-5"
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            done(false);
          }
          // Keep Tab inside the dialog.
          if (e.key === 'Tab') {
            const f = [...e.currentTarget.querySelectorAll<HTMLElement>('button, input')].filter(
              (x) => !x.hasAttribute('disabled'),
            );
            const first = f[0];
            const last = f[f.length - 1];
            if (e.shiftKey && document.activeElement === first) {
              e.preventDefault();
              last?.focus();
            } else if (!e.shiftKey && document.activeElement === last) {
              e.preventDefault();
              first?.focus();
            }
          }
        }}
      >
        <h2 id={titleId} className="text-[15px] text-text-primary">
          {pending.title}
        </h2>
        {pending.body ? (
          <p
            id={bodyId}
            className="mt-2 whitespace-pre-line text-[13px] leading-snug text-text-muted"
          >
            {pending.body}
          </p>
        ) : null}
        {needs ? (
          <label className="mt-4 block text-[12px] text-text-muted">
            Type <b className="text-text-primary">{needs}</b> to confirm
            <input
              ref={inputRef}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && ready) done(true);
              }}
              className="mt-1 h-8 w-full rounded-[6px] border border-line bg-panel-raised px-2 text-[13px] text-text-primary focus:border-accent focus:outline-none"
              autoComplete="off"
              spellCheck={false}
            />
          </label>
        ) : null}
        <div className="mt-5 flex justify-end gap-2">
          <button ref={cancelRef} type="button" className="hud-button" onClick={() => done(false)}>
            {pending.cancel ?? 'Cancel'}
          </button>
          <button
            type="button"
            disabled={!ready}
            className={`hud-button ${pending.danger ? 'border-alert/60 text-alert hover:bg-alert/10' : 'border-accent bg-accent/15 text-accent'}`}
            onClick={() => done(true)}
          >
            {pending.confirm ?? 'Continue'}
          </button>
        </div>
      </div>
    </div>
  );
}
