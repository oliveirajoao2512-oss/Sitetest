// Contexto do app logado: quem sou eu, a família e as folhas (novo lançamento,
// detalhe, edição) que podem ser abertas de qualquer tela.
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import type { Transaction, User } from '../api/types';
import { TransactionDetail } from './TransactionDetail';
import { TransactionForm } from './TransactionForm';

interface AppCtxValue {
  me: User;
  users: User[];
  other: User | undefined;
  newTransaction: () => void;
  openTransaction: (id: string) => void;
  editTransaction: (tx: Transaction) => void;
}

const AppCtx = createContext<AppCtxValue | null>(null);

export function useApp(): AppCtxValue {
  const v = useContext(AppCtx);
  if (!v) throw new Error('useApp fora do AppProvider');
  return v;
}

type SheetState = { kind: 'new' } | { kind: 'detail'; id: string } | { kind: 'edit'; tx: Transaction } | null;

export function AppProvider({ me, users, children }: { me: User; users: User[]; children: ReactNode }) {
  const [sheet, setSheet] = useState<SheetState>(null);
  const close = useCallback(() => setSheet(null), []);

  const value = useMemo<AppCtxValue>(() => ({
    me,
    users,
    other: users.find(u => u.id !== me.id),
    newTransaction: () => setSheet({ kind: 'new' }),
    openTransaction: id => setSheet({ kind: 'detail', id }),
    editTransaction: tx => setSheet({ kind: 'edit', tx }),
  }), [me, users]);

  return (
    <AppCtx.Provider value={value}>
      {children}
      {sheet?.kind === 'new' && <TransactionForm onClose={close} />}
      {sheet?.kind === 'edit' && <TransactionForm initial={sheet.tx} onClose={close} />}
      {sheet?.kind === 'detail' && <TransactionDetail id={sheet.id} onClose={close} />}
    </AppCtx.Provider>
  );
}
