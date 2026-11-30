import { useState, type ReactNode } from 'react';
import { shortDate } from '../../../shared/dates';
import { formatBRL } from '../../../shared/money';
import { PAYMENT_LABELS } from '../../../shared/schemas';
import { useAccounts, useCards, useCategories, useDeleteTransaction, useRestoreTransaction, useTransaction } from '../api/hooks';
import type { HistoryEntry } from '../api/types';
import { Button, ErrorBox, PersonChip, Sheet, Spinner, personOf, useToast } from '../lib/ui';
import { useApp } from './AppContext';
import { TxAmount, txTitle } from './TxList';

const TYPE_LABEL: Record<string, string> = { receita: 'Entrada', despesa: 'Saída', transferencia: 'Transferência', pagamento_fatura: 'Pagamento de fatura' };
const ACTION_LABEL: Record<string, string> = { criar: 'lançou', editar: 'editou', excluir: 'excluiu', restaurar: 'restaurou' };

function when(iso: string) {
  return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5">
      <dt className="text-sm text-ink-2">{label}</dt>
      <dd className="text-right text-sm font-medium">{children}</dd>
    </div>
  );
}

/** Mostra só o que mudou numa edição: "valor: R$ 290,00 → R$ 300,00". */
function useDiff() {
  const { users } = useApp();
  const accounts = useAccounts().data ?? [];
  const cards = useCards().data?.cards ?? [];
  const categories = useCategories().data ?? [];
  const name = (list: { id: string; name: string }[], id: unknown) => list.find(x => x.id === id)?.name ?? '—';
  const fields: [string, string, (v: unknown, row: Record<string, unknown>) => string][] = [
    ['type', 'tipo', v => TYPE_LABEL[String(v)] ?? String(v)],
    ['amount_cents', 'valor', v => formatBRL(Number(v))],
    ['date', 'data', v => shortDate(String(v))],
    ['description', 'descrição', v => (v ? `“${v}”` : 'vazia')],
    ['category_id', 'categoria', v => name(categories, v)],
    ['payment_method', 'pagamento', v => (v ? PAYMENT_LABELS[String(v)] ?? String(v) : '—')],
    ['account_id', 'conta', v => name(accounts, v)],
    ['to_account_id', 'destino', v => (v ? name(accounts, v) : '—')],
    ['card_id', 'cartão', v => (v ? name(cards, v) : '—')],
    ['installments', 'parcelas', v => `${v ?? 1}x`],
    ['responsible_user_id', 'de quem', (_v, row) => personOf(row.scope as string, row.responsible_user_id as string, users).name],
  ];
  return (h: HistoryEntry): string[] => {
    if (h.action !== 'editar' || !h.before_json || !h.after_json) return [];
    const b = JSON.parse(h.before_json), a = JSON.parse(h.after_json);
    return fields
      .filter(([k]) => (k === 'responsible_user_id' ? b.scope !== a.scope || b[k] !== a[k] : b[k] !== a[k]))
      .map(([k, label, fmt]) => `${label}: ${fmt(b[k], b)} → ${fmt(a[k], a)}`);
  };
}

