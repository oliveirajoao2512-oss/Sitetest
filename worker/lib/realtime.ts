import type { Context } from 'hono';
import type { AppEnv } from '../env';

export type Entity = 'transactions' | 'accounts' | 'cards' | 'users' | 'categories';

export interface ChangeMessage {
  type: 'changed';
  entities: Entity[];
  seq: number | null;
  by: string;
  byName: string;
  summary?: string;
}

/** Avisa os aparelhos conectados da família, sem atrasar a resposta. */
export function notifyFamily(c: Context<AppEnv>, msg: Omit<ChangeMessage, 'type' | 'by' | 'byName'>): void {
  const user = c.get('user');
  const payload: ChangeMessage = { type: 'changed', by: user.id, byName: user.name, ...msg };
  const stub = c.env.REALTIME.get(c.env.REALTIME.idFromName(user.family_id));
  c.executionCtx.waitUntil(
    stub.fetch('https://sala/notify', { method: 'POST', body: JSON.stringify(payload) })
      .then(() => undefined)
      .catch(err => console.error('notify falhou', err)),
  );
}
