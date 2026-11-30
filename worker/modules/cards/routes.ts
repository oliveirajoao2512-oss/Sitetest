// Cartões de crédito: cadastro, limite e faturas. Compras e pagamentos de fatura
// são lançamentos (módulo transactions); aqui ficam os resumos.
import { Hono } from 'hono';
import { todayISO } from '../../../shared/dates';
import { invoiceStatus, nextInvoice, type InvoiceSummary } from '../../../shared/invoice';
import { cardInput } from '../../../shared/schemas';
import type { AppEnv } from '../../env';
import { auditStatement } from '../../lib/audit';
import { badRequest, notFound, parse, readJson } from '../../lib/http';
import { notifyFamily } from '../../lib/realtime';

export const cardRoutes = new Hono<AppEnv>();

const CARD_SELECT = `
  SELECT c.id, c.name, c.holder_user_id, c.limit_cents, c.closing_day, c.due_day,
         c.default_payment_account_id, c.archived, s.used_cents, u.name AS holder_name,
         a.name AS payment_account_name
    FROM cards c
    JOIN v_card_summary s ON s.card_id = c.id
    LEFT JOIN users u ON u.id = c.holder_user_id
    LEFT JOIN accounts a ON a.id = c.default_payment_account_id`;

/** Resumo das faturas de um conjunto de cartões, com situação e próxima a pagar. */
export async function invoicesByCard(db: D1Database, familyId: string, cardId?: string) {
  const { results } = await db.prepare(
    `SELECT v.* FROM v_invoice_summary v JOIN cards c ON c.id = v.card_id
      WHERE c.family_id = ? ${cardId ? 'AND c.id = ?' : ''} ORDER BY v.due_date`,
  ).bind(...(cardId ? [familyId, cardId] : [familyId])).all<InvoiceSummary>();
  const today = todayISO();
  const map = new Map<string, (InvoiceSummary & { status: string })[]>();
  for (const inv of results) {
    const list = map.get(inv.card_id) ?? [];
    list.push({ ...inv, status: invoiceStatus(inv, today) });
    map.set(inv.card_id, list);
  }
  return { map, today };
}

cardRoutes.get('/', async c => {
  const familyId = c.get('user').family_id;
  const { results: cards } = await c.env.DB.prepare(`${CARD_SELECT} WHERE c.family_id = ? ORDER BY c.archived, c.name`)
    .bind(familyId).all<Record<string, unknown> & { id: string }>();
  const { map, today } = await invoicesByCard(c.env.DB, familyId);
  return c.json({
    today,
    cards: cards.map(card => {
      const invoices = map.get(card.id) ?? [];
      const next = nextInvoice(invoices, today);
      return { ...card, invoices, next_invoice_id: next.invoice?.invoice_id ?? null, to_pay_cents: next.toPay, overdue: next.overdue };
    }),
  });
});

/** Uma fatura: compras (parcelas) e pagamentos. */
cardRoutes.get('/:id/invoices/:invoiceId', async c => {
  const familyId = c.get('user').family_id;
  const { id, invoiceId } = c.req.param();
  const db = c.env.DB;
  const [inv, items, payments] = await db.batch([
    db.prepare(
      `SELECT v.* FROM v_invoice_summary v JOIN cards c ON c.id = v.card_id
        WHERE v.invoice_id = ? AND v.card_id = ? AND c.family_id = ?`,
    ).bind(invoiceId, id, familyId),
    db.prepare(
      `SELECT i.id, i.number, i.amount_cents, t.installments, t.id AS transaction_id, t.description, t.date,
              t.scope, t.responsible_user_id, c.name AS category_name, c.id AS category_id, c.parent_id AS category_parent_id
         FROM card_installments i
         JOIN v_tx t ON t.id = i.transaction_id
         LEFT JOIN categories c ON c.id = t.category_id
        WHERE i.invoice_id = ? ORDER BY t.date, t.created_at`,
    ).bind(invoiceId),
    db.prepare(
      `SELECT t.id, t.amount_cents, t.date, a.name AS account_name, u.name AS created_by_name
         FROM v_tx t JOIN accounts a ON a.id = t.account_id JOIN users u ON u.id = t.created_by
        WHERE t.type = 'pagamento_fatura' AND t.invoice_id = ? ORDER BY t.date`,
    ).bind(invoiceId),
  ]);
  const summary = inv.results[0] as InvoiceSummary | undefined;
  if (!summary) throw notFound('Fatura não encontrada');
  return c.json({
    invoice: { ...summary, status: invoiceStatus(summary, todayISO()) },
    items: items.results,
    payments: payments.results,
  });
});

async function checkRefs(db: D1Database, familyId: string, holder: string, account: string | null) {
  const u = await db.prepare('SELECT 1 FROM users WHERE id = ? AND family_id = ?').bind(holder, familyId).first();
  if (!u) throw badRequest('Titular inválido');
  if (account) {
    const a = await db.prepare('SELECT 1 FROM accounts WHERE id = ? AND family_id = ?').bind(account, familyId).first();
    if (!a) throw badRequest('Conta de pagamento inválida');
  }
}

cardRoutes.post('/', async c => {
  const user = c.get('user');
  const input = parse(cardInput, await readJson(c));
  await checkRefs(c.env.DB, user.family_id, input.holder_user_id, input.default_payment_account_id);
  const id = crypto.randomUUID();
  const db = c.env.DB;
  const res = await db.batch([
    db.prepare(
      `INSERT INTO cards (id, family_id, name, holder_user_id, limit_cents, closing_day, due_day, default_payment_account_id, archived)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)`,
    ).bind(id, user.family_id, input.name, input.holder_user_id, input.limit_cents, input.closing_day, input.due_day,
      input.default_payment_account_id),
    auditStatement(db, { familyId: user.family_id, userId: user.id, entity: 'card', entityId: id, action: 'criar', after: input }),
  ]);
  notifyFamily(c, { entities: ['cards'], seq: res[1].meta.last_row_id, summary: `cadastrou o cartão ${input.name}` });
  return c.json({ card: await db.prepare(`${CARD_SELECT} WHERE c.id = ?`).bind(id).first() }, 201);
});

cardRoutes.put('/:id', async c => {
  const user = c.get('user');
  const id = c.req.param('id');
  const input = parse(cardInput, await readJson(c));
  const db = c.env.DB;
  const before = await db.prepare('SELECT * FROM cards WHERE id = ? AND family_id = ?').bind(id, user.family_id).first();
  if (!before) throw notFound('Cartão não encontrado');
  await checkRefs(db, user.family_id, input.holder_user_id, input.default_payment_account_id);
  // Novo dia de fechamento/vencimento vale para as próximas compras; as já lançadas ficam nas faturas onde estão.
  const res = await db.batch([
    db.prepare(
      `UPDATE cards SET name = ?, holder_user_id = ?, limit_cents = ?, closing_day = ?, due_day = ?,
              default_payment_account_id = ?, archived = ? WHERE id = ?`,
    ).bind(input.name, input.holder_user_id, input.limit_cents, input.closing_day, input.due_day,
      input.default_payment_account_id, input.archived ? 1 : 0, id),
    auditStatement(db, { familyId: user.family_id, userId: user.id, entity: 'card', entityId: id, action: 'editar', before, after: input }),
  ]);
  notifyFamily(c, { entities: ['cards'], seq: res[1].meta.last_row_id, summary: `alterou o cartão ${input.name}` });
  return c.json({ card: await db.prepare(`${CARD_SELECT} WHERE c.id = ?`).bind(id).first() });
});
