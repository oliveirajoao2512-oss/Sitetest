import type { Context, MiddlewareHandler } from 'hono';
import type { z } from 'zod';
import type { AppEnv } from '../env';

export class HttpError extends Error {
  constructor(public status: 400 | 401 | 403 | 404 | 409 | 429 | 503, message: string, public details?: unknown) {
    super(message);
  }
}

export const badRequest = (msg: string, details?: unknown) => new HttpError(400, msg, details);
export const notFound = (msg = 'Não encontrado') => new HttpError(404, msg);
export const conflict = (msg: string, details?: unknown) => new HttpError(409, msg, details);

/** Valida com Zod e devolve 400 com a primeira mensagem legível. */
export function parse<S extends z.ZodType>(schema: S, data: unknown): z.infer<S> {
  const r = schema.safeParse(data);
  if (!r.success) {
    const issue = r.error.issues[0];
    throw badRequest(issue?.message ?? 'Dados inválidos', {
      field: issue?.path.join('.'),
      issues: r.error.issues.map(i => ({ path: i.path.join('.'), message: i.message })),
    });
  }
  return r.data;
}

export async function readJson(c: Context): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    throw badRequest('Corpo da requisição inválido');
  }
}

export const nowISO = () => new Date().toISOString();

/**
 * Proteção contra CSRF nas gravações: o cookie já é SameSite=Strict e, além
 * disso, toda gravação precisa de um cabeçalho próprio (que outro site não
 * consegue mandar sem permissão) e, se houver Origin, ele tem de ser o nosso.
 */
export const csrfGuard: MiddlewareHandler<AppEnv> = async (c, next) => {
  const m = c.req.method;
  if (m !== 'GET' && m !== 'HEAD' && m !== 'OPTIONS') {
    if (c.req.header('x-nd-csrf') !== '1') throw new HttpError(403, 'Requisição bloqueada');
    const origin = c.req.header('origin');
    if (origin && origin !== new URL(c.req.url).origin) throw new HttpError(403, 'Origem não permitida');
  }
  await next();
};

/** Respostas da API nunca vão para cache e não podem ser abertas em iframe. */
export const apiHeaders: MiddlewareHandler<AppEnv> = async (c, next) => {
  await next();
  c.header('Cache-Control', 'no-store');
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-Frame-Options', 'DENY');
  c.header('Referrer-Policy', 'same-origin');
};
