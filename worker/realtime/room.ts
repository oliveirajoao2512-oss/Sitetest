// Sala da família: um Durable Object por família mantém os WebSockets dos
// aparelhos abertos e repassa avisos de mudança. Os avisos não carregam
// valores: o app busca os dados pela API autenticada.
import { DurableObject } from 'cloudflare:workers';
import type { Env } from '../env';

export class FamilyRoom extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Responde ao "ping" do app sem acordar o objeto (economiza no plano gratuito).
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/notify' && request.method === 'POST') {
      const message = await request.text();
      for (const ws of this.ctx.getWebSockets()) {
        try { ws.send(message); } catch { /* conexão já fechada */ }
      }
      return new Response('ok');
    }

    if (request.headers.get('Upgrade') === 'websocket') {
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server, [url.searchParams.get('u') ?? '']);
      return new Response(null, { status: 101, webSocket: client });
    }

    return new Response('not found', { status: 404 });
  }

  async webSocketMessage(): Promise<void> {
    // O app não manda nada além do ping (respondido automaticamente).
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    try { ws.close(code, reason); } catch { /* já fechado */ }
  }
}
