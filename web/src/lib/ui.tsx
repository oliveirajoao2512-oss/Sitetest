import { X } from 'lucide-react';
import {
  createContext, useCallback, useContext, useEffect, useId, useRef, useState,
  type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes,
} from 'react';
import { formatBRL } from '../../../shared/money';
import type { User } from '../api/types';

/* ---------- pessoas: cor significa pessoa ---------- */

export const SHARED_COLOR = '#C08A1E';

export function personOf(scope: string | null, responsibleId: string | null, users: User[]) {
  if (scope === 'compartilhado' || !responsibleId) return { name: 'Casal', color: SHARED_COLOR, shared: true };
  const u = users.find(x => x.id === responsibleId);
  return { name: u?.name ?? '—', color: u?.color ?? '#8A8FA3', shared: false };
}

export function PersonDot({ color, size = 8 }: { color: string; size?: number }) {
  return <span aria-hidden className="inline-block shrink-0 rounded-full" style={{ width: size, height: size, background: color }} />;
}

export function PersonChip({ name, color }: { name: string; color: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-bg px-2 py-0.5 text-xs font-medium text-ink-2">
      <PersonDot color={color} size={7} />{name}
    </span>
  );
}

/** Marca: dois círculos que se sobrepõem, nas cores das duas pessoas. */
export function LogoMark({ users, size = 28 }: { users: User[]; size?: number }) {
  const a = users[0]?.color ?? '#7c3aed';
  const b = users[1]?.color ?? '#0891b2';
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <circle cx="12" cy="16" r="9" fill={a} />
      <circle cx="20" cy="16" r="9" fill={b} fillOpacity="0.85" />
    </svg>
  );
}

/* ---------- dinheiro ---------- */

export function Money({ cents, className = '', sign }: { cents: number; className?: string; sign?: '+' | '−' }) {
  return <span className={`tnum ${className}`}>{sign ? `${sign} ` : ''}{formatBRL(cents)}</span>;
}

export function MoneyInput({ value, onChange, id, autoFocus, invalid }: {
  value: number; onChange: (cents: number) => void; id?: string; autoFocus?: boolean; invalid?: boolean;
}) {
  return (
    <input
      id={id}
      inputMode="numeric"
      autoComplete="off"
      autoFocus={autoFocus}
      aria-invalid={invalid || undefined}
      value={formatBRL(value)}
      onChange={e => {
        const digits = e.target.value.replace(/\D/g, '').slice(0, 12);
        onChange(digits ? parseInt(digits, 10) : 0);
      }}
      onFocus={e => { const el = e.currentTarget; requestAnimationFrame(() => el.setSelectionRange(el.value.length, el.value.length)); }}
      className={`tnum w-full bg-transparent text-4xl font-semibold tracking-tight outline-none focus-visible:outline-none ${value === 0 ? 'text-ink-3' : 'text-ink'}`}
    />
  );
}

/* ---------- controles ---------- */

type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
const BTN: Record<BtnVariant, string> = {
  primary: 'bg-ink text-white hover:bg-ink/90 disabled:bg-ink/40',
  secondary: 'bg-surface text-ink border border-line-strong hover:bg-bg disabled:text-ink-3',
  ghost: 'text-ink-2 hover:bg-bg hover:text-ink',
  danger: 'bg-danger text-white hover:bg-danger/90 disabled:bg-danger/40',
};

export function Button({ variant = 'primary', className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant }) {
  return (
    <button
      type="button"
      {...rest}
      className={`inline-flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors disabled:cursor-not-allowed ${BTN[variant]} ${className}`}
    />
  );
}

export function Field({ label, hint, error, children, htmlFor }: { label: string; hint?: string; error?: string; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-sm font-medium text-ink-2">{label}</label>
      {children}
      {error ? <p className="text-sm text-danger">{error}</p> : hint ? <p className="text-xs text-ink-3">{hint}</p> : null}
    </div>
  );
}

const control = 'h-11 w-full rounded-xl border border-line-strong bg-surface px-3 text-[15px] text-ink outline-none transition-colors focus:border-ink aria-[invalid=true]:border-danger';

