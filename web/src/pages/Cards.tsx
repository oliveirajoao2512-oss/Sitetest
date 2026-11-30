import { CreditCard, Pencil, Plus } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { monthLabel, shortDate, todayISO } from '../../../shared/dates';
import { formatBRL } from '../../../shared/money';
import { ApiError } from '../api/client';
import { useAccounts, useCards, useInvoice, useSaveCard, useSaveTransaction } from '../api/hooks';
import type { Card, Invoice, InvoiceStatus } from '../api/types';
import { useApp } from '../components/AppContext';
import { categoryIcon } from '../lib/categoryIcons';
import {
  Button, EmptyState, ErrorBox, Field, Money, MoneyInput, PersonChip, PersonDot, Segmented, Select, Sheet, Spinner, TextInput, personOf, useToast,
} from '../lib/ui';

const STATUS: Record<InvoiceStatus, { label: string; cls: string }> = {
  aberta: { label: 'aberta', cls: 'bg-bg text-ink-2' },
  fechada: { label: 'fechada, a pagar', cls: 'bg-[#FFF6E5] text-[#6B4708]' },
  paga: { label: 'paga', cls: 'bg-income/10 text-income' },
  vencida: { label: 'vencida', cls: 'bg-danger/10 text-danger' },
};

const monthName = (ref: string) => monthLabel(ref).split(' de ')[0];

