// Regras de negócio dos lançamentos: receita, despesa (à vista ou no crédito),
// transferência e pagamento de fatura.
import { planInstallments, type InstallmentPlan } from '../../../shared/invoice';
import type { TransactionInput } from '../../../shared/schemas';
import type { AppUser } from '../../env';
import { auditStatement } from '../../lib/audit';
import { badRequest, conflict, notFound, nowISO } from '../../lib/http';
import { getStatement } from './repo';

/** Linha pronta para gravar: todos os campos explícitos (edição troca o tipo sem sobras). */
export interface TxRow {
  type: string;
  amount_cents: number;
  date: string;
  description: string;
  category_id: string | null;
  payment_method: string | null;
  account_id: string | null;
  to_account_id: string | null;
  card_id: string | null;
  invoice_id: string | null;
  installments: number;
  scope: string | null;
  responsible_user_id: string | null;
}

export interface Normalized {
  row: TxRow;
  /** Parcelas (só compra no crédito), já com a fatura de cada uma. */
  plan: (InstallmentPlan & { invoice_id: string })[];
}

type CardRow = { id: string; closing_day: number; due_day: number; archived: number };

export const invoiceId = (cardId: string, referenceMonth: string) => `${cardId}:${referenceMonth}`;

/** Confere contas, cartão, fatura, categoria e responsável; monta a linha e as parcelas. */
export async function normalize(db: D1Database, familyId: string, input: TransactionInput, isCreate: boolean): Promise<Normalized> {
  const isCredit = input.type === 'despesa' && input.payment_method === 'credito';

  // Contas envolvidas
  const accountIds = [
    ...(input.type === 'transferencia' ? [input.account_id, input.to_account_id] : []),
    ...((input.type === 'receita' || input.type === 'pagamento_fatura' || (input.type === 'despesa' && !isCredit)) && input.account_id ? [input.account_id] : []),
  ];
  if (accountIds.length) {
    const { results } = await db.prepare(
      `SELECT id, archived FROM accounts WHERE family_id = ? AND id IN (${accountIds.map(() => '?').join(',')})`,
    ).bind(familyId, ...accountIds).all<{ id: string; archived: number }>();
    for (const aid of accountIds) {
      const a = results.find(x => x.id === aid);
      if (!a) throw badRequest('Conta inválida');
      if (isCreate && a.archived) throw badRequest('Essa conta está arquivada');
    }
  }

  // Cartão (compra no crédito ou pagamento de fatura)
  let card: CardRow | null = null;
  if (isCredit || input.type === 'pagamento_fatura') {
    card = await db.prepare('SELECT id, closing_day, due_day, archived FROM cards WHERE id = ? AND family_id = ?')
      .bind(input.card_id, familyId).first<CardRow>();
    if (!card) throw badRequest('Cartão inválido');
    if (isCreate && isCredit && card.archived) throw badRequest('Esse cartão está arquivado');
  }

  if (input.type === 'pagamento_fatura') {
    const inv = await db.prepare('SELECT card_id FROM card_invoices WHERE id = ?').bind(input.invoice_id).first<string>('card_id');
    if (inv !== input.card_id) throw badRequest('Fatura inválida para este cartão');
    return {
      row: {
        type: 'pagamento_fatura', amount_cents: input.amount_cents, date: input.date, description: input.description,
        category_id: null, payment_method: null, account_id: input.account_id, to_account_id: null,
        card_id: input.card_id, invoice_id: input.invoice_id, installments: 1, scope: null, responsible_user_id: null,
      },
      plan: [],
    };
  }

  // Categoria (receita e despesa)
  let category_id: string | null = null;
  if (input.type === 'receita' || input.type === 'despesa') {
    const cat = await db.prepare('SELECT kind FROM categories WHERE id = ? AND family_id = ?')
      .bind(input.category_id, familyId).first<{ kind: string }>();
    if (!cat) throw badRequest('Categoria inválida');
    if (cat.kind !== input.type) {
      throw badRequest(input.type === 'receita' ? 'Escolha uma categoria de entrada' : 'Escolha uma categoria de saída');
    }
    category_id = input.category_id;
  }

  const scope = input.scope ?? null;
  const responsible = scope === 'individual' ? input.responsible_user_id : null;
  if (responsible) {
    const u = await db.prepare('SELECT 1 FROM users WHERE id = ? AND family_id = ?').bind(responsible, familyId).first();
    if (!u) throw badRequest('Responsável inválido');
  }

  let plan: Normalized['plan'] = [];
  if (isCredit && card) {
    const mode = (await db.prepare('SELECT installment_budget_mode FROM families WHERE id = ?').bind(familyId)
      .first<string>('installment_budget_mode')) === 'total' ? 'total' : 'parcela';
    plan = planInstallments(input.date, input.amount_cents, input.installments, card.closing_day, card.due_day, mode)
      .map(p => ({ ...p, invoice_id: invoiceId(card!.id, p.invoice.reference_month) }));
  }

  return {
    row: {
      type: input.type,
      amount_cents: input.amount_cents,
      date: input.date,
      description: input.description,
      category_id,
      payment_method: input.type === 'transferencia' ? null : (input.payment_method ?? null),
      account_id: isCredit ? null : input.account_id,
      to_account_id: input.type === 'transferencia' ? input.to_account_id : null,
      card_id: isCredit ? input.card_id : null,
      invoice_id: null,
      installments: isCredit ? input.installments : 1,
      scope,
      responsible_user_id: responsible,
    },
    plan,
  };
}

