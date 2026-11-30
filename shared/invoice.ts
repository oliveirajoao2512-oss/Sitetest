// Regras do cartão de crédito, usadas no servidor (gravação) e no app (prévia).
//
// - A fatura é identificada pelo mês de VENCIMENTO.
// - Compra ANTES do dia de fechamento entra na fatura que fecha naquele mês;
//   no dia do fechamento ou depois, vai para a seguinte.
// - Vencimento maior que fechamento: vence no mesmo mês; senão, no seguinte.
// - Dia 31 em mês curto vira o último dia do mês.
// - Parcelas iguais; os centavos que sobram vão na 1ª.
import { addMonths } from './dates';

function daysInMonth(month: string): number {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function dayOf(month: string, day: number): string {
  return `${month}-${String(Math.min(day, daysInMonth(month))).padStart(2, '0')}`;
}

export interface InvoiceRef {
  reference_month: string; // mês de vencimento, 'YYYY-MM'
  closing_date: string;
  due_date: string;
}

export function invoiceByClosingMonth(closingMonth: string, closingDay: number, dueDay: number): InvoiceRef {
  const dueMonth = dueDay > closingDay ? closingMonth : addMonths(closingMonth, 1);
  return { reference_month: dueMonth, closing_date: dayOf(closingMonth, closingDay), due_date: dayOf(dueMonth, dueDay) };
}

/** Fatura em que cai uma compra feita em `date`. */
export function invoiceForPurchase(date: string, closingDay: number, dueDay: number): InvoiceRef {
  const month = date.slice(0, 7);
  const closingMonth = date >= dayOf(month, closingDay) ? addMonths(month, 1) : month;
  return invoiceByClosingMonth(closingMonth, closingDay, dueDay);
}

export function splitInstallments(total: number, n: number): number[] {
  const base = Math.floor(total / n);
  const rest = total - base * n;
  return Array.from({ length: n }, (_, i) => base + (i === 0 ? rest : 0));
}

export interface InstallmentPlan {
  number: number;
  amount_cents: number;
  invoice: InvoiceRef;
  competence_month: string; // mês em que a parcela conta no orçamento
}

export function planInstallments(
  date: string, total: number, n: number, closingDay: number, dueDay: number,
  mode: 'parcela' | 'total' = 'parcela',
): InstallmentPlan[] {
  const firstClosingMonth = invoiceForPurchase(date, closingDay, dueDay).closing_date.slice(0, 7);
  const purchaseMonth = date.slice(0, 7);
  return splitInstallments(total, n).map((amount, i) => ({
    number: i + 1,
    amount_cents: amount,
    invoice: invoiceByClosingMonth(addMonths(firstClosingMonth, i), closingDay, dueDay),
    competence_month: mode === 'total' ? purchaseMonth : addMonths(purchaseMonth, i),
  }));
}

export type InvoiceStatus = 'aberta' | 'fechada' | 'paga' | 'vencida';

export interface InvoiceSummary {
  invoice_id: string;
  card_id: string;
  reference_month: string;
  closing_date: string;
  due_date: string;
  total_cents: number;      // compras desta fatura
  paid_cents: number;       // pagamentos ligados a esta fatura
  amount_due_cents: number; // saldo acumulado até esta fatura (inclui o que ficou de antes)
}

export function invoiceStatus(inv: InvoiceSummary, today: string): InvoiceStatus {
  if (today < inv.closing_date) return 'aberta';
  if (inv.amount_due_cents <= 0) return 'paga';
  if (today > inv.due_date) return 'vencida';
  return 'fechada';
}

/** Próxima fatura a pagar de um cartão e quanto pagar nela (inclui atrasos). */
export function nextInvoice(invoices: InvoiceSummary[], today: string): { invoice: InvoiceSummary | null; toPay: number; overdue: boolean } {
  const sorted = [...invoices].sort((a, b) => a.due_date.localeCompare(b.due_date));
  const next = sorted.find(i => i.due_date >= today) ?? null;
  const late = [...sorted].reverse().find(i => i.due_date < today);
  const overdue = !!late && late.amount_due_cents > 0;
  if (next) return { invoice: next, toPay: Math.max(0, next.amount_due_cents), overdue };
  return { invoice: late ?? null, toPay: Math.max(0, late?.amount_due_cents ?? 0), overdue };
}
