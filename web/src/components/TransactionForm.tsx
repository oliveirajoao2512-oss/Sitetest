import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight } from 'lucide-react';
import { useMemo, useRef, useState, type FormEvent } from 'react';
import { shortDate, todayISO } from '../../../shared/dates';
import { planInstallments } from '../../../shared/invoice';
import { formatBRL } from '../../../shared/money';
import { CASH_METHODS, PAYMENT_LABELS, PAYMENT_METHODS, type TransactionInput } from '../../../shared/schemas';
import { ApiError } from '../api/client';
import { useAccounts, useCards, useCategories, useSaveTransaction } from '../api/hooks';
import type { Category, Transaction } from '../api/types';
import { Button, ErrorBox, Field, MoneyInput, PersonDot, SHARED_COLOR, Segmented, Select, Sheet, TextInput, useToast } from '../lib/ui';
import { useApp } from './AppContext';

type FormType = 'despesa' | 'receita' | 'transferencia';
type Who = string; // id do usuário ou 'casal'

export function CategoryOptions({ categories, kind }: { categories: Category[]; kind: 'receita' | 'despesa' }) {
  const top = categories.filter(c => c.kind === kind && !c.parent_id);
  return (
    <>
      {top.map(p => {
        const kids = categories.filter(c => c.parent_id === p.id);
        if (!kids.length) return <option key={p.id} value={p.id}>{p.name}</option>;
        return (
          <optgroup key={p.id} label={p.name}>
            <option value={p.id}>{p.name} (geral)</option>
            {kids.map(k => <option key={k.id} value={k.id}>{k.name}</option>)}
          </optgroup>
        );
      })}
    </>
  );
}