export function TextInput(props: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  const { invalid, className = '', ...rest } = props;
  return <input {...rest} aria-invalid={invalid || undefined} className={`${control} ${className}`} />;
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }) {
  const { invalid, className = '', ...rest } = props;
  return <select {...rest} aria-invalid={invalid || undefined} className={`${control} appearance-none bg-[length:16px] bg-[right_12px_center] bg-no-repeat pr-9 ${className}`}
    style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%235B6075' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")" }} />;
}

/** Botões lado a lado em que só um fica marcado. */
export function Segmented<T extends string>({ value, onChange, options, label, size = 'md' }: {
  value: T; onChange: (v: T) => void; label: string; size?: 'sm' | 'md';
  options: { value: T; label: ReactNode }[];
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-xl bg-bg p-1">
      {options.map(o => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 font-semibold transition-colors ${size === 'sm' ? 'h-8 text-xs' : 'h-9 text-sm'} ${value === o.value ? 'bg-surface text-ink shadow-[0_1px_2px_rgba(26,28,43,0.12)]' : 'text-ink-2 hover:text-ink'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Spinner({ label = 'Carregando' }: { label?: string }) {
  return (
    <div role="status" className="flex items-center justify-center py-16 text-ink-3">
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-line-strong border-t-ink" />
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function ErrorBox({ children }: { children: ReactNode }) {
  return <div role="alert" className="rounded-xl border border-danger/30 bg-danger/5 px-3 py-2.5 text-sm text-danger">{children}</div>;
}

/* ---------- folha (modal) ---------- */

export function Sheet({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const titleId = useId();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; prev?.focus?.(); };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 sm:items-center sm:p-6" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId}
        className="sheet-in flex max-h-[92dvh] w-full flex-col rounded-t-[var(--radius-hero)] bg-surface shadow-[0_12px_40px_rgba(26,28,43,0.25)] sm:max-w-lg sm:rounded-[var(--radius-hero)]">
        <div className="flex items-center justify-between px-5 pb-2 pt-4">
          <h2 id={titleId} className="text-lg font-bold">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Fechar" className="-mr-2 rounded-lg p-2 text-ink-2 hover:bg-bg"><X size={20} /></button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 pb-4">{children}</div>
        {footer && <div className="border-t border-line px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</div>}
      </div>
    </div>
  );
}

/* ---------- avisos (toasts) ---------- */

type Toast = { id: number; text: string; tone: 'ok' | 'warn' | 'info' };
const ToastCtx = createContext<(text: string, tone?: Toast['tone']) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((text: string, tone: Toast['tone'] = 'ok') => {
    const id = Date.now() + Math.random();
    setToasts(t => [...t.slice(-2), { id, text, tone }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), tone === 'warn' ? 7000 : 3500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-3 z-[60] flex flex-col items-center gap-2 px-4 pt-[env(safe-area-inset-top)] lg:bottom-6 lg:top-auto lg:items-end lg:pr-6">
        {toasts.map(t => (
          <div key={t.id} className={`toast-in pointer-events-auto max-w-sm rounded-xl px-4 py-3 text-sm font-medium shadow-[0_8px_24px_rgba(26,28,43,0.18)] ${t.tone === 'warn' ? 'bg-[#FFF6E5] text-[#6B4708] ring-1 ring-[#F0D6A0]' : 'bg-ink text-white'}`}>
            {t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export function EmptyState({ title, text, action }: { title: string; text: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-[var(--radius-panel)] border border-dashed border-line-strong bg-surface p-6">
      <div>
        <p className="font-semibold">{title}</p>
        <p className="mt-1 text-sm text-ink-2">{text}</p>
      </div>
      {action}
    </div>
  );
}

export function Panel({ title, action, children, className = '' }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-[var(--radius-panel)] border border-line bg-surface ${className}`}>
      {title && (
        <div className="flex items-center justify-between px-5 pt-4">
          <h2 className="text-[15px] font-bold">{title}</h2>
          {action}
        </div>
      )}
      <div className="p-5 pt-3">{children}</div>
    </section>
  );
}
