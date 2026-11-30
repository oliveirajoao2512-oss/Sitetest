import { Hono } from 'hono';
import { loginInput, passwordChangeInput, setupInput } from '../../shared/schemas';
import { FAMILY_ID, type AppEnv } from '../env';
import { auditStatement } from '../lib/audit';
import { hashPassword, iterationsFrom, needsRehash, safeStringEqual, verifyPassword } from '../lib/crypto';
import { HttpError, conflict, nowISO, parse, readJson } from '../lib/http';
import { clearSessionCookie, createSession, loadSession, requireAuth } from './session';

const MAX_FAILURES = 5;
const LOCK_MINUTES = 15;
const COLORS = ['#7c3aed', '#0891b2'];

export const authRoutes = new Hono<AppEnv>();

/** Estado público: falta primeiro acesso? Já está logado? */
authRoutes.get('/status', async c => {
  const { results } = await c.env.DB.prepare('SELECT name FROM users ORDER BY created_at').all<{ name: string }>();
  const setupRequired = results.length < 2;
  const session = results.length ? await loadSession(c) : null;
  return c.json({
    setupRequired,
    setupTokenConfigured: Boolean(c.env.SETUP_TOKEN),
    setupUsers: setupRequired ? results.map(r => r.name) : [],
    user: setupRequired ? null : session?.user ?? null,
  });
});

/**
 * Primeiro acesso: cria UM usuário por chamada (cada senha custa processamento)
 * até existirem os dois. Exige o token de instalação e para de funcionar depois.
 */
authRoutes.post('/setup', async c => {
  if (!c.env.SETUP_TOKEN) {
    throw new HttpError(503, 'Defina o secret SETUP_TOKEN no Worker antes do primeiro acesso.');
  }
  const input = parse(setupInput, await readJson(c));
  if (!safeStringEqual(input.token, c.env.SETUP_TOKEN)) throw new HttpError(403, 'Token de instalação incorreto');

  const db = c.env.DB;
  const count = (await db.prepare('SELECT COUNT(*) AS n FROM users').first<number>('n')) ?? 0;
  if (count >= 2) throw conflict('O primeiro acesso já foi feito. Entre com seu usuário.');

  const hash = await hashPassword(input.user.password, iterationsFrom(c.env.PBKDF2_ITERATIONS));
  const id = crypto.randomUUID();
  try {
    await db.batch([
      db.prepare(
        `INSERT INTO users (id, family_id, name, login, password_hash, color)
         SELECT ?, ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM users) < 2`,
      ).bind(id, FAMILY_ID, input.user.name, input.user.login, hash, COLORS[count]),
      auditStatement(db, {
        familyId: FAMILY_ID, userId: id, entity: 'user', entityId: id, action: 'criar',
        after: { name: input.user.name, login: input.user.login }, onlyIfChanged: true,
      }),
    ]);
  } catch (e) {
    if (String(e).includes('UNIQUE')) throw conflict('Esse usuário já existe. Escolha outro.');
    throw e;
  }
  return c.json({ ok: true, created: count + 1 }, 201);
});

async function isLocked(db: D1Database, keys: string[]): Promise<string | null> {
  const now = nowISO();
  const placeholders = keys.map(() => '?').join(',');
  const row = await db.prepare(
    `SELECT MAX(locked_until) AS until FROM login_attempts WHERE key IN (${placeholders}) AND locked_until > ?`,
  ).bind(...keys, now).first<string | null>('until');
  return row ?? null;
}

// Por usuário: 5 erros bloqueiam 15 min. Por IP o limite é maior (20),
// porque os dois usam a mesma internet de casa e um não deve travar o outro.
async function registerFailure(db: D1Database, keys: string[]) {
  const now = new Date();
  const lockUntil = new Date(now.getTime() + LOCK_MINUTES * 60_000).toISOString();
  await db.batch(keys.map(key => db.prepare(
    `INSERT INTO login_attempts (key, failures, locked_until, updated_at) VALUES (?1, 1, NULL, ?2)
     ON CONFLICT(key) DO UPDATE SET
       failures = CASE WHEN locked_until IS NOT NULL AND locked_until <= ?2 THEN 1 ELSE failures + 1 END,
       locked_until = CASE
         WHEN locked_until IS NOT NULL AND locked_until <= ?2 THEN NULL
         WHEN failures + 1 >= ?4 THEN ?3
         ELSE locked_until END,
       updated_at = ?2`,
  ).bind(key, now.toISOString(), lockUntil, key.startsWith('ip:') ? MAX_FAILURES * 4 : MAX_FAILURES)));
}

authRoutes.post('/login', async c => {
  const input = parse(loginInput, await readJson(c));
  const ip = c.req.header('cf-connecting-ip') ?? 'local';
  const keys = [`login:${input.login}`, `ip:${ip}`];
  const db = c.env.DB;

  const lockedUntil = await isLocked(db, keys);
  if (lockedUntil) {
    const min = Math.max(1, Math.ceil((Date.parse(lockedUntil) - Date.now()) / 60_000));
    throw new HttpError(429, `Muitas tentativas erradas. Tente de novo em ${min} min.`);
  }

  const iterations = iterationsFrom(c.env.PBKDF2_ITERATIONS);
  const user = await db.prepare('SELECT id, password_hash FROM users WHERE login = ? AND active = 1')
    .bind(input.login).first<{ id: string; password_hash: string }>();
  const ok = await verifyPassword(input.password, user?.password_hash ?? null, iterations);
  if (!user || !ok) {
    await registerFailure(db, keys);
    throw new HttpError(401, 'Usuário ou senha incorretos');
  }

  await db.prepare('DELETE FROM login_attempts WHERE key = ?').bind(keys[0]).run();
  if (needsRehash(user.password_hash, iterations)) {
    await db.prepare('UPDATE users SET password_hash = ? WHERE id = ?')
      .bind(await hashPassword(input.password, iterations), user.id).run();
  }
  await createSession(c, user.id);
  const s = await db.prepare('SELECT id, family_id, name, login, color FROM users WHERE id = ?').bind(user.id).first();
  return c.json({ user: s });
});

authRoutes.post('/logout', async c => {
  const s = await loadSession(c);
  if (s) await c.env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(s.hash).run();
  clearSessionCookie(c);
  return c.json({ ok: true });
});

authRoutes.post('/logout-all', requireAuth, async c => {
  await c.env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(c.get('user').id).run();
  clearSessionCookie(c);
  return c.json({ ok: true });
});

authRoutes.post('/password', requireAuth, async c => {
  const input = parse(passwordChangeInput, await readJson(c));
  const user = c.get('user');
  const row = await c.env.DB.prepare('SELECT password_hash FROM users WHERE id = ?').bind(user.id)
    .first<string>('password_hash');
  const iterations = iterationsFrom(c.env.PBKDF2_ITERATIONS);
  if (!(await verifyPassword(input.current, row ?? null, iterations))) throw new HttpError(400, 'A senha atual está incorreta');
  const db = c.env.DB;
  await db.batch([
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').bind(await hashPassword(input.next, iterations), user.id),
    // Troca de senha derruba as outras sessões; mantém só a atual.
    db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?').bind(user.id, c.get('sessionHash')),
    auditStatement(db, { familyId: user.family_id, userId: user.id, entity: 'user', entityId: user.id, action: 'editar', after: { password: 'alterada' } }),
  ]);
  return c.json({ ok: true });
});
