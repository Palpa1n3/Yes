import { AlertTriangle, Inbox } from 'lucide-react';
import type { ReactNode } from 'react';

/** Nothing to show yet (Stage B kit): what this is, and what to do next. */
export function EmptyState({
  title,
  children,
  action,
  icon,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-8 text-center" role="status">
      <span className="text-text-muted" aria-hidden>
        {icon ?? <Inbox className="h-6 w-6" />}
      </span>
      <p className="text-[13px] text-text-primary">{title}</p>
      {children ? (
        <p className="max-w-sm text-[12px] leading-snug text-text-muted">{children}</p>
      ) : null}
      {action}
    </div>
  );
}

/** Something went wrong (Stage B kit): says what, and offers a retry when there is one. */
export function ErrorState({
  title = 'That didn’t work',
  children,
  onRetry,
}: {
  title?: string;
  children?: ReactNode;
  onRetry?: () => void;
}) {
  return (
    <div
      className="flex items-start gap-3 rounded-[4px] border border-alert/50 px-3 py-3 text-[12px]"
      role="alert"
    >
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-alert" aria-hidden />
      <div className="min-w-0">
        <p className="text-text-primary">{title}</p>
        {children ? <p className="mt-1 leading-snug text-text-muted">{children}</p> : null}
        {onRetry ? (
          <button type="button" className="hud-button mt-2 !py-0.5" onClick={onRetry}>
            Try again
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** Loading placeholder lines (Stage B kit); still for reduced motion. */
export function Skeleton({ lines = 3, label = 'Loading' }: { lines?: number; label?: string }) {
  return (
    <div role="status" aria-label={label} className="space-y-2">
      {Array.from({ length: lines }, (_, i) => (
        <div
          key={i}
          className="h-3 animate-pulse rounded-[3px] bg-line/40 motion-reduce:animate-none"
          style={{ width: `${90 - i * 15}%` }}
        />
      ))}
    </div>
  );
}
