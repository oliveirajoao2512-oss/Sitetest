import { useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { ApiError, api } from '../api/client';
import { useApp } from '../components/AppContext';
import { Button, ErrorBox, Field, Panel, TextInput, useToast } from '../lib/ui';

const COLORS = ['#7c3aed', '#0891b2', '#db2777', '#2563eb', '#059669', '#ea580c'];

function Profile() {
  const { me } = useApp();
  const qc = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState(me.name);
  const [color, setColor] = useState(me.color ?? COLORS[0]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      await api('PUT', '/me', { name: name.trim(), color });
      await qc.invalidateQueries();
      toast('Perfil salvo');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível salvar.');
    } finally { setBusy(false); }
  }

  return (
    <Panel title="Seu perfil">
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Field label="Nome que aparece no app" htmlFor="p-name">
          <TextInput id="p-name" value={name} maxLength={40} onChange={e => setName(e.target.value)} />
        </Field>
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-ink-2">Sua cor</span>
          <p className="text-xs text-ink-3">Marca tudo o que é seu: gastos, contas e o que você lançou.</p>
          <div className="mt-1 flex gap-2" role="radiogroup" aria-label="Sua cor">
            {COLORS.map(c => (
              <button key={c} type="button" role="radio" aria-checked={color === c} aria-label={c} onClick={() => setColor(c)}
                className={`h-9 w-9 rounded-full ring-offset-2 transition ${color === c ? 'ring-2 ring-ink' : ''}`} style={{ background: c }} />
            ))}
          </div>
        </div>
        {error && <ErrorBox>{error}</ErrorBox>}
        <Button type="submit" disabled={busy || !name.trim()} className="self-start">Salvar perfil</Button>
      </form>
    </Panel>
  );
}

function Password() {
  const toast = useToast();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (next.length < 12) return setError('A nova senha precisa de pelo menos 12 caracteres.');
    if (next !== confirm) return setError('A confirmação não bate com a nova senha.');
    setBusy(true);
    try {
      await api('POST', '/auth/password', { current, next });
      setCurrent(''); setNext(''); setConfirm('');
      toast('Senha alterada. Os outros aparelhos vão precisar entrar de novo.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível trocar a senha.');
    } finally { setBusy(false); }
  }

  return (
    <Panel title="Senha">
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Field label="Senha atual" htmlFor="pw-cur">
          <TextInput id="pw-cur" type="password" autoComplete="current-password" value={current} onChange={e => setCurrent(e.target.value)} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nova senha" htmlFor="pw-new" hint="Pelo menos 12 caracteres">
            <TextInput id="pw-new" type="password" autoComplete="new-password" value={next} onChange={e => setNext(e.target.value)} />
          </Field>
          <Field label="Repita a nova senha" htmlFor="pw-conf">
            <TextInput id="pw-conf" type="password" autoComplete="new-password" value={confirm} onChange={e => setConfirm(e.target.value)} />
          </Field>
        </div>
        {error && <ErrorBox>{error}</ErrorBox>}
        <Button type="submit" disabled={busy || !current || !next} className="self-start">Trocar senha</Button>
      </form>
    </Panel>
  );
}

function Sessions() {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const leave = async (path: string) => {
    setBusy(true);
    try { await api('POST', path); } finally { await qc.invalidateQueries({ queryKey: ['status'] }); setBusy(false); }
  };
  return (
    <Panel title="Acesso">
      <div className="flex flex-col gap-3 sm:flex-row">
        <Button variant="secondary" disabled={busy} onClick={() => leave('/auth/logout')}>Sair deste aparelho</Button>
        <Button variant="secondary" disabled={busy} onClick={() => leave('/auth/logout-all')}>Sair de todos os meus aparelhos</Button>
      </div>
      <p className="mt-3 text-xs text-ink-3">A sessão dura 30 dias sem uso. Perdeu o celular? Use “sair de todos” e troque a senha.</p>
    </Panel>
  );
}

export function SettingsPage() {
  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <h1 className="text-2xl font-extrabold tracking-tight">Ajustes</h1>
      <Profile />
      <Password />
      <Sessions />
    </div>
  );
}
