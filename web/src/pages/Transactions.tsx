import { Search, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { currentMonth, isValidMonth } from '../../../shared/dates';
import { useAccounts, useCards, useCategories, useTransactions } from '../api/hooks';
import type { TxFilters } from '../api/types';
import { useApp } from '../components/AppContext';
import { MonthPicker } from '../components/MonthPicker';
import { TxGroupedList, TxRow } from '../components/TxList';
import { Button, EmptyState, ErrorBox, Money, Segmented, Select, Spinner, TextInput } from '../lib/ui';

export function TransactionsPage() {
  const [params, setParams] = useSearchParams();
  const { users, me, openTransaction, newTransaction } = useApp();
  const accounts = useAccounts();
  const cardsQ = useCards();
  const categories = useCategories();

  const trash = params.get('lixeira') === '1';
  const month = isValidMonth(params.get('mes') ?? '') ? params.get('mes')! : currentMonth();
  const filters: TxFilters = trash ? { trash: true } : {
    month,
    type: params.get('tipo') ?? undefined,
    person: params.get('pessoa') ?? undefined,
    account: params.get('conta') ?? undefined,
    card: params.get('cartao') ?? undefined,
    category: params.get('categoria') ?? undefined,
    q: params.get('busca') ?? undefined,
  };
  const q = useTransactions(filters);

  const [search, setSearch] = useState(params.get('busca') ?? '');
  useEffect(() => {
    const id = setTimeout(() => set('busca', search.trim() || null), 300);
    return () => clearTimeout(id);
  }, [search]); // eslint-disable-line

  function set(key: string, value: string | null) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    if (next.toString() !== params.toString()) setParams(next, { replace: true });
  }

  const items = q.data ?? [];
  const sum = (type: string) => items.filter(t => t.type === type).reduce((s, t) => s + t.amount_cents, 0);
  const hasFilters = ['tipo', 'pessoa', 'conta', 'cartao', 'categoria', 'busca'].some(k => params.get(k));

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold tracking-tight">{trash ? 'Lixeira' : 'Lançamentos'}</h1>
        {!trash && <MonthPicker month={month} onChange={m => set('mes', m === currentMonth() ? null : m)} />}
      </div>

      <div className="max-w-sm"><Segmented<'lista' | 'lixeira'>
        label="Ver"
        size="sm"
        value={trash ? 'lixeira' : 'lista'}
        onChange={v => setParams(v === 'lixeira' ? { lixeira: '1' } : {}, { replace: true })}
        options={[{ value: 'lista', label: 'Lançamentos do mês' }, { value: 'lixeira', label: <><Trash2 size={13} />Lixeira</> }]}
      /></div>

      {!trash && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          <div className="relative col-span-2 sm:col-span-3 lg:col-span-1">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
            <TextInput aria-label="Buscar na descrição" placeholder="Buscar" value={search} onChange={e => setSearch(e.target.value)} className="pl-9" />
          </div>
          <Select aria-label="Tipo" value={params.get('tipo') ?? ''} onChange={e => set('tipo', e.target.value || null)}>
            <option value="">Todos os tipos</option>
            <option value="despesa">Saídas</option>
            <option value="receita">Entradas</option>
            <option value="transferencia">Transferências</option>
            <option value="pagamento_fatura">Pagamentos de fatura</option>
          </Select>
          <Select aria-label="Pessoa" value={params.get('pessoa') ?? ''} onChange={e => set('pessoa', e.target.value || null)}>
            <option value="">Todas as pessoas</option>
            {users.map(u => <option key={u.id} value={u.id}>{u.id === me.id ? `${u.name} (eu)` : u.name}</option>)}
            <option value="compartilhado">Casal</option>
          </Select>
          <Select aria-label="Conta ou cartão" value={params.get('conta') ? `a:${params.get('conta')}` : params.get('cartao') ? `c:${params.get('cartao')}` : ''}
            onChange={e => {
              const v = e.target.value;
              const next = new URLSearchParams(params);
              next.delete('conta'); next.delete('cartao');
              if (v.startsWith('a:')) next.set('conta', v.slice(2));
              if (v.startsWith('c:')) next.set('cartao', v.slice(2));
              setParams(next, { replace: true });
            }}>
            <option value="">Todas as contas e cartões</option>
            <optgroup label="Contas">{accounts.data?.map(a => <option key={a.id} value={`a:${a.id}`}>{a.name}</option>)}</optgroup>
            {!!cardsQ.data?.cards.length && <optgroup label="Cartões">{cardsQ.data.cards.map(c => <option key={c.id} value={`c:${c.id}`}>{c.name}</option>)}</optgroup>}
          </Select>
          <Select aria-label="Categoria" value={params.get('categoria') ?? ''} onChange={e => set('categoria', e.target.value || null)}>
            <option value="">Todas as categorias</option>
            {(['despesa', 'receita'] as const).map(kind => (
              <optgroup key={kind} label={kind === 'despesa' ? 'Saídas' : 'Entradas'}>
                {categories.data?.filter(c => c.kind === kind && !c.parent_id).flatMap(p => [
                  <option key={p.id} value={p.id}>{p.name}</option>,
                  ...categories.data!.filter(c => c.parent_id === p.id).map(c => <option key={c.id} value={c.id}>{p.name} / {c.name}</option>),
                ])}
              </optgroup>
            ))}
          </Select>
        </div>
      )}

      {!trash && items.length > 0 && (
        <div className="flex flex-wrap gap-x-6 gap-y-1 rounded-[var(--radius-panel)] border border-line bg-surface px-5 py-3 text-sm">
          <span className="text-ink-2">Entradas <Money cents={sum('receita')} className="ml-1 font-semibold text-income" /></span>
          <span className="text-ink-2">Saídas <Money cents={sum('despesa')} className="ml-1 font-semibold text-ink" /></span>
          {sum('transferencia') > 0 && <span className="text-ink-2">Transferências <Money cents={sum('transferencia')} className="ml-1 font-semibold text-ink" /></span>}
          {sum('pagamento_fatura') > 0 && <span className="text-ink-2">Faturas pagas <Money cents={sum('pagamento_fatura')} className="ml-1 font-semibold text-ink" /></span>}
          <span className="text-ink-3">{items.length} {items.length === 1 ? 'lançamento' : 'lançamentos'}</span>
        </div>
      )}

      {q.isLoading && <Spinner />}
      {q.isError && <ErrorBox>Não foi possível carregar os lançamentos.</ErrorBox>}

      {q.isSuccess && items.length === 0 && (
        trash ? (
          <EmptyState title="Lixeira vazia" text="Lançamentos excluídos aparecem aqui e podem ser restaurados." />
        ) : hasFilters ? (
          <EmptyState title="Nada com esses filtros" text="Tente outro mês ou limpe os filtros."
            action={<Button variant="secondary" onClick={() => { setSearch(''); setParams(params.get('mes') ? { mes: params.get('mes')! } : {}); }}>Limpar filtros</Button>} />
        ) : (
          <EmptyState title="Nenhum lançamento neste mês" text="Cada entrada, saída ou transferência que vocês lançarem aparece aqui, com quem lançou."
            action={<Button onClick={newTransaction}>Novo lançamento</Button>} />
        )
      )}

      {items.length > 0 && (
        <div className="rounded-[var(--radius-panel)] border border-line bg-surface px-3 py-4">
          {trash
            ? <div className="flex flex-col">{items.map(t => <TxRow key={t.id} t={t} onOpen={openTransaction} />)}</div>
            : <TxGroupedList items={items} onOpen={openTransaction} />}
        </div>
      )}
    </div>
  );
}
