import type { Context, MiddlewareHandler } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { AppEnv, AppUser } from '../env';
import { randomToken, sha256Hex } from '../lib/crypto';
import { HttpError } from '../lib/http';

export const SESSION_COOKIE = 'nd_session';
const MAX_AGE_S = 30 * 24 * 3600;        // 30 dias sem uso
const REFRESH_AFTER_MS = 60 * 60 * 1000; // renova no máximo 1x por hora

function writeCookie(c: Context, token: string) {
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true, secure: true, sameSite: 'Strict', path: '/', maxAge: MAX_AGE_S,
  });
}

export async function createSession(c: Context<AppEnv>, userId: string): Promise<void> {
  const token = randomToken();
  const hash = await sha256Hex(token);
  const now = Date.now();
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(new Date(now).toISOString()),
    c.env.DB.prepare(
      'INSERT INTO sessions (token_hash, user_id, expires_at, last_seen_at, user_agent) VALUES (?, ?, ?, ?, ?)',
    ).bind(hash, userId, new Date(now + MAX_AGE_S * 1000).toISOString(), new Date(now).toISOString(),
      (c.req.header('user-agent') ?? '').slice(0, 200)),
  ]);
  writeCookie(c, token);
}

export function clearSessionCookie(c: Context) {
  deleteCookie(c, SESSION_COOKIE, { path: '/', secure: true, sameSite: 'Strict', httpOnly: true });
}

/** Lê a sessão do cookie. Não lança erro: devolve null se não houver. */
export async function loadSession(c: Context<AppEnv>): Promise<{ user: AppUser; hash: string } | null> {
  const token = getCookie(c, SESSION_COOKIE);
  if (!token || token.length > 100) return null;
  const hash = await sha256Hex(token);
  const now = Date.now();
  const row = await c.env.DB.prepare(
    `SELECT s.last_seen_at, u.id, u.family_id, u.name, u.login, u.color
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.expires_at > ? AND u.active = 1`,
  ).bind(hash, new Date(now).toISOString()).first<AppUser & { last_seen_at: string | null }>();
  if (!row) return null;

  // Sessão deslizante: quem usa o app continua logado.
  if (!row.last_seen_at || now - Date.parse(row.last_seen_at) > REFRESH_AFTER_MS) {
    c.executionCtx.waitUntil(
      c.env.DB.prepare('UPDATE sessions SET last_seen_at = ?, expires_at = ? WHERE token_hash = ?')
        .bind(new Date(now).toISOString(), new Date(now + MAX_AGE_S * 1000).toISOString(), hash)
        .run().then(() => undefined),
    );
    writeCookie(c, token);
  }
  const { last_seen_at: _ignored, ...user } = row;
  return { user, hash };
}

export const requireAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  const s = await loadSession(c);
  if (!s) {
    clearSessionCookie(c);
    throw new HttpError(401, 'Sua sessão expirou. Entre de novo.');
  }
  c.set('user', s.user);
  c.set('sessionHash', s.hash);
  await next();
};