/** Gasto/receita igual lançado pelo OUTRO no mesmo dia: avisa, não bloqueia. */
export async function findPossibleDuplicates(db: D1Database, user: AppUser, row: TxRow) {
  if (row.type !== 'despesa' && row.type !== 'receita') return [];
  const { results } = await db.prepare(
    `SELECT t.id, u.name AS created_by_name FROM transactions t JOIN users u ON u.id = t.created_by
      WHERE t.family_id = ? AND t.deleted_at IS NULL AND t.type = ? AND t.amount_cents = ?
        AND t.date = ? AND t.category_id = ? AND t.created_by <> ? LIMIT 3`,
  ).bind(user.family_id, row.type, row.amount_cents, row.date, row.category_id, user.id).all();
  return results;
}

/** Faturas que as parcelas usam (criadas se ainda não existirem). */
function invoiceStatements(db: D1Database, cardId: string | null, plan: Normalized['plan']) {
  if (!cardId) return [];
  return plan.map(p => db.prepare(
    `INSERT INTO card_invoices (id, card_id, reference_month, closing_date, due_date) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(card_id, reference_month) DO NOTHING`,
  ).bind(p.invoice_id, cardId, p.invoice.reference_month, p.invoice.closing_date, p.invoice.due_date));
}

/** Parcelas, gravadas só se a condição (o lançamento foi gravado mesmo) for verdadeira. */
function installmentStatements(db: D1Database, txId: string, cardId: string | null, plan: Normalized['plan'], guardSql: string, guardArgs: unknown[]) {
  if (!cardId) return [];
  return plan.map(p => db.prepare(
    `INSERT INTO card_installments (id, transaction_id, card_id, invoice_id, number, amount_cents, competence_month)
     SELECT ?, ?, ?, ?, ?, ?, ? WHERE ${guardSql}`,
  ).bind(`${txId}:${p.number}`, txId, cardId, p.invoice_id, p.number, p.amount_cents, p.competence_month, ...guardArgs));
}

export async function createTransaction(db: D1Database, user: AppUser, n: Normalized, idempotencyKey: string) {
  const { row, plan } = n;
  const id = crypto.randomUUID();
  const now = nowISO();
  const stmts = [
    ...invoiceStatements(db, row.card_id, plan),
    db.prepare(
      `INSERT INTO transactions (id, family_id, type, status, amount_cents, date, description, category_id,
         payment_method, account_id, to_account_id, card_id, invoice_id, installments, scope, responsible_user_id,
         idempotency_key, created_by, created_at)
       VALUES (?, ?, ?, 'efetivado', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(family_id, idempotency_key) DO NOTHING`,
    ).bind(id, user.family_id, row.type, row.amount_cents, row.date, row.description, row.category_id,
      row.payment_method, row.account_id, row.to_account_id, row.card_id, row.invoice_id, row.installments,
      row.scope, row.responsible_user_id, idempotencyKey, user.id, now),
    auditStatement(db, { familyId: user.family_id, userId: user.id, entity: 'transaction', entityId: id, action: 'criar', after: row, onlyIfChanged: true }),
    // Reenvio do mesmo formulário: o lançamento não é criado, então as parcelas também não.
    ...installmentStatements(db, id, row.card_id, plan, 'EXISTS (SELECT 1 FROM transactions WHERE id = ?)', [id]),
  ];
  const txIndex = row.card_id ? plan.length : 0;
  const res = await db.batch(stmts);
  if (res[txIndex].meta.changes === 1) {
    return { id, created: true, seq: res[txIndex + 1].meta.last_row_id };
  }
  // Mesmo formulário enviado de novo (toque duplo, internet instável): devolve o que já existe.
  const existing = await db.prepare('SELECT id FROM transactions WHERE family_id = ? AND idempotency_key = ?')
    .bind(user.family_id, idempotencyKey).first<string>('id');
  if (!existing) throw conflict('Não foi possível gravar. Tente de novo.');
  return { id: existing, created: false, seq: null };
}

type Current = Record<string, unknown> & { version: string; updated_by_name: string | null; created_by_name: string };

