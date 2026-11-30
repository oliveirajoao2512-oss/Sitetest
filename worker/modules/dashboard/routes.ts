// Resumo do mês. Todos os números vêm das views do banco (uma fonte só).
import { Hono } from 'hono';
import { addMonths, currentMonth, isValidMonth, monthRange } from '../../../shared/dates';
import type { AppEnv } from '../../env';
import { badRequest } from '../../lib/http';
import { nextInvoice } from '../../../shared/invoice';
import { invoicesByCard } from '../cards/routes';
import { listStatement } from '../transactions/repo';

export const dashboardRoutes = new Hono<AppEnv>();

dashboardRoutes.get('/', async c => {
  const familyId = c.get('user').family_id;
  const month = c.req.query('month') || currentMonth();
  if (!isValidMonth(month)) throw badRequest('Mês inválido');
  const prev = addMonths(month, -1);
  const r = monthRange(month);
  const db = c.env.DB;

  const [balances, income, spending, prevSpending, byPerson, byCategory, recent] = await db.batch([
    db.prepare(
      `SELECT b.account_id, b.name, b.type, b.owner_user_id, b.balance_cents
         FROM v_account_balances b JOIN accounts a ON a.id = b.account_id
        WHERE b.family_id = ? AND a.archived = 0
        ORDER BY CASE b.type WHEN 'investimento' THEN 1 ELSE 0 END, b.balance_cents DESC`,
    ).bind(familyId),
    db.prepare(
      `SELECT COALESCE(SUM(amount_cents), 0) AS total FROM v_tx
        WHERE family_id = ? AND type = 'receita' AND date >= ? AND date < ?`,
    ).bind(familyId, r.start, r.end),
    db.prepare('SELECT COALESCE(SUM(amount_cents), 0) AS total FROM v_consumption WHERE family_id = ? AND month = ?')
      .bind(familyId, month),
    db.prepare('SELECT COALESCE(SUM(amount_cents), 0) AS total FROM v_consumption WHERE family_id = ? AND month = ?')
      .bind(familyId, prev),
    db.prepare(
      `SELECT scope, responsible_user_id, SUM(amount_cents) AS total FROM v_consumption
        WHERE family_id = ? AND month = ? GROUP BY scope, responsible_user_id`,
    ).bind(familyId, month),
    db.prepare(
      `SELECT d.root_category_id AS category_id, c.name, SUM(d.amount_cents) AS total
         FROM v_consumption_detail d JOIN categories c ON c.id = d.root_category_id
        WHERE d.family_id = ? AND d.month = ?
        GROUP BY d.root_category_id ORDER BY total DESC`,
    ).bind(familyId, month),
    listStatement(db, familyId, { limit: 6 }),
  ]);

  // Cartões: próxima fatura de cada um e dívida total (inclui parcelas futuras).
  const [{ results: cards }, { map, today }] = await Promise.all([
    db.prepare(
      `SELECT c.id, c.name, c.holder_user_id, c.limit_cents, s.used_cents
         FROM cards c JOIN v_card_summary s ON s.card_id = c.id
        WHERE c.family_id = ? AND c.archived = 0 ORDER BY c.name`,
    ).bind(familyId).all<{ id: string; name: string; holder_user_id: string; limit_cents: number; used_cents: number }>(),
    invoicesByCard(db, familyId),
  ]);
  const cardSummaries = cards.map(card => {
    const n = nextInvoice(map.get(card.id) ?? [], today);
    return { ...card, to_pay_cents: n.toPay, overdue: n.overdue, next_due_date: n.invoice?.due_date ?? null, next_reference_month: n.invoice?.reference_month ?? null };
  });

  type Bal = { account_id: string; name: string; type: string; owner_user_id: string | null; balance_cents: number };
  const accounts = balances.results as Bal[];
  const first = <T>(res: D1Result) => (res.results[0] as { total: T }).total;

  return c.json({
    month,
    available_cents: accounts.filter(a => a.type !== 'investimento').reduce((s, a) => s + a.balance_cents, 0),
    invested_cents: accounts.filter(a => a.type === 'investimento').reduce((s, a) => s + a.balance_cents, 0),
    income_cents: first<number>(income),
    spending_cents: first<number>(spending),
    prev_spending_cents: first<number>(prevSpending),
    accounts,
    by_person: byPerson.results,
    by_category: byCategory.results,
    recent: recent.results,
    cards: cardSummaries,
    invoices_to_pay_cents: cardSummaries.reduce((s, c) => s + c.to_pay_cents, 0),
    card_debt_cents: cardSummaries.reduce((s, c) => s + Math.max(0, c.used_cents), 0),
  });
});
