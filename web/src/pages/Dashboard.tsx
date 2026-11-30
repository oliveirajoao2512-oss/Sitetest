import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { addMonths, currentMonth, isValidMonth, monthLabel } from '../../../shared/dates';
import { useDashboard } from '../api/hooks';
import type { Dashboard as D } from '../api/types';
import { useApp } from '../components/AppContext';
import { MonthPicker } from '../components/MonthPicker';
import { TxRow } from '../components/TxList';
import { Button, EmptyState, ErrorBox, Money, Panel, PersonDot, SHARED_COLOR, Spinner } from '../lib/ui';

function usePeople(d: D) {
  const { users } = useApp();
  const total = (scope: string, id: string | null) =>
    d.by_person.find(p => p.scope === scope && p.responsible_user_id === id)?.total ?? 0;
  return [
    ...users.map(u => ({ key: u.id, name: u.name, color: u.color ?? '#8A8FA3', cents: total('individual', u.id) })),
    { key: 'compartilhado', name: 'Casal', color: SHARED_COLOR, cents: total('compartilhado', null) },
  ];
}

/** Faixa do mês: quanto do gasto foi de cada um e do casal. */
function SpendingRibbon({ d }: { d: D }) {
  const people = usePeople(d);
  const sum = people.reduce((s, p) => s + p.cents, 0);
  return (
    <div className="mt-6">
      <div className="flex items-baseline justify-between text-sm">
        <span className="font-medium text-ink-2">Gasto de {monthLabel(d.month).split(' de ')[0]}</span>
        <Money cents={d.spending_cents} className="font-semibold" />
      </div>
      <div className="mt-2 flex h-3 w-full overflow-hidden rounded-full bg-bg" role="img"
        aria-label={people.map(p => `${p.name}: ${(p.cents / 100).toFixed(2)} reais`).join(', ')}>
        {sum > 0 && people.filter(p => p.cents > 0).map(p => (
          <span key={p.key} style={{ width: `${(p.cents / sum) * 100}%`, background: p.color }} className="h-full border-r-2 border-surface last:border-r-0" />
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
        {people.map(p => (
          <Link key={p.key} to={`/lancamentos?mes=${d.month}&pessoa=${p.key}&tipo=despesa`} className="flex items-center gap-2 text-sm hover:underline">
            <PersonDot color={p.color} size={9} />
            <span className="text-ink-2">{p.name}</span>
            <Money cents={p.cents} className="font-semibold" />
          </Link>
        ))}
      </div>
    </div>
  );
}

function Hero({ d }: { d: D }) {
  return (
    <section className="rounded-[var(--radius-hero)] border border-line bg-surface p-6 sm:p-8">
      <p className="text-sm font-medium text-ink-2">Disponível nas contas</p>
      <Money cents={d.available_cents} className={`mt-1 block text-[2.6rem] font-extrabold leading-tight tracking-tight sm:text-5xl ${d.available_cents < 0 ? 'text-danger' : ''}`} />
      {d.invested_cents !== 0 && (
        <p className="mt-2 text-sm text-ink-2">
          Mais <Money cents={d.invested_cents} className="font-semibold text-ink" /> investidos, separados do que dá para gastar.
        </p>
      )}
      {d.invoices_to_pay_cents > 0 && (
        <p className="mt-1 text-sm text-ink-2">
          <Link to="/cartoes" className="hover:underline"><Money cents={d.invoices_to_pay_cents} className="font-semibold text-ink" /> em faturas de cartão a pagar</Link>, que vão sair dessas contas.
        </p>
      )}
      <SpendingRibbon d={d} />
    </section>
  );
}

function MonthNumbers({ d }: { d: D }) {
  const result = d.income_cents - d.spending_cents;
  const prevName = monthLabel(addMonths(d.month, -1)).split(' de ')[0];
  let compare: string | null = null;
  if (d.prev_spending_cents > 0) {
    const pct = Math.round(((d.spending_cents - d.prev_spending_cents) / d.prev_spending_cents) * 100);
    compare = pct === 0 ? `igual a ${prevName}` : `${Math.abs(pct)}% ${pct > 0 ? 'a mais' : 'a menos'} que ${prevName}`;
  }
  const tiles = [
    { label: 'Entradas do mês', cents: d.income_cents, tone: 'text-income', note: null },
    { label: 'Gastos do mês', cents: d.spending_cents, tone: '', note: compare },
    { label: 'Sobra do mês', cents: result, tone: result < 0 ? 'text-danger' : '', note: 'entradas menos gastos' },
  ];
  return (
    <div className="grid grid-cols-1 divide-y divide-line rounded-[var(--radius-panel)] border border-line bg-surface sm:grid-cols-3 sm:gap-3 sm:divide-y-0 sm:border-0 sm:bg-transparent">
      {tiles.map(t => (
        <div key={t.label} className="flex items-center justify-between gap-3 px-5 py-3.5 sm:block sm:rounded-[var(--radius-panel)] sm:border sm:border-line sm:bg-surface sm:py-4">
          <div>
            <p className="text-sm text-ink-2">{t.label}</p>
            {t.note && <p className="mt-0.5 text-xs text-ink-3 sm:hidden">{t.note}</p>}
          </div>
          <Money cents={t.cents} className={`shrink-0 text-lg font-bold sm:mt-1 sm:block sm:text-2xl ${t.tone}`} />
          {t.note && <p className="mt-1 hidden text-xs text-ink-3 sm:block">{t.note}</p>}
        </div>
      ))}
    </div>
  );
}

function Categories({ d }: { d: D }) {
  const max = Math.max(...d.by_category.map(c => c.total), 1);
  const total = d.by_category.reduce((s, c) => s + c.total, 0);
  return (
    <Panel title="Para onde foi o dinheiro">
      {d.by_category.length === 0 ? (
        <p className="text-sm text-ink-2">Nenhum gasto lançado neste mês.</p>
      ) : (
        <ul className="flex flex-col gap-3.5">
          {d.by_category.map(c => (
            <li key={c.category_id}>
              <Link to={`/lancamentos?mes=${d.month}&categoria=${c.category_id}`} className="group block">
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="font-semibold group-hover:underline">{c.name}</span>
                  <span className="flex items-baseline gap-2">
                    <span className="text-xs text-ink-3">{Math.round((c.total / total) * 100)}%</span>
                    <Money cents={c.total} className="font-semibold" />
                  </span>
                </div>
                <div className="mt-1.5 h-2 rounded-full bg-bg">
                  <div className="h-2 rounded-full bg-ink/80" style={{ width: `${Math.max(2, (c.total / max) * 100)}%` }} />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function Cards({ d }: { d: D }) {
  const { users } = useApp();
  if (d.cards.length === 0) return null;
  return (
    <Panel title="Cartões" action={<Link to="/cartoes" className="text-sm font-semibold text-ink-2 hover:text-ink">Ver faturas</Link>}>
      <ul className="flex flex-col divide-y divide-line">
        {d.cards.map(c => {
          const holder = users.find(u => u.id === c.holder_user_id);
          const pct = c.limit_cents > 0 ? Math.min(100, (Math.max(0, c.used_cents) / c.limit_cents) * 100) : 0;
          return (
            <li key={c.id} className="py-2.5">
              <Link to={`/lancamentos?mes=${d.month}&cartao=${c.id}`} className="block hover:underline">
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="flex min-w-0 items-center gap-2"><PersonDot color={holder?.color ?? '#8A8FA3'} size={8} /><span className="truncate font-medium">{c.name}</span></span>
                  {c.to_pay_cents > 0 && c.next_due_date
                    ? <span className={`text-xs ${c.overdue ? 'font-semibold text-danger' : 'text-ink-2'}`}>{c.overdue ? 'vencida, ' : ''}<Money cents={c.to_pay_cents} className="font-semibold text-ink" /> até {c.next_due_date.slice(8)}/{c.next_due_date.slice(5, 7)}</span>
                    : <span className="text-xs text-ink-3">sem fatura a pagar</span>}
                </div>
                <div className="mt-1.5 h-1.5 rounded-full bg-bg"><div className="h-1.5 rounded-full bg-ink/70" style={{ width: `${pct}%` }} /></div>
              </Link>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

function Accounts({ d }: { d: D }) {
  const { users } = useApp();
  return (
    <Panel title="Saldos por conta" action={<Link to="/contas" className="text-sm font-semibold text-ink-2 hover:text-ink">Gerenciar</Link>}>
      <ul className="flex flex-col divide-y divide-line">
        {d.accounts.map(a => {
          const owner = users.find(u => u.id === a.owner_user_id);
          return (
            <li key={a.account_id}>
              <Link to={`/lancamentos?mes=${d.month}&conta=${a.account_id}`} className="flex items-center justify-between gap-3 py-2.5 hover:underline">
                <span className="flex min-w-0 items-center gap-2 text-sm">
                  <PersonDot color={owner?.color ?? SHARED_COLOR} size={8} />
                  <span className="truncate font-medium">{a.name}</span>
                  {a.type === 'investimento' && <span className="rounded-md bg-bg px-1.5 py-0.5 text-[11px] font-semibold text-ink-2">investimento</span>}
                </span>
                <Money cents={a.balance_cents} className={`text-sm font-semibold ${a.balance_cents < 0 ? 'text-danger' : ''}`} />
              </Link>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

export function DashboardPage() {
  const [params, setParams] = useSearchParams();
  const nav = useNavigate();
  const { me, newTransaction, openTransaction } = useApp();
  const month = isValidMonth(params.get('mes') ?? '') ? params.get('mes')! : currentMonth();
  const q = useDashboard(month);
  const d = q.data;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold tracking-tight">Olá, {me.name}</h1>
        <MonthPicker month={month} onChange={m => setParams(m === currentMonth() ? {} : { mes: m })} />
      </div>

      {q.isLoading && <Spinner />}
      {q.isError && <ErrorBox>Não foi possível carregar o resumo. Confira a conexão e recarregue.</ErrorBox>}

      {d && d.accounts.length === 0 && (
        <EmptyState
          title="Comece cadastrando as contas"
          text="Cadastre as contas de vocês (a de cada um, a conjunta, a carteira) com o saldo de hoje. Os lançamentos partem daí."
          action={<Button onClick={() => nav('/contas?nova=1')}>Cadastrar conta</Button>}
        />
      )}

      {d && d.accounts.length > 0 && (
        <>
          <Hero d={d} />
          <MonthNumbers d={d} />
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <Categories d={d} />
            <div className="flex flex-col gap-5">
              <Accounts d={d} />
              <Cards d={d} />
            </div>
          </div>
          <Panel title="Últimos lançamentos" action={<Link to="/lancamentos" className="text-sm font-semibold text-ink-2 hover:text-ink">Ver todos</Link>}>
            {d.recent.length === 0 ? (
              <div className="flex flex-col items-start gap-3">
                <p className="text-sm text-ink-2">Nada lançado ainda.</p>
                <Button onClick={newTransaction}>Fazer o primeiro lançamento</Button>
              </div>
            ) : (
              <div className="-mx-2 flex flex-col">{d.recent.map(t => <TxRow key={t.id} t={t} onOpen={openTransaction} />)}</div>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}