async function loadCurrent(db: D1Database, familyId: string, id: string): Promise<Current> {
  const cur = await getStatement(db, familyId, id).first<Current>();
  if (!cur) throw notFound('Lançamento não encontrado');
  return cur;
}

export async function updateTransaction(db: D1Database, user: AppUser, id: string, n: Normalized, version: string) {
  const { row, plan } = n;
  const cur = await loadCurrent(db, user.family_id, id);
  if (cur.deleted_at) throw conflict('Este lançamento está na lixeira. Restaure antes de editar.');
  const staleError = (c: Current) => conflict(
    `${c.updated_by_name ?? c.created_by_name} alterou este lançamento enquanto você editava.`,
    { reason: 'stale', by: c.updated_by_name ?? c.created_by_name, at: c.version },
  );
  if (cur.version !== version) throw staleError(cur);

  const now = nowISO();
  // As parcelas antigas saem e as novas entram só se ESTA edição foi gravada
  // (marcada pelo updated_at/updated_by que ela mesma escreveu).
  const guard = 'EXISTS (SELECT 1 FROM transactions WHERE id = ? AND updated_at = ? AND updated_by = ?)';
  const guardArgs = [id, now, user.id];
  const stmts = [
    ...invoiceStatements(db, row.card_id, plan),
    db.prepare(
      `UPDATE transactions SET type = ?, amount_cents = ?, date = ?, description = ?, category_id = ?,
              payment_method = ?, account_id = ?, to_account_id = ?, card_id = ?, invoice_id = ?, installments = ?,
              scope = ?, responsible_user_id = ?, updated_by = ?, updated_at = ?
        WHERE id = ? AND family_id = ? AND deleted_at IS NULL AND COALESCE(updated_at, created_at) = ?`,
    ).bind(row.type, row.amount_cents, row.date, row.description, row.category_id, row.payment_method,
      row.account_id, row.to_account_id, row.card_id, row.invoice_id, row.installments, row.scope,
      row.responsible_user_id, user.id, now, id, user.family_id, version),
    auditStatement(db, {
      familyId: user.family_id, userId: user.id, entity: 'transaction', entityId: id, action: 'editar',
      before: pickRow(cur), after: row, onlyIfChanged: true,
    }),
    db.prepare(`DELETE FROM card_installments WHERE transaction_id = ? AND ${guard}`).bind(id, ...guardArgs),
    ...installmentStatements(db, id, row.card_id, plan, guard, guardArgs),
  ];
  const txIndex = row.card_id ? plan.length : 0;
  const res = await db.batch(stmts);
  if (res[txIndex].meta.changes !== 1) throw staleError(await loadCurrent(db, user.family_id, id));
  return { seq: res[txIndex + 1].meta.last_row_id };
}

export async function softDelete(db: D1Database, user: AppUser, id: string) {
  const cur = await loadCurrent(db, user.family_id, id);
  if (cur.deleted_at) return { seq: null, cur };
  const res = await db.batch([
    db.prepare('UPDATE transactions SET deleted_at = ?, deleted_by = ? WHERE id = ? AND family_id = ? AND deleted_at IS NULL')
      .bind(nowISO(), user.id, id, user.family_id),
    auditStatement(db, { familyId: user.family_id, userId: user.id, entity: 'transaction', entityId: id, action: 'excluir', before: pickRow(cur), onlyIfChanged: true }),
  ]);
  return { seq: res[1].meta.last_row_id, cur };
}

export async function restore(db: D1Database, user: AppUser, id: string) {
  const cur = await loadCurrent(db, user.family_id, id);
  if (!cur.deleted_at) return { seq: null, cur };
  const res = await db.batch([
    db.prepare(
      `UPDATE transactions SET deleted_at = NULL, deleted_by = NULL, updated_at = ?, updated_by = ?
        WHERE id = ? AND family_id = ? AND deleted_at IS NOT NULL`,
    ).bind(nowISO(), user.id, id, user.family_id),
    auditStatement(db, { familyId: user.family_id, userId: user.id, entity: 'transaction', entityId: id, action: 'restaurar', after: pickRow(cur), onlyIfChanged: true }),
  ]);
  return { seq: res[1].meta.last_row_id, cur };
}

function pickRow(r: Record<string, unknown>): TxRow {
  return {
    type: r.type as string, amount_cents: r.amount_cents as number, date: r.date as string,
    description: r.description as string, category_id: r.category_id as string | null,
    payment_method: r.payment_method as string | null, account_id: r.account_id as string | null,
    to_account_id: r.to_account_id as string | null, card_id: r.card_id as string | null,
    invoice_id: r.invoice_id as string | null, installments: (r.installments as number) ?? 1,
    scope: r.scope as string | null, responsible_user_id: r.responsible_user_id as string | null,
  };
}
