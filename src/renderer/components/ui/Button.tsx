import { Loader2 } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

const VARIANT: Record<ButtonVariant, string> = {
  primary: 'border-accent bg-accent/15 text-accent hover:bg-accent/25',
  secondary: '',
  ghost: 'border-transparent bg-transparent hover:border-line',
  danger: 'border-alert/60 text-alert hover:bg-alert/10',
};

/** Alton's one button (Stage B kit): the HUD button look, four variants, two sizes, an optional
 *  icon, and a busy state that keeps its width and tells screen readers it's working. */
export function Button({
  variant = 'secondary',
  size = 'md',
  icon,
  busy = false,
  children,
  className = '',
  disabled,
  type = 'button',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: 'sm' | 'md';
  icon?: ReactNode;
  busy?: boolean;
}) {
  return (
    <button
      type={type}
      aria-busy={busy || undefined}
      disabled={disabled || busy}
      className={`hud-button inline-flex items-center justify-center gap-2 ${size === 'sm' ? '!px-2 !py-0.5' : ''} ${VARIANT[variant]} ${className}`}
      {...rest}
    >
      {busy ? (
        <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden />
      ) : (
        icon
      )}
      {children}
    </button>
  );
}
