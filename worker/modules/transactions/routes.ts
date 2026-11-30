import { Hono } from 'hono';
import { isValidMonth } from '../../../shared/dates';
import { formatBRL } from '../../../shared/money';
import { transactionCreate, transactionUpdate } from '../../../shared/schemas';
import type { AppEnv } from '../../env';
import { badRequest, notFound, parse, readJson } from '../../lib/http';
import { notifyFamily } from '../../lib/realtime';
import { getStatement, historyStatement, installmentsStatement, listStatement } from './repo';
import {
  createTransaction, findPossibleDuplicates, normalize, restore, softDelete, updateTransaction,
} from './service';

export const transactionRoutes = new Hono<AppEnv>();

const TYPES = new Set(['receita', 'despesa', 'transferencia', 'pagamento_fatura']);
const SUMMARY_VERB: Record<string, string> = {
  receita: 'lançou uma entrada de', despesa: 'lançou um gasto de', transferencia: 'transferiu', pagamento_fatura: 'pagou uma fatura de',
};
const ENTITIES = ['transactions', 'accounts', 'cards'] as const;

transactionRoutes.get('/', async c => {
  const q = c.req.query();
  if (q.month && !isValidMonth(q.month)) throw badRequest('Mês inválido');
  if (q.type && !TYPES.has(q.type)) throw badRequest('Tipo inválido');
  const { results } = await listStatement(c.env.DB, c.get('user').family_id, {
    month: q.month || undefined, type: q.type || undefined, account: q.account || undefined, card: q.card || undefined,
    category: q.category || undefined, person: q.person || undefined, q: q.q?.slice(0, 60) || undefined,
    trash: q.trash === '1', limit: q.limit ? Number(q.limit) : undefined,
  }).all();
  return c.json({ transactions: results });
});

transactionRoutes.get('/:id', async c => {
  const familyId = c.get('user').family_id;
  const id = c.req.param('id');
  const [tx, hist, inst] = await c.env.DB.batch([
    getStatement(c.env.DB, familyId, id),
    historyStatement(c.env.DB, familyId, id),
    installmentsStatement(c.env.DB, familyId, id),
  ]);
  if (!tx.results.length) throw notFound('Lançamento não encontrado');
  return c.json({ transaction: tx.results[0], history: hist.results, installments: inst.results });
});

transactionRoutes.post('/', async c => {
  const user = c.get('user');
  const { idempotency_key, data } = parse(transactionCreate, await readJson(c));
  const n = await normalize(c.env.DB, user.family_id, data, true);
  const duplicates = await findPossibleDuplicates(c.env.DB, user, n.row);
  const r = await createTransaction(c.env.DB, user, n, idempotency_key);
  if (r.created) {
    const credit = n.row.card_id && n.row.type === 'despesa' ? (n.row.installments > 1 ? ` no crédito em ${n.row.installments}x` : ' no crédito') : '';
    notifyFamily(c, {
      entities: [...ENTITIES], seq: r.seq,
      summary: `${SUMMARY_VERB[n.row.type]} ${formatBRL(n.row.amount_cents)}${credit}`,
    });
  }
  const transaction = await getStatement(c.env.DB, user.family_id, r.id).first();
  return c.json({ transaction, created: r.created, duplicates: r.created ? duplicates : [] }, r.created ? 201 : 200);
});

transactionRoutes.put('/:id', async c => {
  const user = c.get('user');
  const id = c.req.param('id');
  const { version, data } = parse(transactionUpdate, await readJson(c));
  const n = await normalize(c.env.DB, user.family_id, data, false);
  const r = await updateTransaction(c.env.DB, user, id, n, version);
  notifyFamily(c, { entities: [...ENTITIES], seq: r.seq, summary: 'editou um lançamento' });
  const transaction = await getStatement(c.env.DB, user.family_id, id).first();
  return c.json({ transaction });
});

transactionRoutes.delete('/:id', async c => {
  const user = c.get('user');
  const r = await softDelete(c.env.DB, user, c.req.param('id'));
  if (r.seq) {
    notifyFamily(c, { entities: [...ENTITIES], seq: r.seq, summary: `excluiu um lançamento de ${formatBRL(r.cur.amount_cents as number)}` });
  }
  return c.json({ ok: true });
});

transactionRoutes.post('/:id/restore', async c => {
  const user = c.get('user');
  const r = await restore(c.env.DB, user, c.req.param('id'));
  if (r.seq) {
    notifyFamily(c, { entities: [...ENTITIES], seq: r.seq, summary: `restaurou um lançamento de ${formatBRL(r.cur.amount_cents as number)}` });
  }
  const transaction = await getStatement(c.env.DB, user.family_id, c.req.param('id')).first();
  return c.json({ transaction });
});
