export interface User { id: string; name: string; color: string | null; login?: string; family_id?: string }

export interface Status { setupRequired: boolean; setupTokenConfigured: boolean; setupUsers: string[]; user: User | null }

export interface Account {
  id: string; name: string; type: 'corrente' | 'poupanca' | 'carteira' | 'investimento';
  owner_user_id: string | null; owner_name: string | null; institution: string | null;
  opening_balance_cents: number; opening_date: string; archived: number; balance_cents: number;
}

export interface Category {
  id: string; parent_id: string | null; name: string; kind: 'receita' | 'despesa';
  classification: string | null; sort_order: number;
}

export type TxType = 'receita' | 'despesa' | 'transferencia' | 'pagamento_fatura';

export interface Transaction {
  id: string; type: TxType; status: string; amount_cents: number; date: string; description: string;
  category_id: string | null; payment_method: string | null; account_id: string | null; to_account_id: string | null;
  card_id: string | null; invoice_id: string | null; installments: number;
  card_name: string | null; invoice_reference_month: string | null; invoice_due_date: string | null;
  scope: 'individual' | 'compartilhado' | null; responsible_user_id: string | null;
  created_by: string; created_at: string; updated_by: string | null; updated_at: string | null;
  deleted_by: string | null; deleted_at: string | null; version: string;
  category_name: string | null; category_parent_id: string | null; parent_category_name: string | null;
  account_name: string | null; account_type: string | null; to_account_name: string | null; to_account_type: string | null;
  created_by_name: string; responsible_name: string | null; updated_by_name: string | null; deleted_by_name: string | null;
}

export interface HistoryEntry {
  seq: number; action: 'criar' | 'editar' | 'excluir' | 'restaurar'; at: string;
  before_json: string | null; after_json: string | null; user_name: string | null;
}

export type InvoiceStatus = 'aberta' | 'fechada' | 'paga' | 'vencida';

export interface Invoice {
  invoice_id: string; card_id: string; reference_month: string; closing_date: string; due_date: string;
  total_cents: number; paid_cents: number; amount_due_cents: number; status: InvoiceStatus;
}

export interface Card {
  id: string; name: string; holder_user_id: string; holder_name: string; limit_cents: number;
  closing_day: number; due_day: number; default_payment_account_id: string | null; payment_account_name: string | null;
  archived: number; used_cents: number; invoices: Invoice[]; next_invoice_id: string | null; to_pay_cents: number; overdue: boolean;
}

export interface InvoiceDetail {
  invoice: Invoice;
  items: { id: string; number: number; amount_cents: number; installments: number; transaction_id: string; description: string; date: string;
    scope: string | null; responsible_user_id: string | null; category_name: string | null; category_id: string | null; category_parent_id: string | null }[];
  payments: { id: string; amount_cents: number; date: string; account_name: string; created_by_name: string }[];
}

export interface Installment { number: number; amount_cents: number; competence_month: string; reference_month: string; due_date: string }

export interface Dashboard {
  month: string;
  available_cents: number; invested_cents: number; income_cents: number;
  spending_cents: number; prev_spending_cents: number;
  accounts: { account_id: string; name: string; type: string; owner_user_id: string | null; balance_cents: number }[];
  by_person: { scope: string; responsible_user_id: string | null; total: number }[];
  by_category: { category_id: string; name: string; total: number }[];
  recent: Transaction[];
  cards: { id: string; name: string; holder_user_id: string; limit_cents: number; used_cents: number; to_pay_cents: number;
    overdue: boolean; next_due_date: string | null; next_reference_month: string | null }[];
  invoices_to_pay_cents: number;
  card_debt_cents: number;
}

export interface TxFilters {
  month?: string; type?: string; person?: string; account?: string; card?: string; category?: string; q?: string; trash?: boolean;
}
