// Usuários da família, perfil, categorias e sincronização.
import { Hono } from 'hono';
import { profileInput } from '../../../shared/schemas';
import type { AppEnv } from '../../env';
import { auditStatement } from '../../lib/audit';
import { parse, readJson } from '../../lib/http';
import { notifyFamily } from '../../lib/realtime';

export const familyRoutes = new Hono<AppEnv>();

familyRoutes.get('/me', async c => {
  const user = c.get('user');
  const { results: users } = await c.env.DB.prepare(
    'SELECT id, name, color FROM users WHERE family_id = ? AND active = 1 ORDER BY created_at',
  ).bind(user.family_id).all();
  return c.json({ user, users });
});

familyRoutes.put('/me', async c => {
  const user = c.get('user');
  const input = parse(profileInput, await readJson(c));
  const db = c.env.DB;
  const res = await db.batch([
    db.prepare('UPDATE users SET name = ?, color = ? WHERE id = ?').bind(input.name, input.color, user.id),
    auditStatement(db, { familyId: user.family_id, userId: user.id, entity: 'user', entityId: user.id, action: 'editar', before: { name: user.name, color: user.color }, after: input }),
  ]);
  notifyFamily(c, { entities: ['users'], seq: res[1].meta.last_row_id });
  return c.json({ user: { ...user, ...input } });
});

familyRoutes.get('/categories', async c => {
  const { results } = await c.env.DB.prepare(
    `SELECT id, parent_id, name, kind, classification, sort_order
       FROM categories WHERE family_id = ? AND archived = 0 ORDER BY sort_order, name`,
  ).bind(c.get('user').family_id).all();
  return c.json({ categories: results });
});

/** O que mudou desde a última versão vista (usado quando o app volta do segundo plano). */
familyRoutes.get('/sync', async c => {
  const familyId = c.get('user').family_id;
  const since = Number(c.req.query('since') ?? 0) || 0;
  const [seqRes, entRes] = await c.env.DB.batch([
    c.env.DB.prepare('SELECT COALESCE(MAX(seq), 0) AS seq FROM audit_log WHERE family_id = ?').bind(familyId),
    c.env.DB.prepare('SELECT DISTINCT entity FROM audit_log WHERE family_id = ? AND seq > ?').bind(familyId, since),
  ]);
  const map: Record<string, string> = { transaction: 'transactions', account: 'accounts', card: 'cards', user: 'users' };
  const entities = (entRes.results as { entity: string }[]).map(r => map[r.entity] ?? r.entity);
  return c.json({ seq: (seqRes.results[0] as { seq: number }).seq, entities });
});