export function TransactionForm({ initial, onClose }: { initial?: Transaction; onClose: () => void }) {
  const { me, users } = useApp();
  const toast = useToast();
  const accounts = useAccounts();
  const cardsQ = useCards();
  const categories = useCategories();
  const save = useSaveTransaction();
  const idempotencyKey = useRef(crypto.randomUUID());

  const cards = useMemo(
    () => (cardsQ.data?.cards ?? []).filter(c => !c.archived || c.id === initial?.card_id),
    [cardsQ.data, initial],
  );
  const defaultCard = cards.find(c => c.holder_user_id === me.id) ?? cards[0];

  const [type, setType] = useState<FormType>((initial?.type as FormType) ?? 'despesa');
  const [amount, setAmount] = useState(initial?.amount_cents ?? 0);
  const [description, setDescription] = useState(initial?.description ?? '');
  const [date, setDate] = useState(initial?.date ?? todayISO());
  const [categoryId, setCategoryId] = useState(initial?.category_id ?? '');
  const [payment, setPayment] = useState(initial?.payment_method ?? 'pix');
  const [accountId, setAccountId] = useState(initial?.account_id ?? '');
  const [toAccountId, setToAccountId] = useState(initial?.to_account_id ?? '');
  const [cardId, setCardId] = useState(initial?.card_id ?? '');
  const [installments, setInstallments] = useState(initial?.installments ?? 1);
  const [who, setWho] = useState<Who>(
    initial ? (initial.scope === 'individual' && initial.responsible_user_id ? initial.responsible_user_id : 'casal') : me.id,
  );
  const version = initial?.version;
  const [error, setError] = useState<{ message: string; field?: string; stale?: boolean } | null>(null);

  const isCredit = type === 'despesa' && payment === 'credito';
  const chosenCardId = cardId || defaultCard?.id || '';
  const card = cards.find(c => c.id === chosenCardId);

  const usable = useMemo(
    () => (accounts.data ?? []).filter(a => !a.archived || a.id === initial?.account_id || a.id === initial?.to_account_id),
    [accounts.data, initial],
  );

  const changeType = (t: FormType) => {
    setType(t);
    const c = categories.data?.find(x => x.id === categoryId);
    if (c && c.kind !== t) setCategoryId('');
    if (t !== 'despesa' && payment === 'credito') setPayment('pix');
    setError(null);
  };

  const onSourceChange = (id: string) => {
    setAccountId(id);
    if (type === 'transferencia' && !initial) {
      const acc = usable.find(a => a.id === id);
      setWho(acc?.owner_user_id ?? 'casal');
    }
  };

  // Prévia do parcelamento: em qual fatura cai a 1ª parcela.
  const preview = useMemo(() => {
    if (!isCredit || !card || amount <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
    const plan = planInstallments(date, amount, installments, card.closing_day, card.due_day);
    const first = plan[0];
    const each = plan.length > 1 && plan[0].amount_cents !== plan[1].amount_cents
      ? `1ª de ${formatBRL(plan[0].amount_cents)} e ${plan.length - 1}x de ${formatBRL(plan[1].amount_cents)}`
      : `${plan.length}x de ${formatBRL(first.amount_cents)}`;
    return plan.length === 1
      ? `Vai na fatura que vence em ${shortDate(first.invoice.due_date)}.`
      : `${each}. A 1ª parcela vai na fatura que vence em ${shortDate(first.invoice.due_date)}; a última, em ${shortDate(plan.at(-1)!.invoice.due_date)}.`;
  }, [isCredit, card, amount, date, installments]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (amount <= 0) return setError({ message: 'Informe o valor.', field: 'amount_cents' });
    if (isCredit && !chosenCardId) return setError({ message: 'Escolha o cartão.', field: 'card_id' });
    if (!isCredit && !accountId) return setError({ message: type === 'transferencia' ? 'Escolha a conta de origem.' : 'Escolha a conta.', field: 'account_id' });
    if (type !== 'transferencia' && !categoryId) return setError({ message: 'Escolha a categoria.', field: 'category_id' });
    if (type === 'transferencia' && (!toAccountId || toAccountId === accountId)) {
      return setError({ message: 'Escolha uma conta de destino diferente da origem.', field: 'to_account_id' });
    }

    const scope = who === 'casal' ? 'compartilhado' : 'individual';
    const responsible_user_id = who === 'casal' ? null : who;
    let data: TransactionInput;
    if (type === 'transferencia') {
      data = { type, amount_cents: amount, date, description, account_id: accountId, to_account_id: toAccountId, scope, responsible_user_id };
    } else if (type === 'despesa') {
      data = isCredit
        ? { type, amount_cents: amount, date, description, category_id: categoryId, payment_method: 'credito', account_id: null, card_id: chosenCardId, installments, scope, responsible_user_id }
        : { type, amount_cents: amount, date, description, category_id: categoryId, payment_method: payment as never, account_id: accountId, card_id: null, installments: 1, scope, responsible_user_id };
    } else {
      data = { type, amount_cents: amount, date, description, category_id: categoryId, account_id: accountId, payment_method: (payment || null) as never, scope, responsible_user_id };
    }

    try {
      const r = await save.mutateAsync({ id: initial?.id, version, idempotencyKey: idempotencyKey.current, data });
      toast(initial ? 'Lançamento atualizado' : 'Lançamento salvo');
      const dup = r.duplicates?.[0];
      if (dup) toast(`Atenção: ${dup.created_by_name} já lançou um valor igual nesta categoria hoje. Confira se não é o mesmo gasto.`, 'warn');
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setError({ message: err.message, field: err.details?.field, stale: err.details?.reason === 'stale' });
      } else {
        setError({ message: 'Não foi possível salvar. Tente de novo.' });
      }
    }
  }

  const noAccounts = accounts.isSuccess && usable.length === 0;
  const kind = type === 'receita' ? 'receita' : 'despesa';
  const invalid = (f: string) => error?.field === f;
  const methods = type === 'despesa' ? PAYMENT_METHODS : CASH_METHODS;

  return (
    <Sheet
      title={initial ? 'Editar lançamento' : 'Novo lançamento'}
      onClose={onClose}
      footer={
        <div className="flex gap-2">
          <Button variant="secondary" onClick={onClose} className="flex-1">Cancelar</Button>
          <Button type="submit" form="tx-form" disabled={save.isPending || (noAccounts && !isCredit)} className="flex-[2]">
            {save.isPending ? 'Salvando…' : initial ? 'Salvar alterações' : 'Salvar lançamento'}
          </Button>
        </div>
      }
    >
      <form id="tx-form" onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <Segmented<FormType>
          label="Tipo de lançamento"
          value={type}
          onChange={changeType}
          options={[
            { value: 'despesa', label: <><ArrowUpRight size={15} />Saída</> },
            { value: 'receita', label: <><ArrowDownLeft size={15} />Entrada</> },
            { value: 'transferencia', label: <><ArrowLeftRight size={15} />Transferência</> },
          ]}
        />

        <div className={`rounded-2xl border px-4 py-3 transition-colors focus-within:border-ink ${invalid('amount_cents') ? 'border-danger' : 'border-line'}`}>
          <label htmlFor="tx-amount" className="text-sm font-medium text-ink-2">{isCredit && installments > 1 ? 'Valor total da compra' : 'Valor'}</label>
          <MoneyInput id="tx-amount" value={amount} onChange={setAmount} autoFocus={!initial} invalid={invalid('amount_cents')} />
        </div>

        {noAccounts && !isCredit && <ErrorBox>Cadastre uma conta em Contas antes de lançar.</ErrorBox>}

        <Field label="Descrição" htmlFor="tx-desc" hint="Opcional. Ex.: mercado da semana">
          <TextInput id="tx-desc" value={description} maxLength={200} onChange={e => setDescription(e.target.value)} />
        </Field>

        {type !== 'transferencia' && (
          <Field label="Categoria" htmlFor="tx-cat">
            <Select id="tx-cat" value={categoryId} invalid={invalid('category_id')} onChange={e => setCategoryId(e.target.value)}>
              <option value="">Escolha…</option>
              {categories.data && <CategoryOptions categories={categories.data} kind={kind} />}
            </Select>
          </Field>
        )}

        {type !== 'transferencia' && (
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-ink-2">Forma de pagamento</span>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Forma de pagamento">
              {methods.map(m => (
                <button key={m} type="button" role="radio" aria-checked={payment === m} onClick={() => setPayment(m)}
                  className={`h-9 rounded-full border px-3.5 text-sm font-semibold transition-colors ${payment === m ? 'border-ink bg-ink text-white' : 'border-line-strong text-ink-2 hover:text-ink'}`}>
                  {PAYMENT_LABELS[m]}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Field label={isCredit ? 'Data da compra' : 'Data'} htmlFor="tx-date">
            <TextInput id="tx-date" type="date" value={date} invalid={invalid('date')} onChange={e => setDate(e.target.value)} />
          </Field>
          {isCredit ? (
            <Field label="Cartão" htmlFor="tx-card">
              <Select id="tx-card" value={chosenCardId} invalid={invalid('card_id')} onChange={e => setCardId(e.target.value)}>
                {cards.length === 0 && <option value="">Nenhum cartão</option>}
                {cards.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </Field>
          ) : (
            <Field label={type === 'transferencia' ? 'De' : type === 'receita' ? 'Entrou em' : 'Saiu de'} htmlFor="tx-acc">
              <Select id="tx-acc" value={accountId} invalid={invalid('account_id')} onChange={e => onSourceChange(e.target.value)}>
                <option value="">Conta…</option>
                {usable.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
              </Select>
            </Field>
          )}
        </div>

        {isCredit && cards.length === 0 && cardsQ.isSuccess && <ErrorBox>Cadastre um cartão em Cartões para lançar compras no crédito.</ErrorBox>}

        {isCredit && cards.length > 0 && (
          <div className="flex flex-col gap-2 rounded-2xl bg-bg p-4">
            <Field label="Parcelas" htmlFor="tx-inst">
              <Select id="tx-inst" value={installments} onChange={e => setInstallments(Number(e.target.value))} className="bg-surface">
                {Array.from({ length: 24 }, (_, i) => i + 1).map(n => (
                  <option key={n} value={n}>{n === 1 ? 'À vista (1x)' : `${n}x de ${formatBRL(Math.floor(amount / n))}`}</option>
                ))}
              </Select>
            </Field>
            {preview && <p className="text-sm text-ink-2">{preview}</p>}
          </div>
        )}

        {type === 'transferencia' && (
          <Field label="Para" htmlFor="tx-to" hint="Para conta de investimento, a transferência conta como aporte.">
            <Select id="tx-to" value={toAccountId} invalid={invalid('to_account_id')} onChange={e => setToAccountId(e.target.value)}>
              <option value="">Conta de destino…</option>
              {usable.filter(a => a.id !== accountId).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
            </Select>
          </Field>
        )}

        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-ink-2">{type === 'receita' ? 'De quem é a entrada' : type === 'transferencia' ? 'Quem fez' : 'De quem é o gasto'}</span>
          <Segmented<Who>
            label="De quem é"
            value={who}
            onChange={setWho}
            options={[
              ...users.map(u => ({ value: u.id, label: <><PersonDot color={u.color ?? '#8A8FA3'} />{u.id === me.id ? `${u.name} (eu)` : u.name}</> })),
              { value: 'casal', label: <><PersonDot color={SHARED_COLOR} />Casal</> },
            ]}
          />
        </div>

        {error && (
          <ErrorBox>
            {error.message}
            {error.stale && initial && (
              <> <button type="button" className="font-semibold underline" onClick={onClose}>Fechar e ver a versão atual</button></>
            )}
          </ErrorBox>
        )}
      </form>
    </Sheet>
  );
}