export function TransactionDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const { users, editTransaction } = useApp();
  const q = useTransaction(id);
  const del = useDeleteTransaction();
  const restore = useRestoreTransaction();
  const toast = useToast();
  const diff = useDiff();
  const [confirm, setConfirm] = useState(false);

  const t = q.data?.transaction;
  const deleted = !!t?.deleted_at;

  const footer = t && (
    deleted ? (
      <Button className="w-full" disabled={restore.isPending}
        onClick={async () => { await restore.mutateAsync(t.id); toast('Lançamento restaurado'); onClose(); }}>
        Restaurar lançamento
      </Button>
    ) : confirm ? (
      <div className="flex flex-col gap-2">
        <p className="text-sm text-ink-2">Excluir este lançamento? Ele sai dos saldos e fica na lixeira, de onde pode ser restaurado.</p>
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={() => setConfirm(false)}>Manter</Button>
          <Button variant="danger" className="flex-1" disabled={del.isPending}
            onClick={async () => { await del.mutateAsync(t.id); toast('Lançamento excluído'); onClose(); }}>
            Excluir
          </Button>
        </div>
      </div>
    ) : (
      <div className="flex gap-2">
        <Button variant="secondary" className="flex-1" onClick={() => setConfirm(true)}>Excluir</Button>
        {t.type !== 'pagamento_fatura' && <Button className="flex-[2]" onClick={() => editTransaction(t)}>Editar</Button>}
      </div>
    )
  );

  return (
    <Sheet title="Lançamento" onClose={onClose} footer={footer}>
      {q.isLoading && <Spinner />}
      {q.isError && <ErrorBox>Não foi possível abrir este lançamento.</ErrorBox>}
      {t && (
        <div className="flex flex-col gap-4">
          {deleted && <ErrorBox>Na lixeira desde {when(t.deleted_at!)}, excluído por {t.deleted_by_name}.</ErrorBox>}
          <div>
            <p className="text-sm font-medium text-ink-2">{TYPE_LABEL[t.type]}</p>
            <TxAmount t={t} className="text-3xl tracking-tight" />
            <p className="mt-1 text-[15px] font-semibold">{txTitle(t)}</p>
          </div>
          <dl className="divide-y divide-line border-y border-line">
            <Row label="Data">{shortDate(t.date)}</Row>
            {(t.type === 'receita' || t.type === 'despesa') && <Row label="Categoria">{t.parent_category_name ? `${t.parent_category_name} / ${t.category_name}` : t.category_name}</Row>}
            {t.payment_method && <Row label="Pagamento">{PAYMENT_LABELS[t.payment_method]}</Row>}
            {t.type === 'transferencia' && <><Row label="De">{t.account_name}</Row><Row label="Para">{t.to_account_name}</Row></>}
            {t.type === 'pagamento_fatura' && <><Row label="Cartão">{t.card_name}</Row><Row label="Fatura">vence {t.invoice_due_date ? shortDate(t.invoice_due_date) : '—'}</Row><Row label="Pago com">{t.account_name}</Row></>}
            {t.card_id && t.type === 'despesa' && <Row label="Cartão">{t.card_name}{t.installments > 1 ? `, em ${t.installments}x` : ''}</Row>}
            {(t.type === 'receita' || (t.type === 'despesa' && !t.card_id)) && <Row label="Conta">{t.account_name}</Row>}
            {t.type !== 'pagamento_fatura' && (
              <Row label={t.type === 'transferencia' ? 'Quem fez' : 'De quem é'}>
                {(() => { const p = personOf(t.scope, t.responsible_user_id, users); return <PersonChip name={p.name} color={p.color} />; })()}
              </Row>
            )}
          </dl>

          {q.data!.installments.length > 0 && (
            <section>
              <h3 className="text-sm font-bold">{q.data!.installments.length > 1 ? 'Parcelas' : 'Fatura'}</h3>
              <ul className="mt-2 divide-y divide-line rounded-xl border border-line">
                {q.data!.installments.map(i => (
                  <li key={i.number} className="flex items-center justify-between px-3 py-2 text-sm">
                    <span className="text-ink-2">{q.data!.installments.length > 1 ? `${i.number}/${q.data!.installments.length}, ` : ''}fatura que vence {shortDate(i.due_date)}</span>
                    <span className="tnum font-semibold">{formatBRL(i.amount_cents)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section>
            <h3 className="text-sm font-bold">Histórico</h3>
            <ol className="mt-2 flex flex-col gap-3 border-l border-line pl-4">
              {q.data!.history.map(h => (
                <li key={h.seq} className="relative">
                  <span aria-hidden className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-line-strong" />
                  <p className="text-sm"><span className="font-semibold">{h.user_name}</span> {ACTION_LABEL[h.action]}</p>
                  <p className="text-xs text-ink-3">{when(h.at)}</p>
                  {diff(h).map(line => <p key={line} className="mt-0.5 text-xs text-ink-2">{line}</p>)}
                </li>
              ))}
            </ol>
          </section>
        </div>
      )}
    </Sheet>
  );
}
