// Tempo real: WebSocket com a sala da família + "o que mudou?" ao voltar
// do segundo plano. Os avisos só dizem O QUE mudou; os dados vêm da API.
import { useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useToast } from '../lib/ui';
import { api } from './client';

type LiveStatus = 'conectando' | 'ao-vivo' | 'reconectando';
const LiveCtx = createContext<LiveStatus>('conectando');
export const useLiveStatus = () => useContext(LiveCtx);

const KEYS: Record<string, string[][]> = {
  transactions: [['transactions'], ['transaction'], ['dashboard'], ['accounts'], ['cards'], ['invoice']],
  accounts: [['accounts'], ['dashboard'], ['transactions'], ['transaction']],
  cards: [['cards'], ['invoice'], ['dashboard'], ['transactions'], ['transaction']],
  users: [['me'], ['transactions'], ['transaction'], ['dashboard'], ['accounts']],
  categories: [['categories'], ['transactions'], ['dashboard']],
};

export function RealtimeProvider({ meId, children }: { meId: string; children: ReactNode }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [status, setStatus] = useState<LiveStatus>('conectando');
  const seqRef = useRef(0);

  useEffect(() => {
    let ws: WebSocket | null = null;
    let closedByUs = false;
    let retry = 0;
    let ping: ReturnType<typeof setInterval> | undefined;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;

    const invalidate = (entities: string[]) => {
      const seen = new Set<string>();
      for (const e of entities) for (const key of KEYS[e] ?? []) {
        const k = key.join('|');
        if (!seen.has(k)) { seen.add(k); qc.invalidateQueries({ queryKey: key }); }
      }
    };

    const catchUp = async () => {
      try {
        const r = await api<{ seq: number; entities: string[] }>('GET', `/sync?since=${seqRef.current}`);
        if (seqRef.current && r.seq > seqRef.current) invalidate(r.entities);
        seqRef.current = Math.max(seqRef.current, r.seq);
      } catch { /* offline: tenta de novo na próxima volta */ }
    };

    const connect = () => {
      const proto = location.protocol === 'https:' ? 'wss' : 'ws';
      ws = new WebSocket(`${proto}://${location.host}/api/realtime`);
      ws.onopen = () => {
        retry = 0;
        setStatus('ao-vivo');
        catchUp();
        ping = setInterval(() => { if (ws?.readyState === WebSocket.OPEN) ws.send('ping'); }, 25_000);
      };
      ws.onmessage = e => {
        if (e.data === 'pong') return;
        let msg: { type?: string; entities?: string[]; seq?: number | null; by?: string; byName?: string; summary?: string };
        try { msg = JSON.parse(String(e.data)); } catch { return; }
        if (msg.type !== 'changed') return;
        if (msg.seq) seqRef.current = Math.max(seqRef.current, msg.seq);
        invalidate(msg.entities ?? []);
        if (msg.by !== meId && msg.summary) toast(`${msg.byName} ${msg.summary}`, 'info');
      };
      ws.onclose = () => {
        clearInterval(ping);
        if (closedByUs) return;
        setStatus('reconectando');
        reconnectTimer = setTimeout(connect, Math.min(30_000, 1000 * 2 ** retry++));
      };
    };

    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      catchUp();
      if (!ws || ws.readyState === WebSocket.CLOSED) { clearTimeout(reconnectTimer); retry = 0; connect(); }
    };

    connect();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onVisible);
    return () => {
      closedByUs = true;
      clearInterval(ping);
      clearTimeout(reconnectTimer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onVisible);
      ws?.close();
    };
  }, [meId, qc, toast]);

  return <LiveCtx.Provider value={status}>{children}</LiveCtx.Provider>;
}
