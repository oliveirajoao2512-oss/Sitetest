// SQL dos lançamentos. Toda consulta filtra pela família.
import { monthRange } from '../../../shared/dates';

export const TX_SELECT = `
  SELECT t.id, t.type, t.status, t.amount_cents, t.date, t.description, t.category_id, t.payment_method,
         t.account_id, t.to_account_id, t.card_id, t.invoice_id, t.installments,
         t.scope, t.responsible_user_id, t.created_by, t.created_at,
         t.updated_by, t.updated_at, t.deleted_by, t.deleted_at,
         COALESCE(t.updated_at, t.created_at) AS version,
         c.name AS category_name, c.parent_id AS category_parent_id, pc.name AS parent_category_name,
         a.name AS account_name, ta.name AS to_account_name, ta.type AS to_account_type, a.type AS account_type,
         cd.name AS card_name, inv.reference_month AS invoice_reference_month, inv.due_date AS invoice_due_date,
         cu.name AS created_by_name, ru.name AS responsible_name, uu.name AS updated_by_name, du.name AS deleted_by_name
    FROM transactions t
    LEFT JOIN categories c  ON c.id  = t.category_id
    LEFT JOIN categories pc ON pc.id = c.parent_id
    LEFT JOIN accounts a    ON a.id  = t.account_id
    LEFT JOIN accounts ta   ON ta.id = t.to_account_id
    LEFT JOIN cards cd      ON cd.id = t.card_id
    LEFT JOIN card_invoices inv ON inv.id = t.invoice_id
    LEFT JOIN users cu ON cu.id = t.created_by
    LEFT JOIN users ru ON ru.id = t.responsible_user_id
    LEFT JOIN users uu ON uu.id = t.updated_by
    LEFT JOIN users du ON du.id = t.deleted_by`;

export interface TxFilters {
  month?: string;
  type?: string;
  account?: string;
  card?: string;
  category?: string;
  person?: string; // id do usuário ou 'compartilhado'
  q?: string;
  trash?: boolean;
  limit?: number;
}

export function listStatement(db: D1Database, familyId: string, f: TxFilters): D1PreparedStatement {
  const where = ['t.family_id = ?'];
  const args: unknown[] = [familyId];
  where.push(f.trash ? 't.deleted_at IS NOT NULL' : 't.deleted_at IS NULL');
  if (f.month) {
    const r = monthRange(f.month);
    where.push('t.date >= ? AND t.date < ?');
    args.push(r.start, r.end);
  }
  if (f.type) { where.push('t.type = ?'); args.push(f.type); }
  if (f.account) { where.push('(t.account_id = ? OR t.to_account_id = ?)'); args.push(f.account, f.account); }
  if (f.card) { where.push('t.card_id = ?'); args.push(f.card); }
  if (f.category) { where.push('(t.category_id = ? OR c.parent_id = ?)'); args.push(f.category, f.category); }
  if (f.person === 'compartilhado') where.push(`t.scope = 'compartilhado'`);
  else if (f.person) { where.push('t.responsible_user_id = ?'); args.push(f.person); }
  if (f.q) { where.push('t.description LIKE ?'); args.push(`%${f.q.replace(/[%_]/g, '')}%`); }
  const order = f.trash ? 't.deleted_at DESC' : 't.date DESC, t.created_at DESC';
  const limit = Math.min(Math.max(f.limit ?? 500, 1), 500);
  return db.prepare(`${TX_SELECT} WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT ${limit}`).bind(...args);
}

export function getStatement(db: D1Database, familyId: string, id: string): D1PreparedStatement {
  return db.prepare(`${TX_SELECT} WHERE t.family_id = ? AND t.id = ?`).bind(familyId, id);
}

export function installmentsStatement(db: D1Database, familyId: string, id: string): D1PreparedStatement {
  return db.prepare(
    `SELECT i.number, i.amount_cents, i.competence_month, inv.reference_month, inv.due_date
       FROM card_installments i
       JOIN card_invoices inv ON inv.id = i.invoice_id
       JOIN transactions t ON t.id = i.transaction_id
      WHERE t.family_id = ? AND i.transaction_id = ?
      ORDER BY i.number`,
  ).bind(familyId, id);
}

export function historyStatement(db: D1Database, familyId: string, id: string): D1PreparedStatement {
  return db.prepare(
    `SELECT l.seq, l.action, l.at, l.before_json, l.after_json, u.name AS user_name
       FROM audit_log l LEFT JOIN users u ON u.id = l.user_id
      WHERE l.family_id = ? AND l.entity = 'transaction' AND l.entity_id = ?
      ORDER BY l.seq`,
  ).bind(familyId, id);
}
