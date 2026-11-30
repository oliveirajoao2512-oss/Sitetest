import { ArrowLeftRight, CreditCard } from 'lucide-react';
import { categoryIcon } from '../lib/categoryIcons';
import { dayLabel, monthLabel } from '../../../shared/dates';
import type { Transaction } from '../api/types';
import { Money, PersonChip, personOf } from '../lib/ui';
import { useApp } from './AppContext';

export function txTitle(t: Transaction) {
  if (t.type === 'pagamento_fatura') {
    return `Fatura ${t.card_name ?? 'do cartão'}${t.invoice_reference_month ? ` de ${monthLabel(t.invoice_reference_month).split(' de ')[0]}` : ''}`;
  }
  if (t.description) return t.description;
  if (t.type === 'transferencia') return t.to_account_type === 'investimento' ? 'Aporte' : 'Transferência';
  return t.category_name ?? 'Lançamento';
}

export function TxAmount({ t, className = '' }: { t: Transaction; className?: string }) {
  if (t.type === 'receita') return <Money cents={t.amount_cents} sign="+" className={`font-semibold text-income ${className}`} />;
  if (t.type === 'despesa') return <Money cents={t.amount_cents} sign="−" className={`font-semibold text-ink ${className}`} />;
  return <Money cents={t.amount_cents} className={`font-semibold text-ink-2 ${className}`} />;
}

/** Onde o dinheiro passou: conta, transferência entre contas ou cartão. */
export function txWhere(t: Transaction) {
  if (t.type === 'transferencia') return `${t.account_name} para ${t.to_account_name}`;
  if (t.type === 'pagamento_fatura') return `pago com ${t.account_name}`;
  if (t.card_id) return `${t.card_name}${t.installments > 1 ? `, em ${t.installments}x` : ', crédito'}`;
  return t.account_name ?? '';
}

function Initial({ t }: { t: Transaction }) {
  if (t.type === 'transferencia' || t.type === 'pagamento_fatura') {
    const I = t.type === 'transferencia' ? ArrowLeftRight : CreditCard;
    return <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-bg text-ink-2"><I size={17} /></span>;
  }
  const Icon = categoryIcon(t.category_id, t.category_parent_id);
  const label = (t.parent_category_name ?? t.category_name ?? '?').slice(0, 2);
  return (
    <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-bold ${t.type === 'receita' ? 'bg-income/10 text-income' : 'bg-bg text-ink-2'}`}>
      {Icon ? <Icon size={18} aria-hidden /> : label}
    </span>
  );
}

export function TxRow({ t, onOpen }: { t: Transaction; onOpen: (id: string) => void }) {
  const { users } = useApp();
  const p = personOf(t.scope, t.responsible_user_id, users);
  const where = txWhere(t);
  const what = t.type === 'transferencia' || t.type === 'pagamento_fatura' ? null : (t.parent_category_name ? `${t.parent_category_name} / ${t.category_name}` : t.category_name);
  return (
    <button type="button" onClick={() => onOpen(t.id)}
      className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left transition-colors hover:bg-bg">
      <Initial t={t} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{txTitle(t)}</span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-2">
          {what && <span className="truncate">{what}</span>}
          <span className="truncate text-ink-3">{where}</span>
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1">
        <TxAmount t={t} />
        {t.type !== 'pagamento_fatura' && <PersonChip name={p.name} color={p.color} />}
      </span>
    </button>
  );
}

/** Lista agrupada por dia, com o total de saídas e entradas de cada dia. */
export function TxGroupedList({ items, onOpen }: { items: Transaction[]; onOpen: (id: string) => void }) {
  const groups: { date: string; items: Transaction[] }[] = [];
  for (const t of items) {
    const g = groups.at(-1);
    if (g && g.date === t.date) g.items.push(t); else groups.push({ date: t.date, items: [t] });
  }
  return (
    <div className="flex flex-col gap-5">
      {groups.map(g => {
        const out = g.items.filter(t => t.type === 'despesa').reduce((s, t) => s + t.amount_cents, 0);
        return (
          <section key={g.date}>
            <div className="flex items-baseline justify-between px-2 pb-1">
              <h3 className="text-sm font-semibold text-ink-2 first-letter:uppercase">{dayLabel(g.date)}</h3>
              {out > 0 && <span className="text-xs text-ink-3">saídas <Money cents={out} /></span>}
            </div>
            <div className="flex flex-col">
              {g.items.map(t => <TxRow key={t.id} t={t} onOpen={onOpen} />)}
            </div>
          </section>
        );
      })}
    </div>
  );
}
