import { Hono } from 'hono';
import { accountInput } from '../../../shared/schemas';
import type { AppEnv } from '../../env';
import { auditStatement } from '../../lib/audit';
import { badRequest, notFound, nowISO, parse, readJson } from '../../lib/http';
import { notifyFamily } from '../../lib/realtime';

export const accountRoutes = new Hono<AppEnv>();

const SELECT = `
  SELECT a.id, a.name, a.type, a.owner_user_id, a.institution, a.opening_balance_cents,
         a.opening_date, a.archived, a.created_at, b.balance_cents, u.name AS owner_name
    FROM accounts a
    JOIN v_account_balances b ON b.account_id = a.id
    LEFT JOIN users u ON u.id = a.owner_user_id`;

accountRoutes.get('/', async c => {
  const { results } = await c.env.DB.prepare(
    `${SELECT} WHERE a.family_id = ? ORDER BY a.archived, CASE a.type WHEN 'investimento' THEN 1 ELSE 0 END, a.name`,
  ).bind(c.get('user').family_id).all();
  return c.json({ accounts: results });
});

async function checkOwner(db: D1Database, familyId: string, ownerId: string | null) {
  if (!ownerId) return;
  const ok = await db.prepare('SELECT 1 FROM users WHERE id = ? AND family_id = ?').bind(ownerId, familyId).first();
  if (!ok) throw badRequest('Dono da conta inválido');
}

accountRoutes.post('/', async c => {
  const user = c.get('user');
  const input = parse(accountInput, await readJson(c));
  await checkOwner(c.env.DB, user.family_id, input.owner_user_id);
  const id = crypto.randomUUID();
  const db = c.env.DB;
  const res = await db.batch([
    db.prepare(
      `INSERT INTO accounts (id, family_id, name, type, owner_user_id, institution, opening_balance_cents, opening_date, archived)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)`,
    ).bind(id, user.family_id, input.name, input.type, input.owner_user_id, input.institution,
      input.opening_balance_cents, input.opening_date),
    auditStatement(db, { familyId: user.family_id, userId: user.id, entity: 'account', entityId: id, action: 'criar', after: input }),
  ]);
  notifyFamily(c, { entities: ['accounts'], seq: res[1].meta.last_row_id, summary: `criou a conta ${input.name}` });
  const account = await db.prepare(`${SELECT} WHERE a.id = ?`).bind(id).first();
  return c.json({ account }, 201);
});

accountRoutes.put('/:id', async c => {
  const user = c.get('user');
  const id = c.req.param('id');
  const input = parse(accountInput, await readJson(c));
  const db = c.env.DB;
  const before = await db.prepare('SELECT * FROM accounts WHERE id = ? AND family_id = ?').bind(id, user.family_id).first();
  if (!before) throw notFound('Conta não encontrada');
  await checkOwner(db, user.family_id, input.owner_user_id);
  if (before.type !== input.type) {
    const used = await db.prepare(
      `SELECT 1 FROM transactions WHERE (account_id = ?1 OR to_account_id = ?1) AND deleted_at IS NULL LIMIT 1`,
    ).bind(id).first();
    if (used) throw badRequest('Não dá para trocar o tipo de uma conta que já tem lançamentos');
  }
  const res = await db.batch([
    db.prepare(
      `UPDATE accounts SET name = ?, type = ?, owner_user_id = ?, institution = ?, opening_balance_cents = ?,
              opening_date = ?, archived = ? WHERE id = ?`,
    ).bind(input.name, input.type, input.owner_user_id, input.institution, input.opening_balance_cents,
      input.opening_date, input.archived ? 1 : 0, id),
    auditStatement(db, { familyId: user.family_id, userId: user.id, entity: 'account', entityId: id, action: 'editar', before, after: { ...input, at: nowISO() } }),
  ]);
  notifyFamily(c, { entities: ['accounts'], seq: res[1].meta.last_row_id, summary: `alterou a conta ${input.name}` });
  const account = await db.prepare(`${SELECT} WHERE a.id = ?`).bind(id).first();
  return c.json({ account });
});
