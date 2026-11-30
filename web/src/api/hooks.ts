import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AccountInput, CardInput, TransactionInput } from '../../../shared/schemas';
import { api } from './client';
import type { Account, Card, Category, Dashboard, HistoryEntry, Installment, InvoiceDetail, Status, Transaction, TxFilters, User } from './types';

export const useStatus = () => useQuery({ queryKey: ['status'], queryFn: () => api<Status>('GET', '/auth/status') });

export const useMe = () =>
  useQuery({ queryKey: ['me'], queryFn: () => api<{ user: User; users: User[] }>('GET', '/me') });

export const useAccounts = () =>
  useQuery({ queryKey: ['accounts'], queryFn: async () => (await api<{ accounts: Account[] }>('GET', '/accounts')).accounts });

export const useCategories = () =>
  useQuery({
    queryKey: ['categories'], staleTime: 5 * 60_000,
    queryFn: async () => (await api<{ categories: Category[] }>('GET', '/categories')).categories,
  });

export const useCards = () =>
  useQuery({ queryKey: ['cards'], queryFn: () => api<{ today: string; cards: Card[] }>('GET', '/cards') });

export const useInvoice = (cardId: string | null, invoiceId: string | null) =>
  useQuery({
    queryKey: ['invoice', cardId, invoiceId], enabled: !!cardId && !!invoiceId,
    queryFn: () => api<InvoiceDetail>('GET', `/cards/${cardId}/invoices/${encodeURIComponent(invoiceId!)}`),
  });

function qs(f: TxFilters) {
  const p = new URLSearchParams();
  if (f.month) p.set('month', f.month);
  if (f.type) p.set('type', f.type);
  if (f.person) p.set('person', f.person);
  if (f.account) p.set('account', f.account);
  if (f.card) p.set('card', f.card);
  if (f.category) p.set('category', f.category);
  if (f.q) p.set('q', f.q);
  if (f.trash) p.set('trash', '1');
  return p.toString();
}

export const useTransactions = (f: TxFilters) =>
  useQuery({
    queryKey: ['transactions', f],
    queryFn: async () => (await api<{ transactions: Transaction[] }>('GET', `/transactions?${qs(f)}`)).transactions,
    placeholderData: prev => prev,
  });

export const useTransaction = (id: string | null) =>
  useQuery({
    queryKey: ['transaction', id], enabled: !!id,
    queryFn: () => api<{ transaction: Transaction; history: HistoryEntry[]; installments: Installment[] }>('GET', `/transactions/${id}`),
  });

export const useDashboard = (month: string) =>
  useQuery({
    queryKey: ['dashboard', month], placeholderData: prev => prev,
    queryFn: () => api<Dashboard>('GET', `/dashboard?month=${month}`),
  });

/** Depois de qualquer gravação, tudo que depende de saldo é recarregado. */
export function useInvalidateMoney() {
  const qc = useQueryClient();
  return () => Promise.all([
    qc.invalidateQueries({ queryKey: ['transactions'] }),
    qc.invalidateQueries({ queryKey: ['transaction'] }),
    qc.invalidateQueries({ queryKey: ['dashboard'] }),
    qc.invalidateQueries({ queryKey: ['accounts'] }),
    qc.invalidateQueries({ queryKey: ['cards'] }),
    qc.invalidateQueries({ queryKey: ['invoice'] }),
  ]);
}

type TxResponse = { transaction: Transaction; created?: boolean; duplicates?: { id: string; created_by_name: string }[] };

export function useSaveTransaction() {
  const invalidate = useInvalidateMoney();
  return useMutation({
    mutationFn: (v: { id?: string; version?: string; idempotencyKey: string; data: TransactionInput }) =>
      v.id
        ? api<TxResponse>('PUT', `/transactions/${v.id}`, { version: v.version, data: v.data })
        : api<TxResponse>('POST', '/transactions', { idempotency_key: v.idempotencyKey, data: v.data }),
    onSuccess: () => invalidate(),
  });
}

export function useDeleteTransaction() {
  const invalidate = useInvalidateMoney();
  return useMutation({
    mutationFn: (id: string) => api('DELETE', `/transactions/${id}`),
    onSuccess: () => invalidate(),
  });
}

export function useRestoreTransaction() {
  const invalidate = useInvalidateMoney();
  return useMutation({
    mutationFn: (id: string) => api('POST', `/transactions/${id}/restore`),
    onSuccess: () => invalidate(),
  });
}

export function useSaveCard() {
  const invalidate = useInvalidateMoney();
  return useMutation({
    mutationFn: (v: { id?: string; data: CardInput }) =>
      v.id ? api<{ card: Card }>('PUT', `/cards/${v.id}`, v.data) : api<{ card: Card }>('POST', '/cards', v.data),
    onSuccess: () => invalidate(),
  });
}

export function useSaveAccount() {
  const invalidate = useInvalidateMoney();
  return useMutation({
    mutationFn: (v: { id?: string; data: AccountInput }) =>
      v.id ? api<{ account: Account }>('PUT', `/accounts/${v.id}`, v.data) : api<{ account: Account }>('POST', '/accounts', v.data),
    onSuccess: () => invalidate(),
  });
}
