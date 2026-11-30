import { Pencil, Plus } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { todayISO } from '../../../shared/dates';
import { ACCOUNT_TYPES, ACCOUNT_TYPE_LABELS } from '../../../shared/schemas';
import { ApiError } from '../api/client';
import { useAccounts, useSaveAccount } from '../api/hooks';
import type { Account } from '../api/types';
import { useApp } from '../components/AppContext';
import { Button, EmptyState, ErrorBox, Field, Money, MoneyInput, PersonDot, SHARED_COLOR, Segmented, Select, Sheet, Spinner, TextInput, useToast } from '../lib/ui';

function AccountForm({ initial, onClose }: { initial?: Account; onClose: () => void }) {
  const { users, me } = useApp();
  const save = useSaveAccount();
  const toast = useToast();
  const [name, setName] = useState(initial?.name ?? '');
  const [type, setType] = useState<Account['type']>(initial?.type ?? 'corrente');
  const [owner, setOwner] = useState<string>(initial ? initial.owner_user_id ?? 'casal' : me.id);
  const [institution, setInstitution] = useState(initial?.institution ?? '');
  const [opening, setOpening] = useState(Math.abs(initial?.opening_balance_cents ?? 0));
  const [negative, setNegative] = useState((initial?.opening_balance_cents ?? 0) < 0);
  const [date, setDate] = useState(initial?.opening_date ?? todayISO());
  const [archived, setArchived] = useState(!!initial?.archived);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!name.trim()) return setError('Informe o nome da conta.');
    try {
      await save.mutateAsync({
        id: initial?.id,
        data: {
          name: name.trim(), type, owner_user_id: owner === 'casal' ? null : owner,
          institution: institution.trim() || null,
          opening_balance_cents: negative ? -opening : opening,
          opening_date: date, archived,
        },
      });
      toast(initial ? 'Conta atualizada' : 'Conta criada');
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível salvar.');
    }
  }

  return (
    <Sheet title={initial ? 'Editar conta' : 'Nova conta'} onClose={onClose}
      footer={
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={onClose}>Cancelar</Button>
          <Button type="submit" form="acc-form" className="flex-[2]" disabled={save.isPending}>
            {save.isPending ? 'Salvando…' : initial ? 'Salvar conta' : 'Criar conta'}
          </Button>
        </div>
      }>
      <form id="acc-form" onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <Field label="Nome" htmlFor="acc-name" hint="Ex.: Nubank do João, Conta conjunta, Carteira">
          <TextInput id="acc-name" value={name} maxLength={60} autoFocus={!initial} onChange={e => setName(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Tipo" htmlFor="acc-type">
            <Select id="acc-type" value={type} onChange={e => setType(e.target.value as Account['type'])}>
              {ACCOUNT_TYPES.map(t => <option key={t} value={t}>{ACCOUNT_TYPE_LABELS[t]}</option>)}
            </Select>
          </Field>
          <Field label="Banco ou corretora" htmlFor="acc-inst">
            <TextInput id="acc-inst" value={institution} maxLength={60} onChange={e => setInstitution(e.target.value)} />
          </Field>
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-ink-2">De quem é a conta</span>
          <Segmented<string> label="De quem é a conta" value={owner} onChange={setOwner}
            options={[
              ...users.map(u => ({ value: u.id, label: <><PersonDot color={u.color ?? '#8A8FA3'} />{u.name}</> })),
              { value: 'casal', label: <><PersonDot color={SHARED_COLOR} />Conjunta</> },
            ]} />
        </div>
        <div className="rounded-2xl border border-line px-4 py-3 transition-colors focus-within:border-ink">
          <label htmlFor="acc-opening" className="text-sm font-medium text-ink-2">Saldo em</label>
          <div className="mt-1 flex items-center gap-3">
            <TextInput type="date" aria-label="Data do saldo inicial" value={date} onChange={e => setDate(e.target.value)} className="w-auto" />
          </div>
          <MoneyInput id="acc-opening" value={opening} onChange={setOpening} />
          <label className="mt-1 flex items-center gap-2 text-sm text-ink-2">
            <input type="checkbox" checked={negative} onChange={e => setNegative(e.target.checked)} className="h-4 w-4 accent-[var(--color-ink)]" />
            Saldo negativo (cheque especial)
          </label>
        </div>
        <p className="text-xs text-ink-3">Use o saldo que o banco mostra na data escolhida. Daqui para frente, o saldo é calculado pelos lançamentos.</p>
        {initial && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={archived} onChange={e => setArchived(e.target.checked)} className="h-4 w-4 accent-[var(--color-ink)]" />
            Arquivar conta (some das listas, mas o histórico continua)
          </label>
        )}
        {error && <ErrorBox>{error}</ErrorBox>}
      </form>
    </Sheet>
  );
}