function StatusBadge({ s }: { s: InvoiceStatus }) {
  return <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${STATUS[s].cls}`}>{STATUS[s].label}</span>;
}

/* ---------- cadastro ---------- */

function CardForm({ initial, onClose }: { initial?: Card; onClose: () => void }) {
  const { me, users } = useApp();
  const accounts = useAccounts();
  const save = useSaveCard();
  const toast = useToast();
  const [name, setName] = useState(initial?.name ?? '');
  const [holder, setHolder] = useState(initial?.holder_user_id ?? me.id);
  const [limit, setLimit] = useState(initial?.limit_cents ?? 0);
  const [closing, setClosing] = useState(initial?.closing_day ?? 1);
  const [due, setDue] = useState(initial?.due_day ?? 10);
  const [payAccount, setPayAccount] = useState(initial?.default_payment_account_id ?? '');
  const [archived, setArchived] = useState(!!initial?.archived);
  const [error, setError] = useState<string | null>(null);
  const days = Array.from({ length: 31 }, (_, i) => i + 1);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!name.trim()) return setError('Informe o nome do cartão.');
    try {
      await save.mutateAsync({
        id: initial?.id,
        data: { name: name.trim(), holder_user_id: holder, limit_cents: limit, closing_day: closing, due_day: due, default_payment_account_id: payAccount || null, archived },
      });
      toast(initial ? 'Cartão atualizado' : 'Cartão cadastrado');
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível salvar.');
    }
  }

  return (
    <Sheet title={initial ? 'Editar cartão' : 'Novo cartão'} onClose={onClose}
      footer={
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={onClose}>Cancelar</Button>
          <Button type="submit" form="card-form" className="flex-[2]" disabled={save.isPending}>
            {save.isPending ? 'Salvando…' : initial ? 'Salvar cartão' : 'Cadastrar cartão'}
          </Button>
        </div>
      }>
      <form id="card-form" onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <Field label="Nome" htmlFor="card-name" hint="Ex.: Nubank do João, Inter da Esposa">
          <TextInput id="card-name" value={name} maxLength={60} autoFocus={!initial} onChange={e => setName(e.target.value)} />
        </Field>
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-ink-2">Titular</span>
          <Segmented<string> label="Titular" value={holder} onChange={setHolder}
            options={users.map(u => ({ value: u.id, label: <><PersonDot color={u.color ?? '#8A8FA3'} />{u.name}</> }))} />
        </div>
        <div className="rounded-2xl border border-line px-4 py-3 transition-colors focus-within:border-ink">
          <label htmlFor="card-limit" className="text-sm font-medium text-ink-2">Limite total</label>
          <MoneyInput id="card-limit" value={limit} onChange={setLimit} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Dia de fechamento" htmlFor="card-close" hint="No app do banco: “melhor dia de compra”">
            <Select id="card-close" value={closing} onChange={e => setClosing(Number(e.target.value))}>
              {days.map(d => <option key={d} value={d}>Dia {d}</option>)}
            </Select>
          </Field>
          <Field label="Dia de vencimento" htmlFor="card-due">
            <Select id="card-due" value={due} onChange={e => setDue(Number(e.target.value))}>
              {days.map(d => <option key={d} value={d}>Dia {d}</option>)}
            </Select>
          </Field>
        </div>
        <Field label="Conta que costuma pagar a fatura" htmlFor="card-pay" hint="Opcional. Vem marcada ao pagar a fatura.">
          <Select id="card-pay" value={payAccount} onChange={e => setPayAccount(e.target.value)}>
            <option value="">Nenhuma</option>
            {accounts.data?.filter(a => !a.archived && a.type !== 'investimento').map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
          </Select>
        </Field>
        {initial && (
          <>
            <p className="text-xs text-ink-3">Mudar o fechamento ou o vencimento vale para as próximas compras; as já lançadas continuam nas faturas onde estão.</p>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={archived} onChange={e => setArchived(e.target.checked)} className="h-4 w-4 accent-[var(--color-ink)]" />
              Arquivar cartão (não aparece para novas compras)
            </label>
          </>
        )}
        {error && <ErrorBox>{error}</ErrorBox>}
      </form>
    </Sheet>
  );
}

/* ---------- pagar fatura ---------- */

function PayInvoice({ card, invoice, onClose }: { card: Card; invoice: Invoice; onClose: () => void }) {
  const accounts = useAccounts();
  const save = useSaveTransaction();
  const toast = useToast();
  const key = useRef(crypto.randomUUID());
  const [amount, setAmount] = useState(Math.max(0, invoice.amount_due_cents));
  const [date, setDate] = useState(todayISO());
  const [accountId, setAccountId] = useState(card.default_payment_account_id ?? '');
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (amount <= 0) return setError('Informe o valor pago.');
    if (!accountId) return setError('Escolha a conta de onde saiu o pagamento.');
    try {
      await save.mutateAsync({
        idempotencyKey: key.current,
        data: { type: 'pagamento_fatura', amount_cents: amount, date, description: '', account_id: accountId, card_id: card.id, invoice_id: invoice.invoice_id },
      });
      toast('Pagamento registrado');
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível registrar o pagamento.');
    }
  }

  return (
    <Sheet title={`Pagar fatura de ${monthName(invoice.reference_month)}`} onClose={onClose}
      footer={
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={onClose}>Cancelar</Button>
          <Button type="submit" form="pay-form" className="flex-[2]" disabled={save.isPending}>{save.isPending ? 'Registrando…' : 'Registrar pagamento'}</Button>
        </div>
      }>
      <form id="pay-form" onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <p className="text-sm text-ink-2">
          {card.name}, vence {shortDate(invoice.due_date)}. Total a pagar: <Money cents={Math.max(0, invoice.amount_due_cents)} className="font-semibold text-ink" />.
        </p>
        <div className="rounded-2xl border border-line px-4 py-3 transition-colors focus-within:border-ink">
          <label htmlFor="pay-amount" className="text-sm font-medium text-ink-2">Valor pago</label>
          <MoneyInput id="pay-amount" value={amount} onChange={setAmount} autoFocus />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Data" htmlFor="pay-date">
            <TextInput id="pay-date" type="date" value={date} onChange={e => setDate(e.target.value)} />
          </Field>
          <Field label="Pago com" htmlFor="pay-acc">
            <Select id="pay-acc" value={accountId} onChange={e => setAccountId(e.target.value)}>
              <option value="">Conta…</option>
              {accounts.data?.filter(a => !a.archived).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
            </Select>
          </Field>
        </div>
        <p className="text-xs text-ink-3">O pagamento tira o dinheiro da conta e libera o limite, mas não conta como gasto: as compras já foram contadas uma a uma. Pagou menos que o total? O que faltar aparece somado na próxima fatura.</p>
        {error && <ErrorBox>{error}</ErrorBox>}
      </form>
    </Sheet>
  );
}

/* ---------- uma fatura ---------- */

function InvoiceView({ card, invoice, onPay }: { card: Card; invoice: Invoice; onPay: () => void }) {
  const { users, openTransaction } = useApp();
  const q = useInvoice(card.id, invoice.invoice_id);
  const carried = invoice.amount_due_cents - (invoice.total_cents - invoice.paid_cents);
  const soFar = invoice.status === 'aberta' && invoice.paid_cents === 0;
  return (
    <div className="mt-4 rounded-xl border border-line">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
        <div>
          <p className="flex items-center gap-2 text-sm font-bold first-letter:uppercase">Fatura de {monthName(invoice.reference_month)} <StatusBadge s={invoice.status} /></p>
          <p className="text-xs text-ink-3">fecha {shortDate(invoice.closing_date)}, vence {shortDate(invoice.due_date)}</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="text-right">
            <p className="text-xs text-ink-3">{soFar ? 'até agora' : 'falta pagar'}</p>
            <Money cents={soFar ? invoice.total_cents + Math.max(0, carried) : Math.max(0, invoice.amount_due_cents)} className="font-bold" />
          </div>
          {invoice.amount_due_cents > 0 && <Button variant={invoice.status === 'aberta' ? 'secondary' : 'primary'} className="h-9" onClick={onPay}>Pagar</Button>}
        </div>
      </div>
      {q.isLoading && <Spinner />}
      {q.data && (
        <div className="px-2 py-2">
          {carried > 0 && (
            <p className="px-2 py-2 text-sm text-warn">Inclui <Money cents={carried} className="font-semibold" /> que ficaram de faturas anteriores.</p>
          )}
          {q.data.items.length === 0 && <p className="px-2 py-2 text-sm text-ink-2">Nenhuma compra nesta fatura.</p>}
          {q.data.items.map(i => {
            const Icon = categoryIcon(i.category_id, i.category_parent_id) ?? CreditCard;
            const p = personOf(i.scope, i.responsible_user_id, users);
            return (
              <button key={i.id} type="button" onClick={() => openTransaction(i.transaction_id)}
                className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-bg">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-bg text-ink-2"><Icon size={16} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{i.description || i.category_name}</span>
                  <span className="block text-xs text-ink-3">{shortDate(i.date)}{i.installments > 1 ? `, parcela ${i.number} de ${i.installments}` : ''}</span>
                </span>
                <span className="flex flex-col items-end gap-1">
                  <Money cents={i.amount_cents} className="text-sm font-semibold" />
                  <PersonChip name={p.name} color={p.color} />
                </span>
              </button>
            );
          })}
          {q.data.payments.map(pay => (
            <div key={pay.id} className="flex items-center justify-between gap-3 px-2 py-2 text-sm">
              <span className="text-ink-2">Pagamento em {shortDate(pay.date)} por {pay.created_by_name}, de {pay.account_name}</span>
              <Money cents={pay.amount_cents} sign="−" className="font-semibold text-income" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------- um cartão ---------- */

function CardPanel({ card, onEdit, onPay }: { card: Card; onEdit: () => void; onPay: (inv: Invoice) => void }) {
  const { users } = useApp();
  const holder = users.find(u => u.id === card.holder_user_id);
  const [selected, setSelected] = useState<string | null>(card.next_invoice_id ?? card.invoices.at(-1)?.invoice_id ?? null);
  useEffect(() => {
    if (!card.invoices.some(i => i.invoice_id === selected)) setSelected(card.next_invoice_id ?? card.invoices.at(-1)?.invoice_id ?? null);
  }, [card, selected]);
  const used = Math.max(0, card.used_cents);
  const pct = card.limit_cents > 0 ? Math.min(100, (used / card.limit_cents) * 100) : 0;
  const next = card.invoices.find(i => i.invoice_id === card.next_invoice_id);
  const invoice = card.invoices.find(i => i.invoice_id === selected);

  return (
    <section className="rounded-[var(--radius-panel)] border border-line bg-surface p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-lg font-bold">{card.name}</h2>
          <p className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-ink-2">
            <PersonChip name={holder?.name ?? card.holder_name} color={holder?.color ?? '#8A8FA3'} />
            fecha dia {card.closing_day}, vence dia {card.due_day}
          </p>
        </div>
        <button type="button" onClick={onEdit} aria-label={`Editar ${card.name}`} className="rounded-lg p-2 text-ink-2 hover:bg-bg hover:text-ink"><Pencil size={16} /></button>
      </div>

      <div className="mt-4">
        <div className="flex items-baseline justify-between text-sm">
          <span className="text-ink-2">Limite usado <Money cents={used} className="font-semibold text-ink" /> de <Money cents={card.limit_cents} /></span>
          <span className="text-ink-2">Disponível <Money cents={card.limit_cents - card.used_cents} className={`font-semibold ${card.limit_cents - card.used_cents < 0 ? 'text-danger' : 'text-ink'}`} /></span>
        </div>
        <div className="mt-2 h-2.5 rounded-full bg-bg">
          <div className={`h-2.5 rounded-full ${pct >= 90 ? 'bg-danger' : 'bg-ink/80'}`} style={{ width: `${pct}%` }} />
        </div>
        <p className="mt-1 text-xs text-ink-3">O limite usado inclui as parcelas que ainda vão cair nas próximas faturas.</p>
      </div>

      {next && card.to_pay_cents > 0 && (
        <div className={`mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3 ${card.overdue ? 'bg-danger/5' : 'bg-bg'}`}>
          <p className="text-sm">
            {card.overdue ? <span className="font-semibold text-danger">Há fatura vencida. </span> : null}
            Próximo pagamento: <Money cents={card.to_pay_cents} className="font-bold" /> até {shortDate(next.due_date)}
          </p>
          <Button className="h-9" onClick={() => onPay(next)}>Pagar fatura</Button>
        </div>
      )}

      {card.invoices.length > 0 ? (
        <>
          <div className="mt-5 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label={`Faturas do ${card.name}`}>
            {card.invoices.map(i => (
              <button key={i.invoice_id} type="button" role="tab" aria-selected={selected === i.invoice_id} onClick={() => setSelected(i.invoice_id)}
                className={`shrink-0 rounded-xl border px-3 py-2 text-left transition-colors ${selected === i.invoice_id ? 'border-ink bg-ink text-white' : 'border-line hover:bg-bg'}`}>
                <span className="block text-xs font-semibold first-letter:uppercase">{monthName(i.reference_month)}{i.reference_month.slice(0, 4) !== todayISO().slice(0, 4) ? ` ${i.reference_month.slice(0, 4)}` : ''}</span>
                <span className="tnum block text-sm font-bold">{formatBRL(i.total_cents)}</span>
              </button>
            ))}
          </div>
          {invoice && <InvoiceView card={card} invoice={invoice} onPay={() => onPay(invoice)} />}
        </>
      ) : (
        <p className="mt-5 text-sm text-ink-2">Nenhuma compra lançada neste cartão. Ao lançar uma saída, escolha a forma de pagamento Crédito.</p>
      )}
    </section>
  );
}

export function CardsPage() {
  const q = useCards();
  const [editing, setEditing] = useState<Card | 'new' | null>(null);
  const [paying, setPaying] = useState<{ card: Card; invoice: Invoice } | null>(null);
  const cards = q.data?.cards ?? [];
  const active = cards.filter(c => !c.archived);
  const archived = cards.filter(c => c.archived);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold tracking-tight">Cartões</h1>
        <Button onClick={() => setEditing('new')}><Plus size={17} />Novo cartão</Button>
      </div>
      {q.isLoading && <Spinner />}
      {q.isError && <ErrorBox>Não foi possível carregar os cartões.</ErrorBox>}
      {q.isSuccess && cards.length === 0 && (
        <EmptyState title="Nenhum cartão ainda"
          text="Cadastre os cartões de crédito de vocês com o limite e os dias de fechamento e vencimento. As compras parceladas se dividem sozinhas nas faturas."
          action={<Button onClick={() => setEditing('new')}>Cadastrar cartão</Button>} />
      )}
      {active.map(c => <CardPanel key={c.id} card={c} onEdit={() => setEditing(c)} onPay={invoice => setPaying({ card: c, invoice })} />)}
      {archived.length > 0 && (
        <section className="rounded-[var(--radius-panel)] border border-line bg-surface px-5 py-3">
          <h2 className="text-[15px] font-bold">Arquivados</h2>
          <ul className="mt-1 divide-y divide-line">
            {archived.map(c => (
              <li key={c.id} className="flex items-center justify-between py-2 text-sm">
                <span>{c.name}</span>
                <button type="button" className="font-semibold text-ink-2 hover:text-ink" onClick={() => setEditing(c)}>Editar</button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {editing && <CardForm initial={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
      {paying && <PayInvoice card={paying.card} invoice={paying.invoice} onClose={() => setPaying(null)} />}
    </div>
  );
}
