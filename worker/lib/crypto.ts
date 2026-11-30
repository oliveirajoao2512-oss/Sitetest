// Senhas: PBKDF2-SHA256 com salt aleatório. O número de repetições vem da
// variável PBKDF2_ITERATIONS (wrangler.jsonc). Padrão 25.000, para o login
// caber nos 10 ms de CPU do plano gratuito; no plano pago, suba para 100.000
// (máximo do Workers). O número fica gravado em cada hash, então quem já tem
// senha é atualizado sozinho no próximo login, sem trocar a senha.

export const MAX_ITERATIONS = 100_000;
export const DEFAULT_ITERATIONS = 25_000;

export function iterationsFrom(value: string | undefined): number {
  const n = Number(value);
  if (!Number.isInteger(n)) return DEFAULT_ITERATIONS;
  return Math.min(MAX_ITERATIONS, Math.max(10_000, n));
}
const enc = new TextEncoder();

function toB64(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function fromB64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
  return new Uint8Array(bits);
}

export async function hashPassword(password: string, iterations: number): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(password, salt, iterations);
  return `pbkdf2-sha256$${iterations}$${toB64(salt)}$${toB64(hash)}`;
}

export function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

// Quando o usuário não existe, confere contra um hash falso com o mesmo custo
// (o tempo de resposta não revela quais logins são válidos).
const dummy = (iterations: number) =>
  `pbkdf2-sha256$${iterations}$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=`;

export async function verifyPassword(password: string, stored: string | null, iterationsIfMissing: number): Promise<boolean> {
  const [alg, iterStr, saltB64, hashB64] = (stored ?? dummy(iterationsIfMissing)).split('$');
  if (alg !== 'pbkdf2-sha256') return false;
  const iterations = Number(iterStr);
  if (!Number.isInteger(iterations) || iterations < 1 || iterations > MAX_ITERATIONS) return false;
  const expected = fromB64(hashB64);
  const actual = await derive(password, fromB64(saltB64), iterations);
  return stored !== null && timingSafeEqual(actual, expected);
}

/** Só atualiza para MAIS repetições (o caminho de quando vocês forem para o plano pago). */
export function needsRehash(stored: string, iterations: number): boolean {
  return Number(stored.split('$')[1]) < iterations;
}

export function randomToken(bytes = 32): string {
  return toB64(crypto.getRandomValues(new Uint8Array(bytes)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function sha256Hex(s: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(s));
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export function safeStringEqual(a: string, b: string): boolean {
  return timingSafeEqual(enc.encode(a), enc.encode(b));
}