function AccountRow({ a, onEdit }: { a: Account; onEdit: () => void }) {
  const nav = useNavigate();
  const { users } = useApp();
  const owner = users.find(u => u.id === a.owner_user_id);
  return (
    <li className="flex items-center gap-3 py-3">
      <button type="button" onClick={() => nav(`/lancamentos?conta=${a.id}`)} className="flex min-w-0 flex-1 items-center gap-3 text-left hover:underline">
        <PersonDot color={owner?.color ?? SHARED_COLOR} size={10} />
        <span className="min-w-0">
          <span className="block truncate font-semibold">{a.name}</span>
          <span className="block truncate text-xs text-ink-2">
            {ACCOUNT_TYPE_LABELS[a.type]}{a.institution ? `, ${a.institution}` : ''}{owner ? `, de ${owner.name}` : ', conjunta'}
          </span>
        </span>
      </button>
      <Money cents={a.balance_cents} className={`font-bold ${a.balance_cents < 0 ? 'text-danger' : ''}`} />
      <button type="button" onClick={onEdit} aria-label={`Editar ${a.name}`} className="rounded-lg p-2 text-ink-2 hover:bg-bg hover:text-ink"><Pencil size={16} /></button>
    </li>
  );
}

export function AccountsPage() {
  const q = useAccounts();
  const [params, setParams] = useSearchParams();
  const [editing, setEditing] = useState<Account | 'new' | null>(null);

  useEffect(() => {
    if (params.get('nova') === '1') { setEditing('new'); setParams({}, { replace: true }); }
  }, [params, setParams]);

  const all = q.data ?? [];
  const active = all.filter(a => !a.archived);
  const daily = active.filter(a => a.type !== 'investimento');
  const invest = active.filter(a => a.type === 'investimento');
  const archived = all.filter(a => a.archived);
  const sum = (l: Account[]) => l.reduce((s, a) => s + a.balance_cents, 0);

  const group = (title: string, list: Account[], showTotal = true) => list.length > 0 && (
    <section className="rounded-[var(--radius-panel)] border border-line bg-surface px-5 py-2">
      <div className="flex items-baseline justify-between pt-3">
        <h2 className="text-[15px] font-bold">{title}</h2>
        {showTotal && <Money cents={sum(list)} className="text-sm font-semibold text-ink-2" />}
      </div>
      <ul className="divide-y divide-line">{list.map(a => <AccountRow key={a.id} a={a} onEdit={() => setEditing(a)} />)}</ul>
    </section>
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold tracking-tight">Contas</h1>
        <Button onClick={() => setEditing('new')}><Plus size={17} />Nova conta</Button>
      </div>
      {q.isLoading && <Spinner />}
      {q.isError && <ErrorBox>Não foi possível carregar as contas.</ErrorBox>}
      {q.isSuccess && all.length === 0 && (
        <EmptyState title="Nenhuma conta ainda"
          text="Cadastre a conta de cada um, a conjunta e a carteira, com o saldo de hoje. Investimentos entram como conta do tipo investimento."
          action={<Button onClick={() => setEditing('new')}>Cadastrar conta</Button>} />
      )}
      {group('Dia a dia', daily)}
      {group('Investimentos', invest)}
      {group('Arquivadas', archived, false)}
      {editing && <AccountForm initial={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
