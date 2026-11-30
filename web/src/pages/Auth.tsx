// Telas de fora do app: entrar e primeiro acesso.
import { useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent, type ReactNode } from 'react';
import { ApiError, api } from '../api/client';
import type { Status, User } from '../api/types';
import { Button, ErrorBox, Field, LogoMark, TextInput } from '../lib/ui';

function Frame({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <div className="flex min-h-dvh items-start justify-center px-4 py-12 sm:items-center">
      <div className="w-full max-w-md">
        <div className="mb-8 flex items-center gap-2.5">
          <LogoMark users={[]} size={32} />
          <span className="text-xl font-extrabold tracking-tight">Nosso Dinheiro</span>
        </div>
        <div className="rounded-[var(--radius-hero)] border border-line bg-surface p-6 sm:p-8">
          <h1 className="text-2xl font-extrabold tracking-tight">{title}</h1>
          <p className="mt-1 text-sm text-ink-2">{text}</p>
          <div className="mt-6">{children}</div>
        </div>
      </div>
    </div>
  );
}

export function LoginPage() {
  const qc = useQueryClient();
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const r = await api<{ user: User }>('POST', '/auth/login', { login, password });
      // Nada de dados de uma sessão anterior: só o estado da sessão é mantido.
      qc.removeQueries({ predicate: q => q.queryKey[0] !== 'status' });
      qc.setQueryData<Status>(['status'], old => (old ? { ...old, user: r.user } : old));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível entrar.');
      setBusy(false);
    }
  }

  return (
    <Frame title="Entrar" text="Cada um entra com o próprio usuário. Tudo o que vocês lançam fica no mesmo lugar.">
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Field label="Usuário" htmlFor="l-user">
          <TextInput id="l-user" autoComplete="username" autoCapitalize="none" value={login} onChange={e => setLogin(e.target.value)} autoFocus />
        </Field>
        <Field label="Senha" htmlFor="l-pass">
          <TextInput id="l-pass" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} />
        </Field>
        {error && <ErrorBox>{error}</ErrorBox>}
        <Button type="submit" disabled={busy || !login || !password}>{busy ? 'Entrando…' : 'Entrar'}</Button>
      </form>
    </Frame>
  );
}

type NewUser = { name: string; login: string; password: string; confirm: string };
const empty: NewUser = { name: '', login: '', password: '', confirm: '' };

/** Primeiro acesso: cria um usuário por vez (cada senha leva um tempinho para ser protegida). */
export function SetupPage({ status }: { status: Status }) {
  const qc = useQueryClient();
  const created = status.setupUsers;
  const remaining = 2 - created.length;
  const [token, setToken] = useState('');
  const [users, setUsers] = useState<NewUser[]>([{ ...empty }, { ...empty }]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const update = (i: number, k: keyof NewUser, v: string) => setUsers(u => u.map((x, j) => (j === i ? { ...x, [k]: v } : x)));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const pending = users.slice(0, remaining);
    for (const [i, u] of pending.entries()) {
      if (!u.name.trim() || !u.login.trim()) return setError(`Preencha nome e usuário da pessoa ${created.length + i + 1}.`);
      if (u.password.length < 12) return setError(`A senha da pessoa ${created.length + i + 1} precisa de pelo menos 12 caracteres.`);
      if (u.password !== u.confirm) return setError(`A confirmação da senha da pessoa ${created.length + i + 1} não bate.`);
    }
    if (pending.length === 2 && pending[0].login.trim().toLowerCase() === pending[1].login.trim().toLowerCase()) {
      return setError('Os dois usuários precisam ser diferentes.');
    }
    setBusy(true);
    try {
      for (const u of pending) {
        await api('POST', '/auth/setup', { token, user: { name: u.name, login: u.login, password: u.password } });
      }
      await qc.invalidateQueries({ queryKey: ['status'] });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível concluir.');
      await qc.invalidateQueries({ queryKey: ['status'] });
    } finally { setBusy(false); }
  }

  if (!status.setupTokenConfigured) {
    return (
      <Frame title="Falta um passo na instalação" text="Antes do primeiro acesso, defina o token de instalação no Worker.">
        <p className="text-sm text-ink-2">No terminal, dentro da pasta do projeto, rode:</p>
        <pre className="mt-2 overflow-x-auto rounded-xl bg-bg p-3 text-sm">npx wrangler secret put SETUP_TOKEN</pre>
        <p className="mt-3 text-sm text-ink-2">Digite um token longo quando pedir, guarde-o e recarregue esta página.</p>
      </Frame>
    );
  }

  return (
    <Frame
      title="Primeiro acesso"
      text={created.length
        ? `${created[0]} já foi cadastrado. Falta criar o usuário da outra pessoa.`
        : 'Crie os dois usuários. Esta tela só funciona até os dois existirem e pede o token de instalação.'}>
      <form onSubmit={submit} className="flex flex-col gap-6">
        <Field label="Token de instalação" htmlFor="s-token" hint="O mesmo valor que você definiu no SETUP_TOKEN.">
          <TextInput id="s-token" type="password" autoComplete="off" value={token} onChange={e => setToken(e.target.value)} />
        </Field>
        {users.slice(0, remaining).map((u, i) => (
          <fieldset key={i} className="flex flex-col gap-3 rounded-2xl border border-line p-4">
            <legend className="px-1 text-sm font-bold">Pessoa {created.length + i + 1}</legend>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Nome" htmlFor={`s-name-${i}`}>
                <TextInput id={`s-name-${i}`} value={u.name} maxLength={40} onChange={e => update(i, 'name', e.target.value)} />
              </Field>
              <Field label="Usuário" htmlFor={`s-login-${i}`}>
                <TextInput id={`s-login-${i}`} autoCapitalize="none" value={u.login} maxLength={30} onChange={e => update(i, 'login', e.target.value.toLowerCase())} />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Senha" htmlFor={`s-pass-${i}`} hint="12+ caracteres">
                <TextInput id={`s-pass-${i}`} type="password" autoComplete="new-password" value={u.password} onChange={e => update(i, 'password', e.target.value)} />
              </Field>
              <Field label="Repita a senha" htmlFor={`s-conf-${i}`}>
                <TextInput id={`s-conf-${i}`} type="password" autoComplete="new-password" value={u.confirm} onChange={e => update(i, 'confirm', e.target.value)} />
              </Field>
            </div>
          </fieldset>
        ))}
        {error && <ErrorBox>{error}</ErrorBox>}
        <Button type="submit" disabled={busy}>{busy ? 'Criando…' : remaining === 2 ? 'Criar os dois usuários' : 'Criar usuário'}</Button>
      </form>
    </Frame>
  );
}
