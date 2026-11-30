// Entrada do Worker: só /api/* chega aqui; o resto é o app estático.
import { Hono } from 'hono';
import type { AppEnv, Env } from './env';
import { authRoutes } from './auth/routes';
import { requireAuth } from './auth/session';
import { HttpError, apiHeaders, csrfGuard } from './lib/http';
import { accountRoutes } from './modules/accounts/routes';
import { cardRoutes } from './modules/cards/routes';
import { dashboardRoutes } from './modules/dashboard/routes';
import { familyRoutes } from './modules/family/routes';
import { transactionRoutes } from './modules/transactions/routes';

export { FamilyRoom } from './realtime/room';

const api = new Hono<AppEnv>().basePath('/api');

api.use('*', apiHeaders);
api.use('*', csrfGuard);

api.route('/auth', authRoutes);

// Daqui para baixo, tudo exige sessão.
api.use('*', requireAuth);

api.get('/realtime', c => {
  if (c.req.header('Upgrade') !== 'websocket') throw new HttpError(400, 'Esperado WebSocket');
  const user = c.get('user');
  const stub = c.env.REALTIME.get(c.env.REALTIME.idFromName(user.family_id));
  const url = `https://sala/connect?u=${encodeURIComponent(user.id)}`;
  return stub.fetch(new Request(url, c.req.raw));
});

api.route('/', familyRoutes);
api.route('/accounts', accountRoutes);
api.route('/cards', cardRoutes);
api.route('/transactions', transactionRoutes);
api.route('/dashboard', dashboardRoutes);

api.notFound(c => c.json({ error: 'Rota não encontrada' }, 404));

api.onError((err, c) => {
  if (err instanceof HttpError) {
    return c.json({ error: err.message, details: err.details ?? null }, err.status);
  }
  console.error(err);
  return c.json({ error: 'Erro inesperado no servidor. Tente de novo.' }, 500);
});

export default {
  fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    if (pathname === '/api' || pathname.startsWith('/api/')) return api.fetch(request, env, ctx);
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
