import { CreditCard, Home, Landmark, ListOrdered, Plus, Settings } from 'lucide-react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { useLiveStatus } from '../api/realtime';
import { LogoMark, PersonDot } from '../lib/ui';
import { useApp } from './AppContext';

const NAV = [
  { to: '/', label: 'Início', icon: Home, end: true },
  { to: '/lancamentos', label: 'Lançamentos', icon: ListOrdered },
  { to: '/cartoes', label: 'Cartões', icon: CreditCard },
  { to: '/contas', label: 'Contas', icon: Landmark },
  { to: '/ajustes', label: 'Ajustes', icon: Settings },
];

function LiveBadge() {
  const s = useLiveStatus();
  const text = s === 'ao-vivo' ? 'Sincronizado' : s === 'conectando' ? 'Conectando…' : 'Reconectando…';
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-ink-3" title="Alterações de um aparecem na hora para o outro">
      <span className={`h-1.5 w-1.5 rounded-full ${s === 'ao-vivo' ? 'bg-income' : 'bg-warn animate-pulse'}`} />{text}
    </span>
  );
}

export function Layout() {
  const { me, users, newTransaction } = useApp();
  return (
    <div className="min-h-dvh">
      {/* PC: menu lateral */}
      <aside className="fixed inset-y-0 left-0 hidden w-60 flex-col border-r border-line bg-surface px-4 py-6 lg:flex">
        <div className="flex items-center gap-2.5 px-2">
          <LogoMark users={users} />
          <span className="text-[17px] font-extrabold tracking-tight">Nosso Dinheiro</span>
        </div>
        <button type="button" onClick={newTransaction}
          className="mt-7 flex h-11 items-center justify-center gap-2 rounded-xl bg-ink text-sm font-semibold text-white hover:bg-ink/90">
          <Plus size={18} /> Novo lançamento
        </button>
        <nav className="mt-6 flex flex-col gap-1" aria-label="Principal">
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end}
              className={({ isActive }) => `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors ${isActive ? 'bg-bg text-ink' : 'text-ink-2 hover:bg-bg hover:text-ink'}`}>
              <Icon size={18} />{label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto flex flex-col gap-3 px-2">
          <LiveBadge />
          <div className="flex items-center gap-2 text-sm font-semibold">
            <PersonDot color={me.color ?? '#8A8FA3'} size={10} />{me.name}
          </div>
        </div>
      </aside>

      {/* Celular: topo enxuto */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-bg/90 px-4 py-3 backdrop-blur lg:hidden">
        <div className="flex items-center gap-2">
          <LogoMark users={users} size={24} />
          <span className="font-extrabold tracking-tight">Nosso Dinheiro</span>
        </div>
        <div className="flex items-center gap-3">
          <LiveBadge />
          <Link to="/ajustes" aria-label="Ajustes" className="-mr-1 rounded-lg p-1.5 text-ink-2 hover:bg-surface"><Settings size={20} /></Link>
        </div>
      </header>

      <main className="lg:pl-60">
        <div className="mx-auto max-w-5xl px-4 pb-32 pt-5 sm:px-6 lg:px-10 lg:pb-12 lg:pt-8">
          <Outlet />
        </div>
      </main>

      {/* Celular: barra inferior com o lançamento no centro */}
      <nav aria-label="Principal" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden">
        <div className="mx-auto grid max-w-md grid-cols-5 items-end px-2">
          {NAV.slice(0, 2).map(item => <MobileTab key={item.to} {...item} />)}
          <div className="flex justify-center">
            <button type="button" onClick={newTransaction} aria-label="Novo lançamento"
              className="-mt-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-ink text-white shadow-[0_6px_16px_rgba(26,28,43,0.3)]">
              <Plus size={26} />
            </button>
          </div>
          {NAV.slice(2, 4).map(item => <MobileTab key={item.to} {...item} />)}
        </div>
      </nav>
    </div>
  );
}

function MobileTab({ to, label, icon: Icon, end }: (typeof NAV)[number]) {
  return (
    <NavLink to={to} end={end}
      className={({ isActive }) => `flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-semibold ${isActive ? 'text-ink' : 'text-ink-3'}`}>
      <Icon size={21} />{label}
    </NavLink>
  );
}
